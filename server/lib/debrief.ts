import OpenAI from 'openai';
import { withQueuVoiceJson } from './queuVoice.ts';
import { AI_MODELS } from './aiModels.ts';

export interface DebriefResult {
  topics: Array<{ id: string; title: string; summary: string; outcome: string }>;
  broadSummary: string;
  openLoops: Array<{ id: string; text: string; status: string }>;
  actionItems: Array<{
    id: string;
    text: string;
    status: string;
    assigneeHint?: string | null;
    dueDateHint?: string | null;
  }>;
}

function getOpenAI() {
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

export async function runDebriefExtraction(
  meetingTitle: string,
  meetingDate: string,
  input: string
): Promise<DebriefResult> {
  const MAX_DEBRIEF_INPUT_CHARS = 64_000;
  const safeInput = input.length > MAX_DEBRIEF_INPUT_CHARS
    ? input.slice(0, MAX_DEBRIEF_INPUT_CHARS)
    : input;

  const completion = await getOpenAI().chat.completions.create({
    model: AI_MODELS.beefy,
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
        content: `Meeting: ${meetingTitle}\nDate: ${meetingDate}\n\nNotes/Transcript:\n${safeInput}`,
      },
    ],
    temperature: 0.3,
    max_completion_tokens: 2048,
    response_format: { type: 'json_object' },
  });

  const raw = completion.choices[0]?.message?.content ?? '{}';
  try {
    return JSON.parse(raw) as DebriefResult;
  } catch (err) {
    console.error('[debrief] JSON parse failed', err instanceof Error ? err.message : String(err));
    return { topics: [], broadSummary: '', openLoops: [], actionItems: [] };
  }
}
