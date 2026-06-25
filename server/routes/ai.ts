import { Router, type NextFunction, type Request, type Response } from 'express';
import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { withQueuVoice, withQueuVoiceJson, withQueuVoiceChat } from '../lib/queuVoice.ts';
import { requireAuth, requireMember } from '../lib/auth.ts';
import { supabaseAdmin } from '../lib/supabase.ts';
import { createRateLimit } from '../lib/rateLimit.ts';
import { buildOpenAiTools, runToolCall } from '../lib/aiTools.ts';
import { getAccountBilling } from '../lib/accountBilling.ts';
import { getUserTier, loadAccessibleWorkspaces } from '../lib/mcp.ts';
import type { McpContext } from '../lib/mcp.ts';
import { runDebriefExtraction } from '../lib/debrief.ts';
import { AI_MODELS } from '../lib/aiModels.ts';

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
const AI_MAX_INPUT_CHARS = 24000; // ~6k tokens of user input text across AI endpoints.
const AI_MAX_INPUT_ENVELOPE_CHARS = AI_MAX_INPUT_CHARS + 4000;

// Use JSON envelope length as a simple, robust cap across all /api/ai/* bodies.
aiRouter.use((req: Request, res: Response, next: NextFunction) => {
  const bodyLength = JSON.stringify(req.body ?? {}).length;
  if (bodyLength > AI_MAX_INPUT_ENVELOPE_CHARS) {
    res.status(413).json({ error: 'Input too large. Trim your request and try again.' });
    return;
  }
  next();
});

