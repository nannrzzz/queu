// Admin allowlist for server-side guards.
// Re-exports the canonical list from /shared/admins.ts so the server and
// client cannot drift (Quinn QA M1, 2026-05-22). To add an admin, edit
// /shared/admins.ts — never edit this file directly.
export { ADMIN_USER_IDS, isAdminUserId } from '../../shared/admins';
