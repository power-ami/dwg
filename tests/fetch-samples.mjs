// Puts the files for the tests in tests/.files: this repo's made-up drawings, and LibreDWG's public
// sample drawings, from the same commit as the build. The samples are not kept in this repo.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const commit = /^LIBREDWG_COMMIT=(\w+)$/m.exec(readFileSync(path('../libredwg/versions.env'), 'utf8'))[1];
const folder = path(`./.files/samples-${commit.slice(0, 7)}/`);
const names = [
  ...['r13', 'r14', '2000', '2004', '2007', '2010', '2013', '2018'].map((version) => `example_${version}.dwg`),
  ...['Inserts', 'OcsElevation', 'OcsEntities', 'OcsEntities2', 'PlineWidths', 'PlotLayers', 'PolylineSplineFit', 'entities-2d'].map(
    (name) => `2000/${name}.dxf`,
  ),
  ...['Dynblocks', 'pspace_attrib', 'Leader', 'blockpropertiestablegrip'].map((name) => `2018/${name}.dwg`),
  '2000/TS1.dwg',
];

cpSync(path('./fixtures'), path('./.files'), { recursive: true });
await Promise.all(
  names.map(async (name) => {
    const file = folder + name;
    if (existsSync(file)) return;
    const url = `https://raw.githubusercontent.com/LibreDWG/libredwg/${commit}/test/test-data/${name}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    mkdirSync(file.slice(0, file.lastIndexOf('/')), { recursive: true });
    writeFileSync(file, new Uint8Array(await response.arrayBuffer()));
  }),
);
