import { registerMcpTool, resolveWorkspace, McpWorkspaceRequiredError } from './mcp.ts';
import type { McpContext } from './mcp.ts';
import { getHelpArticlesForSearch } from './mcpResources.ts';
import { supabaseAdmin } from './supabase.ts';
import { DEFAULT_ORDER } from '../../src/lib/homeWidgets.ts';
import type { Database } from '../../src/lib/database';

const registerTool = registerMcpTool;
type TaskRow = Database['public']['Tables']['tasks']['Row'];
type TaskStatus = TaskRow['status'];
type TaskPriority = TaskRow['priority'];
type HomeWidgetId = import('../../src/lib/homeWidgets').HomeWidgetId;

const TASK_STATUSES = ['requested', 'backlog', 'not-started', 'in-progress', 'completed'] as const;
const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;

function isTaskStatus(value: string): value is TaskStatus {
  return (TASK_STATUSES as readonly string[]).includes(value);
}

function isTaskPriority(value: string): value is TaskPriority {
  return (TASK_PRIORITIES as readonly string[]).includes(value);
}

function isHomeWidgetId(value: string): value is HomeWidgetId {
  return ALLOWED_WIDGET_IDS.has(value as HomeWidgetId);
}

const ALLOWED_BG_COLORS = new Set([
  'bg-sky-400',
  'bg-blue-500',
  'bg-blue-700',
  'bg-violet-500',
  'bg-purple-500',
  'bg-indigo-500',
  'bg-pink-500',
  'bg-rose-500',
  'bg-red-500',
  'bg-orange-500',
  'bg-amber-500',
  'bg-yellow-400',
  'bg-lime-500',
  'bg-green-500',
  'bg-emerald-500',
  'bg-teal-500',
  'bg-cyan-500',
  'bg-slate-500',
  'bg-gray-500',
  'bg-zinc-700',
]);

function normalizeBgColor(color: unknown, fallback = 'bg-blue-500'): string {
  return typeof color === 'string' && ALLOWED_BG_COLORS.has(color) ? color : fallback;
}

function validateTaskBatchInput(tasks: unknown): asserts tasks is Array<Record<string, unknown>> {
  if (!Array.isArray(tasks)) throw new Error('tasks must be an array');
  if (tasks.length < 1 || tasks.length > 50) throw new Error('tasks must contain between 1 and 50 items');
}

function withAuditWorkspace<T extends Record<string, unknown>>(payload: T, workspaceId: string): T & { _audit_workspace_id: string } {
  return {
    ...payload,
    _audit_workspace_id: workspaceId,
  };
}

async function getWorkspaceFilter(
  ctx: McpContext,
  workspaceId?: string
): Promise<{
  workspaceIds: string[];
  selectedWorkspaceId: string | null;
  workspaceNameById: Map<string, string>;
}> {
  const accessible = await ctx.getAccessibleWorkspaces();
  if (accessible.length === 0) {
    throw new Error('No accessible workspaces found');
  }
  const workspaceNameById = new Map(accessible.map((workspace) => [workspace.id, workspace.name]));
  const requestedWorkspaceId = typeof workspaceId === 'string' ? workspaceId.trim() : '';

  if (requestedWorkspaceId) {
    if (!workspaceNameById.has(requestedWorkspaceId)) {
      throw new Error('workspace_id is not accessible by this user');
    }
    return {
      workspaceIds: [requestedWorkspaceId],
      selectedWorkspaceId: requestedWorkspaceId,
      workspaceNameById,
    };
  }

  return {
    workspaceIds: accessible.map((workspace) => workspace.id),
    selectedWorkspaceId: null,
    workspaceNameById,
  };
}

async function getProjectVisibility(
  ctx: McpContext,
  workspaceIds: string[]
): Promise<{ fullAccessWorkspaceIds: Set<string>; allowedProjectIds: Set<string> } | null> {
  const accessible = await ctx.getAccessibleWorkspaces();
  const roleById = new Map(accessible.map((w) => [w.id, w.role]));
  const memberWorkspaceIds = workspaceIds.filter((id) => (roleById.get(id) ?? 'member') === 'member');
  if (memberWorkspaceIds.length === 0) return null;

  const fullAccessWorkspaceIds = new Set(workspaceIds.filter((id) => (roleById.get(id) ?? 'member') !== 'member'));

  const { data: memberRows, error: memberErr } = await supabaseAdmin
    .from('workspace_members')
    .select('id, workspace_id')
    .eq('user_id', ctx.userId)
    .eq('status', 'active')
    .in('workspace_id', memberWorkspaceIds);
  if (memberErr) throw new Error(memberErr.message);
  const myMemberIds = (memberRows ?? []).map((r) => String(r.id));

  const allowedProjectIds = new Set<string>();
  if (myMemberIds.length > 0) {
    const { data: pmRows, error: pmErr } = await supabaseAdmin
      .from('project_members')
      .select('project_id')
      .in('member_id', myMemberIds);
    if (pmErr) throw new Error(pmErr.message);
    for (const r of pmRows ?? []) allowedProjectIds.add(String(r.project_id));
  }

  return { fullAccessWorkspaceIds, allowedProjectIds };
}

function isProjectVisible(
  vis: { fullAccessWorkspaceIds: Set<string>; allowedProjectIds: Set<string> } | null,
  row: { id?: unknown; workspace_id?: unknown }
): boolean {
  if (!vis) return true;
  const wsId = row.workspace_id ? String(row.workspace_id) : '';
  if (wsId && vis.fullAccessWorkspaceIds.has(wsId)) return true;
  return row.id ? vis.allowedProjectIds.has(String(row.id)) : false;
}

function addWorkspaceName<T extends { workspace_id: string | null }>(
  rows: T[],
  workspaceNameById: Map<string, string>
): Array<T & { workspace_name: string | null }> {
  return rows.map((row) => ({
    ...row,
    workspace_name: row.workspace_id ? workspaceNameById.get(row.workspace_id) ?? null : null,
  }));
}

