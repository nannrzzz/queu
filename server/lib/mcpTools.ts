import { registerTool } from './mcp.ts';
import { supabaseAdmin } from './supabase.ts';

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
      .eq('workspace_id', ctx.workspaceId)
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
        .eq('workspace_id', ctx.workspaceId)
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
        workspace_id: ctx.workspaceId,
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
