// Zoom webhook handler — required for Zoom Marketplace publication.
//
// Currently handles:
//   - endpoint.url_validation  → CRC challenge so Zoom can verify we own the endpoint
//   - app_deauthorized         → user revoked our app from inside Zoom; delete their tokens
//   - recording.completed      → fetch transcript, run debrief extraction, queue pending review
//
// IMPORTANT: this handler must be mounted in server/index.ts using
// `express.raw({ type: 'application/json' })` BEFORE `express.json()`, because
// Zoom's webhook signature is computed against the raw request body.

import type { Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { supabaseAdmin } from '../lib/supabase.ts';
import { runDebriefExtraction } from '../lib/debrief.ts';
import { fetchZoomTranscript } from './zoom.ts';

const URL_VALIDATION_TOKEN_PATTERN = /^[A-Za-z0-9_.~-]+$/;

function isValidUrlValidationPlainToken(plainToken: string): boolean {
  if (plainToken.length === 0 || plainToken.length > 256) return false;
  if (plainToken.startsWith('v0:')) return false;
  if (plainToken.includes('\n') || plainToken.includes('\r')) return false;
  return URL_VALIDATION_TOKEN_PATTERN.test(plainToken);
}

function getWebhookSecret(): string {
  // Zoom is migrating from `VERIFICATION_TOKEN` to `SECRET_TOKEN`. The secret
  // token is what's used for the v0 signature; the verification token is
  // legacy. We keep both env names in case you switch later.
  return (
    process.env.ZOOM_WEBHOOK_SECRET_TOKEN ||
    process.env.ZOOM_VERIFICATION_TOKEN ||
    ''
  );
}

/**
 * Verify Zoom's v0 webhook signature.
 *
 * Zoom sends:
 *   x-zm-request-timestamp: <unix-seconds>
 *   x-zm-signature: v0=<hex-hmac-sha256>
 *
 * Signature = HMAC_SHA256(secret, "v0:" + timestamp + ":" + rawBody)
 */
function verifyZoomSignature(req: Request, rawBody: string): boolean {
  const secret = getWebhookSecret();
  if (!secret) return false;

  const sigHeader = req.header('x-zm-signature') || '';
  const timestamp = req.header('x-zm-request-timestamp') || '';
  if (!sigHeader.startsWith('v0=') || !timestamp) return false;

  const message = `v0:${timestamp}:${rawBody}`;
  const expected = `v0=${createHmac('sha256', secret).update(message).digest('hex')}`;

  const a = Buffer.from(sigHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

interface ZoomDeauthorizePayload {
  account_id?: string;
  user_id?: string;
  signature?: string;
  deauthorization_time?: string;
  client_id?: string;
}

interface ZoomRecordingCompletedObject {
  id?: string | number;
  uuid?: string;
  host_id?: string;
  topic?: string;
  start_time?: string;
}

interface ZoomWebhookBody {
  event: string;
  event_ts?: number;
  payload?: ZoomDeauthorizePayload & { plainToken?: string; object?: ZoomRecordingCompletedObject };
}

interface MeetingLookupRow {
  id: string;
  user_id: string | null;
  workspace_id: string | null;
  title: string | null;
  date_label: string | null;
}

function getPreferredMeetingDate(startTime?: string): string {
  if (!startTime) return new Date().toISOString().slice(0, 10);
  const parsed = new Date(startTime);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10);
  return parsed.toISOString().slice(0, 10);
}

async function findUserByZoomUserId(zoomUserId: string): Promise<{ userId: string } | null> {
  const { data, error } = await supabaseAdmin
    .from('user_integrations')
    .select('user_id, metadata')
    .eq('provider', 'zoom');

  if (error) {
    console.error('[zoom/webhook] user lookup error', error);
    return null;
  }

  const match = (data || []).find((row) => {
    const meta = row.metadata as { zoom_user_id?: string } | null;
    return meta?.zoom_user_id === zoomUserId;
  });

  return match ? { userId: match.user_id } : null;
}

async function findMeetingByZoomIds(candidates: string[]): Promise<MeetingLookupRow | null> {
  for (const candidate of candidates) {
    const { data, error } = await supabaseAdmin
      .from('meetings')
      .select('id, user_id, workspace_id, title, date_label')
      .eq('zoom_meeting_id', candidate)
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('[zoom/webhook] meeting lookup error', { candidate, error });
      continue;
    }
    if (data) return data as MeetingLookupRow;
  }
  return null;
}

async function findDefaultWorkspaceId(userId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from('workspaces')
    .select('id')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('[zoom/webhook] default workspace lookup error', { userId, error });
    return null;
  }

  return data?.id ? String(data.id) : null;
}

