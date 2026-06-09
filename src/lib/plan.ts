import type { AccountBilling, Workspace } from '@/store/types';

function isBillingLike(value: unknown): value is AccountBilling {
  return Boolean(value && typeof value === 'object' && 'tier' in (value as Record<string, unknown>));
}

export function isAccountPro(billing: AccountBilling | null | undefined): boolean {
  if (!billing) return false;
  if (billing.tier === 'free') return false;
  return ['active', 'trialing', 'past_due'].includes(billing.planStatus);
}

export function planLabel(input: AccountBilling | Workspace | null | undefined): string {
  if (!input) return 'Free';

  if (isBillingLike(input)) {
    if (input.tier === 'free') return 'Free';
    if (input.tier === 'professional') {
      if (input.planStatus === 'trialing') return 'Professional · Trialing';
      return 'Professional';
    }
    if (input.planStatus === 'trialing') return 'Pro · Trialing';
    if (input.planStatus === 'past_due') return 'Pro · Past due';
    if (input.planStatus === 'canceled') return 'Free';
    return 'Pro';
  }

  if (isPro(input)) {
    if (input.planStatus === 'trialing') return 'Pro · Trialing';
    if (input.planStatus === 'past_due') return 'Pro · Past due';
    return 'Pro';
  }

  return 'Free';
}

export function canCreateAnotherWorkspace(ownedCount: number, billing: AccountBilling | null | undefined): boolean {
  const quota = billing?.workspaceQuota ?? 1;
  if (!isAccountPro(billing)) return ownedCount < 1;
  return ownedCount < quota;
}

export function aiEnabledForWorkspace(workspace: Workspace | undefined): boolean {
  return workspace?.aiEnabled === true;
}

// Deprecated: BillingTab still imports this workspace-scoped helper.
export function isPro(workspace: Workspace | undefined): boolean {
  if (!workspace) return false;
  if (workspace.aiEnabled) return true;
  if (workspace.plan !== 'pro') return false;
  return (
    workspace.planStatus === 'active' ||
    workspace.planStatus === 'trialing' ||
    workspace.planStatus === 'past_due'
  );
}
