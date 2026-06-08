import type { Workspace } from '@/store/types';

export function isPro(workspace: Workspace | undefined): boolean {
  if (!workspace) return false;
  if (workspace.plan !== 'pro') return false;
  // Grace past_due so Stripe retries finish naturally
  return (
    workspace.planStatus === 'active' ||
    workspace.planStatus === 'trialing' ||
    workspace.planStatus === 'past_due'
  );
}

export function planLabel(workspace: Workspace | undefined): string {
  if (!workspace) return 'Free';
  if (workspace.plan === 'pro') {
    if (workspace.planStatus === 'trialing') return 'Pro · Trialing';
    if (workspace.planStatus === 'past_due') return 'Pro · Past due';
    if (workspace.planStatus === 'canceled') return 'Free';
    return 'Pro';
  }
  return 'Free';
}

export function canCreateAnotherWorkspace(ownedWorkspaces: Workspace[]): boolean {
  if (ownedWorkspaces.length === 0) return true;
  return ownedWorkspaces.some((workspace) => isPro(workspace));
}
