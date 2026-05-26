import * as Sentry from '@sentry/react';

/**
 * Temporary test button to confirm Sentry is wired correctly. The Sentry
 * install wizard recommends triggering one synthetic error to confirm the
 * SDK is reaching the dashboard.
 *
 * Visibility: only renders in dev OR when the URL contains ?sentry-test=1
 * so it never lands in front of a real user. Once Jared confirms a test
 * error has landed in Sentry, this whole component can be deleted (and the
 * mount in App.tsx removed).
 */
export function SentryTestButton() {
  if (typeof window === 'undefined') return null;
  const isDev = import.meta.env.MODE === 'development';
  const params = new URLSearchParams(window.location.search);
  const optedIn = params.get('sentry-test') === '1';
  if (!isDev && !optedIn) return null;

  return (
    <button
      onClick={() => {
        // Send a structured log before throwing — confirms enableLogs + Sentry.logger
        Sentry.logger.info('User triggered test error', {
          action: 'test_error_button_click',
        });
        // Send a counter metric before throwing — confirms metrics pipeline
        Sentry.metrics.count('test_counter', 1);
        throw new Error('This is your first error!');
      }}
      style={{
        position: 'fixed',
        bottom: 16,
        right: 16,
        zIndex: 9999,
        padding: '8px 14px',
        borderRadius: 8,
        background: '#ef4444',
        color: '#fff',
        fontSize: 13,
        fontWeight: 600,
        border: 0,
        boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
        cursor: 'pointer',
      }}
    >
      Break the world (Sentry test)
    </button>
  );
}
