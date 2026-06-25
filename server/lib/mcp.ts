import type { Request, Response } from 'express';
import crypto from 'crypto';
import { supabaseAdmin } from './supabase.ts';
import { getRegisteredPrompts, getRegisteredPrompt } from './mcpPrompts.ts';
import { getRegisteredResources, readRegisteredResource } from './mcpResources.ts';
import { getAccountBilling } from './accountBilling.ts';
import { resolveActorIdentity } from './auth.ts';
import type { Json } from '../../src/lib/database';

const FULL_ACCESS_USER_IDS = (process.env.MCP_FULL_ACCESS_USER_IDS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Resolve the MCP tier for a Clerk user id.
 *
 * Tier model (Pass U4 2026-06-10):
 *   - FULL_ACCESS_USER_IDS env-var allowlist  → 'pro' (internal / dogfood)
 *   - account_billing.tier === 'pro' or 'professional'
 *     AND plan_status in (active | trialing | past_due) → 'pro'
 *   - everyone else → 'free'
 *
 * 'free' tier keeps MCP READ access (tools/list, prompts/list, resources/list,
 * and read-only tool calls like list_tasks / list_meetings / search) so MCP
 * remains a discovery surface for would-be Pro converters. WRITE and ADMIN
 * tools are gated by tierAllowsWrite / tierAllowsAdmin (defined below) and
 * already return -32002 for the 'free' tier.
 *
 * Pre-U4 bug: this function returned 'trial' for every non-allowlisted user,
 * and `tierAllowsWrite('trial') === true`. That meant every free signup had
 * full MCP write + admin access — a hard paywall hole called out by Jared on
 * the 2026-06-10 go-live review.
 */
export async function getUserTier(userId: string): Promise<'pro' | 'trial' | 'free'> {
  if (FULL_ACCESS_USER_IDS.includes(userId)) return 'pro';
  try {
    const billing = await getAccountBilling(userId);
    const entitled = ['active', 'trialing', 'past_due'].includes(billing.plan_status);
    const paidTier = billing.tier === 'pro' || billing.tier === 'professional';
    if (entitled && paidTier) return 'pro';
    if (billing.plan_status === 'trialing') return 'trial';
  } catch (err) {
    // Fail closed: if we can't read billing, treat the user as free. They
    // still get MCP read access, just no writes.
    console.error('[mcp/getUserTier] billing lookup failed', { userId, error: err });
  }
  return 'free';
}

export function tierAllowsWrite(tier: 'pro' | 'trial' | 'free'): boolean {
  return tier === 'pro' || tier === 'trial';
}

export function tierAllowsAdmin(tier: 'pro' | 'trial' | 'free'): boolean {
  return tier === 'pro' || tier === 'trial';
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface McpContext {
  userId: string;
  defaultWorkspaceId: string | null;
  tokenId: string;
  tokenName?: string | null;
  scope?: string;
  tier: 'pro' | 'trial' | 'free';
  getAccessibleWorkspaces: () => Promise<Array<{ id: string; name: string; role: string }>>;
}

export type McpToolHandler = (args: unknown, ctx: McpContext) => Promise<unknown>;

const tools = new Map<string, { def: McpToolDefinition; handler: McpToolHandler }>();
const rateLimitWindow = new Map<string, number[]>();
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const READ_TOOLS = new Set(['list_tasks', 'list_meetings', 'list_projects', 'get_briefing', 'search', 'whoami', 'ask_help']);
const WRITE_TOOLS = new Set(['create_task', 'update_task', 'complete_task', 'create_meeting', 'create_project', 'brain_dump', 'create_category', 'create_template', 'bulk_create_tasks']);
const ADMIN_TOOLS = new Set(['update_workspace', 'set_home_layout']);

// Maps an MCP write tool name -> Activity event_type. Tools absent here are not logged
// (reads + set_home_layout, which is per-user UI config and would be noise).
const MCP_ACTIVITY_EVENTS: Record<string, string> = {
  create_task: 'mcp_task_created',
  bulk_create_tasks: 'mcp_tasks_created',
  update_task: 'mcp_task_updated',
  complete_task: 'mcp_task_completed',
  create_meeting: 'mcp_meeting_created',
  create_project: 'mcp_project_created',
  create_category: 'mcp_category_created',
  create_template: 'mcp_template_created',
  brain_dump: 'mcp_brain_dump',
  update_workspace: 'mcp_workspace_updated',
};

function checkRateLimit(tokenId: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  const times = rateLimitWindow.get(tokenId) ?? [];
  const recent = times.filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    const oldest = recent[0];
    const retryAfter = Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000);
    rateLimitWindow.set(tokenId, recent);
    return { allowed: false, retryAfter };
  }
  recent.push(now);
  rateLimitWindow.set(tokenId, recent);
  return { allowed: true, retryAfter: 0 };
}

