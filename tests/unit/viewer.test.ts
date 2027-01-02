import { describe, expect, it } from 'vitest';
import type { Block, Drawing, Entity } from '../../src/format/types';
import { clip, pathBox, trace, SAME } from '../../src/viewer/geometry';
import { blockContents, dashes, Scene, screenColor } from '../../src/viewer/scene';
import { DRAWINGS } from '../drawings';

const drawing = (extra: Partial<Drawing>): Drawing => ({ format: 'powerami-dwg', version: '1.0', units: 'ft', entities: [], ...extra });
const near = (box: readonly number[], expected: number[]) => expected.forEach((v, i) => expect(box[i]).toBeCloseTo(v, 6));
const line = (layer: string, extra: object = {}): Entity => ({ type: 'line', layer, start: [0, 0, 0], end: [1, 0, 0], ...extra });

describe('geometry', () => {
  it('measures arcs by their real edges', () => {
    // A half circle above the line from (1, 0) to (-1, 0), and the other way around.
    near(pathBox(Float64Array.from([1, 0, 1, -1, 0, 0])), [-1, 0, 1, 1]);
    near(pathBox(Float64Array.from([1, 0, -1, -1, 0, 0])), [-1, -1, 1, 0]);
    near(pathBox(Float64Array.from([1, 0, Math.tan(Math.PI / 8), 0, 1, 0])), [0, 0, 1, 1]);
  });
  it('keeps every point of an arc on it, and uses more of them when zoomed in', () => {
    const points = (scale: number) => {
      const out: number[] = [];
      trace(Float64Array.from([1, 0, 1, -1, 0, 0]), SAME, scale, (x, y) => out.push(Math.hypot(x, y)));
      return out;
    };
    for (const r of points(100)) expect(r).toBeCloseTo(1, 9);
    expect(points(1000).length).toBeGreaterThan(points(1).length * 5);
  });
  it('clips lines', () => {
    expect(clip(-10, 5, 10, 5, [0, 0, 5, 10])).toEqual([0.5, 0.75]);
    expect(clip(-10, 50, 10, 50, [0, 0, 5, 10])).toBeNull();
    expect(clip(1, 1, 1, 1, [0, 0, 5, 10])).toEqual([0, 1]);
  });
});

