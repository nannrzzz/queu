-- Add private notes column to workspace_members
alter table workspace_members add column if not exists private_notes text;
