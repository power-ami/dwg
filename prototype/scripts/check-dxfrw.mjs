// Usage: node scripts/check-dxfrw.mjs file.dwg [...]
// Independent check: read a DWG with libdxfrw (not LibreDWG) and count entities.
import { readFileSync } from 'node:fs';
const dir = new URL('../node_modules/@mlightcad/libdxfrw-web/dist/', import.meta.url).pathname;
const createModule = (await import(dir + 'libdxfrw.js')).default;
const m = await createModule({ locateFile: (f) => dir + f });
for (const f of process.argv.slice(2)) {
  const b = readFileSync(f); const content = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  const db = new m.DRW_Database(); const fh = new m.DRW_FileHandler(); fh.database = db;
  const ok = fh.fileImport(content, db, false, false);
  if (!ok) { console.log(f.split('/').pop(), 'libdxfrw: READ FAILED'); continue; }
  const dxf = fh.fileExport(m.DRW_Version.AC1015, false, db, false);
  const lines = dxf.split(/\r?\n/).map((s) => s.trim());
  const counts = {}; let inEnt = false;
  for (let i = 0; i < lines.length - 1; i += 2) {
    if (lines[i] === '2' && lines[i - 1] === 'SECTION') inEnt = lines[i + 1] === 'ENTITIES';
    if (lines[i] === '0' && inEnt && lines[i + 1] !== 'ENDSEC') counts[lines[i + 1]] = (counts[lines[i + 1]] || 0) + 1;
  }
  const layers = db.layers.size();
  console.log(f.split('/').pop(), 'libdxfrw OK, layers', layers, 'entities', JSON.stringify(counts));
}
