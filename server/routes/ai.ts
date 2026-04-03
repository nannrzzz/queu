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

function buildSystemPrompt(context?: ChatRequestBody['context']): string {
  let p = `You are Queu's AI meeting assistant. You help users prepare for and debrief meetings. Be concise and action-oriented.`;
  if (context?.project) p += `\n\nWorkspace: ${context.project}`;
  if (context?.workspaceDescription) p += `\nWorkspace context: ${context.workspaceDescription}`;
  if (context?.meetingTitle) p += `\n\nCurrent meeting: ${context.meetingTitle}`;
  if (context?.tasks?.length) p += `\n\nOpen tasks in this workspace:\n${context.tasks.map(t => `- ${t}`).join('\n')}`;
  if (context?.activityFeed?.length) p += `\n\nPre-meeting activity:\n${context.activityFeed.map(a => `- ${a}`).join('\n')}`;
  return p;
}
