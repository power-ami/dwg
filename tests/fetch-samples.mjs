// Puts the files for the browser tests in tests/.files: this repo's made-up drawings, and LibreDWG's
// public sample drawings, from the same commit as the build. The samples are not kept in this repo.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const commit = /^LIBREDWG_COMMIT=(\w+)$/m.exec(readFileSync(path('../libredwg/versions.env'), 'utf8'))[1];
const folder = path(`./.files/samples-${commit.slice(0, 7)}/`);

cpSync(path('./fixtures'), path('./.files'), { recursive: true });
mkdirSync(folder, { recursive: true });
await Promise.all(
  ['r13', 'r14', '2000', '2004', '2007', '2010', '2013', '2018'].map(async (version) => {
    const name = `example_${version}.dwg`;
    if (existsSync(folder + name)) return;
    const url = `https://raw.githubusercontent.com/LibreDWG/libredwg/${commit}/test/test-data/${name}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    writeFileSync(folder + name, new Uint8Array(await response.arrayBuffer()));
  }),
);