async function pickAuditWorkspaceId(
  ctx: McpContext,
  preferred?: string | null,
  rows?: Array<{ workspace_id?: string | null }>
): Promise<string> {
  if (preferred) return preferred;
  const rowWorkspaceId = rows?.find((row) => typeof row.workspace_id === 'string' && row.workspace_id.trim())?.workspace_id;
  if (rowWorkspaceId) return rowWorkspaceId;
  if (ctx.defaultWorkspaceId) return ctx.defaultWorkspaceId;
  const accessible = await ctx.getAccessibleWorkspaces();
  if (accessible[0]?.id) return accessible[0].id;
  throw new Error('No accessible workspaces found');
}

async function requireResolvedWorkspace(
  args: { workspace_id?: string; project_id?: string },
  ctx: McpContext,
  options: { fromProjectId?: string; noDefault?: boolean } = {}
): Promise<string> {
  const resolved = await resolveWorkspace(args, ctx, {
    required: true,
    fromProjectId: options.fromProjectId,
    noDefault: options.noDefault,
  });
  if (resolved.ok) return resolved.workspaceId;
  throw new McpWorkspaceRequiredError(resolved.availableWorkspaces);
}

async function assertWorkspaceAccess(
  ctx: McpContext,
  workspaceId: string
) {
  const accessible = await ctx.getAccessibleWorkspaces();
  if (!accessible.some((workspace) => workspace.id === workspaceId)) {
    throw new Error('workspace_id is not accessible by this user');
  }
}

async function getTaskAccessRow(
  taskId: string,
  ctx: McpContext
): Promise<{ id: string; title: string; workspace_id: string; user_id: string }> {
  const { data, error } = await supabaseAdmin
    .from('tasks')
    .select('id, title, workspace_id, user_id')
    .eq('id', taskId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.user_id !== ctx.userId) throw new Error('Task not found');
  await assertWorkspaceAccess(ctx, data.workspace_id);
  return data as { id: string; title: string; workspace_id: string; user_id: string };
}

async function resolveProjectName(projectId: string | null | undefined, workspaceId: string): Promise<string | null> {
  if (!projectId) return null;

  const { data, error } = await supabaseAdmin
    .from('projects')
    .select('name')
    .eq('id', projectId)
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error(`project_id not found in workspace: ${projectId}`);
  return data.name ?? null;
}

const ALLOWED_WIDGET_IDS = new Set(DEFAULT_ORDER);

registerMcpTool(
  {
    name: 'list_tasks',
    description:
      'List tasks across all workspaces you have access to. Returns up to 100 tasks ordered by due date (ascending, nulls last). Each task includes its workspace name. Use workspace_id to filter to one workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: {
          type: 'string',
          description: 'Optional. Filter to one workspace. Omit to return results from all workspaces you have access to.',
        },
        status: {
          type: 'string',
          description: 'Optional filter by status: not-started, in-progress, completed, backlog',
        },
        project_id: {
          type: 'string',
          description: 'Optional filter by project UUID',
        },
        priority: {
          type: 'string',
          description: 'Optional filter by priority: low, medium, high',
        },
        limit: {
          type: 'integer',
          description: 'Max number of tasks to return (default 50, max 100)',
        },
      },
    },
  },
  async (args, ctx) => {
    const params = args as { workspace_id?: string; status?: string; project_id?: string; priority?: string; limit?: number };
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
    const { workspaceIds, selectedWorkspaceId, workspaceNameById } = await getWorkspaceFilter(ctx, params.workspace_id);
    let q = supabaseAdmin
      .from('tasks')
      .select('id, title, description, due_date, priority, status, project_id, category, created_at, workspace_id')
      .eq('user_id', ctx.userId)
      .in('workspace_id', workspaceIds)
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(limit);

    if (params.status && isTaskStatus(params.status)) q = q.eq('status', params.status);
    if (params.project_id) q = q.eq('project_id', params.project_id);
    if (params.priority && isTaskPriority(params.priority)) q = q.eq('priority', params.priority);

    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const tasks = addWorkspaceName((data ?? []) as Array<{ workspace_id: string | null } & Record<string, unknown>>, workspaceNameById);
    return withAuditWorkspace(
      {
        tasks,
        count: tasks.length,
      },
      await pickAuditWorkspaceId(ctx, selectedWorkspaceId, tasks)
    );
  }
);

registerTool(
  {
    name: 'list_meetings',
    description:
      'List meetings across all workspaces you have access to. Returns up to 100 meetings ordered by start time. Each meeting includes its workspace name. Use workspace_id to filter to one workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: {
          type: 'string',
          description: 'Optional. Filter to one workspace. Omit to return results from all workspaces you have access to.',
        },
        timeframe: {
          type: 'string',
          description: 'Filter by timeframe: upcoming (default), past, today, this_week, all',
        },
        limit: { type: 'integer', description: 'Max results (default 50, max 100)' },
      },
    },
  },
  async (args, ctx) => {
    const params = args as { workspace_id?: string; timeframe?: string; limit?: number };
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
    const timeframe = params.timeframe ?? 'upcoming';
    const { workspaceIds, selectedWorkspaceId, workspaceNameById } = await getWorkspaceFilter(ctx, params.workspace_id);

    let q = supabaseAdmin
      .from('meetings')
      .select('id, title, description, raw_start, date_label, time_label, duration_minutes, attendees, is_past, project_id, workspace_id')
      .eq('user_id', ctx.userId)
      .in('workspace_id', workspaceIds)
      .limit(limit);

    const now = new Date().toISOString();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const endOfWeek = new Date();
    endOfWeek.setDate(endOfWeek.getDate() + (7 - endOfWeek.getDay()));

    if (timeframe === 'upcoming') {
      q = q.gte('raw_start', now).order('raw_start', { ascending: true });
    } else if (timeframe === 'past') {
      q = q.lt('raw_start', now).order('raw_start', { ascending: false });
    } else if (timeframe === 'today') {
      q = q.gte('raw_start', startOfToday.toISOString()).lte('raw_start', endOfToday.toISOString()).order('raw_start', { ascending: true });
    } else if (timeframe === 'this_week') {
      q = q.gte('raw_start', startOfToday.toISOString()).lte('raw_start', endOfWeek.toISOString()).order('raw_start', { ascending: true });
    } else {
      q = q.order('raw_start', { ascending: false });
    }

    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const meetings = addWorkspaceName((data ?? []) as Array<{ workspace_id: string | null } & Record<string, unknown>>, workspaceNameById);
    return withAuditWorkspace(
      {
        meetings,
        count: meetings.length,
        timeframe,
      },
      await pickAuditWorkspaceId(ctx, selectedWorkspaceId, meetings)
    );
  }
);

