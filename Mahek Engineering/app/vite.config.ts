import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Content-Security-Policy for the built site. Added only at build time: the dev server needs an
// inline script for hot reload. No external scripts, no network calls except to our own origin.
const CSP = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets Pyodide compile its WebAssembly; it does not allow JavaScript eval.
  "script-src 'self' 'wasm-unsafe-eval'",
  // The Python runner is an inline (blob:) worker so that it inherits this policy; Monaco's worker is 'self'.
  "worker-src 'self' blob:",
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
  worker: { format: 'es' },
  // In development the Lab server runs separately (labserver serve, port 8000); in production it serves the
  // app itself, so the API is always same-origin under api/.
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  // `vite preview` stands for a static host (GitHub Pages): no API behind it.
  preview: { proxy: {} },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
