/**
 * Get a fresh Clerk session token, NOT the cached window var.
 * Falls back to the window var if Clerk isn't available (very rare).
 * Always prefer this over `window.__queu_clerk_token` in interactive callbacks.
 */
import { useSession } from '@clerk/clerk-react';
import { useCallback } from 'react';

export function useGetFreshClerkToken(): () => Promise<string | null> {
  const { session } = useSession();

  return useCallback(async () => {
    if (!session) {
      // Last-resort fallback — should not normally happen for signed-in users
      return (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token ?? null;
    }
    try {
      const token = await session.getToken();
      if (token) {
        // Also refresh the global cache for non-hook call sites
        (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token = token;
        return token;
      }
    } catch (err) {
      console.warn('[getFreshClerkToken] session.getToken failed:', err);
    }
    return (window as unknown as { __queu_clerk_token?: string }).__queu_clerk_token ?? null;
  }, [session]);
}
