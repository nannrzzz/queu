import type { Request, Response } from 'express';
import type { FathomWebhookPayload } from '../lib/fathom.ts';
import { verifyFathomWebhook } from '../lib/fathom.ts';

export async function fathomWebhookHandler(req: Request, res: Response): Promise<void> {
  const rawBody = Buffer.isBuffer(req.body)
    ? req.body.toString('utf8')
    : typeof req.body === 'string'
      ? req.body
      : JSON.stringify(req.body ?? {});

  if (process.env.FATHOM_WEBHOOKS_ENABLED !== 'true') {
    res.status(200).json({ ok: true, skipped: 'disabled' });
    return;
  }

  const secret = process.env.FATHOM_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[fathom] webhook secret not configured');
    res.status(500).json({ error: 'not configured' });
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

  try {
    const payload = JSON.parse(rawBody) as unknown as FathomWebhookPayload;

    console.log('[fathom] webhook received', {
      recordingId: payload.recording_id ?? null,
      hasTranscript: !!payload.transcript,
      hasSummary: !!payload.default_summary,
      actionItems: payload.action_items?.length ?? 0,
    });

    // TODO(fathom Phase 2): map + persist debrief/tasks
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[fathom] webhook processing failed:', err);
    res.status(400).json({ error: 'bad payload' });
  }
}
