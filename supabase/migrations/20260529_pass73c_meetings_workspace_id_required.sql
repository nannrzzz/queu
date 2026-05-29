-- =============================================================================
-- Pass 73c: meetings.workspace_id NOT NULL + FK + RLS simplification
-- =============================================================================
-- Promised in the Pass 73 migration ("until Pass 73c enforces NOT NULL + FK")
-- and in server/routes/meetings.ts comments. 6 days late. Quinn audit
-- Q-20260528-003 (3rd audit running).
--
-- Steps:
--   1. Backfill: every meeting with a NULL workspace_id but a non-null
--      project_id gets workspace_id := projects.workspace_id.
--      (If a meeting has neither project_id nor workspace_id, it's
--      orphaned and we can't safely repair it — left alone for manual
--      cleanup. Should be vanishingly rare; the trigger from Pass 62
--      has been backfilling on insert since then.)
--   2. Enforce NOT NULL.
--   3. Add FK to workspaces(id) ON DELETE CASCADE.
--   4. Recreate the Pass 73 admin SELECT + ALL policies WITHOUT the
--      `workspace_id is null` project-join fallback (no longer reachable).
--
-- Idempotent: ALTER TABLE … ADD CONSTRAINT … IF NOT EXISTS, DROP POLICY IF
-- EXISTS, etc. Safe to re-run.
-- =============================================================================

-- ─── 1. Backfill ────────────────────────────────────────────────────────────
update public.meetings m
   set workspace_id = p.workspace_id
  from public.projects p
 where m.workspace_id is null
   and m.project_id is not null
   and p.id = m.project_id
   and p.workspace_id is not null;

-- Hard-fail if there are still orphans so this migration cannot pass silently.
do $$
declare
  orphan_count int;
begin
  select count(*) into orphan_count
    from public.meetings
   where workspace_id is null;
  if orphan_count > 0 then
    raise exception
      'Pass 73c blocked: % meeting row(s) still have workspace_id IS NULL '
      'after backfill. Inspect manually before re-running this migration.',
      orphan_count;
  end if;
end$$;

-- ─── 2. NOT NULL ────────────────────────────────────────────────────────────
alter table public.meetings
  alter column workspace_id set not null;

-- ─── 3. FK to workspaces(id) ────────────────────────────────────────────────
-- meetings.workspace_id is TEXT (Pass 62 schema). workspaces.id is UUID,
-- which Postgres can implicitly cast TEXT to. We cast on the constraint
-- to be safe.
do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'meetings_workspace_id_fkey'
       and conrelid = 'public.meetings'::regclass
  ) then
    alter table public.meetings
      add constraint meetings_workspace_id_fkey
      foreign key (workspace_id)
      references public.workspaces(id)
      on delete cascade;
  end if;
end$$;

-- ─── 4. Simplify Pass 73 admin policies ─────────────────────────────────────
-- The `workspace_id is null` branches were a defensive fallback. Now that
-- the column is NOT NULL, drop them. Keeps the policies smaller and faster.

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
