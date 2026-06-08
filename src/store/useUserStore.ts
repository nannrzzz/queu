import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { supabase } from '@/lib/supabase';
import { createScopedStorage } from '@/lib/clientStateScope';
import type { AccountBilling, User } from './types';

const DEFAULT_USER: User = {
  id: '',
  name: '',
  email: '',
  avatar: '',
};

function mapAccountBillingRow(row: Record<string, unknown>): AccountBilling {
  return {
    userId: (row.user_id as string) ?? '',
    tier: ((row.tier as AccountBilling['tier']) ?? 'free'),
    planStatus: ((row.plan_status as AccountBilling['planStatus']) ?? 'active'),
    workspaceQuota: (row.workspace_quota as number) ?? 1,
    aiWorkspaceQuota: (row.ai_workspace_quota as number) ?? 0,
    stripeCustomerId: (row.stripe_customer_id as string | null) ?? null,
    stripeSubscriptionId: (row.stripe_subscription_id as string | null) ?? null,
    planRenewedAt: (row.plan_renewed_at as string | null) ?? null,
    planRenewsAt: (row.plan_renews_at as string | null) ?? null,
  };
}

interface UserStore {
  user: User;
  accountBilling: AccountBilling | null;
  setUser: (user: Partial<User>) => void;
  setAccountBilling: (billing: AccountBilling | null) => void;
  loadAccountBilling: (userId: string) => Promise<void>;
}

export const useUserStore = create<UserStore>()(
  persist(
    (set, get) => ({
      user: DEFAULT_USER,
      accountBilling: null,

      setUser: (updates) => {
        let nextUserId = '';
        let shouldLoadBilling = false;

        set((state) => {
          const nextUser = { ...state.user, ...updates };
          const userChanged = state.user.id !== nextUser.id;
          nextUserId = nextUser.id;
          shouldLoadBilling =
            Boolean(nextUser.id) &&
            (userChanged || !state.accountBilling || state.accountBilling.userId !== nextUser.id);
          return {
            user: nextUser,
            accountBilling: !nextUser.id || userChanged ? null : state.accountBilling,
          };
        });

        if (!nextUserId || !shouldLoadBilling) return;
        void get().loadAccountBilling(nextUserId);
      },

      setAccountBilling: (billing) => set({ accountBilling: billing }),

      loadAccountBilling: async (userId) => {
        if (!userId) {
          set({ accountBilling: null });
          return;
        }

        const { data, error } = await (supabase as any)
          .from('account_billing')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle();

        if (error) {
          console.error('[user] account billing load error:', error.message);
          set({ accountBilling: null });
          return;
        }

        set({ accountBilling: data ? mapAccountBillingRow(data as Record<string, unknown>) : null });
      },
    }),
    {
      name: 'queu-user',
      version: 1,
      storage: createJSONStorage(() => createScopedStorage('queu-user')),
      skipHydration: true,
    }
  )
);
