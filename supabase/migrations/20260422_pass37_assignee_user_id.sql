-- =============================================================================
-- Pass 37: Add assignee_user_id to tasks
-- =============================================================================
-- Problem: assigned_to_member_id (FK to workspace_members) works for members
-- but workspace owners don't have a workspace_members row in their own workspace.
-- We need a direct Clerk user ID on the task so any user — owner or member —
-- can be an assignee and query "tasks assigned to me" cleanly.
--
-- assignee_user_id: Clerk user ID of the person this task is assigned to.
--   - Set alongside assigned_to_member_id when assigning to a workspace member
--   - Set alone when assigning to the workspace owner (no workspace_members row)
--   - null = unassigned / owner's own task
--
-- loadFromSupabase query changes to: user_id = me OR assignee_user_id = me
-- =============================================================================

alter table tasks
  add column if not exists assignee_user_id text;  -- Clerk user ID of assignee

create index if not exists tasks_assignee_user_id_idx on tasks(assignee_user_id)
  where assignee_user_id is not null;

-- ─── Update RLS to include assignee_user_id ───────────────────────────────────
-- The existing "tasks: owner full access" policy covers user_id = auth.jwt() ->> 'sub'
-- We add a new policy so assignees can also read and update their assigned tasks.

-- Assignee can read tasks assigned to them (covers owner-as-assignee too)
drop policy if exists "tasks: assignee read" on tasks;
create policy "tasks: assignee read"
  on tasks for select
  using (assignee_user_id = auth.jwt() ->> 'sub');

-- Assignee can update tasks assigned to them (accept, complete, update status)
drop policy if exists "tasks: assignee update" on tasks;
create policy "tasks: assignee update"
  on tasks for update
  using (assignee_user_id = auth.jwt() ->> 'sub');
