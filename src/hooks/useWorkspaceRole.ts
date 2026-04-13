import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';

export type WorkspaceRole = 'owner' | 'admin' | 'member' | null;

/**
 * Returns the current user's role in the given workspace.
 * - 'owner'  → user is the workspace owner (owner_id matches)
 * - 'member' → user is an active workspace_member
 * - null     → not loaded yet or not a member
 */
export function useWorkspaceRole(workspaceId?: string): WorkspaceRole {
  const { workspaces } = useWorkspaceStore();
  const { user } = useUserStore();
  const [role, setRole] = useState<WorkspaceRole>(null);

  const wsId = workspaceId;
  const userId = user?.id;

  useEffect(() => {
    if (!wsId || !userId) {
      setRole(null);
      return;
    }

    // Check if owner first (synchronous — data already in store)
    const ws = workspaces.find((w) => w.id === wsId);
    // WorkspaceStore loads via owner_id = userId, so if this workspace is in
    // the store it means the user is the owner.
    if (ws) {
      setRole('owner');
      return;
    }

    // Otherwise check workspace_members
    let cancelled = false;
    supabase
      .from('workspace_members')
      .select('id, role')
      .eq('workspace_id', wsId)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const m = data as { id: string; role: string } | null;
        setRole(m ? (m.role as WorkspaceRole) : null);
      // If workspace is in store they are the owner — already handled above
      });

    return () => { cancelled = true; };
  }, [wsId, userId, workspaces]);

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