describe('scene', () => {
  it('draws every test drawing, at its own size', () => {
    for (const [name, make] of Object.entries(DRAWINGS)) {
      const scene = new Scene(make());
      expect(scene.items.length, name).toBe(make().entities.filter((e) => e.visible !== false).length);
      for (const item of scene.items) for (const part of item.shape.parts) expect(scene.style(part, item).css, name).toMatch(/^(#|rgb)/);
      if (scene.items.length) expect(scene.box.every(Number.isFinite), name).toBe(true);
    }
  });

  it('takes looks from layers and blocks as AutoCAD does', () => {
    const blocks: Block[] = [
      { name: 'IN', basePoint: [0, 0, 0], entities: [line('0'), line('0', { color: 'byBlock', lineWeight: 'byBlock' }), line('B', { color: 'byBlock' }), line('B'), line('0', { color: 5 })] },
      // Around it, a block that gives it another layer, color and thickness.
      { name: 'OUT', basePoint: [0, 0, 0], entities: [{ type: 'insert', layer: 'C', block: 'in', position: [0, 0, 0], color: 6, lineWeight: 0.5 }] },
    ];
    const scene = new Scene(drawing({
      layers: [{ name: '0', color: 7 }, { name: 'A', color: 1, lineWeight: 0.35 }, { name: 'B', color: 2 }, { name: 'C', color: 3 }],
      blocks,
      entities: [
        { type: 'insert', layer: 'a', block: 'IN', position: [0, 0, 0], color: 4 },
        { type: 'insert', layer: 'A', block: 'OUT', position: [0, 0, 0], color: 4 },
        { type: 'insert', layer: 'A', block: 'IN', position: [0, 0, 0] },
      ],
    }));
    const looks = (n: number) => scene.items[n]!.shape.parts.map((p) => scene.style(p, scene.items[n]!).css);
    const colors = (...n: number[]) => n.map(screenColor);
    expect(looks(0)).toEqual(colors(1, 4, 4, 2, 5));
    expect(looks(1)).toEqual(colors(3, 6, 6, 2, 5));
    expect(looks(2)).toEqual(colors(1, 1, 1, 2, 5));
    expect(scene.style(scene.items[1]!.shape.parts[1]!, scene.items[1]!).weight).toBe(0.5);
    expect(scene.style(scene.items[0]!.shape.parts[1]!, scene.items[0]!).weight).toBe(0.35);
    // Layer 0 inside a block shows with the block's layer, and B with its own.
    const shown = (n: number, ...off: string[]) => scene.items[n]!.shape.parts.map((p) => scene.shows(p, scene.items[n]!, scene.layers.map((l) => !off.includes(l.name))));
    expect(shown(0)).toEqual([true, true, true, true, true]);
    expect(shown(0, 'B')).toEqual([true, true, false, false, true]);
    expect(shown(0, 'A')).toEqual([false, false, true, true, false]);
    // A block inside another is hidden with its own layer, whatever its contents are on.
    expect(shown(1, 'C')).toEqual([false, false, false, false, false]);
    expect(scene.layers.map((l) => [l.name, l.count, l.empty])).toEqual([['0', 0, true], ['A', 3, false], ['B', 0, false], ['C', 0, false]]);
  });

  it('places blocks inside blocks, turned, mirrored and with unequal scales', () => {
    const scene = new Scene(drawing({
      blocks: [
        { name: 'IN', basePoint: [5, 5, 0], entities: [{ type: 'line', layer: '0', start: [5, 5, 0], end: [7, 6, 0] }] },
        { name: 'OUT', basePoint: [0, 0, 0], entities: [{ type: 'insert', layer: '0', block: 'IN', position: [10, 0, 0], rotation: 90 }] },
      ],
      entities: [{ type: 'insert', layer: '0', block: 'OUT', position: [1000, 2000, 0], scale: [-2, 3, 1] }],
    }));
    // (2, 1) turned is (-1, 2), moved is (9, 2), and scaled is (-18, 6). The start is (-20, 0).
    near(scene.items[0]!.box, [-20, 0, -18, 6]);
    expect(scene.origin).toEqual([1000, 2000]);
  });

  it('counts the width of a polyline in its size', () => {
    const wide = { type: 'polyline', layer: '0', points: [[0, 0], [100, 0]], width: 20 } as Entity;
    near(new Scene(drawing({ entities: [wide] })).items[0]!.box, [-10, -10, 110, 10]);
  });
  it('refuses blocks that multiply without end, and a block that holds itself', () => {
    const copies = (block: string): Entity[] => Array.from({ length: 20 }, () => ({ type: 'insert', layer: '0', block, position: [0, 0, 0] }));
    const blocks: Block[] = [{ name: 'B0', basePoint: [0, 0, 0], entities: [line('0')] }];
    for (let n = 1; n < 9; n++) blocks.push({ name: `B${n}`, basePoint: [0, 0, 0], entities: copies(`B${n - 1}`) });
    expect(() => new Scene(drawing({ blocks, entities: copies('B8') }))).toThrow(/Too many/);
    expect(new Scene(drawing({ blocks: [{ name: 'X', basePoint: [0, 0, 0], entities: copies('X') }], entities: copies('X') })).items).toHaveLength(20);
  });

  it('breaks long paragraphs, and places each corner', () => {
    const text = (attachment: string, width: number): Entity => ({ type: 'mtext', layer: '0', position: [0, 0, 0], height: 1, width, text: 'ONE TWO THREE\nFOUR', attachment } as Entity);
    const scene = new Scene(drawing({ entities: [text('topLeft', 0), text('topLeft', 7), text('bottomRight', 7), text('middleCenter', 7)] }));
    const words = scene.items.map((i) => i.shape.parts[0]!.words!);
    expect(words[0]!.lines.map((l) => l.text)).toEqual(['ONE TWO THREE', 'FOUR']);
    expect(words[1]!.lines.map((l) => l.text)).toEqual(['ONE TWO', 'THREE', 'FOUR']);
    expect(words[1]!.lines[0]!.y).toBe(-1);
    expect(words[2]!.lines[2]!.y).toBeCloseTo(0);
    expect(words[2]!.lines[2]!.x).toBeCloseTo(-words[2]!.lines[2]!.width);
    expect(words[3]!.lines[1]!.y).toBeCloseTo(-0.5);
  });

  it('shows the codes of plain text as symbols, and letters that the CAD font lacks', () => {
    const text = (value: string): Entity => ({ type: 'text', layer: '0', position: [0, 0, 0], height: 1, text: value });
    const scene = new Scene(drawing({ entities: [text('%%c6 25%%d %%p1 %%uA%%u'), text('Cọc thép số 1')] }));
    const [symbols, vietnamese] = scene.items.map((i) => i.shape.parts[0]!.words!.lines[0]!);
    expect(symbols!.text).toBe('Ø6 25° ±1 A');
    expect(symbols!.strokes).not.toBeNull();
    expect(vietnamese!.strokes).toBeNull();
  });

  it('finds exact matches first, and lists blocks by use', () => {
    const pile = (id: string, block = 'P'): Entity => ({ type: 'insert', layer: '0', block, position: [0, 0, 0], attributes: [{ tag: 'ID', value: id, position: [0, 0, 0], height: 1 }] });
    const scene = new Scene(drawing({
      blocks: ['P', 'Q'].map((name) => ({ name, basePoint: [0, 0, 0], entities: [] })),
      entities: [pile('A-1', 'Q'), pile('A-10'), pile('A-11'), { type: 'text', layer: '0', position: [0, 0, 0], height: 1, text: 'see a-10' }],
    }));
    const found = (words: string) => scene.find(words).map((i) => scene.items.indexOf(i));
    expect(found('a-1')).toEqual([0]);
    expect(found('A-10 ')).toEqual([1]);
    expect(found('-1')).toEqual([0, 1, 2, 3]);
    expect(found(' ')).toEqual([]);
    expect(scene.blocks).toEqual([{ name: 'P', count: 2 }, { name: 'Q', count: 1 }]);
  });

  it('shows a block with its tags and its own left-out items', () => {
    const block: Block = { name: 'P', basePoint: [1, 1, 0], entities: [line('A')], attributes: [{ tag: 'ID', position: [2, 2, 0], height: 1 }], skipped: [{ type: 'HATCH', count: 2, reason: 'not supported', positions: [[3, 4]] }] };
    const scene = new Scene(drawing({ blocks: [block] }), blockContents(block));
    expect(scene.items.map((i) => i.tag)).toEqual([undefined, 'ID']);
    expect(scene.marks).toEqual([{ type: 'HATCH', reason: 'not supported', at: [3, 4] }]);
  });

  it('shows a sheet whose window hides a layer that is not in the drawing', () => {
    const window = { type: 'viewport', layer: '0', center: [5, 5, 0], width: 8, height: 8, viewCenter: [0, 0], viewHeight: 8, hiddenLayers: ['NOWHERE'] } as const;
    const paper = { size: [10, 10], unit: 'in' } as const;
    const plan = drawing({ entities: [line('A')], layouts: [{ name: 'S', paper, entities: [window] }] } as unknown as Partial<Drawing>);
    const { entities } = plan.layouts![0]!;
    const model = new Scene(plan);
    const sheet = new Scene(plan, { paper: plan.layouts![0]!.paper, entities, model });
    expect(sheet.layers.map((l) => l.name)).toEqual(model.layers.map((l) => l.name));
    expect([...sheet.windows[0]!.hidden].map((n) => sheet.layers[n]!.name)).toEqual(['NOWHERE']);
  });
  it('shows the drawing through the windows of a sheet, turned and at their scale', () => {
    const plan = DRAWINGS['a plan with sheets']!();
    const model = new Scene(plan);
    const { paper, entities } = plan.layouts![1]!;
    const sheet = new Scene(plan, { paper, entities, model });
    expect(sheet.windows).toHaveLength(2);
    const [first, second] = sheet.windows;
    const on = ([a, b, c, d, e, f]: readonly number[], [x, y]: readonly number[]) => [a! * x! + c! * y! + e!, b! * x! + d! * y! + f!];
    const from = (x: number, y: number) => [2345678.125 + x - model.origin[0], 6789012.875 + y - model.origin[1]];
    // 24 ft is 16 in tall, so 12 ft east is 8 in to the right.
    near(on(first!.m, from(0, 0)), [10, 14]);
    near(on(first!.m, from(12, 0)), [18, 14]);
    // 120 ft is 12 in tall, turned 30 degrees.
    near(on(second!.m, from(100, 30)), [27, 14]);
    near(on(second!.m, from(110, 30)), [27 + Math.cos(Math.PI / 6), 14.5]);
    expect([...second!.hidden].map((n) => sheet.layers[n]!.name)).toEqual(['C-FENC', 'Tên lớp']);
    expect(sheet.layers.map((l) => l.name)).toEqual(model.layers.map((l) => l.name));
    expect(sheet.layers.find((l) => l.name === 'S-PILE')).toMatchObject({ count: 24, empty: false });
    near(sheet.box, [0, 0, 36, 24]);
  });

  it('turns patterns into dashes and gaps', () => {
    expect(dashes([0.5, -0.25, 0, -0.25])).toEqual([0.5, 0.25, 0, 0.25]);
    expect(dashes([-1, 2])).toEqual([2, 1]);
    expect(dashes([1, 1, -1])).toEqual([2, 1]);
    expect(dashes([1, -1, 2])).toEqual([1, 1, 2, 0]);
    expect(dashes([])).toBeNull();
    expect(dashes([1])).toBeNull();
  });
});