// Lazy init — dotenv must run before this is called
function getOpenAI() {
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

async function gateAi(workspaceId: string, res: Response): Promise<boolean> {
  const { data: workspace, error: workspaceError } = await supabaseAdmin
    .from('workspaces')
    .select('owner_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if (workspaceError) {
    console.error('[AI gate] workspace owner lookup failed', { workspaceId, error: workspaceError.message });
  }

  const ownerId = (workspace as { owner_id?: string } | null)?.owner_id ?? null;
  if (!ownerId) {
    res.status(404).json({ error: 'Workspace not found.', code: 'workspace_not_found' });
    return false;
  }

  const billing = await getAccountBilling(ownerId);
  const hasAi =
    billing.tier !== 'free' &&
    ['active', 'trialing', 'past_due'].includes(billing.plan_status);
  if (!hasAi) {
    res.status(402).json({
      error: 'The AI assistant is available on Pro. Upgrade to Pro to use it.',
      code: 'feature_locked_ai',
      feature: 'ai_assistant',
    });
    return false;
  }

  const { data: state, error } = await supabaseAdmin
    .from('workspace_ai_state')
    .select('workspace_id')
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (error) {
    console.error('[AI gate] workspace_ai_state lookup failed', { workspaceId, error: error.message });
  }

  if (!state?.workspace_id) {
    const { error: upsertError } = await supabaseAdmin.rpc('set_workspace_ai_enabled', {
      p_workspace_id: workspaceId,
      p_enabled: true,
    });
    if (upsertError) {
      console.error('[AI gate] workspace_ai_state upsert failed', {
        workspaceId,
        error: upsertError.message,
      });
    }
  }

  return true;
}

// Q-20260619-001: bill the actual number of OpenAI calls a request makes,
// not one flat +1 per HTTP request. Fire-and-forget; never block the response.
function countAiMessages(workspaceId: string, count: number): void {
  if (count <= 0) return;
  void supabaseAdmin.rpc('increment_ai_messages_by', {
    p_workspace_id: workspaceId,
    p_count: count,
  });
}

interface ChatRequestBody {
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  workspaceId?: string;
  conversationId?: string;
  scope?: 'workspace' | 'account';
  context?: {
    workspaceId?: string;
    meetingTitle?: string;
    project?: string;
    workspaceDescription?: string;
    tasks?: string[];
    activityFeed?: string[];
    currentDate?: string;
    timezone?: string;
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

interface AutoPrepRequestBody {
  workspaceId?: string;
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

interface AutoPrepMeetingRow {
  id: string;
  title: string;
  raw_start: string | null;
  attendees: unknown;
  project_id: string | null;
  brief_generated_at: string | null;
}

interface AutoPrepTaskRow {
  title: string;
  due_date: string | null;
  assignee_name: string | null;
}

interface AutoPrepPastMeetingRow {
  title: string;
  raw_start: string | null;
  debrief_summary: string | null;
}

interface AutoPrepProjectRow {
  name: string;
  description: string | null;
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

const BRIEF_FRESH_TTL_MS = 24 * 60 * 60 * 1000;
const AUTO_PREP_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const AUTO_PREP_MEETING_LIMIT = 10;
const AUTO_PREP_COOLDOWN_MS = 6 * 60 * 60 * 1000;

function isFreshBriefGeneratedAt(iso?: string | null): boolean {
  if (!iso) return false;
  const ageMs = Date.now() - new Date(iso).getTime();
  return ageMs >= 0 && ageMs < BRIEF_FRESH_TTL_MS;
}

function mapMeetingAttendees(attendees: unknown): BriefRequestBody['attendees'] {
  if (!Array.isArray(attendees)) return [];
  const mapped = attendees
    .map((entry) => {
      if (typeof entry === 'string') {
        const name = entry.trim();
        return name ? { name } : null;
      }
      if (!entry || typeof entry !== 'object') return null;
      const row = entry as { name?: unknown; email?: unknown };
      const name = typeof row.name === 'string' ? row.name.trim() : '';
      const email = typeof row.email === 'string' ? row.email.trim() : '';
      if (!name) return null;
      return email ? { name, email } : { name };
    })
    .filter((entry): entry is { name: string; email?: string } => Boolean(entry));

  const deduped = new Map<string, { name: string; email?: string }>();
  for (const attendee of mapped) {
    const key = `${attendee.name.toLowerCase()}|${attendee.email?.toLowerCase() ?? ''}`;
    if (!deduped.has(key)) {
      deduped.set(key, attendee);
    }
  }
  return Array.from(deduped.values());
}

async function generateBriefData(input: Omit<BriefRequestBody, 'workspaceId'>): Promise<BriefResult['brief']> {
  const prompt = [
    'You are Queu\'s Smart Brief generator.',
    'Return ONLY a valid JSON object with this exact structure:',
    '{"brief":{"keyContext":["string"],"openLoops":["string"],"attendeeFocus":[{"name":"string","focus":"string"}],"suggestedAgenda":["string"]}}',
    'Keep it concise, practical, and meeting-ready. Do not include markdown, code fences, or commentary.',
    '',
    `Meeting title: ${input.meetingTitle}`,
    `Meeting date: ${input.meetingDate}`,
    `Attendees: ${JSON.stringify(input.attendees)}`,
    `Past meetings: ${JSON.stringify(input.pastMeetings)}`,
    `Open tasks: ${JSON.stringify(input.openTasks)}`,
    `Project context: ${input.projectContext ?? ''}`,
  ].join('\n');

  const completion = await getOpenAI().chat.completions.create({
    model: AI_MODELS.beefy,
    messages: [
      { role: 'system', content: withQueuVoiceJson('You are Queu\'s Smart Brief generator. Output the JSON schema only. Field values are plain text — no markdown.') },
      { role: 'user', content: prompt },
    ],
    temperature: 0.4,
    max_completion_tokens: 1024,
    response_format: { type: 'json_object' },
  });

  const raw = completion.choices[0]?.message?.content ?? '{}';
  let parsed: unknown = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = {};
  }

  return normalizeBrief((parsed as { brief?: unknown })?.brief ?? parsed);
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

function hydrateWorkspaceIdFromQuery(req: Request, _res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object') {
    (req as Request & { body: Record<string, unknown> }).body = {};
  }
  const body = req.body as { workspaceId?: unknown };
  if (typeof body.workspaceId === 'string' && body.workspaceId.trim().length > 0) {
    next();
    return;
  }
  const queryWorkspaceId = req.query.workspaceId;
  if (typeof queryWorkspaceId === 'string' && queryWorkspaceId.trim().length > 0) {
    body.workspaceId = queryWorkspaceId;
  }
  next();
}

aiRouter.post('/chat', requireMember(), async (req: Request<Record<string, string>, object, ChatRequestBody>, res: Response) => {
  const { messages, context, conversationId, scope } = req.body;
  const workspaceId = (req as Request & { workspaceId?: string }).workspaceId ?? req.body.workspaceId ?? context?.workspaceId;
  const userId = (req as Request & { authUserId?: string }).authUserId;
  const chatScope: 'workspace' | 'account' = scope === 'account' ? 'account' : 'workspace';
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

  const persistChatTurn = async (assistantReply: string): Promise<string | undefined> => {
    try {
      const lastUserMessage = [...messages].reverse().find((message) => message.role === 'user');
      if (!lastUserMessage) {
        throw new Error('No user message found for persistence');
      }

      const title = lastUserMessage.content.trim().slice(0, 60) || null;
      let cid: string | undefined;
      const requestedConversationId = conversationId?.trim();

      if (requestedConversationId) {
        const { data: existingConversation, error: existingConversationError } = await supabaseAdmin
          .from('ai_conversations')
          .select('id')
          .eq('id', requestedConversationId)
          .eq('user_id', userId)
          .maybeSingle();
        if (existingConversationError) throw existingConversationError;
        if (existingConversation?.id) {
          cid = existingConversation.id;
        }
      }

      if (!cid) {
        const { data: insertedConversation, error: insertedConversationError } = await supabaseAdmin
          .from('ai_conversations')
          .insert({
            user_id: userId,
            workspace_id: workspaceId,
            scope: chatScope,
            title,
          })
          .select('id')
          .single();
        if (insertedConversationError) throw insertedConversationError;
        cid = insertedConversation.id;
      }
      if (!cid) {
        throw new Error('Failed to resolve conversation id');
      }

      const { error: insertMessagesError } = await supabaseAdmin
        .from('ai_messages')
        .insert([
          {
            conversation_id: cid,
            role: 'user',
            content: lastUserMessage.content,
          },
          {
            conversation_id: cid,
            role: 'assistant',
            content: assistantReply,
          },
        ]);
      if (insertMessagesError) throw insertMessagesError;

      const { error: updateConversationError } = await supabaseAdmin
        .from('ai_conversations')
        .update({ updated_at: new Date().toISOString(), scope: chatScope })
        .eq('id', cid);
      if (updateConversationError) throw updateConversationError;

      return cid;
    } catch (persistError) {
      console.error('[AI /chat persistence]', persistError);
      return undefined;
    }
  };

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
      getAccessibleWorkspaces: async () =>
        chatScope === 'account'
          ? await loadAccessibleWorkspaces(userId)
          : [{ id: workspaceId, name: '', role: 'owner' }],
    };
    const chatMessages: ChatCompletionMessageParam[] = [
      {
        role: 'system',
        content: withQueuVoiceChat(
          `${buildSystemPrompt(context)}${chatScope === 'account' ? "\n\nSCOPE: You have access to ALL of the user's workspaces — use the tools to look across them. When creating items, default to the current workspace unless the user names another." : ''}\n\nYou can take real actions with tools: create/update/complete tasks, schedule meetings, and search the workspace. Use them when the user asks you to do something — don't just describe what you'd do.\nAfter acting, confirm crisply what you did and reference the items by name (e.g. "Done — created 3 tasks: Draft Q3 plan, Email Sara, Book the room.").\nIf a request is ambiguous (missing a due date, unclear which workspace/project), ask one short clarifying question instead of guessing.\nIf a tool call fails or you cannot complete part of the request, say so plainly and explain why — never claim you did something you did not actually do.\nFormatting: this chat renders Markdown, so a short bulleted list is fine when you're listing several items. Keep replies tight — lead with the answer, skip preamble, no walls of text.`
        ),
      },
      ...messages.map((message) => ({ role: message.role, content: message.content }) as ChatCompletionMessageParam),
    ];

    let lastAssistantReply = '';
    let toolsRan = false;
    for (let iteration = 0; iteration < 5; iteration += 1) {
      const completion = await openai.chat.completions.create({
        model: AI_MODELS.basic,
        messages: chatMessages,
        tools,
        tool_choice: 'auto',
        temperature: 0.7,
        max_completion_tokens: 1024,
      });

      const assistantMessage = completion.choices[0]?.message;
      if (!assistantMessage) break;
      countAiMessages(workspaceId, 1);
      if (assistantMessage.content?.trim()) {
        lastAssistantReply = assistantMessage.content;
      }

      const toolCalls = assistantMessage.tool_calls ?? [];
      if (toolCalls.length === 0) break;

      toolsRan = true;
      chatMessages.push({
        role: 'assistant',
        content: assistantMessage.content ?? null,
        tool_calls: toolCalls,
      });

      const runnableToolCalls = toolCalls.slice(0, 10);
      for (const toolCall of runnableToolCalls) {
        const toolReply = await runToolCall(toolCall.function.name, toolCall.function.arguments, toolContext);
        chatMessages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: toolReply,
        });
      }

      const droppedToolCalls = toolCalls.slice(10);
      for (const droppedToolCall of droppedToolCalls) {
        chatMessages.push({
          role: 'tool',
          tool_call_id: droppedToolCall.id,
          content: JSON.stringify({ error: 'Too many tool calls in one turn — split into smaller requests.' }),
        });
      }
    }

    // If the model acted via tools but didn't write a closing summary, force one
    // short no-tools turn so the user always gets a confirmation instead of silence.
    if (!lastAssistantReply.trim() && toolsRan) {
      try {
        const wrapUp = await openai.chat.completions.create({
          model: AI_MODELS.basic,
          messages: [
            ...chatMessages,
            { role: 'user', content: 'Briefly tell me what you did and answer my request in 1–3 sentences, referencing items by name. If any action failed or you could not complete part of it, say so plainly — do not claim success you did not achieve.' },
          ],
          temperature: 0.5,
          max_completion_tokens: 512,
        });
        const wrapText = wrapUp.choices[0]?.message?.content?.trim();
        if (wrapText) lastAssistantReply = wrapText;
      } catch (wrapErr) {
        console.error('[AI /chat wrap-up]', wrapErr);
      }
    }

    const finalReply = lastAssistantReply.trim()
      ? lastAssistantReply
      : (toolsRan
          ? 'Done — I completed the requested actions.'
          : 'I could not generate a response to that. Try rephrasing or splitting it into smaller steps.');
    const cid = await persistChatTurn(finalReply);
    if (cid) {
      res.json({ reply: finalReply, conversationId: cid });
      return;
    }
    res.json({ reply: finalReply });
  } catch (err) {
    console.error('[AI /chat]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'ai/chat' }, extra: { workspaceId, userId } });
    res.status(500).json({ error: 'AI request failed' });
  }
});

aiRouter.get('/conversations', hydrateWorkspaceIdFromQuery, requireMember(), async (req: Request, res: Response) => {
  const workspaceId = (req as Request & { workspaceId?: string }).workspaceId;
  const userId = (req as Request & { authUserId?: string }).authUserId;

  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId required' });
    return;
  }
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { data: conversations, error } = await supabaseAdmin
    .from('ai_conversations')
    .select('id, title, scope, updated_at')
    .eq('user_id', userId)
    .eq('workspace_id', workspaceId)
    .order('updated_at', { ascending: false })
    .limit(50);

  if (error) {
    console.error('[AI /conversations]', error);
    res.status(500).json({ error: 'Failed to load conversations' });
    return;
  }

  res.json({
    conversations: (conversations ?? []).map((conversation) => ({
      id: conversation.id,
      title: conversation.title,
      scope: conversation.scope,
      updated_at: conversation.updated_at,
    })),
  });
});

