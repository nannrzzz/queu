-- =============================================================================
-- Pass 40b: Fix infinite recursion in task_assignees RLS
-- =============================================================================
-- Problem:
--   task_assignees: creator manage  → SELECT from tasks WHERE user_id = me
--   tasks: assignee or creator read → SELECT from task_assignees WHERE assignee_user_id = me
--   → cycle: tasks ↔ task_assignees
--
-- Fix:
--   1. Add creator_user_id column to task_assignees (denormalized, written at insert time)
--      This lets the creator policy check without joining back to tasks.
--   2. Drop the recursive creator manage policy, replace with direct creator_user_id check.
--   3. Update the tasks: assignee or creator read policy to avoid the task_assignees join
--      for the creator case (user_id already covers that).
--
-- The tasks: assignee or creator read policy sub-select on task_assignees is safe
-- ONLY if task_assignees policies don't query tasks. After this fix they won't.
-- =============================================================================

-- ─── 1. Add creator_user_id to task_assignees ─────────────────────────────────

alter table task_assignees
  add column if not exists creator_user_id text;  -- Clerk user ID of task creator

-- Back-fill from tasks table (service role, no RLS)
update task_assignees ta
set creator_user_id = t.user_id
from tasks t
where t.id = ta.task_id
  and ta.creator_user_id is null;

create index if not exists task_assignees_creator_user_idx on task_assignees(creator_user_id)
  where creator_user_id is not null;

-- ─── 2. Replace recursive creator manage policy ───────────────────────────────

drop policy if exists "task_assignees: creator manage" on task_assignees;

-- Creator can manage: check creator_user_id directly — no join to tasks
create policy "task_assignees: creator manage"
  on task_assignees for all
  using  (creator_user_id = auth.jwt() ->> 'sub')
  with check (creator_user_id = auth.jwt() ->> 'sub');

-- ─── 3. Tasks read policy — already safe, but simplify for clarity ───────────
-- The existing "tasks: assignee or creator read" policy:
--   user_id = me                        ← creator (no cycle)
--   assignee_user_id = me               ← legacy (no cycle)
--   id in (select task_id from task_assignees where assignee_user_id = me)  ← multi-assignee
--
-- task_assignees policies no longer query tasks, so this sub-select is now safe.
-- No change needed to the tasks policy.

-- ─── 4. Note for server route ─────────────────────────────────────────────────
-- /api/tasks/assign must now also write creator_user_id when inserting task_assignees rows.
-- The server uses service key (bypasses RLS) so the back-fill above handles existing rows.
-- New rows written by the server must include creator_user_id = creatorUserId.
