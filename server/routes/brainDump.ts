import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import OpenAI, { toFile } from 'openai';
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import { randomUUID } from 'crypto';
import { assertWorkspaceMember, requireAuth, verifyClerkJwt } from '../lib/auth.ts';
import { createRateLimit } from '../lib/rateLimit.ts';
import { AI_MODELS } from '../lib/aiModels.ts';
import type { Database } from '../../src/lib/database';

export const brainDumpRouter = Router();

// Quinn Q-20260610-007: auth runs BEFORE the limiter so the limiter keys off
// a verified Clerk user id instead of an unverified JWT `sub` claim.
brainDumpRouter.use(requireAuth);
brainDumpRouter.use(createRateLimit({ windowMs: 60_000, max: 20, name: 'brainDump' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
type TaskStatus = Database['public']['Tables']['tasks']['Row']['status'];

function getOpenAI() {
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

function resolveDefaultDue(setting: string, todayISO: string): string | null {
  const today = new Date(`${todayISO}T00:00:00Z`);
  const day = today.getUTCDay();
  const safeSetting = ['none', 'today', 'tomorrow', 'this_week', 'next_week'].includes(setting)
    ? setting
    : 'this_week';

  if (safeSetting === 'none') return null;
  if (safeSetting === 'today') return todayISO;

  const addDays = (base: Date, days: number) => new Date(base.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  if (safeSetting === 'tomorrow') return addDays(today, 1);

  const daysUntilFriday = (5 - day + 7) % 7;
  const thisFriday = addDays(today, daysUntilFriday === 0 ? 0 : daysUntilFriday);
  if (safeSetting === 'this_week') return thisFriday;

  return addDays(new Date(`${thisFriday}T00:00:00Z`), 7);
}

// ─── POST /api/brain-dump/transcribe ─────────────────────────────────────────
// Accepts: multipart/form-data with field "audio" (webm/mp4/wav/m4a blob)
// Returns: { transcript: string }

brainDumpRouter.post(
  '/transcribe',
  upload.single('audio'),
  async (req: Request, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'audio file required' });
      return;
    }

    try {
      const auth = await verifyClerkJwt(req);
      if (!auth) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const openai = getOpenAI();

      // Use OpenAI's toFile() helper, then normalize the file name to a
      // Whisper-friendly extension. Expo records on mobile as m4a/mp4 more
      // often than webm, so we keep those paths explicit instead of guessing.
      const extMap: Record<string, string> = {
        'audio/webm': 'webm',
        'audio/ogg': 'ogg',
        'audio/mp4': 'm4a',
        'audio/mpeg': 'mp3',
        'audio/mp3': 'mp3',
        'audio/wav': 'wav',
        'audio/x-wav': 'wav',
        'audio/m4a': 'm4a',
        'audio/x-m4a': 'm4a',
        'audio/aac': 'm4a',
        'audio/mp4a-latm': 'm4a',
      };
      const baseType = (req.file.mimetype || '').split(';')[0].trim().toLowerCase();
      const originalExt = path.extname(req.file.originalname || '').replace('.', '').toLowerCase();
      const ext = extMap[baseType] ?? originalExt ?? 'm4a';
      const audioFile = await toFile(req.file.buffer, `audio.${ext}`, {
        type: baseType || 'audio/m4a',
      });

      const transcription = await openai.audio.transcriptions.create({
        model: 'whisper-1',
        file: audioFile,
        response_format: 'text',
      });

      res.json({ transcript: transcription });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[brain-dump/transcribe]', message);
      const { captureException } = await import('@sentry/node');
      captureException(err, { tags: { route: 'brain-dump/transcribe' } });
      res.status(500).json({ error: 'Failed to transcribe audio' });
    }
  }
);

// ─── POST /api/brain-dump/extract ────────────────────────────────────────────
// Body: { transcript: string, workspaceId: string }
// Returns: { items: BrainDumpItem[] }

interface ExtractedItem {
  type: 'task' | 'note';
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  due_date: string | null;
  due_date_source: 'ai' | 'default' | 'none';
  category?: string | null;
  status?: string | null;
}

brainDumpRouter.post('/extract', async (req: Request, res: Response) => {
  const { transcript, workspaceId, projectNames } = req.body as {
    transcript: string;
    workspaceId: string;
    projectNames?: string[];
    defaultDue?: string;
  };

  if (!transcript?.trim()) {
    res.status(400).json({ error: 'transcript required' });
    return;
  }

  if (transcript.length > 6000) {
    res.status(400).json({ error: 'Transcript too long. Please keep brain dumps focused and under 6,000 characters.' });
    return;
  }

  try {
    const auth = await verifyClerkJwt(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const supabase = getSupabase();
    if (workspaceId && !(await assertWorkspaceMember(supabase, auth.userId, workspaceId))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const openai = getOpenAI();

    const today = new Date().toISOString().split('T')[0];
    const defaultDue = (req.body as { defaultDue?: string }).defaultDue ?? 'this_week';
    const projectContext = projectNames?.length
      ? `\n\nThe user's current workspace has these projects: ${projectNames.join(', ')}. If the user mentions one by name, include it in the description.`
      : '';

    const completion = await openai.chat.completions.create({
      model: AI_MODELS.basic,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `You extract structured items from a brain dump transcript for Queu.
Today's date is ${today}.${projectContext}

Voice rules for string fields (title, description):
- Write like a sharp founding engineer, not a customer-service bot. Direct, low-noise.
- Plain text only. NO markdown bold (**), NO italic (*), NO emoji unless the user used one first.
- Titles are short, action-oriented, verb-first when possible.
- No filler in descriptions — only context the speaker actually gave.
- These rules apply to string VALUES, not JSON syntax.

Return ONLY valid JSON in this exact shape:
{
  "items": [
    {
      "type": "task" | "note",
      "title": "short action-oriented title",
      "description": "additional detail or context (empty string if none)",
      "priority": "low" | "medium" | "high",
      "due_date": "YYYY-MM-DD" | null
    }
  ]
}

Rules:
- DEFAULT TO TASK. When in doubt, make it a task. It is always better to over-classify as a task than to miss one.
- Make it a TASK if the speaker mentions: doing, following up, scheduling, calling, emailing, reviewing, checking, sending, preparing, building, fixing, updating, looking into, reaching out, setting up, figuring out, getting, buying, booking, reminding someone, or ANY action they need to take.
- Make it a TASK if they say "I need to", "I should", "I have to", "I want to", "I need to remember to", "don't forget to", "make sure to", "we need to", "someone needs to", or similar.
- Make it a TASK if they mention needing to meet someone, book something, or follow up — title it "Schedule [thing]" or "Follow up with [person]".
- Make it a NOTE ONLY if it is purely informational with absolutely no action: background context, something they already did, a fact they want to remember, or an observation with no next step.
- When the speaker lists multiple things ("first... second...", "one... two...", "also...", "and...") — create a SEPARATE item for each one. Do not merge distinct items.
- Infer priority from language: urgent, asap, critical, need to, have to, today, deadline = HIGH. Soon, this week, by Friday, should = MEDIUM. Eventually, someday, when I get a chance, low priority = LOW. Default to MEDIUM when unclear.
- If the speaker uses any urgency language (urgent, asap, today, tomorrow, this week, by Friday, next Monday, etc.), ALWAYS set a due_date. When in doubt about urgency, infer end-of-week. Only return null when the item is truly open-ended (someday, eventually, when I get a chance).
- Return ALL dates as YYYY-MM-DD strings, not relative phrases.
- Only extract what was actually said. Do not invent or embellish items.
- Keep titles concise and action-oriented (under 80 chars). Start task titles with a verb when possible ("Send", "Schedule", "Review", "Follow up", etc.). Put supporting detail in description.`,
        },
        {
          role: 'user',
          content: `Brain dump transcript:\n\n${transcript}`,
        },
      ],
    });

    const raw = completion.choices[0]?.message?.content ?? '{"items":[]}';
    const parsed = JSON.parse(raw) as { items: ExtractedItem[] };
    const normalizedItems: ExtractedItem[] = (parsed.items ?? []).map((item) => {
      const inferredDue = item.due_date ?? null;
      const fallbackDue = inferredDue === null ? resolveDefaultDue(defaultDue, today) : null;
      return {
        ...item,
        due_date: inferredDue ?? fallbackDue,
        due_date_source: inferredDue ? 'ai' : fallbackDue ? 'default' : 'none',
      };
    });

    res.json({ items: normalizedItems, workspaceId });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[brain-dump/extract]', message);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'brain-dump/extract' }, extra: { workspaceId } });
    res.status(500).json({ error: 'Failed to extract brain dump items' });
  }
});

// ─── POST /api/brain-dump/session ────────────────────────────────────────────
// Body: { userId, workspaceId, transcript, items[] }
// Returns: { sessionId }

brainDumpRouter.post('/session', async (req: Request, res: Response) => {
  const { userId, workspaceId, transcript, items } = req.body as {
    userId: string;
    workspaceId: string;
    transcript: string;
    items: ExtractedItem[];
  };

  if (!userId || !transcript) {
    res.status(400).json({ error: 'userId and transcript required' });
    return;
  }

  try {
    const auth = await verifyClerkJwt(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const supabase = getSupabase();
    if (workspaceId && !(await assertWorkspaceMember(supabase, auth.userId, workspaceId))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const { data: session, error: sessionError } = await supabase
      .from('brain_dump_sessions')
      .insert({ user_id: auth.userId, workspace_id: workspaceId, transcript, status: 'pending' })
      .select('id')
      .single();

    if (sessionError || !session) {
      throw new Error(sessionError?.message ?? 'Failed to create session');
    }

    if (items?.length) {
      const rows = items.map((item) => ({
        session_id: session.id,
        user_id: auth.userId,
        type: item.type,
        title: item.title,
        description: item.description || null,
        priority: item.priority ?? 'medium',
        due_date: item.due_date ?? null,
        workspace_id: workspaceId,
        committed: false,
      }));

      const { error: itemsError } = await supabase.from('brain_dump_items').insert(rows);
      if (itemsError) throw new Error(itemsError.message);
    }

    res.json({ sessionId: session.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[brain-dump/session]', message);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'brain-dump/session' }, extra: { userId, workspaceId } });
    res.status(500).json({ error: 'Failed to save brain dump session' });
  }
});

// ─── GET /api/brain-dump/pending ─────────────────────────────────────────────
// Query: ?userId=xxx
// Returns: { sessions: [...] } with nested items

brainDumpRouter.get('/pending', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }

  try {
    const supabase = getSupabase();

    const { data, error } = await supabase
      .from('brain_dump_sessions')
      .select('*, brain_dump_items(*)')
      .eq('user_id', auth.userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    res.json({ sessions: data ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'brain-dump/pending' }, extra: { userId: auth.userId } });
    res.status(500).json({ error: 'Failed to load brain dump sessions' });
  }
});

// ─── PATCH /api/brain-dump/item/:id ──────────────────────────────────────────
// Body: { userId, ...fields } — userId used to scope update to owner only

brainDumpRouter.patch('/item/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const { userId, ...updates } = req.body as Record<string, unknown> & { userId?: string };

  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }

  try {
    const supabase = getSupabase();
    // Scope update to owner — prevents one user from modifying another's items
    const { error } = await supabase
      .from('brain_dump_items')
      .update(updates)
      .eq('id', id)
      .eq('user_id', auth.userId);
    if (error) throw new Error(error.message);
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'brain-dump/item-update' }, extra: { itemId: id, userId: auth.userId } });
    res.status(500).json({ error: 'Failed to update brain dump item' });
  }
});

