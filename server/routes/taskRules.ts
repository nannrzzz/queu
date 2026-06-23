/**
 * /api/task-rules — Meeting → Auto-Task Rules
 *
 * Routes:
 *   GET    /api/task-rules?workspaceId=   list rules + templates (auth: Bearer <Clerk JWT>)
 *   POST   /api/task-rules                             create rule + templates
 *   PUT    /api/task-rules/:id                         update rule + replace templates
 *   DELETE /api/task-rules/:id                         delete rule (cascades templates)
 *
 * Trigger:
 *   POST   /api/task-rules/trigger                     called internally after meeting create/sync
 *                                                       matches rules and spawns tasks
 */

import { Router, type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import { assertWorkspaceMember, verifyClerkJwt } from '../lib/auth.ts';
import type { Database } from '../../src/lib/database';

export const taskRulesRouter = Router();
type TaskStatus = Database['public']['Tables']['tasks']['Row']['status'];

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface TaskTemplate {
  id?: string;
  title: string;
  description?: string;
  priority: 'low' | 'medium' | 'high';
  status_key: TaskStatus;
  assignee_member_id?: string | null;
  category_id?: string | null;
  due_offset_days?: number | null;
  due_time?: string | null;
  position: number;
}

interface RuleBody {
  workspaceId: string;
  clerkToken: string;
  name_pattern: string;
  is_active?: boolean;
  templates: TaskTemplate[];
}

// ─── GET /api/task-rules ──────────────────────────────────────────────────────

taskRulesRouter.get('/', async (req: Request, res: Response) => {
  const { workspaceId, clerkToken } = req.query as { workspaceId: string; clerkToken: string };
  if (!workspaceId) { res.status(400).json({ error: 'workspaceId required' }); return; }

  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const { userId } = auth;

  const supabase = getSupabase();
  if (!(await assertWorkspaceMember(supabase, userId, workspaceId))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const { data: rules, error } = await supabase
    .from('meeting_task_rules')
    .select('*, meeting_task_templates(*)')
    .eq('user_id', userId)
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: true });

  if (error) { res.status(500).json({ error: 'Failed to load task rules' }); return; }

  // Sort templates by position within each rule
  const sorted = ((rules ?? []) as Array<{ id: string; name_pattern: string; meeting_task_templates?: TaskTemplate[] }>).map((r) => ({
    ...r,
    meeting_task_templates: ((r.meeting_task_templates as TaskTemplate[]) ?? [])
      .sort((a, b) => a.position - b.position),
  }));

  res.json({ rules: sorted });
});

// ─── POST /api/task-rules ─────────────────────────────────────────────────────

