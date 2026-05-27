import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { logActivity } from './workspace.ts';
import { assertWorkspaceMember, verifyClerkJwt, getClerkUser } from '../lib/auth.ts';
import type { Database } from '../../src/lib/database';

export const tasksRouter = Router();

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_KEY!
  );
}

// Pass 73 — Quinn Q-20260526-003 (carry-over Pattern C). Notification
// actor_name / actor_avatar were trusted from request body, allowing in-app
// phishing (any member could craft a notification appearing to come from
// anyone, including the workspace owner). This helper resolves actor identity
// server-side from the verified Clerk userId + workspace, falling back to
// Clerk when there's no workspace_member row yet (e.g. owner without an
// explicit row).
async function resolveActorIdentity(
  supabase: SupabaseClient<Database>,
  userId: string,
  workspaceId: string
): Promise<{ name: string; avatar: string | null }> {
  const { data: member } = await supabase
    .from('workspace_members')
    .select('name, avatar')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  const memberRow = member as { name?: string | null; avatar?: string | null } | null;
  if (memberRow?.name && memberRow.name.trim()) {
    return { name: memberRow.name.trim(), avatar: memberRow.avatar ?? null };
  }

  const clerkUser = await getClerkUser(userId);
  if (clerkUser) {
    const first = clerkUser.firstName?.trim() ?? '';
    const last = clerkUser.lastName?.trim() ?? '';
    const full = `${first} ${last}`.trim();
    const fallback =
      full ||
      clerkUser.username ||
      clerkUser.emailAddresses?.[0]?.emailAddress ||
      'Unknown user';
    return { name: fallback, avatar: clerkUser.imageUrl ?? null };
  }

  return { name: 'Unknown user', avatar: null };
}

// =============================================================================
// POST /api/tasks/assign
// =============================================================================
// Handles task assignment for both modes:
//
//   mode = 'shared'    → one task, multiple task_assignees rows written
//                        each assignee sees the task in their Requested inbox
//                        creator sees progress card
//
//   mode = 'delegated' → creates individual child task copies per assignee
//                        parent task gets assignment_mode = 'delegated'
//                        each child gets parent_task_id = parent.id
//                        each child gets its own task_assignees row
//                        creator sees summary card across all children
//
// Body: {
//   taskId: string,          // existing task id (already created by client)
//   mode: 'shared' | 'delegated',
//   assignees: Array<{
//     userId: string,        // Clerk user ID
//     memberId?: string,     // workspace_members.id (nullable for owners)
//     name: string,
//     avatar?: string,
//   }>,
//   workspaceId: string,
//   creatorUserId: string,
//   creatorName: string,
//   creatorAvatar?: string,
// }
// =============================================================================

