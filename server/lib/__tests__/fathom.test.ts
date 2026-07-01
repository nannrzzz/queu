import { createHmac } from 'crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  mapActionItemsToTaskInputs,
  normalizeFathomMeeting,
  type FathomMeeting,
  verifyFathomWebhook,
} from '../fathom.ts';

function computeValidSignature(secret: string, webhookId: string, timestamp: number, body: string): string {
  const encodedSecret = secret.split('_')[1] ?? '';
  const secretBytes = Buffer.from(encodedSecret, 'base64');
  const signedContent = `${webhookId}.${timestamp}.${body}`;
  const signature = createHmac('sha256', secretBytes).update(signedContent).digest('base64');
  return `v1,${signature}`;
}

function createSignedHeaders(
  secret: string,
  webhookId: string,
  timestamp: number,
  body: string
): Record<string, string | undefined> {
  return {
    'webhook-id': webhookId,
    'webhook-timestamp': String(timestamp),
    'webhook-signature': computeValidSignature(secret, webhookId, timestamp, body),
  };
}

describe('verifyFathomWebhook', () => {
  const fixedNow = new Date('2026-01-01T00:00:00Z');
  const secret = `whsec_${Buffer.from('fathom-test-secret', 'utf8').toString('base64')}`;
  const webhookId = 'msg_123';
  const body = JSON.stringify({ recording_id: 42, title: 'Weekly Sync' });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('returns true for a valid signature', () => {
    const nowTimestamp = Math.floor(fixedNow.getTime() / 1000);
    const headers = createSignedHeaders(secret, webhookId, nowTimestamp, body);

    const isValid = verifyFathomWebhook(secret, headers, body);

    expect(isValid).toBe(true);
  });

  test('returns false for a tampered body', () => {
    const nowTimestamp = Math.floor(fixedNow.getTime() / 1000);
    const headers = createSignedHeaders(secret, webhookId, nowTimestamp, body);

    const isValid = verifyFathomWebhook(secret, headers, `${body} `);

    expect(isValid).toBe(false);
  });

  test('returns false for a wrong secret', () => {
    const nowTimestamp = Math.floor(fixedNow.getTime() / 1000);
    const wrongSecret = `whsec_${Buffer.from('different-secret', 'utf8').toString('base64')}`;
    const headers = createSignedHeaders(wrongSecret, webhookId, nowTimestamp, body);

    const isValid = verifyFathomWebhook(secret, headers, body);

    expect(isValid).toBe(false);
  });

  test('returns false for an expired timestamp', () => {
    const expiredTimestamp = Math.floor(fixedNow.getTime() / 1000) - 301;
    const headers = createSignedHeaders(secret, webhookId, expiredTimestamp, body);

    const isValid = verifyFathomWebhook(secret, headers, body);

    expect(isValid).toBe(false);
  });

  test('returns false when webhook-signature header is missing', () => {
    const nowTimestamp = Math.floor(fixedNow.getTime() / 1000);
    const headers = createSignedHeaders(secret, webhookId, nowTimestamp, body);
    delete headers['webhook-signature'];

    const isValid = verifyFathomWebhook(secret, headers, body);

    expect(isValid).toBe(false);
  });
});

describe('mapActionItemsToTaskInputs', () => {
  test('maps action items and handles null assignee', () => {
    const meeting: FathomMeeting = {
      action_items: [
        {
          description: 'Send recap email',
          user_generated: true,
          completed: false,
          recording_timestamp: '00:05:00',
          recording_playback_url: 'https://fathom.video/recap',
          assignee: null,
        },
        {
          description: 'Prepare roadmap draft',
          user_generated: false,
          completed: true,
          recording_timestamp: '00:12:30',
          recording_playback_url: 'https://fathom.video/roadmap',
          assignee: { name: 'Alex', email: null, team: null },
        },
      ],
    };

    const tasks = mapActionItemsToTaskInputs(meeting);

    expect(tasks).toEqual([
      {
        title: 'Send recap email',
        completed: false,
        assigneeName: null,
        playbackUrl: 'https://fathom.video/recap',
        sourceTimestamp: '00:05:00',
      },
      {
        title: 'Prepare roadmap draft',
        completed: true,
        assigneeName: 'Alex',
        playbackUrl: 'https://fathom.video/roadmap',
        sourceTimestamp: '00:12:30',
      },
    ]);
  });
});

describe('normalizeFathomMeeting', () => {
  test('applies title fallback, transcript formatting, and null summary when absent', () => {
    const meeting: FathomMeeting = {
      meeting_title: '',
      title: 'Quarterly planning',
      transcript: [
        {
          speaker: { display_name: 'Avery', matched_calendar_invitee_email: 'avery@example.com' },
          text: 'Let us kick off.',
          timestamp: '00:00:05',
        },
        {
          speaker: { display_name: 'Jordan', matched_calendar_invitee_email: null },
          text: 'I will own follow-up.',
          timestamp: '00:01:22',
        },
      ],
      calendar_invitees: [
        {
          name: 'Avery',
          email: 'avery@example.com',
          email_domain: 'example.com',
          is_external: false,
          matched_speaker_display_name: 'Avery',
        },
      ],
      recording_id: 987,
      url: 'https://fathom.video/meeting',
      meeting_url: 'https://meet.example.com/abc',
      share_url: 'https://fathom.video/share/abc',
    };

    const normalized = normalizeFathomMeeting(meeting);

    expect(normalized.title).toBe('Quarterly planning');
    expect(normalized.summaryMarkdown).toBeNull();
    expect(normalized.transcriptText).toBe(
      '[00:00:05] Avery: Let us kick off.\n[00:01:22] Jordan: I will own follow-up.'
    );
    expect(normalized.attendees).toEqual([
      { name: 'Avery', email: 'avery@example.com', isExternal: false },
    ]);
    expect(normalized.recordingId).toBe(987);
    expect(normalized.links).toEqual({
      fathomUrl: 'https://fathom.video/meeting',
      meetingUrl: 'https://meet.example.com/abc',
      shareUrl: 'https://fathom.video/share/abc',
    });
  });

  test('falls back to Untitled meeting when title fields are missing', () => {
    const normalized = normalizeFathomMeeting({});
    expect(normalized.title).toBe('Untitled meeting');
  });
});
