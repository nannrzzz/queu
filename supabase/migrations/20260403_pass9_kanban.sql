-- Pass 9: Add backlog status to tasks
-- Run in Supabase Dashboard → SQL Editor

-- Drop and recreate the status check to include 'backlog'
alter table tasks drop constraint if exists tasks_status_check;
alter table tasks add constraint tasks_status_check
  check (status in ('backlog', 'not-started', 'in-progress', 'completed'));
