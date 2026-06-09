import type { AccountBilling } from './accountBilling.ts';

interface LegacyWorkspacePlan {
  plan?: 'free' | 'pro' | null;
  plan_status?:
    | 'active'
    | 'past_due'
    | 'canceled'
    | 'trialing'
    | 'incomplete'
    | 'incomplete_expired'
    | 'unpaid'
    | null;
}

export function isPro(workspace: LegacyWorkspacePlan | null | undefined): boolean {
  if (!workspace) return false;
  if (workspace.plan !== 'pro') return false;
  return (
    workspace.plan_status === 'active' ||
    workspace.plan_status === 'trialing' ||
    workspace.plan_status === 'past_due'
  );
}

export function isAccountPro(billing: AccountBilling | null | undefined): boolean {
  if (!billing) return false;
  if (billing.tier === 'free') return false;
  return (
    billing.plan_status === 'active' ||
    billing.plan_status === 'trialing' ||
    billing.plan_status === 'past_due'
  );
}

export function isAccountProfessional(billing: AccountBilling | null | undefined): boolean {
  if (!isAccountPro(billing)) return false;
  return billing?.tier === 'professional';
}
