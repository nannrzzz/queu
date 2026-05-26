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
    integrations: [Sentry.browserTracingIntegration(), Sentry.replayIntegration()],
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0.0,
    replaysOnErrorSampleRate: 1.0,
    environment: import.meta.env.MODE,
  });

  sentryInitialized = true;
}

export function setSentryUser(user: { id?: string; email?: string } | null): void {
  Sentry.setUser(user);
}
