import { readFileSync } from 'node:fs';
import type { Drawing, Entity } from '../src/format/types';

const json = (name: string) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')) as Drawing;
const E = 2345678.125;
const N = 6789012.875;
const base = { format: 'powerami-dwg', version: '1.0', units: 'ft' } as const;

/** Every field of the format at least once, with values that are easy to lose. */
const everything = (): Drawing => ({
  ...base,
  units: 'mm',
  lineTypeScale: 2.5,
  textStyles: [
    { name: 'Standard', font: 'arial.ttf' },
    { name: 'NARROW', font: 'romans.shx', widthFactor: 0.8, oblique: 15 },
  ],
  lineTypes: [
    { name: 'DOTTED', description: 'Dots and dashes', pattern: [0.5, -0.25, 0, -0.25] },
    {
      name: 'NƯỚC', pattern: [1, -0.5, 1, -0.75],
      texts: [
        { at: 1, text: 'W', style: 'narrow', height: 0.1, offset: [-0.1, -0.05] },
        { at: 3, text: 'NƯỚC', style: 'Standard', height: 0.2, offset: [-0.3, -0.1], rotation: 90 },
      ],
    },
  ],
  layers: [
    { name: '0', color: 3, lineWeight: 0.5 },
    { name: 'Cọc', color: 161, lineType: 'dotted', lineWeight: 2.11 },
    { name: 'OFF', color: 255, visible: false },
    { name: 'NO-PLOT', color: 1, plot: false, lineWeight: 0 },
    { name: 'site-base|C-TOPO', color: 8 },
    { name: 'A/B', color: 9 },
  ],
  blocks: [
    { name: 'INNER', basePoint: [1, 2, 3], entities: [{ type: 'circle', layer: '0', center: [1, 2, 0], radius: 0.25, color: 'byBlock', lineType: 'byBlock', lineWeight: 'byBlock' }] },
    {
      name: 'Trụ (variant 1)', basePoint: [0, 0, 0],
      attributes: [
        { tag: 'ID', position: [1, -1, 0], height: 1, rotation: 45, style: 'NARROW', widthFactor: 0.7, oblique: 10 },
        { tag: 'NOTE', position: [1, -3, 0], height: 0.5, visible: false },
      ],
      entities: [
        { type: 'insert', layer: '0', block: 'inner', position: [5, 5, 0], scale: [-1, 2, 1], rotation: 30 },
        { type: 'line', layer: 'Cọc', start: [0, 0, 0], end: [3, 0, 1] },
      ],
    },
    { name: 'EMPTY', basePoint: [0, 0, 0], entities: [] },
  ],
  entities: [
    { type: 'line', layer: 'cọc', start: [E, N, -12.5], end: [E + 1 / 3, N + 1e-5, 1e-7], color: 30, lineType: 'NƯỚC', lineWeight: 0.35, lineTypeScale: 0.5 },
    { type: 'line', layer: 'OFF', start: [0, 0, 0], end: [1, 1, 1], visible: false, lineWeight: 'default' },
    { type: 'polyline', layer: 'NO-PLOT', points: [[0, 0, 1], [10, 0, -0.414], [10, 10]], closed: true, elevation: 104.25, width: 0.75 },
    { type: 'polyline', layer: 'not listed', points: [[E, N], [E + 9, N]] },
    { type: 'circle', layer: 'site-base|C-TOPO', center: [5, 5, 5], radius: 1e-3 },
    { type: 'arc', layer: 'A/B', center: [5, 5, 0], radius: 12, startAngle: 350, endAngle: 10.123456789 },
    { type: 'point', layer: '0', position: [7, 8, 9] },
    { type: 'text', layer: '0', position: [1, 1, 0], height: 2.5, text: 'Cọc thép %%d Ø "é" 😀', rotation: 400, style: 'NARROW', widthFactor: 0.9, oblique: 12 },
    { type: 'text', layer: '0', position: [1, 1, 0], height: 2.5, text: ' two  spaces ' },
    { type: 'mtext', layer: '0', position: [1, 1, 0], height: 2.5, width: 40, text: 'Lớp 1\nlayer 2\t{\\H1.5x;big}', rotation: -30, attachment: 'bottomCenter', style: 'NARROW' },
    { type: 'mtext', layer: '0', position: [1, 1, 0], height: 2.5, width: 40, text: 'Ghi chú dài về cọc và móng. '.repeat(60).trim() },
    {
      type: 'insert', layer: 'Cọc', block: 'trụ (variant 1)', position: [E, N, 100], scale: [1.5, 1.5, -1], rotation: 90,
      attributes: [
        { tag: 'ID', value: 'P-0001', position: [E + 1, N - 1, 100], height: 1 },
        { tag: 'ID', value: '', position: [E + 1, N - 2, 100], height: 1, visible: false, style: 'NARROW', rotation: 5, widthFactor: 0.5, oblique: 1 },
      ],
    },
    { type: 'insert', layer: '0', block: 'EMPTY', position: [0, 0, 0] },
  ],
});

