/**
 * Single source of truth for admin Clerk user IDs.
 *
 * Imported by both:
 *   - src/lib/admins.ts (client-side gates in BetaGate, App.tsx)
 *   - server/lib/admins.ts (server-side admin route guards in admin.ts,
 *     betaInvite.ts, tokens.ts)
 *
 * To add an admin: append their Clerk user ID here, push the PR, and
 * the change applies to BOTH the client UI and the server auth guard
 * after redeploy. No more "edit two files and hope they stay in sync"
 * (Quinn QA M1, 2026-05-22).
 *
 * NOTE: the Clerk user IDs themselves are not secrets. They ship in the
 * client bundle via this file. Auth is enforced server-side via
 * verifyClerkJwt + this allowlist, NOT by hiding the IDs.
 *
 * Eventual direction (deferred): replace this hardcoded list with a
 * Clerk publicMetadata.role === 'admin' check. That removes the file
 * entirely. Tracking as Pass 67b.
 */

export const ADMIN_USER_IDS = new Set<string>([
  'user_3C5INNVjByhoPpuBYPqUnrbssxt', // Jared Nolan
  'user_3C5QVIsAj6AcW4PY5ZOwCBIgSBY', // Zachary Arrington
]);

export function isAdminUserId(userId: string | null | undefined): boolean {
  return !!userId && ADMIN_USER_IDS.has(userId);
}
