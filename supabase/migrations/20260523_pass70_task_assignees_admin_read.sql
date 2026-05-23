-- =============================================================================
-- Pass 70: task_assignees — workspace admin/owner read
-- =============================================================================
-- After Pass 69 added admin/owner read on tasks, an admin pulling tasks via
-- the broad client query gets the task row back but the joined task_assignees
-- rows are RLS-filtered out (existing policies are creator-manage + assignee
-- read-own). This adds a workspace-scoped admin/owner read so assignee chips
-- and member labels render for admins.
--
-- Uses public.is_workspace_admin_or_owner(text, text) from Pass 69.
-- =============================================================================

drop policy if exists "task_assignees: workspace admin read" on public.task_assignees;

create policy "task_assignees: workspace admin read"
  on public.task_assignees
  for select
  using (
    task_id in (
      select id from public.tasks
      where public.is_workspace_admin_or_owner(workspace_id, auth.jwt() ->> 'sub')
    )
  );
