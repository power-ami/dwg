import type { Attribute, Block, Drawing, Entity, Layout, LineWeight, MText, Point2, Skipped, Text, TextStyle, Viewport } from '../format/types';
import { ATTACHMENTS } from '../format/types';
import { colorNumberToRgb } from '../read/colors';
import { hasGlyphs, strokeText } from './font';
import { emptyBox, grow, growBox, isEmpty, mul, pathBox, placed, type Box, type Matrix, type Path } from './geometry';

/** Turns a drawing into things that can be drawn quickly. Coordinates are from `origin`, to keep small numbers small. */

/** A color, line type or thickness: a value of 0 or more, `BY_BLOCK`, or the layer with number `-2 - n`. */
type Source = number;
const BY_BLOCK = -1;
const byLayer = (n: number): Source => -2 - n;
const DEFAULT_WEIGHT = 0.25;

interface Look { layer: number; color: Source; type: Source; weight: Source }
export interface Style { css: string; weight: number; pattern: number[] | null }

export interface Words {
  lines: { text: string; x: number; y: number; width: number; strokes: number[][] | null }[];
  height: number;
  /** For letters that are not drawn as strokes. */
  font: string;
  widthFactor: number;
  slant: number;
}
/** One thing to draw. `m` places it in its item. */
export interface Part extends Look {
  path?: Path;
  words?: Words;
  box: Box;
  m: Matrix | null;
  typeScale: number;
  width: number;
  /** The layers of the blocks inside the item that hold this part. It shows only when these show too. */
  under?: number[];
  /** The style from the last item that used this part. */
  known: number;
  style: Style | null;
}
export interface Shape { parts: Part[]; box: Box }

export interface Item extends Look {
  entity: Entity | Viewport;
  /** Its name when it is an attribute's place in a block. */
  tag?: string;
  shape: Shape;
  /** Places the shape. Attributes of a block are placed already. */
  m: Matrix | null;
  attributes: Shape | null;
  box: Box;
  look: number;
}
export interface LayerView {
  name: string; color: number; lineType: string; lineWeight: LineWeight;
  on: boolean;
  /** Items on it, not counting those inside blocks. */
  count: number;
  /** Nothing uses it, not even inside a block. */
  empty: boolean;
}
/** A window on a sheet. `m` takes places in the drawing to the sheet, `scale` times as large. */
export interface Window { item: Item; box: Box; m: Matrix; scale: number; hidden: Set<number> }
export interface Mark { type: string; reason: string; at: Point2 }

/** Blocks inside blocks can multiply without end. */
const MAX_PARTS = 1_000_000;

const key = (name: string) => name.toLowerCase();
const shapeOf = (parts: Part[]): Shape => {
  const box = emptyBox();
  for (const p of parts) growBox(box, p.box, p.m ?? undefined);
  return { parts, box };
};

const NAMED: Record<number, string> = {
  1: '#ff5a52', 2: '#ffe14d', 3: '#4fd66b', 4: '#4fd9e6', 5: '#7a92ff', 6: '#ee6bee', 7: '#f5f5f3', 8: '#9a9a95', 9: '#c4c4c0',
};
/** An AutoCAD color as it is shown on the dark drawing. Dark colors are lifted until they can be seen. */
export function screenColor(n: number): string {
  if (NAMED[n]) return NAMED[n];
  let [r, g, b] = colorNumberToRgb(n);
  const light = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
  if (light < 0.4) [r, g, b] = [r, g, b].map((v) => Math.round(v + ((255 - v) * (0.4 - light)) / (1 - light))) as [number, number, number];
  return `rgb(${r}, ${g}, ${b})`;
}

/** A pattern as dash, gap, dash, gap. It is drawn without end, so it may start anywhere in it. */
export function dashes(pattern: number[]): number[] | null {
  const out: number[] = [];
  const first = pattern.findIndex((v) => v >= 0);
  if (first < 0) return null;
  for (const v of [...pattern.slice(first), ...pattern.slice(0, first)]) {
    const gap = out.length % 2 === 1;
    if (v < 0 === gap) out.push(Math.abs(v));
    else if (out.length) out[out.length - 1]! += Math.abs(v);
  }
  if (out.length > 1 && out.length % 2) out.push(0);
  return out.some((v, i) => i % 2 && v) ? out : null;
}

