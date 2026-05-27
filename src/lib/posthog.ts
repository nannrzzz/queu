import posthog from 'posthog-js';

let posthogInitialized = false;
let loggedMissingPosthogKey = false;

export function initPostHog(): void {
  if (posthogInitialized) {
    return;
  }

  const key = import.meta.env.VITE_POSTHOG_KEY;
  if (!key) {
    if (!loggedMissingPosthogKey) {
      console.info('[posthog] key not set; analytics disabled');
      loggedMissingPosthogKey = true;
    }
    return;
  }

  const host = import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com';
  posthog.init(key, {
    api_host: host,
    capture_pageview: false,
    capture_pageleave: true,
    persistence: 'localStorage',
  });

  posthogInitialized = true;
}

export function track(event: string, props?: Record<string, unknown>): void {
  if (!posthogInitialized) {
    return;
  }
  posthog.capture(event, props);
}

export function capturePageview(path: string, props?: Record<string, unknown>): void {
  if (!posthogInitialized) return;
  posthog.capture('$pageview', { $current_url: window.location.origin + path, ...props });
}

export function identify(userId: string, traits?: Record<string, unknown>): void {
  if (!posthogInitialized) {
    return;
  }
  posthog.identify(userId, traits);
}

export function resetPostHog(): void {
  if (!posthogInitialized) {
    return;
  }
  posthog.reset();
}