taskRulesRouter.post('/', async (req: Request<Record<string, string>, object, RuleBody>, res: Response) => {
  const { workspaceId, clerkToken, name_pattern, is_active = true, templates } = req.body;
  if (!workspaceId || !name_pattern?.trim()) {
    res.status(400).json({ error: 'workspaceId and name_pattern required' }); return;
  }

  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const { userId } = auth;

  const supabase = getSupabase();
  if (!(await assertWorkspaceMember(supabase, userId, workspaceId))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const { data: rule, error: ruleErr } = await supabase
    .from('meeting_task_rules')
    .insert({ user_id: userId, workspace_id: workspaceId, name_pattern: name_pattern.trim(), is_active })
    .select('id')
    .single();

  if (ruleErr || !rule) { res.status(500).json({ error: 'Failed to create rule' }); return; }

  const ruleId = ((rule as { id: string }) ?? { id: '' }).id;

  if (templates?.length) {
    const rows = templates.map((t, i) => ({
      rule_id: ruleId,
      title: t.title,
      description: t.description ?? null,
      priority: t.priority ?? 'medium',
      status_key: t.status_key ?? 'not-started',
      assignee_member_id: t.assignee_member_id ?? null,
      category_id: t.category_id ?? null,
      due_offset_days: t.due_offset_days ?? null,
      due_time: t.due_time ?? null,
      position: t.position ?? i,
    }));
    const { error: tmplErr } = await supabase.from('meeting_task_templates').insert(rows);
    if (tmplErr) { res.status(500).json({ error: 'Failed to create templates' }); return; }
  }

  res.json({ ruleId });
});

// ─── PUT /api/task-rules/:id ──────────────────────────────────────────────────

taskRulesRouter.put('/:id', async (req: Request<{ id: string }, object, RuleBody>, res: Response) => {
  const { id } = req.params;
  const { clerkToken, name_pattern, is_active, templates } = req.body;
  

  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const { userId } = auth;

  const supabase = getSupabase();

  // Verify ownership
  const { data: existingRule } = await supabase
    .from('meeting_task_rules')
    .select('id, workspace_id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (!existingRule) { res.status(404).json({ error: 'Rule not found' }); return; }

  if (!(await assertWorkspaceMember(supabase, userId, ((existingRule as { workspace_id: string }) ?? { workspace_id: '' }).workspace_id))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  // Update rule
  const patch: Record<string, unknown> = {};
  if (name_pattern !== undefined) patch.name_pattern = name_pattern.trim();
  if (is_active !== undefined) patch.is_active = is_active;

  if (Object.keys(patch).length) {
    await supabase.from('meeting_task_rules').update(patch).eq('id', id);
  }

  // Replace templates (delete + re-insert)
  if (templates !== undefined) {
    await supabase.from('meeting_task_templates').delete().eq('rule_id', id);
    if (templates.length) {
      const rows = templates.map((t, i) => ({
        rule_id: id,
        title: t.title,
        description: t.description ?? null,
        priority: t.priority ?? 'medium',
        status_key: t.status_key ?? 'not-started',
        assignee_member_id: t.assignee_member_id ?? null,
        category_id: t.category_id ?? null,
        due_offset_days: t.due_offset_days ?? null,
        due_time: t.due_time ?? null,
        position: t.position ?? i,
      }));
      await supabase.from('meeting_task_templates').insert(rows);
    }
  }

  res.json({ ok: true });
});

// ─── DELETE /api/task-rules/:id ───────────────────────────────────────────────

taskRulesRouter.delete('/:id', async (req: Request<{ id: string }>, res: Response) => {
  const { id } = req.params;
  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const { userId } = auth;

  const supabase = getSupabase();
  const { data: existingRule } = await supabase
    .from('meeting_task_rules')
    .select('workspace_id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (!existingRule) { res.status(404).json({ error: 'Rule not found' }); return; }

  if (!(await assertWorkspaceMember(supabase, userId, (existingRule as { workspace_id: string }).workspace_id))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const { error } = await supabase
    .from('meeting_task_rules')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) { res.status(500).json({ error: 'Failed to delete rule' }); return; }
  res.json({ ok: true });
});

// ─── triggerTaskRules (internal — called from meetings/create + calendar sync) ─

interface TriggerOptions {
  userId: string;
  workspaceId: string;
  meetingId: string;
  meetingTitle: string;
  meetingRawStart: string; // UTC ISO
}

export async function triggerTaskRules(opts: TriggerOptions): Promise<void> {
  const { userId, workspaceId, meetingId, meetingTitle, meetingRawStart } = opts;
  const supabase = getSupabase();

  if (!(await assertWorkspaceMember(supabase, userId, workspaceId))) return;

  // Load active rules for this user+workspace
    const { data: rules, error } = await supabase
      .from('meeting_task_rules')
      .select('id, name_pattern, meeting_task_templates(*)')
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .eq('is_active', true);

  if (error || !rules?.length) return;

  const titleLower = meetingTitle.toLowerCase();
  const meetingDate = new Date(meetingRawStart);

    for (const rule of (rules ?? []) as unknown as Array<{ id: string; name_pattern: string; meeting_task_templates?: TaskTemplate[] }>) {
    const pattern = (rule.name_pattern as string).toLowerCase().trim();
    if (!titleLower.includes(pattern)) continue;

    const templates = ((rule.meeting_task_templates as TaskTemplate[]) ?? [])
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

    if (!templates.length) continue;

    // Resolve assignee name + avatar from workspace_members
    const memberIds = [...new Set(templates.map(t => t.assignee_member_id).filter(Boolean))];
    const memberMap: Record<string, { name: string; avatar: string | null }> = {};
    if (memberIds.length) {
      const { data: members } = await supabase
        .from('workspace_members')
        .select('id, name, avatar')
        .in('id', memberIds as string[]);
      for (const m of members ?? []) {
        memberMap[(m as { id: string }).id] = {
          name: (m as { name: string }).name,
          avatar: (m as { avatar: string | null }).avatar,
        };
      }
    }

    // Resolve category names
    const catIds = [...new Set(templates.map(t => t.category_id).filter(Boolean))];
    const catMap: Record<string, string> = {};
    if (catIds.length) {
      const { data: cats } = await supabase
        .from('categories')
        .select('id, name')
        .in('id', catIds as string[]);
      for (const c of cats ?? []) {
        catMap[(c as { id: string }).id] = (c as { name: string }).name;
      }
    }

    // Build and insert tasks
    const taskRows = templates.map((t) => {
      let dueDate: string | null = null;
      if (t.due_offset_days !== null && t.due_offset_days !== undefined) {
        const d = new Date(meetingDate);
        d.setDate(d.getDate() + t.due_offset_days);
        dueDate = d.toISOString().slice(0, 10);
      }

      const member = t.assignee_member_id ? memberMap[t.assignee_member_id] : null;
      const categoryName = t.category_id ? catMap[t.category_id] : null;

      return {
        id: randomUUID(),
        user_id: userId,
        workspace_id: workspaceId,
        title: t.title,
        description: t.description ?? null,
        priority: t.priority,
        status: t.status_key,
        due_date: dueDate,
        assignee_name: member?.name ?? null,
        assignee_avatar: member?.avatar ?? null,
        assigned_by_name: 'Auto',
        assigned_by_avatar: null,
        category: categoryName ?? null,
        meeting_id: meetingId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    });

    const { error: insertErr } = await supabase.from('tasks').insert(taskRows);
    if (insertErr) {
      console.error('[triggerTaskRules] Failed to insert tasks for rule', rule.id, insertErr);
    } else {
      console.log(`[triggerTaskRules] Created ${taskRows.length} task(s) for meeting "${meetingTitle}" via rule "${rule.name_pattern}"`);
    }
  }
}

// ─── POST /api/task-rules/trigger (manual/test endpoint) ─────────────────────

taskRulesRouter.post('/trigger', async (req: Request, res: Response) => {
  const { clerkToken, workspaceId, meetingId, meetingTitle, meetingRawStart } = req.body as {
    clerkToken: string; workspaceId: string; meetingId: string;
    meetingTitle: string; meetingRawStart: string;
  };
  if (!workspaceId || !meetingId || !meetingTitle || !meetingRawStart) {
    res.status(400).json({ error: 'All fields required' }); return;
  }
  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }
  const { userId } = auth;

  const supabase = getSupabase();
  if (!(await assertWorkspaceMember(supabase, userId, workspaceId))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  await triggerTaskRules({ userId, workspaceId, meetingId, meetingTitle, meetingRawStart });
  res.json({ ok: true });
});
