-- Pass 40 — Smart Pre-Meeting Brief cache
-- Adds brief_data jsonb column on meetings for caching AI-generated dossier output.

alter table public.meetings
  add column if not exists brief_data jsonb,
  add column if not exists brief_generated_at timestamptz;

comment on column public.meetings.brief_data is
  'Cached AI-generated pre-meeting brief. Structure: { keyContext: string[], openLoops: string[], attendeeFocus: Array<{name: string, focus: string}>, suggestedAgenda: string[] }';

comment on column public.meetings.brief_generated_at is
  'When the cached brief was last generated. Used to invalidate stale briefs.';
