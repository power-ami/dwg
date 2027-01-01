import { moveItem } from '../format/move';
import { ATTACHMENTS, type Entity, type LineWeight, type Point3, type Units, type Viewport } from '../format/types';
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
const LAYOUT_LIST = 'D';
/** The first sheet's block and its page setup are in the template too. */
const FIRST_SHEET = { block: '1B', layout: '1E' };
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

  const layers = new Map(drawing.layers.map((l) => [l.name, handle()]));
  for (const l of drawing.layers) {
    record('LAYER', 'AcDbLayerTableRecord', TABLE.layers, layers.get(l.name)!);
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
  const sheets = drawing.layouts.map((sheet, i) => ({
    ...sheet, tab: i + 1, blockName: i ? `*Paper_Space${i - 1}` : '*Paper_Space',
    block: i ? handle() : FIRST_SHEET.block, layout: i ? handle() : FIRST_SHEET.layout,
  }));
  for (const s of sheets.slice(1)) {
    record('BLOCK_RECORD', 'AcDbBlockTableRecord', TABLE.blocks, s.block);
    put(2, s.blockName, 340, s.layout);
  }
  parts.BLOCK_RECORDS = done();

  let onSheet = false;
  const start = (type: string, owner: string, layer: string, item?: Full<Entity | Viewport>) => {
    const own = handle();
    put(0, type, 5, own, 330, owner, 100, 'AcDbEntity');
    if (onSheet) put(67, 1);
    put(8, encode(layer));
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

  let windows = 0;
  const entity = (e: Full<Entity | Viewport>, owner: string) => {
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
        break;
      }
      case 'viewport': {
        const turn = (e.twist * Math.PI) / 180;
        // DWG keeps the middle of the view as it is after the turn.
        const [x, y] = e.viewCenter;
        const view = [Math.cos(turn) * x - Math.sin(turn) * y, Math.sin(turn) * x + Math.cos(turn) * y] as const;
        start('VIEWPORT', owner, e.layer, e);
        put(100, 'AcDbViewport');
        point(10, e.center);
        windows++;
        put(40, e.width, 41, e.height, 68, windows, 69, windows, 12, view[0], 22, view[1]);
        put(13, 0, 23, 0, 14, 10, 24, 10, 15, 10, 25, 10, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0);
        put(42, 50, 43, 0, 44, 0, 45, e.viewHeight, 50, 0, 51, e.twist, 72, 1000);
        for (const name of e.hiddenLayers) put(331, layers.get(name)!);
        put(90, 0x8000 | 0x20 | (e.locked ? 0x4000 : 0), 1, '', 281, 0, 71, 1, 74, 0);
        put(110, 0, 120, 0, 130, 0, 111, 1, 121, 0, 131, 0, 112, 0, 122, 1, 132, 0, 79, 0, 146, 0);
        if (!e.hiddenLayers.length) break;
        // R2000 keeps the layers hidden in one viewport in extra data, after a copy of its settings.
        put(1001, 'ACAD', 1000, 'MVIEW', 1002, '{', 1070, 16, 1010, 0, 1020, 0, 1030, 0, 1010, 0, 1020, 0, 1030, 1);
        put(1040, e.twist, 1040, e.viewHeight, 1040, view[0], 1040, view[1], 1040, 50, 1040, 0, 1040, 0);
        put(1070, 0, 1070, 1000, 1070, 1, 1070, 1, 1070, 0, 1070, 0, 1070, 0, 1070, 0);
        put(1040, 0, 1040, 0, 1040, 0, 1040, 10, 1040, 10, 1040, 10, 1040, 10, 1070, 0, 1002, '{');
        for (const name of e.hiddenLayers) put(1003, encode(name));
        put(1002, '}', 1002, '}');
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
  /** AutoCAD counts a sheet's places from the corner of the part that prints. */
  const sheetItems = ({ paper: { size: [w, h], margins: [left, bottom] }, entities, block }: (typeof sheets)[number]) => {
    onSheet = true;
    windows = 0;
    // Each sheet starts with a viewport for the sheet itself.
    const center: Point3 = [w / 2 - left, h / 2 - bottom, 0];
    entity({
      type: 'viewport', layer: '0', color: 'byLayer', lineType: 'byLayer', lineWeight: 'byLayer', lineTypeScale: 1, visible: true,
      center, width: w * 1.1, height: h * 1.1, viewCenter: [center[0], center[1]], viewHeight: h * 1.1, twist: 0, hiddenLayers: [], locked: false,
    }, block);
    for (const e of entities) entity(moveItem(e as Entity | Viewport, -left, -bottom) as Full<Entity | Viewport>, block);
  };
  for (const s of sheets.slice(1)) {
    onSheet = true;
    start('BLOCK', s.block, '0');
    put(100, 'AcDbBlockBegin', 2, s.blockName, 70, 0);
    point(10, [0, 0, 0]);
    put(3, s.blockName, 1, '');
    sheetItems(s);
    start('ENDBLK', s.block, '0');
    put(100, 'AcDbBlockEnd');
  }
  onSheet = false;
  parts.BLOCKS = done();
  for (const e of drawing.entities) entity(e, MODEL_SPACE);
  if (sheets[0]) sheetItems(sheets[0]);
  onSheet = false;
  parts.ENTITIES = done();

  // A DWG always has one sheet. Without one of ours, it is empty.
  const listed = sheets.length
    ? sheets
    : [{ name: 'Layout1', tab: 1, ...FIRST_SHEET, paper: { size: [420, 297], unit: 'mm', margins: [7.5, 20, 7.5, 20] } } as const];
  for (const s of listed) put(3, encode(s.name), 350, s.layout);
  parts.LAYOUT_NAMES = done();
  for (const { name, tab, block, layout, paper: { size: [w, h], unit, margins } } of listed) {
    const mm = unit === 'in' ? 25.4 : 1;
    const [left, bottom, right, top] = margins;
    put(0, 'LAYOUT', 5, layout, 330, LAYOUT_LIST, 100, 'AcDbPlotSettings', 1, '', 4, '', 6, '');
    put(40, left * mm, 41, bottom * mm, 42, right * mm, 43, top * mm, 44, w * mm, 45, h * mm);
    put(46, 0, 47, 0, 48, 0, 49, 0, 140, 0, 141, 0, 142, 1, 143, 1, 70, 688, 72, unit === 'in' ? 0 : 1, 73, 0, 74, 5, 7, '');
    put(75, 16, 76, 0, 77, 2, 78, 300, 147, 1, 148, 0, 149, 0, 100, 'AcDbLayout', 1, encode(name), 70, 1, 71, tab);
    put(10, -left, 20, -bottom, 11, w - left, 21, h - bottom);
    point(12, [0, 0, 0]);
    point(14, [-left, -bottom, 0]);
    point(15, [w - left, h - bottom, 0]);
    put(146, 0);
    point(13, [0, 0, 0]);
    point(16, [1, 0, 0]);
    point(17, [0, 1, 0]);
    put(76, 0, 330, block);
  }
  parts.LAYOUTS = done();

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
