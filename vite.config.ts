import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
  },
  esbuild: {
    // Strip every console.* and debugger statement out of the production bundle.
    // Closes Quinn QA L2 (5/22): 64 console.log/error sites were shipping with
    // workspace/user ids visible in devtools. console.warn + .error stay in
    // dev (vite dev never applies this) so we can still debug locally.
    drop: ['console', 'debugger'],
  },
});
