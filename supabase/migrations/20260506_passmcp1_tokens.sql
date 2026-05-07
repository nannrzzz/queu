-- MCP Pass 1: Personal Access Tokens for MCP clients
-- A user can have multiple tokens (e.g. "Claude Desktop", "OpenClaw mobile").
-- Each token is workspace-scoped — it can only act in ONE workspace.

create table if not exists personal_access_tokens (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null,
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  name            text not null,
  token_hash      text not null unique,
  token_prefix    text not null,
  last_used_at    timestamptz,
  created_at      timestamptz not null default now(),
  revoked_at      timestamptz
);

create index if not exists pat_user_idx on personal_access_tokens(user_id, created_at desc);
create index if not exists pat_hash_idx on personal_access_tokens(token_hash) where revoked_at is null;

alter table personal_access_tokens enable row level security;
drop policy if exists "personal_access_tokens: owner full access" on personal_access_tokens;
create policy "personal_access_tokens: owner full access"
  on personal_access_tokens for all
  using (user_id = (select auth.jwt()->>'sub'))
  with check (user_id = (select auth.jwt()->>'sub'));

-- Audit table: every MCP call is logged
create table if not exists mcp_audit_log (
  id            uuid primary key default gen_random_uuid(),
  token_id      uuid references personal_access_tokens(id) on delete set null,
  user_id       text not null,
  workspace_id  uuid not null,
  tool_name     text not null,
  args          jsonb,
  result_status text not null check (result_status in ('success', 'error', 'rate_limited')),
  error_message text,
  duration_ms   integer,
  created_at    timestamptz not null default now()
);

create index if not exists mcp_audit_user_idx on mcp_audit_log(user_id, created_at desc);
create index if not exists mcp_audit_token_idx on mcp_audit_log(token_id, created_at desc);

alter table mcp_audit_log enable row level security;
drop policy if exists "mcp_audit_log: owner read access" on mcp_audit_log;
create policy "mcp_audit_log: owner read access"
  on mcp_audit_log for select
  using (user_id = (select auth.jwt()->>'sub'));