// ─── POST /api/brain-dump/commit ─────────────────────────────────────────────
// Body: { itemId, userId } — commits one item to tasks/notes

brainDumpRouter.post('/commit', async (req: Request, res: Response) => {
  const { itemId, userId } = req.body as { itemId: string; userId: string };
  if (!itemId || !userId) { res.status(400).json({ error: 'itemId and userId required' }); return; }

  try {
    const auth = await verifyClerkJwt(req);
    if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }

    const supabase = getSupabase();

    const { data: item, error: fetchErr } = await supabase
      .from('brain_dump_items')
      .select('*')
      .eq('id', itemId)
      .eq('user_id', auth.userId)
      .single();

    if (fetchErr || !item) throw new Error('Item not found');

    if (!(await assertWorkspaceMember(supabase, auth.userId, (item as { workspace_id: string }).workspace_id))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    if (item.type === 'task') {
      const { error } = await supabase.from('tasks').insert({
        id: randomUUID(),
        user_id: auth.userId,
        workspace_id: item.workspace_id,
        title: item.title,
        description: item.description ?? null,
        priority: item.priority ?? 'medium',
        due_date: item.due_date ?? null,
        status: ((item as { status?: string }).status ?? 'backlog') as TaskStatus,
        category: (item as { category?: string }).category ?? null,
        assigned_by_name: 'Brain Dump',
        assigned_by_avatar: '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('notes').insert({
        user_id: auth.userId,
        workspace_id: item.workspace_id,
        type: 'note',
        title: item.title,
        content: item.description ?? '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    }

    // Mark committed + reviewed
    await supabase
      .from('brain_dump_items')
      .update({ committed: true, reviewed_at: new Date().toISOString(), review_action: 'accepted' })
      .eq('id', itemId);

    // If all items in session are committed, mark session committed
    const { data: remaining } = await supabase
      .from('brain_dump_items')
      .select('id')
      .eq('session_id', item.session_id)
      .eq('committed', false);

    if (!remaining?.length) {
      await supabase
        .from('brain_dump_sessions')
        .update({ status: 'committed' })
        .eq('id', item.session_id);
    }

    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'brain-dump/commit' }, extra: { itemId, userId } });
    res.status(500).json({ error: 'Failed to commit brain dump item' });
  }
});

