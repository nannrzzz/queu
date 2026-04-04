import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/clerk-react';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import App from './App.tsx';
import './index.css';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

// If no key is set, run in dev mode (no auth required)
const root = createRoot(document.getElementById('root')!);

if (PUBLISHABLE_KEY) {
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
