-- =============================================================================
-- 2026-07-15 — Quinn batch: RLS scoping + Clerk-safe policies (Q-002/003/005)
-- =============================================================================
-- Three cross-table RLS gaps, each fixed with a SECURITY DEFINER helper, and all
-- moved off the auth.uid()::text Clerk pattern (auth.uid() casts the JWT sub to
-- uuid and THROWS for Clerk ids like user_3C5...) → auth.jwt() ->> 'sub'.
--
--   Q-20260714-002  note_shares: INSERT verified note ownership but NOT that
--                   shared_with_id belongs to the note's workspace → a note owner
--                   could share to a member/group id from ANOTHER workspace
--                   (silent cross-workspace note leak).
--   Q-20260714-003  meeting_activity: INSERT only checked user_id=self, not that
--                   the caller can access the target meeting. The client supplies
--                   BOTH meeting_id AND workspace_id, so the gate must key off the
--                   server-side meetings row (owner or workspace member), never the
--                   client payload.
--   Q-20260714-005  feedback admin read/update depended on `select user_id from
--                   admins`, which only worked by coincidence after the admins
--                   table was locked to self-read → replace with a SECURITY DEFINER
--                   is_admin() helper that reads admins as owner (bypassing RLS).
--
-- No application code change. Legit client inserts still satisfy the tightened
-- checks, so this is safe to apply any time (no deploy-order dependency).
-- Idempotent and safe to re-run.
-- =============================================================================

-- ─── Helpers ─────────────────────────────────────────────────────────────────

-- Q-002: is a note-share target (member/group id) in the SAME workspace as the note?
create or replace function public.note_share_target_in_same_workspace(
  p_note_id uuid, p_shared_type text, p_shared_with_id text
) returns boolean
language sql stable security definer set search_path = public
as $$
  select case p_shared_type
    when 'member' then exists (
      select 1 from public.notes n
      join public.workspace_members m on m.workspace_id = n.workspace_id
      where n.id = p_note_id and m.id::text = p_shared_with_id
    )
    when 'group' then exists (
      select 1 from public.notes n
      join public.workspace_groups g on g.workspace_id = n.workspace_id
      where n.id = p_note_id and g.id::text = p_shared_with_id
    )
    else false
  end;
$$;
revoke all on function public.note_share_target_in_same_workspace(uuid, text, text) from public;
grant execute on function public.note_share_target_in_same_workspace(uuid, text, text) to anon, authenticated, service_role;

-- Q-003: may this user write activity for this meeting? (owns it, OR is a member
-- of the meeting's workspace — derived from the server-side meetings row).
-- meetings.id is TEXT (Google Calendar event ids), matching meeting_activity.meeting_id.
create or replace function public.can_write_meeting_activity(
  p_meeting_id text, p_user_id text
) returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.meetings m
    where m.id = p_meeting_id
      and (
        m.user_id = p_user_id
        or (m.workspace_id is not null
            and public.is_workspace_member_any_role(m.workspace_id, p_user_id))
      )
  );
$$;
revoke all on function public.can_write_meeting_activity(text, text) from public;
grant execute on function public.can_write_meeting_activity(text, text) to anon, authenticated, service_role;

-- Q-005: is this user an admin? Reads admins as function owner (bypasses admins RLS).
create or replace function public.is_admin(p_user_id text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = p_user_id);
$$;
revoke all on function public.is_admin(text) from public;
grant execute on function public.is_admin(text) to anon, authenticated, service_role;

-- ─── Q-002: note_shares — add same-workspace target check to the write path ───
alter table public.note_shares enable row level security;
drop policy if exists "note_shares: owner manage" on public.note_shares;
create policy "note_shares: owner manage"
  on public.note_shares
  for all
  using ( public.is_note_owner(note_id, auth.jwt() ->> 'sub') )
  with check (
    public.is_note_owner(note_id, auth.jwt() ->> 'sub')
    and public.note_share_target_in_same_workspace(note_id, shared_type, shared_with_id)
  );

-- ─── Q-003: meeting_activity — Clerk-safe policies + meeting-access gate on INSERT
alter table public.meeting_activity enable row level security;

drop policy if exists "meeting_activity: owner can read their meetings" on public.meeting_activity;
create policy "meeting_activity: owner can read their meetings"
  on public.meeting_activity for select
  using ( meeting_id in (select id from public.meetings where user_id = auth.jwt() ->> 'sub') );

drop policy if exists "meeting_activity: owner can insert" on public.meeting_activity;
create policy "meeting_activity: owner can insert"
  on public.meeting_activity for insert
  with check (
    user_id = auth.jwt() ->> 'sub'
    and public.can_write_meeting_activity(meeting_id, auth.jwt() ->> 'sub')
  );

drop policy if exists "meeting_activity: owner can delete own items" on public.meeting_activity;
create policy "meeting_activity: owner can delete own items"
  on public.meeting_activity for delete
  using ( user_id = auth.jwt() ->> 'sub' );

-- ─── Q-005: feedback — Clerk-safe + is_admin() helper ─────────────────────────
alter table public.feedback enable row level security;

drop policy if exists "feedback: users can submit" on public.feedback;
create policy "feedback: users can submit"
  on public.feedback for insert
  with check ( user_id = auth.jwt() ->> 'sub' );

drop policy if exists "feedback: users can read own" on public.feedback;
create policy "feedback: users can read own"
  on public.feedback for select
  using ( user_id = auth.jwt() ->> 'sub' );

drop policy if exists "feedback: admins can read all" on public.feedback;
create policy "feedback: admins can read all"
  on public.feedback for select
  using ( public.is_admin(auth.jwt() ->> 'sub') );

drop policy if exists "feedback: admins can update status" on public.feedback;
create policy "feedback: admins can update status"
  on public.feedback for update
  using ( public.is_admin(auth.jwt() ->> 'sub') );

-- ─── Verify ───────────────────────────────────────────────────────────────────
--   select policyname, cmd, qual, with_check from pg_policies
--   where schemaname='public' and tablename in ('note_shares','meeting_activity','feedback')
--   order by tablename, cmd;
-- Expect: NO auth.uid() anywhere; note_shares write-check calls
-- note_share_target_in_same_workspace; meeting_activity insert calls
-- can_write_meeting_activity; feedback admin policies call is_admin.
--
-- Smoke (should all behave):
--   - Own-workspace note share still inserts; a share targeting another
--     workspace's member/group id now fails the with_check.
--   - Prep note/question on a meeting in your workspace still inserts; an
--     insert with a meeting_id you can't access fails.
--   - Admin sees feedback list; non-admin sees only their own submissions.
