-- =============================================================================
-- Pass 55: Zoom OAuth state hardening
-- =============================================================================
-- Problem:
--   /api/zoom/connect previously trusted a caller-supplied state/userId and
--   /api/zoom/callback wrote integrations for whatever userId came back.
--   That allowed account binding impersonation.
--
-- Fix:
--   Add a small oauth_state table that stores the signed state nonce, the
--   target user_id, and an expiry timestamp. The server verifies the nonce
--   before consuming it on callback.
-- =============================================================================

create table if not exists oauth_state (
  state      text primary key,
  user_id    text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists oauth_state_expires_idx on oauth_state(expires_at);
