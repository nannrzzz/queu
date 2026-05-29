/**
 * Shared error helpers for Zustand stores.
 *
 * Purpose (Pass Q3, Quinn finding Q-20260528-004): stop silently swallowing
 * Supabase errors with `console.error`. Surface them as toasts so users know
 * a write failed instead of seeing optimistic UI lie to them.
 *
 * Each store also keeps a `loadError: string | null` so views can render an
 * inline retry banner when initial load fails.
 */
import { toast } from 'sonner';
import * as Sentry from '@sentry/react';

type SupabaseLikeError = { message?: string; code?: string; details?: string } | null | undefined;

/**
 * Standard write-error reporter. Logs to console + Sentry, toasts a
 * user-friendly message. Returns the resolved message so callers can also
 * surface it locally if desired.
 *
 * Pass the store name (`useTaskStore`) and operation (`addTask`) for log
 * + Sentry context. `userMessage` is what we show in the toast — keep it
 * short and actionable.
 */
export function reportStoreWriteError(opts: {
  store: string;
  op: string;
  error: SupabaseLikeError | Error;
  userMessage: string;
}): string {
  const { store, op, error, userMessage } = opts;
  const message =
    (error && 'message' in error && error.message) ? error.message :
    typeof error === 'string' ? error :
    'Unknown error';
  console.error(`[${store}] ${op} error:`, error);
  try {
    Sentry.captureException(error instanceof Error ? error : new Error(`${store}.${op}: ${message}`), {
      tags: { store, op, kind: 'store-write-error' },
    });
  } catch {
    // Sentry might not be initialized in tests / SSR; never throw.
  }
  toast.error(userMessage);
  return message;
}

/**
 * Standard load-error reporter. Logs + Sentry, returns the message to be
 * stored in `loadError`. Does NOT toast (load failures show as an inline
 * retry banner in the view; toasts would be too noisy on every reload).
 */
export function reportStoreLoadError(opts: {
  store: string;
  op: string;
  error: SupabaseLikeError | Error;
}): string {
  const { store, op, error } = opts;
  const message =
    (error && 'message' in error && error.message) ? error.message :
    typeof error === 'string' ? error :
    'Unknown error';
  console.error(`[${store}] ${op} error:`, error);
  try {
    Sentry.captureException(error instanceof Error ? error : new Error(`${store}.${op}: ${message}`), {
      tags: { store, op, kind: 'store-load-error' },
    });
  } catch {
    // ignore
  }
  return message;
}
