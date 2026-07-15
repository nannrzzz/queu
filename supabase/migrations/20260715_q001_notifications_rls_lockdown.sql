-- =============================================================================
-- 2026-07-15 — Q-001: notifications RLS lockdown (Clerk-safe, server-only insert)
-- =============================================================================
-- Root cause (Quinn Q-20260714-001 / Q-20260706-002, open across 4 audits):
--   `notifications` had a wide-open INSERT policy `with check (true)` OR'd with a
--   strict policy, so ANY authenticated user could spoof a notification into ANY
--   user's bell (fake actor_name + phishing content). ALSO every notifications
--   policy used `auth.uid()::text`, which throws for Clerk (non-uuid sub) -> the
--   bell's SELECT/UPDATE have been silently 400ing (empty bell for everyone).
--
-- Fix:
--   - Drop the legacy policies (the `true` insert + all auth.uid()-based ones).
--   - Recreate Clerk-safe owner-scoped SELECT + UPDATE via auth.jwt() ->> 'sub'.
--   - NO client INSERT policy. All inserts now flow through POST /api/notifications
--     (service-role, bypasses RLS, gated by requireMember, actor derived server-side).
--
-- DEPLOY ORDER (important): ship the app code (this PR) FIRST, THEN apply this SQL.
-- The code deploy moves the 4 client insert sites to the server endpoint, so
-- removing the client INSERT policy cannot break them. Applying the SQL before
-- the deploy would break inserts from the old client bundle in the gap.
--
-- Idempotent and safe to re-run.
-- =============================================================================

alter table public.notifications enable row level security;

-- Drop legacy / Clerk-broken policies
drop policy if exists "notifications_insert"        on public.notifications;  -- with check (true) — the hole
drop policy if exists "notifications_select"        on public.notifications;  -- auth.uid()::text (Clerk-broken)
drop policy if exists "notifications_update"        on public.notifications;  -- auth.uid()::text (Clerk-broken)
drop policy if exists "notifications: owner access" on public.notifications;  -- for all, auth.uid()::text

-- Owner can read their own notifications (Clerk-safe)
create policy "notifications: owner read"
  on public.notifications for select
  using (user_id = auth.jwt() ->> 'sub');

-- Owner can mark their own as read (Clerk-safe)
create policy "notifications: owner update"
  on public.notifications for update
  using  (user_id = auth.jwt() ->> 'sub')
  with check (user_id = auth.jwt() ->> 'sub');

-- NOTE: intentionally NO INSERT policy for anon/authenticated. Notification
-- inserts happen server-side via the service-role key through
-- POST /api/notifications (server/routes/notifications.ts).

-- Verify — expect exactly two rows (SELECT + UPDATE), no INSERT policy:
--   select policyname, cmd, qual, with_check from pg_policies
--   where schemaname = 'public' and tablename = 'notifications' order by cmd;

-- Rollback (ONLY if also reverting the app code — re-opens the client insert path):
--   drop policy if exists "notifications: owner read"   on public.notifications;
--   drop policy if exists "notifications: owner update" on public.notifications;
--   create policy "notifications_insert" on public.notifications for insert with check (true);
--   create policy "notifications_select" on public.notifications for select using (user_id = auth.jwt() ->> 'sub');
--   create policy "notifications_update" on public.notifications for update using (user_id = auth.jwt() ->> 'sub');
