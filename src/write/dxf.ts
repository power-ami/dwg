import { ATTACHMENTS, type Entity, type LineWeight, type Point3, type Units } from '../format/types';
import { extents } from './extents';
import type { Full, Prepared } from './prepare';
import template from './template.dxf?raw';

/** DXF codes for units. R2000 has none for US survey feet, which are written as feet. */
const UNITS: Record<Units, number> = { unitless: 0, in: 1, ft: 2, 'us-ft': 2, mm: 4, cm: 5, m: 6 };
/** Handles in the template are below this. */
const FIRST_HANDLE = 0x1000;
/** Fixed handles in the template: its tables, model space and the one plot style. */
const TABLE = { layers: '1', lineTypes: '2', textStyles: '5', blocks: '9' };
const MODEL_SPACE = '17';
const PLOT_STYLE = '13';
/** The longest piece of text in one DXF value of an MTEXT. */
const PIECE = 250;

/** Text as the file's code page holds it, with every other letter as a code. */
const encode = (text: string) =>
  text.replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);

const weight = (w: LineWeight) =>
  w === 'byLayer' ? -1 : w === 'byBlock' ? -2 : w === 'default' ? -3 : Math.round(w * 100);
const lineTypeName = (name: string) => (name === 'byLayer' ? 'ByLayer' : name === 'byBlock' ? 'ByBlock' : encode(name));

/** Cuts text into pieces without cutting a code such as `\U+1EDB` or `\H2x;` near its start. */
function pieces(text: string): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > PIECE) {
    let end = PIECE;
    const code = rest.lastIndexOf('\\', end - 1);
    if (code > end - 8 && code > 0) end = code;
    out.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  return [...out, rest];
}

/**
 * Writes an R2000 DXF. A DWG keeps the texts of a line type one after another and points to each one's
 * place. LibreDWG takes that place from a value which is always 0 in a proper DXF, so the copy for
 * LibreDWG (`forDwg`) differs there.
 */
