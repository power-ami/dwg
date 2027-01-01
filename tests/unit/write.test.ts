import { describe, expect, it } from 'vitest';
import type { Drawing, Viewport } from '../../src/format/types';
import { compareDrawings } from '../../src/write/compare';
import { toDxf } from '../../src/write/dxf';
import { prepare } from '../../src/write/prepare';
import { FormatError, writeDrawing } from '../../src/write/write';
import { DRAWINGS } from '../drawings';
import { read, readDxf, sample, startEngine } from './engine';

const drawing = (extra: object): Drawing => ({ format: 'powerami-dwg', version: '1.0', units: 'ft', entities: [], ...extra });

describe('JSON to DWG to JSON', () => {
  it.each(Object.keys(DRAWINGS))('keeps %s', async (name) => {
    const { dwg, differences } = writeDrawing(await startEngine(), DRAWINGS[name]!());
    expect(differences).toEqual([]);
    expect(new TextDecoder().decode(dwg!.slice(0, 6))).toBe('AC1015');
  });
  it.each(['example_r13.dwg', 'example_r14.dwg', 'example_2018.dwg', '2018/Dynblocks.dwg', '2018/pspace_attrib.dwg'])('writes what it read from %s', async (name) => {
    const first = (await read(sample(name))).drawing;
    const { differences } = writeDrawing(await startEngine(), JSON.parse(JSON.stringify(first)));
    expect(differences).toEqual([]);
  });
});

describe('sheets', () => {
  it('reads the paper as AutoCAD shows it: turned, and counted from its corner', async () => {
    // LibreDWG's sample: Letter paper, turned, with margins of 6.35 mm.
    for (const name of ['example_r13.dwg', 'example_r14.dwg', 'example_2000.dwg', 'example_2018.dwg']) {
      const { layouts } = (await read(sample(name))).drawing;
      expect(layouts!.map((l) => l.name), name).toEqual(['Layout1', 'Layout2']);
      expect(layouts![0]!.paper.size, name).toEqual([279.4, 215.9]);
      expect(layouts![0]!.paper.unit).toBe('mm');
      for (const margin of layouts![0]!.paper.margins!) expect(margin).toBeCloseTo(6.35, 4);
    }
  });
  it('counts a sheet from the corner of its paper in our files, and from the part that prints in a DWG', () => {
    const line = { type: 'line', layer: '0', start: [10, 30, 0], end: [20, 30, 0] };
    const dxf = new TextDecoder().decode(toDxf(prepare(drawing({ layouts: [{ name: 'A', paper: { size: [100, 50], unit: 'mm', margins: [7, 4, 3, 2] }, entities: [line] }] }))));
    expect(dxf).toContain(' 10\n3\n 20\n26\n 30\n0\n 11\n13\n 21\n26\n');
    expect(dxf).toContain(' 10\n-7\n 20\n-4\n 11\n93\n 21\n46\n');
  });
  it('leaves out 3D and perspective viewports, and says when one is not a rectangle', async () => {
    const window = (x: number) => ({ type: 'viewport', layer: '0', center: [x, 20, 0], width: 10, height: 10, viewCenter: [0, 0], viewHeight: 10 });
    const dxf = new TextDecoder('latin1').decode(toDxf(prepare(drawing({
      layouts: [{ name: 'A', paper: { size: [100, 50], unit: 'mm' }, entities: [window(20), window(40), window(60), window(80)] }],
    }))));
    // The sheet itself comes first.
    let n = 0;
    const changed = dxf.replace(/VIEWPORT\n[\s\S]*?(?=\n  0\n)/g, (text) => {
      n++;
      const flags = (add: number) => text.replace(' 90\n32800\n', ` 90\n${32800 + add}\n`);
      return n === 2 ? text.replace(' 16\n0\n', ' 16\n1\n') : n === 3 ? flags(1) : n === 4 ? flags(0x10000) : text;
    });
    const { layouts, warnings } = (await readDxf(new TextEncoder().encode(changed))).drawing;
    expect(layouts![0]!.entities.map((e) => (e as Viewport).center[0])).toEqual([60, 80]);
    expect(layouts![0]!.skipped).toEqual([
      { type: 'VIEWPORT', count: 1, reason: 'a 3D view', positions: [[20, 20]] },
      { type: 'VIEWPORT', count: 1, reason: 'a perspective view', positions: [[40, 20]] },
    ]);
    expect(warnings).toContain('A viewport that is not a rectangle was read as the rectangle around it');
  });
  it('has only the drawing when the file has no sheets', async () => {
    const { dwg } = writeDrawing(await startEngine(), drawing({}));
    expect((await read(dwg!)).drawing.layouts).toBeUndefined();
  });
  it('finds a lost sheet and a moved viewport', () => {
    const plan = (change: (d: Drawing) => void) => {
      const d = DRAWINGS['a plan with sheets']!();
      change(d);
      return prepare(d);
    };
    const same = plan(() => {});
    expect(compareDrawings(same, plan((d) => d.layouts!.pop()))).toEqual(['layouts.length: expected 3, got 2']);
    expect(compareDrawings(same, plan((d) => ((d.layouts![1]!.entities[4] as Viewport).viewHeight = 121)))).toEqual(['layouts[1].entities[4].viewHeight: expected 120, got 121']);
  });
});

