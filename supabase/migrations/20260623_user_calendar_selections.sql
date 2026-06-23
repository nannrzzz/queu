-- Persist per-user selected Google Calendar IDs server-side.
-- Root cause of the "calendar uncheck doesn't stick" bug: selections lived in
-- localStorage only, and sign-out's clearPersistedClientState() wiped them.
-- Clerk user IDs are text (e.g. "user_3C5..."), NOT uuid.

create table if not exists public.user_calendar_selections (
  user_id      text        primary key,
  calendar_ids jsonb       not null default '[]'::jsonb,
  updated_at   timestamptz not null default now()
);

alter table public.user_calendar_selections enable row level security;

create policy "Users can read own calendar selections"
  on public.user_calendar_selections for select
  using (user_id = (auth.jwt() ->> 'sub'));

create policy "Users can insert own calendar selections"
  on public.user_calendar_selections for insert
  with check (user_id = (auth.jwt() ->> 'sub'));

create policy "Users can update own calendar selections"
  on public.user_calendar_selections for update
  using (user_id = (auth.jwt() ->> 'sub'));
