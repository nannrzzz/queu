-- =============================================================================
-- Pass 44: Project Groups
-- =============================================================================
-- Allows entire workspace groups to be assigned to projects.
-- When a group is assigned to a project, all active members of that group
-- gain access to the project (checked at query time, not materialized).
--
-- This is additive — existing project_members (individual access) still works.
-- Access = member is in project_members OR member is in a group in project_groups.
--
-- RLS is enforced at the project level; this table is read via service key on
-- the server and via the owner/member check on the client.
-- =============================================================================

create table if not exists project_groups (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  group_id    uuid not null references workspace_groups(id) on delete cascade,
  added_at    timestamptz not null default now(),
  unique(project_id, group_id)
);

create index if not exists project_groups_project_idx on project_groups(project_id);
create index if not exists project_groups_group_idx   on project_groups(group_id);

alter table project_groups enable row level security;

-- Owner/admin can manage group assignments
create policy "project_groups: owner manage"
  on project_groups for all
  using (
    project_id in (
      select id from projects
      where user_id = auth.jwt() ->> 'sub'
        or workspace_id in (
          select id::text from workspaces where owner_id = auth.jwt() ->> 'sub'
        )
    )
  )
  with check (
    project_id in (
      select id from projects
      where user_id = auth.jwt() ->> 'sub'
        or workspace_id in (
          select id::text from workspaces where owner_id = auth.jwt() ->> 'sub'
        )
    )
  );

-- Members can read project_groups to know which groups have access
create policy "project_groups: member read"
  on project_groups for select
  using (
    group_id in (
      select wmg.group_id
      from workspace_member_groups wmg
      join workspace_members wm on wm.id = wmg.member_id
      where wm.user_id = auth.jwt() ->> 'sub'
        and wm.status = 'active'
    )
  );
