import { useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { freshAuthHeaders } from '@/lib/api';
import {
  EXTRA_AI_WORKSPACE_PRICE_LABEL,
  EXTRA_WORKSPACE_PACK_PRICE_LABEL,
  TEAM_MIN_SEATS,
  TIER_CONFIG,
  type Tier,
} from '@/lib/billing/tierConfig';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import type { AccountBilling } from '@/store/types';

type StripeRedirectResponse = {
  url?: string;
  error?: string;
};

const TIER_ORDER: Tier[] = ['free', 'pro', 'team'];

function normalizeTier(tier: AccountBilling['tier'] | null | undefined): Tier {
  return tier === 'professional' ? 'team' : tier ?? 'free';
}

function compareTierRank(left: Tier, right: Tier): number {
  return TIER_ORDER.indexOf(left) - TIER_ORDER.indexOf(right);
}

function formatPeriodDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

async function postStripeJson(path: string, body: Record<string, unknown>): Promise<string> {
  const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as StripeRedirectResponse;
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  if (!data.url) {
    throw new Error('Missing redirect URL from server');
  }

  return data.url;
}

function CounterRow({
  label,
  value,
  onChange,
  description,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  description: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/60 px-3 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-full"
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value <= 0}
          aria-label={`Decrease ${label}`}
        >
          <Minus className="h-4 w-4" />
        </Button>
        <div className="w-10 text-center text-sm font-semibold tabular-nums text-foreground">{value}</div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-full"
          onClick={() => onChange(value + 1)}
          aria-label={`Increase ${label}`}
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function BillingTab() {
  const currentWorkspace = useWorkspaceStore((state) => state.currentWorkspace());
  const accountBilling = useUserStore((state) => state.accountBilling);
  const workspaceId = currentWorkspace?.id ?? '';
  const [loadingTier, setLoadingTier] = useState<Tier | null>(null);
  const [extraAiWorkspaces, setExtraAiWorkspaces] = useState(0);
  const [extraWorkspacePacks, setExtraWorkspacePacks] = useState(0);
  const [teamSeats, setTeamSeats] = useState(TEAM_MIN_SEATS);

  const currentTier = normalizeTier(accountBilling?.tier);
  const currentStatus = accountBilling?.planStatus ?? 'active';
  const activeStatus = ['active', 'trialing', 'past_due'].includes(currentStatus);
  const currentTierConfig = TIER_CONFIG[currentTier];

  const periodStart = useMemo(() => formatPeriodDate(accountBilling?.planRenewedAt), [accountBilling?.planRenewedAt]);
  const periodEnd = useMemo(() => formatPeriodDate(accountBilling?.planRenewsAt), [accountBilling?.planRenewsAt]);

  const handlePortal = async () => {
    if (!workspaceId) {
      toast.error('No active workspace selected');
      return;
    }

    setLoadingTier('free');
    try {
      const url = await postStripeJson('/api/stripe/portal', { workspaceId });
      window.location.href = url;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to open billing portal');
    } finally {
      setLoadingTier(null);
    }
  };

  const handleCheckout = async (tier: Tier) => {
    if (!workspaceId) {
      toast.error('No active workspace selected');
      return;
    }

    const payload: Record<string, unknown> = {
      workspaceId,
      tier,
      successUrl: `${window.location.origin}/settings?tab=billing&checkout=success`,
      cancelUrl: `${window.location.origin}/settings?tab=billing`,
    };

    if (tier === 'team') {
      payload.seats = Math.max(TEAM_MIN_SEATS, teamSeats);
    } else if (tier === 'pro') {
      payload.extraAiWorkspaces = Math.max(0, extraAiWorkspaces);
      payload.extraWorkspacePack = Math.max(0, extraWorkspacePacks);
    }

    setLoadingTier(tier);
    try {
      const url = await postStripeJson('/api/stripe/checkout', payload);
      window.location.href = url;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to start checkout');
    } finally {
      setLoadingTier(null);
    }
  };

  const cardActionLabel = (tier: Tier): string => {
    if (currentTier === tier) return 'Current plan';
    if (tier === 'free' && currentTier !== 'free') return 'Cancel';
    return compareTierRank(tier, currentTier) > 0 ? 'Upgrade' : 'Downgrade';
  };

  const cardActionDisabled = (tier: Tier): boolean => currentTier === tier && activeStatus;

  return (
    <div className="space-y-6">
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-foreground">Billing</h2>
              <Badge variant="secondary" className="rounded-full px-2.5 py-1 text-xs font-semibold">
                {currentTierConfig.label}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {currentStatus !== 'active' ? `Plan status: ${currentStatus.replace(/_/g, ' ')}` : 'Your billing is active.'}
            </p>
            {currentTier !== 'free' && periodStart && periodEnd && (
              <p className="text-sm text-muted-foreground">
                Current period: {periodStart} to {periodEnd}
              </p>
            )}
          </div>

          {activeStatus && currentTier !== 'free' && (
            <Button type="button" variant="outline" onClick={() => void handlePortal()} disabled={loadingTier !== null}>
              Manage in Stripe
            </Button>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {(Object.keys(TIER_CONFIG) as Tier[]).map((tier) => {
            const config = TIER_CONFIG[tier];
            const isCurrent = tier === currentTier;
            const isHigher = compareTierRank(tier, currentTier) > 0;
            const isLower = compareTierRank(tier, currentTier) < 0;
            const actionLabel = cardActionLabel(tier);
            const actionDisabled = cardActionDisabled(tier) || loadingTier === tier;

            return (
              <Card
                key={tier}
                className={`flex h-full flex-col justify-between p-5 transition-colors ${isCurrent ? 'border-primary/40 bg-primary/5' : 'border-border'}`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-foreground">{config.label}</p>
                      <p className="text-sm text-muted-foreground">{config.priceLabel}</p>
                    </div>
                    {isCurrent && (
                      <Badge variant="outline" className="rounded-full">
                        Current
                      </Badge>
                    )}
                  </div>

                  <ul className="space-y-2">
                    {config.features.map((feature) => (
                      <li key={feature} className="text-sm text-muted-foreground">
                        {feature}
                      </li>
                    ))}
                  </ul>

                  {tier === 'team' && (
                    <div className="rounded-lg border border-border bg-muted/30 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-foreground">Seats</p>
                        <Badge variant="secondary" className="rounded-full">
                          Min {TEAM_MIN_SEATS}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 rounded-full"
                          onClick={() => setTeamSeats((value) => Math.max(TEAM_MIN_SEATS, value - 1))}
                          disabled={teamSeats <= TEAM_MIN_SEATS}
                          aria-label="Decrease seats"
                        >
                          <Minus className="h-4 w-4" />
                        </Button>
                        <div className="min-w-12 text-center text-sm font-semibold tabular-nums text-foreground">
                          {teamSeats}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 rounded-full"
                          onClick={() => setTeamSeats((value) => value + 1)}
                          aria-label="Increase seats"
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-5 space-y-2">
                  <Button
                    type="button"
                    className="w-full"
                    variant={isCurrent ? 'secondary' : isHigher ? 'default' : 'outline'}
                    disabled={actionDisabled}
                    onClick={() => {
                      if (tier === 'free') {
                        void handlePortal();
                        return;
                      }
                      void handleCheckout(tier);
                    }}
                  >
                    {loadingTier === tier ? 'Redirecting...' : actionLabel}
                  </Button>
                  {tier === 'pro' && isLower && !activeStatus && (
                    <p className="text-xs text-muted-foreground">
                      Pro add-ons are configured below for the active subscription.
                    </p>
                  )}
                </div>
              </Card>
            );
          })}
        </div>

        {currentTier === 'pro' && (
          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Add-ons</h3>
              <p className="text-xs text-muted-foreground">
                Additional AI workspaces and workspace packs are billed through Stripe.
              </p>
            </div>

            <div className="space-y-3">
              <CounterRow
                label="Additional AI workspaces"
                value={extraAiWorkspaces}
                onChange={setExtraAiWorkspaces}
                description={EXTRA_AI_WORKSPACE_PRICE_LABEL}
              />
              <CounterRow
                label="Extra workspace pack"
                value={extraWorkspacePacks}
                onChange={setExtraWorkspacePacks}
                description={EXTRA_WORKSPACE_PACK_PRICE_LABEL}
              />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