tasksRouter.post('/assign', async (req, res) => {
  // Pass 73 — Quinn Q-20260526-003. Stop trusting creatorName / creatorAvatar
  // from the body. We still accept them so old clients don't break their
  // request shape, but we ignore them and resolve identity from auth.userId.
  const { taskId, mode, assignees, workspaceId } = req.body as {
    taskId: string;
    mode: 'shared' | 'delegated';
    assignees: Array<{ userId: string; memberId?: string; name: string; avatar?: string }>;
    workspaceId: string;
  };

  if (!taskId || !mode || !assignees?.length || !workspaceId) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const supabase = getSupabase();
  const auth = await verifyClerkJwt(req);
  if (!auth) return res.status(401).json({ error: 'Unauthorized' });

  if (!(await assertWorkspaceMember(supabase, auth.userId, workspaceId))) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const actor = await resolveActorIdentity(supabase, auth.userId, workspaceId);
  const creatorName = actor.name;
  const creatorAvatar = actor.avatar;

  // Fetch the base task
  const { data: baseTask, error: taskFetchErr } = await supabase
    .from('tasks')
    .select('*, workspace_id, user_id')
    .eq('id', taskId)
    .single();

  if (taskFetchErr || !baseTask) {
    return res.status(404).json({ error: 'Task not found' });
  }

  if ((baseTask as { workspace_id?: string }).workspace_id !== workspaceId) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  try {
    if (mode === 'shared') {
      // ── Shared mode ─────────────────────────────────────────────────────────
      // Update parent task assignment_mode
      await supabase
        .from('tasks')
        .update({ assignment_mode: 'shared' })
        .eq('id', taskId);

      // Write task_assignees rows (include creator_user_id to avoid RLS recursion)
      const assigneeRows = assignees.map((a) => ({
        task_id: taskId,
        assignee_user_id: a.userId,
        member_id: a.memberId ?? null,
        creator_user_id: auth.userId,
        status: 'pending' as const,
      }));
      const { error: assigneeErr } = await supabase
        .from('task_assignees')
        .upsert(assigneeRows, { onConflict: 'task_id,assignee_user_id' });

      if (assigneeErr) throw assigneeErr;

      // Notify each assignee
      const notifRows = assignees.map((a) => ({
        user_id: a.userId,
        actor_name: creatorName,
        actor_avatar: creatorAvatar ?? null,
        type: 'task_assigned',
        meeting_id: baseTask.id,
        meeting_title: baseTask.title,
        content: `${creatorName} assigned you a task: "${baseTask.title}"`,
        is_read: false,
      }));
      await supabase.from('notifications').insert(notifRows);

      // Log activity
      await logActivity({
        workspaceId,
        actorUserId: auth.userId,
        actorName: creatorName,
        actorAvatar: creatorAvatar,
        eventType: 'task_assigned',
        entityTitle: baseTask.title,
        entityId: taskId,
      });

      return res.json({ ok: true, mode: 'shared', taskId });

    } else {
      // ── Delegated mode ───────────────────────────────────────────────────────
      // Update parent task to mark it as a delegated shell
      await supabase
        .from('tasks')
        .update({ assignment_mode: 'delegated' })
        .eq('id', taskId);

      // Create one child task per assignee
      const childRows = assignees.map((a) => ({
        id: randomUUID(),
        user_id: auth.userId,                  // creator owns all child tasks
        workspace_id: workspaceId,
        parent_task_id: taskId,
        assignment_mode: 'delegated' as const,
        title: baseTask.title,
        description: baseTask.description ?? null,
        due_date: baseTask.due_date ?? null,
        priority: baseTask.priority ?? 'medium',
        status: 'requested' as const,                  // lands in assignee's inbox
        category: baseTask.category ?? null,
        project: baseTask.project ?? null,
        project_id: baseTask.project_id ?? null,
        context_note: baseTask.context_note ?? null,
        source_meeting_id: baseTask.source_meeting_id ?? null,
        assignee_user_id: a.userId,           // legacy field — still write for transition
        assigned_by_name: creatorName,
        assigned_by_avatar: creatorAvatar ?? null,
        assignee_name: a.name,
        assignee_avatar: a.avatar ?? null,
        updated_at: new Date().toISOString(),
      }));

      const { data: children, error: childErr } = await supabase
        .from('tasks')
        .insert(childRows)
        .select('id, assignee_user_id');

      if (childErr) throw childErr;

      // Write task_assignees for each child (include creator_user_id to avoid RLS recursion)
      const assigneeRows = (children ?? []).map((child) => ({
        task_id: child.id,
        assignee_user_id: child.assignee_user_id,
        member_id: assignees.find((a) => a.userId === child.assignee_user_id)?.memberId ?? null,
        creator_user_id: auth.userId,
        status: 'pending' as const,
      }));
      await supabase
        .from('task_assignees')
        .insert(assigneeRows);

      // Notify each assignee
      const notifRows = assignees.map((a) => ({
        user_id: a.userId,
        actor_name: creatorName,
        actor_avatar: creatorAvatar ?? null,
        type: 'task_assigned',
        meeting_id: taskId,
        meeting_title: baseTask.title,
        content: `${creatorName} delegated a task to you: "${baseTask.title}"`,
        is_read: false,
      }));
      await supabase.from('notifications').insert(notifRows);

      // Log activity
      await logActivity({
        workspaceId,
        actorUserId: auth.userId,
        actorName: creatorName,
        actorAvatar: creatorAvatar,
        eventType: 'task_assigned',
        entityTitle: baseTask.title,
        entityId: taskId,
      });

      return res.json({ ok: true, mode: 'delegated', taskId, childTaskIds: (children ?? []).map((c) => c.id) });
    }
  } catch (err: unknown) {
    console.error('[tasks/assign] error:', err);
    // Surface to Sentry — the surrounding try/catch swallows it otherwise.
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'tasks/assign' }, extra: { taskId, workspaceId, assigneeCount: assignees?.length } });
    const message = err instanceof Error ? err.message : 'Assignment failed';
    return res.status(500).json({ error: 'Assignment failed', detail: message });
  }
});

// =============================================================================
// POST /api/tasks/decline
// =============================================================================
// Handles decline for both modes:
//   shared:    sets task_assignees.status = 'declined' for this user
//              notifies creator
//   delegated: sets child task status = 'declined' (or deletes it)
//              notifies creator
// =============================================================================

tasksRouter.post('/decline', async (req, res) => {
  // Pass 73 — Quinn Q-20260526-003. userName is no longer read from the body.
  // Actor identity is resolved server-side from auth.userId. userId stays for
  // back-compat sanity check (must match auth.userId if provided).
  const { taskId, userId, note } = req.body as {
    taskId: string;
    userId?: string;
    note?: string;
  };

  if (!taskId) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const supabase = getSupabase();
  const auth = await verifyClerkJwt(req);
  if (!auth) return res.status(401).json({ error: 'Unauthorized' });

  // Fetch the task to get its mode
  const { data: task } = await supabase
    .from('tasks')
    .select('title, assignment_mode, parent_task_id, user_id, workspace_id')
    .eq('id', taskId)
    .single();

  if (!task) return res.status(404).json({ error: 'Task not found' });

  const workspaceId = (task as { workspace_id: string }).workspace_id;
  if (!(await assertWorkspaceMember(supabase, auth.userId, workspaceId))) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  if (userId && userId !== auth.userId) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const actor = await resolveActorIdentity(supabase, auth.userId, workspaceId);
  const userName = actor.name;
  const userAvatar = actor.avatar;

  try {
    if (task.assignment_mode === 'shared') {
      // Update the task_assignees row for this user
      await supabase
        .from('task_assignees')
        .update({ status: 'declined', updated_at: new Date().toISOString() })
        .eq('task_id', taskId)
        .eq('assignee_user_id', auth.userId);
    } else {
      // Delegated child task — delete it from assignee's view
      await supabase.from('tasks').delete().eq('id', taskId);
    }

    // Notify creator
    await supabase.from('notifications').insert({
      user_id: (task as { user_id?: string }).user_id,
      actor_name: userName,
      actor_avatar: userAvatar,
      type: 'task_declined',
      meeting_id: taskId,
      meeting_title: task.title,
      content: note?.trim()
        ? `${userName} declined "${task.title}": "${note.trim()}"`
        : `${userName} declined "${task.title}"`,
      is_read: false,
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('[tasks/decline] error:', err);
    return res.status(500).json({ error: 'Decline failed' });
  }
});
