import { ATTACHMENTS, LINE_WEIGHTS, type Drawing } from './types';

export interface Problem {
  /** Where in the file, such as `entities[12].radius`. Empty for the file as a whole. */
  path: string;
  message: string;
}

export const MAX_ITEMS = 200_000;
export const MAX_PROBLEMS = 20;

type Obj = Record<string, unknown>;
/** Gives a message when the value is wrong. */
type Rule = (value: unknown) => string | undefined;
type Fields = Record<string, { rule: Rule; needed?: true }>;

const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const number: Rule = (v) => (isNumber(v) ? undefined : 'must be a number');
const positive: Rule = (v) => (isNumber(v) && v > 0 ? undefined : 'must be a number above 0');
const notNegative: Rule = (v) => (isNumber(v) && v >= 0 ? undefined : 'must be 0 or more');
const flag: Rule = (v) => (typeof v === 'boolean' ? undefined : 'must be true or false');
const anyText: Rule = (v) => (typeof v === 'string' ? undefined : 'must be text');
const text: Rule = (v) => (typeof v === 'string' && v !== '' ? undefined : 'must be text that is not empty');
const oneLine: Rule = (v) => (typeof v === 'string' && !/[\r\n]/.test(v) ? undefined : 'must be text on one line');
const tag: Rule = (v) => (typeof v === 'string' && /^\S+$/.test(v) ? undefined : 'must be text without spaces');
const numbers =
  (count: number, each: Rule = number): Rule =>
  (v) =>
    Array.isArray(v) && v.length === count && v.every((x) => each(x) === undefined)
      ? undefined
      : `must be a list of ${count} numbers${each === positive ? ' above 0' : each === notNegative ? ' of 0 or more' : ''}`;
const oneOf =
  (allowed: readonly string[]): Rule =>
  (v) =>
    typeof v === 'string' && allowed.includes(v) ? undefined : `must be one of ${allowed.map((a) => `"${a}"`).join(', ')}`;
const isColorNumber = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 255;
const layerColor: Rule = (v) => (isColorNumber(v) ? undefined : 'must be a whole number from 1 to 255');
const color: Rule = (v) =>
  isColorNumber(v) || v === 'byLayer' || v === 'byBlock'
    ? undefined
    : 'must be a whole number from 1 to 255, "byLayer" or "byBlock"';
const lineWeight: Rule = (v) => {
  if (v === 'default' || v === 'byLayer' || v === 'byBlock') return undefined;
  if (!isNumber(v)) return 'must be a thickness in millimetres, "default", "byLayer" or "byBlock"';
  if ((LINE_WEIGHTS as readonly number[]).includes(v)) return undefined;
  const nearest = LINE_WEIGHTS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  return `is not one of AutoCAD's thicknesses. The nearest is ${nearest}`;
};
const bulgePoints: Rule = (v) => {
  if (!Array.isArray(v) || v.length < 2) return 'must be a list of at least 2 points';
  const bad = v.findIndex((p) => !Array.isArray(p) || p.length < 2 || p.length > 3 || !p.every(isNumber));
  return bad < 0 ? undefined : `has a wrong point at ${bad}. Each is [x, y] or [x, y, bulge]`;
};
const pattern: Rule = (v) => (Array.isArray(v) && v.every(isNumber) ? undefined : 'must be a list of numbers');
const names: Rule = (v) => (Array.isArray(v) && v.every((x) => text(x) === undefined) ? undefined : 'must be a list of layer names');
const list: Rule = (v) => (Array.isArray(v) ? undefined : 'must be a list');

const need = (rule: Rule) => ({ rule, needed: true as const });
const may = (rule: Rule) => ({ rule });

