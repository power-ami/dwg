import { deflateSync } from 'node:zlib';
import { cells } from './markdown.ts';

/** Facts taken from the text of the CAD standard, and the plot tables made from them. */

export interface StandardLayer { name: string; color: number; weight: number }

const tableAfter = (text: string, heading: RegExp) => {
  const start = text.slice(heading.exec(text)!.index).split('\n');
  const first = start.findIndex((line) => line.startsWith('|'));
  const length = start.slice(first).findIndex((line) => !line.startsWith('|'));
  return start.slice(first + 2, first + length).map(cells);
};

export const standardVersion = (text: string) => /^# .+, version ([\d.]+)$/m.exec(text)![1]!;

/** Every layer of the standard, from all tables that start with "Layer". */
export function standardLayers(text: string): StandardLayer[] {
  const layers: StandardLayer[] = [];
  let heads: string[] = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('|')) heads = [];
    else if (!heads.length) heads = cells(line);
    else if (heads[0] === 'Layer' && !/^\|[\s|:-]+$/.test(line)) {
      const row = cells(line);
      layers.push({ name: row[0]!.replaceAll('\\_', '_'), color: Number(row[heads.indexOf('Colour')]), weight: Number(row[heads.findIndex((h) => /^(Weight|Lineweight)/i.test(h))]) });
    }
  }
  return layers;
}

/** The last digit of colors 10 to 249 sets the weight. Grays and a few bright colors have their own. */
const BY_LAST_DIGIT: Record<number, number> = { 0: 0.5, 2: 0.35, 3: 0.18, 5: 0.25 };
const GRAYS: Record<number, number> = { 251: 0.25, 252: 0.35, 253: 0.18, 254: 0.5 };
/** For colors that the standard does not use. */
const OTHER = 0.25;

/**
 * AutoCAD's list of plot weights. Sources disagree on whether a style's number N means row N or the row before
 * it, so each of our four weights fills both rows.
 */
const ROWS = [0, 0.05, 0.09, 0.1, 0.13, 0.15, 0.18, 0.18, 0.25, 0.25, 0.35, 0.35, 0.45, 0.5, 0.5, 0.6, 0.65, 0.7, 0.8, 0.9, 1, 1.06, 1.2, 1.4, 1.58, 2, 2.11];
const ROW_OF: Record<number, number> = { 0.18: 7, 0.25: 9, 0.35: 11, 0.5: 14 };

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** An AutoCAD color plot table (CTB): each color's weight, in color or in black with the grays kept. */
export function plotTable(text: string, mono: boolean): Buffer {
  const bright = new Map(tableAfter(text, /bright colours have a fixed weight/).map(([color, weight]) => [Number(color), Number(weight)]));
  const weightOf = (color: number) => GRAYS[color] ?? bright.get(color) ?? (color >= 10 && color <= 249 ? BY_LAST_DIGIT[color % 10] : undefined) ?? OTHER;
  for (const layer of standardLayers(text))
    if (weightOf(layer.color) !== layer.weight) throw new Error(`${layer.name}: color ${layer.color} plots at ${weightOf(layer.color)}, not ${layer.weight}`);

  const colors = Array.from({ length: 255 }, (_, i) => i + 1);
  const lines = [
    `description="PowerAMI CAD standard ${standardVersion(text)}, ${mono ? 'black, grays stay gray' : 'color'}`,
    'aci_table_available=TRUE', 'scale_factor=1.0', 'apply_factor=FALSE', 'custom_lineweight_display_units=0',
    'aci_table{', ...colors.map((n, i) => ` ${i}="Color_${n}`), '}',
    'plot_style{',
    ...colors.flatMap((n, i) => [
      ` ${i}{`, `  name="Color_${n}`, `  localized_name="Color_${n}`, '  description="',
      // -1 is the object's own color. The other is black, and policy 4 turns it on.
      ...(mono && !(n >= 250 && n <= 254) ? ['  color=-16777216', '  mode_color=-1023410176', '  color_policy=5'] : ['  color=-1', '  color_policy=1']),
      '  physical_pen_number=0', '  virtual_pen_number=0', '  screen=100', '  linepattern_size=0.5', '  linetype=31', '  adaptive_linetype=TRUE',
      `  lineweight=${ROW_OF[weightOf(n)]}`, '  fill_style=73', '  end_style=4', '  join_style=5', ' }',
    ]),
    '}', 'custom_lineweight_table{', ...ROWS.map((w, i) => ` ${i}=${w.toFixed(Math.max(1, String(w).split('.')[1]?.length ?? 1))}`), '}',
  ];
  const plain = Buffer.from(`${lines.join('\n')}\n\0`, 'latin1');
  const packed = deflateSync(plain);
  const sizes = Buffer.alloc(12);
  sizes.writeUInt32LE(adler32(packed), 0);
  sizes.writeUInt32LE(plain.length, 4);
  sizes.writeUInt32LE(packed.length, 8);
  return Buffer.concat([Buffer.from('PIAFILEVERSION_2.0,CTBVER1,compress\r\npmzlibcodec', 'latin1'), sizes, packed]);
}
