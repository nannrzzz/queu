import { Router, type Request, type Response } from 'express';
import { verifyToken } from '@clerk/backend';
import { ADMIN_USER_IDS } from '../lib/admins.ts';
import { supabaseAdmin } from '../lib/supabase.ts';
import { generateRawToken } from '../lib/mcp.ts';

export const tokensRouter = Router();

async function verifyClerkUser(authHeader: string | undefined): Promise<string | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  try {
    const verified = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
    return verified.sub ?? null;
  } catch {
    return null;
  }
}

async function userCanAccessWorkspace(userId: string, workspaceId: string): Promise<boolean> {
  const { data: owned, error: ownedError } = await supabaseAdmin
    .from('workspaces')
    .select('id')
    .eq('id', workspaceId)
    .eq('owner_id', userId)
    .maybeSingle();
  if (ownedError) throw ownedError;
  if (owned) return true;

  const { data: member, error: memberError } = await supabaseAdmin
    .from('workspace_members')
    .select('id')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  if (memberError) throw memberError;

  return !!member;
}

tokensRouter.get('/', async (req: Request, res: Response) => {
  const userId = await verifyClerkUser(req.headers['authorization']);
  if (!userId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const { data, error } = await supabaseAdmin
    .from('personal_access_tokens')
    .select('id, name, workspace_id, token_prefix, scope, last_used_at, created_at, revoked_at')
    .eq('user_id', userId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false });

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ tokens: data ?? [] });
});

tokensRouter.get('/audit', async (req: Request, res: Response) => {
  const userId = await verifyClerkUser(req.headers['authorization']);
  if (!userId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const limit = Math.min(parseInt((req.query.limit as string) ?? '50', 10) || 50, 200);

  const { data, error } = await supabaseAdmin
    .from('mcp_audit_log')
    .select('id, token_id, tool_name, result_status, error_message, duration_ms, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ entries: data ?? [] });
});

tokensRouter.get('/audit/stats', async (req: Request, res: Response) => {
  const userId = await verifyClerkUser(req.headers['authorization']);
  if (!userId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabaseAdmin
    .from('mcp_audit_log')
    .select('result_status, tool_name')
    .eq('user_id', userId)
    .gte('created_at', since);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  const total = data?.length ?? 0;
  const success = data?.filter((r) => r.result_status === 'success').length ?? 0;
  const errors = data?.filter((r) => r.result_status === 'error').length ?? 0;
  const rateLimited = data?.filter((r) => r.result_status === 'rate_limited').length ?? 0;
  const byTool: Record<string, number> = {};
  for (const r of data ?? []) {
    byTool[r.tool_name] = (byTool[r.tool_name] ?? 0) + 1;
  }

  res.json({ total, success, errors, rateLimited, byTool, windowDays: 7 });
});

tokensRouter.get('/audit/debug', async (req: Request, res: Response) => {
  const userId = await verifyClerkUser(req.headers['authorization']);
  if (!userId || !ADMIN_USER_IDS.has(userId)) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }

  const { count, error: countError } = await supabaseAdmin
    .from('mcp_audit_log')
    .select('*', { count: 'exact', head: true });

  if (countError) {
    res.status(500).json({ error: countError.message });
    return;
  }

  const { data, error } = await supabaseAdmin
    .from('mcp_audit_log')
    .select('user_id, result_status, tool_name, created_at, error_message')
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  const rows = data ?? [];
  const byUserId: Record<string, number> = {};
  const byStatus: Record<'success' | 'error' | 'rate_limited', number> = {
    success: 0,
    error: 0,
    rate_limited: 0,
  };
  const byTool: Record<string, number> = {};

  for (const row of rows) {
    byUserId[row.user_id] = (byUserId[row.user_id] ?? 0) + 1;
    if (row.result_status in byStatus) {
      byStatus[row.result_status as keyof typeof byStatus] += 1;
    }
    byTool[row.tool_name] = (byTool[row.tool_name] ?? 0) + 1;
  }

  const lastTenRows = rows.slice(0, 10).map(({ user_id, tool_name, result_status, created_at, error_message }) => ({
    user_id,
    tool_name,
    result_status,
    created_at,
    error_message,
  }));

  res.json({
    totalRows: count ?? 0,
    recentRowsReturned: rows.length,
    byUserId,
    byStatus,
    byTool,
    lastTenRows,
  });
});

tokensRouter.post('/', async (req: Request, res: Response) => {
  const userId = await verifyClerkUser(req.headers['authorization']);
  if (!userId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const { workspaceId, name, scope } = req.body as {
    workspaceId: string;
    name: string;
    scope?: 'read' | 'write' | 'read+write';
  };
  if (!workspaceId || !name?.trim()) {
    res.status(400).json({ error: 'workspaceId, name required' });
    return;
  }
  const mappedScope = scope === 'read' ? 'read' : scope === 'write' ? 'write' : 'read write';

  let canAccess = false;
  try {
    canAccess = await userCanAccessWorkspace(userId, workspaceId);
  } catch (err) {
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'tokens/create' }, extra: { userId, workspaceId } });
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to verify workspace access' });
    return;
  }

  if (!canAccess) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }

  const { raw, hash, prefix } = generateRawToken();
  const { data, error } = await supabaseAdmin
    .from('personal_access_tokens')
    .insert({
      user_id: userId,
      workspace_id: workspaceId,
      name: name.trim(),
      token_hash: hash,
      token_prefix: prefix,
      scope: mappedScope,
    })
    .select('id, name, workspace_id, token_prefix, scope, created_at')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ token: data, raw });
});

tokensRouter.post('/:id/rotate', async (req: Request, res: Response) => {
  const userId = await verifyClerkUser(req.headers['authorization']);
  if (!userId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const id = req.params.id;

  const { data: existingToken, error: existingError } = await supabaseAdmin
    .from('personal_access_tokens')
    .select('id, name, workspace_id, scope, default_workspace_id')
    .eq('id', id)
    .eq('user_id', userId)
    .is('revoked_at', null)
    .maybeSingle();

  if (existingError) {
    res.status(500).json({ error: existingError.message });
    return;
  }

  if (!existingToken) {
    res.status(404).json({ error: 'not found' });
    return;
  }

  const { raw, hash, prefix } = generateRawToken();
  const { data, error } = await (supabaseAdmin as any)
    .from('personal_access_tokens')
    .insert({
      user_id: userId,
      workspace_id: existingToken.workspace_id,
      name: existingToken.name,
      token_hash: hash,
      token_prefix: prefix,
      scope: existingToken.scope,
      default_workspace_id: existingToken.default_workspace_id,
    })
    .select('id, name, workspace_id, token_prefix, scope, created_at')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  const { error: revokeError } = await supabaseAdmin
    .from('personal_access_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId);

  if (revokeError) {
    res.status(500).json({ error: revokeError.message });
    return;
  }

  res.json({ token: data, raw });
});

tokensRouter.post('/:id/revoke', async (req: Request, res: Response) => {
  const userId = await verifyClerkUser(req.headers['authorization']);
  if (!userId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const id = req.params.id;

  const { error } = await supabaseAdmin
    .from('personal_access_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ ok: true });
});
