-- ─── Meetings table additions ─────────────────────────────────────────────────
-- Note: live table uses user_id (not owner_id) — matches store + server routes
alter table meetings add column if not exists description text;
alter table meetings add column if not exists google_event_id text;
alter table meetings add column if not exists google_event_link text;
alter table meetings add column if not exists duration_minutes int not null default 60;
alter table meetings add column if not exists updated_at timestamptz default now();
alter table meetings add column if not exists project_id text;

-- ─── Meeting Invites ──────────────────────────────────────────────────────────
create extension if not exists "pgcrypto";

create table if not exists meeting_invites (
  id            uuid primary key default uuid_generate_v4(),
  meeting_id    uuid references meetings(id) on delete cascade,
  invited_by    text not null,           -- Clerk user ID of sender
  email         text not null,
  name          text,
  status        text not null default 'pending',   -- pending | accepted | declined
  invite_token  text unique default encode(gen_random_bytes(24), 'hex'),
  is_queu_user  boolean not null default false,
  user_id       text,                    -- Clerk user ID if they signed up
  created_at    timestamptz default now()
);

alter table meeting_invites enable row level security;

create policy "Meeting owners can manage invites"
  on meeting_invites for all
  using (invited_by = current_setting('app.user_id', true));

create policy "Invitees can read their own invite"
  on meeting_invites for select
  using (email = current_setting('app.user_email', true));

-- Allow accepted invitees to see the meeting
create policy "Invitees with accepted invite can view meeting"
  on meetings for select
  using (
    id::text in (
      select meeting_id::text from meeting_invites
      where user_id = current_setting('app.user_id', true)
        and status = 'accepted'
    )
  );
