import type {
  Attribute, AttributeDefinition, Drawing, Entity, Layer, Layout, LineType, LineTypeText, Point3, TextStyle, Units, Viewport,
} from '../format/types';

/**
 * A drawing with every default filled in and every name in the form that a DWG can hold. The writer
 * works from this, and the check after writing compares the DWG with this.
 */
export interface Prepared {
  units: Units;
  lineTypeScale: number;
  lineTypes: (Required<Omit<LineType, 'texts'>> & { texts: Required<LineTypeText>[] })[];
  textStyles: Required<TextStyle>[];
  layers: Required<Layer>[];
  blocks: { name: string; basePoint: Point3; attributes: Required<AttributeDefinition>[]; entities: Full<Entity>[] }[];
  entities: Full<Entity>[];
  layouts: { name: string; paper: Required<Layout['paper']>; entities: Full<Entity | Viewport>[] }[];
  /** What was changed to fit in a DWG. */
  notes: string[];
}
/** Every optional field filled in, for each type of item. `id` is dropped. */
export type Full<T> = T extends { attributes?: Attribute[] }
  ? Required<Omit<T, 'id' | 'attributes'>> & { attributes: Required<Attribute>[] }
  : T extends unknown ? Required<Omit<T, 'id'>> : never;

const key = (name: string) => name.toLowerCase();

