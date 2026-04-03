-- Pass 5: Core Functionality
-- ⚠️  This migration replaces the initial schema tables (meetings, tasks, meeting_activity)
--     with a revised structure that matches the app code.
--     SAFE for dev environments. Run in Supabase Dashboard → SQL Editor.

-- Enable UUID extension (if not already)
create extension if not exists "uuid-ossp";

-- ─── Drop old tables that need schema changes ─────────────────────────────────
-- Dropping in reverse dependency order to avoid FK violations.
drop table if exists meeting_activity cascade;
drop table if exists tasks cascade;
drop table if exists meetings cascade;

-- ─── Meetings ────────────────────────────────────────────────────────────────
-- id is TEXT because Google Calendar event IDs are strings (e.g. "abc123_r20260403T190000")

create table meetings (
  id                  text primary key,
  user_id             text not null,
  title               text not null,
  date_label          text,
  time_label          text,
  raw_start           timestamptz,
  project             text,
  project_color       text,
  is_past             boolean default false,
  attendees           jsonb default '[]',
  additional_attendees integer,
  calendar_id         text,
  created_at          timestamptz default now(),
  updated_at          timestamptz default now()
);

-- ─── Tasks ───────────────────────────────────────────────────────────────────

create table tasks (
  id                  uuid primary key default gen_random_uuid(),
  user_id             text not null,
  workspace_id        text default 'default',
  meeting_id          text,                          -- soft ref to meetings.id (text)
  title               text not null,
  description         text,
  assigned_by_name    text,
  assigned_by_avatar  text,
  assignee_name       text,
  assignee_avatar     text,
  due_date            text,
  priority            text default 'medium' check (priority in ('low', 'medium', 'high')),
  status              text default 'not-started' check (status in ('not-started', 'in-progress', 'completed')),
  category            text,
  project             text,
  created_at          timestamptz default now(),
  updated_at          timestamptz default now()
);

-- ─── Meeting Activity ────────────────────────────────────────────────────────
-- meeting_id is TEXT (matches meetings.id which is a Google Calendar string ID)

create table meeting_activity (
  id          uuid primary key default gen_random_uuid(),
  meeting_id  text not null,                         -- matches meetings.id (text)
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

-- ─── Workspace Members & Groups ──────────────────────────────────────────────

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

-- ─── Categories & Projects ───────────────────────────────────────────────────

create table if not exists categories (
  id           uuid primary key default gen_random_uuid(),
  workspace_id text not null default 'default',
  name         text not null,
  color        text default 'bg-blue-500',
  description  text,
  created_at   timestamptz default now()
);

create table if not exists projects (
  id           uuid primary key default gen_random_uuid(),
  workspace_id text not null default 'default',
  category_id  uuid references categories(id),
  name         text not null,
  description  text,
  color        text default 'bg-blue-500',
  status       text default 'active' check (status in ('active', 'completed', 'on-hold')),
  created_at   timestamptz default now()
);

-- ─── Storage ─────────────────────────────────────────────────────────────────
-- Manually create a bucket named "meeting-files" in Supabase Dashboard → Storage.
-- Recommended RLS policies for the bucket:
--
-- create policy "Users can upload meeting files"
-- on storage.objects for insert
-- with check (bucket_id = 'meeting-files' AND auth.uid()::text = (storage.foldername(name))[1]);
--
-- create policy "Users can read meeting files"
-- on storage.objects for select
-- using (bucket_id = 'meeting-files');