const BASE: Fields = {
  layer: need(text), color: may(color), lineType: may(text), lineWeight: may(lineWeight),
  lineTypeScale: may(positive), visible: may(flag), id: may(anyText),
};
const LOOK: Fields = { style: may(text), widthFactor: may(positive), oblique: may(number) };
const point = numbers(3);
const ENTITIES: Record<string, Fields> = {
  line: { ...BASE, start: need(point), end: need(point) },
  polyline: { ...BASE, points: need(bulgePoints), closed: may(flag), elevation: may(number), width: may(notNegative) },
  circle: { ...BASE, center: need(point), radius: need(positive) },
  arc: { ...BASE, center: need(point), radius: need(positive), startAngle: need(number), endAngle: need(number) },
  point: { ...BASE, position: need(point) },
  text: { ...BASE, ...LOOK, position: need(point), height: need(positive), rotation: may(number), text: need(oneLine) },
  mtext: {
    ...BASE, position: need(point), height: need(positive), width: need(positive), rotation: may(number),
    text: need(anyText), style: may(text), attachment: may(oneOf(ATTACHMENTS)),
  },
  insert: { ...BASE, block: need(text), position: need(point), scale: may(point), rotation: may(number), attributes: may(list) },
};
const VIEWPORT: Fields = {
  ...BASE, center: need(point), width: need(positive), height: need(positive), viewCenter: need(numbers(2)),
  viewHeight: need(positive), twist: may(number), hiddenLayers: may(names), locked: may(flag),
};
const DEFINITION: Fields = {
  ...LOOK, tag: need(tag), position: need(point), height: need(positive), rotation: may(number), visible: may(flag),
};
const ATTRIBUTE: Fields = { ...DEFINITION, value: need(oneLine) };
const TOP: Fields = {
  units: need(oneOf(['in', 'ft', 'us-ft', 'mm', 'cm', 'm', 'unitless'])), entities: need(list), lineTypeScale: may(positive),
  lineTypes: may(list), textStyles: may(list), layers: may(list), blocks: may(list), layouts: may(list),
};
const LINE_TYPE: Fields = { name: need(text), description: may(anyText), pattern: need(pattern), texts: may(list) };
const LINE_TYPE_TEXT: Fields = {
  at: need((v) => (Number.isInteger(v) && (v as number) >= 0 ? undefined : 'must be a whole number, 0 or more')),
  text: need(text), style: need(text), height: need(positive), offset: need(numbers(2)), rotation: may(number),
};
const TEXT_STYLE: Fields = { name: need(text), font: need(text), widthFactor: may(positive), oblique: may(number) };
const LAYER: Fields = {
  name: need(text), color: need(layerColor), lineType: may(text), lineWeight: may(lineWeight), visible: may(flag), plot: may(flag),
};
const BLOCK: Fields = { name: need(text), basePoint: need(point), attributes: may(list), entities: need(list) };
const LAYOUT: Fields = {
  name: need((v) => text(v) ?? (/^model$/i.test(v as string) ? 'cannot be "Model"' : undefined)),
  paper: need((v) => (isObject(v) ? undefined : 'must hold size and unit')),
  entities: need(list),
};
const PAPER: Fields = { size: need(numbers(2, positive)), unit: need(oneOf(['mm', 'in'])), margins: may(numbers(4, notNegative)) };

/** CAD programs treat names that differ only in capitals as the same. */
const key = (name: string) => name.toLowerCase();

