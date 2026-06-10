import type { Request } from 'express';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/database';

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

function getClerkTokenFromRequest(req: Request): string | null {
  // Preferred: Authorization: Bearer <jwt>
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) return authHeader.slice(7).trim() || null;

  // Legacy: x-clerk-token header. Some older client code still sends this.
  const clerkTokenHeader = req.headers['x-clerk-token'];
  if (typeof clerkTokenHeader === 'string' && clerkTokenHeader.trim()) return clerkTokenHeader.trim();

  // Legacy: clerkToken in request body. Used by a handful of routes
  // (calendar, meeting create/update). New code should always use the
  // Authorization header instead.
  const body = req.body as Record<string, unknown> | undefined;
  const bodyToken = body && typeof body.clerkToken === 'string' ? body.clerkToken : null;
  if (bodyToken) return bodyToken;

  // Pass 64: the query-string fallback (?clerkToken=...) was removed.
  // Tokens in URLs end up in Railway/Vercel/CDN access logs, browser
  // history, and Referer headers leaked to third-party domains. Never
  // safe; no current call site relies on it. If a future flow needs to
  // pass a token via URL (e.g. an OAuth-style redirect), use a one-time
  // code that can be exchanged for the JWT, not the JWT itself.
  return null;
}

export async function verifyClerkJwt(req: Request): Promise<{ userId: string } | null> {
  const token = getClerkTokenFromRequest(req);
  if (!token) return null;

  try {
    const verified = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
    if (!verified.sub) return null;
    return { userId: verified.sub };
  } catch {
    return null;
  }
}

export async function assertWorkspaceMember(
  supabase: SupabaseClient,
  userId: string,
  workspaceId: string
): Promise<boolean> {
  if (!workspaceId) return false;

  const { data: workspace } = await supabase
    .from('workspaces')
    .select('owner_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if ((workspace as { owner_id?: string } | null)?.owner_id === userId) return true;

  const { data: member } = await supabase
    .from('workspace_members')
    .select('id')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  return !!member;
}

/**
 * Returns true iff the user is the workspace owner OR an active workspace_member
 * with role in ('owner', 'admin'). Use this for admin-class workspace ops:
 * inviting members, managing columns, role changes, etc.
 *
 * Plain members hit this and get false. Use `assertWorkspaceMember` instead
 * for general workspace participation checks.
 */
export async function assertWorkspaceAdmin(
  supabase: SupabaseClient,
  userId: string,
  workspaceId: string
): Promise<boolean> {
  if (!workspaceId) return false;

  const { data: workspace } = await supabase
    .from('workspaces')
    .select('owner_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if ((workspace as { owner_id?: string } | null)?.owner_id === userId) return true;

  const { data: member } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  const role = (member as { role?: string } | null)?.role;
  return role === 'owner' || role === 'admin';
}

export async function getClerkUser(userId: string) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) return null;
  try {
    const clerk = createClerkClient({ secretKey });
    return await clerk.users.getUser(userId);
  } catch {
    return null;
  }
}

// =============================================================================
// resolveActorIdentity
// =============================================================================
// Returns { name, avatar } for a verified Clerk userId acting in a workspace.
// Resolution order (NEVER trusts request body — Pattern A anti-pattern):
//   1. workspace_members row matching this user (active)
//   2. Clerk user profile (firstName + lastName | username | email)
//   3. Fallback string
//
// Originally lived in server/routes/tasks.ts (Pass 73 — Q-20260526-003).
// Promoted to a shared module in Pass Q4 (Q-20260528-005) so workspace/invite
// and workspace/accept-invite can use the same trusted identity instead of
// reading `inviterName` / `name` from the request body.
export async function resolveActorIdentity(
  supabase: SupabaseClient<Database>,
  userId: string,
  workspaceId: string | null
): Promise<{ name: string; avatar: string | null }> {
  if (workspaceId) {
    const { data: member } = await supabase
      .from('workspace_members')
      .select('name, avatar')
      .eq('workspace_id', workspaceId)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();

    const memberRow = member as { name?: string | null; avatar?: string | null } | null;
    if (memberRow?.name && memberRow.name.trim()) {
      return { name: memberRow.name.trim(), avatar: memberRow.avatar ?? null };
    }
  }

  const clerkUser = await getClerkUser(userId);
  if (clerkUser) {
    const first = clerkUser.firstName?.trim() ?? '';
    const last = clerkUser.lastName?.trim() ?? '';
    const full = `${first} ${last}`.trim();
    const fallback =
      full ||
      clerkUser.username ||
      clerkUser.emailAddresses?.[0]?.emailAddress ||
      'Unknown user';
    return { name: fallback, avatar: clerkUser.imageUrl ?? null };
  }

  return { name: 'Unknown user', avatar: null };
}

/**
 * Express middleware: verifies the Clerk JWT and stashes the verified user id
 * on `req.authUserId`. Use this at router level when you want auth gating to
 * fire BEFORE rate limiting (Quinn Q-20260610-007). The limiter then keys off
 * `req.authUserId` instead of an unverified JWT `sub` claim.
 *
 * Sends 401 and ends the response if auth fails.
 */
export async function requireAuth(
  req: import('express').Request,
  res: import('express').Response,
  next: import('express').NextFunction
): Promise<void> {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  (req as import('express').Request & { authUserId?: string }).authUserId = auth.userId;
  next();
}

/**
 * Express middleware factory: verifies the caller is a member of the workspace
 * named in req.body.workspaceId (or req.body.context.workspaceId for the
 * legacy AI /chat shape). Calls assertWorkspaceMember under the hood.
 *
 * - 401 if Clerk auth fails
 * - 400 if no workspaceId in the request body
 * - 403 if the verified user is not a member of the workspace
 *
 * Stashes req.authUserId and req.workspaceId for downstream handlers.
 *
 * Use on every /api/ai/* endpoint to close Quinn Q-20260610-002 (no workspace
 * gate → any authed user can burn another tenant's AI quota).
 */
export function requireMember() {
  return async (
    req: import('express').Request,
    res: import('express').Response,
    next: import('express').NextFunction
  ): Promise<void> => {
    const auth = await verifyClerkJwt(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const body = (req.body ?? {}) as { workspaceId?: unknown; context?: { workspaceId?: unknown } };
    const candidate = body.workspaceId ?? body.context?.workspaceId;
    if (typeof candidate !== 'string' || !candidate) {
      res.status(400).json({ error: 'workspaceId required' });
      return;
    }
    const ok = await assertWorkspaceMember(getSupabase(), auth.userId, candidate);
    if (!ok) {
      res.status(403).json({ error: 'Not a member of this workspace' });
      return;
    }
    (req as import('express').Request & { authUserId?: string; workspaceId?: string }).authUserId = auth.userId;
    (req as import('express').Request & { authUserId?: string; workspaceId?: string }).workspaceId = candidate;
    next();
  };
}

export { getSupabase };
