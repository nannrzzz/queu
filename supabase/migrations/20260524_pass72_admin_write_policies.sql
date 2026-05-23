-- =============================================================================
-- Pass 72: Admin/Owner full access on tasks + meetings
-- =============================================================================
-- Pass 69 added admin/owner READ on tasks + meetings, but no write policy.
-- Result: admins could see everything but couldn't edit/delete other members'
-- tasks. Contradicted the documented access model.
--
-- This migration adds `for all` policies so admins/owners can fully manage
-- tasks and project-bound meetings in their workspace. Member-scoped policies
-- from Pass 36 (assignee read/update own assigned) remain untouched — members
-- still only write to tasks assigned to them.
--
-- Uses public.is_workspace_admin_or_owner(text, text) from Pass 69.
-- =============================================================================

-- ─── tasks ──────────────────────────────────────────────────────────────────
drop policy if exists "tasks: admin/owner full access" on public.tasks;

create policy "tasks: admin/owner full access"
  on public.tasks
  for all
  using (
    public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
  )
  with check (
    public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
  );

-- ─── meetings ───────────────────────────────────────────────────────────────
-- meetings has no workspace_id column; join through projects.
-- Ad-hoc meetings (project_id null) stay covered by the owner-only / invitee
-- policies, since admin access has no workspace anchor without project_id.
-- That's a known scope-out documented in Pass 69.
drop policy if exists "meetings: admin/owner full access" on public.meetings;

create policy "meetings: admin/owner full access"
  on public.meetings
  for all
  using (
    project_id in (
      select id
      from public.projects
      where public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
    )
  )
  with check (
    project_id in (
      select id
      from public.projects
      where public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
    )
  );