export function registerTool(def: McpToolDefinition, handler: McpToolHandler) {
  tools.set(def.name, { def, handler });
}

export const registerMcpTool = registerTool;

export function getRegisteredTools(): McpToolDefinition[] {
  return Array.from(tools.values()).map((t) => t.def);
}

export async function callRegisteredTool(name: string, args: unknown, ctx: McpContext): Promise<unknown> {
  const tool = tools.get(name);
  if (!tool) throw new Error(`unknown tool: ${name}`);
  return tool.handler(args, ctx);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateRawToken(): { raw: string; hash: string; prefix: string } {
  const random = crypto.randomBytes(24).toString('hex');
  const raw = `queu_pat_${random}`;
  const hash = hashToken(raw);
  const prefix = raw.slice(0, 16);
  return { raw, hash, prefix };
}

export interface TokenRow {
  id: string;
  user_id: string;
  workspace_id: string | null;
  default_workspace_id: string | null;
  revoked_at: string | null;
  name?: string | null;
  scope?: string | null;
  tier: 'pro' | 'trial' | 'free';
}

export class McpWorkspaceRequiredError extends Error {
  available: Array<{ id: string; name: string; description: string | null }>;

  constructor(available: Array<{ id: string; name: string; description: string | null }>) {
    super('workspace_required');
    this.available = available;
  }
}

type ResolveOpts = {
  fromProjectId?: string;
  required: boolean;
  noDefault?: boolean;
};

type ResolveResult =
  | { ok: true; workspaceId: string; source: 'arg' | 'project' | 'default' }
  | {
      ok: false;
      reason: 'ambiguous' | 'no_default';
      availableWorkspaces: Array<{ id: string; name: string; description: string | null }>;
    };

type ToolResultWithAudit = { _audit_workspace_id?: string } & Record<string, unknown>;

async function getWorkspaceDetailsByIds(ids: string[]): Promise<Array<{ id: string; name: string; description: string | null }>> {
  if (ids.length === 0) return [];
  const { data, error } = await supabaseAdmin
    .from('workspaces')
    .select('id, name, description')
    .in('id', ids)
    .order('name', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    description: typeof row.description === 'string' ? row.description : null,
  }));
}

function extractAuditWorkspaceId(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const auditWorkspaceId = (result as ToolResultWithAudit)._audit_workspace_id;
  return typeof auditWorkspaceId === 'string' && auditWorkspaceId.trim() ? auditWorkspaceId : null;
}

function stripAuditWorkspaceId(result: unknown): unknown {
  if (!result || typeof result !== 'object') return result;
  if (!('_audit_workspace_id' in (result as Record<string, unknown>))) return result;
  const clone = { ...(result as Record<string, unknown>) };
  delete clone._audit_workspace_id;
  return clone;
}

async function getAuditWorkspaceFallback(ctx: McpContext): Promise<string | null> {
  if (ctx.defaultWorkspaceId) return ctx.defaultWorkspaceId;
  const accessible = await ctx.getAccessibleWorkspaces();
  return accessible[0]?.id ?? null;
}

function extractMcpEntity(toolName: string, rawResult: unknown): { title: string | null; id: string | null } {
  const r = (rawResult ?? {}) as Record<string, any>;
  switch (toolName) {
    case 'create_task':
    case 'update_task':
    case 'complete_task':
      return { title: r.task?.title ?? null, id: r.task?.id ?? null };
    case 'bulk_create_tasks': {
      const n = typeof r.count === 'number' ? r.count : null;
      return { title: n != null ? `${n} task${n === 1 ? '' : 's'}` : null, id: null };
    }
    case 'create_meeting':
      return { title: r.meeting?.title ?? null, id: r.meeting?.id ?? null };
    case 'create_project':
      return { title: r.project?.name ?? null, id: r.project?.id ?? null };
    case 'create_category':
    case 'create_template':
    case 'update_workspace':
      return { title: r.name ?? null, id: r.id ?? null };
    case 'brain_dump': {
      const n = typeof r.extracted_count === 'number' ? r.extracted_count : null;
      return { title: n != null ? `${n} item${n === 1 ? '' : 's'}` : null, id: r.session_id ?? null };
    }
    default:
      return { title: null, id: null };
  }
}

