-- Pass 8: Meeting auto-assignment rules
-- Run in Supabase Dashboard → SQL Editor

create table if not exists meeting_rules (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  workspace_id text not null,
  name_pattern text not null,   -- exact match against meeting title (case-insensitive)
  project_id   uuid references projects(id) on delete cascade,
  created_at   timestamptz default now(),
  unique(user_id, workspace_id, name_pattern)
);