export function toDxf(drawing: Prepared, forDwg = false): Uint8Array<ArrayBuffer> {
  let lines: string[] = [];
  let last = FIRST_HANDLE;
  const handle = () => (last++).toString(16).toUpperCase();
  /** Adds pairs of a code and a value. */
  const put = (...pairs: (string | number)[]) => {
    for (let i = 0; i < pairs.length; i += 2) lines.push(String(pairs[i]).padStart(3), String(pairs[i + 1]));
  };
  const point = (code: number, [x, y, z]: Point3) => put(code, x, code + 10, y, code + 20, z);
  const done = () => {
    const text = lines.length ? `${lines.join('\n')}\n` : '';
    lines = [];
    return text;
  };
  const record = (type: string, subclass: string, table: string, own = handle()) =>
    put(0, type, 5, own, 330, table, 100, 'AcDbSymbolTableRecord', 100, subclass);

  const parts: Record<string, string> = {};

  const styles = new Map(drawing.textStyles.map((s) => [s.name, handle()]));
  for (const t of drawing.lineTypes) {
    record('LTYPE', 'AcDbLinetypeTableRecord', TABLE.lineTypes);
    put(2, encode(t.name), 70, 0, 3, encode(t.description), 72, 65, 73, t.pattern.length);
    put(40, t.pattern.reduce((sum, x) => sum + Math.abs(x), 0));
    let place = 0;
    t.pattern.forEach((length, i) => {
      const text = t.texts.find((x) => x.at === i);
      put(49, length, 74, text ? 2 : 0);
      if (!text) return;
      const letters = encode(text.text);
      put(75, forDwg ? place : 0, 340, styles.get(text.style)!, 46, text.height, 50, text.rotation);
      put(44, text.offset[0], 45, text.offset[1], 9, letters);
      place += letters.length + 1;
    });
  }
  parts.LINE_TYPES = done();

  for (const s of drawing.textStyles) {
    record('STYLE', 'AcDbTextStyleTableRecord', TABLE.textStyles, styles.get(s.name)!);
    put(2, encode(s.name), 70, 0, 40, 0, 41, s.widthFactor, 50, s.oblique, 71, 0, 42, 1, 3, encode(s.font), 4, '');
  }
  parts.TEXT_STYLES = done();

  for (const l of drawing.layers) {
    record('LAYER', 'AcDbLayerTableRecord', TABLE.layers);
    put(2, encode(l.name), 70, 0, 62, l.visible ? l.color : -l.color, 6, lineTypeName(l.lineType));
    if (!l.plot || l.name === 'Defpoints') put(290, 0);
    put(370, weight(l.lineWeight), 390, PLOT_STYLE);
  }
  parts.LAYERS = done();

  const owners = new Map(drawing.blocks.map((b) => [b.name, handle()]));
  for (const b of drawing.blocks) {
    record('BLOCK_RECORD', 'AcDbBlockTableRecord', TABLE.blocks, owners.get(b.name)!);
    put(2, encode(b.name), 340, 0);
  }
  parts.BLOCK_RECORDS = done();

  const start = (type: string, owner: string, layer: string, item?: Full<Entity>) => {
    const own = handle();
    put(0, type, 5, own, 330, owner, 100, 'AcDbEntity', 8, encode(layer));
    if (!item) return own;
    if (item.lineType !== 'byLayer') put(6, lineTypeName(item.lineType));
    if (item.color !== 'byLayer') put(62, item.color === 'byBlock' ? 0 : item.color);
    if (item.lineTypeScale !== 1) put(48, item.lineTypeScale);
    if (!item.visible) put(60, 1);
    if (item.lineWeight !== 'byLayer') put(370, weight(item.lineWeight));
    return own;
  };
  const look = (t: { rotation: number; widthFactor: number; oblique: number; style: string }) =>
    put(50, t.rotation, 41, t.widthFactor, 51, t.oblique, 7, encode(t.style));

  const entity = (e: Full<Entity>, owner: string) => {
    switch (e.type) {
      case 'line':
        start('LINE', owner, e.layer, e);
        put(100, 'AcDbLine');
        point(10, e.start);
        point(11, e.end);
        break;
      case 'point':
        start('POINT', owner, e.layer, e);
        put(100, 'AcDbPoint');
        point(10, e.position);
        break;
      case 'circle':
      case 'arc':
        start(e.type.toUpperCase(), owner, e.layer, e);
        put(100, 'AcDbCircle');
        point(10, e.center);
        put(40, e.radius);
        if (e.type === 'arc') put(100, 'AcDbArc', 50, e.startAngle, 51, e.endAngle);
        break;
      case 'polyline':
        start('LWPOLYLINE', owner, e.layer, e);
        put(100, 'AcDbPolyline', 90, e.points.length, 70, e.closed ? 1 : 0);
        if (e.width) put(43, e.width);
        if (e.elevation) put(38, e.elevation);
        for (const [x, y, bulge] of e.points as [number, number, number][]) {
          put(10, x, 20, y);
          if (bulge) put(42, bulge);
        }
        break;
      case 'text':
        start('TEXT', owner, e.layer, e);
        put(100, 'AcDbText');
        point(10, e.position);
        put(40, e.height, 1, encode(e.text));
        look(e);
        put(100, 'AcDbText');
        break;
      case 'mtext': {
        start('MTEXT', owner, e.layer, e);
        put(100, 'AcDbMText');
        point(10, e.position);
        put(40, e.height, 41, e.width, 71, ATTACHMENTS.indexOf(e.attachment) + 1, 72, 1);
        const text = pieces(encode(e.text.replaceAll('\n', '\\P')));
        text.forEach((piece, i) => put(i === text.length - 1 ? 1 : 3, piece));
        const turn = (e.rotation * Math.PI) / 180;
        put(7, encode(e.style));
        point(11, [Math.cos(turn), Math.sin(turn), 0]);
        break;
      }
      case 'insert': {
        const own = start('INSERT', owner, e.layer, e);
        put(100, 'AcDbBlockReference');
        if (e.attributes.length) put(66, 1);
        put(2, encode(e.block));
        point(10, e.position);
        put(41, e.scale[0], 42, e.scale[1], 43, e.scale[2], 50, e.rotation);
        if (!e.attributes.length) break;
        for (const a of e.attributes) {
          start('ATTRIB', own, e.layer);
          put(100, 'AcDbText');
          point(10, a.position);
          put(40, a.height, 1, encode(a.value));
          look(a);
          put(100, 'AcDbAttribute', 2, encode(a.tag), 70, a.visible ? 0 : 1);
        }
        start('SEQEND', own, e.layer);
      }
    }
  };

  for (const b of drawing.blocks) {
    const owner = owners.get(b.name)!;
    start('BLOCK', owner, '0');
    put(100, 'AcDbBlockBegin', 2, encode(b.name), 70, b.attributes.length ? 2 : 0);
    point(10, b.basePoint);
    put(3, encode(b.name), 1, '');
    for (const e of b.entities) entity(e, owner);
    for (const a of b.attributes) {
      start('ATTDEF', owner, '0');
      put(100, 'AcDbText');
      point(10, a.position);
      put(40, a.height, 1, '');
      look(a);
      put(100, 'AcDbAttributeDefinition', 3, encode(a.tag), 2, encode(a.tag), 70, a.visible ? 0 : 1);
    }
    start('ENDBLK', owner, '0');
    put(100, 'AcDbBlockEnd');
  }
  parts.BLOCKS = done();
  for (const e of drawing.entities) entity(e, MODEL_SPACE);
  parts.ENTITIES = done();

  const one = (...pairs: (string | number)[]) => {
    put(...pairs);
    return done();
  };
  const { min, max } = extents(drawing) ?? { min: [0, 0, 0], max: [100, 100, 0] };
  parts.UNITS = one(70, UNITS[drawing.units]);
  parts.MEASUREMENT = one(70, drawing.units === 'in' || drawing.units === 'ft' ? 0 : 1);
  parts.LINE_TYPE_SCALE = one(40, drawing.lineTypeScale);
  parts.HANDLES = one(5, (last + 16).toString(16).toUpperCase());
  parts.MIN = one(10, min[0], 20, min[1], 30, min[2]);
  parts.MAX = one(10, max[0], 20, max[1], 30, max[2]);
  parts.VIEW_CENTER = one(12, (min[0] + max[0]) / 2, 22, (min[1] + max[1]) / 2);
  parts.VIEW_HEIGHT = one(40, Math.max(max[1] - min[1], (max[0] - min[0]) / 1.34, 1e-3) * 1.1);

  const text = template.replaceAll('\r', '').split(/\{\{(\w+)\}\}\n/).map((piece, i) => (i % 2 ? parts[piece]! : piece));
  const bytes = new Uint8Array(text.reduce((sum, piece) => sum + piece.length, 0));
  let at = 0;
  // Every letter is below 256 here, and is its own byte in the code page.
  for (const piece of text) for (let i = 0; i < piece.length; i++) bytes[at++] = piece.charCodeAt(i);
  return bytes;
}
