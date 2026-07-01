import { Router, type Request, type Response } from 'express';
import Stripe from 'stripe';
import { getClerkUser, verifyClerkJwt } from '../lib/auth.ts';
import { SUPPORT_EMAIL } from '../lib/support.ts';
import { supabaseAdmin } from '../lib/supabase.ts';
import type { Json } from '../../src/lib/database';

export const stripeRouter = Router();

let stripeClient: Stripe | null = null;

type PlanStatus =
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'trialing'
  | 'incomplete'
  | 'incomplete_expired'
  | 'unpaid';

type BillingTier = 'free' | 'pro' | 'professional';

interface WorkspaceBillingRow {
  id: string;
  owner_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
}

interface AccountBillingRow {
  user_id: string;
  tier: BillingTier;
  plan_status: PlanStatus;
  workspace_quota: number;
  ai_workspace_quota: number;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan_renewed_at: string | null;
  plan_renews_at: string | null;
  trial_used_at: string | null;
  created_at: string;
  updated_at: string;
}

interface OwnerAccountContext {
  workspace: WorkspaceBillingRow;
  accountBilling: AccountBillingRow | null;
}

export function getStripeClient(): Stripe | null {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return null;
  if (!stripeClient) stripeClient = new Stripe(secretKey);
  return stripeClient;
}

/**
 * Thrown when getAppUrl() would return localhost in production. Caught at the
 * Checkout entrypoint and surfaced as a 503 so a misconfigured prod deploy
 * doesn't silently send paying customers to a connection-refused page.
 *
 * Quinn Q-20260610-014.
 */
class AppUrlConfigError extends Error {
  code = 'app_url_misconfigured' as const;
}

function getAppUrl(): string {
  // ALLOWED_ORIGIN is a CORS allow-list and is frequently comma-separated
  // (`https://queu-gamma.vercel.app,https://www.queu.app,https://queu.app`).
  // We can't pass that whole string to Stripe — it's not a URL. So:
  //  1. Prefer APP_URL (single canonical origin).
  //  2. Otherwise take the FIRST entry from ALLOWED_ORIGIN.
  //  3. Otherwise fall back to localhost dev (DEV ONLY — see Quinn Q-014).
  const rawAppUrl = (process.env.APP_URL ?? '').trim();
  const rawAllowed = (process.env.ALLOWED_ORIGIN ?? '').trim();
  const allowedFirst = rawAllowed.split(',')[0]?.trim() ?? '';
  const haveExplicit = Boolean(rawAppUrl || allowedFirst);
  const raw = rawAppUrl || allowedFirst || 'http://localhost:3000';

  // Strip trailing slash + force a scheme. Stripe rejects URLs without an
  // explicit https:// prefix with `url_invalid: Invalid URL: An explicit
  // scheme (such as https) must be provided.` (Pass S1 prod 2026-06-08).
  const stripped = raw.replace(/\/$/, '');
  let withScheme: string;
  if (/^https?:\/\//i.test(stripped)) {
    withScheme = stripped;
  } else if (/^(localhost|127\.0\.0\.1)(:|$)/i.test(stripped)) {
    // Localhost without scheme → http.
    withScheme = `http://${stripped}`;
  } else {
    // Everything else → https.
    withScheme = `https://${stripped}`;
  }

  // Quinn Q-20260610-014: never silently hand Stripe a localhost URL in
  // production. The fail mode Pass S1 already saw was a comma-separated
  // ALLOWED_ORIGIN producing a broken Checkout return URL; the worse fail
  // mode is a deploy with NEITHER env var set, which today would redirect
  // paying customers to localhost. Hard-fail instead.
  const isProd = process.env.NODE_ENV === 'production';
  const targetsLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(withScheme);
  if (isProd && (!haveExplicit || targetsLocalhost)) {
    throw new AppUrlConfigError(
      `Server misconfigured: APP_URL (or first ALLOWED_ORIGIN) must be a non-localhost https URL in production. Got: "${withScheme}".`
    );
  }

  return withScheme;
}

function unixSecondsToIso(ts: number | null | undefined): string | null {
  if (!ts || Number.isNaN(ts)) return null;
  return new Date(ts * 1000).toISOString();
}

function normalizePlanStatus(status: string | null | undefined): PlanStatus {
  switch (status) {
    case 'active':
    case 'past_due':
    case 'canceled':
    case 'trialing':
    case 'incomplete':
    case 'incomplete_expired':
    case 'unpaid':
      return status;
    default:
      return 'active';
  }
}

function asStringId(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const maybeId = (value as { id?: unknown }).id;
    if (typeof maybeId === 'string') return maybeId;
  }
  return null;
}

function isMissingCustomerError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; param?: string; message?: string };
  const code = e.code ?? '';
  const param = e.param ?? '';
  const message = e.message ?? '';
  return code === 'resource_missing' && (param === 'customer' || /no such customer/i.test(message));
}

