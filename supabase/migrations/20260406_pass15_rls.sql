-- =============================================================================
-- Pass 15 — Row Level Security
-- =============================================================================
-- How it works:
--   - Frontend uses the anon key → goes through RLS → can only see own rows
--   - Server routes use the service key → bypasses RLS → full access (correct)
--   - auth.uid() returns the Clerk user ID via Clerk JWT template
--
-- REQUIRED SETUP IN CLERK (one-time, before running this migration):
--   1. Go to Clerk Dashboard → JWT Templates → New template → Supabase
--   2. Name it "supabase"
--   3. The default claims are fine — Clerk pre-fills role, sub (user ID), etc.
--   4. Copy the Signing Key shown — paste it into:
--      Supabase Dashboard → Project Settings → Auth → JWT Secret
--   This makes auth.uid()::text == the Clerk user ID in every RLS policy.
--
-- Run this in Supabase → SQL Editor → Run
-- Safe to run multiple times (drops old open policies first).
-- =============================================================================

-- ─── Helper: drop open policies from Pass 0 ──────────────────────────────────

drop policy if exists "open_workspaces"                  on workspaces;
drop policy if exists "open_meetings"                    on meetings;
drop policy if exists "open_categories"                  on categories;
drop policy if exists "open_projects"                    on projects;
drop policy if exists "open_meeting_rules"               on meeting_rules;
drop policy if exists "open_tasks"                       on tasks;
drop policy if exists "open_meeting_activity"            on meeting_activity;
drop policy if exists "open_meeting_activity_reactions"  on meeting_activity_reactions;
drop policy if exists "open_workspace_members"           on workspace_members;
drop policy if exists "open_workspace_groups"            on workspace_groups;
drop policy if exists "open_workspace_member_groups"     on workspace_member_groups;
drop policy if exists "open_notes"                       on notes;

-- Also drop any old-style policies from 001_initial_schema.sql
drop policy if exists "Users own their workspaces"  on workspaces;
drop policy if exists "Users own their meetings"    on meetings;
drop policy if exists "Users own their tasks"       on tasks;
drop policy if exists "Users own their activity"    on meeting_activity;

-- ─── Enable RLS on newer tables (safe if already enabled) ────────────────────

alter table user_integrations  enable row level security;
alter table meeting_debrief    enable row level security;
alter table brain_dump_sessions enable row level security;
alter table brain_dump_items    enable row level security;
alter table feature_flags       enable row level security;
alter table user_flags          enable row level security;

-- ─── workspaces ──────────────────────────────────────────────────────────────
-- Owner can do everything with their workspaces

create policy "workspaces: owner full access"
  on workspaces for all
  using  (owner_id = auth.uid()::text)
  with check (owner_id = auth.uid()::text);

-- ─── meetings ─────────────────────────────────────────────────────────────────
-- Users see only their own meetings

create policy "meetings: owner full access"
  on meetings for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- ─── categories ───────────────────────────────────────────────────────────────
-- Categories are scoped to workspace_id (a text FK to workspace).
-- Users can access categories in any workspace they own.

create policy "categories: workspace owner access"
  on categories for all
  using (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  )
  with check (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  );

-- ─── projects ─────────────────────────────────────────────────────────────────

create policy "projects: workspace owner access"
  on projects for all
  using (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  )
  with check (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  );

-- ─── meeting_rules ────────────────────────────────────────────────────────────

create policy "meeting_rules: owner full access"
  on meeting_rules for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- ─── tasks ────────────────────────────────────────────────────────────────────

create policy "tasks: owner full access"
  on tasks for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- ─── meeting_activity ─────────────────────────────────────────────────────────
-- A user can see activity for any meeting they own.
-- They can insert activity with their own user_id.

create policy "meeting_activity: owner can read their meetings"
  on meeting_activity for select
  using (
    meeting_id in (
      select id from meetings where user_id = auth.uid()::text
    )
  );

create policy "meeting_activity: owner can insert"
  on meeting_activity for insert
  with check (user_id = auth.uid()::text);

create policy "meeting_activity: owner can delete own items"
  on meeting_activity for delete
  using (user_id = auth.uid()::text);

-- ─── meeting_activity_reactions ───────────────────────────────────────────────

create policy "reactions: can read on own meetings"
  on meeting_activity_reactions for select
  using (
    activity_id in (
      select ma.id from meeting_activity ma
      join meetings m on m.id = ma.meeting_id
      where m.user_id = auth.uid()::text
    )
  );

create policy "reactions: can insert own"
  on meeting_activity_reactions for insert
  with check (user_id = auth.uid()::text);

create policy "reactions: can delete own"
  on meeting_activity_reactions for delete
  using (user_id = auth.uid()::text);

-- ─── workspace_members ────────────────────────────────────────────────────────
-- Members belong to workspaces the user owns.

create policy "workspace_members: workspace owner access"
  on workspace_members for all
  using (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  )
  with check (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  );

-- ─── workspace_groups ─────────────────────────────────────────────────────────

create policy "workspace_groups: workspace owner access"
  on workspace_groups for all
  using (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  )
  with check (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  );

-- ─── workspace_member_groups ──────────────────────────────────────────────────
-- Junction table — access if the member belongs to an owned workspace.

create policy "workspace_member_groups: workspace owner access"
  on workspace_member_groups for all
  using (
    member_id in (
      select wm.id from workspace_members wm
      join workspaces w on w.id::text = wm.workspace_id
      where w.owner_id = auth.uid()::text
    )
  )
  with check (
    member_id in (
      select wm.id from workspace_members wm
      join workspaces w on w.id::text = wm.workspace_id
      where w.owner_id = auth.uid()::text
    )
  );

-- ─── notes ────────────────────────────────────────────────────────────────────

create policy "notes: owner full access"
  on notes for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- ─── user_integrations ────────────────────────────────────────────────────────

create policy "user_integrations: owner full access"
  on user_integrations for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- ─── meeting_debrief ──────────────────────────────────────────────────────────

create policy "meeting_debrief: owner full access"
  on meeting_debrief for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- ─── brain_dump_sessions ──────────────────────────────────────────────────────

create policy "brain_dump_sessions: owner full access"
  on brain_dump_sessions for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- ─── brain_dump_items ─────────────────────────────────────────────────────────

create policy "brain_dump_items: owner full access"
  on brain_dump_items for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- ─── feature_flags ────────────────────────────────────────────────────────────
-- Everyone can read global feature flags (no user_id column).
-- Only service role (admin) can write — enforced by no write policy.

create policy "feature_flags: public read"
  on feature_flags for select
  using (true);

-- ─── user_flags ───────────────────────────────────────────────────────────────

create policy "user_flags: owner read"
  on user_flags for select
  using (user_id = auth.uid()::text);

-- ─── Storage: meeting-files bucket ───────────────────────────────────────────
-- Users can upload/read only files under their own user_id prefix.
-- Bucket must exist first (create in Supabase Dashboard → Storage).

drop policy if exists "upload_meeting_files" on storage.objects;
drop policy if exists "read_meeting_files"   on storage.objects;

create policy "storage: users upload own files"
  on storage.objects for insert
  with check (
    bucket_id = 'meeting-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage: users read own files"
  on storage.objects for select
  using (
    bucket_id = 'meeting-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage: users delete own files"
  on storage.objects for delete
  using (
    bucket_id = 'meeting-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
