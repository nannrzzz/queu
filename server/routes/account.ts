import { Router, type Request, type Response } from 'express';
import { verifyClerkJwt } from '../lib/auth.ts';
import { collectAccountData } from '../lib/accountData.ts';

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
