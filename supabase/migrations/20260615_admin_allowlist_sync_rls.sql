-- Quinn Q-20260615-001: sync public.admins to ADMIN_USER_IDS + close the
-- world-readable admin-email leak and remove the stale orphaned admin row.
-- Root cause: 20260406_pass16_feedback_admin.sql seeded admins with a stale
-- Clerk id and a `using (true)` public read policy. The real admin allowlist
-- is shared/admins.ts. Idempotent / safe to re-run.

begin;

-- 1. Remove any row that is NOT a current admin. This drops the stale orphaned
--    id that retained RLS write privileges on feature_flags / user_flags.
delete from public.admins
where user_id not in (
  'user_3C5INNVjByhoPpuBYPqUnrbssxt',  -- Jared Nolan
  'user_3C5QVIsAj6AcW4PY5ZOwCBIgSBY'   -- Zachary Arrington
);

-- 2. Ensure both current admins exist. Email left NULL on purpose: the table is
--    now purely an RLS allowlist; admin emails come from Clerk server-side.
insert into public.admins (user_id, email) values
  ('user_3C5INNVjByhoPpuBYPqUnrbssxt', null),
  ('user_3C5QVIsAj6AcW4PY5ZOwCBIgSBY', null)
on conflict (user_id) do nothing;

-- 3. Replace the world-readable read policy with self-read only. The client
--    admin check uses ADMIN_USER_IDS (a client constant), NOT this table, so
--    self-read is sufficient and closes the email-enumeration leak. (Gating
--    read by a subquery on admins itself would cause RLS recursion, so self-read
--    is also the recursion-safe choice.)
drop policy if exists "admins: public read" on public.admins;
create policy "admins: self read"
  on public.admins for select
  using (auth.uid()::text = user_id);

commit;
