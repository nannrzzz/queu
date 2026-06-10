import { supabaseAdmin } from './supabase.ts';

export type AccountBillingTier = 'free' | 'pro' | 'professional';
export type AccountPlanStatus =
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'trialing'
  | 'incomplete'
  | 'incomplete_expired'
  | 'unpaid';

export interface AccountBilling {
  user_id: string;
  tier: AccountBillingTier;
  plan_status: AccountPlanStatus;
  workspace_quota: number;
  ai_workspace_quota: number;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan_renewed_at: string | null;
  plan_renews_at: string | null;
}

const DEFAULT_FREE: Omit<AccountBilling, 'user_id'> = {
  tier: 'free',
  plan_status: 'active',
  workspace_quota: 1,
  ai_workspace_quota: 0,
  stripe_customer_id: null,
  stripe_subscription_id: null,
  plan_renewed_at: null,
  plan_renews_at: null,
};

export async function getAccountBilling(userId: string): Promise<AccountBilling> {
  const { data } = await (supabaseAdmin as any)
    .from('account_billing')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (!data) return { user_id: userId, ...DEFAULT_FREE };
  return data as AccountBilling;
}

/**
 * @deprecated Pass S2.5 moved ai_enabled off the workspaces table into the
 * service-role-only workspace_ai_state table. This helper now joins through
 * that table. No current caller, kept for parity in case a follow-up pass
 * needs the lookup.
 */
export async function getAiEnabledWorkspaceIds(userId: string): Promise<Set<string>> {
  const { data: owned } = await (supabaseAdmin as any)
    .from('workspaces')
    .select('id')
    .eq('owner_id', userId);
  const ownedIds = (owned ?? []).map((row: { id: string }) => row.id);
  if (ownedIds.length === 0) return new Set();

  const { data: state } = await (supabaseAdmin as any)
    .from('workspace_ai_state')
    .select('workspace_id')
    .eq('ai_enabled', true)
    .in('workspace_id', ownedIds);

  return new Set((state ?? []).map((row: { workspace_id: string }) => row.workspace_id));
}

export async function countOwnedWorkspaces(userId: string): Promise<number> {
  const { count } = await (supabaseAdmin as any)
    .from('workspaces')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', userId);

  return count ?? 0;
}

export async function canCreateWorkspaceForOwner(userId: string): Promise<{ ok: boolean; owned: number; quota: number }> {
  const [billing, owned] = await Promise.all([
    getAccountBilling(userId),
    countOwnedWorkspaces(userId),
  ]);

  return {
    ok: owned < billing.workspace_quota,
    owned,
    quota: billing.workspace_quota,
  };
}
