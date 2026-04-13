/**
 * useWorkspaceVisibility
 *
 * Determines whether the current user can see all content in a workspace,
 * or only content they are explicitly assigned to.
 *
 * Rules:
 *   owner  → sees everything
 *   admin  → sees everything
 *   member → sees only assigned projects / tasks / meetings
 *   null   → treat as member (not yet resolved)
 */

import { useWorkspaceRole } from './useWorkspaceRole';

export function useWorkspaceVisibility(workspaceId?: string): {
  canSeeAll: boolean;
  role: ReturnType<typeof useWorkspaceRole>;
} {
  const role = useWorkspaceRole(workspaceId);
  const canSeeAll = role === 'owner' || role === 'admin';
  return { canSeeAll, role };
}