registerTool(
  {
    name: 'list_projects',
    description:
      'List projects across all workspaces you have access to. Each project includes its workspace name. Use workspace_id to filter to one workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: {
          type: 'string',
          description: 'Optional. Filter to one workspace. Omit to return results from all workspaces you have access to.',
        },
        status: { type: 'string', description: 'Filter by status: active, on-hold, completed, archived' },
      },
    },
  },
  async (args, ctx) => {
    const params = args as { workspace_id?: string; status?: string };
    const { workspaceIds, selectedWorkspaceId, workspaceNameById } = await getWorkspaceFilter(ctx, params.workspace_id);
    let q = supabaseAdmin
      .from('projects')
      .select('id, name, description, color, status, category_id, created_at, workspace_id')
      .in('workspace_id', workspaceIds)
      .order('name', { ascending: true });

    if (params.status) q = q.eq('status', params.status);

    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const vis = await getProjectVisibility(ctx, workspaceIds);
    const rawProjects = (data ?? []) as Array<{ id?: unknown; workspace_id: string | null } & Record<string, unknown>>;
    const projects = addWorkspaceName(rawProjects.filter((row) => isProjectVisible(vis, row)), workspaceNameById);
    return withAuditWorkspace(
      {
        projects,
        count: projects.length,
      },
      await pickAuditWorkspaceId(ctx, selectedWorkspaceId, projects)
    );
  }
);

registerTool(
  {
    name: 'get_briefing',
    description:
      "Get a cross-workspace snapshot of the user's current day: meetings today, tasks due today, overdue tasks, and pending brain dumps. Each item includes workspace name. Use workspace_id to filter to one workspace.",
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: {
          type: 'string',
          description: 'Optional. Filter to one workspace. Omit to return results from all workspaces you have access to.',
        },
      },
    },
  },
  async (args, ctx) => {
    const params = args as { workspace_id?: string };
    const { workspaceIds, selectedWorkspaceId, workspaceNameById } = await getWorkspaceFilter(ctx, params.workspace_id);
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const todayDateStr = now.toISOString().slice(0, 10);

    const [meetingsRes, dueTodayRes, overdueRes, brainDumpRes] = await Promise.all([
      supabaseAdmin
        .from('meetings')
        .select('id, title, raw_start, time_label, attendees, workspace_id')
        .eq('user_id', ctx.userId)
        .in('workspace_id', workspaceIds)
        .gte('raw_start', startOfToday.toISOString())
        .lte('raw_start', endOfToday.toISOString())
        .order('raw_start', { ascending: true }),
      supabaseAdmin
        .from('tasks')
        .select('id, title, priority, status, due_date, workspace_id')
        .eq('user_id', ctx.userId)
        .in('workspace_id', workspaceIds)
        .eq('due_date', todayDateStr)
        .neq('status', 'completed'),
      supabaseAdmin
        .from('tasks')
        .select('id, title, priority, status, due_date, workspace_id')
        .eq('user_id', ctx.userId)
        .in('workspace_id', workspaceIds)
        .lt('due_date', todayDateStr)
        .neq('status', 'completed'),
      supabaseAdmin
        .from('brain_dump_items')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', ctx.userId)
        .in('workspace_id', workspaceIds)
        .eq('committed', false),
    ]);

    if (meetingsRes.error) throw new Error(meetingsRes.error.message);
    if (dueTodayRes.error) throw new Error(dueTodayRes.error.message);
    if (overdueRes.error) throw new Error(overdueRes.error.message);
    if (brainDumpRes.error) throw new Error(brainDumpRes.error.message);
    const meetingsToday = addWorkspaceName((meetingsRes.data ?? []) as Array<{ workspace_id: string | null } & Record<string, unknown>>, workspaceNameById);
    const tasksDueToday = addWorkspaceName((dueTodayRes.data ?? []) as Array<{ workspace_id: string | null } & Record<string, unknown>>, workspaceNameById);
    const tasksOverdue = addWorkspaceName((overdueRes.data ?? []) as Array<{ workspace_id: string | null } & Record<string, unknown>>, workspaceNameById);
    const auditWorkspaceId = await pickAuditWorkspaceId(ctx, selectedWorkspaceId, [
      ...meetingsToday,
      ...tasksDueToday,
      ...tasksOverdue,
    ]);

    return withAuditWorkspace(
      {
        date: todayDateStr,
        meetings_today: meetingsToday,
        tasks_due_today: tasksDueToday,
        tasks_overdue: tasksOverdue,
        unreconciled_brain_dumps: brainDumpRes.count ?? 0,
        summary: {
          meeting_count: meetingsToday.length,
          due_today_count: tasksDueToday.length,
          overdue_count: tasksOverdue.length,
          brain_dump_count: brainDumpRes.count ?? 0,
        },
      },
      auditWorkspaceId
    );
  }
);