/** The codes that AutoCAD draws as symbols. */
const symbols = (text: string) =>
  text.replace(/%%([cdpuok%])|\\U\+([0-9a-f]{4})/gi, (_, code?: string, hex?: string) =>
    hex ? String.fromCharCode(parseInt(hex, 16)) : ({ c: 'Ø', d: '°', p: '±', '%': '%' }[code!.toLowerCase()] ?? ''));

const REAL_FONT = /\.(ttf|ttc|otf)$/i;
/** Capitals are 72 high in a font of 100. */
export const CAPITAL = 0.72;
const family = (font: string) => (REAL_FONT.test(font) ? `"${font.replace(REAL_FONT, '').replace(/["\\\n]/g, '')}", Arial, sans-serif` : 'Arial, sans-serif');
let ruler: CanvasRenderingContext2D | null | undefined;
function measure(text: string, font: string): number {
  ruler ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ruler) return text.length * 0.7;
  ruler.font = font;
  return ruler.measureText(text).width / 100 / CAPITAL;
}

export interface Contents {
  entities: (Entity | Viewport)[];
  tags?: Map<Entity | Viewport, string>;
  skipped?: Skipped[];
  /** For a sheet: its paper, and the drawing that its windows show. */
  paper?: Layout['paper'];
  model?: Scene;
}

/** What a block holds, with its attributes drawn as their tags. */
export function blockContents(block: Block): Contents {
  const tags = new Map<Entity, string>();
  for (const { tag, ...a } of block.attributes ?? []) tags.set({ ...a, type: 'text', layer: '0', text: tag }, tag);
  return { entities: [...block.entities, ...tags.keys()], tags, skipped: block.skipped };
}

export class Scene {
  items: Item[] = [];
  layers: LayerView[] = [];
  marks: Mark[] = [];
  blocks: { name: string; count: number }[] = [];
  windows: Window[] = [];
  box = emptyBox();
  origin: Point2 = [0, 0];

  private layerNumbers = new Map<string, number>();
  private layerLooks: { type: number; weight: number }[] = [];
  private types = new Map<string, number>();
  private patterns: (number[] | null)[] = [null];
  private fonts = new Map<string, TextStyle>();
  private definitions = new Map<string, Block>();
  private shapes = new Map<string, Shape>();
  private looks = new Map<string, number>();
  private styles = new Map<string, Style>();
  private partCount = 0;

