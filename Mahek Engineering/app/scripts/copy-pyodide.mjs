// Copy the Pyodide runtime from node_modules into public/pyodide so it is served from our own origin.
// No CDN: the browser never fetches Python from anywhere else (docs/CODE_EXECUTION_SECURITY.md §2).
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'node_modules', 'pyodide');
const out = join(here, '..', 'public', 'pyodide');
const FILES = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];

mkdirSync(out, { recursive: true });
for (const f of FILES) {
  if (!existsSync(join(src, f))) throw new Error(`Pyodide file missing: ${f}. Run npm install.`);
  copyFileSync(join(src, f), join(out, f));
}
console.log(`Pyodide runtime copied to public/pyodide (${FILES.length} files)`);
