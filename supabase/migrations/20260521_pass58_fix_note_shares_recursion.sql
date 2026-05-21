-- =============================================================================
-- Pass 58: Fix note_shares recursion
-- =============================================================================
-- Problem:
--   note_shares owner-manage policy queried notes directly, while notes shared
--   read queries note_shares. That creates a recursive policy cycle.
--
-- Fix:
--   Move the note ownership lookup into a SECURITY DEFINER helper so the
--   policy no longer re-enters notes RLS while evaluating note_shares.
-- =============================================================================

-- ─── 1. Helper function ──────────────────────────────────────────────────────
-- Returns true iff `check_user_id` owns `check_note_id`.
-- note_shares.note_id is uuid and notes.user_id is text(clerk_id).

drop function if exists public.is_note_owner(uuid, text);
drop function if exists public.is_note_owner(text, text);

create or replace function public.is_note_owner(
  check_note_id uuid,
  check_user_id text
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.notes
    where id = check_note_id
      and user_id = check_user_id
  );
$$;

revoke all on function public.is_note_owner(uuid, text) from public;
grant execute on function public.is_note_owner(uuid, text) to anon, authenticated, service_role;

-- ─── 2. Replace recursive policy ────────────────────────────────────────────

drop policy if exists "note_shares: owner manage" on public.note_shares;

create policy "note_shares: owner manage"
  on public.note_shares
  for all
  using ( public.is_note_owner(note_id, auth.jwt() ->> 'sub') )
  with check ( public.is_note_owner(note_id, auth.jwt() ->> 'sub') );