function getSubscriptionPeriodBounds(subscription: Stripe.Subscription | Stripe.Response<Stripe.Subscription>): {
  currentPeriodStart: number | null;
  currentPeriodEnd: number | null;
} {
  const items = subscription.items?.data ?? [];
  if (!items.length) return { currentPeriodStart: null, currentPeriodEnd: null };

  let currentPeriodStart: number | null = null;
  let currentPeriodEnd: number | null = null;

  for (const item of items) {
    if (typeof item.current_period_start === 'number') {
      currentPeriodStart =
        currentPeriodStart === null
          ? item.current_period_start
          : Math.min(currentPeriodStart, item.current_period_start);
    }
    if (typeof item.current_period_end === 'number') {
      currentPeriodEnd =
        currentPeriodEnd === null
          ? item.current_period_end
          : Math.max(currentPeriodEnd, item.current_period_end);
    }
  }

  return { currentPeriodStart, currentPeriodEnd };
}

function readLiveTeamSeats(subscription: Stripe.Subscription, metadataSeats: number): number {
  const teamPriceId = process.env.STRIPE_PRICE_TEAM_PER_SEAT_MONTHLY;
  if (teamPriceId) {
    const item = subscription.items?.data?.find((i) => i.price?.id === teamPriceId);
    const qty = typeof item?.quantity === 'number' ? item.quantity : null;
    if (qty && qty > 0) return Math.max(3, Math.floor(qty));
  }
  return Math.max(3, Math.floor(metadataSeats || 3));
}

function getInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const parentSubscription = invoice.parent?.subscription_details?.subscription;
  if (parentSubscription) return asStringId(parentSubscription);

  // Compatibility fallback for older payload shapes that still include
  // `invoice.subscription` at the top level.
  const legacySubscription = (invoice as unknown as { subscription?: unknown }).subscription;
  return asStringId(legacySubscription);
}

function defaultAccountBilling(userId: string): AccountBillingRow {
  const now = new Date().toISOString();
  return {
    user_id: userId,
    tier: 'free',
    plan_status: 'active',
    workspace_quota: 1,
    ai_workspace_quota: 0,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    plan_renewed_at: null,
    plan_renews_at: null,
    trial_used_at: null,
    created_at: now,
    updated_at: now,
  };
}

function mergeDefined<T extends object>(base: T, patch: Partial<T>): T {
  const next = { ...base } as T;
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
      (next as Record<string, unknown>)[key] = value;
    }
  }
  return next;
}

async function getAccountBillingByUserId(userId: string): Promise<AccountBillingRow | null> {
  const { data, error } = await supabaseAdmin
    .from('account_billing')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data ?? null) as AccountBillingRow | null;
}

async function getAccountBillingBySubscriptionId(subscriptionId: string): Promise<AccountBillingRow | null> {
  const { data, error } = await supabaseAdmin
    .from('account_billing')
    .select('*')
    .eq('stripe_subscription_id', subscriptionId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data ?? null) as AccountBillingRow | null;
}

async function getAccountBillingByCustomerId(customerId: string): Promise<AccountBillingRow | null> {
  const { data, error } = await supabaseAdmin
    .from('account_billing')
    .select('*')
    .eq('stripe_customer_id', customerId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data ?? null) as AccountBillingRow | null;
}

async function upsertAccountBilling(userId: string, patch: Partial<AccountBillingRow>): Promise<AccountBillingRow> {
  const existing = await getAccountBillingByUserId(userId);
  const base = existing ?? defaultAccountBilling(userId);
  const merged = mergeDefined(base, patch);
  merged.user_id = userId;
  merged.updated_at = new Date().toISOString();
  // Trial dedupe: trial_used_at is write-once. Once an account has consumed a
  // trial, never clear or move the timestamp — that's the whole anti-exploit
  // guarantee. Preserve the earliest existing value.
  if (existing?.trial_used_at) {
    merged.trial_used_at = existing.trial_used_at;
  }
  if (!existing) {
    merged.created_at = merged.updated_at;
  }

  // supabase-js's generated Insert type is `Partial<Row> & Record<string,
  // unknown>`; a concrete, fully-populated Row literal fails the index-signature
  // check on the single-object overload. Spreading into a plain object satisfies
  // Record<string, unknown> while keeping the value identical at runtime. This
  // is the typed replacement for the old `(supabaseAdmin as any)` cast.
  const { error } = await supabaseAdmin
    .from('account_billing')
    .upsert({ ...merged }, { onConflict: 'user_id' });

  if (error) throw new Error(error.message);
  return merged;
}

