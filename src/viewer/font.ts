import lff from './simplex.lff?raw';

/**
 * A single-stroke font close to AutoCAD's romans.shx, from LibreCAD. In its units, capitals are 9 high,
 * and letters have 3 between them.
 */
export interface Glyph { width: number; strokes: number[][] }

const CAPITAL = 9;
const GAP = 3;
const glyphs = new Map<string, Glyph>([[' ', { width: 3.75, strokes: [] }]]);

/** Points along an arc that bulges between two points, without the first. */
function bulge(x: number, y: number, X: number, Y: number, b: number): number[] {
  const k = (1 - b * b) / (4 * b);
  const cx = (x + X) / 2 - (Y - y) * k;
  const cy = (y + Y) / 2 + (X - x) * k;
  const radius = Math.hypot(x - cx, y - cy);
  const start = Math.atan2(y - cy, x - cx);
  const turn = 4 * Math.atan(b);
  const steps = Math.max(2, Math.ceil(Math.abs(turn) / (Math.PI / 8)));
  return Array.from({ length: steps }, (_, i) => start + (turn * (i + 1)) / steps).flatMap((a) => [cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
}

const letter = (code: string) => String.fromCodePoint(parseInt(code, 16));
for (const part of lff.split('\n[').slice(1)) {
  const glyph: Glyph = { width: 0, strokes: [] };
  for (const line of part.split('\n').slice(1)) {
    if (line.startsWith('C')) {
      // An accented letter starts from a plain one.
      const plain = glyphs.get(letter(line.slice(1)));
      if (plain) glyph.strokes.push(...plain.strokes);
    } else if (/^-?[\d.]/.test(line)) {
      const stroke: number[] = [];
      for (const point of line.split(';')) {
        const [x = '', y = '', a] = point.split(',');
        if (a && stroke.length) stroke.push(...bulge(stroke.at(-2)!, stroke.at(-1)!, +x, +y, +a.slice(1)));
        else stroke.push(+x, +y);
      }
      glyph.strokes.push(stroke);
    }
  }
  for (const stroke of glyph.strokes) for (let i = 0; i < stroke.length; i += 2) glyph.width = Math.max(glyph.width, stroke[i]!);
  glyphs.set(letter(part), glyph);
}
// The font has the diameter sign, but not the letter that AutoCAD's %%c is shown with here.
glyphs.set('Ø', glyphs.get('∅')!);

export const hasGlyphs = (text: string) => [...text].every((c) => glyphs.has(c));

/** The strokes of a line of text with capitals 1 high, and its width. Every letter must be in the font. */
export function strokeText(text: string): { width: number; strokes: number[][] } {
  const strokes: number[][] = [];
  let pen = 0;
  for (const c of text) {
    const glyph = glyphs.get(c)!;
    for (const stroke of glyph.strokes) strokes.push(stroke.map((v, i) => (i % 2 ? v : v + pen) / CAPITAL));
    pen += glyph.width + GAP;
  }
  return { width: Math.max(0, pen - GAP) / CAPITAL, strokes };
}
