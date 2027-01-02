import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { checkDrawing } from '../../src/format/check';
import { path } from './engine';

const json = (name: string) => JSON.parse(readFileSync(path(name), 'utf8'));
const validate = new Ajv2020({ strict: false }).compile(json('docs/powerami-dwg-1.0.schema.json'));
const example = () => json('docs/example-drainage-plan.json');
const drawing = (extra: object = {}) => ({ format: 'powerami-dwg', version: '1.0', units: 'ft', entities: [] as unknown[], ...extra });
const line = { type: 'line', layer: 'A', start: [0, 0, 0], end: [1, 0, 0] };

describe('valid files', () => {
  it('accepts the example file', () => {
    expect(checkDrawing(example())).toEqual([]);
    expect(validate(example())).toBe(true);
  });
  const blocks = [...readFileSync(path('docs/format.md'), 'utf8').matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]!);
  it.each(blocks.map((text, i) => [i + 1, text]))('accepts example %i on the format page', (_, text) => {
    const value = JSON.parse(text as string);
    expect(checkDrawing(value)).toEqual([]);
    expect(validate(value), JSON.stringify(validate.errors)).toBe(true);
  });
  it('ignores fields it does not know, in any 1.x file', () => {
    expect(checkDrawing(drawing({ version: '1.7', later: 1, entities: [{ ...line, glow: true }] }))).toEqual([]);
  });
});

/** Wrong in a way the schema also knows. */
const wrong: [string, object, string][] = [
  ['no units', { units: undefined }, 'units'],
  ['unknown units', { units: 'yd' }, 'units'],
  ['format 2.0', { version: '2.0' }, 'version'],
  ['another format', { format: 'dxf' }, 'format'],
  ['an unknown type', { entities: [line, { type: 'hatch', layer: 'A' }] }, 'entities[1].type'],
  ['no layer', { entities: [{ ...line, layer: undefined }] }, 'entities[0].layer'],
  ['a flat point', { entities: [{ ...line, end: [1, 0] }] }, 'entities[0].end'],
  ['radius 0', { entities: [{ type: 'circle', layer: 'A', center: [0, 0, 0], radius: 0 }] }, 'entities[0].radius'],
  ['one point in a polyline', { entities: [{ type: 'polyline', layer: 'A', points: [[0, 0]] }] }, 'entities[0].points'],
  ['color 256', { entities: [{ ...line, color: 256 }] }, 'entities[0].color'],
  ['a thickness AutoCAD lacks', { entities: [{ ...line, lineWeight: 0.33 }] }, 'entities[0].lineWeight'],
  ['mtext without width', { entities: [{ type: 'mtext', layer: 'A', position: [0, 0, 0], height: 1, text: 'a' }] }, 'entities[0].width'],
  ['a viewport in the drawing', { entities: [{ type: 'viewport', layer: 'A' }] }, 'entities[0].type'],
  ['a layer without color', { layers: [{ name: 'A' }] }, 'layers[0].color'],
  ['a sheet called Model', { layouts: [{ name: 'model', paper: { size: [1, 1], unit: 'mm' }, entities: [] }] }, 'layouts[0].name'],
  ['paper in cm', { layouts: [{ name: 'A', paper: { size: [1, 1], unit: 'cm' }, entities: [] }] }, 'layouts[0].paper.unit'],
  ['a tag with a space', { blocks: [{ name: 'B', basePoint: [0, 0, 0], entities: [], attributes: [{ tag: 'A B', position: [0, 0, 0], height: 1 }] }] }, 'blocks[0].attributes[0].tag'],
  ['a line type text without height', { textStyles: [{ name: 'S', font: 'a.ttf' }], lineTypes: [{ name: 'L', pattern: [1, -1], texts: [{ at: 1, text: 'X', style: 'S', offset: [0, 0] }] }] }, 'lineTypes[0].texts[0].height'],
];
/** Wrong in a way only the page checks. */
const wrongTogether: [string, object, string][] = [
  ['a missing block', { entities: [{ type: 'insert', layer: 'A', block: 'B', position: [0, 0, 0] }] }, 'entities[0].block'],
  ['a missing line type', { entities: [{ ...line, lineType: 'DASHED' }] }, 'entities[0].lineType'],
  ['a missing text style', { entities: [{ type: 'text', layer: 'A', position: [0, 0, 0], height: 1, text: 'a', style: 'S' }] }, 'entities[0].style'],
  ['two layers that differ in capitals', { layers: [{ name: 'A', color: 1 }, { name: 'a', color: 2 }] }, 'layers[1].name'],
  ['a block inside itself', { blocks: ['B', 'C'].map((name, i) => ({ name, basePoint: [0, 0, 0], entities: [{ type: 'insert', layer: 'A', block: ['C', 'B'][i], position: [0, 0, 0] }] })) }, 'blocks'],
  ['text on two lines', { entities: [{ type: 'text', layer: 'A', position: [0, 0, 0], height: 1, text: 'a\nb' }] }, 'entities[0].text'],
  ['a text past the pattern', { textStyles: [{ name: 'S', font: 'a.ttf' }], lineTypes: [{ name: 'L', pattern: [1, -1], texts: [{ at: 2, text: 'X', style: 'S', height: 1, offset: [0, 0] }] }] }, 'lineTypes[0].texts[0].at'],
];

describe('wrong files', () => {
  it.each(wrong)('points at %s', (_, extra, where) => {
    const value = JSON.parse(JSON.stringify(drawing(extra)));
    expect(checkDrawing(value).map((p) => p.path)).toEqual([where]);
    expect(validate(value)).toBe(false);
  });
  it.each(wrongTogether)('points at %s', (_, extra, where) => {
    expect(checkDrawing(drawing(extra)).map((p) => p.path)).toEqual([where]);
  });
  it.each([null, 1, [], 'text'])('refuses %j as a file', (value) => expect(checkDrawing(value)).toHaveLength(1));
  it('names the nearest thickness', () => {
    expect(checkDrawing(drawing({ entities: [{ ...line, lineWeight: 0.33 }] }))[0]!.message).toContain('0.35');
  });
  it('stops at 20 problems', () => {
    expect(checkDrawing(drawing({ entities: Array(50).fill({ type: 'line' }) }))).toHaveLength(20);
  });
  it('counts attributes against the limit of 200,000 items', () => {
    const attribute = { tag: 'A', value: '', position: [0, 0, 0], height: 1 };
    const insert = { type: 'insert', layer: 'A', block: 'B', position: [0, 0, 0], attributes: [attribute] };
    const file = (n: number) => drawing({ blocks: [{ name: 'B', basePoint: [0, 0, 0], entities: [] }], entities: Array(n).fill(insert) });
    expect(checkDrawing(file(100_000))).toEqual([]);
    expect(checkDrawing(file(100_001))[0]!.message).toContain('200,002');
  });
});
