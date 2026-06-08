-- =============================================================================
-- Pass 73c REPAIR — assign workspace_id to the 242 orphan meetings.
-- =============================================================================
-- Context:
--   The 20260529_pass73c migration hard-failed with 232 (then 242) meeting
--   rows that had workspace_id IS NULL with no project_id we could backfill
--   from. They were ad-hoc meetings (Google Calendar syncs, ad-hoc Zoom IDs)
--   created before Pass 62 started auto-stamping workspace_id on insert.
--
-- Plan:
--   1. Delete the 1 test row (user_id = '1').
--   2. Re-run the project-join backfill with explicit ::text cast (catches the
--      10 "project_workspace_ok_but_missed" orphans that slipped past the
--      original migration's implicit cast).
--   3. Per-user manual assignment for the 231 ad-hoc orphans:
--        Jared (user_3C5INNVjByhoPpuBYPqUnrbssxt) → REPP
--          (1c4537d4-1a16-4e11-ad46-34b87916834e)
--        Trent (user_3CH8aQXQwUrXNtC0MTLQR7WJMSo) → Trent
--          (29130ac4-6edf-4d62-a90c-46e1bd31b6ee)
--        Zach  (user_3C5QVIsAj6AcW4PY5ZOwCBIgSBY) → GayBrigade
--          (6485c7df-1d0e-4d31-90c7-0618b0ec7c6f)
--        user_3BomSdEmKQKh8Z9ttCq6kcH5hIY → Test
--          (700a297e-c3af-4232-bdfb-3239c35e5044)
--        user_3CrQDFdrmg9kBrIpZ2e681dDBfM → BurleyCreative
--          (47718584-af4a-434f-b5ef-cb98b7cc1f64)
--        user_3CoG020Wvi4qWxeJ5EAQ7nBCbsr → Ed
--          (e6386d35-a454-4c87-b8d3-ae306e806025)
--   4. Verify zero orphans remain. RAISE EXCEPTION if any survive.
--
-- Run in a transaction. Idempotent (re-running is a no-op on a clean db).
--
-- Ran in production: 2026-06-08 (confirmed clean — 0 orphans remaining).
-- =============================================================================

begin;

-- ─── 1. Delete the test garbage row ─────────────────────────────────────────
delete from public.meetings
 where workspace_id is null
   and user_id = '1';

-- ─── 2. Re-run project-join backfill with explicit ::text cast ──────────────
update public.meetings m
   set workspace_id = p.workspace_id::text
  from public.projects p
 where m.workspace_id is null
   and m.project_id is not null
   and p.id::text = m.project_id::text
   and p.workspace_id is not null;

-- ─── 3. Per-user manual assignment of ad-hoc orphans ────────────────────────
update public.meetings set workspace_id = '1c4537d4-1a16-4e11-ad46-34b87916834e'
 where workspace_id is null and user_id = 'user_3C5INNVjByhoPpuBYPqUnrbssxt';   -- Jared → REPP

update public.meetings set workspace_id = '29130ac4-6edf-4d62-a90c-46e1bd31b6ee'
 where workspace_id is null and user_id = 'user_3CH8aQXQwUrXNtC0MTLQR7WJMSo';   -- Trent

update public.meetings set workspace_id = '6485c7df-1d0e-4d31-90c7-0618b0ec7c6f'
 where workspace_id is null and user_id = 'user_3C5QVIsAj6AcW4PY5ZOwCBIgSBY';   -- Zach → GayBrigade

update public.meetings set workspace_id = '700a297e-c3af-4232-bdfb-3239c35e5044'
 where workspace_id is null and user_id = 'user_3BomSdEmKQKh8Z9ttCq6kcH5hIY';   -- → Test

update public.meetings set workspace_id = '47718584-af4a-434f-b5ef-cb98b7cc1f64'
 where workspace_id is null and user_id = 'user_3CrQDFdrmg9kBrIpZ2e681dDBfM';   -- → BurleyCreative

update public.meetings set workspace_id = 'e6386d35-a454-4c87-b8d3-ae306e806025'
 where workspace_id is null and user_id = 'user_3CoG020Wvi4qWxeJ5EAQ7nBCbsr';   -- → Ed

-- ─── 4. Verify zero orphans remain ──────────────────────────────────────────
do $$
declare
  remaining int;
begin
  select count(*) into remaining from public.meetings where workspace_id is null;
  if remaining > 0 then
    raise exception
      'Repair incomplete: % meeting row(s) still have workspace_id IS NULL. '
      'Transaction rolled back. Inspect manually.', remaining;
  end if;
end$$;

commit;
