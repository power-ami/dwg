import {
  ATTACHMENTS, LINE_WEIGHTS,
  type Attachment, type Attribute, type AttributeDefinition, type Block, type Drawing, type Entity, type Insert,
  type Layer, type LineType, type LineWeight, type Point2, type Point3, type Skipped, type TextLook, type TextStyle, type Units,
} from '../format/types';
import { nearestColorNumber } from './colors';
import type { Handle, RawColor, RawDrawing, RawObject } from './libredwg-json';

const DEGREES = 180 / Math.PI;
const UNITS: Record<number, Units> = { 0: 'unitless', 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm', 21: 'us-ft' };
const OTHER_UNITS: Record<number, string> = {
  3: 'miles', 7: 'kilometres', 8: 'microinches', 9: 'mils', 10: 'yards', 11: 'angstroms', 12: 'nanometres', 13: 'microns',
  14: 'decimetres', 15: 'decametres', 16: 'hectometres', 17: 'gigametres', 18: 'astronomical units', 19: 'light years',
  20: 'parsecs', 22: 'US survey inches', 23: 'US survey yards', 24: 'US survey miles',
};
/** Parts of other entities, never items of their own. */
const PARTS = /^(BLOCK|ENDBLK|SEQEND|ATTRIB|VERTEX_.*)$/;
const NOT_SUPPORTED = 'not supported';
const TILTED = 'drawn on a tilted plane';

/** A reason an entity cannot be kept. */
class Leave {
  constructor(readonly reason: string) {}
}
type Plane = 'flat' | 'mirrored';

const unescape = (text: string | undefined) =>
  (text ?? '').replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
const id = (handle: Handle | undefined) => handle?.at(-1);
const point3 = (p: number[] | undefined, z = 0): Point3 => [p?.[0] ?? 0, p?.[1] ?? 0, p?.[2] ?? z];
/** Turns -0 into 0, which reads better. */
const clean = (n: number) => n + 0 || 0;
/** DWG keeps radians. Rounding the last digits gives 30 rather than 29.999999999999996. */
const degrees = (radians: number | undefined) => clean(Math.round((radians ?? 0) * DEGREES * 1e10) / 1e10);

/**
 * DWG keeps flat items in their own plane. Nearly all lie flat. Mirroring in CAD can turn the plane over,
 * which is the same as swapping left and right. Any other plane is tilted.
 */
function planeOf(o: RawObject): Plane {
  const [x = 0, y = 0, z = 1] = o.extrusion ?? [];
  if (Math.abs(x) > 1e-9 || Math.abs(y) > 1e-9 || z === 0) throw new Leave(TILTED);
  return z > 0 ? 'flat' : 'mirrored';
}
const place = ([x, y, z]: Point3, plane: Plane): Point3 => (plane === 'flat' ? [x, y, z] : [clean(-x), y, clean(-z)]);

const lineWeightOf = (number: number | undefined): LineWeight =>
  number === undefined || number === 29 ? 'byLayer'
  : number === 30 ? 'byBlock'
  : number === 31 ? 'default'
  : (LINE_WEIGHTS[number] ?? 'default');

/** Changes LibreDWG's JSON into ours. Throws when the drawing has no model space. */
export function mapDrawing(raw: RawDrawing): Drawing {
  const objects = raw.OBJECTS;
  const indexOf = new Map<number, number>();
  objects.forEach((o, i) => {
    const handle = id(o.handle);
    if (handle !== undefined) indexOf.set(handle, i);
  });
  const get = (handle: Handle | undefined): RawObject | undefined => {
    const index = indexOf.get(id(handle) ?? -1);
    return index === undefined ? undefined : objects[index];
  };
  const byNumber = (handle: number): RawObject | undefined => objects[indexOf.get(handle) ?? -1];
  /** Everything from the first to the last handle, in file order. */
  const between = (first: Handle | undefined, last: Handle | undefined): RawObject[] => {
    const from = indexOf.get(id(first) ?? -1);
    const to = indexOf.get(id(last) ?? -1);
    if (from === undefined) return [];
    return objects.slice(from, (to !== undefined && to >= from ? to : from) + 1);
  };

  const notes = new Map<string, number>();
  const note = (text: string) => notes.set(text, (notes.get(text) ?? 0) + 1);

  const colorNumber = (color: RawColor | undefined): number => {
    if (color === undefined) return 256;
    if (typeof color === 'number') return color;
    const method = color.rgb?.length === 8 ? color.rgb.slice(0, 2).toLowerCase() : '';
    if (method === 'c2') {
      note('A true color was changed to the nearest AutoCAD color number');
      return nearestColorNumber(parseInt(color.rgb!.slice(2), 16));
    }
    if (method === 'c3') return parseInt(color.rgb!.slice(-2), 16);
    if (method === 'c0') return 256;
    // LibreDWG leaves the number out when it is 0, which means byBlock.
    return color.index ?? 0;
  };
  const lineTypeName = (o: RawObject | undefined): string => {
    const name = unescape(o?.name);
    return !name || /^bylayer$/i.test(name) ? 'byLayer'
      : /^byblock$/i.test(name) ? 'byBlock'
      : /^continuous$/i.test(name) ? 'Continuous'
      : name;
  };

  const common = (o: RawObject) => {
    const base: Omit<Entity, 'type'> = { layer: unescape(get(o.layer)?.name) || '0' };
    const color = colorNumber(o.color);
    if (color === 0) base.color = 'byBlock';
    else if (color > 0 && color < 256) base.color = color;
    const lineType = o.ltype_flags === 1 ? 'byBlock' : o.ltype_flags === 2 ? 'Continuous' : o.ltype ? lineTypeName(get(o.ltype)) : 'byLayer';
    if (lineType !== 'byLayer') base.lineType = lineType;
    const weight = lineWeightOf(o.linewt);
    if (weight !== 'byLayer') base.lineWeight = weight;
    if (o.ltype_scale !== undefined && o.ltype_scale > 0 && o.ltype_scale !== 1) base.lineTypeScale = o.ltype_scale;
    if (o.invisible) base.visible = false;
    const handle = id(o.handle);
    if (handle !== undefined) base.id = handle.toString(16).toUpperCase();
    if (o.thickness) note('The height of an item drawn as a wall was left out');
    return base;
  };
  const styleName = (handle: Handle | undefined) => {
    const name = unescape(get(handle)?.name);
    return name && !/^standard$/i.test(name) ? name : undefined;
  };
  const look = (o: RawObject): TextLook => {
    const result: TextLook = {};
    const style = styleName(o.style);
    if (style) result.style = style;
    if (o.width_factor && o.width_factor > 0 && o.width_factor !== 1) result.widthFactor = o.width_factor;
    if (o.oblique_angle) result.oblique = degrees(o.oblique_angle);
    return result;
  };

  /** Where one line of text starts, and its turn. Mirrored text is kept readable over the same spot. */
  const textPlace = (o: RawObject, text: string): { position: Point3; rotation: number } => {
    const plane = planeOf(o);
    const position = place(point3(o.ins_pt, o.elevation), plane);
    const turn = o.rotation ?? 0;
    if (plane === 'flat') return { position, rotation: degrees(turn) };
    note('Mirrored text was turned to read normally, so its position is approximate');
    const length = text.length * (o.height ?? 0) * (o.width_factor || 1) * 0.8;
    return {
      position: [position[0] - Math.cos(turn) * length, position[1] + Math.sin(turn) * length, position[2]],
      rotation: degrees(-turn),
    };
  };
  const definition = (o: RawObject, text: string): AttributeDefinition => {
    const { position, rotation } = textPlace(o, text);
    return {
      tag: unescape(o.tag).trim().replace(/\s+/g, '_') || 'UNNAMED',
      ...look(o),
      position,
      height: o.height!,
      ...(rotation ? { rotation } : {}),
      ...((o.flags ?? 0) & 1 ? { visible: false } : {}),
    };
  };
  const attributesOf = (o: RawObject): Attribute[] => {
    const list = o.attribs ? o.attribs.map(get) : between(o.first_attrib, o.last_attrib);
    const result: Attribute[] = [];
    for (const item of list) {
      if (item?.entity !== 'ATTRIB' || !(item.height! > 0)) continue;
      const value = unescape(item.text_value);
      try {
        result.push({ ...definition(item, value), value });
      } catch (error) {
        if (!(error instanceof Leave)) throw error;
        note('An attribute on a tilted plane was left out');
      }
    }
    return result;
  };

  const polyline2d = (o: RawObject): Entity => {
    const plane = planeOf(o);
    const vertices = (o.vertex ? o.vertex.map(get) : between(o.first_vertex, o.last_vertex))
      // 16 marks the frame of a smoothed line, which is not drawn.
      .filter((v): v is RawObject => v?.entity === 'VERTEX_2D' && !((v.flag ?? 0) & 16));
    const width = vertices[0]?.start_width || o.start_width || 0;
    const same = vertices.every((v) => (v.start_width || o.start_width || 0) === width && (v.end_width || o.end_width || 0) === width);
    return polyline(o, plane, vertices.map((v) => v.point ?? []), vertices.map((v) => v.bulge ?? 0), !!((o.flag ?? 0) & 1), same ? width : null);
  };
  const polyline = (o: RawObject, plane: Plane, points: number[][], bulges: number[], closed: boolean, width: number | null): Entity => {
    if (points.length < 2) throw new Leave('has fewer than 2 points');
    if (width === null) note('A polyline whose width changes along its length was read without its width');
    const sign = plane === 'flat' ? 1 : -1;
    const elevation = clean(sign * (o.elevation ?? 0));
    return {
      type: 'polyline', ...common(o),
      points: points.map(([x = 0, y = 0], i) => [clean(sign * x), y, clean(sign * (bulges[i] ?? 0))]),
      closed,
      ...(elevation ? { elevation } : {}),
      ...(width ? { width } : {}),
    };
  };

  /** Our item, or several for a block array. Throws Leave when it cannot be kept. */
  const convert = (o: RawObject): Entity[] => {
    switch (o.entity) {
      case 'LINE':
        return [{ type: 'line', ...common(o), start: point3(o.start), end: point3(o.end) }];
      case 'POINT':
        return [{ type: 'point', ...common(o), position: [o.x ?? 0, o.y ?? 0, o.z ?? 0] }];
      case 'CIRCLE':
        if (!(o.radius! > 0)) throw new Leave('has no size');
        return [{ type: 'circle', ...common(o), center: place(point3(o.center), planeOf(o)), radius: o.radius! }];
      case 'ARC': {
        if (!(o.radius! > 0)) throw new Leave('has no size');
        const plane = planeOf(o);
        const [start, end] = [degrees(o.start_angle), degrees(o.end_angle)];
        return [{
          type: 'arc', ...common(o), center: place(point3(o.center), plane), radius: o.radius!,
          startAngle: plane === 'flat' ? start : (540 - end) % 360,
          endAngle: plane === 'flat' ? end : (540 - start) % 360,
        }];
      }
      case 'LWPOLYLINE': {
        const widths = o.widths ?? [];
        const width = widths[0]?.[0] ?? o.const_width ?? 0;
        const same = widths.every((w) => w[0] === width && w[1] === width);
        return [polyline(o, planeOf(o), o.points ?? [], o.bulges ?? [], !!((o.flag ?? 0) & 512), same ? width : null)];
      }
      case 'POLYLINE_2D':
        return [polyline2d(o)];
      case 'TEXT': {
        if (!(o.height! > 0)) throw new Leave('has no size');
        const text = unescape(o.text_value);
        const { position, rotation } = textPlace(o, text);
        return [{ type: 'text', ...common(o), ...look(o), position, height: o.height!, rotation, text }];
      }
      case 'MTEXT': {
        if (!(o.text_height! > 0)) throw new Leave('has no size');
        const mirrored = planeOf(o) === 'mirrored';
        const text = unescape(o.text).replaceAll('\\P', '\n');
        const [x = 1, y = 0] = o.x_axis_dir ?? [];
        const index = (o.attachment || 1) - 1;
        // The position of MTEXT is already an ordinary drawing point.
        const attachment: Attachment = ATTACHMENTS[mirrored ? index - (index % 3) + 2 - (index % 3) : index] ?? 'topLeft';
        if (mirrored) note('Mirrored text was turned to read normally');
        const style = styleName(o.style);
        // A width of 0 means that lines never wrap. Ours needs one, so use the width of the text itself.
        const longest = Math.max(1, ...text.split('\n').map((line) => line.length));
        const width = o.rect_width! > 0 ? o.rect_width! : o.extents_width! > 0 ? o.extents_width! * 1.05 : longest * o.text_height!;
        return [{
          type: 'mtext', ...common(o), ...(style ? { style } : {}), position: point3(o.ins_pt), attachment,
          height: o.text_height!, width, rotation: degrees(mirrored ? Math.atan2(-y, -x) : Math.atan2(y, x)), text,
        }];
      }
      case 'INSERT':
      case 'MINSERT':
        return inserts(o);
      default:
        throw new Leave(NOT_SUPPORTED);
    }
  };

  const inserts = (o: RawObject): Insert[] => {
    const header = get(o.block_header);
    if (!header) throw new Leave('its block is missing');
    if (header.blkisxref) throw new Leave('external reference');
    const plane = planeOf(o);
    const sign = plane === 'flat' ? 1 : -1;
    const [x, y, z] = point3(o.scale ?? [1, 1, 1], 1);
    const turn = sign * (o.rotation ?? 0);
    const insert: Insert = {
      type: 'insert', ...common(o), block: blockName(header), position: place(point3(o.ins_pt), plane),
      scale: [clean(sign * x), y, clean(sign * z)], rotation: degrees(turn), attributes: attributesOf(o),
    };
    if (o.entity === 'INSERT') return [insert];
    const [columns, rows] = [Math.max(1, o.num_cols ?? 1), Math.max(1, o.num_rows ?? 1)];
    if (columns * rows > 200_000) throw new Leave('has too many copies');
    const copies: Insert[] = [];
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const [across, up] = [sign * column * (o.col_spacing ?? 0), row * (o.row_spacing ?? 0)];
        const dx = across * Math.cos(turn) - up * Math.sin(turn);
        const dy = across * Math.sin(turn) + up * Math.cos(turn);
        const move = ([a, b, c]: Point3): Point3 => [a + dx, b + dy, c];
        copies.push({
          ...insert, position: move(insert.position),
          attributes: insert.attributes!.map((a) => ({ ...a, position: move(a.position) })),
        });
      }
    return copies;
  };

  // --- Names for blocks that DWG keeps without one ---

  const headers = objects.filter((o) => o.object === 'BLOCK_HEADER');
  const modelSpace = headers.find((h) => /^\*model_space$/i.test(h.name ?? ''));
  if (!modelSpace) throw new Error('The drawing has no model space');
  const isSheet = (h: RawObject) => /^\*paper_space/i.test(h.name ?? '');
  const names = new Map<RawObject, string>();
  const taken = new Set<string>();
  for (const h of headers)
    if (!h.name?.startsWith('*')) {
      names.set(h, unescape(h.name));
      taken.add(unescape(h.name).toLowerCase());
    }
  /**
   * LibreDWG calls every unnamed block "*U" or similar, so tell them apart by handle. A dynamic block keeps an
   * unnamed copy for each of its shapes, with a note that points to the block it came from.
   */
  const blockName = (h: RawObject): string => {
    const known = names.get(h);
    if (known !== undefined) return known;
    const original = originalOf(h);
    const start = original ? `${blockName(original)} (variant ` : 'Unnamed block (';
    let number = 1;
    while (taken.has(`${start}${number})`.toLowerCase())) number++;
    const name = `${start}${number})`;
    taken.add(name.toLowerCase());
    names.set(h, name);
    return name;
  };
  const originalOf = (h: RawObject): RawObject | undefined => {
    for (const item of h.eed ?? []) {
      if (item.code !== 5 || !Array.isArray(item.value)) continue;
      const original = byNumber(item.value.at(-1) as number);
      if (original?.object === 'BLOCK_HEADER' && original !== h && !original.name?.startsWith('*')) return original;
    }
    return undefined;
  };

  // --- Contents ---

  const contents = (h: RawObject) => {
    const kids = h === modelSpace
      ? objects.filter((o) => o.entity && o.entmode === 2)
      : h.entities ? h.entities.map(get) : between(h.first_entity, h.last_entity);
    const entities: Entity[] = [];
    const attributes: AttributeDefinition[] = [];
    const skipped = new Map<string, Skipped>();
    const used = new Set<RawObject>();
    for (const o of kids) {
      if (!o?.entity || PARTS.test(o.entity)) continue;
      try {
        if (o.entity === 'ATTDEF') {
          if (!(o.height! > 0)) throw new Leave('has no size');
          // A constant attribute always shows the same text, so it is text.
          if ((o.flags ?? 0) & 2) {
            const text = unescape(o.default_value);
            entities.push({ type: 'text', ...common(o), ...look(o), ...textPlace(o, text), height: o.height!, text });
          } else attributes.push(definition(o, unescape(o.tag)));
          continue;
        }
        for (const entity of convert(o)) entities.push(entity);
        if (o.entity === 'INSERT' || o.entity === 'MINSERT') used.add(get(o.block_header)!);
      } catch (error) {
        if (!(error instanceof Leave)) throw error;
        const group = `${o.entity}|${error.reason}`;
        let entry = skipped.get(group);
        if (!entry) skipped.set(group, (entry = { type: o.entity, count: 0, reason: error.reason, positions: [] }));
        entry.count++;
        const spot = positionOf(o);
        if (spot) entry.positions.push(spot);
      }
    }
    return { entities, attributes, skipped: [...skipped.values()], used };
  };

  const model = contents(modelSpace);
  const blocks: Block[] = [];
  const done = new Set<RawObject>();
  const addBlock = (first: RawObject) => {
    const queue = [first];
    for (let h = queue.pop(); h; h = queue.pop()) {
      if (done.has(h)) continue;
      done.add(h);
      const { entities, attributes, skipped, used } = contents(h);
      queue.push(...used);
      blocks.push({
        name: blockName(h), basePoint: point3(h.base_pt), attributes, entities, ...(skipped.length ? { skipped } : {}),
      });
    }
  };
  // Named blocks are kept even when unused. Unnamed ones only when something shows them: the others
  // hold the parts of dimensions and tables, which are left out.
  for (const h of headers) if (h !== modelSpace && !isSheet(h) && !h.blkisxref && !h.name?.startsWith('*')) addBlock(h);
  for (const h of model.used) addBlock(h);

  const warnings: string[] = [];
  const insUnits = raw.HEADER.INSUNITS ?? 0;
  if (!(insUnits in UNITS)) warnings.push(`The drawing's units are ${OTHER_UNITS[insUnits] ?? 'not known'}. They are read as unitless`);
  const references = headers.filter((h) => h.blkisxref).map((h) => `"${unescape(h.name)}"`);
  if (references.length) warnings.push(`External references are not followed: ${references.join(', ')}`);

  // A sheet always has one viewport of its own, so more than one item means that someone has used it.
  const sheets = headers.filter((h) => isSheet(h) && (h.entities ? h.entities.map(get) : between(h.first_entity, h.last_entity)).length > 1);
  if (sheets.length) warnings.push(`Sheets are not read yet. This drawing has ${sheets.length}`);

  const lineTypes = objects.filter((o) => o.object === 'LTYPE' && lineTypeName(o) !== 'byLayer' && lineTypeName(o) !== 'byBlock').map(
    (o): LineType => {
      const dashes = (o.dashes ?? []).map((d) => (typeof d === 'number' ? { length: d } : d));
      const strings = stringsOf(o.strings_area);
      const texts = dashes.flatMap((dash, at) => {
        const kind = dash.shape_flag ?? 0;
        if (kind & 4) note('A line type with symbols was read without them');
        if (!(kind & 2)) return [];
        const text = unescape(strings(dash.complex_shapecode) ?? dash.text);
        const style = unescape(get(dash.style)?.name) || 'Standard';
        if (!text || !(dash.scale! > 0)) return [];
        const offset: Point2 = [dash.x_offset ?? 0, dash.y_offset ?? 0];
        return [{ at, text, style, height: dash.scale!, offset, rotation: degrees(dash.rotation) }];
      });
      return {
        name: lineTypeName(o), description: unescape(o.description), pattern: dashes.map((d) => d.length),
        ...(texts.length ? { texts } : {}),
      };
    },
  );
  const textStyles = objects.filter((o) => o.object === 'STYLE' && !o.is_shape && o.name).map(
    (o): TextStyle => ({
      name: unescape(o.name), font: unescape(o.font_file) || fontFamily(o) || 'txt',
      widthFactor: o.width_factor! > 0 ? o.width_factor! : 1, oblique: degrees(o.oblique_angle),
    }),
  );
  const layers = objects.filter((o) => o.object === 'LAYER' && o.name).map((o): Layer => {
    const color = colorNumber(o.color);
    const flags = o.flag0 ?? 0;
    const hidden = color < 0 || (o.frozen ?? flags & 1) || (o.off ?? flags & 2);
    // R13 and R14 have no print setting. Defpoints never prints, so its setting says nothing.
    const prints = o.flag0 === undefined || flags & 16 || /^defpoints$/i.test(o.name!);
    const number = Math.abs(color);
    const lineType = lineTypeName(get(o.ltype));
    return {
      name: unescape(o.name), color: number >= 1 && number <= 255 ? number : 7,
      lineType: lineType === 'byLayer' || lineType === 'byBlock' ? 'Continuous' : lineType,
      lineWeight: o.linewt === undefined ? 'default' : lineWeightOf(o.linewt),
      ...(hidden ? { visible: false } : {}), ...(prints ? {} : { plot: false }),
    };
  });
  const unique = <T extends { name: string }>(list: T[]) => [...new Map(list.map((item) => [item.name.toLowerCase(), item])).values()];

  for (const [text, count] of notes) warnings.push(count === 1 ? text : `${text} (${count.toLocaleString('en-US')} times)`);
  return {
    format: 'powerami-dwg', version: '1.0', units: UNITS[insUnits] ?? 'unitless',
    lineTypeScale: raw.HEADER.LTSCALE! > 0 ? raw.HEADER.LTSCALE! : 1,
    lineTypes: unique(lineTypes), textStyles: unique(textStyles), layers: unique(layers), blocks, entities: model.entities,
    source: { dwgVersion: raw.FILEHEADER.version ?? 'unknown', unitsFrom: 'drawing' },
    skipped: model.skipped, warnings,
  };
}

