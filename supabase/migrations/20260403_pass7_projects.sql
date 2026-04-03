-- Pass 7: Project assignment for meetings
-- Run in Supabase Dashboard → SQL Editor

-- Allow meetings to be assigned to a project
alter table meetings
  add column if not exists project_id uuid references projects(id) on delete set null;
