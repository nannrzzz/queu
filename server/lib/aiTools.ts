import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import { callRegisteredTool, getRegisteredTools } from './mcp.ts';
import type { McpContext } from './mcp.ts';

export const IN_APP_TOOL_NAMES: string[] = [
  'create_task',
  'bulk_create_tasks',
  'update_task',
  'complete_task',
  'list_tasks',
  'create_meeting',
  'list_meetings',
  'list_projects',
  'search',
  'whoami',
  'get_briefing',
];

export function buildOpenAiTools(): ChatCompletionTool[] {
  const allowed = new Set(IN_APP_TOOL_NAMES);
  return getRegisteredTools()
    .filter((tool) => allowed.has(tool.name))
    .map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.inputSchema,
      },
    }));
}

export async function runToolCall(name: string, argsJson: string, ctx: McpContext): Promise<string> {
  try {
    const parsedArgs = argsJson?.trim() ? JSON.parse(argsJson) : {};
    const result = await callRegisteredTool(name, parsedArgs, ctx);
    const serialized = JSON.stringify(result) ?? 'null';
    if (serialized.length > 4000) return `${serialized.slice(0, 3997)}...`;
    return serialized;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return JSON.stringify({ error: message });
  }
}
