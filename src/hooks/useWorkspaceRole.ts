import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/useUserStore';

export type WorkspaceRole = 'owner' | 'admin' | 'member' | null;

/**
 * Returns the current user's role in the given workspace.
 * - 'owner'  → user is the workspace owner (owner_id matches)
 * - 'member' → user is an active workspace_member
 * - null     → not loaded yet or not a member
 */
export function useWorkspaceRole(workspaceId?: string): WorkspaceRole {
  const { user } = useUserStore();
  const [role, setRole] = useState<WorkspaceRole>(null);

  const wsId = workspaceId;
  const userId = user?.id;

  useEffect(() => {
    if (!wsId || !userId) {
      setRole(null);
      return;
    }

    let cancelled = false;
    setRole(null);

    void (async () => {
      const { data: workspace, error: workspaceError } = await supabase
        .from('workspaces')
        .select('owner_id')
        .eq('id', wsId)
        .maybeSingle();

      if (cancelled) return;
      if (workspaceError) {
        setRole(null);
        return;
      }

      if (workspace?.owner_id === userId) {
        setRole('owner');
        return;
      }

      const { data: membership, error: membershipError } = await supabase
        .from('workspace_members')
        .select('role')
        .eq('workspace_id', wsId)
        .eq('user_id', userId)
        .eq('status', 'active')
        .maybeSingle();

      if (cancelled) return;
      if (membershipError) {
        setRole(null);
        return;
      }

      const memberRole = membership?.role as WorkspaceRole | undefined;
      setRole(memberRole ?? null);
    })();

    return () => {
      cancelled = true;
    };
  }, [wsId, userId]);

  return role;
}

/**
 * Convenience: returns true if the current user is the owner of the given workspace.
 */
export function useIsWorkspaceOwner(workspaceId?: string): boolean {
  const role = useWorkspaceRole(workspaceId);
  return role === 'owner';
}

/**
 * Returns true if the current user is an owner OR admin — can see everything.
 */
export function useIsWorkspaceAdmin(workspaceId?: string): boolean {
  const role = useWorkspaceRole(workspaceId);
  return role === 'owner' || role === 'admin';
}
