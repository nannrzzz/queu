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
    tracePropagationTargets: ['localhost', /^https:\/\/queu\.app/, /^https:\/\/.+\.queu\.app/],
    // Session Replay — 5% idle baseline, 100% on error. Tight enough for the
    // Sentry free tier; tune up later if we need more.
    replaysSessionSampleRate: 0.05,
    replaysOnErrorSampleRate: 1.0,
    // Required by Sentry.logger.* API — lets us emit structured logs alongside
    // errors (see the test button in src/components/SentryTestButton.tsx).
    enableLogs: true,
  });

  sentryInitialized = true;
}

export function setSentryUser(user: { id?: string; email?: string } | null): void {
  Sentry.setUser(user);
}
