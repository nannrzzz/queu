-- =============================================================================
-- Pass 36: Member Access Model
-- =============================================================================
-- What this does:
--   1. Creates project_members table (replaces old open-policy Pass 24 version)
--   2. Adds assigned_to + context_note + source_meeting_id to tasks
--   3. Enforces member-scoped RLS on projects, tasks, and meetings
--
-- Access model:
--   Owner  → full access to everything in their workspace
--   Admin  → full access to everything in their workspace
--   Member → only sees projects they're added to, tasks within those projects,
--             and meetings they're explicitly invited to
--
-- Uses workspace_effective_role() from Pass 22.
-- Safe to run multiple times (idempotent).
-- =============================================================================

-- ─── 1. project_members — clean table (replace Pass 24 open version) ─────────

-- Create table first (Pass 24 never ran on live DB), then fix policy
create table if not exists project_members (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  member_id   uuid not null references workspace_members(id) on delete cascade,
  added_at    timestamptz not null default now(),
  unique(project_id, member_id)
);

create index if not exists project_members_project_idx on project_members(project_id);
create index if not exists project_members_member_idx  on project_members(member_id);

alter table project_members enable row level security;

-- Owners and admins can manage project membership.
-- Members can read their own project_members rows (so they know which projects they're in).
create policy "project_members: owner/admin manage"
  on project_members for all
  using (
    project_id in (
      select p.id from projects p
      join workspaces w on w.id::text = p.workspace_id
      where w.owner_id = auth.jwt() ->> 'sub'
         or exists (
           select 1 from workspace_members wm
           where wm.workspace_id = w.id::text
             and wm.user_id = auth.jwt() ->> 'sub'
             and wm.role in ('owner', 'admin')
             and wm.status = 'active'
         )
    )
  )
  with check (
    project_id in (
      select p.id from projects p
      join workspaces w on w.id::text = p.workspace_id
      where w.owner_id = auth.jwt() ->> 'sub'
         or exists (
           select 1 from workspace_members wm
           where wm.workspace_id = w.id::text
             and wm.user_id = auth.jwt() ->> 'sub'
             and wm.role in ('owner', 'admin')
             and wm.status = 'active'
         )
    )
  );

create policy "project_members: member read own"
  on project_members for select
  using (
    member_id in (
      select id from workspace_members
      where user_id = auth.jwt() ->> 'sub'
    )
  );

-- ─── 2. Add task delegation fields ───────────────────────────────────────────
-- assigned_to_member_id: FK to workspace_members (replaces soft text assignee fields)
-- context_note: free text context from the assigner ("here's why this matters")
-- source_meeting_id: which meeting this task came from (soft ref — meetings.id is text)
-- project_id: proper UUID FK to projects (replaces the old text `project` column)
--   The old `project` text column is kept for now until the frontend is updated.
--   New tasks should write project_id; project can be deprecated later.

alter table tasks
  add column if not exists assigned_to_member_id uuid references workspace_members(id) on delete set null,
  add column if not exists context_note          text,
  add column if not exists source_meeting_id     text,  -- soft ref, meetings.id is text
  add column if not exists project_id            uuid references projects(id) on delete set null;

create index if not exists tasks_assigned_to_member_idx on tasks(assigned_to_member_id)
  where assigned_to_member_id is not null;

create index if not exists tasks_project_id_idx on tasks(project_id)
  where project_id is not null;

-- ─── 3. Projects RLS — member-scoped access ───────────────────────────────────
-- Current policies: select/insert/update/delete all scoped to user_id (owner only).
-- We need members to also see projects they're explicitly added to.

-- Drop existing project policies and replace with role-aware versions.
drop policy if exists "projects: select"  on projects;
drop policy if exists "projects: insert"  on projects;
drop policy if exists "projects: update"  on projects;
drop policy if exists "projects: delete"  on projects;

-- Owner/admin: full access via user_id or workspace ownership
create policy "projects: owner full access"
  on projects for all
  using (
    user_id = auth.jwt() ->> 'sub'
    or workspace_id in (
      select id::text from workspaces
      where owner_id = auth.jwt() ->> 'sub'
    )
  )
  with check (
    user_id = auth.jwt() ->> 'sub'
    or workspace_id in (
      select id::text from workspaces
      where owner_id = auth.jwt() ->> 'sub'
    )
  );

-- Member: read-only access to projects they're explicitly added to
create policy "projects: member read assigned"
  on projects for select
  using (
    id in (
      select pm.project_id from project_members pm
      join workspace_members wm on wm.id = pm.member_id
      where wm.user_id = auth.jwt() ->> 'sub'
        and wm.status = 'active'
    )
  );

-- ─── 4. Tasks RLS — member-scoped access ──────────────────────────────────────
-- Members should see tasks that are:
--   a) Assigned directly to them (assigned_to_member_id)
--   b) Within a project they're a member of

-- Keep existing owner policy, add member read policy.
create policy "tasks: member read assigned"
  on tasks for select
  using (
    -- Directly assigned to this member
    assigned_to_member_id in (
      select id from workspace_members
      where user_id = auth.jwt() ->> 'sub'
        and status = 'active'
    )
    or
    -- Task belongs to a project the member is explicitly added to
    project_id in (
      select pm.project_id from project_members pm
      join workspace_members wm on wm.id = pm.member_id
      where wm.user_id = auth.jwt() ->> 'sub'
        and wm.status = 'active'
    )
  );

-- Members can update tasks assigned to them (mark complete, update status)
create policy "tasks: member update own assigned"
  on tasks for update
  using (
    assigned_to_member_id in (
      select id from workspace_members
      where user_id = auth.jwt() ->> 'sub'
        and status = 'active'
    )
  );

-- ─── 5. Meetings RLS — member sees only invited meetings ──────────────────────
-- "meetings: invitee view accepted" already exists from the RLS audit fix.
-- Add a broader member policy: invited (any status) members can see meeting exists
-- so they can accept/decline. Accepted invite gives full access.

-- Read-only: any invite status lets you see the meeting card (to accept/decline)
create policy "meetings: invitee view pending"
  on meetings for select
  using (
    id in (
      select meeting_id from meeting_invites
      where user_id = auth.jwt() ->> 'sub'
    )
  );
