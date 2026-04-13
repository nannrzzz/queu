-- Pass 22: Workspace roles — Admin vs Member
-- Adds 'admin' role between owner and member.
-- Owners and Admins see everything in the workspace.
-- Members only see projects/tasks/meetings they are explicitly assigned to.

-- ─── 1. Widen role check constraint ──────────────────────────────────────────
alter table workspace_members
  drop constraint if exists workspace_members_role_check;

alter table workspace_members
  add constraint workspace_members_role_check
    check (role in ('owner', 'admin', 'member'));

-- ─── 2. Helper function: effective role ──────────────────────────────────────
-- Returns 'owner' | 'admin' | 'member' | null for a given user+workspace.
-- Used in RLS policies below.
create or replace function workspace_effective_role(p_user_id text, p_workspace_id uuid)
returns text
language sql
stable
security definer
as $$
  select coalesce(
    -- Check owner_id on workspaces table
    (select 'owner' from workspaces where id = p_workspace_id and owner_id = p_user_id limit 1),
    -- Check workspace_members role
    (select role from workspace_members
       where workspace_id = p_workspace_id
         and user_id = p_user_id
         and status = 'active'
       limit 1),
    'none'
  );
$$;
