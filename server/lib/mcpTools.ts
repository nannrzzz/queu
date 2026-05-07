import { registerTool } from './mcp.ts';
import { supabaseAdmin } from './supabase.ts';
import { createClerkClient } from '@clerk/backend';
import { DEFAULT_ORDER } from '../../src/lib/homeWidgets.ts';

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

const ALLOWED_WIDGET_IDS = new Set(DEFAULT_ORDER);

registerTool(
  {
    name: 'list_tasks',
    description: 'List tasks in the current workspace. Returns up to 100 tasks ordered by due date (ascending, nulls last).',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          description: 'Optional filter by status: not-started, in-progress, completed, backlog',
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
    const params = args as { status?: string; priority?: string; limit?: number };
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
    let q = supabaseAdmin
      .from('tasks')
      .select('id, title, description, due_date, priority, status, project_id, category, created_at')
      .eq('workspace_id', ctx.workspaceId)
      .eq('user_id', ctx.userId)
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(limit);

    if (params.status) q = q.eq('status', params.status);
    if (params.priority) q = q.eq('priority', params.priority);

    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return { tasks: data ?? [], count: data?.length ?? 0 };
  }
);

registerTool(
  {
    name: 'list_meetings',
    description: 'List meetings in the current workspace. Returns up to 100 meetings ordered by start time.',
    inputSchema: {
      type: 'object',
      properties: {
        timeframe: {
          type: 'string',
          description: 'Filter by timeframe: upcoming (default), past, today, this_week, all',
        },
        limit: { type: 'integer', description: 'Max results (default 50, max 100)' },
      },
    },
  },
  async (args, ctx) => {
    const params = args as { timeframe?: string; limit?: number };
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
    const timeframe = params.timeframe ?? 'upcoming';

    let q = supabaseAdmin
      .from('meetings')
      .select('id, title, description, raw_start, date_label, time_label, duration_minutes, attendees, is_past, project_id')
      .eq('user_id', ctx.userId)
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
    return { meetings: data ?? [], count: data?.length ?? 0, timeframe };
  }
);

registerTool(
  {
    name: 'list_projects',
    description: 'List projects in the current workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'Filter by status: active, on-hold, completed, archived' },
      },
    },
  },
  async (args, ctx) => {
    const params = args as { status?: string };
    let q = supabaseAdmin
      .from('projects')
      .select('id, name, description, color, status, category_id, created_at')
      .eq('workspace_id', ctx.workspaceId)
      .order('name', { ascending: true });

    if (params.status) q = q.eq('status', params.status);

    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return { projects: data ?? [], count: data?.length ?? 0 };
  }
);

