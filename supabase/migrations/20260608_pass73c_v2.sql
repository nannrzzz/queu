-- =============================================================================
-- Pass 73c v2 — meetings.workspace_id NOT NULL (no FK).
--
-- Replaces 20260529_pass73c which failed because:
--   1. Postgres won't implicitly cast TEXT → UUID for a foreign key.
--   2. The wider Queu schema treats workspace_id as TEXT throughout
--      (projects.workspace_id, tasks.workspace_id, workspace_members.workspace_id,
--      etc.). Adding a UUID FK only on meetings would be an inconsistency.
--   3. Existing RLS helper public.is_workspace_admin_or_owner(text, text) takes
--      TEXT. Changing the column type would break or require recasting every
--      RLS policy that calls it.
--
-- This version sticks to the actual goal: enforce NOT NULL so we can drop the
-- defensive "workspace_id IS NULL" project-join fallbacks. Cascade-delete on
-- workspace removal is already handled in application code.
--
-- Steps:
--   1. Pre-flight: zero NULL workspace_ids (defensive — should already be true
--      after the repair migration).
--   2. SET NOT NULL.
--   3. Drop the now-unreachable workspace_id-IS-NULL fallback branches from
--      the Pass 73 admin RLS policies.
--
-- Idempotent. Safe to re-run.
--
-- Ran in production: 2026-06-08 (confirmed clean — remaining_nulls = 0).
-- =============================================================================

-- ─── 1. Pre-flight: zero orphans? ───────────────────────────────────────────
do $$
declare
  orphan_count int;
begin
  select count(*) into orphan_count from public.meetings where workspace_id is null;
  if orphan_count > 0 then
    raise exception
      'Pass 73c v2 blocked: % meeting row(s) still have workspace_id IS NULL. '
      'Run the repair migration first.', orphan_count;
  end if;
end$$;

-- ─── 2. NOT NULL ────────────────────────────────────────────────────────────
alter table public.meetings
  alter column workspace_id set not null;

-- ─── 3. Simplify the Pass 73 admin RLS policies ─────────────────────────────
-- The `workspace_id is null` defensive branches are no longer reachable.
-- Recreate without them.

drop policy if exists "meetings: admin/owner read" on public.meetings;
create policy "meetings: admin/owner read"
  on public.meetings
  for select
  using (
    public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
  );

drop policy if exists "meetings: admin/owner full access" on public.meetings;
create policy "meetings: admin/owner full access"
  on public.meetings
  for all
  using (
    public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
  )
  with check (
    public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
  );
