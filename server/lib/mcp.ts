import type { Request, Response } from 'express';
import crypto from 'crypto';
import { supabaseAdmin } from './supabase.ts';
import { getRegisteredPrompts, getRegisteredPrompt } from './mcpPrompts.ts';
import { getRegisteredResources, readRegisteredResource } from './mcpResources.ts';
import type { Json } from '../../src/lib/database';

const FULL_ACCESS_USER_IDS = (process.env.MCP_FULL_ACCESS_USER_IDS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export function getUserTier(userId: string): 'pro' | 'trial' | 'free' {
  if (FULL_ACCESS_USER_IDS.includes(userId)) return 'pro';
  // Future: check Stripe subscription status
  // For now: everyone else is 'trial' (since we want all beta users to taste the AI experience)
  return 'trial';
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
  workspaceId: string;
  tokenId: string;
  scope?: string;
  tier: 'pro' | 'trial' | 'free';
}

export type McpToolHandler = (args: unknown, ctx: McpContext) => Promise<unknown>;

const tools = new Map<string, { def: McpToolDefinition; handler: McpToolHandler }>();
const rateLimitWindow = new Map<string, number[]>();
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const READ_TOOLS = new Set(['list_tasks', 'list_meetings', 'list_projects', 'get_briefing', 'search', 'whoami', 'ask_help']);
const WRITE_TOOLS = new Set(['create_task', 'update_task', 'complete_task', 'create_meeting', 'create_project', 'brain_dump', 'create_category', 'create_template', 'bulk_create_tasks']);
const ADMIN_TOOLS = new Set(['update_workspace', 'set_home_layout']);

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

interface TokenRow {
  id: string;
  user_id: string;
  workspace_id: string;
  revoked_at: string | null;
  scope?: string | null;
  tier: 'pro' | 'trial' | 'free';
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
      .select('id, user_id, workspace_id, revoked_at, token_hash')
      .eq('token_hash', hash)
      .is('revoked_at', null)
      .maybeSingle();
    if (error || !data) return null;
    if (!safeCompareHash(String(data.token_hash), raw)) return null;
    void supabaseAdmin
      .from('personal_access_tokens')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', data.id);
    return { ...data, tier: getUserTier(data.user_id) } as TokenRow;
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
    return { id: data.id, user_id: data.user_id, workspace_id: data.workspace_id, revoked_at: null, scope: data.scope, tier: getUserTier(data.user_id) } as TokenRow;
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
        void supabaseAdmin
          .from('mcp_audit_log')
          .insert({
            token_id: ctx.tokenId,
            user_id: ctx.userId,
            workspace_id: ctx.workspaceId,
            tool_name: params.name,
            args: auditArgs,
            result_status: 'error',
            error_message: `unknown tool: ${params.name}`,
          })
          .then(({ error }) => {
            if (error) {
              console.error('[mcp-audit] insert failed', {
                tool: params.name,
                userId: ctx.userId,
                tokenId: ctx.tokenId,
                status: 'error',
                error: error.message,
              });
            } else {
              console.log('[mcp-audit] insert ok', {
                tool: params.name,
                userId: ctx.userId,
                tokenId: ctx.tokenId,
                status: 'error',
              });
            }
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
        void supabaseAdmin
          .from('mcp_audit_log')
          .insert({
            token_id: ctx.tokenId,
            user_id: ctx.userId,
            workspace_id: ctx.workspaceId,
            tool_name: params.name,
            args: auditArgs,
            result_status: 'rate_limited',
            error_message: `retry after ${limit.retryAfter}s`,
          })
          .then(({ error }) => {
            if (error) {
              console.error('[mcp-audit] insert failed', {
                tool: params.name,
                userId: ctx.userId,
                tokenId: ctx.tokenId,
                status: 'rate_limited',
                error: error.message,
              });
            } else {
              console.log('[mcp-audit] insert ok', {
                tool: params.name,
                userId: ctx.userId,
                tokenId: ctx.tokenId,
                status: 'rate_limited',
              });
            }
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
        const result = await tool.handler(params.arguments ?? {}, ctx);
        const durationMs = Date.now() - startedAt;
        const auditArgs = params.arguments === undefined ? null : (params.arguments as Json);
        void supabaseAdmin
          .from('mcp_audit_log')
          .insert({
            token_id: ctx.tokenId,
            user_id: ctx.userId,
            workspace_id: ctx.workspaceId,
            tool_name: params.name,
            args: auditArgs,
            result_status: 'success',
            duration_ms: durationMs,
          })
          .then(({ error }) => {
            if (error) {
              console.error('[mcp-audit] insert failed', {
                tool: params.name,
                userId: ctx.userId,
                tokenId: ctx.tokenId,
                status: 'success',
                error: error.message,
              });
            } else {
              console.log('[mcp-audit] insert ok', {
                tool: params.name,
                userId: ctx.userId,
                tokenId: ctx.tokenId,
                status: 'success',
              });
            }
          });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result) }],
          },
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const auditArgs = params.arguments === undefined ? null : (params.arguments as Json);
        void supabaseAdmin
          .from('mcp_audit_log')
          .insert({
            token_id: ctx.tokenId,
            user_id: ctx.userId,
            workspace_id: ctx.workspaceId,
            tool_name: params.name,
            args: auditArgs,
            result_status: 'error',
            error_message: message,
            duration_ms: Date.now() - startedAt,
          })
          .then(({ error }) => {
            if (error) {
              console.error('[mcp-audit] insert failed', {
                tool: params.name,
                userId: ctx.userId,
                tokenId: ctx.tokenId,
                status: 'error',
                error: error.message,
              });
            } else {
              console.log('[mcp-audit] insert ok', {
                tool: params.name,
                userId: ctx.userId,
                tokenId: ctx.tokenId,
                status: 'error',
              });
            }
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

  const ctx: McpContext = {
    userId: tokenRow.user_id,
    workspaceId: tokenRow.workspace_id,
    tokenId: tokenRow.id,
    scope: tokenRow.scope ?? undefined,
    tier: tokenRow.tier,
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