async function processRecordingCompleted(body: ZoomWebhookBody): Promise<void> {
  const object = body.payload?.object;
  const hostZoomUserId = object?.host_id;
  if (!hostZoomUserId) {
    console.log('[zoom/webhook] recording.completed missing host_id');
    return;
  }

  const zoomMeetingId = object?.id != null ? String(object.id) : '';
  const zoomMeetingUuid = object?.uuid ? String(object.uuid) : '';
  const meetingCandidates = [zoomMeetingId, zoomMeetingUuid].filter(Boolean);
  if (meetingCandidates.length === 0) {
    console.log('[zoom/webhook] recording.completed missing meeting id/uuid');
    return;
  }

  const userMatch = await findUserByZoomUserId(hostZoomUserId);
  if (!userMatch) {
    console.log('[zoom/webhook] recording.completed: no matching integration for host', hostZoomUserId);
    return;
  }

  const transcript = await fetchZoomTranscript(meetingCandidates[0], userMatch.userId);
  if (!transcript) {
    console.log('[zoom/webhook] recording.completed: transcript not available yet', { zoomMeetingId: meetingCandidates[0] });
    return;
  }

  const meeting = await findMeetingByZoomIds(meetingCandidates);
  const fallbackWorkspaceId = await findDefaultWorkspaceId(userMatch.userId);

  const meetingId = meeting?.id ?? meetingCandidates[0];
  const userId = meeting?.user_id ?? userMatch.userId;
  const workspaceId = meeting?.workspace_id ?? fallbackWorkspaceId;
  if (!workspaceId) {
    console.warn('[zoom/webhook] recording.completed: no workspace resolved', { userId: userMatch.userId, meetingId });
    return;
  }

  const meetingTitle = meeting?.title || object?.topic || `Zoom Meeting ${meetingCandidates[0]}`;
  const meetingDate = meeting?.date_label || getPreferredMeetingDate(object?.start_time);
  const extracted = await runDebriefExtraction(meetingTitle, meetingDate, transcript);

  const { error: upsertError } = await (supabaseAdmin as unknown as {
    from: (t: string) => { upsert: (v: Record<string, unknown>, o?: { onConflict?: string }) => Promise<{ error: { message: string } | null }> };
  })
    .from('meeting_debrief')
    .upsert({
      meeting_id: meetingId,
      user_id: userId,
      workspace_id: workspaceId,
      entry_type: 'ai',
      raw_input: transcript,
      topics: extracted.topics as unknown as Array<Record<string, unknown>>,
      broad_summary: extracted.broadSummary,
      open_loops: extracted.openLoops as unknown as Array<Record<string, unknown>>,
      action_items: extracted.actionItems as unknown as Array<Record<string, unknown>>,
      source: 'auto_zoom',
      status: 'pending_review',
      updated_at: new Date().toISOString(),
    }, { onConflict: 'meeting_id,user_id' });

  if (upsertError) {
    console.error('[zoom/webhook] recording.completed upsert failed', upsertError);
    return;
  }

  console.log('[zoom/webhook] recording.completed debrief queued', {
    meetingId,
    userId,
    workspaceId,
    zoomMeetingId: meetingCandidates[0],
  });
}

export async function zoomWebhookHandler(req: Request, res: Response): Promise<void> {
  // With express.raw the body is a Buffer.
  const rawBuf = req.body as Buffer | undefined;
  const rawBody = rawBuf ? rawBuf.toString('utf8') : '';

  let body: ZoomWebhookBody;
  try {
    body = JSON.parse(rawBody) as ZoomWebhookBody;
  } catch {
    res.status(400).json({ error: 'invalid json' });
    return;
  }

  // 1. URL validation challenge — Zoom sends this when you save the endpoint
  //    URL in the Marketplace UI. We must respond with the encrypted form of
  //    the plainToken so Zoom knows we hold the secret.
  if (body.event === 'endpoint.url_validation') {
    const plainToken = body.payload?.plainToken;
    const secret = getWebhookSecret();
    if (typeof plainToken !== 'string' || !secret) {
      res.status(400).json({ error: 'missing plainToken or webhook secret not configured' });
      return;
    }
    if (!isValidUrlValidationPlainToken(plainToken)) {
      res.status(400).json({ error: 'invalid plainToken' });
      return;
    }
    const encryptedToken = createHmac('sha256', secret).update(plainToken).digest('hex');
    res.status(200).json({ plainToken, encryptedToken });
    return;
  }

  // 2. Every other event must have a valid v0 signature.
  if (!verifyZoomSignature(req, rawBody)) {
    console.warn('[zoom/webhook] signature verification failed', {
      event: body.event,
      hasSecret: Boolean(getWebhookSecret()),
    });
    res.status(401).json({ error: 'invalid signature' });
    return;
  }

  // 3. App-deauthorized → user revoked Queu from inside Zoom. Drop their row.
  if (body.event === 'app_deauthorized') {
    const zoomUserId = body.payload?.user_id;
    if (!zoomUserId) {
      // Acknowledge so Zoom doesn't retry; nothing actionable.
      res.status(200).json({ ok: true, note: 'no user_id in payload' });
      return;
    }

    try {
      const match = await findUserByZoomUserId(zoomUserId);
      if (!match) {
        // User never connected — nothing to remove. Still 200 so Zoom is happy.
        res.status(200).json({ ok: true, note: 'no matching integration' });
        return;
      }

      const { error: delError } = await supabaseAdmin
        .from('user_integrations')
        .delete()
        .eq('user_id', match.userId)
        .eq('provider', 'zoom');

      if (delError) {
        console.error('[zoom/webhook] supabase delete error', delError);
        res.status(500).json({ error: 'delete failed' });
        return;
      }

      console.log('[zoom/webhook] removed integration for user', match.userId);
      res.status(200).json({ ok: true });
      return;
    } catch (err) {
      console.error('[zoom/webhook] app_deauthorized handler error', err);
      const { captureException } = await import('@sentry/node');
      captureException(err, { tags: { route: 'zoom-webhook/app-deauthorized' }, extra: { zoomUserId } });
      res.status(500).json({ error: 'internal error' });
      return;
    }
  }

  // 4. recording.completed → auto-fetch transcript + AI debrief, then queue
  // pending approval in meeting_debrief.
  if (body.event === 'recording.completed') {
    res.status(200).json({ ok: true });
    void processRecordingCompleted(body).catch((err) => {
      console.error('[zoom/webhook] recording.completed handler error', err);
    });
    return;
  }

  // 5. Anything else — ack so Zoom doesn't retry, but log so we know what's
  //    coming through if/when we subscribe to more events later.
  console.log('[zoom/webhook] unhandled event', body.event);
  res.status(200).json({ ok: true });
}