/** Lists what is wrong with a drawing, up to 20 problems. An empty list means it follows the format. */
export function checkDrawing(input: unknown, maxItems = MAX_ITEMS): Problem[] {
  const problems: Problem[] = [];
  const full = () => problems.length >= MAX_PROBLEMS;
  const say = (path: string, message: string) => {
    if (!full()) problems.push({ path, message });
  };

  if (!isObject(input)) return [{ path: '', message: 'The file must hold one JSON object' }];
  if (input.format !== 'powerami-dwg') return [{ path: 'format', message: 'must be "powerami-dwg"' }];
  if (typeof input.version !== 'string' || !/^1\.\d+$/.test(input.version))
    return [{ path: 'version', message: 'is not a version this page knows. It reads 1.0 and later 1.x files' }];

  const fields = (object: unknown, rules: Fields, path: string): object is Obj => {
    if (!isObject(object)) {
      say(path, 'must be an object');
      return false;
    }
    const at = path ? `${path}.` : '';
    for (const name in rules) {
      const { rule, needed } = rules[name]!;
      const value = object[name];
      if (value === undefined) {
        if (needed) say(at + name, 'is missing');
        continue;
      }
      const message = rule(value);
      if (message) say(at + name, message);
    }
    return true;
  };
  const items = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const nameOf = (value: unknown) => (isObject(value) && typeof value.name === 'string' ? value.name : '');

  /** Checks a list of named things, and that no two share a name. */
  const named = (field: string, rules: Fields, built: string[] = []) => {
    const seen = new Set(built);
    items(input[field]).forEach((item, i) => {
      if (full()) return;
      fields(item, rules, `${field}[${i}]`);
      const name = key(nameOf(item));
      if (name && seen.has(name) && !built.includes(name)) say(`${field}[${i}].name`, `"${nameOf(item)}" is listed twice`);
      seen.add(name);
    });
    return seen;
  };

  fields(input, TOP, '');
  const lineTypes = named('lineTypes', LINE_TYPE, ['continuous', 'bylayer', 'byblock']);
  const styles = named('textStyles', TEXT_STYLE, ['standard']);
  named('layers', LAYER);
  const blocks = named('blocks', BLOCK);
  named('layouts', LAYOUT);

  const listed = (value: unknown, known: Set<string>, path: string, where: string) => {
    if (typeof value === 'string' && value && !known.has(key(value))) say(path, `"${value}" is not listed in ${where}`);
  };
  items(input.layers).forEach((layer, i) => isObject(layer) && listed(layer.lineType, lineTypes, `layers[${i}].lineType`, 'lineTypes'));
  items(input.lineTypes).forEach((type, i) => {
    if (!isObject(type)) return;
    const gaps = items(type.pattern).length;
    const used = new Set<unknown>();
    items(type.texts).forEach((entry, k) => {
      const path = `lineTypes[${i}].texts[${k}]`;
      if (!fields(entry, LINE_TYPE_TEXT, path)) return;
      listed(entry.style, styles, `${path}.style`, 'textStyles');
      if (isNumber(entry.at) && entry.at >= gaps) say(`${path}.at`, 'points past the end of pattern');
      if (used.has(entry.at)) say(`${path}.at`, 'is the same gap as another text');
      used.add(entry.at);
    });
  });

  let count = 0;
  const attributes = (value: unknown, rules: Fields, path: string) =>
    items(value).forEach((item, i) => {
      count++;
      if (full()) return;
      const at = `${path}.attributes[${i}]`;
      if (fields(item, rules, at)) listed(item.style, styles, `${at}.style`, 'textStyles');
    });
  const entities = (value: unknown, path: string, onSheet: boolean, uses?: Set<string>) =>
    items(value).forEach((item, i) => {
      count++;
      if (full()) return;
      const at = `${path}[${i}]`;
      if (!isObject(item)) return say(at, 'must be an object');
      const type = item.type;
      const rules =
        typeof type !== 'string' ? undefined
        : type === 'viewport' ? (onSheet ? VIEWPORT : undefined)
        : Object.hasOwn(ENTITIES, type) ? ENTITIES[type] : undefined;
      if (!rules) {
        const message =
          type === undefined ? 'is missing'
          : type === 'viewport' ? 'can be "viewport" only on a sheet'
          : `must be one of ${Object.keys(ENTITIES).join(', ')}`;
        return say(`${at}.type`, message);
      }
      fields(item, rules, at);
      listed(item.lineType, lineTypes, `${at}.lineType`, 'lineTypes');
      if (type === 'text' || type === 'mtext') listed(item.style, styles, `${at}.style`, 'textStyles');
      if (type === 'insert') {
        listed(item.block, blocks, `${at}.block`, 'blocks');
        if (typeof item.block === 'string') uses?.add(key(item.block));
        attributes(item.attributes, ATTRIBUTE, at);
      }
    });

  const uses = new Map<string, Set<string>>();
  items(input.blocks).forEach((block, i) => {
    if (!isObject(block)) return;
    const inside = new Set<string>();
    uses.set(key(nameOf(block)), inside);
    attributes(block.attributes, DEFINITION, `blocks[${i}]`);
    entities(block.entities, `blocks[${i}].entities`, false, inside);
  });
  const loop = findLoop(uses);
  if (loop) say('blocks', `"${loop}" contains itself`);
  entities(input.entities, 'entities', false);
  items(input.layouts).forEach((layout, i) => {
    if (!isObject(layout)) return;
    if (isObject(layout.paper)) fields(layout.paper, PAPER, `layouts[${i}].paper`);
    entities(layout.entities, `layouts[${i}].entities`, true);
  });
  if (count > maxItems)
    problems.unshift({ path: '', message: `The file has ${count.toLocaleString('en-US')} items. The limit is ${maxItems.toLocaleString('en-US')}` });
  return problems.slice(0, MAX_PROBLEMS);
}

/** The name of a block that contains itself, directly or through other blocks. */
function findLoop(uses: Map<string, Set<string>>): string | undefined {
  const done = new Set<string>();
  for (const start of uses.keys()) {
    const open = new Set<string>();
    const stack: { name: string; leave?: boolean }[] = [{ name: start }];
    while (stack.length) {
      const { name, leave } = stack.pop()!;
      if (leave) {
        open.delete(name);
        done.add(name);
        continue;
      }
      if (open.has(name)) return name;
      if (done.has(name)) continue;
      open.add(name);
      stack.push({ name, leave: true });
      for (const inner of uses.get(name) ?? []) stack.push({ name: inner });
    }
  }
  return undefined;
}

export const isDrawing = (input: unknown): input is Drawing => checkDrawing(input).length === 0;
