import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import path from 'path';

// Source-map upload (Pass 75 follow-up): prod errors were landing in Sentry as
// minified gibberish. We only upload when a SENTRY_AUTH_TOKEN is present
// (Vercel production env). Local + CI builds without the token skip upload and
// build exactly as before, so this never breaks the green path.
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;
const uploadSourceMaps = Boolean(sentryAuthToken);

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Must be LAST so it sees the final emitted assets. No-ops without a token.
    ...(uploadSourceMaps
      ? [
          sentryVitePlugin({
            org: process.env.SENTRY_ORG ?? 'nolan-ventures-llc',
            project: process.env.SENTRY_PROJECT ?? 'javascript-react',
            authToken: sentryAuthToken,
            // Delete the .map files from the deployed bundle after upload so we
            // don't ship source maps to the browser.
            sourcemaps: { filesToDeleteAfterUpload: ['./build/**/*.map'] },
            telemetry: false,
          }),
        ]
      : []),
  ],
  resolve: {
    extensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    open: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'esnext',
    outDir: 'build',
    // Generate source maps so Sentry can symbolicate prod stack traces, but
    // ONLY when we're also uploading + deleting them (token present). This
    // guarantees we never serve raw .map files to browsers in any environment
    // that lacks the upload token (CI/preview), while prod gets full
    // symbolication.
    sourcemap: uploadSourceMaps,
  },
  esbuild: {
    // Strip every console.* and debugger statement out of the production bundle.
    // Closes Quinn QA L2 (5/22): 64 console.log/error sites were shipping with
    // workspace/user ids visible in devtools. console.warn + .error stay in
    // dev (vite dev never applies this) so we can still debug locally.
    drop: ['console', 'debugger'],
  },
});
