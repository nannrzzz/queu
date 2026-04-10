import { Router, type Request, type Response } from 'express';
import OpenAI from 'openai';

export const aiRouter = Router();

// Lazy init — dotenv must run before this is called
function getOpenAI() {
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

interface ChatRequestBody {
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  context?: {
    meetingTitle?: string;
    project?: string;
    workspaceDescription?: string;
    tasks?: string[];
    activityFeed?: string[];
    userContext?: {
      name?: string;
      role?: string;
      company?: string;
      workStyle?: string;
    };
  };
}

aiRouter.post('/chat', async (req: Request<object, object, ChatRequestBody>, res: Response) => {
  const { messages, context } = req.body;
  if (!messages?.length) { res.status(400).json({ error: 'messages array required' }); return; }

  try {
    const completion = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'system', content: buildSystemPrompt(context) }, ...messages],
      temperature: 0.7,
      max_tokens: 1024,
    });
    res.json({ reply: completion.choices[0]?.message?.content ?? 'No response generated.' });
  } catch (err) {
    console.error('[AI /chat]', err);
    res.status(500).json({ error: 'AI request failed' });
  }
});

aiRouter.post('/summarize', async (req: Request<object, object, { meetingTitle: string; activities: string[] }>, res: Response) => {
  const { meetingTitle, activities } = req.body;
  if (!meetingTitle || !activities?.length) { res.status(400).json({ error: 'meetingTitle and activities required' }); return; }

  const prompt = `Summarize the following pre-meeting activity for "${meetingTitle}" into:
1. Key discussion points
2. Outstanding questions
3. Suggested action items

Activity:
${activities.map((a, i) => `${i + 1}. ${a}`).join('\n')}`;

  try {
    const completion = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.5,
      max_tokens: 512,
    });
    res.json({ summary: completion.choices[0]?.message?.content ?? '' });
  } catch (err) {
    console.error('[AI /summarize]', err);
    res.status(500).json({ error: 'Summarization failed' });
  }
});

aiRouter.post('/extract-actions', async (req: Request<object, object, { text: string }>, res: Response) => {
  const { text } = req.body;
  if (!text) { res.status(400).json({ error: 'text required' }); return; }

  const prompt = `Extract action items from these meeting notes. Return JSON with field "actions" as array of {title, assignee, dueDate}.\n\nNotes:\n${text}`;

  try {
    const completion = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.2,
      max_tokens: 512,
      response_format: { type: 'json_object' },
    });
    const parsed = JSON.parse(completion.choices[0]?.message?.content ?? '{"actions":[]}');
    res.json({ actions: parsed.actions ?? [] });
  } catch (err) {
    console.error('[AI /extract-actions]', err);
    res.status(500).json({ error: 'Action extraction failed' });
  }
});

// POST /api/ai/debrief — processes meeting notes/transcript into structured debrief
aiRouter.post('/debrief', async (req: Request<object, object, { meetingTitle: string; meetingDate: string; input: string }>, res: Response) => {
  const { meetingTitle, meetingDate, input } = req.body;

  if (!input?.trim()) {
    res.status(400).json({ error: 'input is required' });
    return;
  }

  try {
    const openai = getOpenAI();
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `You are a meeting debrief assistant. Given meeting notes or a transcript, extract structured information.

Return ONLY valid JSON with this exact structure:
{
  "topics": [{"id": "uuid", "title": "string", "summary": "string", "outcome": "string"}],
  "broadSummary": "string",
  "openLoops": [{"id": "uuid", "text": "string", "status": "open"}],
  "actionItems": [{"id": "uuid", "text": "string", "status": "open"}]
}

Guidelines:
- topics: each distinct subject discussed, with what was said and what was decided/concluded
- broadSummary: 2-3 sentence high-level summary suitable for sharing with people not in the meeting
- openLoops: questions raised or issues discussed where NO clear decision or resolution was reached
- actionItems: clear next steps or tasks that were explicitly or implicitly assigned
- Use short readable UUIDs like "t1", "t2", "l1", "l2", "a1", "a2" for ids
- No commentary, no markdown, only the JSON object`,
        },
        {
          role: 'user',
          content: `Meeting: ${meetingTitle}\nDate: ${meetingDate}\n\nNotes/Transcript:\n${input}`,
        },
      ],
      temperature: 0.3,
    });

    const raw = completion.choices[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(raw) as unknown;
    res.json(parsed);
  } catch (err) {
    console.error('[ai/debrief]', err);
    res.status(500).json({ error: 'AI debrief failed' });
  }
});

// ─── POST /api/ai/agenda ─────────────────────────────────────────────────────
interface AgendaRequestBody {
  meetingTitle: string;
  attendees: string[];
  tasks: string[];
  notes: string[];
  durationMinutes?: number;
}

aiRouter.post('/agenda', async (req: Request<object, object, AgendaRequestBody>, res: Response) => {
  const { meetingTitle, attendees, tasks, notes, durationMinutes } = req.body;
  if (!meetingTitle) { res.status(400).json({ error: 'meetingTitle required' }); return; }

  const duration = durationMinutes ?? 60;
  const attendeeList = attendees.length > 0 ? attendees.join(', ') : 'the team';

  const prompt = [
    `Create a concise meeting agenda for "${meetingTitle}" (${duration} min) with ${attendeeList}.`,
    tasks.length > 0 ? `Open tasks: ${tasks.map(t => `• ${t}`).join('; ')}` : '',
    notes.length > 0 ? `Pre-meeting notes: ${notes.map(n => `• ${n}`).join('; ')}` : '',
    '',
    'Return a structured agenda with time-boxed sections. Be concise. Format as plain text with numbered sections.',
  ].filter(Boolean).join('\n');

  try {
    const completion = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.4,
      max_tokens: 600,
    });
    res.json({ agenda: completion.choices[0]?.message?.content ?? '' });
  } catch (err) {
    console.error('[AI /agenda]', err);
    res.status(500).json({ error: 'Agenda generation failed' });
  }
});

function buildSystemPrompt(context?: ChatRequestBody['context']): string {
  let p = `You are Queu's AI meeting assistant. You help users prepare for and debrief meetings. Be concise and action-oriented.`;

  if (context?.userContext) {
    const { name, role, company, workStyle } = context.userContext;
    const who = [name, role && company ? `${role} at ${company}` : role ?? company].filter(Boolean).join(', ');
    if (who) p = `You are a meeting assistant for ${who}.\n` + p;
    if (workStyle) p += `\nThey communicate like this: ${workStyle}`;
  }

  if (context?.project) p += `\n\nWorkspace: ${context.project}`;
  if (context?.workspaceDescription) p += `\nWorkspace context: ${context.workspaceDescription}`;
  if (context?.meetingTitle) p += `\n\nCurrent meeting: ${context.meetingTitle}`;
  if (context?.tasks?.length) p += `\n\nOpen tasks in this workspace:\n${context.tasks.map(t => `- ${t}`).join('\n')}`;
  if (context?.activityFeed?.length) p += `\n\nPre-meeting activity:\n${context.activityFeed.map(a => `- ${a}`).join('\n')}`;
  return p;
}