// ─── DELETE /api/brain-dump/item/:id ─────────────────────────────────────────
// Query param: ?userId=xxx — scopes delete to owner only

brainDumpRouter.delete('/item/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const userId = (req.query as { userId?: string }).userId;

  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }

  try {
    const supabase = getSupabase();

    // Scope delete to owner — prevents one user from deleting another's items
    await supabase.from('brain_dump_items').delete().eq('id', id).eq('user_id', auth.userId);
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'brain-dump/item-delete' }, extra: { itemId: id, userId: auth.userId } });
    res.status(500).json({ error: 'Failed to delete brain dump item' });
  }
});

// ─── POST /api/brain-dump/audit ────────────────────────────────────────────
// Body: { userId, workspaceId, source, sourceId?, suggestion, action }

brainDumpRouter.post('/audit', async (req: Request, res: Response) => {
  const { userId, workspaceId, source, sourceId, suggestion, action } = req.body as {
    userId: string;
    workspaceId: string;
    source: 'brain_dump' | 'debrief' | 'pre_meeting';
    sourceId?: string;
    suggestion: string;
    action: 'accepted' | 'rejected' | 'edited';
  };

  if (!userId || !workspaceId || !source || !suggestion || !action) {
    res.status(400).json({ error: 'missing required fields' });
    return;
  }

  try {
    const auth = await verifyClerkJwt(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const supabaseAdmin = getSupabase();
    if (!(await assertWorkspaceMember(supabaseAdmin, auth.userId, workspaceId))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    await supabaseAdmin.from('ai_suggestion_audit').insert({
      user_id: auth.userId,
      workspace_id: workspaceId,
      source,
      source_id: sourceId ?? null,
      suggestion,
      action,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('[brain-dump/audit]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'brain-dump/audit' }, extra: { userId, workspaceId } });
    res.json({ ok: false });
  }
});
