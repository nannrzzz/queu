-- Pass 10: Notes & Quick Copy
-- Run in Supabase Dashboard → SQL Editor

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
create index if not exists notes_user_idx on notes(user_id);
