import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Builds the small page the browser tests use. It is never deployed. */
export default defineConfig({
  root: here('./page'),
  base: './',
  publicDir: here('./.files'),
  worker: { format: 'es' },
  build: { outDir: here('../dist/test-page'), emptyOutDir: true, assetsInlineLimit: 0 },
  preview: { port: 4173, strictPort: true },
});
