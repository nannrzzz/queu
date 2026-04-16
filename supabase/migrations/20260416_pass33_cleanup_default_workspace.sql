-- =============================================================================
-- Pass 33 — Clean up orphaned 'default' workspace_id rows
-- =============================================================================
-- Root cause: workspace_id columns were declared with `default 'default'`.
-- Any row created before a real workspace was selected got workspace_id =
-- 'default'. These rows are not owned by any workspace and leak across users
-- because the RLS policy (workspace owner access) can't match them.
--
-- This migration:
--   1. Deletes orphaned categories with workspace_id = 'default'
--   2. Deletes orphaned projects with workspace_id = 'default'
--   3. Drops the column defaults so future rows cannot be created without a
--      real workspace_id
--
-- Safe to run multiple times (DELETE WHERE is idempotent, ALTER COLUMN DEFAULT
-- is safe to re-run).
--
-- Run in Supabase → SQL Editor → Run
-- =============================================================================

-- ─── 1. Delete orphaned rows ─────────────────────────────────────────────────

delete from categories
where workspace_id = 'default';

delete from projects
where workspace_id = 'default';

-- Also clean up workspace_members and workspace_groups that may have the same
-- issue — they share the same default pattern in the schema.
delete from workspace_members
where workspace_id = 'default';

delete from workspace_groups
where workspace_id = 'default';

-- ─── 2. Remove bad column defaults ───────────────────────────────────────────
-- Removes the `default 'default'` so the DB enforces a real value at insert.
-- Any insert without workspace_id will now fail fast instead of silently
-- writing a junk row.

alter table categories       alter column workspace_id drop default;
alter table projects         alter column workspace_id drop default;
alter table workspace_members alter column workspace_id drop default;
alter table workspace_groups  alter column workspace_id drop default;
