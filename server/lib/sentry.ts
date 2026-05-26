import * as Sentry from '@sentry/node';

let serverSentryInitialized = false;
let loggedMissingServerDsn = false;

export function initServerSentry(): void {
  if (serverSentryInitialized) {
    return;
  }

  const dsn = process.env.SENTRY_DSN;
  if (!dsn) {
    if (!loggedMissingServerDsn) {
      console.info('[sentry] SENTRY_DSN not set; server error reporting disabled');
      loggedMissingServerDsn = true;
    }
    return;
  }

  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
    environment: process.env.NODE_ENV ?? 'development',
  });

  serverSentryInitialized = true;
}
