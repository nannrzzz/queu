import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';

// Always resolve .env.local relative to the project root (one level up from server/)
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { aiRouter } from './routes/ai.ts';
import { calendarRouter } from './routes/calendar.ts';
import zoomRouter from './routes/zoom.ts';
import { brainDumpRouter } from './routes/brainDump.ts';
import { meetingsRouter } from './routes/meetings.ts';
import { workspaceRouter } from './routes/workspace.ts';
import { adminRouter } from './routes/admin.ts';
import { betaInviteRouter } from './routes/betaInvite.ts';
import { taskRulesRouter } from './routes/taskRules.ts';
import { tasksRouter } from './routes/tasks.ts';
import { tokensRouter } from './routes/tokens.ts';
import { oauthRouter } from './routes/oauth.ts';
import { mcpHandler } from './lib/mcp.ts';
import './lib/mcpTools.ts';

const app = express();
const PORT = Number(process.env.PORT ?? 3001);

const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:5173',
  // Production — set ALLOWED_ORIGIN env var to your Vercel URL, e.g. https://queu.vercel.app
  process.env.ALLOWED_ORIGIN,
].filter(Boolean) as string[];

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use('/api/ai', aiRouter);
app.use('/api/calendar', calendarRouter);
app.use('/api/zoom', zoomRouter);
app.use('/api/brain-dump', brainDumpRouter);
app.use('/api/meetings', meetingsRouter);
app.use('/api/workspace', workspaceRouter);
app.use('/api/admin', adminRouter);
app.use('/api/beta-invite', betaInviteRouter);
app.use('/api/task-rules', taskRulesRouter);
app.use('/api/tasks', tasksRouter);
app.use('/api/tokens', tokensRouter);
app.use('/', oauthRouter);
app.post('/api/mcp', mcpHandler);

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    ts: new Date().toISOString(),
    hasOpenAIKey: !!process.env.OPENAI_API_KEY,
    cwd: process.cwd(),
  });
});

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
