import { Router, type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { verifyClerkJwt, getClerkUser } from '../lib/auth.ts';
import { ADMIN_USER_IDS } from '../lib/admins.ts';
import type { Database } from '../../src/lib/database';

export const betaGateRouter = Router();

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

function getVerifiedEmail(user: Awaited<ReturnType<typeof getClerkUser>>): string {
  if (!user) return '';

  const primaryEmailAddressId = user.primaryEmailAddressId;
  return (
    user.emailAddresses.find((addr) => addr.id === primaryEmailAddressId)?.emailAddress?.trim().toLowerCase() ??
    user.emailAddresses[0]?.emailAddress?.trim().toLowerCase() ??
    ''
  );
}

betaGateRouter.get('/status', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  if (ADMIN_USER_IDS.has(auth.userId)) {
    res.json({ allowed: true, reason: 'admin' });
    return;
  }

  const clerkUser = await getClerkUser(auth.userId);
  const email = getVerifiedEmail(clerkUser);
  if (!email) {
    res.json({ allowed: false, reason: 'waitlist' });
    return;
  }

  const supabase = getSupabase();

  const { data: betaInvite } = await supabase
    .from('beta_invites')
    .select('id, accepted')
    .ilike('email', email)
    .maybeSingle();

  if (betaInvite) {
    const invite = betaInvite as { id: string; accepted?: boolean };
    if (!invite.accepted) {
      await supabase
        .from('beta_invites')
        .update({ accepted: true, accepted_at: new Date().toISOString() })
        .eq('id', invite.id);
    }
    res.json({ allowed: true, reason: 'beta' });
    return;
  }

  const { data: workspaceInvite } = await supabase
    .from('workspace_invites')
    .select('id')
    .ilike('email', email)
    .in('status', ['pending', 'accepted'])
    .maybeSingle();

  if (workspaceInvite) {
    res.json({ allowed: true, reason: 'workspace_invite' });
    return;
  }

  res.json({ allowed: false, reason: 'waitlist' });
});
