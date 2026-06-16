import type { CapacitorConfig } from '@capacitor/cli';

// SPIKE config (spike/capacitor) — validating Capacitor wrap + Clerk-in-WebView.
// The server block below is the documented mitigation for "Catch #2": iOS
// WebView in production can bounce Clerk's OAuth out to Safari and break the
// session. Serving the app over https://localhost (iosScheme) + allow-listing
// Clerk/OAuth domains keeps the flow inside the WebView.
const config: CapacitorConfig = {
  appId: 'app.queu',
  appName: 'Queu',
  webDir: 'build',
  server: {
    // Use https scheme so the WebView origin is https://localhost (cookie- and
    // Clerk-friendly) instead of capacitor://localhost.
    iosScheme: 'https',
    androidScheme: 'https',
    // Domains the WebView is allowed to navigate to WITHOUT kicking out to the
    // system browser. Confirm the exact Clerk Frontend API domain for the prod
    // instance in the Clerk dashboard (it's encoded in the publishable key) and
    // replace/extend these. Google is here because Queu's Calendar OAuth runs
    // through Google via Clerk.
    allowNavigation: [
      '*.clerk.accounts.dev',   // Clerk dev instances
      '*.clerk.com',
      'clerk.queu.app',         // TODO: confirm actual prod Clerk FAPI domain
      'accounts.queu.app',
      'accounts.google.com',    // Google OAuth (Calendar)
      '*.supabase.co',          // Supabase REST/auth
    ],
  },
};

export default config;
