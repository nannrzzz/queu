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

export async function getAiEnabledWorkspaceIds(userId: string): Promise<Set<string>> {
  const { data } = await (supabaseAdmin as any)
    .from('workspaces')
    .select('id')
    .eq('owner_id', userId)
    .eq('ai_enabled', true);

  return new Set((data ?? []).map((row: { id: string }) => row.id));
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
