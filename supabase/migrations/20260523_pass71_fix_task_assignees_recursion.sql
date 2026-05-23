-- =============================================================================
-- Pass 71: Fix infinite recursion in task_assignees admin-read policy
-- =============================================================================
-- Pass 70 added "task_assignees: workspace admin read" with a sub-select on
-- the tasks table. The existing "tasks: assignee or creator read" policy
-- (Pass 40) sub-selects on task_assignees. Postgres re-evaluates the policies
-- through the join → infinite recursion → 500 on every tasks query.
--
-- Pass 40b's invariant: task_assignees policies must NOT query tasks back.
-- This migration restores that invariant.
--
-- Fix:
--   1. SECURITY DEFINER helper task_belongs_to_admin_workspace(task_id uuid, user_id text)
--      that does the tasks-join internally. SECURITY DEFINER bypasses RLS on
--      the inner SELECT so we can read tasks.workspace_id without triggering
--      the tasks policy chain.
--   2. Drop the recursive Pass 70 policy.
--   3. Re-create the admin-read using the helper — no recursion.
-- =============================================================================

-- ─── Helper ──────────────────────────────────────────────────────────────────
-- Returns true iff the task exists and the user is an admin/owner of the
-- workspace that owns the task. SECURITY DEFINER means the inner SELECT on
-- tasks runs as the function owner, bypassing RLS on tasks.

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

-- ─── Replace the recursive policy ────────────────────────────────────────────

drop policy if exists "task_assignees: workspace admin read" on public.task_assignees;

create policy "task_assignees: workspace admin read"
  on public.task_assignees
  for select
  using (
    public.task_belongs_to_admin_workspace(task_id, auth.jwt() ->> 'sub')
  );

-- ─── Sanity ──────────────────────────────────────────────────────────────────
-- After this migration, task_assignees policies do NOT directly query tasks.
-- They use the helper, which runs as SECURITY DEFINER and bypasses tasks RLS.
-- The cycle through tasks: assignee or creator read → task_assignees → tasks
-- is broken. Pass 40b invariant is restored.
