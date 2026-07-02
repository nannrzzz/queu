-- Fathom ingestion: imported meeting debriefs + action-item suggestions (workspace-agnostic until reconciled)
create table if not exists public.fathom_imports (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  fathom_recording_id bigint,
  title text not null default 'Untitled meeting',
  summary_markdown text,
  transcript_text text,
  fathom_url text,
  meeting_url text,
  share_url text,
  recorded_at timestamptz,
  matched_meeting_id text references public.meetings(id) on delete set null,  -- meetings.id is text (Google Calendar event IDs)
  workspace_id uuid references public.workspaces(id) on delete set null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, fathom_recording_id)
);
create index if not exists fathom_imports_user_idx on public.fathom_imports(user_id);
create index if not exists fathom_imports_workspace_idx on public.fathom_imports(workspace_id);

create table if not exists public.fathom_action_suggestions (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.fathom_imports(id) on delete cascade,
  user_id text not null,
  title text not null,
  assignee_name text,
  playback_url text,
  source_timestamp text,
  completed boolean not null default false,
  status text not null default 'pending',
  accepted_task_id uuid references public.tasks(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists fathom_action_suggestions_import_idx on public.fathom_action_suggestions(import_id);
create index if not exists fathom_action_suggestions_user_idx on public.fathom_action_suggestions(user_id);

alter table public.fathom_imports enable row level security;
alter table public.fathom_action_suggestions enable row level security;
-- No public policies in this pass: writes are server-side via the service key (bypasses RLS).
-- Owner-SELECT policies come in 2b.2 when the client reads these.
