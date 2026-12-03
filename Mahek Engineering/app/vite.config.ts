import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Content-Security-Policy for the built site. Added only at build time: the dev server needs an
// inline script for hot reload. No external scripts, no network calls except to our own origin.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function cspPlugin(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

export default defineConfig({
  // Relative base so the static build works from any path (a sub-folder on GitHub Pages included).
  base: './',
  plugins: [react(), tailwindcss(), cspPlugin()],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