aiRouter.get('/conversations/:id', hydrateWorkspaceIdFromQuery, requireMember(), async (req: Request<{ id: string }>, res: Response) => {
  const userId = (req as Request & { authUserId?: string }).authUserId;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { data: conversation, error: conversationError } = await supabaseAdmin
    .from('ai_conversations')
    .select('id, title, scope, workspace_id')
    .eq('id', req.params.id)
    .eq('user_id', userId)
    .maybeSingle();

  if (conversationError) {
    console.error('[AI /conversations/:id] conversation lookup failed', conversationError);
    res.status(500).json({ error: 'Failed to load conversation' });
    return;
  }
  if (!conversation) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  const { data: conversationMessages, error: messagesError } = await supabaseAdmin
    .from('ai_messages')
    .select('role, content, created_at')
    .eq('conversation_id', req.params.id)
    .order('created_at', { ascending: true });

  if (messagesError) {
    console.error('[AI /conversations/:id] message lookup failed', messagesError);
    res.status(500).json({ error: 'Failed to load conversation messages' });
    return;
  }

  res.json({
    id: conversation.id,
    title: conversation.title,
    scope: conversation.scope,
    workspaceId: conversation.workspace_id,
    messages: (conversationMessages ?? []).map((message) => ({
      role: message.role,
      content: message.content,
      createdAt: message.created_at,
    })),
  });
});