async function logMcpActivity(
  ctx: McpContext,
  toolName: string,
  rawResult: unknown,
  workspaceId: string | null,
  args: unknown,
): Promise<void> {
  let eventType = MCP_ACTIVITY_EVENTS[toolName];
  if (!eventType || !workspaceId) return;
  if (toolName === 'update_task' || toolName === 'complete_task') {
    const a = (args ?? {}) as { status?: unknown };
    const status = typeof a.status === 'string'
      ? a.status
      : (toolName === 'complete_task' ? 'completed' : undefined);
    if (status === 'completed') eventType = 'mcp_task_completed';
    else if (status === 'backlog') eventType = 'mcp_task_backlogged';
    else if (status === 'in-progress') eventType = 'mcp_task_started';
    else if (status === 'not-started') eventType = 'mcp_task_reopened';
  }
  try {
    const { title, id } = extractMcpEntity(toolName, rawResult);
    const actor = await resolveActorIdentity(supabaseAdmin, ctx.userId, workspaceId);
    await supabaseAdmin.from('workspace_activity').insert({
      workspace_id: workspaceId,
      actor_user_id: ctx.userId,
      actor_name: actor.name,
      actor_avatar: actor.avatar ?? null,
      event_type: eventType,
      entity_id: id,
      project_id: null,
      entity_title: title,
      detail: ctx.tokenName ?? null,
    });
  } catch (err) {
    console.error('[logMcpActivity] failed (non-fatal)', { toolName, err });
  }
}

async function insertAuditRow(payload: {
  tokenId: string;
  userId: string;
  workspaceId: string | null;
  toolName: string;
  args: Json | null;
  status: 'success' | 'error' | 'rate_limited';
  errorMessage?: string;
  durationMs?: number;
}) {
  const fallbackWorkspaceId = payload.workspaceId;
  if (!fallbackWorkspaceId) {
    console.error('[mcp-audit] skipped (no workspace id)', {
      tool: payload.toolName,
      userId: payload.userId,
      tokenId: payload.tokenId,
      status: payload.status,
    });
    return;
  }

  void supabaseAdmin
    .from('mcp_audit_log')
    .insert({
      token_id: payload.tokenId,
      user_id: payload.userId,
      workspace_id: fallbackWorkspaceId,
      tool_name: payload.toolName,
      args: payload.args,
      result_status: payload.status,
      error_message: payload.errorMessage,
      duration_ms: payload.durationMs,
    })
    .then(({ error }) => {
      if (error) {
        console.error('[mcp-audit] insert failed', {
          tool: payload.toolName,
          userId: payload.userId,
          tokenId: payload.tokenId,
          status: payload.status,
          error: error.message,
        });
      } else {
        console.log('[mcp-audit] insert ok', {
          tool: payload.toolName,
          userId: payload.userId,
          tokenId: payload.tokenId,
          status: payload.status,
        });
      }
    });
}

