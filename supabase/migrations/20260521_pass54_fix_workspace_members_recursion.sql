-- =============================================================================
-- Pass 54: Fix infinite recursion in workspace_members RLS
-- =============================================================================
-- Problem:
--   The Pass 53 "workspace_members: co-member read" policy queries
--   workspace_members from inside a policy on workspace_members itself:
--
--     using (
--       workspace_id in (
--         select workspace_id from workspace_members
--         where user_id = auth.jwt() ->> 'sub' and status = 'active'
--       )
--     )
--
--   Postgres re-evaluates the policy on the inner SELECT → infinite recursion.
--   Symptom: 500s on workspace_members + every table that joins to it
--   (workspace_activity, workspace_member_groups, tasks via project_members, etc.)
--   Users with empty localStorage cache (fresh browser) see "no tasks at all."
--
-- Fix:
--   1. SECURITY DEFINER helper function `is_workspace_co_member(ws_id, user_id)`
--      runs as the function owner, bypassing RLS on the inner workspace_members
--      lookup. Same pattern Pass 40b used for task_assignees.
--   2. Drop the recursive policy.
--   3. Re-create co-member read using the helper — no recursion.
-- =============================================================================

-- ─── 1. Helper function ──────────────────────────────────────────────────────
-- Returns true iff `check_user_id` is an active member of `ws_id`.
-- SECURITY DEFINER means the function executes with the privileges of its
-- owner (postgres), so the SELECT bypasses RLS on workspace_members.
-- stable + parallel safe so PostgREST / planner can cache per-row.
--
-- TYPE NOTE: `workspace_members.workspace_id` is TEXT (not uuid) so that
-- legacy non-uuid workspace identifiers (e.g. 'ws-1775318102168') still fit.
-- `workspaces.id` is UUID. The function takes TEXT to match the member-table
-- column we compare against. The outer policy passes `workspace_members.workspace_id`
-- (text) into ws_id directly — no cast needed.

drop function if exists public.is_workspace_co_member(uuid, text);
drop function if exists public.is_workspace_co_member(text, text);

create or replace function public.is_workspace_co_member(
  ws_id text,
  check_user_id text
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = ws_id
      and user_id      = check_user_id
      and status       = 'active'
  );
$$;

-- Lock down EXECUTE: authenticated + anon clients only call this through
-- policies; revoke PUBLIC just to be tidy.
revoke all on function public.is_workspace_co_member(text, text) from public;
grant execute on function public.is_workspace_co_member(text, text) to anon, authenticated, service_role;

-- ─── 2. Drop the recursive policy ────────────────────────────────────────────

drop policy if exists "workspace_members: co-member read" on public.workspace_members;

-- ─── 3. Recreate using the helper (no recursion) ─────────────────────────────

create policy "workspace_members: co-member read"
  on public.workspace_members
  for select
  using ( public.is_workspace_co_member(workspace_id, auth.jwt() ->> 'sub') );

-- ─── 4. Sanity comment ───────────────────────────────────────────────────────
-- The self-read policy from Pass 53 is unchanged and still applies:
--   "workspace_members: self read"  using (user_id = auth.jwt() ->> 'sub')
-- The original owner-scoped policy from Pass 36 is also unchanged.
-- Three SELECT policies are additive — a row is visible if ANY policy passes.