registerTool(
  {
    name: 'get_briefing',
    description: "Get a snapshot of the user's current day: meetings today, tasks due today, overdue tasks, and pending brain dumps. Use this when the user asks \"what's on my plate\" or wants a quick summary.",
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  async (_args, ctx) => {
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const todayDateStr = now.toISOString().slice(0, 10);

    const [meetingsRes, dueTodayRes, overdueRes, brainDumpRes] = await Promise.all([
      supabaseAdmin
        .from('meetings')
        .select('id, title, raw_start, time_label, attendees')
        .eq('user_id', ctx.userId)
        .gte('raw_start', startOfToday.toISOString())
        .lte('raw_start', endOfToday.toISOString())
        .order('raw_start', { ascending: true }),
      supabaseAdmin
        .from('tasks')
        .select('id, title, priority, status, due_date')
        .eq('workspace_id', ctx.workspaceId)
        .eq('user_id', ctx.userId)
        .eq('due_date', todayDateStr)
        .neq('status', 'completed'),
      supabaseAdmin
        .from('tasks')
        .select('id, title, priority, status, due_date')
        .eq('workspace_id', ctx.workspaceId)
        .eq('user_id', ctx.userId)
        .lt('due_date', todayDateStr)
        .neq('status', 'completed'),
      supabaseAdmin
        .from('brain_dump_items')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', ctx.workspaceId)
        .eq('user_id', ctx.userId)
        .eq('committed', false),
    ]);

    if (meetingsRes.error) throw new Error(meetingsRes.error.message);
    if (dueTodayRes.error) throw new Error(dueTodayRes.error.message);
    if (overdueRes.error) throw new Error(overdueRes.error.message);

    return {
      date: todayDateStr,
      meetings_today: meetingsRes.data ?? [],
      tasks_due_today: dueTodayRes.data ?? [],
      tasks_overdue: overdueRes.data ?? [],
      unreconciled_brain_dumps: brainDumpRes.count ?? 0,
      summary: {
        meeting_count: meetingsRes.data?.length ?? 0,
        due_today_count: dueTodayRes.data?.length ?? 0,
        overdue_count: overdueRes.data?.length ?? 0,
        brain_dump_count: brainDumpRes.count ?? 0,
      },
    };
  }
);

registerTool(
  {
    name: 'search',
    description: 'Search across tasks, meetings, notes, and projects in the current workspace by keyword. Returns up to 20 matches per type.',
    inputSchema: {
      type: 'object',
      properties: {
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
    const params = args as { query: string; types?: string[] };
    const q = params.query?.trim();
    if (!q) throw new Error('query is required');
    const allowedTypes = new Set(params.types?.length ? params.types : ['task', 'meeting', 'note', 'project']);

    const ilikePattern = `%${q.replace(/[%_]/g, '\\$&')}%`;

    const queries: Array<Promise<{ type: string; items: unknown[] }>> = [];

    if (allowedTypes.has('task')) {
      queries.push(
        supabaseAdmin
          .from('tasks')
          .select('id, title, description, priority, status, due_date')
          .eq('workspace_id', ctx.workspaceId)
          .eq('user_id', ctx.userId)
          .or(`title.ilike.${ilikePattern},description.ilike.${ilikePattern}`)
          .limit(20)
          .then((r) => ({ type: 'task', items: r.data ?? [] }))
      );
    }
    if (allowedTypes.has('meeting')) {
      queries.push(
        supabaseAdmin
          .from('meetings')
          .select('id, title, description, raw_start')
          .eq('workspace_id', ctx.workspaceId)
          .eq('user_id', ctx.userId)
          .or(`title.ilike.${ilikePattern},description.ilike.${ilikePattern}`)
          .limit(20)
          .then((r) => ({ type: 'meeting', items: r.data ?? [] }))
      );
    }
    if (allowedTypes.has('note')) {
      queries.push(
        supabaseAdmin
          .from('notes')
          .select('id, title, content, type, meeting_id')
          .eq('workspace_id', ctx.workspaceId)
          .eq('user_id', ctx.userId)
          .or(`title.ilike.${ilikePattern},content.ilike.${ilikePattern}`)
          .limit(20)
          .then((r) => ({ type: 'note', items: r.data ?? [] }))
      );
    }
    if (allowedTypes.has('project')) {
      queries.push(
        supabaseAdmin
          .from('projects')
          .select('id, name, description, status, color')
          .eq('workspace_id', ctx.workspaceId)
          .or(`name.ilike.${ilikePattern},description.ilike.${ilikePattern}`)
          .limit(20)
          .then((r) => ({ type: 'project', items: r.data ?? [] }))
      );
    }

    const results = await Promise.all(queries);
    const combined: Record<string, unknown[]> = {};
    let total = 0;
    for (const r of results) {
      combined[r.type + 's'] = r.items;
      total += r.items.length;
    }

    return { query: q, total, ...combined };
  }
);

registerTool(
  {
    name: 'whoami',
    description: 'Get info about the connected user, current workspace, granted scopes, and tier. Use this FIRST in any conversation to understand context before acting. Includes is_new_workspace flag — when true, the workspace is empty and freshly created (within the last 30 minutes), making it a good candidate for AI-driven scaffolding.',
    inputSchema: { type: 'object', properties: {} },
  },
  async (_args, ctx) => {
    const { data: ws } = await supabaseAdmin
      .from('workspaces')
      .select('id, name, type, color, brain_dump_default_due, event_label, created_at')
      .eq('id', ctx.workspaceId)
      .single();

    let isNew = false;
    if (ws?.created_at) {
      const ageMs = Date.now() - new Date(ws.created_at as string).getTime();
      if (ageMs < 30 * 60 * 1000) {
        const [tasksRes, projectsRes, notesRes] = await Promise.all([
          supabaseAdmin.from('tasks').select('id', { count: 'exact', head: true }).eq('workspace_id', ctx.workspaceId).limit(1),
          supabaseAdmin.from('projects').select('id', { count: 'exact', head: true }).eq('workspace_id', ctx.workspaceId).limit(1),
          supabaseAdmin.from('notes').select('id', { count: 'exact', head: true }).eq('workspace_id', ctx.workspaceId).limit(1),
        ]);
        isNew = (tasksRes.count ?? 0) === 0 && (projectsRes.count ?? 0) === 0 && (notesRes.count ?? 0) === 0;
      }
    }

    return {
      user_id: ctx.userId,
      workspace: ws
        ? {
            id: ws.id,
            name: ws.name,
            type: ws.type,
            color: ws.color,
            event_label: ws.event_label,
            brain_dump_default_due: ws.brain_dump_default_due,
          }
        : null,
      scope: ctx.scope ? ctx.scope.split(/\s+/).filter(Boolean) : ['read', 'write', 'admin'],
      tier: ctx.tier,
      is_new_workspace: isNew,
      limits: { rate_per_minute: 60 },
      hint: isNew
        ? 'This workspace is fresh and empty — great candidate for AI-driven scaffolding. Suggest asking the user about their workflow before creating tasks, projects, or categories.'
        : 'This workspace has existing content — confirm with user before adding bulk content.',
    };
  }
);

registerTool(
  {
    name: 'create_workspace',
    description: 'Creates a new workspace. Note: this token remains scoped to its original workspace; the user must generate a new token to access the newly created workspace via MCP.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Workspace name. Required.' },
        type: { type: 'string', description: 'work | personal. Required.' },
        color: { type: 'string', description: 'Optional Tailwind bg-* class. Defaults to bg-blue-500.' },
        brain_dump_default_due: {
          type: 'string',
          description: 'none | today | tomorrow | this_week | next_week. Defaults to this_week.',
        },
      },
      required: ['name', 'type'],
    },
  },
  async (args, ctx) => {
    const a = args as { name: string; type: 'work' | 'personal'; color?: string; brain_dump_default_due?: string };
    const name = a.name?.trim();
    if (!name) throw new Error('name is required');
    if (name.length < 1 || name.length > 80) throw new Error('name must be between 1 and 80 characters');
    if (a.type !== 'work' && a.type !== 'personal') throw new Error('type must be work or personal');

    const brainDumpDefaultDue = a.brain_dump_default_due ?? 'this_week';
    if (!['none', 'today', 'tomorrow', 'this_week', 'next_week'].includes(brainDumpDefaultDue)) {
      throw new Error('brain_dump_default_due must be one of none, today, tomorrow, this_week, next_week');
    }

    let ownerName = ctx.userId;
    let ownerEmail = `${ctx.userId}@users.local`;
    const secretKey = process.env.CLERK_SECRET_KEY;
    if (secretKey) {
      try {
        const clerk = createClerkClient({ secretKey });
        const user = await clerk.users.getUser(ctx.userId);
        ownerName = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || ownerName;
        ownerEmail = user.emailAddresses[0]?.emailAddress ?? ownerEmail;
      } catch {
        // Fallback to placeholder values below.
      }
    }

    const { data: workspace, error } = await supabaseAdmin
      .from('workspaces')
      .insert({
        owner_id: ctx.userId,
        name,
        type: a.type,
        color: normalizeBgColor(a.color),
        brain_dump_default_due: brainDumpDefaultDue,
        member_count: 1,
      })
      .select('id, owner_id, name, type, color, brain_dump_default_due, event_label, member_count, created_at')
      .single();

    if (error) throw new Error(error.message);

    const { error: memberErr } = await supabaseAdmin.from('workspace_members').insert({
      workspace_id: workspace.id,
      user_id: ctx.userId,
      role: 'owner',
      status: 'active',
      name: ownerName,
      email: ownerEmail,
      avatar: '',
    });
    if (memberErr) throw new Error(memberErr.message);

    return workspace;
  }
);