registerTool(
  {
    name: 'search',
    description:
      'Search across tasks, meetings, notes, and projects in all workspaces you can access by keyword. Returns up to 20 matches per type. Each result includes workspace name. Use workspace_id to filter to one workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: {
          type: 'string',
          description: 'Optional. Filter to one workspace. Omit to return results from all workspaces you have access to.',
        },
        query: { type: 'string', description: 'Search keyword' },
        types: {
          type: 'array',
          description: 'Optional filter — array of types to search: task, meeting, note, project. Defaults to all.',
          items: { type: 'string' },
        },
      },
      required: ['query'],
    },
  },
  async (args, ctx) => {
    const params = args as { workspace_id?: string; query: string; types?: string[] };
    const q = params.query?.trim();
    if (!q) throw new Error('query is required');
    const { workspaceIds, selectedWorkspaceId, workspaceNameById } = await getWorkspaceFilter(ctx, params.workspace_id);
    const allowedTypes = new Set(params.types?.length ? params.types : ['task', 'meeting', 'note', 'project']);
    const projectVisibility = allowedTypes.has('project') ? await getProjectVisibility(ctx, workspaceIds) : null;

    const ilikePattern = `%${q.replace(/[%_]/g, '\\$&')}%`;

    const queries: Array<PromiseLike<{ type: string; items: Array<{ workspace_id: string | null } & Record<string, unknown>> }>> = [];

    if (allowedTypes.has('task')) {
      queries.push(
        supabaseAdmin
          .from('tasks')
          .select('id, title, description, priority, status, due_date, workspace_id')
          .eq('user_id', ctx.userId)
          .in('workspace_id', workspaceIds)
          .or(`title.ilike.${ilikePattern},description.ilike.${ilikePattern}`)
          .limit(20)
          .then((r) => ({ type: 'task', items: (r.data ?? []) as Array<{ workspace_id: string | null } & Record<string, unknown>> }))
      );
    }
    if (allowedTypes.has('meeting')) {
      queries.push(
        supabaseAdmin
          .from('meetings')
          .select('id, title, description, raw_start, workspace_id')
          .eq('user_id', ctx.userId)
          .in('workspace_id', workspaceIds)
          .or(`title.ilike.${ilikePattern},description.ilike.${ilikePattern}`)
          .limit(20)
          .then((r) => ({ type: 'meeting', items: (r.data ?? []) as Array<{ workspace_id: string | null } & Record<string, unknown>> }))
      );
    }
    if (allowedTypes.has('note')) {
      queries.push(
        supabaseAdmin
          .from('notes')
          .select('id, title, content, type, meeting_id, workspace_id')
          .eq('user_id', ctx.userId)
          .in('workspace_id', workspaceIds)
          .or(`title.ilike.${ilikePattern},content.ilike.${ilikePattern}`)
          .limit(20)
          .then((r) => ({ type: 'note', items: (r.data ?? []) as Array<{ workspace_id: string | null } & Record<string, unknown>> }))
      );
    }
    if (allowedTypes.has('project')) {
      queries.push(
        supabaseAdmin
          .from('projects')
          .select('id, name, description, status, color, workspace_id')
          .in('workspace_id', workspaceIds)
          .or(`name.ilike.${ilikePattern},description.ilike.${ilikePattern}`)
          .limit(20)
          .then((r) => {
            const items = (r.data ?? []) as Array<{ id?: unknown; workspace_id: string | null } & Record<string, unknown>>;
            return { type: 'project', items: items.filter((row) => isProjectVisible(projectVisibility, row)) };
          })
      );
    }

    const results = await Promise.all(queries);
    const combined: Record<string, unknown[]> = {};
    const allRows: Array<{ workspace_id: string | null }> = [];
    let total = 0;
    for (const r of results) {
      const withWorkspace = addWorkspaceName(r.items, workspaceNameById);
      combined[r.type + 's'] = withWorkspace;
      total += withWorkspace.length;
      allRows.push(...withWorkspace);
    }

    return withAuditWorkspace(
      { query: q, total, ...combined },
      await pickAuditWorkspaceId(ctx, selectedWorkspaceId, allRows)
    );
  }
);

registerTool(
  {
    name: 'ask_help',
    description: "Search Queu's product help articles for guidance. Call this whenever the user asks how to do something in Queu, what a feature does, how to set something up, or any product question. Returns the most relevant articles with their full content. Always prefer this over guessing.",
    inputSchema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: "The user's question, or any keywords describing what they want to learn about. Free-form text is fine." },
        max_results: { type: 'number', description: 'Optional. How many articles to return. Default 3, max 10.' },
      },
      required: ['question'],
    },
  },
  async (args, _ctx) => {
    const a = args as { question: string; max_results?: number };
    const question = (a.question ?? '').trim();
    if (!question) throw new Error('question is required');

    const limit = Math.max(1, Math.min(10, Math.floor(a.max_results ?? 3)));

    const articles = getHelpArticlesForSearch();
    if (articles.length === 0) {
      return { matches: [], message: 'No help articles available.' };
    }

    const STOPWORDS = new Set(['the', 'a', 'an', 'is', 'are', 'do', 'does', 'how', 'to', 'i', 'me', 'my', 'of', 'for', 'in', 'on', 'and', 'or', 'what', 'can', 'will', 'with', 'by']);
    const terms = Array.from(
      new Set(
        question
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
      )
    );

    if (terms.length === 0) {
      terms.push(question.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim());
    }

    const scored = articles
      .map((article) => {
        const titleLower = article.title.toLowerCase();
        const contentLower = article.content.toLowerCase();
        let score = 0;
        for (const term of terms) {
          if (!term) continue;
          if (titleLower.includes(term)) score += 10;
          const matches = contentLower.split(term).length - 1;
          score += Math.min(5, matches);
          if (article.sectionLabel.toLowerCase().includes(term)) score += 3;
        }
        return { article, score };
      })
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return {
      matches: scored.map(({ article, score }) => ({
        uri: `queu://docs/help/${article.sectionId}/${article.articleId}`,
        title: article.title,
        section: article.sectionLabel,
        score,
        content: article.content,
      })),
      query_terms: terms,
      total_articles_searched: articles.length,
    };
  }
);

