import { Router, type Request, type Response } from 'express';
import Stripe from 'stripe';
import { getClerkUser, verifyClerkJwt } from '../lib/auth.ts';
import { supabaseAdmin } from '../lib/supabase.ts';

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

interface WorkspaceBillingRow {
  id: string;
  owner_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
}

function getStripeClient(): Stripe | null {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return null;
  if (!stripeClient) stripeClient = new Stripe(secretKey);
  return stripeClient;
}

function getAppUrl(): string {
  const raw = (process.env.APP_URL || process.env.ALLOWED_ORIGIN || 'http://localhost:3000').trim();
  // Strip trailing slash + force a scheme. Stripe rejects URLs without an
  // explicit https:// prefix with `url_invalid: Invalid URL: An explicit
  // scheme (such as https) must be provided.` (Pass S1 prod 2026-06-08).
  const stripped = raw.replace(/\/$/, '');
  if (/^https?:\/\//i.test(stripped)) return stripped;
  // Localhost without scheme → http. Everything else → https.
  if (/^(localhost|127\.0\.0\.1)(:|$)/i.test(stripped)) return `http://${stripped}`;
  return `https://${stripped}`;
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

function getInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const parentSubscription = invoice.parent?.subscription_details?.subscription;
  if (parentSubscription) return asStringId(parentSubscription);

  // Compatibility fallback for older payload shapes that still include
  // `invoice.subscription` at the top level.
  const legacySubscription = (invoice as unknown as { subscription?: unknown }).subscription;
  return asStringId(legacySubscription);
}

async function getOwnedWorkspace(workspaceId: string, ownerId: string): Promise<WorkspaceBillingRow | null> {
  const { data, error } = await (supabaseAdmin as any)
    .from('workspaces')
    .select('id, owner_id, stripe_customer_id, stripe_subscription_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  const workspace = (data ?? null) as WorkspaceBillingRow | null;
  if (!workspace || workspace.owner_id !== ownerId) return null;
  return workspace;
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

stripeRouter.post('/checkout', async (req: Request, res: Response) => {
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

  const priceId = process.env.STRIPE_PRO_PRICE_ID;
  if (!priceId) {
    res.status(503).json({ error: 'STRIPE_PRO_PRICE_ID is not configured' });
    return;
  }

  try {
    const workspace = await getOwnedWorkspace(workspaceId, auth.userId);
    if (!workspace) {
      res.status(403).json({ error: 'Only the workspace owner can manage billing' });
      return;
    }

    let customerId = workspace.stripe_customer_id;
    if (!customerId) {
      const identity = await getCustomerIdentity(auth.userId);
      const customer = await stripe.customers.create({
        email: identity.email,
        name: identity.name,
        metadata: { workspace_id: workspaceId },
      });
      customerId = customer.id;

      const { error: updateError } = await (supabaseAdmin as any)
        .from('workspaces')
        .update({ stripe_customer_id: customerId })
        .eq('id', workspaceId);
      if (updateError) {
        throw new Error(updateError.message);
      }
    }

    const appUrl = getAppUrl();
    // Debug 2026-06-08: surface what we actually pass to Stripe so we can
    // diagnose 'Not a valid URL' in prod without Railway shell access.
    console.log('[stripe] checkout appUrl resolved:', {
      appUrl,
      rawAppUrlEnv: process.env.APP_URL,
      rawAllowedOriginEnv: process.env.ALLOWED_ORIGIN,
      successUrl: `${appUrl}/settings?tab=billing&checkout=success`,
    });
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      customer: customerId,
      client_reference_id: workspaceId,
      success_url: `${appUrl}/settings?tab=billing&checkout=success`,
      cancel_url: `${appUrl}/settings?tab=billing`,
      subscription_data: {
        metadata: {
          workspace_id: workspaceId,
        },
      },
    });

    if (!session.url) {
      res.status(500).json({ error: 'Checkout session did not include a redirect URL' });
      return;
    }

    res.json({ url: session.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : '';
    const rawType = err instanceof Error ? err.constructor.name : typeof err;
    console.error('[stripe] checkout error:', { message, type: rawType, stack });
    // Debug 2026-06-08: include resolved appUrl in the surfaced error so we
    // can diagnose without Railway shell access. Safe — owner-only endpoint.
    const debugAppUrl = getAppUrl();
    res.status(500).json({
      error: `Failed to create checkout session: ${message}`,
      debug: { appUrl: debugAppUrl, hasAppUrlEnv: !!process.env.APP_URL, hasAllowedOriginEnv: !!process.env.ALLOWED_ORIGIN },
    });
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
    const workspace = await getOwnedWorkspace(workspaceId, auth.userId);
    if (!workspace) {
      res.status(403).json({ error: 'Only the workspace owner can manage billing' });
      return;
    }

    if (!workspace.stripe_customer_id) {
      res.status(400).json({ error: 'No billing profile found for this workspace' });
      return;
    }

    const portal = await stripe.billingPortal.sessions.create({
      customer: workspace.stripe_customer_id,
      return_url: `${getAppUrl()}/settings?tab=billing`,
    });

    res.json({ url: portal.url });
  } catch (err) {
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

async function handleCheckoutSessionCompleted(event: Stripe.Event, stripe: Stripe): Promise<void> {
  const session = event.data.object as Stripe.Checkout.Session;
  const workspaceId =
    (typeof session.client_reference_id === 'string' ? session.client_reference_id : null) ||
    (typeof session.metadata?.workspace_id === 'string' ? session.metadata.workspace_id : null);
  const subscriptionId = asStringId(session.subscription);
  const customerId = asStringId(session.customer);

  if (!workspaceId || !subscriptionId) {
    console.warn('[stripe] checkout.session.completed missing workspace or subscription', {
      eventId: event.id,
      workspaceId,
      subscriptionId,
    });
    return;
  }

  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const period = getSubscriptionPeriodBounds(subscription);
  const nextStatus: PlanStatus = subscription.status === 'trialing' ? 'trialing' : 'active';

  const patch: Record<string, unknown> = {
    plan: 'pro',
    plan_status: nextStatus,
    stripe_subscription_id: subscription.id,
    plan_renewed_at: unixSecondsToIso(period.currentPeriodStart),
    plan_renews_at: unixSecondsToIso(period.currentPeriodEnd),
  };
  if (customerId) patch.stripe_customer_id = customerId;

  const { error } = await (supabaseAdmin as any)
    .from('workspaces')
    .update(patch)
    .eq('id', workspaceId);

  if (error) {
    throw new Error(error.message);
  }
}

async function handleSubscriptionUpdated(event: Stripe.Event): Promise<void> {
  const subscription = event.data.object as Stripe.Subscription;
  const subscriptionId = subscription.id;
  if (!subscriptionId) return;
  const period = getSubscriptionPeriodBounds(subscription);

  const { error } = await (supabaseAdmin as any)
    .from('workspaces')
    .update({
      plan: 'pro',
      plan_status: normalizePlanStatus(subscription.status),
      plan_renewed_at: unixSecondsToIso(period.currentPeriodStart),
      plan_renews_at: unixSecondsToIso(period.currentPeriodEnd),
    })
    .eq('stripe_subscription_id', subscriptionId);

  if (error) {
    throw new Error(error.message);
  }
}

async function handleSubscriptionDeleted(event: Stripe.Event): Promise<void> {
  const subscription = event.data.object as Stripe.Subscription;
  const subscriptionId = subscription.id;
  if (!subscriptionId) return;

  const update: Record<string, unknown> = {
    plan: 'free',
    plan_status: 'canceled',
    stripe_subscription_id: null,
  };
  const customerId = asStringId(subscription.customer);
  if (customerId) update.stripe_customer_id = customerId;

  const { error } = await (supabaseAdmin as any)
    .from('workspaces')
    .update(update)
    .eq('stripe_subscription_id', subscriptionId);

  if (error) {
    throw new Error(error.message);
  }
}

async function handleInvoicePaymentStatus(event: Stripe.Event, status: PlanStatus): Promise<void> {
  const invoice = event.data.object as Stripe.Invoice;
  const subscriptionId = getInvoiceSubscriptionId(invoice);
  if (!subscriptionId) {
    console.warn('[stripe] invoice event missing subscription id', { eventId: event.id, type: event.type });
    return;
  }

  const { error } = await (supabaseAdmin as any)
    .from('workspaces')
    .update({ plan_status: status })
    .eq('stripe_subscription_id', subscriptionId);

  if (error) {
    throw new Error(error.message);
  }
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
  const { error: insertError } = await (supabaseAdmin as any)
    .from('stripe_events')
    .insert({
      id: event.id,
      type: event.type,
      workspace_id: context.workspaceId,
      customer_id: context.customerId,
      subscription_id: context.subscriptionId,
      payload: event as unknown,
    });

  if (insertError) {
    if (insertError.code === '23505') {
      console.log('[stripe] duplicate event', event.id);
      res.status(200).json({ received: true });
      return;
    }

    console.error('[stripe] failed to persist event:', insertError);
    res.status(500).json({ error: 'Failed to persist webhook event' });
    return;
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
      case 'invoice.payment_failed':
        await handleInvoicePaymentStatus(event, 'past_due');
        break;
      case 'invoice.payment_succeeded':
        await handleInvoicePaymentStatus(event, 'active');
        break;
      default:
        console.log('[stripe] unhandled event type:', event.type);
    }

    const { error: processedError } = await (supabaseAdmin as any)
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
