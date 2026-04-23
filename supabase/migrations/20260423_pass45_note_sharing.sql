-- =============================================================================
-- Pass 45: Note Sharing
-- =============================================================================
-- Adds visibility + sharing to notes.
--
-- visibility options:
--   'private'  → only the creator sees it (default, existing behavior)
--   'workspace' → all workspace members can see it (read-only for non-owners)
--   'shared'   → specific members and/or groups defined in note_shares
--
-- note_shares: junction table — one row per shared member or group
--   shared_type: 'member' | 'group'
--   shared_with_id: workspace_members.id OR workspace_groups.id (text to handle both)
-- =============================================================================

-- ─── 1. Add visibility column to notes ───────────────────────────────────────

alter table notes
  add column if not exists visibility text
    not null default 'private'
    check (visibility in ('private', 'workspace', 'shared'));

-- ─── 2. note_shares junction table ───────────────────────────────────────────

create table if not exists note_shares (
  id             uuid primary key default gen_random_uuid(),
  note_id        uuid not null references notes(id) on delete cascade,
  shared_type    text not null check (shared_type in ('member', 'group')),
  shared_with_id text not null,   -- workspace_members.id OR workspace_groups.id
  created_at     timestamptz not null default now(),
  unique(note_id, shared_with_id)
);

create index if not exists note_shares_note_idx on note_shares(note_id);
create index if not exists note_shares_with_idx on note_shares(shared_with_id);

alter table note_shares enable row level security;

-- Note owner can manage shares
create policy "note_shares: owner manage"
  on note_shares for all
  using (
    note_id in (
      select id from notes where user_id = auth.jwt() ->> 'sub'
    )
  )
  with check (
    note_id in (
      select id from notes where user_id = auth.jwt() ->> 'sub'
    )
  );

-- Shared recipients can read their share rows
create policy "note_shares: recipient read"
  on note_shares for select
  using (
    -- Shared directly with this user's member row
    shared_with_id in (
      select id::text from workspace_members
      where user_id = auth.jwt() ->> 'sub' and status = 'active'
    )
    or
    -- Shared with a group this user is in
    shared_with_id in (
      select wmg.group_id::text
      from workspace_member_groups wmg
      join workspace_members wm on wm.id = wmg.member_id
      where wm.user_id = auth.jwt() ->> 'sub' and wm.status = 'active'
    )
  );

-- ─── 3. Notes RLS — update to allow shared notes ──────────────────────────────
-- Drop the Pass 15 "open_notes" policy if still present, and the owner policy
drop policy if exists "open_notes"           on notes;
drop policy if exists "notes: owner full access" on notes;

-- Owner: full access
create policy "notes: owner full access"
  on notes for all
  using  (user_id = auth.jwt() ->> 'sub')
  with check (user_id = auth.jwt() ->> 'sub');

-- Workspace visibility: any active member of the workspace can read
create policy "notes: workspace read"
  on notes for select
  using (
    visibility = 'workspace'
    and workspace_id in (
      select workspace_id from workspace_members
      where user_id = auth.jwt() ->> 'sub' and status = 'active'
    )
  );

-- Shared visibility: recipient can read if they have a note_shares row
-- (note_shares policy ensures they can only see their own rows)
create policy "notes: shared read"
  on notes for select
  using (
    visibility = 'shared'
    and id in (
      select note_id from note_shares
      where
        shared_with_id in (
          select id::text from workspace_members
          where user_id = auth.jwt() ->> 'sub' and status = 'active'
        )
        or shared_with_id in (
          select wmg.group_id::text
          from workspace_member_groups wmg
          join workspace_members wm on wm.id = wmg.member_id
          where wm.user_id = auth.jwt() ->> 'sub' and wm.status = 'active'
        )
    )
  );