describe('names', () => {
  const line = (layer: string) => ({ type: 'line', layer, start: [0, 0, 0], end: [1, 0, 0] });
  it('changes names that AutoCAD does not allow, says so, and keeps them apart', () => {
    const { layers, entities, notes } = prepare(
      drawing({ layers: [{ name: 'A/B', color: 1 }, { name: 'A-B', color: 2 }, { name: 'x|y', color: 3 }], entities: [line('a/b'), line('A-B'), line('x|y')] }),
    );
    expect(layers.slice(0, 3).map((l) => l.name)).toEqual(['A-B (2)', 'A-B', 'x$0$y']);
    expect(entities.map((e) => e.layer)).toEqual(['A-B (2)', 'A-B', 'x$0$y']);
    expect(notes).toEqual(['The layer "A/B" is called "A-B (2)" in the DWG', 'The layer "x|y" is called "x$0$y" in the DWG']);
  });
  it('makes a layer that is used but not listed, with color 7', () => {
    expect(prepare(drawing({ entities: [line('NEW')] })).layers.find((l) => l.name === 'NEW')).toMatchObject({ color: 7 });
  });
});

it('leaves out fields of a later version, and still matches', async () => {
  const d = DRAWINGS['a plan with sheets']!();
  // A new field on every object in the file.
  const grow = (value: unknown): unknown =>
    Array.isArray(value) ? value.map(grow)
      : value && typeof value === 'object' ? { ...Object.fromEntries(Object.entries(value).map(([k, v]) => [k, grow(v)])), glow: 'later' }
      : value;
  expect(writeDrawing(await startEngine(), { ...(grow(d) as Drawing), version: '1.7' }).differences).toEqual([]);
  expect(writeDrawing(await startEngine(), { ...(grow(DRAWINGS['every field of the format']!()) as Drawing), version: '1.7' }).differences).toEqual([]);
});

describe('files that do not match', () => {
  it('gives no DWG for wrong JSON, and says where it is wrong', async () => {
    const engine = await startEngine();
    const wrong = drawing({ entities: Array(50).fill({ type: 'circle', layer: 'A', center: [0, 0, 0], radius: -1 }) });
    let error: unknown;
    try {
      writeDrawing(engine, wrong);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(FormatError);
    expect((error as FormatError).problems).toHaveLength(20);
    expect((error as FormatError).problems[0]!.path).toBe('entities[0].radius');
  });

  it('gives only the DXF when the DWG holds something else', async () => {
    const engine = await startEngine();
    const write = engine.writeDwg.bind(engine);
    // Stands for a LibreDWG that moves a point: the same DXF with one number changed.
    engine.writeDwg = (dxf) => write(new TextEncoder().encode(new TextDecoder('latin1').decode(dxf).replaceAll('1234.5\n', '1234.50001\n')));
    const result = writeDrawing(engine, drawing({ entities: [{ type: 'line', layer: 'A', start: [0, 0, 0], end: [1234.5, 77, 0] }] }));
    expect(result.dwg).toBeNull();
    expect(result.dxf.length).toBeGreaterThan(1000);
    expect(result.differences).toEqual(['entities[0].end[0]: expected 1234.5, got 1234.50001']);
  });

  it('gives only the DXF when LibreDWG fails', async () => {
    const engine = await startEngine();
    engine.writeDwg = () => ({ code: 512, output: null, messages: [] });
    expect(writeDrawing(engine, drawing({}))).toMatchObject({ dwg: null, differences: ['LibreDWG made no DWG (512)'] });
  });

  it('finds a lost item, layer and setting', () => {
    const item = (color: number) => ({ type: 'point', layer: 'A', position: [0, 0, 0], color });
    const a = prepare(drawing({ layers: [{ name: 'A', color: 1, plot: false }, { name: 'B', color: 1 }], entities: [item(1), item(2)] }));
    const b = prepare(drawing({ layers: [{ name: 'A', color: 1 }], entities: [item(1)] }));
    expect(compareDrawings(a, b)).toEqual([
      'layers["A"].plot: expected false, got true', 'layers["B"]: expected "listed", got "missing"', 'entities.length: expected 2, got 1',
    ]);
  });
  it('treats 360 degrees as 0', () => {
    const text = (rotation: number) => prepare(drawing({ entities: [{ type: 'text', layer: 'A', position: [0, 0, 0], height: 1, text: 'a', rotation }] }));
    expect(compareDrawings(text(0), text(359.9999999))).toEqual([]);
    expect(compareDrawings(text(0), text(359))).toHaveLength(1);
  });
});
