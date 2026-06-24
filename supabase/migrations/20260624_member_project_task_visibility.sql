-- ─────────────────────────────────────────────────────────────────────────────
-- Member project-scoped task visibility
--
-- Goal: a workspace MEMBER should be able to SEE all tasks in any project they
-- belong to (project_members), in addition to tasks they created or are assigned
-- to. Owners/admins already see everything.
--
-- This was deliberately deferred in pass 36 because a naive policy on `tasks`
-- that joins project_members -> projects -> workspaces causes Postgres RLS
-- infinite recursion. We break the chain with a SECURITY DEFINER function (the
-- same pattern as is_workspace_member_any_role / is_workspace_co_member), which
-- runs as the function owner and therefore does NOT re-trigger RLS on the tables
-- it reads.
--
-- This policy is ADDITIVE (a new permissive SELECT policy, OR'd with the existing
-- "tasks: assignee or creator read" and "tasks: admin/owner read"). It only GRANTS
-- more read access to members — it cannot reduce anyone's access.
--
-- IMPORTANT: this intentionally does NOT add any UPDATE/DELETE policy. Members can
-- VIEW all tasks in their projects but can still only EDIT/COMPLETE tasks actually
-- assigned to them (existing "tasks: assignee update" + admin/owner write). That is
-- the desired "see without being assigned" behavior.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1) SECURITY DEFINER helper: is the given user an active member of the project?
--    project_members.member_id -> workspace_members.id (the membership row).
create or replace function public.is_project_member(
  p_project_id uuid,
  p_user_id text
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.project_members pm
    join public.workspace_members wm on wm.id = pm.member_id
    where pm.project_id = p_project_id
      and wm.user_id = p_user_id
      and wm.status = 'active'
  );
$$;

revoke all on function public.is_project_member(uuid, text) from public;
grant execute on function public.is_project_member(uuid, text) to anon, authenticated, service_role;

-- 2) Additive SELECT policy: members read tasks in projects they belong to.
drop policy if exists "tasks: member read project tasks" on public.tasks;
create policy "tasks: member read project tasks"
  on public.tasks
  for select
  using (
    project_id is not null
    and public.is_project_member(project_id, auth.jwt() ->> 'sub')
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- Verify (run after applying):
--   select policyname from pg_policies where tablename = 'tasks' order by policyname;
--     -> should include "tasks: member read project tasks"
--   select proname from pg_proc where proname = 'is_project_member';  -> 1 row
--   -- A normal task SELECT must still succeed with no recursion error:
--   select count(*) from tasks;
--
-- Rollback (if needed):
--   drop policy if exists "tasks: member read project tasks" on public.tasks;
--   drop function if exists public.is_project_member(uuid, text);
-- ─────────────────────────────────────────────────────────────────────────────
