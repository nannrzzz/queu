import { describe, test, expect, beforeEach, vi } from 'vitest';
import type { McpContext } from '../mcp.ts';

const mockGetRegisteredTools = vi.hoisted(() => vi.fn());
const mockCallRegisteredTool = vi.hoisted(() => vi.fn());

vi.mock('../mcp.ts', () => ({
  getRegisteredTools: mockGetRegisteredTools,
  callRegisteredTool: mockCallRegisteredTool,
}));

import { buildOpenAiTools, runToolCall, IN_APP_TOOL_NAMES } from '../aiTools.ts';

function createContext(): McpContext {
  return {
    userId: 'user-1',
    defaultWorkspaceId: 'ws-1',
    tokenId: 'token-1',
    tier: 'pro',
    getAccessibleWorkspaces: async () => [{ id: 'ws-1', name: 'Workspace', role: 'owner' }],
  };
}

describe('aiTools', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('buildOpenAiTools returns only allowlisted tools in OpenAI function format', () => {
    mockGetRegisteredTools.mockReturnValue([
      {
        name: IN_APP_TOOL_NAMES[0],
        description: 'Allowed tool',
        inputSchema: { type: 'object', properties: { title: { type: 'string' } } },
      },
      {
        name: 'not_allowlisted',
        description: 'Blocked tool',
        inputSchema: { type: 'object', properties: {} },
      },
    ]);

    const tools = buildOpenAiTools();

    expect(tools).toEqual([
      {
        type: 'function',
        function: {
          name: IN_APP_TOOL_NAMES[0],
          description: 'Allowed tool',
          parameters: { type: 'object', properties: { title: { type: 'string' } } },
        },
      },
    ]);
  });

  test('runToolCall parses JSON args, dispatches, and returns stringified result', async () => {
    const ctx = createContext();
    mockCallRegisteredTool.mockResolvedValue({ ok: true, created: 2 });

    const result = await runToolCall('create_task', '{"title":"Draft follow-up"}', ctx);

    expect(mockCallRegisteredTool).toHaveBeenCalledWith(
      'create_task',
      { title: 'Draft follow-up' },
      ctx
    );
    expect(result).toBe('{"ok":true,"created":2}');
  });

  test('runToolCall returns a JSON error payload for invalid JSON args', async () => {
    const ctx = createContext();

    const result = await runToolCall('create_task', '{invalid-json', ctx);

    expect(mockCallRegisteredTool).not.toHaveBeenCalled();
    const parsed = JSON.parse(result) as { error: string };
    expect(typeof parsed.error).toBe('string');
    expect(parsed.error.length).toBeGreaterThan(0);
  });

  test('runToolCall truncates oversized serialized results to 4000 chars', async () => {
    const ctx = createContext();
    mockCallRegisteredTool.mockResolvedValue({ payload: 'x'.repeat(5000) });

    const result = await runToolCall('search', '{"query":"status"}', ctx);

    expect(result.length).toBe(4000);
    expect(result.endsWith('...')).toBe(true);
  });
});
