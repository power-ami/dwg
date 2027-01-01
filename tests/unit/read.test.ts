import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Drawing } from '../../src/format/types';
import type { RawObject } from '../../src/read/libredwg-json';
import { mapDrawing } from '../../src/read/map';
import { nearestColorNumber } from '../../src/read/colors';
import { path, read, readDxf, sample } from './engine';

const onLayer = (drawing: Drawing, layer: string) => drawing.entities.filter((e) => e.layer === layer);

describe('sample drawings', () => {
  it.each(['r13', 'r14', '2000', '2004', '2007', '2010', '2013', '2018'])('reads %s', async (version) => {
    const { drawing } = await read(sample(`example_${version}.dwg`));
    expect(drawing.source!.unitsFrom).toBe('drawing');
    const count = (type: string) => drawing.entities.filter((e) => e.type === type).length;
    expect(count('insert')).toBeGreaterThan(0);
    expect(count('mtext')).toBeGreaterThan(0);
    const left = Object.fromEntries(drawing.skipped!.map((s) => [s.type, s.count]));
    expect(left).toMatchObject({ SPLINE: 2, ELLIPSE: 1, DIMENSION_LINEAR: 4, '3DSOLID': 1 });
    expect(drawing.skipped!.find((s) => s.type === 'SPLINE')!.positions).toHaveLength(2);
  });

  it('names the shapes of a dynamic block after the block they came from', async () => {
    const { drawing } = await read(sample('2018/Dynblocks.dwg'));
    const names = drawing.blocks!.map((b) => b.name);
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
    expect(names.filter((n) => n.startsWith('*'))).toEqual([]);
  });
});

describe('the made-up pile plan', async () => {
  const { drawing, code } = await readDxf(new Uint8Array(readFileSync(path('tests/fixtures/made-up-plan.dxf'))));
  it('keeps the block, position, rotation and attributes of a pile', () => {
    expect(code).toBe(0);
    expect(drawing.units).toBe('ft');
    expect(onLayer(drawing, 'S-PILE')[0]).toMatchObject({
      type: 'insert', block: 'PILE-W6X9', position: [2345678.125, 6789012.875, 100], scale: [1, 1, 1], rotation: 0,
      attributes: [{ tag: 'ID', value: 'P-0001', position: [2345679.125, 6789011.875, 100], height: 1 }],
    });
    expect(drawing.blocks).toMatchObject([{ name: 'PILE-W6X9', attributes: [{ tag: 'ID', height: 1 }], entities: [{ type: 'circle', radius: 0.5 }] }]);
  });
  it('keeps layers, and the text in a line type', () => {
    const layer = (name: string) => drawing.layers!.find((l) => l.name === name);
    expect(layer('S-PILE')).toEqual({ name: 'S-PILE', color: 161, lineType: 'Continuous', lineWeight: 0.25 });
    expect(layer('C-FENC')).toEqual({ name: 'C-FENC', color: 52, lineType: 'FENCE_X', lineWeight: 0.35 });
    expect(layer('G-NPLT')).toEqual({ name: 'G-NPLT', color: 253, lineType: 'Continuous', lineWeight: 0.18, plot: false });
    expect(drawing.lineTypes!.find((t) => t.name === 'FENCE_X')).toMatchObject({
      pattern: [0.5, -0.2], texts: [{ at: 1, text: 'X', style: 'TXT-LTYPE', height: 0.08, offset: [-0.13, -0.04], rotation: 0 }],
    });
  });
});

