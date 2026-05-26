import * as Sentry from '@sentry/react';

let sentryInitialized = false;
let loggedMissingDsn = false;

export function initSentry(): void {
  if (sentryInitialized) {
    return;
  }

  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) {
    if (!loggedMissingDsn) {
      console.info('[sentry] DSN not set; client error reporting disabled');
      loggedMissingDsn = true;
    }
    return;
  }

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    sendDefaultPii: true,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({
        maskAllText: true,
        blockAllMedia: true,
      }),
    ],
    // Tracing
    tracesSampleRate: 0.1,
    // Only attach Sentry trace headers (sentry-trace, baggage) to our OWN
    // backend. Including third-party origins like clerk.queu.app or
    // *.supabase.co will break their CORS preflight (they don't allow
    // sentry-trace in Access-Control-Allow-Headers).
    //
    // Same-origin /api/* fetches from queu.app are matched by the relative
    // path regex; cross-origin (e.g. dev → Railway directly) is matched by
    // the Railway origin.
    tracePropagationTargets: [/^\/api\//, /^https:\/\/queu-production\.up\.railway\.app\/api\//],
    // Session Replay — 5% idle baseline, 100% on error. Tight enough for the
    // Sentry free tier; tune up later if we need more.
    replaysSessionSampleRate: 0.05,
    replaysOnErrorSampleRate: 1.0,
    // Required by Sentry.logger.* API — lets us emit structured logs
    // alongside errors. Keep on; tiny overhead, useful for future
    // breadcrumb/log usage.
    enableLogs: true,
  });

  sentryInitialized = true;
}

export function setSentryUser(user: { id?: string; email?: string } | null): void {
  Sentry.setUser(user);
}
