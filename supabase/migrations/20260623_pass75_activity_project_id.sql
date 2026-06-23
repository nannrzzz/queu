-- =============================================================================
-- Pass 75 (Phase 4a): project_id on workspace_activity
-- =============================================================================
-- Adds an optional project scope to each activity event so the Activity view
-- can filter "who did what, when" by project (driven by the sidebar project click).
--
-- Nullable by design: workspace-level events (e.g. member_joined) and ad-hoc /
-- unassigned items stay null. Historical rows predate this column and read as
-- project_id = null, so the project filter only reflects events logged from here
-- forward (documented for Nova / users).
--
-- on delete set null: if a project is deleted, its past activity rows survive
-- (the event still happened) and simply lose the project scope.
-- =============================================================================

alter table workspace_activity
  add column if not exists project_id uuid references projects(id) on delete set null;

-- Composite index for the filtered Activity query: workspace + project, newest first.
create index if not exists workspace_activity_project_idx
  on workspace_activity(workspace_id, project_id, created_at desc);
