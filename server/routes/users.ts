import { Router, type Request, type Response } from 'express';
import { verifyClerkJwt, getClerkUser } from '../lib/auth.ts';

export const usersRouter = Router();

// ─── GET /api/users/profile?userId=<clerk_user_id> ──────────────────────────
// Lookup public Clerk profile for a user id.
// Auth required (any signed-in user). Returns name + email + avatar.
// Used for displaying workspace owners and other "by-id" surfaces where the
// app has a user_id but no cached profile.
//
// Safe by design: Clerk public profile fields only. No private metadata.
usersRouter.get('/profile', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const userId = (req.query.userId as string | undefined)?.trim();
  if (!userId) {
    res.status(400).json({ error: 'userId query parameter is required' });
    return;
  }

  const user = await getClerkUser(userId);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const email =
    user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ??
    user.emailAddresses[0]?.emailAddress ??
    null;

  res.json({
    id: user.id,
    name: [user.firstName, user.lastName].filter(Boolean).join(' ') || null,
    email,
    avatar: user.imageUrl ?? null,
  });
});
