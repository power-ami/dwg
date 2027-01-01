import { DWG_VERSIONS } from '../read/read';
import type { Drawing, Entity, Skipped, Units, Viewport } from '../format/types';
import type { Box } from '../write/extents';

/** The words and numbers on the page. */

export const UNIT_NAMES: Record<Units, string> = {
  ft: 'Feet', 'us-ft': 'US survey feet', in: 'Inches', m: 'Metres', cm: 'Centimetres', mm: 'Millimetres', unitless: 'No units',
};

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const fine = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const count = (n: number) => whole.format(n);
export const megabytes = (bytes: number) => `${fine.format(bytes / 1024 / 1024)} MB`;
export const items = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
export const list = (parts: string[]) => new Intl.ListFormat('en-US').format(parts);

export const versionName = (code: string) => {
  const name = DWG_VERSIONS[code];
  return name ? `AutoCAD ${name} (${code})` : code;
};

/** From west to east, or south to north. */
export const range = (box: Box, axis: 0 | 1) => {
  const format = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1]) < 100 ? fine : whole;
  return `${format.format(box.min[axis])} to ${format.format(box.max[axis])}`;
};

const PLURALS: Record<Entity['type'], [string, string]> = {
  insert: ['block', 'blocks'], polyline: ['polyline', 'polylines'], line: ['line', 'lines'], arc: ['arc', 'arcs'],
  circle: ['circle', 'circles'], point: ['point', 'points'], text: ['text', 'texts'], mtext: ['text', 'texts'],
};
const byType = (entities: Entity[]) => {
  const counts = new Map<string, number>();
  for (const { type } of entities) counts.set(PLURALS[type][0], (counts.get(PLURALS[type][0]) ?? 0) + 1);
  return counts;
};

const viewports = (drawing: Drawing) =>
  (drawing.layouts ?? []).reduce((sum, l) => sum + l.entities.filter((e: Entity | Viewport) => e.type === 'viewport').length, 0);

/** Such as "24 blocks, 2 polylines and 4 texts". */
export function summary(drawing: Drawing): string {
  const counts = byType(drawing.entities);
  const parts = [...new Set(Object.values(PLURALS).map(([one]) => one))]
    .filter((one) => counts.has(one))
    .map((one) => items(counts.get(one)!, one));
  const windows = viewports(drawing);
  const text = parts.length ? list(parts) : 'An empty drawing';
  return drawing.layouts ? `${text}, and ${items(drawing.layouts.length, 'sheet')}${windows ? ` with ${items(windows, 'viewport')}` : ''}` : text;
}

const MOST_BLOCKS = 10;
/** Rows for the table of what was read. */
export function contents(drawing: Drawing): [string, string][] {
  const blocks = new Map<string, number>();
  for (const e of drawing.entities) if (e.type === 'insert') blocks.set(e.block, (blocks.get(e.block) ?? 0) + 1);
  const most = [...blocks].sort((a, b) => b[1] - a[1]);
  const rows = most.slice(0, MOST_BLOCKS).map(([name, n]): [string, string] => [`Block ${name}`, count(n)]);
  const others = most.slice(MOST_BLOCKS);
  if (others.length) rows.push([`${items(others.length, 'other block')}`, count(others.reduce((sum, [, n]) => sum + n, 0))]);
  const types = byType(drawing.entities);
  const shapes = ['polyline', 'line', 'arc', 'circle', 'point'].reduce((sum, type) => sum + (types.get(type) ?? 0), 0);
  if (shapes) rows.push(['Polylines, lines, arcs, circles, points', count(shapes)]);
  if (types.has('text')) rows.push(['Texts', count(types.get('text')!)]);
  if (!rows.length) rows.push(['Items', 'None']);
  const windows = viewports(drawing);
  if (drawing.layouts) rows.push(['Sheets', `${count(drawing.layouts.length)}${windows ? `, with ${items(windows, 'viewport')}` : ''}`]);
  return rows;
}

const SKIPPED: [RegExp, string, string][] = [
  [/^DIMENSION|^ARC_DIMENSION|^LARGE_RADIAL/, 'dimension', 'dimensions'],
  [/^HATCH|^MPOLYGON/, 'hatch', 'hatches'],
  [/LEADER/, 'leader', 'leaders'],
  [/TABLE/, 'table', 'tables'],
  [/^SPLINE/, 'spline', 'splines'],
  [/^ELLIPSE/, 'ellipse', 'ellipses'],
  [/^3DSOLID|^BODY|^REGION|SURFACE/, '3D solid or surface', '3D solids or surfaces'],
  [/^IMAGE|^WIPEOUT|^OLE2FRAME/, 'image', 'images'],
  [/^(3DFACE|SOLID|TRACE)/, 'filled face', 'filled faces'],
  [/^POLYLINE/, '3D polyline or mesh', '3D polylines or meshes'],
  [/^VIEWPORT/, 'viewport', 'viewports'],
  [/^INSERT|^MINSERT/, 'block', 'blocks'],
  [/^(LINE|LWPOLYLINE|ARC|CIRCLE|POINT|TEXT|MTEXT)$/, 'item', 'items'],
  [/^AEC|^AECC/, 'Civil 3D object', 'Civil 3D objects'],
];
/** One and many of something that was left out. */
export const named = (type: string): [string, string] => {
  const known = SKIPPED.find(([pattern]) => pattern.test(type));
  return known ? [known[1], known[2]] : [`${type} object`, `${type} objects`];
};

/** What was left out, in total and as sentences such as "4 dimensions and 1 hatch are not supported." */
export function leftOut(drawing: Drawing): { total: number; text: string } {
  const everything: Skipped[] = [...(drawing.skipped ?? []), ...[...(drawing.blocks ?? []), ...(drawing.layouts ?? [])].flatMap((b) => b.skipped ?? [])];
  const reasons = new Map<string, Map<string, { n: number; many: string }>>();
  let total = 0;
  for (const { type, count: n, reason } of everything) {
    total += n;
    const [one, many] = named(type);
    const types = reasons.get(reason) ?? new Map<string, { n: number; many: string }>();
    types.set(one, { n: (types.get(one)?.n ?? 0) + n, many });
    reasons.set(reason, types);
  }
  const sentences = [...reasons].map(([reason, types]) => {
    const parts = [...types].map(([one, { n, many }]) => items(n, one, many));
    const single = parts.length === 1 && [...types.values()][0]!.n === 1;
    const why = reason === 'not supported' ? `${single ? 'is' : 'are'} not supported` : `${single ? 'was' : 'were'} left out: ${reason}`;
    return `${list(parts)} ${why}.`;
  });
  return { total, text: sentences.join(' ') };
}
