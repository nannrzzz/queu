-- ─── Migration 003: All missing tables ───────────────────────────────────────
-- Safe to run multiple times (all use IF NOT EXISTS / IF NOT EXISTS column)
-- Run this in the Supabase SQL editor

create extension if not exists "pgcrypto";

-- ─── Categories ──────────────────────────────────────────────────────────────
create table if not exists categories (
  id           uuid primary key default uuid_generate_v4(),
  workspace_id text not null,
  name         text not null,
  description  text,
  color        text not null default 'bg-blue-500',
  created_at   timestamptz default now()
);
alter table categories enable row level security;
drop policy if exists "Users own their categories" on categories;
create policy "Users own their categories"
  on categories for all
  using (
    workspace_id in (
      select id::text from workspaces
      where user_id = current_setting('app.user_id', true)
    )
  );

-- ─── Projects ────────────────────────────────────────────────────────────────
create table if not exists projects (
  id           uuid primary key default uuid_generate_v4(),
  workspace_id text not null,
  user_id      text not null,
  name         text not null,
  description  text,
  category_id  uuid references categories(id) on delete set null,
  color        text not null default 'bg-blue-500',
  status       text not null default 'active',
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);
alter table projects enable row level security;
drop policy if exists "Users own their projects" on projects;
create policy "Users own their projects"
  on projects for all
  using (user_id = current_setting('app.user_id', true));

-- ─── Meeting rules (auto-assign project by meeting name pattern) ──────────────
create table if not exists meeting_rules (
  id             uuid primary key default uuid_generate_v4(),
  user_id        text not null,
  workspace_id   text not null,
  name_pattern   text not null,
  project_id     uuid references projects(id) on delete cascade,
  created_at     timestamptz default now()
);
alter table meeting_rules enable row level security;
drop policy if exists "Users own their meeting rules" on meeting_rules;
create policy "Users own their meeting rules"
  on meeting_rules for all
  using (user_id = current_setting('app.user_id', true));

-- ─── Notes ───────────────────────────────────────────────────────────────────
create table if not exists notes (
  id           uuid primary key default uuid_generate_v4(),
  user_id      text not null,
  workspace_id text not null,
  type         text not null default 'note',
  title        text not null,
  content      text not null default '',
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);
alter table notes enable row level security;
drop policy if exists "Users own their notes" on notes;
create policy "Users own their notes"
  on notes for all
  using (user_id = current_setting('app.user_id', true));

-- ─── Brain dump sessions ──────────────────────────────────────────────────────
create table if not exists brain_dump_sessions (
  id           uuid primary key default uuid_generate_v4(),
  user_id      text not null,
  workspace_id text not null,
  transcript   text not null,
  status       text not null default 'pending',
  created_at   timestamptz default now()
);
alter table brain_dump_sessions enable row level security;
drop policy if exists "Users own their brain dump sessions" on brain_dump_sessions;
create policy "Users own their brain dump sessions"
  on brain_dump_sessions for all
  using (user_id = current_setting('app.user_id', true));

-- ─── Brain dump items ─────────────────────────────────────────────────────────
create table if not exists brain_dump_items (
  id           uuid primary key default uuid_generate_v4(),
  session_id   uuid references brain_dump_sessions(id) on delete cascade,
  user_id      text not null,
  workspace_id text not null,
  type         text not null default 'task',
  title        text not null,
  description  text,
  priority     text not null default 'medium',
  due_date     text,
  committed    boolean not null default false,
  created_at   timestamptz default now()
);
alter table brain_dump_items enable row level security;
drop policy if exists "Users own their brain dump items" on brain_dump_items;
create policy "Users own their brain dump items"
  on brain_dump_items for all
  using (user_id = current_setting('app.user_id', true));

-- ─── Workspace members ────────────────────────────────────────────────────────
create table if not exists workspace_members (
  id           uuid primary key default uuid_generate_v4(),
  workspace_id text not null,
  name         text not null,
  email        text,
  status       text not null default 'pending',
  created_at   timestamptz default now()
);
alter table workspace_members enable row level security;
drop policy if exists "Workspace members visible to workspace owner" on workspace_members;
create policy "Workspace members visible to workspace owner"
  on workspace_members for all
  using (
    workspace_id in (
      select id::text from workspaces
      where user_id = current_setting('app.user_id', true)
    )
  );

-- ─── Workspace groups ─────────────────────────────────────────────────────────
create table if not exists workspace_groups (
  id           uuid primary key default uuid_generate_v4(),
  workspace_id text not null,
  name         text not null,
  description  text,
  color        text not null default 'bg-blue-500',
  created_at   timestamptz default now()
);
alter table workspace_groups enable row level security;
drop policy if exists "Workspace groups visible to workspace owner" on workspace_groups;
create policy "Workspace groups visible to workspace owner"
  on workspace_groups for all
  using (
    workspace_id in (
      select id::text from workspaces
      where user_id = current_setting('app.user_id', true)
    )
  );

