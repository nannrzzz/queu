import { Router, type Request, type Response } from 'express';
import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { withQueuVoice, withQueuVoiceJson } from '../lib/queuVoice.ts';
import { requireAuth, requireMember } from '../lib/auth.ts';
import { supabaseAdmin } from '../lib/supabase.ts';
import { createRateLimit } from '../lib/rateLimit.ts';
import { buildOpenAiTools, runToolCall } from '../lib/aiTools.ts';
import { getUserTier } from '../lib/mcp.ts';
import type { McpContext } from '../lib/mcp.ts';

export const aiRouter = Router();

// ─── Auth + rate limit ───────────────────────────────────────────────────────────────
// Every AI route burns OPENAI_API_KEY tokens on each call. Gate with
// Clerk JWT at the router level so EVERY current and future /api/ai/*
// route is protected by default.
//
// Quinn Q-20260610-007: requireAuth runs BEFORE the limiter so the limiter
// keys off a verified Clerk user id (`req.authUserId`) instead of an
// unverified JWT `sub` claim. Previously the limiter ran first and an
// attacker could pollute a victim's bucket with crafted-but-invalid tokens.
aiRouter.use(requireAuth);
aiRouter.use(createRateLimit({ windowMs: 60_000, max: 30, name: 'ai' }));

// Lazy init — dotenv must run before this is called
function getOpenAI() {
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

async function gateAi(workspaceId: string, res: Response): Promise<boolean> {
  // workspace_ai_state and increment_ai_messages are defined in the
  // 20260610_pass_s2.5_ai_state_lockdown.sql migration. Until the Database
  // types are regenerated post-merge, we cast through any so this file
  // compiles without a stale type-gen blocking the build.
  const { data: state, error } = await (supabaseAdmin as any)
    .from('workspace_ai_state')
    .select('ai_enabled')
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (error) {
    console.error('[AI gate] workspace_ai_state lookup failed', { workspaceId, error: error.message });
  }

  if (!state?.ai_enabled) {
    res.status(402).json({
      error: 'AI Assistant is not enabled on this workspace. Upgrade to Pro or enable AI on this workspace from Settings → Billing.',
      code: 'feature_locked_ai',
      feature: 'ai_assistant',
    });
    return false;
  }

  void (supabaseAdmin as any).rpc('increment_ai_messages', { p_workspace_id: workspaceId });
  return true;
}

interface ChatRequestBody {
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  workspaceId?: string;
  context?: {
    workspaceId?: string;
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

interface BriefRequestBody {
  workspaceId: string;
  meetingTitle: string;
  meetingDate: string;
  attendees: Array<{ name: string; email?: string }>;
  pastMeetings: Array<{
    title: string;
    date: string;
    notes?: string;
    debrief?: string;
  }>;
  openTasks: Array<{
    title: string;
    assignee?: string;
    dueDate?: string;
  }>;
  projectContext?: string;
}

interface BriefResult {
  brief: {
    keyContext: string[];
    openLoops: string[];
    attendeeFocus: Array<{ name: string; focus: string }>;
    suggestedAgenda: string[];
  };
}

interface DailyBriefRequestBody {
  workspaceId: string;
  userName: string;
  todayDate: string;
  meetingsToday: Array<{
    title: string;
    time: string;
    attendees?: string[];
  }>;
  overdueTasks: Array<{ title: string; dueDate: string }>;
  dueTodayTasks: Array<{ title: string; assignee?: string }>;
  inProgressTasks: Array<{ title: string }>;
}

interface DailyBriefResult {
  brief: {
    headline: string;
    spokenBrief: string;
    focusBlock: string;
    bullets: string[];
  };
}

function emptyBrief(): BriefResult['brief'] {
  return {
    keyContext: [],
    openLoops: [],
    attendeeFocus: [],
    suggestedAgenda: [],
  };
}

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0);
}

function sanitizeAttendeeFocus(value: unknown): Array<{ name: string; focus: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as { name?: unknown; focus?: unknown };
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      const focus = typeof obj.focus === 'string' ? obj.focus.trim() : '';
      return name && focus ? { name, focus } : null;
    })
    .filter((item): item is { name: string; focus: string } => Boolean(item));
}

