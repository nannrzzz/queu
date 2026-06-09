/**
 * Get a fresh Clerk session token via the live Clerk session.
 * Hook-only — components calling APIs should use this directly, never read
 * tokens from `window` (security: any same-origin script could lift the JWT).
 *
 * Non-hook helpers in `src/lib/api.ts` (`freshAuthHeaders`) read from the
 * module-level getter set in `AuthenticatedApp` instead.
 */
import { useSession } from '@clerk/clerk-react';
import { useCallback } from 'react';
import { getApiClerkToken } from './api';

export function useGetFreshClerkToken(): () => Promise<string | null> {
  const { session } = useSession();

  return useCallback(async () => {
    if (session) {
      try {
        const token = await session.getToken();
        if (token) return token;
      } catch (err) {
        console.warn('[getFreshClerkToken] session.getToken failed:', err);
      }
    }
    // Last-resort fallback: the module-level cached token in api.ts.
    // Not on `window` — that's the whole point of this rewrite.
    return getApiClerkToken();
  }, [session]);
}
