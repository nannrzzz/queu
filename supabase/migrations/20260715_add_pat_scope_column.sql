-- =============================================================================
-- 2026-07-15 — Add missing `scope` column to personal_access_tokens
-- =============================================================================
-- Root cause:
--   The PAT scope feature was fully coded (server/routes/tokens.ts inserts &
--   selects `scope`; src/components/Settings.tsx selects `scope`; the Row types
--   in src/lib/database.ts declare `scope`), but NO migration ever added the
--   column to the live table. Result:
--     - Client GET  /rest/v1/personal_access_tokens?select=...,scope,...  -> 400
--       (PostgREST 42703: column personal_access_tokens.scope does not exist)
--     - Server POST /api/tokens (inserts { scope }) -> 500
--
-- Fix:
--   Add `scope` as NULLABLE with NO default. This is intentional:
--   server/lib/mcp.ts:511 treats an undefined/null scope as `hasFullScope = true`
--   (legacy full access), and src/components/Settings.tsx renders null scope as
--   "Full (legacy)". So existing tokens must stay NULL to preserve behavior +
--   label; only NEW tokens carry an explicit 'read' | 'write' | 'read write'.
--
-- Idempotent and safe to re-run.
-- =============================================================================

alter table public.personal_access_tokens
  add column if not exists scope text;

comment on column public.personal_access_tokens.scope is
  'NULL = legacy full access (read+write). New tokens: ''read'' | ''write'' | ''read write''. Enforced in server/lib/mcp.ts.';
