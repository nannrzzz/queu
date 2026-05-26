alter table workspace_members
  add column if not exists tab_order int;

create index if not exists workspace_members_user_tab_order_idx
  on workspace_members(user_id, tab_order);

-- Owners don't have workspace_members rows for their own workspaces by
-- default; that's handled client-side by falling back to workspaces.created_at.