export async function resolveWorkspace(
  args: { workspace_id?: string; project_id?: string },
  ctx: McpContext,
  opts: ResolveOpts
): Promise<ResolveResult> {
  const accessible = await ctx.getAccessibleWorkspaces();
  const accessibleIds = new Set(accessible.map((w) => w.id));

  const argWorkspaceId = typeof args.workspace_id === 'string' ? args.workspace_id.trim() : '';
  if (argWorkspaceId) {
    if (!accessibleIds.has(argWorkspaceId)) {
      throw new Error('workspace_id is not accessible by this user');
    }
    return { ok: true, workspaceId: argWorkspaceId, source: 'arg' };
  }

  const projectId = opts.fromProjectId?.trim() || (typeof args.project_id === 'string' ? args.project_id.trim() : '');
  if (projectId) {
    const { data: project, error } = await supabaseAdmin
      .from('projects')
      .select('id, workspace_id')
      .eq('id', projectId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!project) throw new Error(`project not found: ${projectId}`);
    if (!accessibleIds.has(String(project.workspace_id))) {
      throw new Error('project_id is not accessible by this user');
    }
    return { ok: true, workspaceId: String(project.workspace_id), source: 'project' };
  }

  if (!opts.noDefault && ctx.defaultWorkspaceId) {
    if (!accessibleIds.has(ctx.defaultWorkspaceId)) {
      throw new Error('default workspace is no longer accessible by this user');
    }
    return { ok: true, workspaceId: ctx.defaultWorkspaceId, source: 'default' };
  }

  const availableWorkspaces = await getWorkspaceDetailsByIds(Array.from(accessibleIds));
  if (opts.required) {
    return { ok: false, reason: 'no_default', availableWorkspaces };
  }

  return { ok: false, reason: 'ambiguous', availableWorkspaces };
}

