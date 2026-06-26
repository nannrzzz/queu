import { Router, type Request, type Response } from 'express';
import { createClerkClient, verifyToken } from '@clerk/backend';
import Stripe from 'stripe';
import { ADMIN_USER_IDS } from '../lib/admins.ts';
import { getEmailPreviews } from '../lib/email/templates.ts';
import { supabaseAdmin } from '../lib/supabase.ts';

export const adminRouter = Router();
let adminStripeClient: Stripe | null = null;

function getAdminStripeClient(): Stripe | null {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return null;
  if (!adminStripeClient) adminStripeClient = new Stripe(secretKey);
  return adminStripeClient;
}

async function verifyAdminToken(authHeader: string | undefined): Promise<string | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  try {
    const verified = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
    return verified.sub ?? null;
  } catch {
    return null;
  }
}

// Real MRR from Stripe: sum of active subscriptions' monthly-normalized
// amounts (includes seats + add-ons). Returns dollars, or null if Stripe
// isn't configured / the call fails (so analytics still renders without it).
async function computeStripeMrr(): Promise<number | null> {
  const stripe = getAdminStripeClient();
  if (!stripe) return null;
  try {
    let totalCents = 0;
    // Beta scale: one page (100) is plenty. If active subs exceed 100,
    // paginate with starting_after using the last item's id.
    const subs = await stripe.subscriptions.list({ status: 'active', limit: 100 });
    for (const sub of subs.data) {
      for (const item of sub.items.data) {
        const price = item.price;
        const unitAmount = price.unit_amount ?? 0; // cents
        const quantity = item.quantity ?? 1;
        const interval = price.recurring?.interval ?? 'month';
        const intervalCount = price.recurring?.interval_count ?? 1;
        let monthlyCents = unitAmount * quantity;
        if (interval === 'year') monthlyCents = monthlyCents / (12 * intervalCount);
        else if (interval === 'week') monthlyCents = (monthlyCents * 52) / 12 / intervalCount;
        else if (interval === 'day') monthlyCents = (monthlyCents * 365) / 12 / intervalCount;
        else monthlyCents = monthlyCents / intervalCount; // month
        totalCents += monthlyCents;
      }
    }
    return Math.round(totalCents) / 100;
  } catch (err) {
    console.error('[admin/analytics] Stripe MRR failed', err instanceof Error ? err.message : String(err));
    return null;
  }
}

// ─── GET /api/admin/users ─────────────────────────────────────────────────────
// Returns Clerk user list (name + email + id) for the admin panel.
// Only callable by an admin — verified via Authorization: Bearer <Clerk JWT>.

