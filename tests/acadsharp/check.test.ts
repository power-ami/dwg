import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { moveItem } from '../../src/format/move';
import type { Layout, Point2 } from '../../src/format/types';
import { compareDrawings } from '../../src/write/compare';
import { prepare } from '../../src/write/prepare';
import { writeDrawing } from '../../src/write/write';
import { DRAWINGS } from '../drawings';
import { path, startEngine } from '../unit/engine';

const names = Object.keys(DRAWINGS);
const folder = path('tests/.files/acadsharp');
const file = (name: string, type: string) => `${folder}/${names.indexOf(name)}.${type}`;

beforeAll(async () => {
  mkdirSync(folder, { recursive: true });
  for (const name of names) writeFileSync(file(name, 'dwg'), writeDrawing(await startEngine(), DRAWINGS[name]!()).dwg!);
  execFileSync('dotnet', ['run', '--project', path('tests/acadsharp'), '--', ...names.map((name) => file(name, 'dwg'))], { stdio: 'inherit' });
}, 240_000);

it.each(names)('ACadSharp reads the same: %s', (name) => {
  // R2000 keeps letters outside its code page as codes such as \U+1ECD, and ACadSharp leaves them in names.
  const letters = (text: string) => text.replace(/\\U\+([0-9A-F]{4})/g, (_, code) => String.fromCharCode(parseInt(code, 16)));
  const actual = JSON.parse(readFileSync(file(name, 'json'), 'utf8'), (_, value) => (typeof value === 'string' ? letters(value) : value));
  for (const layout of actual.layouts as (Layout & { corner: Point2 })[]) {
    const [x, y] = layout.corner;
    layout.entities = layout.entities.map((e) => moveItem(e, -x, -y));
  }
  // ACadSharp does not read the layers that an R2000 drawing hides in one viewport.
  const expected = prepare(DRAWINGS[name]!());
  for (const layout of expected.layouts) for (const e of layout.entities) if (e.type === 'viewport') e.hiddenLayers = [];
  expect(compareDrawings(expected, prepare(actual))).toEqual([]);
});
