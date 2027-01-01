import { describe, expect, it } from 'vitest';
import type { Drawing } from '../../src/format/types';
import { compareDrawings } from '../../src/write/compare';
import { prepare } from '../../src/write/prepare';
import { FormatError, writeDrawing } from '../../src/write/write';
import { DRAWINGS } from '../drawings';
import { read, sample, startEngine } from './engine';

const drawing = (extra: object): Drawing => ({ format: 'powerami-dwg', version: '1.0', units: 'ft', entities: [], ...extra });

describe('JSON to DWG to JSON', () => {
  it.each(Object.keys(DRAWINGS))('keeps %s', async (name) => {
    const { dwg, differences } = writeDrawing(await startEngine(), DRAWINGS[name]!());
    expect(differences).toEqual([]);
    expect(new TextDecoder().decode(dwg!.slice(0, 6))).toBe('AC1015');
  });
  it.each(['example_r14.dwg', 'example_2018.dwg', '2018/Dynblocks.dwg'])('writes what it read from %s', async (name) => {
    const first = (await read(sample(name))).drawing;
    const { differences } = writeDrawing(await startEngine(), JSON.parse(JSON.stringify(first)));
    expect(differences).toEqual([]);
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