function safeCompareHash(storedHash: string, candidateRaw: string): boolean {
  const candidateHash = hashToken(candidateRaw);
  const a = Buffer.from(storedHash);
  const b = Buffer.from(candidateHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function validateToken(authHeader: string | undefined): Promise<TokenRow | null> {
  if (!authHeader) return null;
  const patMatch = authHeader.match(/^Bearer\s+(queu_pat_[a-f0-9]+)$/);
  const atMatch = authHeader.match(/^Bearer\s+(queu_at_[a-f0-9]+)$/);

  if (patMatch) {
    const raw = patMatch[1];
    const hash = hashToken(raw);
    const { data, error } = await supabaseAdmin
      .from('personal_access_tokens')
      .select('id, user_id, workspace_id, default_workspace_id, revoked_at, token_hash, name')
      .eq('token_hash', hash)
      .is('revoked_at', null)
      .maybeSingle();
    if (error || !data) return null;
    if (!safeCompareHash(String(data.token_hash), raw)) return null;
    void supabaseAdmin
      .from('personal_access_tokens')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', data.id);
    return {
      id: data.id,
      user_id: data.user_id,
      workspace_id: data.workspace_id,
      default_workspace_id: data.default_workspace_id,
      revoked_at: data.revoked_at,
      name: data.name,
      tier: await getUserTier(data.user_id),
    } as TokenRow;
  }

  if (atMatch) {
    const raw = atMatch[1];
    const hash = hashToken(raw);
    const { data } = await supabaseAdmin
      .from('oauth_access_tokens')
      .select('id, user_id, workspace_id, revoked_at, expires_at, scope, token_hash')
      .eq('token_hash', hash)
      .is('revoked_at', null)
      .maybeSingle();
    if (!data) return null;
    if (!safeCompareHash(String(data.token_hash), raw)) return null;
    if (new Date(data.expires_at) < new Date()) return null;
    return {
      id: data.id,
      user_id: data.user_id,
      workspace_id: data.workspace_id,
      default_workspace_id: data.workspace_id,
      revoked_at: null,
      scope: data.scope,
      tier: await getUserTier(data.user_id),
    } as TokenRow;
  }

  return null;
}

async function handleRpc(req: JsonRpcRequest, ctx: McpContext): Promise<JsonRpcResponse> {
  const id = req.id ?? null;

  try {
    if (req.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: {
            tools: {},
            resources: { listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: { name: 'queu-mcp', version: '0.1.0' },
        },
      };
    }

    if (req.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: getRegisteredTools() },
      };
    }

    if (req.method === 'tools/call') {
      const params = req.params as { name?: string; arguments?: unknown };
      if (!params?.name) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: 'tool name required' } };
      }
      const tool = tools.get(params.name);
      if (!tool) {
        const auditArgs = params.arguments === undefined ? null : (params.arguments as Json);
        await insertAuditRow({
          tokenId: ctx.tokenId,
          userId: ctx.userId,
          workspaceId: await getAuditWorkspaceFallback(ctx),
          toolName: params.name,
          args: auditArgs,
          status: 'error',
          errorMessage: `unknown tool: ${params.name}`,
        });
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `unknown tool: ${params.name}` } };
      }
      const scopeSet = new Set((ctx.scope ?? '').split(/\s+/).filter(Boolean));
      const hasFullScope = ctx.scope === undefined;
      const hasAdmin = scopeSet.has('admin');
      const requiredScope = READ_TOOLS.has(params.name)
        ? 'read'
        : WRITE_TOOLS.has(params.name)
          ? 'write'
          : ADMIN_TOOLS.has(params.name)
            ? 'admin'
            : null;
      const hasRequiredScope = hasFullScope
        ? true
        : requiredScope === 'read'
          ? hasAdmin || scopeSet.has('read')
          : requiredScope === 'write'
            ? hasAdmin || scopeSet.has('write')
            : requiredScope === 'admin'
              ? hasAdmin
              : true;
      if (!hasRequiredScope) {
        return { jsonrpc: '2.0', id, error: { code: -32001, message: 'insufficient scope' } };
      }
      if (WRITE_TOOLS.has(params.name) && !tierAllowsWrite(ctx.tier)) {
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32002,
            message: "Your plan doesn't include MCP write access. Upgrade to Pro to enable AI-driven changes.",
          },
        };
      }
      if (ADMIN_TOOLS.has(params.name) && !tierAllowsAdmin(ctx.tier)) {
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32002,
            message: "Your plan doesn't include MCP write access. Upgrade to Pro to enable AI-driven changes.",
          },
        };
      }
      const limit = checkRateLimit(ctx.tokenId);
      if (!limit.allowed) {
        const auditArgs = params.arguments === undefined ? null : (params.arguments as Json);
        await insertAuditRow({
          tokenId: ctx.tokenId,
          userId: ctx.userId,
          workspaceId: await getAuditWorkspaceFallback(ctx),
          toolName: params.name,
          args: auditArgs,
          status: 'rate_limited',
          errorMessage: `retry after ${limit.retryAfter}s`,
        });
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32000,
            message: `Rate limit exceeded. Retry in ${limit.retryAfter} seconds.`,
            data: { retryAfter: limit.retryAfter },
          },
        };
      }
      const startedAt = Date.now();
      try {
        const rawResult = await tool.handler(params.arguments ?? {}, ctx);
        const auditWorkspaceId = extractAuditWorkspaceId(rawResult) ?? (await getAuditWorkspaceFallback(ctx));
        const durationMs = Date.now() - startedAt;
        const auditArgs = params.arguments === undefined ? null : (params.arguments as Json);
        await insertAuditRow({
          tokenId: ctx.tokenId,
          userId: ctx.userId,
          workspaceId: auditWorkspaceId,
          toolName: params.name,
          args: auditArgs,
          status: 'success',
          durationMs,
        });
        void logMcpActivity(ctx, params.name, rawResult, auditWorkspaceId, params.arguments);
        const result = stripAuditWorkspaceId(rawResult);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result) }],
          },
        };
      } catch (err) {
        const auditArgs = params.arguments === undefined ? null : (params.arguments as Json);
        const durationMs = Date.now() - startedAt;
        const auditWorkspaceId = await getAuditWorkspaceFallback(ctx);

        if (err instanceof McpWorkspaceRequiredError) {
          const names = err.available.map((w) => w.name).join(', ');
          await insertAuditRow({
            tokenId: ctx.tokenId,
            userId: ctx.userId,
            workspaceId: auditWorkspaceId,
            toolName: params.name,
            args: auditArgs,
            status: 'error',
            errorMessage: 'workspace_required',
            durationMs,
          });
          return {
            jsonrpc: '2.0',
            id,
            error: {
              code: -32000,
              message: 'workspace_required',
              data: {
                error: 'workspace_required',
                message: `I need to know which workspace this should go in. Available workspaces: ${names}. Which one?`,
                available_workspaces: err.available,
              },
            },
          };
        }

        const message = err instanceof Error ? err.message : String(err);
        await insertAuditRow({
          tokenId: ctx.tokenId,
          userId: ctx.userId,
          workspaceId: auditWorkspaceId,
          toolName: params.name,
          args: auditArgs,
          status: 'error',
          errorMessage: message,
          durationMs,
        });
        return { jsonrpc: '2.0', id, error: { code: -32000, message } };
      }
    }

    if (req.method === 'resources/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { resources: getRegisteredResources() },
      };
    }

    if (req.method === 'resources/read') {
      const params = req.params as { uri?: string };
      if (!params?.uri) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: 'uri required' } };
      }
      const resource = await readRegisteredResource(params.uri);
      if (!resource) {
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `unknown resource: ${params.uri}` } };
      }
      return {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [{ uri: params.uri, mimeType: resource.mimeType, text: resource.text }],
        },
      };
    }

    if (req.method === 'prompts/list') {
      return { jsonrpc: '2.0', id, result: { prompts: getRegisteredPrompts() } };
    }

    if (req.method === 'prompts/get') {
      const params = req.params as { name?: string; arguments?: Record<string, string> };
      if (!params?.name) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: 'prompt name required' } };
      }
      try {
        const prompt = await getRegisteredPrompt(params.name, params.arguments ?? {});
        if (!prompt) {
          return { jsonrpc: '2.0', id, error: { code: -32601, message: `unknown prompt: ${params.name}` } };
        }
        return { jsonrpc: '2.0', id, result: prompt };
      } catch (e) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: (e as Error).message } };
      }
    }

    return { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${req.method}` } };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { jsonrpc: '2.0', id, error: { code: -32603, message } };
  }
}

export async function loadAccessibleWorkspaces(userId: string): Promise<Array<{ id: string; name: string; role: string }>> {
  const [ownedRes, memberRes] = await Promise.all([
    supabaseAdmin.from('workspaces').select('id, name').eq('owner_id', userId),
    supabaseAdmin.from('workspace_members').select('workspace_id, role').eq('user_id', userId).eq('status', 'active'),
  ]);

  if (ownedRes.error) throw new Error(ownedRes.error.message);
  if (memberRes.error) throw new Error(memberRes.error.message);

  const ownedRows = ownedRes.data ?? [];
  const memberRows = memberRes.data ?? [];
  const map = new Map<string, { id: string; name: string; role: string }>();
  const memberWorkspaceIdsToLoad = new Set<string>();
  const memberRoleByWorkspace = new Map<string, string>();

  for (const workspace of ownedRows) {
    map.set(String(workspace.id), { id: String(workspace.id), name: String(workspace.name), role: 'owner' });
  }

  for (const member of memberRows) {
    const workspaceId = String(member.workspace_id);
    if (!workspaceId) continue;
    memberRoleByWorkspace.set(workspaceId, String(member.role ?? 'member'));
    if (!map.has(workspaceId)) memberWorkspaceIdsToLoad.add(workspaceId);
  }

  if (memberWorkspaceIdsToLoad.size > 0) {
    const { data: memberWorkspaces, error } = await supabaseAdmin
      .from('workspaces')
      .select('id, name')
      .in('id', Array.from(memberWorkspaceIdsToLoad));
    if (error) throw new Error(error.message);
    for (const workspace of memberWorkspaces ?? []) {
      const workspaceId = String(workspace.id);
      map.set(workspaceId, {
        id: workspaceId,
        name: String(workspace.name),
        role: memberRoleByWorkspace.get(workspaceId) ?? 'member',
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function mcpHandler(req: Request, res: Response): Promise<void> {
  const tokenRow = await validateToken(req.headers.authorization);
  if (!tokenRow) {
    res.status(401).json({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32001, message: 'invalid or missing token' },
    });
    return;
  }

  let cachedAccessibleWorkspaces: Array<{ id: string; name: string; role: string }> | null = null;
  const ctx: McpContext = {
    userId: tokenRow.user_id,
    defaultWorkspaceId: tokenRow.default_workspace_id ?? tokenRow.workspace_id,
    tokenId: tokenRow.id,
    tokenName: tokenRow.name ?? null,
    scope: tokenRow.scope ?? undefined,
    tier: tokenRow.tier,
    getAccessibleWorkspaces: async () => {
      if (cachedAccessibleWorkspaces) return cachedAccessibleWorkspaces;
      cachedAccessibleWorkspaces = await loadAccessibleWorkspaces(tokenRow.user_id);
      return cachedAccessibleWorkspaces;
    },
  };

  const body = req.body;

  if (Array.isArray(body)) {
    const responses = await Promise.all(body.map((r) => handleRpc(r as JsonRpcRequest, ctx)));
    res.json(responses);
    return;
  }

  const response = await handleRpc(body as JsonRpcRequest, ctx);
  res.json(response);
}
