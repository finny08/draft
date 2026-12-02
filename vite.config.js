import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server injects an inline React Refresh preamble, which the strict
// production CSP would block, so the CSP meta tag is only kept in builds.
const devCsp = { name: 'dev-csp', apply: 'serve', transformIndexHtml: (html) => html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '') };

export default defineConfig({
  base: './',
  plugins: [react(), devCsp],
  build: { sourcemap: false,  outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
});
