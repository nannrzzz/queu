-- Pass 52A: OAuth 2.1 server tables for MCP client connections

-- Registered OAuth clients (one per app integration, e.g. Claude Desktop, ChatGPT)
create table if not exists oauth_clients (
  client_id              text primary key,
  client_secret_hash     text,
  client_name            text not null,
  redirect_uris          text[] not null,
  grant_types            text[] not null default array['authorization_code', 'refresh_token'],
  response_types         text[] not null default array['code'],
  token_endpoint_auth_method text not null default 'none',
  scope                  text not null default 'read write',
  software_id            text,
  software_version       text,
  logo_uri               text,
  client_uri             text,
  registration_access_token_hash text,
  created_at             timestamptz not null default now()
);

create index if not exists oauth_clients_created_idx on oauth_clients(created_at desc);

-- One-time authorization codes (store sha256(code) in code; raw code is never persisted)
create table if not exists oauth_authorization_codes (
  code                   text primary key,
  client_id              text not null references oauth_clients(client_id) on delete cascade,
  user_id                text not null,
  workspace_id           uuid not null references workspaces(id) on delete cascade,
  redirect_uri           text not null,
  scope                  text not null,
  code_challenge         text not null,
  code_challenge_method  text not null check (code_challenge_method in ('S256')),
  expires_at             timestamptz not null,
  used_at                timestamptz,
  access_token_id        uuid,
  refresh_token_id       uuid,
  created_at             timestamptz not null default now()
);

create index if not exists oauth_codes_expires_idx on oauth_authorization_codes(expires_at);

-- Active access tokens (short-lived, ~1 hour)
create table if not exists oauth_access_tokens (
  id                     uuid primary key default gen_random_uuid(),
  token_hash             text not null unique,
  client_id              text not null references oauth_clients(client_id) on delete cascade,
  user_id                text not null,
  workspace_id           uuid not null references workspaces(id) on delete cascade,
  scope                  text not null,
  expires_at             timestamptz not null,
  revoked_at             timestamptz,
  created_at             timestamptz not null default now()
);

create index if not exists oauth_access_hash_idx on oauth_access_tokens(token_hash) where revoked_at is null;
create index if not exists oauth_access_user_idx on oauth_access_tokens(user_id, created_at desc);

-- Refresh tokens (longer-lived, ~60 days, rotating)
create table if not exists oauth_refresh_tokens (
  id                     uuid primary key default gen_random_uuid(),
  token_hash             text not null unique,
  client_id              text not null references oauth_clients(client_id) on delete cascade,
  user_id                text not null,
  workspace_id           uuid not null references workspaces(id) on delete cascade,
  scope                  text not null,
  expires_at             timestamptz not null,
  revoked_at             timestamptz,
  rotated_to             uuid references oauth_refresh_tokens(id),
  parent_token_id        uuid references oauth_refresh_tokens(id),
  created_at             timestamptz not null default now()
);

create index if not exists oauth_refresh_hash_idx on oauth_refresh_tokens(token_hash) where revoked_at is null;
create index if not exists oauth_refresh_user_idx on oauth_refresh_tokens(user_id, created_at desc);

-- Server-only access; no RLS policies are defined.
alter table oauth_clients enable row level security;
alter table oauth_authorization_codes enable row level security;
alter table oauth_access_tokens enable row level security;
alter table oauth_refresh_tokens enable row level security;
