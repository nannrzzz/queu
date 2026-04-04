-- user_integrations: stores OAuth tokens for third-party services (Zoom, etc.)
create table if not exists user_integrations (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null,
  provider       text not null,
  access_token   text,
  refresh_token  text,
  expires_at     timestamptz,
  metadata       jsonb,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now(),
  unique(user_id, provider)
);

-- meeting_debrief: stores debrief content for each meeting
create table if not exists meeting_debrief (
  id             uuid primary key default gen_random_uuid(),
  meeting_id     text not null,
  user_id        text not null,
  workspace_id   text not null,
  entry_type     text not null check (entry_type in ('notes', 'topics', 'ai')),
  raw_input      text,
  topics         jsonb default '[]'::jsonb,
  broad_summary  text default '',
  open_loops     jsonb default '[]'::jsonb,
  action_items   jsonb default '[]'::jsonb,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now(),
  unique(meeting_id, user_id)
);

-- Add zoom fields to meetings table
alter table meetings add column if not exists zoom_meeting_id text;
alter table meetings add column if not exists zoom_join_url text;
