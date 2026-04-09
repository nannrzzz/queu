import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import OpenAI, { toFile } from 'openai';
import { createClient } from '@supabase/supabase-js';
import { Readable } from 'stream';
import { randomUUID } from 'crypto';

export const brainDumpRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

function getOpenAI() {
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function getSupabase() {
  return createClient(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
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
      const openai = getOpenAI();

      // Use OpenAI's toFile() helper — the `File` Web API doesn't exist in Node.js.
      // Derive the correct extension from the actual mimetype so Whisper can
      // identify the codec (Safari records mp4, Chrome records webm, etc.)
      const extMap: Record<string, string> = {
        'audio/webm': 'webm',
        'audio/ogg': 'ogg',
        'audio/mp4': 'mp4',
        'audio/mpeg': 'mp3',
        'audio/wav': 'wav',
        'audio/x-wav': 'wav',
      };
      const baseType = (req.file.mimetype || '').split(';')[0].trim();
      const ext = extMap[baseType] ?? 'webm';
      const audioFile = await toFile(req.file.buffer, `audio.${ext}`, {
        type: baseType || 'audio/webm',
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
      res.status(500).json({ error: message });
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
  category?: string | null;
  status?: string | null;
}

brainDumpRouter.post('/extract', async (req: Request, res: Response) => {
  const { transcript, workspaceId, projectNames } = req.body as {
    transcript: string;
    workspaceId: string;
    projectNames?: string[];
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
    const openai = getOpenAI();

    const today = new Date().toISOString().split('T')[0];
    const projectContext = projectNames?.length
      ? `\n\nThe user's current workspace has these projects: ${projectNames.join(', ')}. If the user mentions one by name, include it in the description.`
      : '';

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `You are an AI that extracts structured items from a brain dump transcript.
Today's date is ${today}.${projectContext}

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
- Infer due_date from relative language (today, tomorrow, next Monday, end of week, etc.) using today's date. Null if not specified.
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

    res.json({ items: parsed.items ?? [], workspaceId });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[brain-dump/extract]', message);
    res.status(500).json({ error: message });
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
    const supabase = getSupabase();

    const { data: session, error: sessionError } = await supabase
      .from('brain_dump_sessions')
      .insert({ user_id: userId, workspace_id: workspaceId, transcript, status: 'pending' })
      .select('id')
      .single();

    if (sessionError || !session) {
      throw new Error(sessionError?.message ?? 'Failed to create session');
    }

    if (items?.length) {
      const rows = items.map((item) => ({
        session_id: session.id,
        user_id: userId,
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
    res.status(500).json({ error: message });
  }
});

// ─── GET /api/brain-dump/pending ─────────────────────────────────────────────
// Query: ?userId=xxx
// Returns: { sessions: [...] } with nested items

brainDumpRouter.get('/pending', async (req: Request, res: Response) => {
  const { userId } = req.query as { userId: string };
  if (!userId) { res.status(400).json({ error: 'userId required' }); return; }

  try {
    const supabase = getSupabase();

    const { data, error } = await supabase
      .from('brain_dump_sessions')
      .select('*, brain_dump_items(*)')
      .eq('user_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    res.json({ sessions: data ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

// ─── PATCH /api/brain-dump/item/:id ──────────────────────────────────────────
// Body: partial item fields to update

brainDumpRouter.patch('/item/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const updates = req.body as Record<string, unknown>;

  try {
    const supabase = getSupabase();
    const { error } = await supabase.from('brain_dump_items').update(updates).eq('id', id);
    if (error) throw new Error(error.message);
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

// ─── POST /api/brain-dump/commit ─────────────────────────────────────────────
// Body: { itemId, userId } — commits one item to tasks/notes

brainDumpRouter.post('/commit', async (req: Request, res: Response) => {
  const { itemId, userId } = req.body as { itemId: string; userId: string };
  if (!itemId || !userId) { res.status(400).json({ error: 'itemId and userId required' }); return; }

  try {
    const supabase = getSupabase();

    const { data: item, error: fetchErr } = await supabase
      .from('brain_dump_items')
      .select('*')
      .eq('id', itemId)
      .single();

    if (fetchErr || !item) throw new Error('Item not found');

    if (item.type === 'task') {
      const { error } = await supabase.from('tasks').insert({
        id: randomUUID(),
        user_id: userId,
        workspace_id: item.workspace_id,
        title: item.title,
        description: item.description ?? null,
        priority: item.priority ?? 'medium',
        due_date: item.due_date ?? null,
        status: (item as { status?: string }).status ?? 'backlog',
        category: (item as { category?: string }).category ?? null,
        assigned_by_name: 'Brain Dump',
        assigned_by_avatar: '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('notes').insert({
        user_id: userId,
        workspace_id: item.workspace_id,
        type: 'note',
        title: item.title,
        content: item.description ?? '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    }

    // Mark committed
    await supabase.from('brain_dump_items').update({ committed: true }).eq('id', itemId);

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
    res.status(500).json({ error: message });
  }
});

// ─── DELETE /api/brain-dump/item/:id ─────────────────────────────────────────

brainDumpRouter.delete('/item/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const supabase = getSupabase();
    await supabase.from('brain_dump_items').delete().eq('id', id);
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});
