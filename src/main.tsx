import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider, SignedIn, SignedOut } from '@clerk/clerk-react';
import * as Sentry from '@sentry/react';
import { ThemeProvider } from 'next-themes';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import App from './App';
import { AuthGate } from './components/AuthGate';
import { LandingPage } from './components/LandingPage';
import { LegalPage } from './components/LegalPage';
import { NativeSignIn } from './components/NativeSignIn';
import { NativeAuthProvider, useNativeAuth } from './lib/nativeAuth';
import { isNativePlatform } from './lib/platform';
import { initSentry } from './lib/sentry';
import { initPostHog } from './lib/posthog';
import './index.css';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const path = window.location.pathname;

initSentry();
initPostHog();

const root = createRoot(document.getElementById('root')!);
const sentryFallback = (
  <div className="min-h-screen flex items-center justify-center bg-background p-4">
    <div className="max-w-md rounded-lg border border-border bg-card p-6 text-center shadow-sm">
      Something went wrong — please refresh.
    </div>
  </div>
);
const renderWithSentry = (children: ReactNode) => {
  root.render(
    <Sentry.ErrorBoundary fallback={sentryFallback}>
      {children}
    </Sentry.ErrorBoundary>
  );
};

function NativeAuthGate() {
  const { isLoaded, isSignedIn } = useNativeAuth();

  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return isSignedIn ? <App /> : <NativeSignIn />;
}

// Legal pages + help — render without auth or full app shell
if (path === '/privacy' || path === '/terms' || path === '/help') {
  const page = path === '/privacy' ? 'privacy' : path === '/terms' ? 'terms' : 'help';
  renderWithSentry(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <LegalPage page={page} />
    </ThemeProvider>
  );
} else if (isNativePlatform() && PUBLISHABLE_KEY) {
  renderWithSentry(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
        <NativeAuthProvider>
          <BrowserRouter>
            <NativeAuthGate />
          </BrowserRouter>
          <Toaster position="bottom-right" richColors />
        </NativeAuthProvider>
      </ClerkProvider>
    </ThemeProvider>
  );
} else if (path === '/sign-up' && PUBLISHABLE_KEY) {
  renderWithSentry(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
        <AuthGate mode="sign-up" />
        <Toaster position="bottom-right" richColors />
      </ClerkProvider>
    </ThemeProvider>
  );
} else if (path === '/sign-in' && PUBLISHABLE_KEY) {
  renderWithSentry(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
        <AuthGate mode="sign-in" />
        <Toaster position="bottom-right" richColors />
      </ClerkProvider>
    </ThemeProvider>
  );
} else if (PUBLISHABLE_KEY) {
  renderWithSentry(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
        <BrowserRouter>
          {path === '/' ? (
            <>
              <SignedOut>
                <LandingPage />
              </SignedOut>
              <SignedIn>
                <App />
              </SignedIn>
            </>
          ) : (
            <App />
          )}
        </BrowserRouter>
        <Toaster position="bottom-right" richColors />
      </ClerkProvider>
    </ThemeProvider>
  );
} else {
  // No Clerk key — run unauthenticated (dev/demo mode)
  renderWithSentry(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <BrowserRouter>
        <App />
      </BrowserRouter>
      <Toaster position="bottom-right" richColors />
    </ThemeProvider>
  );
}
