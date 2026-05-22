import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/clerk-react';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import App from './App.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { LegalPage } from './components/LegalPage.tsx';
import './index.css';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const path = window.location.pathname;

const root = createRoot(document.getElementById('root')!);

// Legal pages — render without auth or full app shell
if (path === '/privacy' || path === '/terms') {
  root.render(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <LegalPage page={path === '/privacy' ? 'privacy' : 'terms'} />
    </ThemeProvider>
  );
} else if (path === '/sign-up' && PUBLISHABLE_KEY) {
  root.render(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
        <AuthGate mode="sign-up" />
        <Toaster position="bottom-right" richColors />
      </ClerkProvider>
    </ThemeProvider>
  );
} else if (PUBLISHABLE_KEY) {
  root.render(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
        <App />
        <Toaster position="bottom-right" richColors />
      </ClerkProvider>
    </ThemeProvider>
  );
} else {
  // No Clerk key — run unauthenticated (dev/demo mode)
  root.render(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <App />
      <Toaster position="bottom-right" richColors />
    </ThemeProvider>
  );
}
