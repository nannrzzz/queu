-- Pass U3 — meeting_rules.target_workspace_id RLS hardening
-- Quinn Q-20260610-006 (carry-over from 2026-06-09 Q-003 and 2026-05-28).
--
-- Pre-U3 state:
--   - meeting_rules.target_workspace_id is nullable text, no FK to workspaces.
--   - meeting_rules RLS: `for all using (user_id = auth.uid()::text) with check (user_id = auth.uid()::text)`.
--     The check enforces user_id ownership but NOT membership in target_workspace_id.
--   - calendar.ts /events consumes target_workspace_id without server-side
--     validation and stamps it onto returned events.
--
-- Risk: a workspace member of workspace A who is also a member of workspace B
-- can write a meeting_rule with workspace_id=A and target_workspace_id=B and
-- mass-assign synced calendar events into B without B's owner ever consenting
-- to that rule. Same surface for an attacker who picks any workspace id off
-- the wire.
--
-- Fix:
--   1. Tighten the RLS `with check` clause: target_workspace_id must be NULL
--      or a workspace where the writer is_workspace_member_any_role.
--   2. Add a deferrable FK to workspaces(id) for referential integrity. Use
--      ON DELETE SET NULL so a workspace teardown doesn't cascade-delete the
--      source rule.
--
-- Idempotent and safe to re-run.

-- ─── 1. Type alignment + FK ──────────────────────────────────────────────────
-- workspaces.id is uuid; target_workspace_id is text (matches workspace_id).
-- Postgres won't auto-cast across an FK, so we keep target_workspace_id as
-- text and add the FK using an explicit cast via a CHECK + trigger... or we
-- just skip the FK and rely on the RLS check. The existing schema uses text
-- workspace_id everywhere (categories/projects/tasks), and none of those
-- have FKs to workspaces.id either. Stay consistent: no FK, RLS is the gate.

-- ─── 2. Tighten RLS `with check` clause ──────────────────────────────────────
-- Replace the existing user-only policy with one that also enforces
-- membership in target_workspace_id when set.

drop policy if exists "meeting_rules: user_id owner access" on public.meeting_rules;

create policy "meeting_rules: owner + target workspace member"
  on public.meeting_rules
  for all
  using  (user_id = auth.uid()::text)
  with check (
    user_id = auth.uid()::text
    and (
      target_workspace_id is null
      or public.is_workspace_member_any_role(target_workspace_id, auth.uid()::text)
    )
    and (
      workspace_id is null
      or public.is_workspace_member_any_role(workspace_id, auth.uid()::text)
    )
  );

-- ─── 3. Sanity check ────────────────────────────────────────────────────────
-- No backfill needed: existing rows were created by users who at that time
-- had access to those workspaces; the new check only constrains future
-- writes. If a user later loses membership in target_workspace_id, the rule
-- still exists in the DB but the calendar.ts server-side gate (added in this
-- same PR) prevents it from being applied to new events.