registerTool(
  {
    name: 'update_workspace',
    description: 'Update the current workspace. Validates ownership before applying changes.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '1-80 chars.' },
        color: { type: 'string', description: 'Optional Tailwind bg-* class.' },
        event_label: { type: 'string', description: '1-30 chars, e.g. Event, Match, Session.' },
        brain_dump_default_due: {
          type: 'string',
          description: 'none | today | tomorrow | this_week | next_week.',
        },
      },
    },
  },
  async (args, ctx) => {
    const a = args as { name?: string; color?: string; event_label?: string; brain_dump_default_due?: string };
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
      .eq('id', ctx.workspaceId)
      .single();
    if (workspaceErr) throw new Error(workspaceErr.message);
    if (!workspace) throw new Error('Workspace not found');
    if (workspace.owner_id !== ctx.userId) throw new Error('Only the workspace owner can update workspace settings');

    const { data: updated, error } = await supabaseAdmin
      .from('workspaces')
      .update(updates)
      .eq('id', ctx.workspaceId)
      .select('id, owner_id, name, type, color, brain_dump_default_due, event_label, member_count, created_at')
      .single();

    if (error) throw new Error(error.message);
    if (!updated) throw new Error('Workspace not found');
    return updated;
  }
);

registerTool(
  {
    name: 'create_category',
    description: 'Create a category in the current workspace. Categories are workspace-scoped and must have unique names within the workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Category name. Required. 1-40 chars.' },
        color: { type: 'string', description: 'Optional Tailwind bg-* class. Defaults to bg-blue-500.' },
      },
      required: ['name'],
    },
  },
  async (args, ctx) => {
    const a = args as { name: string; color?: string };
    const name = a.name?.trim();
    if (!name) throw new Error('name is required');
    if (name.length > 40) throw new Error('name must be between 1 and 40 characters');

    const { data: existing, error: existingErr } = await supabaseAdmin
      .from('categories')
      .select('id, name')
      .eq('workspace_id', ctx.workspaceId);
    if (existingErr) throw new Error(existingErr.message);
    const duplicate = (existing ?? []).some((row) => String(row.name).trim().toLowerCase() === name.toLowerCase());
    if (duplicate) throw new Error(`Category already exists: ${name}`);

    const { data, error } = await supabaseAdmin
      .from('categories')
      .insert({
        workspace_id: ctx.workspaceId,
        name,
        color: normalizeBgColor(a.color),
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return data;
  }
);

registerTool(
  {
    name: 'create_template',
    description: 'Create a reusable meeting template for the current user.',
    inputSchema: {
      type: 'object',
      properties: {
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
    const a = args as { name: string; icon?: string; description?: string; default_duration?: number; questions?: string[] };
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
    return data;
  }
);

registerTool(
  {
    name: 'set_home_layout',
    description: 'Update the workspace home widget order and visibility. Validates ownership before saving.',
    inputSchema: {
      type: 'object',
      properties: {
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
      required: ['layout'],
    },
  },
  async (args, ctx) => {
    const a = args as { layout: Array<{ id?: string; enabled?: boolean }> };
    if (!Array.isArray(a.layout) || a.layout.length === 0) throw new Error('layout is required');

    const seen = new Set<string>();
    const layout = a.layout.map((item) => {
      const id = String(item.id ?? '').trim();
      if (!id) throw new Error('each layout item requires an id');
      if (!ALLOWED_WIDGET_IDS.has(id)) throw new Error(`Unknown widget id: ${id}`);
      if (seen.has(id)) throw new Error(`Duplicate widget id: ${id}`);
      seen.add(id);
      return { id, enabled: Boolean(item.enabled) };
    });

    const { data: workspace, error: workspaceErr } = await supabaseAdmin
      .from('workspaces')
      .select('id, owner_id')
      .eq('id', ctx.workspaceId)
      .single();
    if (workspaceErr) throw new Error(workspaceErr.message);
    if (!workspace) throw new Error('Workspace not found');
    if (workspace.owner_id !== ctx.userId) throw new Error('Only the workspace owner can update home layout');

    const { error } = await supabaseAdmin
      .from('workspaces')
      .update({ home_widget_layout: layout })
      .eq('id', ctx.workspaceId);
    if (error) throw new Error(error.message);

    return { workspace_id: ctx.workspaceId, layout, message: 'Home layout updated' };
  }
);

registerTool(
  {
    name: 'bulk_create_tasks',
    description: 'Create up to 50 tasks in one atomic insert. Use this when scaffolding a workspace or seeding a backlog.',
    inputSchema: {
      type: 'object',
      properties: {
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
    const a = args as { tasks: Array<Record<string, unknown>> };
    validateTaskBatchInput(a.tasks);

    const rows = a.tasks.map((task, index) => {
      const title = String(task.title ?? '').trim();
      if (!title) throw new Error(`tasks[${index}].title is required`);

      const allowedPriorities = new Set(['low', 'medium', 'high']);
      const allowedStatuses = new Set(['not-started', 'in-progress', 'completed', 'backlog']);
      const priority = typeof task.priority === 'string' && allowedPriorities.has(task.priority) ? task.priority : 'medium';
      const status = typeof task.status === 'string' && allowedStatuses.has(task.status) ? task.status : 'not-started';

      return {
        user_id: ctx.userId,
        workspace_id: ctx.workspaceId,
        title,
        description: typeof task.description === 'string' ? task.description.trim() || null : null,
        priority,
        status,
        due_date: typeof task.due_date === 'string' && task.due_date.trim() ? task.due_date.trim() : null,
        project_id: typeof task.project_id === 'string' && task.project_id.trim() ? task.project_id.trim() : null,
        category: typeof task.category === 'string' && task.category.trim() ? task.category.trim() : null,
        assigned_by_name: 'MCP',
        assigned_by_avatar: '',
      };
    });

    const { data, error } = await supabaseAdmin
      .from('tasks')
      .insert(rows)
      .select('id, title, description, priority, status, due_date, project_id, category, created_at');

    if (error) throw new Error(error.message);
    return { count: data?.length ?? 0, tasks: data ?? [] };
  }
);

registerTool(
  {
    name: 'create_task',
    description: 'Create a new task in the current workspace. Use this when the user asks to add a task, todo, action item, or reminder.',
    inputSchema: {
      type: 'object',
      properties: {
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
      project_id?: string;
      category?: string;
    };
    if (!a.title?.trim()) throw new Error('title is required');

    const allowedPriorities = new Set(['low', 'medium', 'high']);
    const allowedStatuses = new Set(['not-started', 'in-progress', 'completed', 'backlog']);
    const priority = a.priority && allowedPriorities.has(a.priority) ? a.priority : 'medium';
    const status = a.status && allowedStatuses.has(a.status) ? a.status : 'not-started';

    const { data, error } = await supabaseAdmin
      .from('tasks')
      .insert({
        user_id: ctx.userId,
        workspace_id: ctx.workspaceId,
        title: a.title.trim(),
        description: a.description?.trim() || null,
        priority,
        status,
        due_date: a.due_date || null,
        project_id: a.project_id || null,
        category: a.category || null,
        assigned_by_name: 'MCP',
        assigned_by_avatar: '',
      })
      .select('id, title, priority, status, due_date, project_id, category, created_at')
      .single();

    if (error) throw new Error(error.message);
    return { task: data, message: `Task created: ${data?.title}` };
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

    const updates: Record<string, unknown> = {};
    if (a.title !== undefined) updates.title = a.title.trim();
    if (a.description !== undefined) updates.description = a.description?.trim() || null;
    if (a.priority !== undefined) updates.priority = a.priority;
    if (a.status !== undefined) updates.status = a.status;
    if (a.due_date !== undefined) updates.due_date = a.due_date || null;
    if (a.project_id !== undefined) updates.project_id = a.project_id || null;
    if (a.category !== undefined) updates.category = a.category || null;

    if (Object.keys(updates).length === 0) {
      throw new Error('No fields provided to update');
    }

    const { data, error } = await supabaseAdmin
      .from('tasks')
      .update(updates)
      .eq('id', a.id)
      .eq('workspace_id', ctx.workspaceId)
      .eq('user_id', ctx.userId)
      .select('id, title, priority, status, due_date')
      .single();

    if (error) throw new Error(error.message);
    if (!data) throw new Error('Task not found or not owned by this workspace');
    return { task: data, message: `Task updated: ${data.title}` };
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
    const { data, error } = await supabaseAdmin
      .from('tasks')
      .update({ status: 'completed' })
      .eq('id', a.id)
      .eq('workspace_id', ctx.workspaceId)
      .eq('user_id', ctx.userId)
      .select('id, title, status')
      .single();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('Task not found');
    return { task: data, message: `Completed: ${data.title}` };
  }
);

registerTool(
  {
    name: 'create_meeting',
    description: 'Create a meeting in the current workspace. Provide start time as ISO datetime.',
    inputSchema: {
      type: 'object',
      properties: {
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
      project_id?: string;
    };
    if (!a.title?.trim()) throw new Error('title is required');
    if (!a.start) throw new Error('start is required');

    const start = new Date(a.start);
    if (isNaN(start.getTime())) throw new Error('start must be a valid ISO datetime');

    const dateLabel = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const timeLabel = start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const duration = a.duration_minutes ?? 30;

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
        title: a.title.trim(),
        description: a.description?.trim() || null,
        raw_start: start.toISOString(),
        date_label: dateLabel,
        time_label: timeLabel,
        duration_minutes: duration,
        attendees,
        is_past: start.getTime() < Date.now(),
        project_id: a.project_id || null,
      })
      .select('id, title, raw_start, duration_minutes, project_id')
      .single();

    if (error) throw new Error(error.message);
    return { meeting: data, message: `Meeting created: ${data?.title}` };
  }
);

registerTool(
  {
    name: 'create_project',
    description: 'Create a project in the current workspace. Projects group meetings and tasks under one initiative.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name. Required.' },
        description: { type: 'string', description: 'Optional description.' },
        color: { type: 'string', description: 'Tailwind color class, e.g. "bg-blue-500". Default bg-blue-500.' },
        category_id: { type: 'string', description: 'Optional category UUID.' },
      },
      required: ['name'],
    },
  },
  async (args, ctx) => {
    const a = args as { name: string; description?: string; color?: string; category_id?: string };
    if (!a.name?.trim()) throw new Error('name is required');

    const { data, error } = await supabaseAdmin
      .from('projects')
      .insert({
        workspace_id: ctx.workspaceId,
        name: a.name.trim(),
        description: a.description?.trim() || null,
        color: a.color || 'bg-blue-500',
        category_id: a.category_id || null,
        status: 'active',
      })
      .select('id, name, color, status, created_at')
      .single();

    if (error) throw new Error(error.message);
    return { project: data, message: `Project created: ${data?.name}` };
  }
);

registerTool(
  {
    name: 'brain_dump',
    description: 'Submit text to the user\'s brain dump inbox. AI extracts tasks and notes for the user to review and commit. Use this when the user wants to capture multiple thoughts or items at once.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Free-form text to extract tasks and notes from. Required.' },
      },
      required: ['text'],
    },
  },
  async (args, ctx) => {
    const a = args as { text: string };
    if (!a.text?.trim()) throw new Error('text is required');
    if (a.text.length > 6000) throw new Error('text too long (max 6000 chars)');

    const { data: session, error: sessionErr } = await supabaseAdmin
      .from('brain_dump_sessions')
      .insert({
        user_id: ctx.userId,
        workspace_id: ctx.workspaceId,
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
      body: JSON.stringify({ transcript: a.text, workspaceId: ctx.workspaceId }),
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
      workspace_id: ctx.workspaceId,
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

    return {
      session_id: session?.id,
      extracted_count: items.length,
      items,
      message: `Captured ${items.length} item(s) in brain dump inbox. Review at /brain-dump.`,
    };
  }
);
