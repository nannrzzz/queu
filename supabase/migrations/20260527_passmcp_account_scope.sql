-- MCP Pass E: account-scoped tokens
-- Tokens are no longer bound to a single workspace.
-- The AI infers workspace from project mentions; falls back to default_workspace_id.

alter table personal_access_tokens
  add column if not exists default_workspace_id uuid references workspaces(id) on delete set null;

-- Backfill: existing tokens get their workspace_id as the default
update personal_access_tokens
  set default_workspace_id = workspace_id
  where default_workspace_id is null
    and workspace_id is not null;

-- workspace_id is no longer required
alter table personal_access_tokens
  alter column workspace_id drop not null;

-- Comment for future-me
comment on column personal_access_tokens.workspace_id is
  'DEPRECATED: kept for backward compat with audit log queries. Use default_workspace_id for fallback workspace logic.';
comment on column personal_access_tokens.default_workspace_id is
  'Optional fallback workspace when an MCP write call cannot infer the workspace from context.';
