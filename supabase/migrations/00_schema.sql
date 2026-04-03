-- ============================================================
-- Queu — Full Schema (consolidated)
-- Run this once in a fresh Supabase project:
--   Supabase Dashboard → SQL Editor → New query → paste → Run
-- ============================================================

create extension if not exists "uuid-ossp";

-- ─── Workspaces ──────────────────────────────────────────────────────────────
create table if not exists workspaces (
  id           uuid primary key default gen_random_uuid(),
  owner_id     text not null,
  name         text not null,
  type         text not null default 'work',
  color        text not null default 'bg-blue-500',
  description  text,
  member_count int not null default 1,
  created_at   timestamptz default now()
);

-- ─── Meetings ────────────────────────────────────────────────────────────────
-- id is TEXT because Google Calendar event IDs are strings
create table if not exists meetings (
  id                   text primary key,
  user_id              text not null,
  title                text not null,
  date_label           text,
  time_label           text,
  raw_start            timestamptz,
  project              text,
  project_color        text,
  project_id           uuid,                          -- fk added below after projects table
  is_past              boolean default false,
  attendees            jsonb default '[]',
  additional_attendees integer,
  calendar_id          text,
  created_at           timestamptz default now(),
  updated_at           timestamptz default now()
);

-- ─── Categories ──────────────────────────────────────────────────────────────
create table if not exists categories (
  id           uuid primary key default gen_random_uuid(),
  workspace_id text not null default 'default',
  name         text not null,
  color        text default 'bg-blue-500',
  description  text,
  created_at   timestamptz default now()
);

-- ─── Projects ────────────────────────────────────────────────────────────────
create table if not exists projects (
  id           uuid primary key default gen_random_uuid(),
  workspace_id text not null default 'default',
  category_id  uuid references categories(id) on delete set null,
  name         text not null,
  description  text,
  color        text default 'bg-blue-500',
  status       text default 'active' check (status in ('active', 'completed', 'on-hold')),
  created_at   timestamptz default now()
);

-- Add project FK on meetings now that projects table exists
alter table meetings
  add column if not exists project_id uuid references projects(id) on delete set null;

-- ─── Meeting Rules (auto-assignment) ─────────────────────────────────────────
create table if not exists meeting_rules (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  workspace_id text not null,
  name_pattern text not null,   -- exact match against meeting title (case-insensitive)
  project_id   uuid references projects(id) on delete cascade,
  created_at   timestamptz default now(),
  unique(user_id, workspace_id, name_pattern)
);

-- ─── Tasks ───────────────────────────────────────────────────────────────────
create table if not exists tasks (
  id                 uuid primary key default gen_random_uuid(),
  user_id            text not null,
  workspace_id       text default 'default',
  meeting_id         text,
  title              text not null,
  description        text,
  assigned_by_name   text,
  assigned_by_avatar text,
  assignee_name      text,
  assignee_avatar    text,
  due_date           text,
  priority           text default 'medium' check (priority in ('low', 'medium', 'high')),
  status             text default 'not-started'
    check (status in ('backlog', 'not-started', 'in-progress', 'completed')),
  category           text,
  project            text,
  created_at         timestamptz default now(),
  updated_at         timestamptz default now()
);

-- ─── Meeting Activity ─────────────────────────────────────────────────────────
create table if not exists meeting_activity (
  id          uuid primary key default gen_random_uuid(),
  meeting_id  text not null,
  user_id     text not null,
  user_name   text not null,
  user_avatar text,
  type        text not null check (type in ('question', 'note', 'file')),
  content     text not null,
  file_url    text,
  file_name   text,
  created_at  timestamptz default now()
);

create table if not exists meeting_activity_reactions (
  id          uuid primary key default gen_random_uuid(),
  activity_id uuid references meeting_activity(id) on delete cascade,
  user_id     text not null,
  emoji       text not null,
  unique(activity_id, user_id, emoji)
);

-- ─── Workspace Members & Groups ───────────────────────────────────────────────
create table if not exists workspace_members (
  id           uuid primary key default gen_random_uuid(),
  workspace_id text not null default 'default',
  user_id      text,
  name         text not null,
  email        text not null,
  avatar       text,
  status       text default 'pending' check (status in ('active', 'inactive', 'pending')),
  joined_at    timestamptz default now()
);

create table if not exists workspace_groups (
  id           uuid primary key default gen_random_uuid(),
  workspace_id text not null default 'default',
  name         text not null,
  color        text default 'bg-blue-500',
  description  text,
  created_at   timestamptz default now()
);

create table if not exists workspace_member_groups (
  member_id uuid references workspace_members(id) on delete cascade,
  group_id  uuid references workspace_groups(id) on delete cascade,
  primary key (member_id, group_id)
);

-- ─── Notes & Quick Copy ───────────────────────────────────────────────────────
create table if not exists notes (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  workspace_id text not null,
  meeting_id   text,          -- null = workspace note; set = attached to a meeting
  type         text not null default 'note' check (type in ('note', 'quick-copy')),
  title        text not null,
  content      text not null default '',
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);

create index if not exists notes_workspace_idx on notes(workspace_id, type);
create index if not exists notes_user_idx      on notes(user_id);

-- ─── RLS (permissive — tighten before production) ────────────────────────────
-- All tables use open policies matching the rest of the app's current config.
-- When you add real auth enforcement, replace `using (true)` with
-- `using (user_id = auth.uid()::text)` per table.

alter table workspaces              enable row level security;
alter table meetings                enable row level security;
alter table categories              enable row level security;
alter table projects                enable row level security;
alter table meeting_rules           enable row level security;
alter table tasks                   enable row level security;
alter table meeting_activity        enable row level security;
alter table meeting_activity_reactions enable row level security;
alter table workspace_members       enable row level security;
alter table workspace_groups        enable row level security;
alter table workspace_member_groups enable row level security;
alter table notes                   enable row level security;

create policy "open_workspaces"                  on workspaces                  for all using (true) with check (true);
create policy "open_meetings"                    on meetings                    for all using (true) with check (true);
create policy "open_categories"                  on categories                  for all using (true) with check (true);
create policy "open_projects"                    on projects                    for all using (true) with check (true);
create policy "open_meeting_rules"               on meeting_rules               for all using (true) with check (true);
create policy "open_tasks"                       on tasks                       for all using (true) with check (true);
create policy "open_meeting_activity"            on meeting_activity            for all using (true) with check (true);
create policy "open_meeting_activity_reactions"  on meeting_activity_reactions  for all using (true) with check (true);
create policy "open_workspace_members"           on workspace_members           for all using (true) with check (true);
create policy "open_workspace_groups"            on workspace_groups            for all using (true) with check (true);
create policy "open_workspace_member_groups"     on workspace_member_groups     for all using (true) with check (true);
create policy "open_notes"                       on notes                       for all using (true) with check (true);

-- ─── Storage ──────────────────────────────────────────────────────────────────
-- Manually create a bucket named "meeting-files" in:
--   Supabase Dashboard → Storage → New bucket → name: meeting-files → Public: off
--
-- Then add these storage policies:
--
-- create policy "upload_meeting_files"
--   on storage.objects for insert
--   with check (bucket_id = 'meeting-files');
--
-- create policy "read_meeting_files"
--   on storage.objects for select
--   using (bucket_id = 'meeting-files');
