import { Router, type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { verifyClerkJwt, getClerkUser } from '../lib/auth.ts';

export const usersRouter = Router();

function supabaseAdmin() {
  return createClient(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || ''
  );
}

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

  // Authorization (Q-20260615-002): only allow profile lookups for the caller
  // themselves or for users who share at least one workspace with the caller.
  // Prevents email enumeration across the whole Clerk tenant.
  if (userId !== auth.userId) {
    const sb = supabaseAdmin();
    const { data: myWs } = await sb
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', auth.userId)
      .eq('status', 'active');
    const myWsIds = (myWs ?? []).map((r) => r.workspace_id);
    let shared = false;
    if (myWsIds.length > 0) {
      const { data: tgt } = await sb
        .from('workspace_members')
        .select('workspace_id')
        .eq('user_id', userId)
        .eq('status', 'active')
        .in('workspace_id', myWsIds)
        .limit(1);
      shared = !!(tgt && tgt.length > 0);
    }
    if (!shared) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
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

  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || null;
  const avatar = user.imageUrl ?? null;

  // Self-healing: any workspace_members rows for this user where
  // name was backfilled with the raw user_id (Pass G placeholder) get
  // updated to the real Clerk profile.
  if (name || email) {
    try {
      const sb = supabaseAdmin();
      await sb
        .from('workspace_members')
        .update({
          name: name || email || userId,
          email: email ?? '',
          avatar,
        })
        .eq('user_id', userId)
        .eq('name', userId); // only the placeholder rows
    } catch (err) {
      console.warn('[users/profile] self-heal update failed (non-fatal):', err);
    }
  }

  res.json({
    id: user.id,
    name,
    email,
    avatar,
  });
});
