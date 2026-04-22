-- =============================================================================
-- Pass 38: Requested Tasks
-- =============================================================================
-- Adds 'requested' to the tasks status check constraint.
-- Requested tasks are assigned to a user but not yet accepted.
-- They surface in a dedicated yellow widget/column, separate from the main list.
-- =============================================================================

-- Drop old constraint and replace with one that includes 'requested'
alter table tasks
  drop constraint if exists tasks_status_check;

alter table tasks
  add constraint tasks_status_check
    check (status in ('requested', 'backlog', 'not-started', 'in-progress', 'completed'));
