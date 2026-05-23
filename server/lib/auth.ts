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

export { getSupabase };