  constructor(readonly drawing: Drawing, readonly contents: Contents = drawing) {
    for (const t of drawing.lineTypes ?? []) {
      this.types.set(key(t.name), this.patterns.length);
      const pattern = dashes(t.pattern);
      this.patterns.push(pattern && pattern.map((v) => v * (drawing.lineTypeScale ?? 1)));
    }
    for (const s of drawing.textStyles ?? []) this.fonts.set(key(s.name), s);
    for (const b of drawing.blocks ?? []) this.definitions.set(key(b.name), b);
    for (const l of drawing.layers ?? [])
      this.addLayer({ name: l.name, color: l.color, lineType: l.lineType ?? 'Continuous', lineWeight: l.lineWeight ?? 'default', on: l.visible !== false, count: 0, empty: true });

    // Every scene of a drawing has the same layers in the same order.
    for (const list of [drawing, ...(drawing.blocks ?? []), ...(drawing.layouts ?? [])]) for (const e of list.entities) {
      this.layer(e.layer);
      if (e.type === 'viewport') e.hiddenLayers?.forEach((name) => this.layer(name));
    }

    const first = !contents.paper && contents.entities.find((e) => e.visible !== false);
    if (first) this.origin = this.start(first);
    const counts = new Map<string, number>();
    for (const e of contents.entities) {
      const layer = this.layers[this.layer(e.layer)]!;
      layer.count++;
      layer.empty = false;
      if (e.visible === false) continue;
      if (e.type === 'insert') {
        const name = this.definitions.get(key(e.block))?.name ?? e.block;
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
      this.add(e, contents.tags?.get(e));
    }
    // On layer 0 in a block, an item takes the layer that the block is placed on.
    for (const b of drawing.blocks ?? []) for (const e of b.entities) if (e.layer !== '0') this.layers[this.layer(e.layer)]!.empty = false;
    const { paper, model } = contents;
    if (paper) growBox(this.box, [0, 0, ...paper.size]);
    if (model && this.windows.length)
      for (const [n, layer] of this.layers.entries()) {
        layer.count += model.layers[n]!.count;
        layer.empty &&= model.layers[n]!.empty;
      }
    this.blocks = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    for (const s of contents.skipped ?? [])
      for (const [x, y] of s.positions) this.marks.push({ type: s.type, reason: s.reason, at: [x - this.origin[0], y - this.origin[1]] });
  }

  /** Where an item is. */
  start(e: Entity | Viewport): Point2 {
    const [x, y] = e.type === 'polyline' ? e.points[0]! : e.type === 'line' ? e.start : 'center' in e ? e.center : e.position;
    return [x, y];
  }

  /** A text style's font file. */
  fontOf(style = 'Standard') {
    return this.fonts.get(key(style))?.font ?? 'txt';
  }
  get hasLineTypeText() {
    return !!this.drawing.lineTypes?.some((t) => t.texts?.length);
  }

  private addLayer(view: LayerView) {
    const n = this.layers.length;
    this.layerNumbers.set(key(view.name), n);
    this.layers.push(view);
    this.layerLooks.push({
      type: this.types.get(key(view.lineType)) ?? 0,
      weight: typeof view.lineWeight === 'number' ? view.lineWeight : DEFAULT_WEIGHT,
    });
    return n;
  }
  layer(name: string): number {
    return this.layerNumbers.get(key(name)) ?? this.addLayer({ name, color: 7, lineType: 'Continuous', lineWeight: 'default', on: true, count: 0, empty: true });
  }

  private look(e: Entity | Viewport): Look {
    const layer = this.layer(e.layer);
    const source = (value: string | number | undefined, known: (v: string | number) => number): Source => {
      const word = typeof value === 'string' ? key(value) : value;
      return word === undefined || word === 'bylayer' ? byLayer(layer) : word === 'byblock' ? BY_BLOCK : known(word);
    };
    return {
      layer,
      color: source(e.color, Number),
      type: source(e.lineType, (v) => this.types.get(String(v)) ?? 0),
      weight: source(e.lineWeight, (v) => (typeof v === 'number' ? v : DEFAULT_WEIGHT)),
    };
  }
  /** How something in a block looks when the block is placed with the look `outer`. */
  private inside(part: Look, outer: Look): Look {
    const zero = this.layerNumbers.get('0');
    const from = (source: Source, block: Source): Source =>
      source === BY_BLOCK ? block : zero !== undefined && source === byLayer(zero) ? byLayer(outer.layer) : source;
    return {
      layer: part.layer === zero ? outer.layer : part.layer,
      color: from(part.color, outer.color), type: from(part.type, outer.type), weight: from(part.weight, outer.weight),
    };
  }
  /** Whether a part shows, with the layers that are `on`. */
  shows(part: Part, item: Item, on: boolean[]): boolean {
    const zero = this.layerNumbers.get('0');
    const isOn = (layer: number) => on[layer === zero ? item.layer : layer]!;
    return isOn(part.layer) && (!part.under || part.under.every(isOn));
  }
  style(part: Part, item: Item): Style {
    if (part.known === item.look) return part.style!;
    const look = this.inside(part, item);
    const color = look.color > 0 ? look.color : look.color === BY_BLOCK ? 7 : this.layers[-2 - look.color]!.color;
    const type = look.type >= 0 ? look.type : look.type === BY_BLOCK ? 0 : this.layerLooks[-2 - look.type]!.type;
    const weight = look.weight >= 0 ? look.weight : look.weight === BY_BLOCK ? DEFAULT_WEIGHT : this.layerLooks[-2 - look.weight]!.weight;
    const name = `${color}|${type}|${weight}`;
    let style = this.styles.get(name);
    if (!style) this.styles.set(name, (style = { css: screenColor(color), weight, pattern: this.patterns[type]! }));
    part.known = item.look;
    return (part.style = style);
  }

  private add(e: Entity | Viewport, tag?: string) {
    const look = this.look(e);
    const name = `${look.layer}|${look.color}|${look.type}|${look.weight}`;
    if (!this.looks.has(name)) this.looks.set(name, this.looks.size + 1);
    const [ox, oy] = this.origin;
    const box = emptyBox();
    let shape: Shape;
    let m: Matrix | null = null;
    let attributes: Shape | null = null;
    if (e.type === 'insert') {
      shape = this.block(e.block);
      m = this.place(e, ox, oy);
      growBox(box, shape.box, m);
      const shown = this.attributeParts(e.attributes, look, ox, oy);
      if (shown.length) growBox(box, (attributes = shapeOf(shown)).box);
      // An empty block can still be found.
      if (isEmpty(box)) grow(box, m[4], m[5]);
    } else {
      shape = shapeOf(this.parts(e, ox, oy));
      growBox(box, shape.box);
    }
    growBox(this.box, box);
    const item: Item = { entity: e, ...(tag !== undefined && { tag }), shape, m, attributes, box, look: this.looks.get(name)!, ...look };
    this.items.push(item);
    if (e.type === 'viewport' && this.contents.model) this.windows.push(this.window(e, item, this.contents.model));
  }

  private window(e: Viewport, item: Item, model: Scene): Window {
    const scale = e.height / e.viewHeight;
    const [x, y] = e.viewCenter;
    const turned = mul(placed(e.center[0], e.center[1], e.twist), [scale, 0, 0, scale, 0, 0]);
    return {
      item, scale, box: item.box, hidden: new Set((e.hiddenLayers ?? []).map((name) => this.layer(name))),
      m: mul(turned, [1, 0, 0, 1, model.origin[0] - x, model.origin[1] - y]),
    };
  }
  private place(e: Entity & { type: 'insert' }, ox: number, oy: number): Matrix {
    const [sx, sy] = e.scale ?? [1, 1];
    const [bx, by] = this.definitions.get(key(e.block))?.basePoint ?? [0, 0];
    return mul(placed(e.position[0] - ox, e.position[1] - oy, e.rotation), [sx, 0, 0, sy, -bx * sx, -by * sy]);
  }
  private block(name: string): Shape {
    const known = this.shapes.get(key(name));
    if (known) return known;
    // In case a block holds itself.
    this.shapes.set(key(name), { parts: [], box: emptyBox() });
    const parts: Part[] = [];
    for (const e of this.definitions.get(key(name))?.entities ?? []) if (e.visible !== false) for (const p of this.parts(e, 0, 0)) parts.push(p);
    const shape = shapeOf(parts);
    this.shapes.set(key(name), shape);
    return shape;
  }

  private part(e: Entity | Viewport, look: Look, more: Pick<Part, 'box'> & Partial<Part>): Part {
    if (++this.partCount > MAX_PARTS) throw new Error('Too many parts to show');
    return { ...look, m: null, typeScale: e.lineTypeScale ?? 1, width: 0, known: 0, style: null, ...more };
  }
  private parts(e: Entity | Viewport, ox: number, oy: number): Part[] {
    const look = this.look(e);
    const path = (points: number[], width = 0) => {
      const p = Float64Array.from(points);
      const [left, bottom, right, top] = pathBox(p);
      const half = width / 2;
      return [this.part(e, look, { path: p, box: [left - half, bottom - half, right + half, top + half], width })];
    };
    switch (e.type) {
      case 'line': return path([e.start[0] - ox, e.start[1] - oy, 0, e.end[0] - ox, e.end[1] - oy, 0]);
      case 'polyline': {
        const points = e.closed ? [...e.points, e.points[0]!] : e.points;
        return path(points.flatMap(([x, y, bulge]) => [x - ox, y - oy, bulge ?? 0]), e.width);
      }
      case 'circle': {
        const [x, y] = [e.center[0] - ox, e.center[1] - oy];
        return path([x + e.radius, y, 1, x - e.radius, y, 1, x + e.radius, y, 0]);
      }
      case 'arc': {
        const turn = (((e.endAngle - e.startAngle) % 360) + 360) % 360 || 360;
        const points: number[] = [];
        // In two halves, because one bulge cannot hold a full circle.
        for (const at of [0, 0.5, 1]) {
          const angle = ((e.startAngle + turn * at) * Math.PI) / 180;
          points.push(e.center[0] - ox + e.radius * Math.cos(angle), e.center[1] - oy + e.radius * Math.sin(angle), at < 1 ? Math.tan((turn * Math.PI) / 180 / 8) : 0);
        }
        return path(points);
      }
      case 'point': return path([e.position[0] - ox, e.position[1] - oy, 0]);
      case 'viewport': {
        const [x, y, w, h] = [e.center[0] - ox, e.center[1] - oy, e.width / 2, e.height / 2];
        return path([x - w, y - h, 0, x + w, y - h, 0, x + w, y + h, 0, x - w, y + h, 0, x - w, y - h, 0]);
      }
      case 'text': case 'mtext': return [this.part(e, look, { ...this.words(e), m: placed(e.position[0] - ox, e.position[1] - oy, e.rotation) })];
      case 'insert': {
        const m = this.place(e, ox, oy);
        const zero = this.layerNumbers.get('0');
        const inner = this.block(e.block).parts.map((p) =>
          this.part(e, this.inside(p, look), { path: p.path, words: p.words, box: p.box, m: p.m ? mul(m, p.m) : m, typeScale: p.typeScale, width: p.width,
            under: [...new Set([look.layer, ...(p.under ?? []).map((layer) => (layer === zero ? look.layer : layer))])],
          }));
        return [...inner, ...this.attributeParts(e.attributes, look, ox, oy)];
      }
    }
  }
  private attributeParts(attributes: Attribute[] | undefined, look: Look, ox: number, oy: number): Part[] {
    return (attributes ?? [])
      .filter((a) => a.visible !== false && a.value.trim())
      .map((a) => {
        const text: Text = { ...a, type: 'text', layer: '', text: a.value };
        return this.part(text, look, { ...this.words(text), m: placed(a.position[0] - ox, a.position[1] - oy, a.rotation) });
      });
  }

  private words(e: Text | MText): { words: Words; box: Box } {
    const style = this.fonts.get(key(e.style ?? 'Standard'));
    const name = this.fontOf(e.style);
    const many = e.type === 'mtext';
    const widthFactor = (many ? style?.widthFactor : e.widthFactor) ?? 1;
    const slant = Math.tan((((many ? style?.oblique : e.oblique) ?? 0) * Math.PI) / 180);
    const font = `100px ${family(name)}`;
    const size = e.height * widthFactor;
    const letters = REAL_FONT.test(name) ? () => false : hasGlyphs;
    const widthOf = (text: string) => (letters(text) ? strokeText(text).width : measure(text, font)) * size;

    let lines = symbols(e.text).split('\n');
    if (many && e.width > 0)
      lines = lines.flatMap((line) => {
        if (widthOf(line) <= e.width) return [line];
        const out: string[] = [];
        for (const word of line.split(' ')) {
          const longer = out.length ? `${out.at(-1)} ${word}` : word;
          if (out.length && widthOf(longer) <= e.width) out[out.length - 1] = longer;
          else out.push(word);
        }
        return out;
      });
    // Text hangs from its first line, except plain text, which stands on its position.
    const spot = many ? Math.max(0, ATTACHMENTS.indexOf(e.attachment ?? 'topLeft')) : -1;
    const step = (e.height * 5) / 3;
    const deep = (lines.length - 1) * step;
    const top = spot < 0 ? 0 : [-e.height, (deep - e.height) / 2, deep][Math.floor(spot / 3)]!;
    const box = emptyBox();
    const words: Words = {
      height: e.height, font, widthFactor, slant,
      lines: lines.map((text, i) => {
        const strokes = letters(text) ? strokeText(text).strokes : null;
        const width = widthOf(text);
        const x = spot < 0 ? 0 : (-width * (spot % 3)) / 2;
        const y = top - i * step;
        grow(box, x, y - e.height * 0.25);
        grow(box, x + width, y + e.height);
        return { text, x, y, width, strokes };
      }),
    };
    return { words, box };
  }

  /** Items whose text, block name or attribute value holds the words. Exact matches come alone. */
  find(words: string): Item[] {
    const wanted = words.trim().toLowerCase();
    if (!wanted) return [];
    const exact: Item[] = [];
    const part: Item[] = [];
    for (const item of this.items) {
      const e = item.entity;
      const texts = e.type === 'insert' ? [e.block, ...(e.attributes ?? []).map((a) => a.value)] : e.type === 'text' || e.type === 'mtext' ? [e.text] : [];
      const lower = texts.map((t) => t.trim().toLowerCase());
      if (lower.includes(wanted)) exact.push(item);
      else if (lower.some((t) => t.includes(wanted))) part.push(item);
    }
    return exact.length ? exact : part;
  }
}
