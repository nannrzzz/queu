import { Router, type Request, type Response } from 'express';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { ADMIN_USER_IDS } from '../lib/admins.ts';
import { supabaseAdmin } from '../lib/supabase.ts';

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
// Only callable by an admin — verified via Authorization: Bearer <Clerk JWT>.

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

// ─── GET /api/admin/stats ─────────────────────────────────────────────────────
// Returns platform-wide totals for the admin stats cards.
// Only callable by an admin — verified via Authorization: Bearer <Clerk JWT>.

adminRouter.get('/stats', async (req: Request, res: Response) => {
  const requestingUserId = await verifyAdminToken(req.headers['authorization']);
  if (!requestingUserId || !ADMIN_USER_IDS.has(requestingUserId)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  try {
    const [tasksResult, notesResult, dumpsResult, usersResult] = await Promise.all([
      supabaseAdmin.from('tasks').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('notes').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('brain_dump_sessions').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('tasks').select('user_id'),
    ]);

    const firstError = tasksResult.error ?? notesResult.error ?? dumpsResult.error ?? usersResult.error;
    if (firstError) {
      throw firstError;
    }

    const users = new Set(
      (usersResult.data ?? [])
        .map((row) => (row as { user_id: string | null }).user_id)
        .filter((userId): userId is string => typeof userId === 'string' && userId.length > 0)
    ).size;

    res.json({
      users,
      tasks: tasksResult.count ?? 0,
      notes: notesResult.count ?? 0,
      brainDumps: dumpsResult.count ?? 0,
    });
  } catch (err) {
    console.error('[admin/stats]', err);
    res.status(500).json({ error: 'Failed to fetch admin stats' });
  }
});
