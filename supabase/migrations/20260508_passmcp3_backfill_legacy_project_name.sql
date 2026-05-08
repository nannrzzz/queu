-- Pass MCP3: Backfill the legacy `tasks.project` text field for tasks that
-- have a project_id set but no project name. This heals existing data so
-- UI components that still filter on the legacy text field show MCP-linked
-- tasks correctly.
--
-- Going forward, both `update_task` and `create_task` MCP tools populate
-- both fields. This migration is a one-time heal for tasks already in this state.
update tasks
set project = projects.name
from projects
where tasks.project_id = projects.id
  and (tasks.project is null or tasks.project = '');
