-- =============================================================================
-- Pass 69: Workspace Invite Repair
-- =============================================================================
-- Access model:
--   Owner  -> full access to everything in the workspace
--   Admin  -> full access to everything in the workspace
--   Member -> can see the workspace, categories, and the project list so the
--             UI can render; individual project/task/meeting records remain
--             gated by the existing Pass 36 / app-layer rules for non-admins
--
-- Why this exists:
--   Workspace invitees were blocked by two RLS walls after joining:
--     1) BetaGate only allowed beta_invites, so workspace invitees never got in.
--     2) workspaces/categories/projects were owner-only, so the client could
--        not load a joined workspace or its list views even after acceptance.
--   This migration adds member-readable policies plus admin/owner read/write
--   helpers without removing the older owner-only rules.
-- =============================================================================

-- ─── Helpers ─────────────────────────────────────────────────────────────────

drop function if exists public.is_workspace_admin_or_owner(text, text);
drop function if exists public.is_workspace_member_any_role(text, text);

create or replace function public.is_workspace_admin_or_owner(
  ws_id text,
  check_user_id text
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id::text = ws_id
      and w.owner_id = check_user_id
  )
  or exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = ws_id
      and wm.user_id = check_user_id
      and wm.status = 'active'
      and wm.role in ('owner', 'admin')
  );
$$;

revoke all on function public.is_workspace_admin_or_owner(text, text) from public;
grant execute on function public.is_workspace_admin_or_owner(text, text) to anon, authenticated, service_role;

create or replace function public.is_workspace_member_any_role(
  ws_id text,
  check_user_id text
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id::text = ws_id
      and w.owner_id = check_user_id
  )
  or exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = ws_id
      and wm.user_id = check_user_id
      and wm.status = 'active'
  );
$$;

revoke all on function public.is_workspace_member_any_role(text, text) from public;
grant execute on function public.is_workspace_member_any_role(text, text) to anon, authenticated, service_role;

-- ─── workspaces ──────────────────────────────────────────────────────────────

drop policy if exists "workspaces: member read" on public.workspaces;
create policy "workspaces: member read"
  on public.workspaces
  for select
  using (
    public.is_workspace_member_any_role(id::text, auth.jwt() ->> 'sub')
  );

-- ─── categories ─────────────────────────────────────────────────────────────

drop policy if exists "categories: member read" on public.categories;
create policy "categories: member read"
  on public.categories
  for select
  using (
    public.is_workspace_member_any_role(workspace_id, auth.jwt() ->> 'sub')
  );

-- ─── projects ───────────────────────────────────────────────────────────────

drop policy if exists "projects: member read list" on public.projects;
create policy "projects: member read list"
  on public.projects
  for select
  using (
    public.is_workspace_member_any_role(workspace_id, auth.jwt() ->> 'sub')
  );

drop policy if exists "projects: admin/owner full access" on public.projects;
create policy "projects: admin/owner full access"
  on public.projects
  for all
  using (
    public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
  )
  with check (
    public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
  );

-- ─── tasks ──────────────────────────────────────────────────────────────────

drop policy if exists "tasks: admin/owner read" on public.tasks;
create policy "tasks: admin/owner read"
  on public.tasks
  for select
  using (
    public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
  );

-- ─── meetings ───────────────────────────────────────────────────────────────

drop policy if exists "meetings: admin/owner read" on public.meetings;
create policy "meetings: admin/owner read"
  on public.meetings
  for select
  using (
    project_id in (
      select id
      from public.projects
      where public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
    )
  );
