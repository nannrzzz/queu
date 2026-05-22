-- Pass 62: meetings.workspace_id + meeting_activity assignment
--
-- TYPE NOTE (locked 2026-05-22 after Pass 53/54 RLS-recursion incident):
--   The audit on 5/21 confirmed that `workspace_id` columns across the schema
--   are TEXT, not uuid — they hold both uuid strings AND legacy 'ws-...' ids.
--   See `projects.workspace_id`, `workspace_members.workspace_id`, etc.
--   We're matching that pattern here for consistency and to make the backfill
--   safe regardless of what shape the legacy ids take. No FK on the column
--   for the same reason — `workspaces.id` is uuid, but text rows in other
--   tables can't FK to it without breaking the legacy ids.

-- 1. Add workspace_id to meetings (text, nullable, no FK)
alter table meetings
  add column if not exists workspace_id text;

create index if not exists meetings_workspace_id_idx on meetings(workspace_id);

-- 2. Backfill from project (projects.workspace_id is text — straight copy)
update meetings m
   set workspace_id = p.workspace_id
  from projects p
 where m.project_id = p.id
   and m.workspace_id is null;

-- 3. Add assignment + workspace to meeting_activity (text, nullable, no FK)
alter table meeting_activity
  add column if not exists assigned_to_user_id text,
  add column if not exists workspace_id        text;

create index if not exists meeting_activity_workspace_idx     on meeting_activity(workspace_id);
create index if not exists meeting_activity_assigned_user_idx on meeting_activity(assigned_to_user_id);

-- 4. Backfill meeting_activity.workspace_id from meetings.workspace_id
update meeting_activity ma
   set workspace_id = m.workspace_id
  from meetings m
 where ma.meeting_id = m.id
   and ma.workspace_id is null;