/** Characters that AutoCAD does not allow in names. */
const FORBIDDEN = /[<>/\\":;?*,=`\u0000-\u001f]/g;
/** `|` marks a name from an external reference. AutoCAD's own Bind command turns it into `$0$`. */
const fitName = (name: string) => name.trim().replaceAll('|', '$0$').replace(FORBIDDEN, '-') || '-';

/** Letters as codes, as in `\U+1EDB`, are the letters themselves. */
const letters = (text: string) => text.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
const paragraphs = (text: string) => letters(text).replace(/\r\n?|\\P/g, '\n').replaceAll('\t', '^I');

const lower = ([x, y, z]: Point3, by: number): Point3 => [x, y, z - by];
function lowerItem(e: Full<Entity>, by: number): Full<Entity> {
  switch (e.type) {
    case 'line': return { ...e, start: lower(e.start, by), end: lower(e.end, by) };
    case 'polyline': return { ...e, elevation: e.elevation - by };
    case 'circle': case 'arc': return { ...e, center: lower(e.center, by) };
    case 'insert':
      return { ...e, position: lower(e.position, by), attributes: e.attributes.map((a) => ({ ...a, position: lower(a.position, by) })) };
    default: return { ...e, position: lower(e.position, by) };
  }
}

const COMMON = ['type', 'layer', 'color', 'lineType', 'lineWeight', 'lineTypeScale', 'visible'];
const TEXT = ['position', 'height', 'rotation', 'style', 'widthFactor', 'oblique'];
const ATTRIBUTE = ['tag', 'value', 'visible', ...TEXT];
/** The fields that a DWG can hold. A later 1.x file may have more, which are left out. */
const FIELDS: Record<(Entity | Viewport)['type'], string[]> = {
  line: [...COMMON, 'start', 'end'],
  polyline: [...COMMON, 'points', 'closed', 'elevation', 'width'],
  circle: [...COMMON, 'center', 'radius'],
  arc: [...COMMON, 'center', 'radius', 'startAngle', 'endAngle'],
  point: [...COMMON, 'position'],
  text: [...COMMON, ...TEXT, 'text'],
  mtext: [...COMMON, 'position', 'attachment', 'height', 'width', 'rotation', 'text', 'style'],
  insert: [...COMMON, 'block', 'position', 'scale', 'rotation', 'attributes'],
  viewport: [...COMMON, 'center', 'width', 'height', 'viewCenter', 'viewHeight', 'twist', 'hiddenLayers', 'locked'],
};
function pick<T extends object>(item: T, fields: string[]): T {
  const result: Record<string, unknown> = {};
  for (const field of fields) {
    const value = (item as Record<string, unknown>)[field];
    if (value !== undefined) result[field] = value;
  }
  return result as T;
}

const LOOK = { rotation: 0, style: 'Standard', widthFactor: 1, oblique: 0 };
const BASE = { color: 'byLayer', lineType: 'byLayer', lineWeight: 'byLayer', lineTypeScale: 1, visible: true } as const;

export function prepare(drawing: Drawing): Prepared {
  const notes: string[] = [];

  /** Gives each listed name its final form, and finds it again whatever its capitals. */
  const names = (what: string, listed: string[], fixed: string[]) => {
    const final = new Map(fixed.map((name) => [key(name), name]));
    const taken = new Set(final.keys());
    const add = (name: string) => {
      const known = final.get(key(name));
      if (known !== undefined) return known;
      const base = fitName(name);
      let fit = base;
      for (let n = 2; taken.has(key(fit)); n++) fit = `${base} (${n})`;
      if (fit !== name) notes.push(`The ${what} "${name}" is called "${fit}" in the DWG`);
      taken.add(key(fit));
      final.set(key(name), fit);
      return fit;
    };
    // Names that already fit go first, so that a changed one never takes their place.
    for (const name of listed) if (fitName(name) === name) add(name);
    for (const name of listed) add(name);
    return add;
  };
  const listedLineTypes = (drawing.lineTypes ?? []).filter((t) => !/^(continuous|bylayer|byblock)$/i.test(t.name));
  const lineType = names('line type', listedLineTypes.map((t) => t.name), ['Continuous', 'byLayer', 'byBlock']);
  const style = names('text style', (drawing.textStyles ?? []).map((s) => s.name), ['Standard']);
  const block = names('block', (drawing.blocks ?? []).map((b) => b.name), []);
  const layer = names('layer', (drawing.layers ?? []).map((l) => l.name), ['0', 'Defpoints']);

  const layers = new Map<string, Required<Layer>>();
  for (const l of drawing.layers ?? []) {
    const name = layer(l.name);
    layers.set(name, {
      name,
      color: l.color,
      // A layer has nothing to follow, so these mean the usual ones.
      lineType: !l.lineType || /^by(layer|block)$/i.test(l.lineType) ? 'Continuous' : lineType(l.lineType),
      lineWeight: l.lineWeight === undefined || l.lineWeight === 'byLayer' || l.lineWeight === 'byBlock' ? 'default' : l.lineWeight,
      visible: l.visible ?? true,
      // Defpoints never prints in AutoCAD, whatever its setting says.
      plot: name === 'Defpoints' || (l.plot ?? true),
    });
  }
  /** A layer that is used but not listed is made with color 7. */
  const onLayer = (name: string) => {
    const known = layer(name);
    if (!layers.has(known))
      layers.set(known, { name: known, color: 7, lineType: 'Continuous', lineWeight: 'default', visible: true, plot: true });
    return known;
  };
  onLayer('0');
  onLayer('Defpoints');

  const definition = <T extends AttributeDefinition>(a: T) =>
    ({ ...LOOK, visible: true, ...pick(a, ATTRIBUTE), style: style(a.style ?? 'Standard') });
  const entity = <T extends Entity | Viewport>(item: T): Full<T> => full(item) as Full<T>;
  const full = (item: Entity | Viewport): Full<Entity | Viewport> => {
    const base = { ...BASE, ...pick(item, FIELDS[item.type]), layer: onLayer(item.layer), lineType: lineType(item.lineType ?? 'byLayer') };
    switch (item.type) {
      case 'polyline':
        return { closed: false, elevation: 0, width: 0, ...base, points: item.points.map(([x, y, bulge]) => [x, y, bulge ?? 0]) } as Full<Entity>;
      case 'text':
        return { ...LOOK, ...base, style: style(item.style ?? 'Standard'), text: letters(item.text) } as Full<Entity>;
      case 'mtext':
        return { rotation: 0, attachment: 'topLeft', ...base, style: style(item.style ?? 'Standard'), text: paragraphs(item.text) } as Full<Entity>;
      case 'insert':
        return {
          scale: [1, 1, 1], rotation: 0, ...base, block: block(item.block),
          attributes: (item.attributes ?? []).map((a) => ({ ...definition(a), value: letters(a.value) })),
        } as Full<Entity>;
      case 'viewport':
        return {
          twist: 0, locked: false, ...base,
          // The order of the names means nothing.
          hiddenLayers: [...new Set((item.hiddenLayers ?? []).map(onLayer))].sort(),
        } as unknown as Full<Viewport>;
      default:
        return base as Full<Entity>;
    }
  };

  const lineTypes = listedLineTypes.map((t) => ({
    name: lineType(t.name),
    description: letters(t.description ?? ''),
    pattern: t.pattern,
    texts: (t.texts ?? [])
      .map((x) => ({ at: x.at, height: x.height, offset: x.offset, rotation: x.rotation ?? 0, style: style(x.style), text: letters(x.text) }))
      .sort((a, b) => a.at - b.at),
  }));
  const textStyles = (drawing.textStyles ?? []).map((s) => ({ name: style(s.name), font: s.font, widthFactor: s.widthFactor ?? 1, oblique: s.oblique ?? 0 }));
  if (!textStyles.some((s) => s.name === 'Standard'))
    textStyles.unshift({ name: 'Standard', font: 'txt', widthFactor: 1, oblique: 0 });
  const blocks = (drawing.blocks ?? []).map(({ name, basePoint: [x, y, z], attributes = [], entities: inside }) => ({
    name: block(name),
    // LibreDWG loses the height of a base point. Lowering the contents by it gives the same block.
    basePoint: [x, y, 0],
    attributes: attributes.map(definition).map((a) => ({ ...a, position: lower(a.position, z) })),
    entities: inside.map((e) => entity(e)).map((e) => (z ? lowerItem(e, z) : e)),
  })) as Prepared['blocks'];
  const entities = drawing.entities.map((e) => entity(e));
  const sheet = names('sheet', (drawing.layouts ?? []).map((l) => l.name), ['Model']);
  const layouts = (drawing.layouts ?? []).map((l) => ({
    name: sheet(l.name),
    paper: { size: l.paper.size, unit: l.paper.unit, margins: l.paper.margins ?? [0, 0, 0, 0] } as Required<Layout['paper']>,
    entities: l.entities.map((e) => entity(e)),
  }));

  return {
    // R2000 has no code for US survey feet.
    units: drawing.units === 'us-ft' ? 'ft' : drawing.units,
    lineTypeScale: drawing.lineTypeScale ?? 1,
    lineTypes, textStyles, layers: [...layers.values()], blocks, entities, layouts, notes,
  };
}
