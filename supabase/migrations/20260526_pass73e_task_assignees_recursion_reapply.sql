-- =============================================================================
-- Pass 73e (hotfix): re-apply task_assignees recursion fix, idempotently
-- =============================================================================
-- Prod fire 2026-05-26: tasks query 500s with
--   "infinite recursion detected in policy for relation task_assignees"
--
-- The Pass 71 fix used a SECURITY DEFINER helper (task_belongs_to_admin_workspace)
-- and replaced the recursive admin-read policy. That fix worked the day it
-- shipped, but the prod policy state has drifted (most likely the Pass 70
-- recursive policy was re-introduced by a manual migration replay, or the
-- helper got dropped). This migration re-applies the safe state idempotently
-- so we don't need to investigate the drift to fix the fire.
--
-- After this runs the invariants are:
--   1. task_assignees policies NEVER query the tasks table directly. Any
--      tasks-side check happens through a SECURITY DEFINER helper.
--   2. The Pass 40b creator-manage check uses creator_user_id (denormalized,
--      no join).
--   3. The Pass 70 admin-read uses task_belongs_to_admin_workspace().
--
-- All blocks are DROP IF EXISTS + CREATE so re-running is safe.
-- =============================================================================

-- ─── 1. Helper (re-declared idempotently) ────────────────────────────────────

drop function if exists public.task_belongs_to_admin_workspace(uuid, text);

create or replace function public.task_belongs_to_admin_workspace(
  t_id uuid,
  check_user_id text
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = t_id
      and public.is_workspace_admin_or_owner(t.workspace_id, check_user_id)
  );
$$;

revoke all on function public.task_belongs_to_admin_workspace(uuid, text) from public;
grant execute on function public.task_belongs_to_admin_workspace(uuid, text) to anon, authenticated, service_role;

-- ─── 2. Drop every existing task_assignees policy ────────────────────────────
-- We wipe and re-create to converge from whatever the current prod state is.

drop policy if exists "task_assignees: creator manage"        on public.task_assignees;
drop policy if exists "task_assignees: assignee read own"     on public.task_assignees;
drop policy if exists "task_assignees: assignee update own"   on public.task_assignees;
drop policy if exists "task_assignees: workspace admin read"  on public.task_assignees;

-- ─── 3. Re-create the safe set ───────────────────────────────────────────────

-- Creator can manage (insert/update/delete/select). Uses denormalized
-- creator_user_id (Pass 40b) — no join to tasks, no recursion.
create policy "task_assignees: creator manage"
  on public.task_assignees
  for all
  using      (creator_user_id = auth.jwt() ->> 'sub')
  with check (creator_user_id = auth.jwt() ->> 'sub');

-- Assignee can read their own assignment row.
create policy "task_assignees: assignee read own"
  on public.task_assignees
  for select
  using (assignee_user_id = auth.jwt() ->> 'sub');

-- Assignee can update their own row (accept/decline/complete).
create policy "task_assignees: assignee update own"
  on public.task_assignees
  for update
  using (assignee_user_id = auth.jwt() ->> 'sub');

-- Workspace admin/owner can read all assignment rows in their workspace.
-- Uses SECURITY DEFINER helper so the inner tasks lookup bypasses RLS — no
-- cycle through tasks: assignee or creator read.
create policy "task_assignees: workspace admin read"
  on public.task_assignees
  for select
  using (
    public.task_belongs_to_admin_workspace(task_id, auth.jwt() ->> 'sub')
  );

-- ─── 4. Sanity ───────────────────────────────────────────────────────────────
-- task_assignees policies after this migration:
--   creator manage         : creator_user_id check (Pass 40b, no join)
--   assignee read own      : assignee_user_id check (no join)
--   assignee update own    : assignee_user_id check (no join)
--   workspace admin read   : helper-mediated tasks lookup (SECURITY DEFINER, no cycle)
--
-- No policy on task_assignees queries the tasks table directly. The Pass 40b
-- invariant is restored.
