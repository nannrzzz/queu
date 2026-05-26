-- =============================================================================
-- Pass 73: meetings admin RLS keyed on meetings.workspace_id directly
-- =============================================================================
-- Pass 69 and Pass 72 created admin SELECT + full-access policies on `meetings`
-- by joining through `projects.workspace_id`. The Pass 72 comment block said
-- "meetings has no workspace_id column" — that was wrong. Pass 62 (2026-05-22)
-- added `meetings.workspace_id text` with a backfill from projects.
--
-- Net effect of the project-join: ad-hoc meetings (project_id IS NULL) were
-- invisible to workspace admins even though their `workspace_id` was set.
-- Quinn 2026-05-26 audit Q-20260526-006.
--
-- This migration drops the project-joining admin policies and recreates them
-- keyed on `meetings.workspace_id` directly. A defensive OR fallback through
-- `projects` covers legacy rows where `workspace_id` is NULL until Pass 73c
-- enforces NOT NULL + FK.
--
-- Uses public.is_workspace_admin_or_owner(text, text) from Pass 69.
-- Idempotent: every policy is DROP IF EXISTS then CREATE.
-- =============================================================================

-- ─── SELECT (admin/owner read) ──────────────────────────────────────────────
drop policy if exists "meetings: admin/owner read" on public.meetings;
create policy "meetings: admin/owner read"
  on public.meetings
  for select
  using (
    (
      workspace_id is not null
      and public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
    )
    or
    (
      workspace_id is null
      and project_id in (
        select id
        from public.projects
        where public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
      )
    )
  );

-- ─── FOR ALL (admin/owner full access — covers INSERT/UPDATE/DELETE) ─────────
drop policy if exists "meetings: admin/owner full access" on public.meetings;
create policy "meetings: admin/owner full access"
  on public.meetings
  for all
  using (
    (
      workspace_id is not null
      and public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
    )
    or
    (
      workspace_id is null
      and project_id in (
        select id
        from public.projects
        where public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
      )
    )
  )
  with check (
    (
      workspace_id is not null
      and public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
    )
    or
    (
      workspace_id is null
      and project_id in (
        select id
        from public.projects
        where public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
      )
    )
  );
