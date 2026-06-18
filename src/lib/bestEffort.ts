import * as Sentry from '@sentry/react';

/**
 * Best-effort error sink for fire-and-forget side effects (analytics pings,
 * idempotent status updates) that must NOT block or toast the user, but should
 * still be visible to ops instead of vanishing into `catch(() => {})`.
 *
 * Quinn Q-20260618-002: 10 silent swallows across primary screens were
 * defeating Sentry. Use `.catch(bestEffort('[Component] what failed'))` so a
 * failing endpoint shows up as a console.warn + Sentry breadcrumb with
 * frequency, instead of silence until a user complains.
 *
 * Usage:
 *   somePing().catch(bestEffort('[BrainDump] usage ping'));
 */
export function bestEffort(label: string): (err: unknown) => void {
  return (err: unknown) => {
    console.warn(`${label} (non-fatal):`, err);
    try {
      Sentry.addBreadcrumb({
        category: 'best-effort',
        level: 'warning',
        message: label,
        data: { error: err instanceof Error ? err.message : String(err) },
      });
    } catch {
      // Sentry may be uninitialized in tests/SSR; never throw from a sink.
    }
  };
}