registerTool(
  {
    name: 'whoami',
    description:
      "Returns the user's identity and full workspace+project context. Call this FIRST in any new conversation before creating anything — it gives you the names and descriptions of every workspace and project the user can access so you can infer the right workspace_id/project_id from user phrasing.",
    inputSchema: { type: 'object', properties: {} },
  },
  async (_args, ctx) => {
    const accessible = await ctx.getAccessibleWorkspaces();
    const workspaceIds = accessible.map((workspace) => workspace.id);
    const roleByWorkspaceId = new Map(accessible.map((workspace) => [workspace.id, workspace.role]));

    const [workspaceRes, projectsRes, memberRes] = await Promise.all([
      workspaceIds.length > 0
        ? supabaseAdmin
            .from('workspaces')
            .select('id, name')
            .in('id', workspaceIds)
            .order('name', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      workspaceIds.length > 0
        ? supabaseAdmin
            .from('projects')
            .select('id, name, description, workspace_id')
            .in('workspace_id', workspaceIds)
            .order('name', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      supabaseAdmin
        .from('workspace_members')
        .select('name, email')
        .eq('user_id', ctx.userId)
        .eq('status', 'active')
        .order('joined_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

    if (workspaceRes.error) throw new Error(workspaceRes.error.message);
    if (projectsRes.error) throw new Error(projectsRes.error.message);
    if (memberRes.error) throw new Error(memberRes.error.message);

    const projectsByWorkspaceId = new Map<string, Array<{ id: string; name: string; description: string | null }>>();
    for (const project of projectsRes.data ?? []) {
      const workspaceId = String(project.workspace_id);
      const bucket = projectsByWorkspaceId.get(workspaceId) ?? [];
      bucket.push({
        id: String(project.id),
        name: String(project.name),
        description: typeof project.description === 'string' ? project.description : null,
      });
      projectsByWorkspaceId.set(workspaceId, bucket);
    }

    const accessibleWorkspaces = (workspaceRes.data ?? []).map((workspace) => ({
      id: String(workspace.id),
      name: String(workspace.name),
      role: roleByWorkspaceId.get(String(workspace.id)) ?? 'member',
      projects: projectsByWorkspaceId.get(String(workspace.id)) ?? [],
    }));

    const defaultWorkspace = ctx.defaultWorkspaceId
      ? accessibleWorkspaces.find((workspace) => workspace.id === ctx.defaultWorkspaceId) ?? null
      : null;

    return withAuditWorkspace({
      user_id: ctx.userId,
      email: String(memberRes.data?.email ?? ''),
      name: typeof memberRes.data?.name === 'string' ? memberRes.data.name : null,
      tier: ctx.tier,
      default_workspace: defaultWorkspace
        ? {
            id: defaultWorkspace.id,
            name: defaultWorkspace.name,
          }
        : null,
      accessible_workspaces: accessibleWorkspaces,
    }, await pickAuditWorkspaceId(ctx, defaultWorkspace?.id ?? null));
  }
);

registerTool(
  {
    name: 'update_workspace',
    description: 'Update one workspace. Requires explicit workspace_id and validates ownership before applying changes.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'Workspace UUID. Required.' },
        name: { type: 'string', description: '1-80 chars.' },
        color: { type: 'string', description: 'Optional Tailwind bg-* class.' },
        event_label: { type: 'string', description: '1-30 chars, e.g. Event, Match, Session.' },
        brain_dump_default_due: {
          type: 'string',
          description: 'none | today | tomorrow | this_week | next_week.',
        },
      },
      required: ['workspace_id'],
    },
  },
  async (args, ctx) => {
    const a = args as { workspace_id?: string; name?: string; color?: string; event_label?: string; brain_dump_default_due?: string };
    const workspaceId = await requireResolvedWorkspace(a, ctx, { noDefault: true });
    const updates: Record<string, unknown> = {};

    if (a.name !== undefined) {
      const name = a.name.trim();
      if (!name) throw new Error('name cannot be empty');
      if (name.length > 80) throw new Error('name must be between 1 and 80 characters');
      updates.name = name;
    }
    if (a.color !== undefined) updates.color = normalizeBgColor(a.color);
    if (a.event_label !== undefined) {
      const eventLabel = a.event_label.trim();
      if (eventLabel === '') {
        // Empty string means "clear" — set to null to fall back to workspace-type default.
        updates.event_label = null;
      } else {
        if (eventLabel.length > 30) throw new Error('event_label must be between 1 and 30 characters');
        updates.event_label = eventLabel;
      }
    }
    if (a.brain_dump_default_due !== undefined) {
      if (!['none', 'today', 'tomorrow', 'this_week', 'next_week'].includes(a.brain_dump_default_due)) {
        throw new Error('brain_dump_default_due must be one of none, today, tomorrow, this_week, next_week');
      }
      updates.brain_dump_default_due = a.brain_dump_default_due;
    }

    if (Object.keys(updates).length === 0) throw new Error('No fields provided to update');

    const { data: workspace, error: workspaceErr } = await supabaseAdmin
      .from('workspaces')
      .select('id, owner_id, name, type, color, brain_dump_default_due, event_label, member_count, created_at')
      .eq('id', workspaceId)
      .single();
    if (workspaceErr) throw new Error(workspaceErr.message);
    if (!workspace) throw new Error('Workspace not found');
    if (workspace.owner_id !== ctx.userId) throw new Error('Only the workspace owner can update workspace settings');

    const { data: updated, error } = await supabaseAdmin
      .from('workspaces')
      .update(updates)
      .eq('id', workspaceId)
      .select('id, owner_id, name, type, color, brain_dump_default_due, event_label, member_count, created_at')
      .single();

    if (error) throw new Error(error.message);
    if (!updated) throw new Error('Workspace not found');
    return withAuditWorkspace(updated as Record<string, unknown>, workspaceId);
  }
);

registerTool(
  {
    name: 'create_category',
    description:
      "Create a category in the workspace that best fits the request. Workspace inference: if the user names a workspace, pass workspace_id. If omitted and no default can be used, this tool returns workspace_required so you can ask which workspace to use.",
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'Optional. Workspace UUID.' },
        name: { type: 'string', description: 'Category name. Required. 1-40 chars.' },
        color: { type: 'string', description: 'Optional Tailwind bg-* class. Defaults to bg-blue-500.' },
      },
      required: ['name'],
    },
  },
  async (args, ctx) => {
    const a = args as { workspace_id?: string; name: string; color?: string };
    const workspaceId = await requireResolvedWorkspace(a, ctx);
    const name = a.name?.trim();
    if (!name) throw new Error('name is required');
    if (name.length > 40) throw new Error('name must be between 1 and 40 characters');

    const { data: existing, error: existingErr } = await supabaseAdmin
      .from('categories')
      .select('id, name')
      .eq('workspace_id', workspaceId);
    if (existingErr) throw new Error(existingErr.message);
    const duplicate = (existing ?? []).some((row) => String(row.name).trim().toLowerCase() === name.toLowerCase());
    if (duplicate) throw new Error(`Category already exists: ${name}`);

    const { data, error } = await supabaseAdmin
      .from('categories')
      .insert({
        workspace_id: workspaceId,
        name,
        color: normalizeBgColor(a.color),
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return withAuditWorkspace((data ?? {}) as Record<string, unknown>, workspaceId);
  }
);

registerTool(
  {
    name: 'create_template',
    description:
      "Create a reusable meeting template in the workspace context that best fits the request. Workspace inference: pass workspace_id when the user names it. If omitted and no default can be used, this tool returns workspace_required so you can ask.",
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'Optional. Workspace UUID.' },
        name: { type: 'string', description: 'Template name. Required. 1-60 chars.' },
        icon: { type: 'string', description: 'Optional emoji icon. Defaults to 📋.' },
        description: { type: 'string', description: 'Optional description, up to 200 chars.' },
        default_duration: { type: 'integer', description: 'Default duration in minutes, 5-480. Defaults to 60.' },
        questions: {
          type: 'array',
          description: 'Optional array of up to 10 questions, each 1-200 chars.',
          items: { type: 'string' },
        },
      },
      required: ['name'],
    },
  },
  async (args, ctx) => {
    const a = args as { workspace_id?: string; name: string; icon?: string; description?: string; default_duration?: number; questions?: string[] };
    const workspaceId = await requireResolvedWorkspace(a, ctx);
    const name = a.name?.trim();
    if (!name) throw new Error('name is required');
    if (name.length > 60) throw new Error('name must be between 1 and 60 characters');

    const icon = (a.icon ?? '📋').trim();
    if (icon.length < 1 || icon.length > 4) throw new Error('icon must be 1-4 characters');

    const description = a.description?.trim() ?? '';
    if (description.length > 200) throw new Error('description must be 200 characters or fewer');

    const defaultDuration = a.default_duration ?? 60;
    if (!Number.isInteger(defaultDuration) || defaultDuration < 5 || defaultDuration > 480) {
      throw new Error('default_duration must be between 5 and 480');
    }

    const questionsInput = a.questions ?? [];
    if (!Array.isArray(questionsInput)) throw new Error('questions must be an array');
    if (questionsInput.length > 10) throw new Error('questions must contain 10 items or fewer');
    const questions = questionsInput.map((q) => {
      const text = String(q).trim();
      if (text.length < 1 || text.length > 200) throw new Error('each question must be between 1 and 200 characters');
      return text;
    });

    const { data, error } = await supabaseAdmin
      .from('user_templates')
      .insert({
        user_id: ctx.userId,
        name,
        icon,
        description,
        default_duration: defaultDuration,
        questions,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return withAuditWorkspace((data ?? {}) as Record<string, unknown>, workspaceId);
  }
);

registerTool(
  {
    name: 'set_home_layout',
    description: 'Update one workspace home widget order and visibility. Requires explicit workspace_id and validates ownership before saving.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'Workspace UUID. Required.' },
        layout: {
          type: 'array',
          description: 'Array of { id, enabled } entries in display order.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              enabled: { type: 'boolean' },
            },
            required: ['id', 'enabled'],
          },
        },
      },
      required: ['workspace_id', 'layout'],
    },
  },
  async (args, ctx) => {
    const a = args as { workspace_id?: string; layout: Array<{ id?: string; enabled?: boolean }> };
    const workspaceId = await requireResolvedWorkspace(a, ctx, { noDefault: true });
    if (!Array.isArray(a.layout) || a.layout.length === 0) throw new Error('layout is required');

    const seen = new Set<string>();
    const layout = a.layout.map((item) => {
      const id = String(item.id ?? '').trim();
      if (!id) throw new Error('each layout item requires an id');
      if (!isHomeWidgetId(id)) throw new Error(`Unknown widget id: ${id}`);
      if (seen.has(id)) throw new Error(`Duplicate widget id: ${id}`);
      seen.add(id);
      return { id: id as HomeWidgetId, enabled: Boolean(item.enabled) };
    });

    const { data: workspace, error: workspaceErr } = await supabaseAdmin
      .from('workspaces')
      .select('id, owner_id')
      .eq('id', workspaceId)
      .single();
    if (workspaceErr) throw new Error(workspaceErr.message);
    if (!workspace) throw new Error('Workspace not found');
    if (workspace.owner_id !== ctx.userId) throw new Error('Only the workspace owner can update home layout');

    const { error } = await supabaseAdmin
      .from('workspaces')
      .update({ home_widget_layout: layout })
      .eq('id', workspaceId);
    if (error) throw new Error(error.message);

    return withAuditWorkspace({ workspace_id: workspaceId, layout, message: 'Home layout updated' }, workspaceId);
  }
);

