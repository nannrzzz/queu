import type { Request, Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/database';
import type { FathomWebhookPayload } from '../lib/fathom.ts';
import { verifyFathomWebhook } from '../lib/fathom.ts';
import { ingestFathomMeeting } from '../lib/fathomIngest.ts';

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

export async function fathomWebhookHandler(req: Request, res: Response): Promise<void> {
  if (process.env.FATHOM_WEBHOOKS_ENABLED !== 'true') {
    res.status(200).json({ ok: true, skipped: 'disabled' });
    return;
  }

  const token = req.params.token as string | undefined;
  if (!token) {
    res.status(404).json({ error: 'not found' });
    return;
  }

  const rawBody = Buffer.isBuffer(req.body)
    ? req.body.toString('utf8')
    : typeof req.body === 'string'
      ? req.body
      : JSON.stringify(req.body ?? {});

  const supabase = getSupabase();
  const { data: connection, error: connectionError } = await (supabase as any)
    .from('user_integrations')
    .select('user_id, metadata')
    .eq('provider', 'fathom')
    .eq('metadata->>webhook_token', token)
    .maybeSingle();

  if (connectionError || !connection) {
    res.status(404).json({ error: 'not found' });
    return;
  }

  const metadata = connection.metadata as Record<string, unknown> | null;
  const secret = metadata?.webhook_secret;
  if (typeof secret !== 'string' || !secret) {
    console.error('[fathom] webhook secret missing for connection');
    res.status(401).json({ error: 'invalid signature' });
    return;
  }

  if (
    !verifyFathomWebhook(
      secret,
      req.headers as Record<string, string | string[] | undefined>,
      rawBody
    )
  ) {
    res.status(401).json({ error: 'invalid signature' });
    return;
  }

  let payload: FathomWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as unknown as FathomWebhookPayload;
  } catch (err) {
    console.error('[fathom] webhook processing failed:', err);
    res.status(400).json({ error: 'bad payload' });
    return;
  }

  console.log('[fathom] webhook received', {
    recordingId: payload.recording_id ?? null,
    hasTranscript: !!payload.transcript,
    hasSummary: !!payload.default_summary,
    actionItems: payload.action_items?.length ?? 0,
  });

  await ingestFathomMeeting(getSupabase(), connection.user_id as string, payload);
  res.status(200).json({ ok: true });
}
