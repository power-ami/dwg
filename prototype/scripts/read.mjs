// Reads DWG/DXF files with the LibreDWG WebAssembly build (the same code a browser runs) and counts entities.
// Usage: node scripts/read.mjs file.dwg [...]
import { readFileSync } from 'node:fs';


const pkgDir = new URL('../node_modules/@mlightcad/libredwg-web', import.meta.url).pathname;
const { LibreDwg, Dwg_File_Type } = await import(pkgDir + '/dist/libredwg-web.js');
const lib = await LibreDwg.create(pkgDir + '/wasm/');
for (const f of process.argv.slice(2)) {
  const buf = readFileSync(f);
  const t0 = Date.now();
  const ptr = lib.dwg_read_data(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), f.endsWith('.dxf') ? Dwg_File_Type.DXF : Dwg_File_Type.DWG);
  if (!ptr) { console.log(f, 'READ FAILED'); continue; }
  const db = lib.convert(ptr);
  lib.dwg_free(ptr);
  const counts = {};
  for (const e of db.entities) counts[e.type] = (counts[e.type] || 0) + 1;
  const ins = db.entities.filter(e => e.type === 'INSERT').slice(0,1);
  console.log(f.split('/').pop(), 'ver', db.header?.ACADVER ?? '', 'layers', db.tables?.LAYER?.entries?.length, 'entities', db.entities.length, JSON.stringify(counts), (Date.now()-t0)+'ms');
  if (ins.length) console.log('  sample INSERT', JSON.stringify(ins[0]).slice(0,300));
}