/** The texts of a line type, in order. They sit end to end, as one byte per letter, or two since 2007. */
function stringsOf(hex: string | undefined): (start?: number) => string | undefined {
  if (!hex) return () => undefined;
  const bytes = new Uint8Array((hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)));
  const wide = bytes.length >= 512;
  const all = new TextDecoder(wide ? 'utf-16le' : 'windows-1252').decode(bytes);
  const order = all.split('\0').filter(Boolean);
  // LibreDWG reads the texts in order, but a drawing can point to one text twice.
  return (start) => (start === undefined ? order.shift() : all.slice(start).split('\0')[0] || undefined);
}

/** TrueType styles can name only the font family, in extra data for AutoCAD. */
function fontFamily(o: RawObject): string | undefined {
  const name = o.eed?.find((item) => item.code === 0 && item.value && item.value !== 'AnnotativeData')?.value;
  return typeof name === 'string' ? unescape(name) : undefined;
}

/** A point to mark an item that was left out, or null when it has none that is usable. */
function positionOf(o: RawObject): Point2 | null {
  const dig = (value: unknown, ...path: (string | number)[]): unknown =>
    path.reduce<unknown>((v, step) => (v as Record<string | number, unknown> | undefined | null)?.[step], value);
  const candidates = [
    o.text_midpt, o.ins_pt, o.center, o.start, o.point, o.corner1,
    dig(o.paths, 0, 'segs', 0, 'first_endpoint'), dig(o.paths, 0, 'segs', 0, 'center'),
    dig(o.paths, 0, 'polyline_paths', 0, 'point'), dig(o.paths, 0, 'polyline_paths', 0),
    dig(o.fit_pts, 0), dig(o.ctrl_pts, 0), o.base_point, o.pt0, o.def_pt,
  ];
  const found = candidates.find((c) => Array.isArray(c) && c.length >= 2 && c.every(Number.isFinite)) as number[] | undefined;
  return found ? [found[0]!, found[1]!] : null;
}
