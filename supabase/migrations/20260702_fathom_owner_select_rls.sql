-- Fathom 2b.2 (slice D): owner-SELECT RLS on the Fathom tables.
--
-- Defense-in-depth. Reads/writes today all go through the Express server using
-- the Supabase SERVICE KEY, which bypasses RLS. These policies ensure that IF
-- the browser (anon key + Clerk JWT) ever reads these tables directly, it can
-- only see its own rows.
--
-- RLS is already ENABLED on both tables (20260701_fathom_ingestion.sql) with no
-- policies = default-deny. This adds owner-scoped SELECT only. Writes remain
-- service-key-only (no write policy = the browser cannot write these tables).
--
-- Mirrors the codebase owner-scoping pattern (see 20260406_pass15_rls.sql):
--   user_id = auth.uid()::text   -- auth.uid() resolves to the Clerk user id (JWT sub)
--
-- Applied MANUALLY in the Supabase SQL editor (this repo has no Supabase CLI).
-- Non-recursive (simple predicate, no cross-table subquery) — no SECURITY DEFINER
-- helper needed.

-- Idempotent enable (safe no-op if already enabled).
alter table public.fathom_imports enable row level security;
alter table public.fathom_action_suggestions enable row level security;

drop policy if exists "fathom_imports_select_own" on public.fathom_imports;
create policy "fathom_imports_select_own"
  on public.fathom_imports
  for select
  using (user_id = auth.uid()::text);

drop policy if exists "fathom_action_suggestions_select_own" on public.fathom_action_suggestions;
create policy "fathom_action_suggestions_select_own"
  on public.fathom_action_suggestions
  for select
  using (user_id = auth.uid()::text);

-- Verify (expect two rows, cmd = SELECT, no error):
--   select tablename, policyname, cmd
--   from pg_policies
--   where tablename in ('fathom_imports','fathom_action_suggestions')
--   order by tablename, policyname;
--
-- Rollback:
--   drop policy if exists "fathom_imports_select_own" on public.fathom_imports;
--   drop policy if exists "fathom_action_suggestions_select_own" on public.fathom_action_suggestions;
