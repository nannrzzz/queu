import { Router, type Request, type Response } from 'express';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { ADMIN_USER_IDS } from '../lib/admins.ts';

export const adminRouter = Router();

async function verifyAdminToken(authHeader: string | undefined): Promise<string | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  try {
    const verified = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
    return verified.sub ?? null;
  } catch {
    return null;
  }
}

// ─── GET /api/admin/users ─────────────────────────────────────────────────────
// Returns Clerk user list (name + email + id) for the admin panel.
// Only callable by the admin user — verified via the x-user-id header set by the client.

adminRouter.get('/users', async (req: Request, res: Response) => {
  const requestingUserId = await verifyAdminToken(req.headers['authorization']);
  if (!requestingUserId || !ADMIN_USER_IDS.has(requestingUserId)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    res.status(500).json({ error: 'CLERK_SECRET_KEY not configured' });
    return;
  }

  try {
    const clerk = createClerkClient({ secretKey });

    // Clerk paginates at 500 max per call — fine for beta scale
    const response = await clerk.users.getUserList({ limit: 500, offset: 0 });
    const users = response.data.map((u) => ({
      id: u.id,
      name: [u.firstName, u.lastName].filter(Boolean).join(' ') || null,
      email: u.emailAddresses[0]?.emailAddress ?? null,
      imageUrl: u.imageUrl,
      createdAt: new Date(u.createdAt).toISOString(),
      lastSignIn: u.lastSignInAt ? new Date(u.lastSignInAt).toISOString() : null,
    }));

    res.json({ users });
  } catch (err) {
    console.error('[admin/users]', err);
    res.status(500).json({ error: 'Failed to fetch users from Clerk' });
  }
});