-- ─── Workspace member groups (join table) ─────────────────────────────────────
create table if not exists workspace_member_groups (
  id        uuid primary key default uuid_generate_v4(),
  member_id uuid references workspace_members(id) on delete cascade,
  group_id  uuid references workspace_groups(id) on delete cascade,
  unique(member_id, group_id)
);
alter table workspace_member_groups enable row level security;
drop policy if exists "Workspace member groups open" on workspace_member_groups;
create policy "Workspace member groups open"
  on workspace_member_groups for all
  using (true);

-- ─── Meeting activity reactions ───────────────────────────────────────────────
create table if not exists meeting_activity_reactions (
  id          uuid primary key default uuid_generate_v4(),
  activity_id uuid references meeting_activity(id) on delete cascade,
  user_id     text not null,
  emoji       text not null,
  created_at  timestamptz default now(),
  unique(activity_id, user_id, emoji)
);
alter table meeting_activity_reactions enable row level security;
drop policy if exists "Users own their reactions" on meeting_activity_reactions;
create policy "Users own their reactions"
  on meeting_activity_reactions for all
  using (user_id = current_setting('app.user_id', true));

-- ─── Feature flags ────────────────────────────────────────────────────────────
create table if not exists feature_flags (
  id         uuid primary key default uuid_generate_v4(),
  name       text unique not null,
  enabled    boolean not null default false,
  created_at timestamptz default now()
);
alter table feature_flags enable row level security;
drop policy if exists "Feature flags readable by all" on feature_flags;
create policy "Feature flags readable by all"
  on feature_flags for select
  using (true);
drop policy if exists "Admin can manage feature flags" on feature_flags;
create policy "Admin can manage feature flags"
  on feature_flags for all
  using (current_setting('app.user_id', true) is not null);

-- ─── User flags (per-user feature overrides) ──────────────────────────────────
create table if not exists user_flags (
  id         uuid primary key default uuid_generate_v4(),
  user_id    text not null,
  feature    text not null,
  enabled    boolean not null default false,
  unique(user_id, feature)
);
alter table user_flags enable row level security;
drop policy if exists "Users own their flags" on user_flags;
create policy "Users own their flags"
  on user_flags for all
  using (user_id = current_setting('app.user_id', true));

-- ─── Feedback ─────────────────────────────────────────────────────────────────
create table if not exists feedback (
  id          uuid primary key default uuid_generate_v4(),
  user_id     text not null,
  user_email  text,
  user_name   text,
  type        text not null default 'bug',
  title       text not null,
  description text,
  status      text not null default 'new',
  created_at  timestamptz default now()
);
alter table feedback enable row level security;
drop policy if exists "Users can submit feedback" on feedback;
create policy "Users can submit feedback"
  on feedback for insert
  with check (user_id = current_setting('app.user_id', true));
drop policy if exists "Users can read own feedback" on feedback;
create policy "Users can read own feedback"
  on feedback for select
  using (user_id = current_setting('app.user_id', true));

-- ─── Workspaces: add user_id if missing (live table may use user_id not owner_id) ──
alter table workspaces add column if not exists user_id text;
update workspaces set user_id = owner_id where user_id is null and owner_id is not null;

-- ─── Tasks: add user_id + updated_at if missing ───────────────────────────────
alter table tasks add column if not exists user_id text;
alter table tasks add column if not exists updated_at timestamptz default now();
alter table tasks add column if not exists assigned_by_name text;
alter table tasks add column if not exists assigned_by_avatar text;
update tasks set user_id = owner_id where user_id is null and owner_id is not null;

-- ─── Meetings: add user_id + updated_at if not already done ───────────────────
alter table meetings add column if not exists user_id text;
alter table meetings add column if not exists updated_at timestamptz default now();
alter table meetings add column if not exists raw_start text;
alter table meetings add column if not exists date_label text;
alter table meetings add column if not exists time_label text;
alter table meetings add column if not exists attendees jsonb;
alter table meetings add column if not exists additional_attendees int;
alter table meetings add column if not exists zoom_meeting_id text;
alter table meetings add column if not exists zoom_join_url text;
update meetings set user_id = owner_id where user_id is null and owner_id is not null;

-- Brain dump items: add status + category for Kanban column and category assignment
alter table brain_dump_items add column if not exists status text not null default 'not-started';
alter table brain_dump_items add column if not exists category text;