async function getLegacyOwnerBySubscriptionId(subscriptionId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from('workspaces')
    .select('owner_id')
    .eq('stripe_subscription_id', subscriptionId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return ((data as { owner_id?: string } | null)?.owner_id ?? null);
}

async function getLegacyOwnerByCustomerId(customerId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from('workspaces')
    .select('owner_id')
    .eq('stripe_customer_id', customerId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return ((data as { owner_id?: string } | null)?.owner_id ?? null);
}

async function resolveBillingUserId(subscriptionId: string | null, customerId: string | null): Promise<string | null> {
  if (subscriptionId) {
    const bySub = await getAccountBillingBySubscriptionId(subscriptionId);
    if (bySub?.user_id) return bySub.user_id;
  }

  if (customerId) {
    const byCustomer = await getAccountBillingByCustomerId(customerId);
    if (byCustomer?.user_id) return byCustomer.user_id;
  }

  if (subscriptionId) {
    const ownerId = await getLegacyOwnerBySubscriptionId(subscriptionId);
    if (ownerId) return ownerId;
  }

  if (customerId) {
    const ownerId = await getLegacyOwnerByCustomerId(customerId);
    if (ownerId) return ownerId;
  }

  return null;
}

async function getPrimaryOwnedWorkspaceId(ownerId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from('workspaces')
    .select('id')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as { id?: string } | null)?.id ?? null;
}

async function setPrimaryWorkspaceAiEnabled(ownerId: string, enabled: boolean): Promise<void> {
  const workspaceId = await getPrimaryOwnedWorkspaceId(ownerId);
  if (!workspaceId) return;

  // set_workspace_ai_enabled is defined in the 20260610 migration; Supabase
  // type-gen runs post-merge so cast to any for now.
  const { error } = await supabaseAdmin.rpc('set_workspace_ai_enabled', {
    p_workspace_id: workspaceId,
    p_enabled: enabled,
  });

  if (error) throw new Error(error.message);
}

async function updateLegacyWorkspacesByOwner(ownerId: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await supabaseAdmin
    .from('workspaces')
    .update(patch)
    .eq('owner_id', ownerId);

  if (error) throw new Error(error.message);
}

async function updateLegacyWorkspacesBySubscription(subscriptionId: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await supabaseAdmin
    .from('workspaces')
    .update(patch)
    .eq('stripe_subscription_id', subscriptionId);

  if (error) throw new Error(error.message);
}

async function getOwnerAccount(workspaceId: string, ownerId: string): Promise<OwnerAccountContext | null> {
  const { data: workspaceData, error: workspaceError } = await supabaseAdmin
    .from('workspaces')
    .select('id, owner_id, stripe_customer_id, stripe_subscription_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if (workspaceError) {
    throw new Error(workspaceError.message);
  }

  const workspace = (workspaceData ?? null) as WorkspaceBillingRow | null;
  if (!workspace || workspace.owner_id !== ownerId) return null;

  const accountBilling = await getAccountBillingByUserId(ownerId);
  return { workspace, accountBilling };
}

async function getCustomerIdentity(userId: string): Promise<{ email?: string; name?: string }> {
  const clerkUser = await getClerkUser(userId);
  if (!clerkUser) return {};

  const primaryEmailId = clerkUser.primaryEmailAddressId;
  const email =
    clerkUser.emailAddresses?.find((addr) => addr.id === primaryEmailId)?.emailAddress?.trim() ||
    clerkUser.emailAddresses?.[0]?.emailAddress?.trim() ||
    undefined;

  const first = clerkUser.firstName?.trim() ?? '';
  const last = clerkUser.lastName?.trim() ?? '';
  const fullName = `${first} ${last}`.trim();
  const name = fullName || clerkUser.username || email || undefined;

  return { email, name };
}

async function createAndPersistStripeCustomer(
  stripe: Stripe,
  userId: string,
  workspaceId: string,
): Promise<string> {
  const identity = await getCustomerIdentity(userId);
  const customer = await stripe.customers.create({
    email: identity.email,
    name: identity.name,
    metadata: { workspace_id: workspaceId, user_id: userId },
  });
  const customerId = customer.id;
  await upsertAccountBilling(userId, { stripe_customer_id: customerId });
  const { error: wsErr } = await supabaseAdmin
    .from('workspaces')
    .update({ stripe_customer_id: customerId })
    .eq('id', workspaceId);
  if (wsErr) throw new Error(wsErr.message);
  return customerId;
}

stripeRouter.post('/checkout', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  type CheckoutRequest = {
    workspaceId?: string;
    tier?: 'pro' | 'team';
    seats?: number;
    extraWorkspacePack?: number;
    successUrl?: string;
    cancelUrl?: string;
  };

  const {
    workspaceId,
    tier = 'pro',
    seats = 3,
    extraWorkspacePack = 0,
    successUrl,
    cancelUrl,
  } = req.body as CheckoutRequest;

  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required' });
    return;
  }
  if (tier !== 'pro' && tier !== 'team') {
    res.status(400).json({ error: 'tier must be pro or team' });
    return;
  }

  const stripe = getStripeClient();
  if (!stripe) {
    res.status(503).json({ error: 'Stripe is not configured' });
    return;
  }

  const proPriceId = process.env.STRIPE_PRICE_PRO_MONTHLY;
  const teamPriceId = process.env.STRIPE_PRICE_TEAM_PER_SEAT_MONTHLY;
  const extraPackPriceId = process.env.STRIPE_PRICE_EXTRA_WORKSPACE_PACK_MONTHLY;

  const normalizedSeats = tier === 'team' ? Math.max(3, Math.floor(Number(seats) || 3)) : 1;
  const normalizedExtraWorkspacePack = tier === 'pro' ? Math.max(0, Math.floor(Number(extraWorkspacePack) || 0)) : 0;

  if (tier === 'pro' && !proPriceId) {
    res.status(503).json({ error: `Stripe price temporarily unavailable: pro. Contact ${SUPPORT_EMAIL}.` });
    return;
  }
  if (tier === 'team' && !teamPriceId) {
    res.status(503).json({ error: `Stripe price temporarily unavailable: team. Contact ${SUPPORT_EMAIL}.` });
    return;
  }
  if (normalizedExtraWorkspacePack > 0 && !extraPackPriceId) {
    res.status(503).json({ error: `Add-on temporarily unavailable: extra workspace pack. Contact ${SUPPORT_EMAIL}.` });
    return;
  }

  try {
    const ownerAccount = await getOwnerAccount(workspaceId, auth.userId);
    if (!ownerAccount) {
      res.status(403).json({ error: 'Only the workspace owner can manage billing' });
      return;
    }

    let customerId = ownerAccount.accountBilling?.stripe_customer_id ?? ownerAccount.workspace.stripe_customer_id;
    if (!customerId) {
      customerId = await createAndPersistStripeCustomer(stripe, auth.userId, workspaceId);
    }

    if (customerId) {
      await upsertAccountBilling(auth.userId, { stripe_customer_id: customerId });

      const { error: updateWorkspaceCustomerError } = await supabaseAdmin
        .from('workspaces')
        .update({ stripe_customer_id: customerId })
        .eq('id', workspaceId);
      if (updateWorkspaceCustomerError) {
        throw new Error(updateWorkspaceCustomerError.message);
      }
    }

    const appUrl = getAppUrl();
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];
    if (tier === 'pro') {
      lineItems.push({ price: proPriceId!, quantity: 1 });
      if (normalizedExtraWorkspacePack > 0) {
        lineItems.push({ price: extraPackPriceId!, quantity: normalizedExtraWorkspacePack });
      }
    } else {
      lineItems.push({ price: teamPriceId!, quantity: normalizedSeats });
    }

    // Trial dedupe (anti-exploit): only grant the 14-day trial if this account
    // has never consumed one. Without this, a user could cancel and re-checkout
    // to mint a fresh trial forever (the hole PR #111 left open).
    const trialAlreadyUsed = Boolean(ownerAccount.accountBilling?.trial_used_at);
    const subscriptionData: Stripe.Checkout.SessionCreateParams.SubscriptionData = {
      metadata: {
        workspace_id: workspaceId,
        user_id: auth.userId,
        tier,
        seats: String(normalizedSeats),
        extra_ai_workspaces: '0',
        extra_workspace_pack: String(normalizedExtraWorkspacePack),
      },
    };
    if (!trialAlreadyUsed) {
      subscriptionData.trial_period_days = 14;
    }

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: 'subscription',
      line_items: lineItems,
      customer: customerId ?? undefined,
      client_reference_id: workspaceId,
      success_url: successUrl ?? `${appUrl}/settings?tab=billing&checkout=success`,
      cancel_url: cancelUrl ?? `${appUrl}/settings?tab=billing`,
      metadata: {
        workspace_id: workspaceId,
        user_id: auth.userId,
        tier,
        seats: String(normalizedSeats),
        extra_ai_workspaces: '0',
        extra_workspace_pack: String(normalizedExtraWorkspacePack),
      },
      subscription_data: subscriptionData,
    };

    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.create(sessionParams);
    } catch (err) {
      if (!isMissingCustomerError(err)) throw err;
      console.warn('[stripe] checkout missing customer; recreating', { workspaceId, customerId });
      customerId = await createAndPersistStripeCustomer(stripe, auth.userId, workspaceId);
      sessionParams.customer = customerId;
      session = await stripe.checkout.sessions.create(sessionParams);
    }

    if (!session.url) {
      res.status(500).json({ error: 'Checkout session did not include a redirect URL' });
      return;
    }

    res.json({ url: session.url });
  } catch (err) {
    // Quinn Q-20260610-014: APP_URL misconfig in prod is a 503 (server fault
    // the operator can fix), not a 500 (generic crash). Surface a clear
    // message so paying customers don't get "failed to create checkout
    // session: localhost" in the UI.
    if (err instanceof AppUrlConfigError) {
      console.error('[stripe] checkout aborted: APP_URL misconfigured', { message: err.message });
      res.status(503).json({ error: `Server is missing APP_URL — contact ${SUPPORT_EMAIL}.`, code: err.code });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : '';
    const rawType = err instanceof Error ? err.constructor.name : typeof err;
    console.error('[stripe] checkout error:', { message, type: rawType, stack });
    res.status(500).json({ error: `Failed to create checkout session: ${message}` });
  }
});

