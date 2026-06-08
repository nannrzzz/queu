-- =============================================================================
-- Pass R — meeting_rules target workspace
-- =============================================================================
-- Goal:
--   Allow meeting rules to specify the workspace synced meetings should land in.
--
-- Behavior:
--   - Add nullable meeting_rules.target_workspace_id (TEXT, matches schema).
--   - Backfill existing rows to workspace_id for backwards compatibility.
--
-- Idempotent and safe to re-run.
-- =============================================================================

alter table public.meeting_rules
  add column if not exists target_workspace_id text;

update public.meeting_rules
   set target_workspace_id = workspace_id
 where target_workspace_id is null;