registerTool(
  {
    name: 'bulk_create_tasks',
    description:
      "Create up to 50 tasks in one atomic insert in the workspace that best fits the request. Workspace inference: pass project_id or workspace_id when available; otherwise this tool can return workspace_required so you can ask.",
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'Optional. Workspace UUID.' },
        project_id: { type: 'string', description: 'Optional project UUID used for workspace inference.' },
        tasks: {
          type: 'array',
          description: 'Array of task objects with the same fields as create_task.',
          items: { type: 'object' },
        },
      },
      required: ['tasks'],
    },
  },
  async (args, ctx) => {
    const a = args as { workspace_id?: string; project_id?: string; tasks: Array<Record<string, unknown>> };
    const workspaceId = await requireResolvedWorkspace(a, ctx, { fromProjectId: a.project_id });
    validateTaskBatchInput(a.tasks);

    const rows = await Promise.all(a.tasks.map(async (task, index) => {
      const title = String(task.title ?? '').trim();
      if (!title) throw new Error(`tasks[${index}].title is required`);

      const priority: TaskPriority =
        typeof task.priority === 'string' && isTaskPriority(task.priority) ? task.priority : 'medium';
      const status: TaskStatus =
        typeof task.status === 'string' && isTaskStatus(task.status) ? task.status : 'not-started';
      const projectId = typeof task.project_id === 'string' && task.project_id.trim() ? task.project_id.trim() : null;
      const project = await resolveProjectName(projectId, workspaceId);

      return {
        user_id: ctx.userId,
        workspace_id: workspaceId,
        title,
        description: typeof task.description === 'string' ? task.description.trim() || null : null,
        priority,
        status,
        due_date: typeof task.due_date === 'string' && task.due_date.trim() ? task.due_date.trim() : null,
        project_id: projectId,
        project,
        category: typeof task.category === 'string' && task.category.trim() ? task.category.trim() : null,
        assigned_by_name: 'MCP',
        assigned_by_avatar: '',
      };
    }));

    const { data, error } = await supabaseAdmin
      .from('tasks')
      .insert(rows)
      .select('id, title, description, priority, status, due_date, project_id, category, created_at, workspace_id');

    if (error) throw new Error(error.message);
    return withAuditWorkspace({ count: data?.length ?? 0, tasks: data ?? [] }, workspaceId);
  }
);