adminRouter.get('/users', async (req: Request, res: Response) => {
  const requestingUserId = await verifyAdminToken(req.headers['authorization']);
  if (!requestingUserId || !ADMIN_USER_IDS.has(requestingUserId)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    res.status(500).json({ error: 'CLERK_SECRET_KEY not configured' });
    return;
  }

  try {
    const clerk = createClerkClient({ secretKey });

    // Clerk paginates at 500 max per call — fine for beta scale
    const response = await clerk.users.getUserList({ limit: 500, offset: 0 });
    const users = response.data.map((u) => ({
      id: u.id,
      name: [u.firstName, u.lastName].filter(Boolean).join(' ') || null,
      email: u.emailAddresses[0]?.emailAddress ?? null,
      imageUrl: u.imageUrl,
      createdAt: new Date(u.createdAt).toISOString(),
      lastSignIn: u.lastSignInAt ? new Date(u.lastSignInAt).toISOString() : null,
    }));

    res.json({ users });
  } catch (err) {
    console.error('[admin/users]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'admin/users' }, extra: { requestingUserId } });
    res.status(500).json({ error: 'Failed to fetch users from Clerk' });
  }
});

// ─── GET /api/admin/stats ─────────────────────────────────────────────────────
// Returns platform-wide totals for the admin stats cards.
// Only callable by an admin — verified via Authorization: Bearer <Clerk JWT>.

adminRouter.get('/stats', async (req: Request, res: Response) => {
  const requestingUserId = await verifyAdminToken(req.headers['authorization']);
  if (!requestingUserId || !ADMIN_USER_IDS.has(requestingUserId)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  try {
    const [tasksResult, notesResult, dumpsResult, usersResult] = await Promise.all([
      supabaseAdmin.from('tasks').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('notes').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('brain_dump_sessions').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('tasks').select('user_id'),
    ]);

    const firstError = tasksResult.error ?? notesResult.error ?? dumpsResult.error ?? usersResult.error;
    if (firstError) {
      throw firstError;
    }

    const users = new Set(
      (usersResult.data ?? [])
        .map((row) => (row as { user_id: string | null }).user_id)
        .filter((userId): userId is string => typeof userId === 'string' && userId.length > 0)
    ).size;

    res.json({
      users,
      tasks: tasksResult.count ?? 0,
      notes: notesResult.count ?? 0,
      brainDumps: dumpsResult.count ?? 0,
    });
  } catch (err) {
    console.error('[admin/stats]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'admin/stats' }, extra: { requestingUserId } });
    res.status(500).json({ error: 'Failed to fetch admin stats' });
  }
});

adminRouter.get('/mcp-usage', async (req: Request, res: Response) => {
  const requestingUserId = await verifyAdminToken(req.headers['authorization']);
  if (!requestingUserId || !ADMIN_USER_IDS.has(requestingUserId)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  try {
    const now = Date.now();
    const since30Iso = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    const since7Ms = now - 7 * 24 * 60 * 60 * 1000;

    const [auditAggResult, recentResult, tokensResult] = await Promise.all([
      supabaseAdmin
        .from('mcp_audit_log')
        .select('tool_name, result_status, user_id, created_at')
        .gte('created_at', since30Iso),
      supabaseAdmin
        .from('mcp_audit_log')
        .select('id, tool_name, result_status, user_id, workspace_id, duration_ms, error_message, created_at')
        .order('created_at', { ascending: false })
        .limit(50),
      supabaseAdmin
        .from('personal_access_tokens')
        .select('id, name, token_prefix, user_id, workspace_id, last_used_at, created_at, revoked_at')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    const firstError = auditAggResult.error ?? recentResult.error ?? tokensResult.error;
    if (firstError) {
      throw firstError;
    }

    type AuditRow = {
      tool_name: string;
      result_status: string;
      user_id: string | null;
      created_at: string;
    };

    const auditRows = (auditAggResult.data ?? []) as AuditRow[];
    const calls30d = auditRows.length;

    let calls7d = 0;
    let success = 0;
    let error = 0;
    let rateLimited = 0;
    const toolCounts = new Map<string, number>();
    const uniqueUsersSet = new Set<string>();

    for (const row of auditRows) {
      const createdAtMs = new Date(row.created_at).getTime();
      if (Number.isFinite(createdAtMs) && createdAtMs >= since7Ms) {
        calls7d += 1;
      }

      if (row.result_status === 'success') success += 1;
      else if (row.result_status === 'error') error += 1;
      else if (row.result_status === 'rate_limited') rateLimited += 1;

      if (row.user_id) uniqueUsersSet.add(row.user_id);

      toolCounts.set(row.tool_name, (toolCounts.get(row.tool_name) ?? 0) + 1);
    }

    const topTools = Array.from(toolCounts.entries())
      .map(([tool, count]) => ({ tool, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    res.json({
      summary: {
        calls7d,
        calls30d,
        success,
        error,
        rateLimited,
        uniqueUsers: uniqueUsersSet.size,
        topTools,
      },
      recent: recentResult.data ?? [],
      tokens: tokensResult.data ?? [],
    });
  } catch (err) {
    console.error('[admin/mcp-usage]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'admin/mcp-usage' }, extra: { requestingUserId } });
    res.status(500).json({ error: 'Failed to fetch admin MCP usage' });
  }
});

adminRouter.get('/email-preview', async (req: Request, res: Response) => {
  const userId = await verifyAdminToken(req.headers['authorization']);
  if (!userId || !ADMIN_USER_IDS.has(userId)) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }
  res.json({ previews: getEmailPreviews() });
});

adminRouter.get('/analytics', async (req: Request, res: Response) => {
  const requestingUserId = await verifyAdminToken(req.headers['authorization']);
  if (!requestingUserId || !ADMIN_USER_IDS.has(requestingUserId)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    res.status(500).json({ error: 'CLERK_SECRET_KEY not configured' });
    return;
  }

  try {
    const dayMs = 24 * 60 * 60 * 1000;
    const nowMs = Date.now();
    const signupsDates = Array.from({ length: 90 }, (_, index) =>
      new Date(nowMs - (89 - index) * dayMs).toISOString().slice(0, 10)
    );
    const usageDates = Array.from({ length: 30 }, (_, index) =>
      new Date(nowMs - (29 - index) * dayMs).toISOString().slice(0, 10)
    );

    const clerk = createClerkClient({ secretKey });
    const { data: clerkUsers } = await clerk.users.getUserList({ limit: 500, offset: 0 });

    const signups = clerkUsers.length;
    const activeUsers7dCutoff = nowMs - 7 * dayMs;
    const activeUsers30dCutoff = nowMs - 30 * dayMs;

    const signupsMap = new Map<string, number>(signupsDates.map((date) => [date, 0]));
    let activeUsers7d = 0;
    let activeUsers30d = 0;

    for (const user of clerkUsers) {
      const createdDate = new Date(user.createdAt).toISOString().slice(0, 10);
      if (signupsMap.has(createdDate)) {
        signupsMap.set(createdDate, (signupsMap.get(createdDate) ?? 0) + 1);
      }

      if (typeof user.lastSignInAt === 'number') {
        if (user.lastSignInAt >= activeUsers7dCutoff) activeUsers7d += 1;
        if (user.lastSignInAt >= activeUsers30dCutoff) activeUsers30d += 1;
      }
    }

    const usageStartIso = new Date(nowMs - 30 * dayMs).toISOString();

    const [
      tasksResult,
      notesResult,
      brainDumpsResult,
      meetingsResult,
      workspacesResult,
      aiWorkspacesResult,
      billingResult,
      taskUsageResult,
      noteUsageResult,
      meetingUsageResult,
      mrr,
    ] = await Promise.all([
      supabaseAdmin.from('tasks').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('notes').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('brain_dump_sessions').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('meetings').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('workspaces').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('workspace_ai_state').select('*', { count: 'exact', head: true }).eq('ai_enabled', true),
      supabaseAdmin.from('account_billing').select('tier, plan_status'),
      supabaseAdmin.from('tasks').select('created_at').gte('created_at', usageStartIso),
      supabaseAdmin.from('notes').select('created_at').gte('created_at', usageStartIso),
      supabaseAdmin.from('meetings').select('created_at').gte('created_at', usageStartIso),
      computeStripeMrr(),
    ]);

    const firstError =
      tasksResult.error ??
      notesResult.error ??
      brainDumpsResult.error ??
      meetingsResult.error ??
      workspacesResult.error ??
      aiWorkspacesResult.error ??
      billingResult.error ??
      taskUsageResult.error ??
      noteUsageResult.error ??
      meetingUsageResult.error;

    if (firstError) {
      throw firstError;
    }

    const billingRows = (billingResult.data ?? []) as Array<{ tier: string | null; plan_status: string | null }>;
    const payingRows = billingRows.filter((row) => row.tier !== 'free');
    const payingCustomers = payingRows.length;
    const plans = {
      free: Math.max(0, signups - payingCustomers),
      pro: billingRows.filter((row) => row.tier === 'pro').length,
      professional: billingRows.filter((row) => row.tier === 'professional').length,
    };
    const planStatus: Record<string, number> = {};
    for (const row of payingRows) {
      const status = typeof row.plan_status === 'string' && row.plan_status.length > 0 ? row.plan_status : 'unknown';
      planStatus[status] = (planStatus[status] ?? 0) + 1;
    }

    // JS-side bucketing is fine at beta scale; if row counts grow, move this to SQL date_trunc aggregation.
    const usageMap = new Map<string, { tasks: number; notes: number; meetings: number }>(
      usageDates.map((date) => [date, { tasks: 0, notes: 0, meetings: 0 }])
    );

    const addUsageRows = (
      rows: Array<{ created_at: string | null }> | null,
      key: 'tasks' | 'notes' | 'meetings'
    ) => {
      for (const row of rows ?? []) {
        if (!row.created_at) continue;
        const date = new Date(row.created_at).toISOString().slice(0, 10);
        const bucket = usageMap.get(date);
        if (bucket) bucket[key] += 1;
      }
    };

    addUsageRows((taskUsageResult.data ?? []) as Array<{ created_at: string | null }>, 'tasks');
    addUsageRows((noteUsageResult.data ?? []) as Array<{ created_at: string | null }>, 'notes');
    addUsageRows((meetingUsageResult.data ?? []) as Array<{ created_at: string | null }>, 'meetings');

    const signupsSeries = signupsDates.map((date) => ({
      date,
      count: signupsMap.get(date) ?? 0,
    }));
    const usageSeries = usageDates.map((date) => ({
      date,
      tasks: usageMap.get(date)?.tasks ?? 0,
      notes: usageMap.get(date)?.notes ?? 0,
      meetings: usageMap.get(date)?.meetings ?? 0,
    }));

    res.json({
      totals: {
        signups,
        activeUsers7d,
        activeUsers30d,
        workspaces: workspacesResult.count ?? 0,
        aiWorkspaces: aiWorkspacesResult.count ?? 0,
        tasks: tasksResult.count ?? 0,
        notes: notesResult.count ?? 0,
        brainDumps: brainDumpsResult.count ?? 0,
        meetings: meetingsResult.count ?? 0,
      },
      payingCustomers,
      plans,
      planStatus,
      mrr,
      signupsSeries,
      usageSeries,
    });
  } catch (err) {
    console.error('[admin/analytics]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'admin/analytics' }, extra: { requestingUserId } });
    res.status(500).json({ error: 'Failed to fetch admin analytics' });
  }
});
