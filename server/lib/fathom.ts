import { createHmac, timingSafeEqual } from 'crypto';

export interface FathomTranscriptLine {
  speaker: {
    display_name: string;
    matched_calendar_invitee_email: string | null;
  };
  text: string;
  timestamp: string;
}

export interface FathomActionItem {
  description: string;
  user_generated: boolean;
  completed: boolean;
  recording_timestamp: string;
  recording_playback_url: string;
  assignee: {
    name: string | null;
    email: string | null;
    team: string | null;
  } | null;
}

export interface FathomCalendarInvitee {
  name: string;
  email: string;
  email_domain: string;
  is_external: boolean;
  matched_speaker_display_name: string | null;
}

export interface FathomMeeting {
  title?: string;
  meeting_title?: string;
  meeting_type?: string | null;
  url?: string;
  meeting_url?: string;
  share_url?: string;
  recording_id?: number;
  created_at?: string;
  scheduled_start_time?: string;
  scheduled_end_time?: string;
  recording_start_time?: string;
  recording_end_time?: string;
  calendar_invitees_domains_type?: string;
  shared_with?: string;
  transcript?: FathomTranscriptLine[];
  transcript_language?: string;
  default_summary?: {
    template_name: string;
    markdown_formatted: string;
  };
  action_items?: FathomActionItem[];
  highlights?: unknown | null;
  calendar_invitees?: FathomCalendarInvitee[];
  recorded_by?: {
    name: string;
    email: string;
    email_domain: string;
    team: string | null;
  };
  crm_matches?: {
    error?: string;
    contacts?: unknown[];
    companies?: unknown[];
    deals?: unknown[];
  };
}

export type FathomWebhookPayload = FathomMeeting;

function coerceHeaderValue(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value[0];
  return undefined;
}

function safeSignatureCompare(expected: Buffer, providedSignature: string): boolean {
  const provided = Buffer.from(providedSignature, 'utf8');
  if (provided.length !== expected.length) return false;
  try {
    return timingSafeEqual(expected, provided);
  } catch {
    return false;
  }
}

export function verifyFathomWebhook(
  secret: string,
  headers: Record<string, string | string[] | undefined>,
  rawBody: string
): boolean {
  const webhookId = coerceHeaderValue(headers['webhook-id']);
  const webhookTimestamp = coerceHeaderValue(headers['webhook-timestamp']);
  const webhookSignature = coerceHeaderValue(headers['webhook-signature']);

  if (!webhookId || !webhookTimestamp || !webhookSignature) return false;

  const timestamp = Number.parseInt(webhookTimestamp, 10);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(timestamp)) return false;
  if (Math.abs(nowSeconds - timestamp) > 300) return false;

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const encodedSecret = secret.split('_')[1];
  if (!encodedSecret) return false;

  const secretBytes = Buffer.from(encodedSecret, 'base64');
  const expectedSignature = createHmac('sha256', secretBytes).update(signedContent).digest('base64');
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');

  const signatures = webhookSignature
    .split(' ')
    .map((entry) => {
      const parts = entry.split(',');
      return (parts.length > 1 ? parts[1] : parts[0])?.trim() ?? '';
    })
    .filter(Boolean);

  return signatures.some((signature) => safeSignatureCompare(expectedBuffer, signature));
}

export function normalizeFathomMeeting(m: FathomMeeting): {
  title: string;
  summaryMarkdown: string | null;
  transcriptText: string | null;
  attendees: Array<{ name: string; email: string | null; isExternal: boolean }>;
  recordingId: number | null;
  links: { fathomUrl: string | null; meetingUrl: string | null; shareUrl: string | null };
} {
  const transcriptLines = m.transcript ?? [];
  const transcriptText =
    transcriptLines.length > 0
      ? transcriptLines
          .map((line) => `[${line.timestamp}] ${line.speaker.display_name}: ${line.text}`)
          .join('\n')
      : null;

  return {
    title: m.meeting_title || m.title || 'Untitled meeting',
    summaryMarkdown: m.default_summary?.markdown_formatted ?? null,
    transcriptText,
    attendees: (m.calendar_invitees ?? []).map((invitee) => ({
      name: invitee.name,
      email: invitee.email ?? null,
      isExternal: invitee.is_external,
    })),
    recordingId: m.recording_id ?? null,
    links: {
      fathomUrl: m.url ?? null,
      meetingUrl: m.meeting_url ?? null,
      shareUrl: m.share_url ?? null,
    },
  };
}

export function mapActionItemsToTaskInputs(m: FathomMeeting): Array<{
  title: string;
  completed: boolean;
  assigneeName: string | null;
  playbackUrl: string | null;
  sourceTimestamp: string | null;
}> {
  return (m.action_items ?? []).map((ai) => ({
    title: ai.description,
    completed: ai.completed,
    assigneeName: ai.assignee?.name ?? null,
    playbackUrl: ai.recording_playback_url ?? null,
    sourceTimestamp: ai.recording_timestamp ?? null,
  }));
}
