-- =============================================================================
-- Pass 39: Workspace Activity Log
-- =============================================================================
-- Stores discrete activity events scoped to a workspace.
-- Powers the header ticker and the activity log drawer.
-- Written by server (service key) — never by clients directly.
--
-- event_type values:
--   task_created | task_completed | task_assigned | task_declined
--   meeting_added | meeting_updated
--   member_joined | project_created
-- =============================================================================

create table if not exists workspace_activity (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references workspaces(id) on delete cascade,
  actor_user_id  text not null,          -- Clerk user ID of who did the thing
  actor_name     text not null,
  actor_avatar   text,
  event_type     text not null,
  entity_id      text,                   -- task ID, meeting ID, etc.
  entity_title   text,                   -- human-readable name of the thing
  detail         text,                   -- optional extra context
  created_at     timestamptz not null default now()
);

create index if not exists workspace_activity_workspace_idx
  on workspace_activity(workspace_id, created_at desc);

create index if not exists workspace_activity_actor_idx
  on workspace_activity(actor_user_id);

alter table workspace_activity enable row level security;

-- Members can read activity for workspaces they belong to
create policy "workspace_activity: member read"
  on workspace_activity for select
  using (
    workspace_id in (
      select id from workspaces where owner_id = auth.jwt() ->> 'sub'
    )
    or
    workspace_id::text in (
      select workspace_id from workspace_members
      where user_id = auth.jwt() ->> 'sub'
        and status = 'active'
    )
  );

-- Only service role can insert (server writes activity, never clients)
create policy "workspace_activity: service insert"
  on workspace_activity for insert
  with check (auth.role() = 'service_role');
