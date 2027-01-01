import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { SECURITY_HEADERS } from './src/access/headers.ts';
import { plotTable } from './src/site/cad-standard.ts';
import { readDocument, sectionsHtml } from './src/site/markdown.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const read = (path: string) => readFileSync(here(path), 'utf8');

const REPO = 'https://github.com/power-ami/dwg';
const version = (JSON.parse(read('package.json')) as { version: string }).version;
const commit = process.env.CF_PAGES_COMMIT_SHA ?? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: here('.'), encoding: 'utf8' }).trim();
const libredwg = /^LIBREDWG_COMMIT=(\w+)$/m.exec(read('libredwg/versions.env'))![1]!;

/** Links between files in docs/, as addresses on the site. */
const link = (to: string) => (to === 'cad-standard.md' ? '/cad-standard' : to === 'format.md' ? '/format' : `/${to}`);
const standardText = read('docs/cad-standard.md');
const documents = { format: readDocument(read('docs/format.md'), link), 'cad-standard': readDocument(standardText, link) };
const PDF = `PowerAMI-CAD-standard-${documents['cad-standard'].version}.pdf`;

/** The files people can download from the two pages. */
const downloads = (): Record<string, string | Buffer> => ({
  'example-drainage-plan.json': read('docs/example-drainage-plan.json'),
  'powerami-dwg-1.0.schema.json': read('docs/powerami-dwg-1.0.schema.json'),
  'POWERAMI-MONO.ctb': plotTable(standardText, true),
  'POWERAMI-COLOR.ctb': plotTable(standardText, false),
  [PDF]: readFileSync(here(`docs/cad-standard/${PDF}`)),
});

const VALUES: Record<string, string> = {
  VERSION: version,
  BUILD: commit.slice(0, 7),
  LIBREDWG: libredwg.slice(0, 7),
  LICENSE_URL: `${REPO}/blob/${commit}/LICENSE`,
  SOURCE_URL: `${REPO}/tree/${commit}`,
  // Each release holds the exact LibreDWG source, see .github/workflows/release.yml.
  LIBREDWG_URL: `${REPO}/releases/tag/v${version}`,
  NOTICES_URL: `${REPO}/blob/${commit}/NOTICES.md`,
  FORMAT_VERSION: documents.format.version,
  STANDARD_VERSION: documents['cad-standard'].version,
  YEAR: String(new Date().getUTCFullYear()),
};

/** Puts the shared header and footer, the two documents and the values above in the pages, and adds the downloads. */
function layout(): Plugin {
  return {
    name: 'layout',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replace(/<!-- (header|footer) -->/g, (_, part: string) => read(`src/page/${part}.html`))
          .replace(/<!-- (format|cad-standard):(intro|sections) -->/g, (_, name: keyof typeof documents, part: string) =>
            part === 'intro' ? documents[name].intro.map((p) => `<p class="lead">${p}</p>`).join('') : sectionsHtml(documents[name]),
          )
          .replace(/%(\w+)%/g, (all, name: string) => VALUES[name] ?? all),
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(downloads())) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}

export default defineConfig({
  appType: 'mpa',
  plugins: [layout()],
  define: { __BUILD__: JSON.stringify(`Page ${version} (${VALUES.BUILD}), LibreDWG ${VALUES.LIBREDWG}`) },
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    assetsInlineLimit: 0,
    rolldownOptions: { input: Object.fromEntries(['index', 'format', 'cad-standard', '404'].map((name) => [name, here(`${name}.html`)])) },
  },
  preview: { port: 4174, strictPort: true, headers: SECURITY_HEADERS },
});