function normalizeBrief(raw: unknown): BriefResult['brief'] {
  if (!raw || typeof raw !== 'object') return emptyBrief();
  const obj = raw as { keyContext?: unknown; openLoops?: unknown; attendeeFocus?: unknown; suggestedAgenda?: unknown };
  return {
    keyContext: sanitizeStringArray(obj.keyContext),
    openLoops: sanitizeStringArray(obj.openLoops),
    attendeeFocus: sanitizeAttendeeFocus(obj.attendeeFocus),
    suggestedAgenda: sanitizeStringArray(obj.suggestedAgenda),
  };
}

function emptyDailyBrief(): DailyBriefResult['brief'] {
  return {
    headline: '',
    spokenBrief: '',
    focusBlock: '',
    bullets: [],
  };
}

function sanitizeDailyBrief(raw: unknown): DailyBriefResult['brief'] {
  if (!raw || typeof raw !== 'object') return emptyDailyBrief();
  const source =
    (raw as { brief?: unknown }).brief && typeof (raw as { brief?: unknown }).brief === 'object'
      ? (raw as { brief: unknown }).brief
      : raw;
  if (!source || typeof source !== 'object') return emptyDailyBrief();
  const obj = source as { headline?: unknown; spokenBrief?: unknown; focusBlock?: unknown; bullets?: unknown };
  return {
    headline: typeof obj.headline === 'string' ? obj.headline.trim() : '',
    spokenBrief: typeof obj.spokenBrief === 'string' ? obj.spokenBrief.trim() : '',
    focusBlock: typeof obj.focusBlock === 'string' ? obj.focusBlock.trim() : '',
    bullets: sanitizeStringArray(obj.bullets).slice(0, 5),
  };
}

aiRouter.post('/chat', requireMember(), async (req: Request<Record<string, string>, object, ChatRequestBody>, res: Response) => {
  const { messages, context } = req.body;
  const workspaceId = (req as Request & { workspaceId?: string }).workspaceId ?? req.body.workspaceId ?? context?.workspaceId;
  const userId = (req as Request & { authUserId?: string }).authUserId;
  if (!messages?.length) {
    res.status(400).json({ error: 'messages array required' });
    return;
  }
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId required' });
    return;
  }
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (!(await gateAi(workspaceId, res))) return;

  try {
    const tier = await getUserTier(userId);
    const openai = getOpenAI();
    const tools = buildOpenAiTools();
    const toolContext: McpContext = {
      userId,
      defaultWorkspaceId: workspaceId,
      tokenId: 'in-app-chat',
      scope: undefined,
      tier,
      getAccessibleWorkspaces: async () => [{ id: workspaceId, name: '', role: 'owner' }],
    };
    const chatMessages: ChatCompletionMessageParam[] = [
      {
        role: 'system',
        content: withQueuVoice(
          `${buildSystemPrompt(context)}\n\nYou can take actions (create/update tasks, schedule meetings, search) and should confirm what you did in plain language, e.g. "Created 3 tasks: ...".`
        ),
      },
      ...messages.map((message) => ({ role: message.role, content: message.content }) as ChatCompletionMessageParam),
    ];

    let lastAssistantReply = 'No response generated.';
    for (let iteration = 0; iteration < 5; iteration += 1) {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: chatMessages,
        tools,
        tool_choice: 'auto',
        temperature: 0.7,
        max_tokens: 1024,
      });

      const assistantMessage = completion.choices[0]?.message;
      if (!assistantMessage) break;
      if (assistantMessage.content?.trim()) {
        lastAssistantReply = assistantMessage.content;
      }

      const toolCalls = assistantMessage.tool_calls ?? [];
      if (toolCalls.length === 0) {
        res.json({ reply: lastAssistantReply });
        return;
      }

      chatMessages.push({
        role: 'assistant',
        content: assistantMessage.content ?? null,
        tool_calls: toolCalls,
      });

      for (const toolCall of toolCalls) {
        const toolReply = await runToolCall(toolCall.function.name, toolCall.function.arguments, toolContext);
        chatMessages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: toolReply,
        });
      }
    }

    res.json({
      reply: lastAssistantReply.trim()
        ? lastAssistantReply
        : 'I hit a tool-iteration limit while working on that. Please try again with a narrower request.',
    });
  } catch (err) {
    console.error('[AI /chat]', err);
    res.status(500).json({ error: 'AI request failed' });
  }
});

