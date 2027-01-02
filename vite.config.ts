import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { SECURITY_HEADERS } from './src/access/headers.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const read = (path: string) => readFileSync(here(path), 'utf8');

const REPO = 'https://github.com/power-ami/dwg';
const version = (JSON.parse(read('package.json')) as { version: string }).version;
const commit = process.env.CF_PAGES_COMMIT_SHA ?? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: here('.'), encoding: 'utf8' }).trim();
const libredwg = /^LIBREDWG_COMMIT=(\w+)$/m.exec(read('libredwg/versions.env'))![1]!;

const VALUES: Record<string, string> = {
  VERSION: version,
  BUILD: commit.slice(0, 7),
  LIBREDWG: libredwg.slice(0, 7),
  LICENSE_URL: `${REPO}/blob/${commit}/LICENSE`,
  SOURCE_URL: `${REPO}/tree/${commit}`,
  // Each release holds the exact LibreDWG source, see .github/workflows/release.yml.
  LIBREDWG_URL: `${REPO}/releases/tag/v${version}`,
  NOTICES_URL: `${REPO}/blob/${commit}/NOTICES.md`,
  YEAR: String(new Date().getUTCFullYear()),
};

/** Puts the shared header and footer, and the values above, in each page. */
function layout(): Plugin {
  return {
    name: 'layout',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replace(/<!-- (header|footer) -->/g, (_, part: string) => read(`src/page/${part}.html`))
          .replace(/%(\w+)%/g, (all, name: string) => VALUES[name] ?? all),
    },
  };
}

export default defineConfig({
  plugins: [layout()],
  define: { __BUILD__: JSON.stringify(`Page ${version} (${VALUES.BUILD}), LibreDWG ${VALUES.LIBREDWG}`) },
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    assetsInlineLimit: 0,
    rolldownOptions: { input: { index: here('index.html'), 404: here('404.html') } },
  },
  preview: { port: 4174, strictPort: true, headers: SECURITY_HEADERS },
});
