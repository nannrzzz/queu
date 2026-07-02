-- Hotfix 2026-07-02 — add missing meetings.location column
--
-- ROOT CAUSE: schema drift. The client has SELECTed `meetings.location` since
-- Pass 62 and the calendar sync UPSERT writes it (server/routes/calendar.ts:404),
-- but no migration ever created the column in prod. It stayed latent because,
-- for Google users, the mount effect ran a live Google sync instead of the
-- Supabase load. Commit #169 (show saved meetings on refresh) made
-- loadFromSupabase run on EVERY refresh, so the broken SELECT
--   ...,google_event_id,location,description,brief_data,brief_generated_at
-- now runs on load and PostgREST rejects the whole query:
--   400 { code: 42703, message: "column meetings.location does not exist" }
-- => meetings never load => "Can't load this" across every meeting view.
--
-- FIX: create the column (idempotent). Type `text` matches Google
-- event.location (string | null) and the client Row type in src/lib/database.ts.
-- Safe to run repeatedly; `if not exists` makes it a no-op if already present.

alter table public.meetings
  add column if not exists location text;

comment on column public.meetings.location is
  'Free-text meeting location / venue, mirrored from Google Calendar event.location. Added 2026-07-02 to repair schema drift (column was referenced in code but never migrated).';

-- Ensure PostgREST picks up the new column immediately (Supabase usually
-- auto-reloads on DDL, but force it so the API stops 400-ing right away).
notify pgrst, 'reload schema';
