-- Queu initial schema
-- Run this in the Supabase SQL editor

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- ─── Workspaces ─────────────────────────────────────────────────────────────
create table if not exists workspaces (
  id          uuid primary key default uuid_generate_v4(),
  owner_id    text not null,          -- Clerk user ID
  name        text not null,
  type        text not null default 'work',
  color       text not null default 'bg-blue-500',
  member_count int not null default 1,
  created_at  timestamptz default now()
);

alter table workspaces enable row level security;

create policy "Users own their workspaces"
  on workspaces for all
  using (owner_id = current_setting('app.user_id', true));

-- ─── Meetings ────────────────────────────────────────────────────────────────
create table if not exists meetings (
  id            uuid primary key default uuid_generate_v4(),
  workspace_id  uuid references workspaces(id) on delete cascade,
  owner_id      text not null,
  title         text not null,
  meeting_date  text not null,
  meeting_time  text not null,
  project       text not null default '',
  project_color text not null default 'bg-blue-500',
  is_past       boolean not null default false,
  created_at    timestamptz default now()
);

alter table meetings enable row level security;

create policy "Users own their meetings"
  on meetings for all
  using (owner_id = current_setting('app.user_id', true));

-- ─── Tasks ───────────────────────────────────────────────────────────────────
create table if not exists tasks (
  id              uuid primary key default uuid_generate_v4(),
  workspace_id    uuid references workspaces(id) on delete cascade,
  meeting_id      uuid references meetings(id) on delete set null,
  owner_id        text not null,
  title           text not null,
  description     text,
  assigned_by     text not null default 'You',
  assignee_name   text,
  assignee_avatar text,
  due_date        text not null default 'No due date',
  priority        text not null default 'medium',
  status          text not null default 'not-started',
  category        text,
  project         text,
  created_at      timestamptz default now()
);

alter table tasks enable row level security;

create policy "Users own their tasks"
  on tasks for all
  using (owner_id = current_setting('app.user_id', true));

-- ─── Meeting activity (pre-meeting notes/questions/files) ────────────────────
create table if not exists meeting_activity (
  id          uuid primary key default uuid_generate_v4(),
  meeting_id  uuid references meetings(id) on delete cascade,
  owner_id    text not null,
  type        text not null,   -- 'question' | 'note' | 'file'
  content     text not null,
  user_name   text not null,
  user_avatar text,
  created_at  timestamptz default now()
);

alter table meeting_activity enable row level security;

create policy "Users own their activity"
  on meeting_activity for all
  using (owner_id = current_setting('app.user_id', true));
