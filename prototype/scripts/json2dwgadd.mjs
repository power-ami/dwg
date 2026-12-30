// Turns a powerami.drawing JSON file into a LibreDWG dwgadd command file.
// Usage: node json2dwgadd.mjs input.json > out.dwgadd
import { readFileSync } from 'node:fs';
const d = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const q = (s) => '"' + String(s).replace(/"/g, "'") + '"';
const p = (xy) => `(${xy[0]} ${xy[1]} ${xy[2] ?? 0})`;
const out = ['version 2000'];
// Layer colors are not set: dwgadd cannot set CMC colors yet.
for (const l of d.layers) out.push(`layer ${q(l.name)}`);
const ent = (e) => {
  if (e.type === 'circle') out.push(`circle ${p(e.center)} ${e.radius}`);
  if (e.type === 'text') out.push(`text ${q(e.text)} ${p(e.at)} ${e.height}`);
  if (e.type === 'lwpolyline') {
    out.push(`lwpolyline ${e.points.length} (${e.points.map((x) => `(${x[0]} ${x[1]})`).join(' ')})`);
    if (e.closed) out.push('lwpolyline.flag = 512');
  }
  if (e.layer) out.push(`${e.type}.layer = ${q(e.layer)}`);
};
for (const b of d.blocks) {
  out.push(`block ${q(b.name)}`);
  b.entities.forEach(ent);
  b.attributes.forEach((a, i) => out.push(`attdef 0.3 0 ${q(a.prompt)} (0.3 ${-0.4 * i} 0) ${a.tag} "-"`));
  out.push('endblk');
}
d.entities.forEach(ent);
const { rows, perRow, pitch, failEvery } = d.piles;
let n = 0;
for (let r = 0; r < rows; r++) for (let c = 0; c < perRow; c++) {
  n++;
  const pass = n % failEvery !== 0;
  const at = [c * pitch[0], r * pitch[1]];
  out.push(`insert ${p(at)} "PILE" 1 1 1 0`, `insert.layer = ${q(pass ? 'PILES-PASS' : 'PILES-FAIL')}`);
  out.push(`attrib 0.3 0 ${p([at[0] + 0.3, at[1]])} PILE_ID "P-${String(n).padStart(3, '0')}"`);
  out.push(`attrib 0.3 0 ${p([at[0] + 0.3, at[1] - 0.4])} EMBED_M "${(4 + (n % 4) * 0.5).toFixed(1)}"`);
}
console.log(out.join('\n'));