/** A made-up plan of the size that the Hydro app makes: 113,000 points in 2,542 polylines. */
const drainage = (): Drawing => {
  const entities: Entity[] = [];
  for (let i = 0; i < 2542; i++) {
    const count = i < 2541 ? 44 : 113_000 - 2541 * 44;
    entities.push({
      type: 'polyline', layer: i % 5 ? 'C-TOPO-MINR' : 'C-TOPO-MAJR', ...(i % 3 ? {} : { elevation: 100 + i * 0.25 }),
      points: Array.from({ length: count }, (_, k) => [E + k * 3.37 + i, N + i * 4 + Math.sin(k / 3) * 9]),
    });
  }
  for (let i = 0; i < 150; i++)
    entities.push({ type: 'mtext', layer: 'C-ANNO', position: [E + i * 50, N - 50, 0], attachment: 'middleCenter', height: 3, width: 40, text: `Basin ${i}\nmade-up` });
  for (let i = 0; i < 8; i++) entities.push({ type: 'insert', layer: 'C-STRM', block: 'INLET', position: [E + i * 90, N - 90, 0] });
  return {
    ...base,
    blocks: [
      { name: 'GRATE', basePoint: [0, 0, 0], entities: [{ type: 'circle', layer: '0', center: [0, 0, 0], radius: 1 }] },
      { name: 'INLET', basePoint: [0, 0, 0], entities: [{ type: 'insert', layer: '0', block: 'GRATE', position: [1, 2, 0], scale: [2, 2, 2], rotation: 30 }] },
    ],
    entities,
  };
};

const pile = (id: number, x: number, y: number): Entity => ({
  type: 'insert', layer: 'S-PILE', block: 'PILE', position: [E + x, N + y, 100],
  attributes: [{ tag: 'ID', value: `P-${id}`, position: [E + x + 1, N + y - 1, 100], height: 1 }],
});
/** A made-up pile plan on sheets in millimetres and inches: viewports that are scaled, turned, locked, and hide layers. */
const sheets = (): Drawing => {
  const frame = (w: number, h: number, size: number, name: string): Entity[] => [
    { type: 'polyline', layer: 'G-TTLB', lineWeight: 0.7, closed: true, points: [[10 * size, 10 * size], [w - 10 * size, 10 * size], [w - 10 * size, h - 10 * size], [10 * size, h - 10 * size]] },
    {
      type: 'insert', layer: 'G-TTLB', block: 'TITLE_BLOCK', position: [w - 130 * size, 10 * size, 0], scale: [size, size, size],
      attributes: [{ tag: 'SHEET', value: name, position: [w - 125 * size, 20 * size, 0], height: 4 * size }],
    },
    { type: 'mtext', layer: 'G-ANNO', position: [14 * size, 50 * size, 0], height: 3 * size, width: 100 * size, text: 'Bản vẽ mẫu\nmade-up' },
  ];
  return {
    ...base,
    layers: [{ name: 'S-PILE', color: 1 }, { name: 'C-FENC', color: 3 }, { name: 'Tên lớp', color: 4 }, { name: 'G-NPLT', color: 9, plot: false }, { name: 'G-TTLB', color: 7 }, { name: 'G-ANNO', color: 2 }],
    blocks: [
      { name: 'PILE', basePoint: [0, 0, 0], attributes: [{ tag: 'ID', position: [1, -1, 0], height: 1 }], entities: [{ type: 'circle', layer: '0', center: [0, 0, 0], radius: 0.5 }] },
      {
        name: 'TITLE_BLOCK', basePoint: [0, 0, 0], attributes: [{ tag: 'SHEET', position: [5, 10, 0], height: 4 }],
        entities: [{ type: 'polyline', layer: '0', closed: true, points: [[0, 0], [120, 0], [120, 40], [0, 40]] }],
      },
    ],
    entities: [
      ...Array.from({ length: 24 }, (_, i) => pile(i + 1, (i % 8) * 25.5, Math.floor(i / 8) * 18.25)),
      { type: 'polyline', layer: 'C-FENC', closed: true, points: [[E - 20, N - 20], [E + 200, N - 20], [E + 200, N + 60], [E - 20, N + 60]] },
      { type: 'line', layer: 'Tên lớp', start: [E, N - 10, 0], end: [E + 190, N - 10, 0] },
    ],
    layouts: [
      {
        name: 'S-101 Pile plan', paper: { size: [420, 297], unit: 'mm', margins: [7.5, 20, 6, 12.25] },
        entities: [...frame(420, 297, 1, 'S-101'), { type: 'viewport', layer: 'G-NPLT', center: [210, 175, 0], width: 380, height: 200, viewCenter: [E + 95, N + 28], viewHeight: 150, locked: true }],
      },
      {
        name: 'S-102 Details', paper: { size: [36, 24], unit: 'in', margins: [0.25, 0.3, 0.35, 0.4] },
        entities: [
          ...frame(36, 24, 0.0787, 'S-102'),
          { type: 'viewport', layer: 'G-NPLT', center: [10, 14, 0], width: 16, height: 16, viewCenter: [E, N], viewHeight: 24 },
          { type: 'viewport', layer: 'G-NPLT', center: [27, 14, 0], width: 14, height: 12, viewCenter: [E + 100, N + 30], viewHeight: 120, twist: 30, hiddenLayers: ['c-fenc', 'Tên lớp'], color: 30, lineWeight: 0.5 },
        ],
      },
      { name: 'Bản vẽ 3', paper: { size: [841, 594.5], unit: 'mm' }, entities: [] },
    ],
  };
};

export const DRAWINGS: Record<string, () => Drawing> = {
  'nothing in it': () => ({ ...base, entities: [] }),
  'the example file': () => json('docs/example-drainage-plan.json'),
  'the CAD standard 1.1': () => json('tests/fixtures/cad-standard-1.1.json'),
  'every field of the format': everything,
  'a plan with sheets': sheets,
  'a drainage plan of full size': drainage,
};