registerTool(
  {
    name: 'create_task',
    description:
      "Create a task in the workspace that best fits the request. Workspace inference: if the user mentions a project, pass project_id and workspace is derived from it. If the user names a workspace, pass workspace_id. If neither is given and no default is available, this returns workspace_required so you can ask.",
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'Optional. Workspace UUID.' },
        title: { type: 'string', description: 'Short, action-oriented title (verb-first preferred). Required.' },
        description: { type: 'string', description: 'Optional detail or context.' },
        priority: { type: 'string', description: 'low | medium | high. Defaults to medium.' },
        status: { type: 'string', description: 'not-started | in-progress | completed | backlog. Defaults to not-started.' },
        due_date: { type: 'string', description: 'ISO date YYYY-MM-DD. Optional.' },
        project_id: { type: 'string', description: 'Optional project UUID. Use list_projects to find one.' },
        category: { type: 'string', description: 'Optional category name (must already exist in the workspace).' },
      },
      required: ['title'],
    },
  },
  async (args, ctx) => {
    const a = args as {
      title: string;
      description?: string;
      priority?: string;
      status?: string;
      due_date?: string;
      workspace_id?: string;
      project_id?: string;
      category?: string;
    };
    const workspaceId = await requireResolvedWorkspace(a, ctx, { fromProjectId: a.project_id });
    if (!a.title?.trim()) throw new Error('title is required');

    const priority: TaskPriority = a.priority && isTaskPriority(a.priority) ? a.priority : 'medium';
    const status: TaskStatus = a.status && isTaskStatus(a.status) ? a.status : 'not-started';
    const projectId = a.project_id && a.project_id.trim() ? a.project_id.trim() : null;
    const project = await resolveProjectName(projectId, workspaceId);

    const { data, error } = await supabaseAdmin
      .from('tasks')
      .insert({
        user_id: ctx.userId,
        workspace_id: workspaceId,
        title: a.title.trim(),
        description: a.description?.trim() || null,
        priority,
        status,
        due_date: a.due_date || null,
        project_id: projectId,
        project,
        category: a.category || null,
        assigned_by_name: 'MCP',
        assigned_by_avatar: '',
      })
      .select('id, title, priority, status, due_date, project_id, category, created_at, workspace_id')
      .single();

    if (error) throw new Error(error.message);
    return withAuditWorkspace({ task: data, message: `Task created: ${data?.title}` }, workspaceId);
  }
);

registerTool(
  {
    name: 'update_task',
    description: 'Update an existing task. Provide the task ID plus any fields to change.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Task UUID. Required.' },
        title: { type: 'string' },
        description: { type: 'string' },
        priority: { type: 'string', description: 'low | medium | high' },
        status: { type: 'string', description: 'not-started | in-progress | completed | backlog' },
        due_date: { type: 'string', description: 'ISO date YYYY-MM-DD or null to clear' },
        project_id: { type: 'string' },
        category: { type: 'string' },
      },
      required: ['id'],
    },
  },
  async (args, ctx) => {
    const a = args as {
      id: string;
      title?: string;
      description?: string;
      priority?: string;
      status?: string;
      due_date?: string | null;
      project_id?: string | null;
      category?: string | null;
    };
    if (!a.id) throw new Error('id is required');
    const taskAccess = await getTaskAccessRow(a.id, ctx);
    const workspaceId = taskAccess.workspace_id;

    const updates: Record<string, unknown> = {};
    if (a.title !== undefined) updates.title = a.title.trim();
    if (a.description !== undefined) updates.description = a.description?.trim() || null;
    if (a.priority !== undefined) updates.priority = a.priority;
    if (a.status !== undefined) updates.status = a.status;
    if (a.due_date !== undefined) updates.due_date = a.due_date || null;
    if (a.project_id !== undefined) {
      const projectId = a.project_id && a.project_id.trim() ? a.project_id.trim() : null;
      updates.project_id = projectId;
      updates.project = projectId ? await resolveProjectName(projectId, workspaceId) : null;
    }
    if (a.category !== undefined) updates.category = a.category || null;

    if (Object.keys(updates).length === 0) {
      throw new Error('No fields provided to update');
    }

    const { data, error } = await supabaseAdmin
      .from('tasks')
      .update(updates)
      .eq('id', a.id)
      .eq('workspace_id', workspaceId)
      .eq('user_id', ctx.userId)
      .select('id, title, priority, status, due_date')
      .single();

    if (error) throw new Error(error.message);
    if (!data) throw new Error('Task not found or not owned by this workspace');
    return withAuditWorkspace({ task: data, message: `Task updated: ${data.title}` }, workspaceId);
  }
);

registerTool(
  {
    name: 'complete_task',
    description: 'Mark a task as completed. Shortcut for update_task with status=completed.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Task UUID. Required.' },
      },
      required: ['id'],
    },
  },
  async (args, ctx) => {
    const a = args as { id: string };
    if (!a.id) throw new Error('id is required');
    const taskAccess = await getTaskAccessRow(a.id, ctx);
    const workspaceId = taskAccess.workspace_id;
    const { data, error } = await supabaseAdmin
      .from('tasks')
      .update({ status: 'completed' })
      .eq('id', a.id)
      .eq('workspace_id', workspaceId)
      .eq('user_id', ctx.userId)
      .select('id, title, status')
      .single();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('Task not found');
    return withAuditWorkspace({ task: data, message: `Completed: ${data.title}` }, workspaceId);
  }
);

