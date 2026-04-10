-- ============================================================
-- Pass 19: Add event_label column to workspaces
-- Safe to run multiple times (IF NOT EXISTS)
-- ============================================================

-- Stores custom terminology for "Other" workspace type.
-- Personal workspaces use "Event" automatically (app-side logic).
-- Null = use default "Meeting".
alter table workspaces
  add column if not exists event_label text;
