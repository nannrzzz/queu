-- Migration: create (or fix) user_changelog_seen with text user_id
-- Reason: Clerk user IDs are strings (e.g. "user_3C5INNVjByho..."), not UUIDs.
-- A uuid column causes error 22P02 on every upsert.

-- Drop and recreate if it already exists with the wrong type.
-- Safe to run idempotently; the table has no foreign-key dependents.

drop table if exists public.user_changelog_seen;

create table public.user_changelog_seen (
  user_id          text        primary key,
  last_seen_version text       not null,
  updated_at       timestamptz not null default now()
);

-- RLS
alter table public.user_changelog_seen enable row level security;

create policy "Users can read own changelog_seen"
  on public.user_changelog_seen for select
  using (user_id = (auth.jwt() ->> 'sub'));

create policy "Users can upsert own changelog_seen"
  on public.user_changelog_seen for insert
  with check (user_id = (auth.jwt() ->> 'sub'));

create policy "Users can update own changelog_seen"
  on public.user_changelog_seen for update
  using (user_id = (auth.jwt() ->> 'sub'));
