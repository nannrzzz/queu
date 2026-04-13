import { Router, type Request, type Response } from 'express';
import { createClerkClient } from '@clerk/backend';

export const adminRouter = Router();

// Add Clerk user IDs here to grant admin access
const ADMIN_USER_IDS = new Set([
  'user_3C5INNVjByhoPpuBYPqUnrbssxt', // Jared Nolan (original)
  'user_3BomSdEmKQKh8Z9ttCq6kcH5hIY', // Jared Nolan (confirmed via API)
  // Zachary Arrington (zachary.arrington37@gmail.com) — add ID once visible in admin panel
]);

// ─── GET /api/admin/users ─────────────────────────────────────────────────────
// Returns Clerk user list (name + email + id) for the admin panel.
// Only callable by the admin user — verified via the x-user-id header set by the client.

adminRouter.get('/users', async (req: Request, res: Response) => {
  const requestingUserId = req.headers['x-user-id'] as string | undefined;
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