aiRouter.post(
  '/summarize',
  requireMember(),
  async (req: Request<Record<string, string>, object, { workspaceId: string; meetingTitle: string; activities: string[] }>, res: Response) => {
    const workspaceId = (req as Request & { workspaceId?: string }).workspaceId ?? req.body.workspaceId;
    const { meetingTitle, activities } = req.body;
    if (!meetingTitle || !activities?.length) {
      res.status(400).json({ error: 'meetingTitle and activities required' });
      return;
    }
    if (!workspaceId) {
      res.status(400).json({ error: 'workspaceId required' });
      return;
    }
    if (!(await gateAi(workspaceId, res))) return;

    const prompt = `Summarize the following pre-meeting activity for "${meetingTitle}" into three short sections in plain text:
Key discussion points (1-3 lines)
Outstanding questions (1-3 lines)
Suggested action items (1-3 lines)

Use section labels like "Key discussion points:" on their own line, then content on the next line. No markdown, no bullets unless content is genuinely a list.

Activity:
${activities.map((a, i) => `${i + 1}. ${a}`).join('\n')}`;

    try {
      const completion = await getOpenAI().chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: withQueuVoice(
              "You summarize pre-meeting activity into a tight brief someone can scan in 10 seconds before walking into the meeting."
            ),
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.5,
        max_tokens: 512,
      });
      res.json({ summary: completion.choices[0]?.message?.content ?? '' });
    } catch (err) {
      console.error('[AI /summarize]', err);
      res.status(500).json({ error: 'Summarization failed' });
    }
  }
);

aiRouter.post(
  '/extract-actions',
  requireMember(),
  async (req: Request<Record<string, string>, object, { workspaceId: string; text: string }>, res: Response) => {
    const workspaceId = (req as Request & { workspaceId?: string }).workspaceId ?? req.body.workspaceId;
    const { text } = req.body;
    if (!text) {
      res.status(400).json({ error: 'text required' });
      return;
    }
    if (!workspaceId) {
      res.status(400).json({ error: 'workspaceId required' });
      return;
    }
    if (!(await gateAi(workspaceId, res))) return;

    const prompt = `Extract action items from these meeting notes. Return JSON with field "actions" as array of {title, assignee, dueDate}. Titles are short, action-oriented, plain text (no markdown).\n\nNotes:\n${text}`;

    try {
      const completion = await getOpenAI().chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: withQueuVoiceJson('You extract concrete action items from meeting notes. Title each one in 80 chars or less, verb-first.') },
          { role: 'user', content: prompt },
        ],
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
  }
);

aiRouter.post('/brief', requireMember(), async (req: Request<Record<string, string>, object, BriefRequestBody>, res: Response) => {
  const workspaceId = (req as Request & { workspaceId?: string }).workspaceId ?? req.body.workspaceId;
  const {
    meetingTitle,
    meetingDate,
    attendees = [],
    pastMeetings = [],
    openTasks = [],
    projectContext,
  } = req.body;

  if (!meetingTitle || !meetingDate) {
    res.status(400).json({ error: 'meetingTitle and meetingDate required' });
    return;
  }
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId required' });
    return;
  }
  if (!(await gateAi(workspaceId, res))) return;

  const prompt = [
    'You are Queu\'s Smart Brief generator.',
    'Return ONLY a valid JSON object with this exact structure:',
    '{"brief":{"keyContext":["string"],"openLoops":["string"],"attendeeFocus":[{"name":"string","focus":"string"}],"suggestedAgenda":["string"]}}',
    'Keep it concise, practical, and meeting-ready. Do not include markdown, code fences, or commentary.',
    '',
    `Meeting title: ${meetingTitle}`,
    `Meeting date: ${meetingDate}`,
    `Attendees: ${JSON.stringify(attendees)}`,
    `Past meetings: ${JSON.stringify(pastMeetings)}`,
    `Open tasks: ${JSON.stringify(openTasks)}`,
    `Project context: ${projectContext ?? ''}`,
  ].join('\n');

  try {
    const completion = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: withQueuVoiceJson('You are Queu\'s Smart Brief generator. Output the JSON schema only. Field values are plain text — no markdown.') },
        { role: 'user', content: prompt },
      ],
      temperature: 0.4,
      max_tokens: 1024,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0]?.message?.content ?? '{}';
    let parsed: unknown = {};
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {};
    }

    const brief = normalizeBrief((parsed as { brief?: unknown })?.brief ?? parsed);
    res.json({ brief });
  } catch (err) {
    console.error('[AI /brief]', err);
    res.status(500).json({ error: 'Brief generation failed' });
  }
});