describe('mirrored and tilted items', () => {
  it('gives ordinary coordinates for mirrored items', async () => {
    const { drawing } = await readDxf(sample('2000/OcsEntities2.dxf'));
    expect(onLayer(drawing, 'LWPL_NEG')[0]).toMatchObject({ points: [[2, 1, -0.5], [5, 1, 0], [5, 3, 0]] });
    expect(onLayer(drawing, 'PL2D_NEG')[0]).toMatchObject({ type: 'polyline', points: [[6, 6, 0], [8, 6, 0], [8, 8, 0]] });
    expect(onLayer(drawing, 'INSERT_NEG')[0]).toMatchObject({ position: [4, 11, 0], scale: [-1, 1, -1] });
    expect(onLayer(drawing, 'CIRCLE_NEG')[0]).toMatchObject({ center: [3, 5, 0] });
    expect(drawing.warnings).toContain('Mirrored text was turned to read normally, so its position is approximate');
  });
  it('turns a mirrored arc around', async () => {
    const { drawing } = await readDxf(sample('2000/OcsEntities.dxf'));
    expect(onLayer(drawing, 'ARC_NEG')[0]).toMatchObject({ center: [10, 5, 0], startAngle: 60, endAngle: 150 });
  });
  it('leaves out tilted items and says why', async () => {
    const { drawing } = await readDxf(sample('2000/OcsElevation.dxf'));
    expect(drawing.skipped).toMatchObject([{ type: 'LWPOLYLINE', count: 1, reason: 'drawn on a tilted plane' }, { type: 'TEXT', count: 1 }]);
  });
});

describe('polylines, scales and inserts', () => {
  it('keeps an even width and warns about one that changes', async () => {
    const { drawing } = await readDxf(sample('2000/PlineWidths.dxf'));
    expect(drawing.entities[0]).toMatchObject({ width: 1, closed: false });
    expect(drawing.entities[3]).toMatchObject({ width: 2, closed: true, points: [[60, 50, 1], [70, 50, 1]] });
    expect(drawing.entities[6]).not.toHaveProperty('width');
    expect(drawing.warnings!.join()).toContain('width changes along its length');
  });
  it('reads a smoothed polyline as it is drawn, without its frame', async () => {
    const { drawing } = await readDxf(sample('2000/PolylineSplineFit.dxf'));
    const [first] = drawing.entities;
    expect(first).toMatchObject({ type: 'polyline' });
    expect((first as { points: unknown[] }).points[1]).toEqual([0.705078125, 1.234375, 0]);
  });
  it('keeps uneven and mirrored scales', async () => {
    const { drawing } = await readDxf(sample('2000/Inserts.dxf'));
    expect(onLayer(drawing, 'B_ROT')[0]).toMatchObject({ scale: [1.5, 0.5, 1], rotation: 30 });
    expect(onLayer(drawing, 'I_NEGX')[0]).toMatchObject({ scale: [-1, 1, 1] });
  });
});