registerTool(
  {
    name: 'create_meeting',
    description:
      "Create a meeting in the workspace that best fits the request. Workspace inference: if the user mentions a project, pass project_id and workspace is derived from it. If the user names a workspace, pass workspace_id. If neither is given and no default is available, this returns workspace_required so you can ask.",
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'Optional. Workspace UUID.' },
        title: { type: 'string', description: 'Meeting title. Required.' },
        start: { type: 'string', description: 'ISO datetime, e.g. "2026-05-07T14:00:00Z". Required.' },
        duration_minutes: { type: 'integer', description: 'Duration in minutes. Default 30.' },
        description: { type: 'string', description: 'Optional description / agenda.' },
        attendees: {
          type: 'array',
          description: 'Optional array of attendee objects: {name, email?}',
          items: { type: 'object' },
        },
        project_id: { type: 'string', description: 'Optional project UUID.' },
      },
      required: ['title', 'start'],
    },
  },
  async (args, ctx) => {
    const a = args as {
      title: string;
      start: string;
      duration_minutes?: number;
      description?: string;
      attendees?: Array<{ name?: string; email?: string }>;
      workspace_id?: string;
      project_id?: string;
    };
    const workspaceId = await requireResolvedWorkspace(a, ctx, { fromProjectId: a.project_id });
    if (!a.title?.trim()) throw new Error('title is required');
    if (!a.start) throw new Error('start is required');

    const start = new Date(a.start);
    if (isNaN(start.getTime())) throw new Error('start must be a valid ISO datetime');

    const dateLabel = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const timeLabel = start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const duration = a.duration_minutes ?? 30;
    const projectId = a.project_id && a.project_id.trim() ? a.project_id.trim() : null;
    if (projectId) {
      await resolveProjectName(projectId, workspaceId);
    }

    const attendees = (a.attendees ?? []).map((att, i) => ({
      id: `mcp-${Date.now()}-${i}`,
      name: att.name ?? 'Unknown',
      email: att.email ?? null,
      avatar: '',
    }));

    const { data, error } = await supabaseAdmin
      .from('meetings')
      .insert({
        user_id: ctx.userId,
        workspace_id: workspaceId,
        title: a.title.trim(),
        description: a.description?.trim() || null,
        raw_start: start.toISOString(),
        date_label: dateLabel,
        time_label: timeLabel,
        duration_minutes: duration,
        attendees,
        is_past: start.getTime() < Date.now(),
        project_id: projectId,
      })
      .select('id, title, raw_start, duration_minutes, project_id, workspace_id')
      .single();

    if (error) throw new Error(error.message);
    return withAuditWorkspace({ meeting: data, message: `Meeting created: ${data?.title}` }, workspaceId);
  }
);

registerTool(
  {
    name: 'create_project',
    description:
      "Create a project in the workspace that best fits the request. Workspace inference: if the user names a workspace, pass workspace_id. If omitted and no default is available, this returns workspace_required so you can ask.",
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'Optional. Workspace UUID.' },
        name: { type: 'string', description: 'Project name. Required.' },
        description: { type: 'string', description: 'Optional description.' },
        color: { type: 'string', description: 'Tailwind color class, e.g. "bg-blue-500". Default bg-blue-500.' },
        category_id: { type: 'string', description: 'Optional category UUID.' },
      },
      required: ['name'],
    },
  },
  async (args, ctx) => {
    const a = args as { workspace_id?: string; name: string; description?: string; color?: string; category_id?: string };
    const workspaceId = await requireResolvedWorkspace(a, ctx);
    if (!a.name?.trim()) throw new Error('name is required');

    const { data, error } = await supabaseAdmin
      .from('projects')
      .insert({
        workspace_id: workspaceId,
        name: a.name.trim(),
        description: a.description?.trim() || null,
        color: a.color || 'bg-blue-500',
        category_id: a.category_id || null,
        status: 'active',
      })
      .select('id, name, color, status, created_at, workspace_id')
      .single();

    if (error) throw new Error(error.message);
    return withAuditWorkspace({ project: data, message: `Project created: ${data?.name}` }, workspaceId);
  }
);

registerTool(
  {
    name: 'brain_dump',
    description:
      "Submit text to the brain dump inbox in the workspace that best fits the request. Workspace inference: pass workspace_id if named. If omitted and no default is available, this returns workspace_required so you can ask.",
    inputSchema: {
      type: 'object',
      properties: {
        workspace_id: { type: 'string', description: 'Optional. Workspace UUID.' },
        text: { type: 'string', description: 'Free-form text to extract tasks and notes from. Required.' },
      },
      required: ['text'],
    },
  },
  async (args, ctx) => {
    const a = args as { workspace_id?: string; text: string };
    const workspaceId = await requireResolvedWorkspace(a, ctx);
    if (!a.text?.trim()) throw new Error('text is required');
    if (a.text.length > 6000) throw new Error('text too long (max 6000 chars)');

    const { data: session, error: sessionErr } = await supabaseAdmin
      .from('brain_dump_sessions')
      .insert({
        user_id: ctx.userId,
        workspace_id: workspaceId,
        transcript: a.text,
        status: 'pending',
      })
      .select('id, created_at')
      .single();

    if (sessionErr) throw new Error(sessionErr.message);

    const baseUrl = process.env.INTERNAL_API_BASE ?? `http://localhost:${process.env.PORT ?? 3001}`;
    const extractRes = await fetch(`${baseUrl}/api/brain-dump/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: a.text, workspaceId }),
    });

    if (!extractRes.ok) {
      throw new Error(`extract failed: ${extractRes.status}`);
    }

    const { items } = (await extractRes.json()) as {
      items: Array<{
        type: 'task' | 'note';
        title: string;
        description: string;
        priority: 'low' | 'medium' | 'high';
        due_date: string | null;
      }>;
    };

    const itemRows = items.map((it) => ({
      session_id: session?.id,
      user_id: ctx.userId,
      workspace_id: workspaceId,
      type: it.type,
      title: it.title,
      description: it.description,
      priority: it.priority,
      due_date: it.due_date,
      committed: false,
    }));

    if (itemRows.length > 0) {
      const { error: itemsErr } = await supabaseAdmin.from('brain_dump_items').insert(itemRows);
      if (itemsErr) throw new Error(itemsErr.message);
    }

    return withAuditWorkspace(
      {
        session_id: session?.id,
        extracted_count: items.length,
        items,
        message: `Captured ${items.length} item(s) in brain dump inbox. Review at /brain-dump.`,
      },
      workspaceId
    );
  }
);
