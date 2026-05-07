import { Router, type Request, type Response } from 'express';
import { supabaseAdmin } from '../lib/supabase.ts';
import { generateRawToken } from '../lib/mcp.ts';

export const tokensRouter = Router();

tokensRouter.get('/', async (req: Request, res: Response) => {
  const userId = req.query.userId as string;
  if (!userId) {
    res.status(400).json({ error: 'userId required' });
    return;
  }

  const { data, error } = await supabaseAdmin
    .from('personal_access_tokens')
    .select('id, name, workspace_id, token_prefix, last_used_at, created_at, revoked_at')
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
  const userId = req.query.userId as string;
  const limit = Math.min(parseInt((req.query.limit as string) ?? '50', 10) || 50, 200);
  if (!userId) {
    res.status(400).json({ error: 'userId required' });
    return;
  }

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
  const userId = req.query.userId as string;
  if (!userId) {
    res.status(400).json({ error: 'userId required' });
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

tokensRouter.post('/', async (req: Request, res: Response) => {
  const { userId, workspaceId, name } = req.body as { userId: string; workspaceId: string; name: string };
  if (!userId || !workspaceId || !name?.trim()) {
    res.status(400).json({ error: 'userId, workspaceId, name required' });
    return;
  }

  const { raw, hash, prefix } = generateRawToken();
  const { data, error } = await supabaseAdmin
    .from('personal_access_tokens')
    .insert({ user_id: userId, workspace_id: workspaceId, name: name.trim(), token_hash: hash, token_prefix: prefix })
    .select('id, name, workspace_id, token_prefix, created_at')
    .single();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ token: data, raw });
});

tokensRouter.post('/:id/revoke', async (req: Request, res: Response) => {
  const id = req.params.id;
  const userId = req.body.userId as string;
  if (!userId) {
    res.status(400).json({ error: 'userId required' });
    return;
  }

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