/** Cases that are hard to find in a sample, as LibreDWG's own JSON. */
describe('from LibreDWG JSON', () => {
  const ref = (handle: number) => [5, 1, handle, handle];
  const raw = (objects: RawObject[], header: object = {}) =>
    mapDrawing({
      FILEHEADER: { version: 'AC1032' },
      HEADER: { INSUNITS: 2, LTSCALE: 1, ...header },
      OBJECTS: [
        { object: 'BLOCK_HEADER', name: '*Model_Space', handle: [0, 1, 1] },
        { object: 'LAYER', name: '0', handle: [0, 1, 2], color: 7, flag0: 16, linewt: 31 },
        ...objects,
      ],
    });
  const item = (entity: string, extra: RawObject): RawObject => ({ entity, entmode: 2, layer: ref(2), handle: [0, 1, 200], ...extra });
  const block = (name: string, handle: number, kids: number[], extra: RawObject = {}): RawObject =>
    ({ object: 'BLOCK_HEADER', name, handle: [0, 1, handle], entities: kids.map(ref), ...extra });

  it('reads a turned block array as one insert for each copy', () => {
    const { entities } = raw([
      block('B', 10, []),
      item('MINSERT', { block_header: ref(10), ins_pt: [100, 50, 0], scale: [1, 1, 1], rotation: Math.PI / 2, num_cols: 3, num_rows: 2, col_spacing: 10, row_spacing: 4 }),
    ]);
    expect(entities).toHaveLength(6);
    const spots = entities.map((e) => (e as { position: number[] }).position.slice(0, 2).map(Math.round));
    expect(spots).toEqual([[100, 50], [100, 60], [100, 70], [96, 50], [96, 60], [96, 70]]);
  });
  it('tells dynamic block shapes apart and points to the original name', () => {
    const tag = (handle: number) => ({ eed: [{ code: 70, value: 1 }, { code: 5, value: [5, 8, handle] }] });
    const { blocks, entities } = raw([
      block('PILE', 10, []), block('*U', 11, [], tag(10)), block('*U', 12, [], tag(10)), block('*U', 13, []), block('*D', 14, []),
      ...[11, 12, 13, 11].map((h, i) => item('INSERT', { handle: [0, 1, 200 + i], block_header: ref(h), ins_pt: [i, 0, 0] })),
    ]);
    expect(entities.map((e) => (e as { block: string }).block)).toEqual(['PILE (variant 1)', 'PILE (variant 2)', 'Unnamed block (1)', 'PILE (variant 1)']);
    // The unused one holds the parts of a dimension.
    expect(blocks!.map((b) => b.name).sort()).toEqual(['PILE', 'PILE (variant 1)', 'PILE (variant 2)', 'Unnamed block (1)']);
  });
  it('counts what is left out inside a block once', () => {
    const { blocks, skipped } = raw([
      block('B', 10, [20]), { entity: 'HATCH', entmode: 0, handle: [0, 1, 20], layer: ref(2) },
      ...[1, 2].map((x) => item('INSERT', { handle: [0, 1, 200 + x], block_header: ref(10), ins_pt: [x, 0, 0] })),
    ]);
    expect(blocks![0]!.skipped).toEqual([{ type: 'HATCH', count: 1, reason: 'not supported', positions: [] }]);
    expect(skipped).toEqual([]);
  });
  it('leaves out external references, with their names', () => {
    const { skipped, warnings, blocks } = raw([block('site-base', 10, [], { blkisxref: 1 }), item('INSERT', { block_header: ref(10), ins_pt: [5, 6, 0] })]);
    expect(skipped).toEqual([{ type: 'INSERT', count: 1, reason: 'external reference', positions: [[5, 6]] }]);
    expect(warnings).toEqual(['External references are not followed: "site-base"']);
    expect(blocks).toEqual([]);
  });
  it('reads colors, hidden items and hidden layers', () => {
    const { entities, layers, warnings } = raw([
      { object: 'LAYER', name: 'OFF', handle: [0, 1, 3], color: { rgb: 'c3000005' }, flag0: 18, linewt: 29 },
      { object: 'LAYER', name: 'FROZEN', handle: [0, 1, 4], color: 3, flag0: 17, linewt: 7 },
      item('POINT', { x: 1, y: 2, z: 3, color: { rgb: 'c2fa0505' } }),
      item('POINT', { color: { rgb: '000000', flag: 32 } }),
      item('POINT', { color: { index: 256, rgb: '000000' }, invisible: 1 }),
    ]);
    expect([1, 10]).toContain(entities[0]!.color);
    expect(entities.slice(1)).toMatchObject([{ color: 'byBlock' }, { visible: false }]);
    expect(entities[2]).not.toHaveProperty('color');
    expect(layers).toMatchObject([{ name: '0' }, { name: 'OFF', color: 5, visible: false }, { name: 'FROZEN', color: 3, lineWeight: 0.25, visible: false }]);
    expect(warnings).toEqual(['A true color was changed to the nearest AutoCAD color number']);
  });
  it('reads MTEXT turns and anchors, text without a wrap width, and letters written as codes', () => {
    const { entities } = raw([
      item('MTEXT', { ins_pt: [1, 2, 0], x_axis_dir: [0, 1, 0], attachment: 6, rect_width: 0, text_height: 2, text: 'L\\U+1EDBp\\Pab' }),
      item('MTEXT', { ins_pt: [1, 2, 0], x_axis_dir: [-1, 0, 0], extrusion: [0, 0, -1], attachment: 1, rect_width: 9, text_height: 2, text: 'a' }),
    ]);
    expect(entities).toMatchObject([
      { rotation: 90, attachment: 'middleRight', text: 'Lớp\nab', width: 6 },
      { rotation: 0, attachment: 'topRight', width: 9 },
    ]);
  });
  it('reads hidden and constant attributes', () => {
    const { blocks, entities } = raw([
      block('B', 10, [20, 21, 22]),
      { entity: 'ATTDEF', entmode: 0, handle: [0, 1, 20], layer: ref(2), tag: 'ID', height: 1, ins_pt: [0, 0], flags: 1 },
      { entity: 'ATTDEF', entmode: 0, handle: [0, 1, 21], layer: ref(2), tag: 'MAKER', default_value: 'Made up', height: 1, ins_pt: [0, 2], flags: 2 },
      { entity: 'ATTDEF', entmode: 0, handle: [0, 1, 22], layer: ref(2), tag: 'CODE', default_value: 'Hidden', height: 1, ins_pt: [0, 4], flags: 3 },
      item('INSERT', { block_header: ref(10), ins_pt: [0, 0, 0], attribs: [ref(30)] }),
      { entity: 'ATTRIB', entmode: 0, handle: [0, 1, 30], layer: ref(2), tag: 'ID', text_value: 'P-1', height: 1, ins_pt: [0, 0], flags: 1 },
    ]);
    expect(blocks![0]).toMatchObject({ attributes: [{ tag: 'ID', visible: false }], entities: [{ type: 'text', text: 'Made up' }, { type: 'text', text: 'Hidden', visible: false }] });
    expect(blocks![0]!.entities[0]).not.toHaveProperty('visible');
    expect(entities[0]).toMatchObject({ attributes: [{ tag: 'ID', value: 'P-1', visible: false }] });
  });
  it('places centered and right-aligned text by its start, and works that out when it is missing', () => {
    const text = (extra: RawObject) => item('TEXT', { text_value: 'PILE', height: 10, alignment_pt: [100, 200], ...extra });
    const at = (extra: RawObject) => {
      const { entities, warnings } = raw([text(extra)]);
      return [...(entities[0] as { position: number[] }).position.map((v) => Math.round(v * 10) / 10), warnings!.length];
    };
    // A start that fits is exact, so it stays.
    expect(at({ ins_pt: [86, 195], horiz_alignment: 1, vert_alignment: 2 })).toEqual([86, 195, 0, 0]);
    expect(at({ ins_pt: [70, 200], horiz_alignment: 2 })).toEqual([70, 200, 0, 0]);
    expect(at({ ins_pt: [5, 6], horiz_alignment: 5 })).toEqual([5, 6, 0, 0]);
    expect(at({ ins_pt: [0, 0] })).toEqual([0, 0, 0, 0]);
    // 4 letters of height 10 are about 32 long.
    expect(at({ ins_pt: [0, 0], horiz_alignment: 1, vert_alignment: 2 })).toEqual([84, 195, 0, 1]);
    expect(at({ ins_pt: [0, 0], horiz_alignment: 4 })).toEqual([84, 195, 0, 1]);
    expect(at({ ins_pt: [0, 0], horiz_alignment: 2, vert_alignment: 3, rotation: Math.PI / 2 })).toEqual([110, 168, 0, 1]);
  });
  it.each([[1, 'in'], [2, 'ft'], [4, 'mm'], [5, 'cm'], [6, 'm'], [21, 'us-ft'], [0, 'unitless']])('reads units %i as %s', (INSUNITS, units) =>
    expect(raw([], { INSUNITS })).toMatchObject({ units, warnings: [] }));
  it('warns about units the format does not have', () => {
    expect(raw([], { INSUNITS: 10 })).toMatchObject({ units: 'unitless', warnings: ["The drawing's units are yards. They are read as unitless"] });
  });
  it('reads the texts of a line type from a new drawing', () => {
    const strings_area = Buffer.from('GAS\0', 'utf16le').toString('hex').padEnd(1024, '0');
    const { lineTypes } = raw([
      { object: 'STYLE', name: 'S', handle: [0, 1, 5], font_file: 'arial.ttf' },
      { object: 'LTYPE', name: 'GAS', handle: [0, 1, 6], strings_area, dashes: [{ length: 1 }, { length: -1, shape_flag: 2, style: ref(5), scale: 0.1, x_offset: 0, y_offset: 0 }] },
    ]);
    expect(lineTypes).toMatchObject([{ name: 'GAS', pattern: [1, -1], texts: [{ at: 1, text: 'GAS', style: 'S' }] }]);
  });
  it('refuses a drawing without model space', () => {
    expect(() => mapDrawing({ FILEHEADER: {}, HEADER: {}, OBJECTS: [] })).toThrow();
  });
});

it('finds the nearest color number', () => {
  expect(nearestColorNumber(0xff0000)).toBe(1);
  expect(nearestColorNumber(0xffffff)).toBe(7);
  expect(nearestColorNumber(0x333333)).toBe(250);
});