aiRouter.post('/daily-brief', requireMember(), async (req: Request<Record<string, string>, object, DailyBriefRequestBody>, res: Response) => {
  const workspaceId = (req as Request & { workspaceId?: string }).workspaceId ?? req.body.workspaceId;
  const {
    userName,
    todayDate,
    meetingsToday = [],
    overdueTasks = [],
    dueTodayTasks = [],
    inProgressTasks = [],
  } = req.body;

  if (!userName || !todayDate) {
    res.status(400).json({ error: 'userName and todayDate required' });
    return;
  }
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId required' });
    return;
  }
  if (!(await gateAi(workspaceId, res))) return;

  const briefInput = {
    userName,
    todayDate,
    meetingsToday,
    overdueTasks,
    dueTodayTasks,
    inProgressTasks,
  };

  const prompt = [
    `Date: ${todayDate}`,
    "Orientation: Create a concise morning brief for this user. Prioritize overdue work first, then today's meetings, then due-today tasks, then in-progress work.",
    JSON.stringify(briefInput),
  ].join('\n');

  try {
    const completion = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: withQueuVoiceJson(`You are Queu's morning briefing assistant. Generate a concise daily brief for the user.

Return ONLY a valid JSON object with this exact structure:
{
  "headline": "string (max 12 words)",
  "spokenBrief": "string (~30 second natural read-aloud, conversational tone, no bullet points or markdown, addresses user by first name once)",
  "focusBlock": "string (1-2 sentences calling out the single most important thing today)",
  "bullets": ["string (max 5)", "string", ...]
}

Style:
- spokenBrief sounds like a human assistant, not a robot. Natural pauses via commas. No "okay let's see" or filler.
- Lead with what matters most: an overdue task is more urgent than an upcoming meeting.
- If nothing is on the calendar, acknowledge it briefly and move on. Don't pad.
- bullets are punchy: meeting times in 12h format, task titles, no leading icons, no asterisks.`),
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.5,
      max_tokens: 600,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0]?.message?.content ?? '{}';
    let parsed: unknown = {};
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {};
    }

    const brief = sanitizeDailyBrief(parsed);
    res.json({ brief });
  } catch (err) {
    console.error('[AI /daily-brief]', err);
    res.status(500).json({ error: 'Daily brief generation failed' });
  }
});