aiRouter.patch(
  '/conversations/:id',
  hydrateWorkspaceIdFromQuery,
  requireMember(),
  async (req: Request<{ id: string }, object, { workspaceId?: string; title?: string }>, res: Response) => {
    const userId = (req as Request & { authUserId?: string }).authUserId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const title = req.body.title?.trim();
    if (!title) {
      res.status(400).json({ error: 'title required' });
      return;
    }

    const { data, error } = await supabaseAdmin
      .from('ai_conversations')
      .update({ title })
      .eq('id', req.params.id)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();

    if (error) {
      console.error('[AI PATCH /conversations/:id]', error);
      res.status(500).json({ error: 'Failed to rename conversation' });
      return;
    }
    if (!data?.id) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    res.json({ ok: true });
  }
);

aiRouter.delete('/conversations/:id', hydrateWorkspaceIdFromQuery, requireMember(), async (req: Request<{ id: string }>, res: Response) => {
  const userId = (req as Request & { authUserId?: string }).authUserId;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { data, error } = await supabaseAdmin
    .from('ai_conversations')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[AI DELETE /conversations/:id]', error);
    res.status(500).json({ error: 'Failed to delete conversation' });
    return;
  }
  if (!data?.id) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  res.json({ ok: true });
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
    countAiMessages(workspaceId, 1);

    const prompt = `Summarize the following pre-meeting activity for "${meetingTitle}" into three short sections in plain text:
Key discussion points (1-3 lines)
Outstanding questions (1-3 lines)
Suggested action items (1-3 lines)

Use section labels like "Key discussion points:" on their own line, then content on the next line. No markdown, no bullets unless content is genuinely a list.

Activity:
${activities.map((a, i) => `${i + 1}. ${a}`).join('\n')}`;

    try {
      const completion = await getOpenAI().chat.completions.create({
        model: AI_MODELS.beefy,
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
        max_completion_tokens: 512,
      });
      res.json({ summary: completion.choices[0]?.message?.content ?? '' });
    } catch (err) {
      console.error('[AI /summarize]', err);
      const { captureException } = await import('@sentry/node');
      captureException(err, { tags: { route: 'ai/summarize' }, extra: { workspaceId } });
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
    countAiMessages(workspaceId, 1);

    const prompt = `Extract action items from these meeting notes. Return JSON with field "actions" as array of {title, assignee, dueDate}. Titles are short, action-oriented, plain text (no markdown).\n\nNotes:\n${text}`;

    try {
      const completion = await getOpenAI().chat.completions.create({
        model: AI_MODELS.basic,
        messages: [
          { role: 'system', content: withQueuVoiceJson('You extract concrete action items from meeting notes. Title each one in 80 chars or less, verb-first.') },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
        max_completion_tokens: 512,
        response_format: { type: 'json_object' },
      });
      const parsed = JSON.parse(completion.choices[0]?.message?.content ?? '{"actions":[]}');
      res.json({ actions: parsed.actions ?? [] });
    } catch (err) {
      console.error('[AI /extract-actions]', err);
      const { captureException } = await import('@sentry/node');
      captureException(err, { tags: { route: 'ai/extract-actions' }, extra: { workspaceId } });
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
  countAiMessages(workspaceId, 1);

  try {
    const brief = await generateBriefData({
      meetingTitle,
      meetingDate,
      attendees,
      pastMeetings,
      openTasks,
      projectContext,
    });
    res.json({ brief });
  } catch (err) {
    console.error('[AI /brief]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'ai/brief' }, extra: { workspaceId } });
    res.status(500).json({ error: 'Brief generation failed' });
  }
});

aiRouter.post('/auto-prep', requireMember(), async (req: Request<Record<string, string>, object, AutoPrepRequestBody>, res: Response) => {
  const workspaceId = (req as Request & { workspaceId?: string }).workspaceId ?? req.body.workspaceId;
  const userId = (req as Request & { authUserId?: string }).authUserId;

  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId required' });
    return;
  }
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (!(await gateAi(workspaceId, res))) return;
  const { data: autoPrepState, error: autoPrepStateError } = await supabaseAdmin
    .from('workspace_ai_state')
    .select('last_auto_prep_at')
    .eq('workspace_id', workspaceId)
    .maybeSingle();
  if (autoPrepStateError) {
    console.error('[AI /auto-prep] cooldown lookup failed', { workspaceId, error: autoPrepStateError.message });
  }

  const lastAutoPrepAt = autoPrepState?.last_auto_prep_at;
  const lastAutoPrepMs =
    typeof lastAutoPrepAt === 'string'
      ? new Date(lastAutoPrepAt).getTime()
      : Number.NaN;
  if (Number.isFinite(lastAutoPrepMs) && Date.now() - lastAutoPrepMs < AUTO_PREP_COOLDOWN_MS) {
    res.json({ generated: 0, skipped: 0, cooldown: true });
    return;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const staleBeforeIso = new Date(now.getTime() - BRIEF_FRESH_TTL_MS).toISOString();
  const windowEndIso = new Date(now.getTime() + AUTO_PREP_WINDOW_MS).toISOString();

  const { data: meetingRows, error: meetingsError } = await supabaseAdmin
    .from('meetings')
    .select('id, title, raw_start, attendees, project_id, brief_generated_at')
    .eq('workspace_id', workspaceId)
    .gte('raw_start', nowIso)
    .lte('raw_start', windowEndIso)
    .or(`brief_generated_at.is.null,brief_generated_at.lt.${staleBeforeIso}`)
    .order('raw_start', { ascending: true })
    .limit(AUTO_PREP_MEETING_LIMIT);

  if (meetingsError) {
    console.error('[AI /auto-prep] meetings query failed', { workspaceId, error: meetingsError.message });
    res.status(500).json({ error: 'Auto prep failed' });
    return;
  }

  const meetings = (meetingRows ?? []) as AutoPrepMeetingRow[];
  const meetingsToGenerate: AutoPrepMeetingRow[] = [];
  let skipped = 0;
  for (const meeting of meetings) {
    if (isFreshBriefGeneratedAt(meeting.brief_generated_at)) {
      skipped += 1;
      continue;
    }
    meetingsToGenerate.push(meeting);
    if (meetingsToGenerate.length >= AUTO_PREP_MEETING_LIMIT) break;
  }
  if (meetingsToGenerate.length === 0) {
    res.json({ generated: 0, skipped });
    return;
  }

  let openTasks: BriefRequestBody['openTasks'] = [];
  const { data: taskRows, error: tasksError } = await supabaseAdmin
    .from('tasks')
    .select('title, due_date, assignee_name')
    .eq('workspace_id', workspaceId)
    .neq('status', 'completed')
    .order('updated_at', { ascending: false })
    .limit(10);
  if (tasksError) {
    console.error('[AI /auto-prep] open tasks query failed', { workspaceId, error: tasksError.message });
  } else {
    openTasks = ((taskRows ?? []) as AutoPrepTaskRow[]).map((task) => ({
      title: task.title,
      assignee: task.assignee_name ?? undefined,
      dueDate: task.due_date ?? undefined,
    }));
  }

  let pastMeetings: BriefRequestBody['pastMeetings'] = [];
  const { data: pastMeetingRows, error: pastMeetingsError } = await supabaseAdmin
    .from('meetings')
    .select('title, raw_start, debrief_summary')
    .eq('workspace_id', workspaceId)
    .lt('raw_start', nowIso)
    .not('debrief_summary', 'is', null)
    .order('raw_start', { ascending: false })
    .limit(3);
  if (pastMeetingsError) {
    console.error('[AI /auto-prep] past meetings query failed', { workspaceId, error: pastMeetingsError.message });
  } else {
    pastMeetings = ((pastMeetingRows ?? []) as AutoPrepPastMeetingRow[]).map((meeting) => ({
      title: meeting.title,
      date: meeting.raw_start ?? '',
      debrief: typeof meeting.debrief_summary === 'string' && meeting.debrief_summary.trim().length > 0
        ? meeting.debrief_summary.trim()
        : undefined,
    }));
  }

  const projectContextCache = new Map<string, string | undefined>();
  let generated = 0;

  for (const meeting of meetingsToGenerate) {
    try {
      let projectContext: string | undefined;
      if (meeting.project_id) {
        if (projectContextCache.has(meeting.project_id)) {
          projectContext = projectContextCache.get(meeting.project_id);
        } else {
          const { data: projectRow, error: projectError } = await supabaseAdmin
            .from('projects')
            .select('name, description')
            .eq('id', meeting.project_id)
            .maybeSingle();
          if (projectError) {
            console.error('[AI /auto-prep] project lookup failed', {
              workspaceId,
              projectId: meeting.project_id,
              error: projectError.message,
            });
          } else {
            const project = projectRow as AutoPrepProjectRow | null;
            if (project?.name) {
              projectContext = `${project.name}${project.description ? ` — ${project.description}` : ''}`;
            }
          }
          projectContextCache.set(meeting.project_id, projectContext);
        }
      }

      const brief = await generateBriefData({
        meetingTitle: meeting.title,
        meetingDate: meeting.raw_start ?? '',
        attendees: mapMeetingAttendees(meeting.attendees),
        pastMeetings,
        openTasks,
        projectContext,
      });

      const { error: updateError } = await supabaseAdmin
        .from('meetings')
        .update({
          brief_data: brief,
          brief_generated_at: new Date().toISOString(),
        })
        .eq('id', meeting.id)
        .eq('workspace_id', workspaceId);

      if (updateError) throw updateError;
      generated += 1;
    } catch (err) {
      skipped += 1;
      console.error('[AI /auto-prep] meeting prep failed', {
        workspaceId,
        meetingId: meeting.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  countAiMessages(workspaceId, generated);
  if (meetingsToGenerate.length > 0) {
    void supabaseAdmin
      .from('workspace_ai_state')
      .update({ last_auto_prep_at: new Date().toISOString() })
      .eq('workspace_id', workspaceId);
  }
  res.json({ generated, skipped });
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
  countAiMessages(workspaceId, 1);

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
      model: AI_MODELS.beefy,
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
      max_completion_tokens: 600,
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
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'ai/daily-brief' }, extra: { workspaceId } });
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
    countAiMessages(workspaceId, 1);

    try {
      const parsed = await runDebriefExtraction(meetingTitle, meetingDate, input);
      res.json(parsed);
    } catch (err) {
      console.error('[ai/debrief]', err);
      const { captureException } = await import('@sentry/node');
      captureException(err, { tags: { route: 'ai/debrief' }, extra: { workspaceId } });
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
  countAiMessages(workspaceId, 1);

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
      model: AI_MODELS.beefy,
      messages: [
        { role: 'system', content: withQueuVoice('You write tight, time-boxed meeting agendas. Founding-engineer energy — no fluff.') },
        { role: 'user', content: prompt },
      ],
      temperature: 0.4,
      max_completion_tokens: 600,
    });
    res.json({ agenda: completion.choices[0]?.message?.content ?? '' });
  } catch (err) {
    console.error('[AI /agenda]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'ai/agenda' }, extra: { workspaceId } });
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
  if (context?.currentDate) {
    p += `\n\nToday's date is ${context.currentDate}${context.timezone ? ` (${context.timezone})` : ''}. When the user refers to relative dates like "today", "tomorrow", "next week", or a weekday, resolve them against this date, and always pass concrete YYYY-MM-DD dates to tools.`;
  }
  return p;
}
