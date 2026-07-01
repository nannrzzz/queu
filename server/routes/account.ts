import { Router, type Request, type Response } from 'express';
import { verifyClerkJwt } from '../lib/auth.ts';
import { collectAccountData } from '../lib/accountData.ts';
import {
  AccountDeletionValidationError,
  buildDeletionPreview,
  deleteAccountWithDispositions,
  type DeleteAccountRequestBody,
} from '../lib/accountDeletion.ts';

export const accountRouter = Router();

accountRouter.get('/export', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const data = await collectAccountData(auth.userId);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="queu-data-export-${stamp}.json"`);
    res.status(200).send(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('[account/export]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'account/export' }, extra: { userId: auth.userId } });
    res.status(500).json({ error: 'Failed to export account data' });
  }
});

accountRouter.get('/deletion-preview', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const preview = await buildDeletionPreview(auth.userId);
    res.status(200).json(preview);
  } catch (err) {
    console.error('[account/deletion-preview]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'account/deletion-preview' }, extra: { userId: auth.userId } });
    res.status(500).json({ error: 'Failed to build account deletion preview' });
  }
});

accountRouter.delete('/', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const { clerkDeleted } = await deleteAccountWithDispositions(
      auth.userId,
      (req.body ?? {}) as DeleteAccountRequestBody
    );
    res.status(200).json({ ok: true, clerkDeleted });
  } catch (err) {
    if (err instanceof AccountDeletionValidationError) {
      res.status(400).json(err.payload);
      return;
    }

    console.error('[account/delete]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'account/delete' }, extra: { userId: auth.userId } });
    res.status(500).json({ error: 'Failed to delete account' });
  }
});