// POST /api/ai/debrief — processes meeting notes/transcript into structured debrief
aiRouter.post(
  '/debrief',
  requireMember(),
  async (req: Request<Record<string, string>, object, { workspaceId: string; meetingTitle: string; meetingDate: string; input: string }>, res: Response) => {
    const workspaceId = (req as Request & { workspaceId?: string }).workspaceId ?? req.body.workspaceId;
    const { meetingTitle, meetingDate, input } = req.body;

    if (!input?.trim()) {
      res.status(400).json({ error: 'input is required' });
      return;
    }
    if (!workspaceId) {
      res.status(400).json({ error: 'workspaceId required' });
      return;
    }
    if (!(await gateAi(workspaceId, res))) return;

    try {
      const openai = getOpenAI();
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: withQueuVoiceJson(`You are Queu's meeting debrief assistant. Given meeting notes or a transcript, extract structured information.

Return ONLY valid JSON with this exact structure:
{
  "topics": [{"id": "uuid", "title": "string", "summary": "string", "outcome": "string"}],
  "broadSummary": "string",
  "openLoops": [{"id": "uuid", "text": "string", "status": "open"}],
  "actionItems": [{"id": "uuid", "text": "string", "status": "open", "assigneeHint": "string|null", "dueDateHint": "string|null"}]
}

Guidelines:
- topics: each distinct subject discussed, with what was said and what was decided/concluded
- broadSummary: 2-3 sentence high-level summary suitable for sharing with people not in the meeting
- openLoops: questions raised or issues discussed where NO clear decision or resolution was reached
- actionItems: clear next steps or tasks that were explicitly or implicitly assigned. The text field should be cleaned of assignee/date phrases (move those to the hint fields).
- assigneeHint: extract the person responsible if explicitly mentioned ("Sara to send doc" → "Sara"). Use the bare first name if possible. null if unclear.
- dueDateHint: extract the date phrase if mentioned in natural language ("by Friday", "tomorrow", "next week", "in 3 days"). Pass through the raw phrase — do NOT convert to ISO. null if no date mentioned.
- Use short readable UUIDs like "t1", "t2", "l1", "l2", "a1", "a2" for ids
- No commentary, no markdown, only the JSON object`),
          },
          {
            role: 'user',
            content: `Meeting: ${meetingTitle}\nDate: ${meetingDate}\n\nNotes/Transcript:\n${input}`,
          },
        ],
        temperature: 0.3,
        max_tokens: 2048,
      });

      const raw = completion.choices[0]?.message?.content ?? '{}';
      const parsed = JSON.parse(raw) as unknown;
      res.json(parsed);
    } catch (err) {
      console.error('[ai/debrief]', err);
      res.status(500).json({ error: 'AI debrief failed' });
    }
  }
);

// ─── POST /api/ai/agenda ─────────────────────────────────────────────────────
interface AgendaRequestBody {
  workspaceId: string;
  meetingTitle: string;
  attendees: string[];
  tasks: string[];
  notes: string[];
  durationMinutes?: number;
}

aiRouter.post('/agenda', requireMember(), async (req: Request<Record<string, string>, object, AgendaRequestBody>, res: Response) => {
  const workspaceId = (req as Request & { workspaceId?: string }).workspaceId ?? req.body.workspaceId;
  const { meetingTitle, attendees, tasks, notes, durationMinutes } = req.body;
  if (!meetingTitle) {
    res.status(400).json({ error: 'meetingTitle required' });
    return;
  }
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId required' });
    return;
  }
  if (!(await gateAi(workspaceId, res))) return;

  const duration = durationMinutes ?? 60;
  const attendeeList = attendees.length > 0 ? attendees.join(', ') : 'the team';

  const prompt = [
    `Create a concise meeting agenda for "${meetingTitle}" (${duration} min) with ${attendeeList}.`,
    tasks.length > 0 ? `Open tasks: ${tasks.map((t) => `• ${t}`).join('; ')}` : '',
    notes.length > 0 ? `Pre-meeting notes: ${notes.map((n) => `• ${n}`).join('; ')}` : '',
    '',
    'Return a structured agenda as plain text with numbered sections (e.g. "1. Topic— 5 min— 1-line goal"). No markdown bold or italic. No header lines like "AGENDA:" or "Here\'s your agenda:". Just the numbered items.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const completion = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: withQueuVoice('You write tight, time-boxed meeting agendas. Founding-engineer energy — no fluff.') },
        { role: 'user', content: prompt },
      ],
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
  if (context?.tasks?.length) p += `\n\nOpen tasks in this workspace:\n${context.tasks.map((t) => `- ${t}`).join('\n')}`;
  if (context?.activityFeed?.length) p += `\n\nPre-meeting activity:\n${context.activityFeed.map((a) => `- ${a}`).join('\n')}`;
  return p;
}
