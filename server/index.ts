import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import * as Sentry from '@sentry/node';

// Always resolve .env.local relative to the project root (one level up from server/)
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { aiRouter } from './routes/ai.ts';
import { calendarRouter } from './routes/calendar.ts';
import zoomRouter from './routes/zoom.ts';
import fathomOAuthRouter from './routes/fathom-oauth.ts';
import { fathomReviewRouter } from './routes/fathom-review.ts';
import { brainDumpRouter } from './routes/brainDump.ts';
import { meetingsRouter } from './routes/meetings.ts';
import { workspaceRouter } from './routes/workspace.ts';
import { adminRouter } from './routes/admin.ts';
import { usersRouter } from './routes/users.ts';
import { taskRulesRouter } from './routes/taskRules.ts';
import { tasksRouter } from './routes/tasks.ts';
import { tokensRouter } from './routes/tokens.ts';
import { notificationsRouter } from './routes/notifications.ts';
import { oauthRouter } from './routes/oauth.ts';
import { accountRouter } from './routes/account.ts';
import { stripeRouter, stripeWebhookHandler } from './routes/stripe.ts';
import { zoomWebhookHandler } from './routes/zoom-webhook.ts';
import { fathomWebhookHandler } from './routes/fathom-webhook.ts';
import { mcpHandler } from './lib/mcp.ts';
import { createRateLimit } from './lib/rateLimit.ts';
import { initServerSentry } from './lib/sentry.ts';
import './lib/mcpTools.ts';

initServerSentry();

// ─── Required-env preflight ─────────────────────────────────────────────────
// Closes Quinn QA M2 (5/22): the server used to silently fall back to the
// anon Supabase key if SUPABASE_SERVICE_KEY was unset, which meant some
// routes would succeed (RLS allowed them) and others would fail in confusing
// ways. Fail loud at boot instead.
//
// Skipped in NODE_ENV=test so CI smoke-server can boot with placeholder env.
if (process.env.NODE_ENV !== 'test') {
  const required: Array<{ key: string; hint: string }> = [
    { key: 'CLERK_SECRET_KEY', hint: 'Clerk dashboard → API Keys → Secret key' },
    { key: 'OPENAI_API_KEY', hint: 'OpenAI dashboard → API Keys' },
  ];
  // Supabase service key: accept either SUPABASE_SERVICE_KEY (preferred,
  // server-only) or SUPABASE_URL+SUPABASE_SERVICE_ROLE_KEY as a synonym some
  // env templates use. Falling back to VITE_SUPABASE_ANON_KEY is what M2
  // flagged — that's now refused.
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl) {
    console.error('[boot] FAIL: SUPABASE_URL (or VITE_SUPABASE_URL) is not set.');
    process.exit(1);
  }
  if (!supabaseServiceKey) {
    console.error('[boot] FAIL: SUPABASE_SERVICE_KEY is not set. The server requires the service-role key — anon key is not accepted (would silently degrade to RLS-gated reads for service-role writes).');
    console.error('       Set it in your Railway / .env.local from Supabase dashboard → Project Settings → API → service_role.');
    process.exit(1);
  }
  const missing = required.filter(({ key }) => !process.env[key]);
  if (missing.length > 0) {
    for (const { key, hint } of missing) {
      console.error(`[boot] FAIL: ${key} is not set. ${hint}`);
    }
    process.exit(1);
  }
}

const app = express();
app.disable('x-powered-by');
const PORT = Number(process.env.PORT ?? 3001);
const zoomWebhookLimiter = createRateLimit({ windowMs: 60_000, max: 20, name: 'zoom-webhook' });
const fathomWebhookLimiter = createRateLimit({ windowMs: 60_000, max: 60, name: 'fathom-webhook' });

const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:5173',
  // Production — set ALLOWED_ORIGIN env var to your Vercel URL, e.g. https://queu.vercel.app
  process.env.ALLOWED_ORIGIN,
].filter(Boolean) as string[];

app.use(cors({ origin: allowedOrigins }));
// Stripe + Zoom webhooks need raw body for signature verification — mount BEFORE express.json()
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), stripeWebhookHandler);
// Fathom/Zoom webhooks carry full meeting transcripts, which routinely exceed
// body-parser's default 100kb limit -> PayloadTooLargeError (413) before the
// handler runs, so nothing ingests. Raise the raw-body cap for these two.
app.post('/api/zoom/webhooks', zoomWebhookLimiter, express.raw({ type: 'application/json', limit: '10mb' }), zoomWebhookHandler);
app.post('/api/webhooks/fathom/:token', fathomWebhookLimiter, express.raw({ type: 'application/json', limit: '10mb' }), fathomWebhookHandler);
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Quinn Q-20260610-007 hardening: the ai / calendar / brainDump limiters
// moved INSIDE their routers so they run AFTER requireAuth and key off a
// verified Clerk user id (req.authUserId) instead of an unverified JWT sub
// claim. Email limiter stays here because send-debrief / send-digest live in
// the meetings router and we don't want to gate every meetings endpoint.
const emailLimiter = createRateLimit({ windowMs: 60_000, max: 5, name: 'email' });

app.use('/api/ai', aiRouter);
app.use('/api/calendar', calendarRouter);
app.use('/api/zoom', zoomRouter);
app.use('/api/fathom', fathomOAuthRouter);
app.use('/api/fathom', fathomReviewRouter);
app.use('/api/brain-dump', brainDumpRouter);
app.use('/api/meetings/send-debrief', emailLimiter);
app.use('/api/meetings/send-digest', emailLimiter);
app.use('/api/meetings', meetingsRouter);
app.use('/api/workspace', workspaceRouter);
app.use('/api/admin', adminRouter);
app.use('/api/users', usersRouter);
app.use('/api/account', accountRouter);
// Pass U6: /api/beta-gate and /api/beta-invite routers removed alongside
// the BetaGate UI component. The waitlist + beta_invites flow only made
// sense pre-Stripe-live; now anyone can sign up directly on the Free tier.
// The DB tables remain in place for historical records.
app.use('/api/task-rules', taskRulesRouter);
app.use('/api/tasks', tasksRouter);
app.use('/api/tokens', tokensRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/stripe', stripeRouter);
app.use('/', oauthRouter);
app.post('/api/mcp', mcpHandler);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

Sentry.setupExpressErrorHandler(app);

app.listen(PORT, () => {
  console.log(`✅ Queu API server running on http://localhost:${PORT}`);
  console.log(`   OpenAI key loaded: ${!!process.env.OPENAI_API_KEY}`);
  console.log(`   CWD: ${process.cwd()}`);

  // Warn loudly if the service key is missing — routes will silently fall back
  // to the anon key which goes through RLS and will fail on service-level operations.
  if (!process.env.SUPABASE_SERVICE_KEY) {
    console.warn('⚠️  SUPABASE_SERVICE_KEY is not set. Server routes will use the anon key,');
    console.warn('   which means RLS applies and service-level operations (invites, brain dump');
    console.warn('   commits, etc.) may fail silently. Set SUPABASE_SERVICE_KEY in .env.local.');
  }
});