stripeRouter.post('/portal', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { workspaceId } = req.body as { workspaceId?: string };
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required' });
    return;
  }

  const stripe = getStripeClient();
  if (!stripe) {
    res.status(503).json({ error: 'Stripe is not configured' });
    return;
  }

  try {
    const ownerAccount = await getOwnerAccount(workspaceId, auth.userId);
    if (!ownerAccount) {
      res.status(403).json({ error: 'Only the workspace owner can manage billing' });
      return;
    }

    const customerId = ownerAccount.accountBilling?.stripe_customer_id ?? ownerAccount.workspace.stripe_customer_id;
    if (!customerId) {
      res.status(400).json({ error: 'No billing profile found for this account' });
      return;
    }

    let portal: Stripe.BillingPortal.Session;
    try {
      portal = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${getAppUrl()}/settings?tab=billing`,
      });
    } catch (err) {
      if (!isMissingCustomerError(err)) throw err;
      await upsertAccountBilling(auth.userId, { stripe_customer_id: null });
      const { error: wsErr } = await supabaseAdmin
        .from('workspaces')
        .update({ stripe_customer_id: null })
        .eq('id', workspaceId);
      if (wsErr) throw new Error(wsErr.message);
      res.status(409).json({
        error: 'No active billing found for this account. Start a subscription from the Upgrade button.',
        code: 'billing_customer_missing',
      });
      return;
    }

    res.json({ url: portal.url });
  } catch (err) {
    if (err instanceof AppUrlConfigError) {
      console.error('[stripe] portal aborted: APP_URL misconfigured', { message: err.message });
      res.status(503).json({ error: `Server is missing APP_URL — contact ${SUPPORT_EMAIL}.`, code: err.code });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : '';
    const rawType = err instanceof Error ? err.constructor.name : typeof err;
    console.error('[stripe] portal error:', { message, type: rawType, stack });
    res.status(500).json({ error: `Failed to create customer portal session: ${message}` });
  }
});

function extractEventContext(event: Stripe.Event): {
  workspaceId: string | null;
  customerId: string | null;
  subscriptionId: string | null;
} {
  const object = event.data.object as unknown as Record<string, unknown>;
  const metadata = (object.metadata && typeof object.metadata === 'object'
    ? object.metadata
    : null) as Record<string, unknown> | null;

  const workspaceId =
    (typeof object.client_reference_id === 'string' ? object.client_reference_id : null) ||
    (typeof metadata?.workspace_id === 'string' ? metadata.workspace_id : null);

  let customerId = asStringId(object.customer);
  let subscriptionId = asStringId(object.subscription);

  if (!subscriptionId && event.type.startsWith('customer.subscription.')) {
    subscriptionId = typeof object.id === 'string' ? object.id : null;
  }

  if (!customerId && event.type.startsWith('customer.subscription.')) {
    customerId = asStringId(object.customer);
  }

  if (!subscriptionId && event.type.startsWith('invoice.')) {
    const parent = (object.parent && typeof object.parent === 'object'
      ? object.parent
      : null) as { subscription_details?: { subscription?: unknown } } | null;
    subscriptionId = asStringId(parent?.subscription_details?.subscription);
  }

  return { workspaceId, customerId, subscriptionId };
}

/**
 * Quinn Q-20260610-011: scrub PII from Stripe events before persisting to
 * stripe_events.payload. The raw Stripe event for checkout/subscription/
 * invoice types includes customer email, name, address, phone, IP from the
 * checkout, sometimes card last 4 + brand on payment_method chains, and the
 * `request` field with the user-agent. We don't need any of that for
 * idempotency or replay debugging — we just need the object id, status,
 * metadata, period boundaries, and the ids we already extract.
 *
 * GDPR/CCPA: deletion requests no longer need to scrub stripe_events.
 * SOC 2: payment-card-adjacent data ("last 4") isn't in a generic events log.
 * Storage: payload row shrinks 10-50x.
 */
function scrubEventPayload(event: Stripe.Event): Record<string, unknown> {
  const object = (event.data.object ?? {}) as unknown as Record<string, unknown>;

  // Allowlist of object fields we actually consume in handlers. Anything not
  // in this list is dropped.
  const safeObject: Record<string, unknown> = {
    id: typeof object.id === 'string' ? object.id : null,
    status: typeof object.status === 'string' ? object.status : null,
    customer: asStringId(object.customer), // id-only, no embedded customer object
    subscription: asStringId(object.subscription),
    client_reference_id:
      typeof object.client_reference_id === 'string' ? object.client_reference_id : null,
    metadata: object.metadata && typeof object.metadata === 'object' ? object.metadata : null,
    current_period_start:
      typeof object.current_period_start === 'number' ? object.current_period_start : null,
    current_period_end:
      typeof object.current_period_end === 'number' ? object.current_period_end : null,
    cancel_at_period_end:
      typeof object.cancel_at_period_end === 'boolean' ? object.cancel_at_period_end : null,
    canceled_at: typeof object.canceled_at === 'number' ? object.canceled_at : null,
    trial_end: typeof object.trial_end === 'number' ? object.trial_end : null,
    mode: typeof object.mode === 'string' ? object.mode : null,
    payment_status: typeof object.payment_status === 'string' ? object.payment_status : null,
  };

  // subscription.items[].price id + quantity (needed for downstream tier
  // inference), nothing else.
  if (object.items && typeof object.items === 'object') {
    const items = (object.items as { data?: unknown }).data;
    if (Array.isArray(items)) {
      safeObject.items = {
        data: items.map((item) => {
          const i = (item ?? {}) as Record<string, unknown>;
          const price = (i.price ?? {}) as Record<string, unknown>;
          return {
            id: typeof i.id === 'string' ? i.id : null,
            quantity: typeof i.quantity === 'number' ? i.quantity : null,
            price: {
              id: typeof price.id === 'string' ? price.id : null,
              recurring: price.recurring ?? null,
              unit_amount: typeof price.unit_amount === 'number' ? price.unit_amount : null,
              currency: typeof price.currency === 'string' ? price.currency : null,
            },
          };
        }),
      };
    }
  }

  // invoice.parent.subscription_details.subscription (used by
  // extractEventContext for invoice events).
  if (object.parent && typeof object.parent === 'object') {
    const parent = object.parent as { subscription_details?: { subscription?: unknown } };
    if (parent.subscription_details?.subscription !== undefined) {
      safeObject.parent = {
        subscription_details: {
          subscription: asStringId(parent.subscription_details.subscription),
        },
      };
    }
  }

  return {
    id: event.id,
    type: event.type,
    created: event.created,
    livemode: event.livemode,
    api_version: event.api_version,
    data: { object: safeObject },
    // Intentionally omit: event.request (has IP/idempotency key).
  };
}

async function handleCheckoutSessionCompleted(event: Stripe.Event, stripe: Stripe): Promise<void> {
  const session = event.data.object as Stripe.Checkout.Session;
  const workspaceId =
    (typeof session.client_reference_id === 'string' ? session.client_reference_id : null) ||
    (typeof session.metadata?.workspace_id === 'string' ? session.metadata.workspace_id : null);
  const subscriptionId = asStringId(session.subscription);
  const customerId = asStringId(session.customer);
  const sessionTier = session.metadata?.tier === 'team' ? 'team' : 'pro';
  const sessionSeats = Math.max(3, Math.floor(Number(session.metadata?.seats) || 3));
  const sessionExtraAiWorkspaces = Math.max(0, Math.floor(Number(session.metadata?.extra_ai_workspaces) || 0));
  const sessionExtraWorkspacePack = Math.max(0, Math.floor(Number(session.metadata?.extra_workspace_pack) || 0));

  if (!workspaceId || !subscriptionId) {
    console.warn('[stripe] checkout.session.completed missing workspace or subscription', {
      eventId: event.id,
      workspaceId,
      subscriptionId,
    });
    return;
  }

  const { data: workspaceData, error: workspaceError } = await supabaseAdmin
    .from('workspaces')
    .select('id, owner_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if (workspaceError || !workspaceData) {
    console.warn('[stripe] checkout.session.completed workspace not found', {
      eventId: event.id,
      workspaceId,
      error: workspaceError?.message,
    });
    return;
  }

  const ownerId = (workspaceData as { owner_id?: string }).owner_id;
  if (!ownerId) {
    console.warn('[stripe] checkout.session.completed workspace missing owner', { eventId: event.id, workspaceId });
    return;
  }

  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const period = getSubscriptionPeriodBounds(subscription);
  const nextStatus: PlanStatus = subscription.status === 'trialing' ? 'trialing' : 'active';
  const entitled = nextStatus === 'active' || nextStatus === 'trialing' || nextStatus === 'past_due';
  const legacyPlan: 'free' | 'pro' = entitled ? 'pro' : 'free';
  const aiWorkspaceQuota = sessionTier === 'team' ? sessionSeats : 1 + sessionExtraAiWorkspaces;
  const workspaceQuota = sessionTier === 'team' ? 9999 : 5 + (sessionExtraWorkspacePack * 5);

  await upsertAccountBilling(ownerId, {
    tier: sessionTier === 'team' ? 'professional' : 'pro',
    plan_status: nextStatus,
    workspace_quota: workspaceQuota,
    ai_workspace_quota: aiWorkspaceQuota,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscription.id,
    plan_renewed_at: unixSecondsToIso(period.currentPeriodStart),
    plan_renews_at: unixSecondsToIso(period.currentPeriodEnd),
    // Trial dedupe: record that this account has consumed its trial so a
    // later cancel -> resubscribe can't mint a second one. Only ever sets the
    // stamp (upsertAccountBilling preserves an existing value); passing
    // undefined when not trialing leaves it untouched.
    trial_used_at: nextStatus === 'trialing' ? new Date().toISOString() : undefined,
  });

  await updateLegacyWorkspacesByOwner(ownerId, {
    plan: legacyPlan,
    plan_status: nextStatus,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscription.id,
    plan_renewed_at: unixSecondsToIso(period.currentPeriodStart),
    plan_renews_at: unixSecondsToIso(period.currentPeriodEnd),
  });

  await setPrimaryWorkspaceAiEnabled(ownerId, entitled);
}

async function handleSubscriptionUpdated(event: Stripe.Event): Promise<void> {
  const subscription = event.data.object as Stripe.Subscription;
  const subscriptionId = subscription.id;
  const customerId = asStringId(subscription.customer);
  if (!subscriptionId) return;

  const planStatus = normalizePlanStatus(subscription.status);
  const period = getSubscriptionPeriodBounds(subscription);
  const ownerId = await resolveBillingUserId(subscriptionId, customerId);
  const isEntitled = ['active', 'trialing', 'past_due'].includes(planStatus);
  const legacyPlan: 'free' | 'pro' = isEntitled ? 'pro' : 'free';
  const metadata = (subscription.metadata ?? {}) as Record<string, string>;
  const subscriptionTier = metadata.tier === 'team' ? 'team' : 'pro';
  const subscriptionSeats = subscriptionTier === 'team'
    ? readLiveTeamSeats(subscription, Number(metadata.seats))
    : Math.max(3, Math.floor(Number(metadata.seats) || 3));
  const subscriptionExtraAiWorkspaces = Math.max(0, Math.floor(Number(metadata.extra_ai_workspaces) || 0));
  const subscriptionExtraWorkspacePack = Math.max(0, Math.floor(Number(metadata.extra_workspace_pack) || 0));
  const aiWorkspaceQuota = isEntitled
    ? (subscriptionTier === 'team' ? subscriptionSeats : 1 + subscriptionExtraAiWorkspaces)
    : 0;
  const workspaceQuota = isEntitled
    ? (subscriptionTier === 'team' ? 9999 : 5 + (subscriptionExtraWorkspacePack * 5))
    : 1;

  if (ownerId) {
    const accountPatch: Partial<AccountBillingRow> = {
      plan_status: planStatus,
      stripe_customer_id: customerId,
      stripe_subscription_id: subscriptionId,
      plan_renewed_at: unixSecondsToIso(period.currentPeriodStart),
      plan_renews_at: unixSecondsToIso(period.currentPeriodEnd),
      tier: isEntitled ? (subscriptionTier === 'team' ? 'professional' : 'pro') : 'free',
      workspace_quota: workspaceQuota,
      ai_workspace_quota: aiWorkspaceQuota,
      // Trial dedupe: stamp first time we see a trialing subscription.
      trial_used_at: planStatus === 'trialing' ? new Date().toISOString() : undefined,
    };

    await upsertAccountBilling(ownerId, accountPatch);

    await updateLegacyWorkspacesByOwner(ownerId, {
      plan: legacyPlan,
      plan_status: planStatus,
      stripe_customer_id: customerId,
      stripe_subscription_id: subscriptionId,
      plan_renewed_at: unixSecondsToIso(period.currentPeriodStart),
      plan_renews_at: unixSecondsToIso(period.currentPeriodEnd),
    });

    await setPrimaryWorkspaceAiEnabled(ownerId, isEntitled);
    return;
  }

  await updateLegacyWorkspacesBySubscription(subscriptionId, {
    plan: legacyPlan,
    plan_status: planStatus,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscriptionId,
    plan_renewed_at: unixSecondsToIso(period.currentPeriodStart),
    plan_renews_at: unixSecondsToIso(period.currentPeriodEnd),
  });
}

async function handleSubscriptionDeleted(event: Stripe.Event): Promise<void> {
  const subscription = event.data.object as Stripe.Subscription;
  const subscriptionId = subscription.id;
  const customerId = asStringId(subscription.customer);
  if (!subscriptionId) return;

  const ownerId = await resolveBillingUserId(subscriptionId, customerId);

  if (ownerId) {
    await upsertAccountBilling(ownerId, {
      tier: 'free',
      plan_status: 'canceled',
      workspace_quota: 1,
      ai_workspace_quota: 0,
      stripe_customer_id: customerId,
      stripe_subscription_id: null,
      plan_renewed_at: null,
      plan_renews_at: null,
    });

    await setPrimaryWorkspaceAiEnabled(ownerId, false);

    await updateLegacyWorkspacesByOwner(ownerId, {
      plan: 'free',
      plan_status: 'canceled',
      stripe_customer_id: customerId,
      stripe_subscription_id: null,
      plan_renewed_at: null,
      plan_renews_at: null,
    });
    return;
  }

  await updateLegacyWorkspacesBySubscription(subscriptionId, {
    plan: 'free',
    plan_status: 'canceled',
    stripe_customer_id: customerId,
    stripe_subscription_id: null,
    plan_renewed_at: null,
    plan_renews_at: null,
  });
}

async function handleTrialWillEnd(event: Stripe.Event, stripe: Stripe): Promise<void> {
  try {
    const subscription = event.data.object as Stripe.Subscription;
    const customerId = asStringId(subscription.customer);
    if (!customerId) {
      console.warn('[stripe] trial_will_end: missing customer id', { eventId: event.id, subscriptionId: subscription.id });
      return;
    }

    const customer = await stripe.customers.retrieve(customerId);
    if (!customer || customer.deleted) return;

    const email = (customer as Stripe.Customer).email;
    const name = (customer as Stripe.Customer).name ?? '';
    if (!email) {
      console.warn('[stripe] trial_will_end: customer has no email', { customerId });
      return;
    }

    let monthlyCents = 0;
    for (const item of subscription.items.data) {
      const unit = item.price.unit_amount ?? 0;
      const qty = item.quantity ?? 1;
      const interval = item.price.recurring?.interval ?? 'month';
      const ic = item.price.recurring?.interval_count ?? 1;
      let cents = unit * qty;
      if (interval === 'year') cents = cents / (12 * ic);
      else cents = cents / ic;
      monthlyCents += cents;
    }
    const amount = (Math.round(monthlyCents) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });

    const endDate = subscription.trial_end
      ? new Date(subscription.trial_end * 1000).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : 'soon';

    let billingUrl = 'https://queu.app/settings?tab=billing';
    try {
      const appUrl = getAppUrl();
      if (!appUrl) {
        console.warn('[stripe] trial_will_end: app URL missing, using fallback billing URL');
      } else {
        billingUrl = `${appUrl}/settings?tab=billing`;
      }
    } catch (err) {
      console.warn('[stripe] trial_will_end: failed to resolve app URL, using fallback billing URL', {
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      console.warn('[stripe] trial_will_end: RESEND_API_KEY not set; skipping email');
      return;
    }

    const firstName = name ? name.split(' ')[0] : 'there';
    const subject = 'Your Queu Pro trial ends in 3 days';
    const html = `<!DOCTYPE html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1a1a1a;line-height:1.6;">
      <p>Hi ${firstName},</p>
      <p>Your 14-day Queu Pro trial ends on <strong>${endDate}</strong>. On that day your card will be charged <strong>$${amount}/mo</strong> and your Pro features (AI assistant, auto-prep, briefings) keep working - no action needed to continue.</p>
      <p>If Queu Pro isn't for you, you can cancel anytime before then with no charge:</p>
      <p><a href="${billingUrl}" style="display:inline-block;background:#7C3AED;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Manage billing</a></p>
      <p style="color:#666;font-size:13px;">Questions? Just reply to this email.</p>
      <p style="color:#666;font-size:13px;">- The Queu team</p>
    </body></html>`;

    const resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'Queu <invites@queu.app>', to: [email], subject, html }),
    });

    if (!resendResponse.ok) {
      const errBody = await resendResponse.text();
      console.error('[stripe] trial_will_end: resend send failed', { status: resendResponse.status, body: errBody });
      return;
    }

    console.log('[stripe] trial_will_end reminder sent', { customerId, endDate });
  } catch (err) {
    console.error('[stripe] handleTrialWillEnd failed', err instanceof Error ? err.message : String(err));
  }
}

async function handleInvoicePaymentStatus(event: Stripe.Event, status: PlanStatus): Promise<void> {
  const invoice = event.data.object as Stripe.Invoice;
  const subscriptionId = getInvoiceSubscriptionId(invoice);
  if (!subscriptionId) {
    console.warn('[stripe] invoice event missing subscription id', { eventId: event.id, type: event.type });
    return;
  }

  const customerId = asStringId(invoice.customer);
  const ownerId = await resolveBillingUserId(subscriptionId, customerId);

  if (ownerId) {
    await upsertAccountBilling(ownerId, { plan_status: status, stripe_customer_id: customerId });
    await updateLegacyWorkspacesByOwner(ownerId, { plan_status: status, stripe_customer_id: customerId });
    return;
  }

  await updateLegacyWorkspacesBySubscription(subscriptionId, { plan_status: status, stripe_customer_id: customerId });
}

export async function stripeWebhookHandler(req: Request, res: Response) {
  const stripe = getStripeClient();
  if (!stripe) {
    res.status(503).json({ error: 'Stripe is not configured' });
    return;
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    res.status(503).json({ error: 'STRIPE_WEBHOOK_SECRET is not configured' });
    return;
  }

  const signature = req.headers['stripe-signature'];
  if (typeof signature !== 'string' || !signature) {
    res.status(400).json({ error: 'Missing Stripe signature header' });
    return;
  }

  const rawBody = Buffer.isBuffer(req.body)
    ? req.body
    : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid webhook signature';
    res.status(400).json({ error: message });
    return;
  }

  const context = extractEventContext(event);
  // Quinn Q-20260610-011: scrub PII before persisting. The handlers below
  // still receive the FULL event object (they need name/email to set up
  // billing) — only the persisted payload is scrubbed.
  const scrubbedPayload = scrubEventPayload(event);
  const { error: insertError } = await supabaseAdmin
    .from('stripe_events')
    .insert({
      id: event.id,
      type: event.type,
      workspace_id: context.workspaceId,
      customer_id: context.customerId,
      subscription_id: context.subscriptionId,
      // scrubEventPayload returns Record<string, unknown>; the column is jsonb
      // (typed Json). The scrubbed Stripe event is JSON-serializable by
      // construction, so this cast is safe and replaces the old `as any`.
      payload: scrubbedPayload as Json,
    });

  if (insertError) {
    if (insertError.code === '23505') {
      const { data: existing } = await supabaseAdmin
        .from('stripe_events')
        .select('processed_at')
        .eq('id', event.id)
        .maybeSingle();
      if (existing?.processed_at) {
        res.json({ received: true, duplicate: true, alreadyProcessed: true });
        return;
      }
    } else {
      console.error('[stripe] failed to persist event:', insertError);
      res.status(500).json({ error: 'Failed to persist webhook event' });
      return;
    }
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
        await handleCheckoutSessionCompleted(event, stripe);
        break;
      case 'customer.subscription.updated':
        await handleSubscriptionUpdated(event);
        break;
      case 'customer.subscription.deleted':
        await handleSubscriptionDeleted(event);
        break;
      case 'customer.subscription.trial_will_end':
        await handleTrialWillEnd(event, stripe);
        break;
      case 'invoice.payment_failed':
        await handleInvoicePaymentStatus(event, 'past_due');
        break;
      case 'invoice.payment_succeeded':
        await handleInvoicePaymentStatus(event, 'active');
        break;
      default:
        console.log('[stripe] unhandled event type:', event.type);
    }

    const { error: processedError } = await supabaseAdmin
      .from('stripe_events')
      .update({ processed_at: new Date().toISOString() })
      .eq('id', event.id);

    if (processedError) {
      throw new Error(processedError.message);
    }

    res.status(200).json({ received: true });
  } catch (err) {
    console.error('[stripe] webhook processing failed:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
}
