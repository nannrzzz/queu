-- =============================================================================
-- 2026-07-15 — Fix Clerk-incompatible RLS policies using auth.uid()
-- =============================================================================
-- Root cause:
--   Queu authenticates with Clerk, so the Supabase JWT `sub` claim is a Clerk id
--   like "user_3C5INNVjByhoPpuBYPqUnrbssxt" — NOT a UUID. `auth.uid()` returns
--   `uuid` and casts `sub` to uuid, so `auth.uid()::text` throws
--   (22P02 invalid input syntax for type uuid) whenever an authenticated browser
--   evaluates the policy. Measured behavior on meeting_rules:
--     - service role (RLS bypassed)      -> 200 with data
--     - anon (null sub, no cast)         -> 200 empty
--     - authenticated Clerk browser      -> 400  (what the user reported)
--
--   The codebase standardized on the Clerk-safe `auth.jwt() ->> 'sub'` (text, no
--   cast) during the Pass 36 wave (2026-04-22). These later migrations regressed
--   back to auth.uid() and must be corrected:
--     - 20260610_pass_u3_meeting_rules_target_workspace_rls.sql  (meeting_rules)   [client-read -> confirmed 400]
--     - 20260618_auto_debrief_status.sql                         (meeting_debrief) [client-read -> latent 400]
--     - 20260702_fathom_owner_select_rls.sql                     (fathom_*)        [server-only -> latent]
--     - 20260615_admin_allowlist_sync_rls.sql                    (admins)          [server-only -> latent]
--
-- Fix: recreate each policy verbatim, swapping `auth.uid()::text` for
--      `auth.jwt() ->> 'sub'`. Structure is otherwise unchanged.
--
-- Idempotent and safe to re-run.
-- =============================================================================

-- ─── meeting_rules (Pass U3) ────────────────────────────────────────────────
drop policy if exists "meeting_rules: owner + target workspace member" on public.meeting_rules;
create policy "meeting_rules: owner + target workspace member"
  on public.meeting_rules
  for all
  using  (user_id = auth.jwt() ->> 'sub')
  with check (
    user_id = auth.jwt() ->> 'sub'
    and (
      target_workspace_id is null
      or public.is_workspace_member_any_role(target_workspace_id, auth.jwt() ->> 'sub')
    )
    and (
      workspace_id is null
      or public.is_workspace_member_any_role(workspace_id, auth.jwt() ->> 'sub')
    )
  );

-- ─── meeting_debrief (auto_debrief_status) ──────────────────────────────────
drop policy if exists "meeting_debrief: workspace owner/member read" on public.meeting_debrief;
create policy "meeting_debrief: workspace owner/member read"
  on public.meeting_debrief
  for select
  using (
    workspace_id in (
      select w.id::text
      from public.workspaces w
      where w.owner_id = auth.jwt() ->> 'sub'
    )
    or workspace_id in (
      select wm.workspace_id
      from public.workspace_members wm
      where wm.user_id = auth.jwt() ->> 'sub'
        and wm.status = 'active'
    )
  );

-- ─── fathom_imports / fathom_action_suggestions (Fathom slice D) ────────────
drop policy if exists "fathom_imports_select_own" on public.fathom_imports;
create policy "fathom_imports_select_own"
  on public.fathom_imports
  for select
  using (user_id = auth.jwt() ->> 'sub');

drop policy if exists "fathom_action_suggestions_select_own" on public.fathom_action_suggestions;
create policy "fathom_action_suggestions_select_own"
  on public.fathom_action_suggestions
  for select
  using (user_id = auth.jwt() ->> 'sub');

-- ─── admins (admin allowlist sync) ──────────────────────────────────────────
drop policy if exists "admins: self read" on public.admins;
create policy "admins: self read"
  on public.admins for select
  using (user_id = auth.jwt() ->> 'sub');
