import { clip, distance, grow, growBox, inverse, mul, SAME, scaleOf, trace, type Box, type Matrix } from './geometry';
import { CAPITAL, screenColor, type Item, type Mark, type Part, type Scene, type Shape } from './scene';
import type { Point2 } from '../format/types';

const BACKGROUND = '#141413';
const CHOSEN = '#d7f36b';
const WARNING = '#ffa23f';
const QUIET = '#9a9a95';
const PAPER = '#20201e';
const EDGE = '#5c5c58';

/** Smaller than these, in pixels, things are drawn as dots or not at all. */
const DOT = 3;
const SMALLEST_TEXT = 4;
const SMALLEST_DASH = 5;
/** Past this many milliseconds, the rest of the blocks are drawn as dots, so that the page never hangs. */
const PATIENCE = 700;
const THIN = 1.1;

/** Draws a scene on a canvas, and finds what is at a place on it. */
export class View {
  width = 1;
  height = 1;
  /** Pixels per drawing unit. */
  zoomed = 1;
  center: Point2 = [0, 0];
  chosen: Item | Mark | null = null;
  /** The block whose copies are circled. */
  circled: string | null = null;
  thick = true;
  marks = true;
  /** A cross at a block's base point, and one in the middle for people who use the keyboard. */
  base: Point2 | null = null;
  aim = false;
  /** Called after each drawing, with whether some blocks were too many to draw in full. */
  drawn: (simplified: boolean) => void = () => {};
  failed: (error: unknown) => void = () => {};

  private readonly g: CanvasRenderingContext2D;
  private frame = 0;
  private screen: Matrix = SAME;
  private css = '';
  private line = 0;
  private cap: CanvasLineCap = 'round';
  private started = false;
  private dashes = 1;

  constructor(private readonly canvas: HTMLCanvasElement, readonly scene: Scene) {
    const g = canvas.getContext('2d');
    if (!g) throw new Error('No canvas');
    this.g = g;
  }

  /** Follows the size of the canvas on the page. */
  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    const sharp = devicePixelRatio || 1;
    const [w, h] = [Math.round(width * sharp), Math.round(height * sharp)];
    if (this.canvas.width === w && this.canvas.height === h) return;
    const first = this.width === 1;
    // Keeps the same part of the drawing in view.
    if (!first) this.zoomed *= Math.min(width / this.width, height / this.height);
    [this.width, this.height, this.canvas.width, this.canvas.height] = [width, height, w, h];
    if (first) this.fit();
    // A canvas is empty after its size changes, so do not wait for the next frame.
    cancelAnimationFrame(this.frame);
    this.paint();
  }
  redraw() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.paint());
  }

  show(box: Box, fill = 0.92) {
    if (!(box[0] <= box[2])) return;
    this.center = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    const [w, h] = [box[2] - box[0], box[3] - box[1]];
    // One point has no size to fill the view with.
    this.zoomed = w || h ? fill * Math.min(this.width / (w || 1e-9), this.height / (h || 1e-9)) : 20;
    this.redraw();
  }
  fit() {
    const box: Box = [...this.scene.box];
    for (const { at } of this.scene.marks) grow(box, ...at);
    if (this.base) grow(box, ...this.base);
    this.show(box);
  }
  choose(found: Item | Mark | null, go = false) {
    this.chosen = found;
    if (found && go) this.show('at' in found ? [...found.at, ...found.at] : found.box, 0.3);
    this.redraw();
  }
  world(x: number, y: number): Point2 {
    return [this.center[0] + (x - this.width / 2) / this.zoomed, this.center[1] - (y - this.height / 2) / this.zoomed];
  }
  /** Zooms, and keeps the place under x, y where it is. */
  zoom(by: number, x = this.width / 2, y = this.height / 2) {
    const before = this.world(x, y);
    this.zoomed = Math.min(1e7, Math.max(1e-7, this.zoomed * by));
    const after = this.world(x, y);
    this.center = [this.center[0] + before[0] - after[0], this.center[1] + before[1] - after[1]];
    this.redraw();
  }
  move(x: number, y: number) {
    this.center = [this.center[0] - x / this.zoomed, this.center[1] + y / this.zoomed];
    this.redraw();
  }

  private paint() {
    try {
      this.drawn(this.draw());
    } catch (error) {
      this.failed(error);
    }
  }
  private draw(): boolean {
    const { g, scene, zoomed: z } = this;
    const sharp = devicePixelRatio || 1;
    g.setTransform(sharp, 0, 0, sharp, 0, 0);
    g.lineJoin = 'round';
    g.fillStyle = BACKGROUND;
    g.fillRect(0, 0, this.width, this.height);
    this.screen = [z, 0, 0, -z, this.width / 2 - this.center[0] * z, this.height / 2 + this.center[1] * z];
    const at = (p: Point2): Point2 => [this.screen[4] + p[0] * z, this.screen[5] - p[1] * z];
    const end = performance.now() + PATIENCE;
    const sees: Box = [0, 0, this.width, this.height];
    const on = scene.layers.map((l) => l.on);
    let simplified = false;
    const { paper, model } = scene.contents;
    if (paper) {
      const [x, y] = at([0, paper.size[1]]);
      g.fillStyle = PAPER;
      g.strokeStyle = EDGE;
      g.lineWidth = 1;
      g.fillRect(x, y, paper.size[0] * z, paper.size[1] * z);
      g.strokeRect(x, y, paper.size[0] * z, paper.size[1] * z);
    }
    for (const { item, box, m, scale, hidden } of scene.windows) {
      if (!on[item.layer]) continue;
      const [left, top] = at([box[0], box[3]]);
      const [right, bottom] = at([box[2], box[1]]);
      if (right < 0 || bottom < 0 || left > this.width || top > this.height) continue;
      g.save();
      g.beginPath();
      g.rect(left, top, right - left, bottom - top);
      g.clip();
      const shown: Box = [Math.max(0, left), Math.max(0, top), Math.min(this.width, right), Math.min(this.height, bottom)];
      // Dashes have the same length on paper in every window, as with AutoCAD's PSLTSCALE.
      if (this.items(model!, mul(this.screen, m), shown, on.map((v, n) => v && !hidden.has(n)), end, 1 / scale)) simplified = true;
      g.restore();
    }
    if (this.items(scene, this.screen, sees, on, end)) simplified = true;
    const cross = (x: number, y: number, css: string) => {
      g.strokeStyle = css;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x - 12, y); g.lineTo(x + 12, y); g.moveTo(x, y - 12); g.lineTo(x, y + 12);
      g.stroke();
    };
    if (this.circled) {
      g.strokeStyle = CHOSEN;
      g.lineWidth = 1.5;
      g.beginPath();
      const wanted = this.circled.toLowerCase();
      for (const { entity: e, box, layer } of scene.items) {
        if (e.type !== 'insert' || e.block.toLowerCase() !== wanted || !scene.layers[layer]!.on) continue;
        const [x, y] = at([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]);
        const radius = Math.max(5, (Math.hypot(box[2] - box[0], box[3] - box[1]) / 2) * z + 3);
        if (x + radius < 0 || y + radius < 0 || x - radius > this.width || y - radius > this.height) continue;
        g.moveTo(x + radius, y);
        g.arc(x, y, radius, 0, 2 * Math.PI);
      }
      g.stroke();
    }
    if (this.marks)
      for (const mark of scene.marks) {
        const [x, y] = at(mark.at);
        if (x < -9 || y < -9 || x > this.width + 9 || y > this.height + 9) continue;
        g.beginPath();
        g.moveTo(x, y - 7); g.lineTo(x + 7, y); g.lineTo(x, y + 7); g.lineTo(x - 7, y);
        g.closePath();
        g.fillStyle = BACKGROUND;
        g.fill();
        g.strokeStyle = g.fillStyle = WARNING;
        g.lineWidth = mark === this.chosen ? 3.5 : 1.75;
        g.stroke();
        g.fillRect(x - 1, y - 3, 2, 4);
        g.fillRect(x - 1, y + 2, 2, 2);
      }
    if (this.base) cross(...at(this.base), QUIET);
    if (this.aim) cross(this.width / 2, this.height / 2, CHOSEN);
    if (this.chosen && 'box' in this.chosen) {
      const [left, bottom, right, top] = this.chosen.box;
      const [x, y] = at([left, top]);
      g.strokeStyle = CHOSEN;
      g.lineWidth = 2;
      g.strokeRect(x - 6, y - 6, (right - left) * z + 12, (top - bottom) * z + 12);
    }
    return simplified;
  }

  /** Draws every item of a scene in the part `sees` of the screen. `to` takes its coordinates to the screen. */
  private items(scene: Scene, to: Matrix, sees: Box, on: boolean[], end: number, dashes = 1): boolean {
    const { g } = this;
    this.dashes = dashes;
    const size = scaleOf(to);
    const view: Box = [Infinity, Infinity, -Infinity, -Infinity];
    growBox(view, sees, inverse(to));
    const dots: [x: number, y: number, size: number, css: string][] = [];
    let simplified = false;
    this.started = false;
    this.css = '';
    let n = 0;
    for (const item of scene.items) {
      const { box } = item;
      if (box[2] < view[0] || box[0] > view[2] || box[3] < view[1] || box[1] > view[3] || !on[item.layer]) continue;
      const block = item.entity.type === 'insert';
      if (!simplified && ++n % 64 === 0 && performance.now() > end) simplified = true;
      const [w, h] = [(box[2] - box[0]) * size, (box[3] - box[1]) * size];
      if (Math.max(w, h) < DOT || (block && simplified)) {
        const part = item.shape.parts.find((p) => scene.shows(p, item, on));
        if (block ? !part && item.shape.parts.length : !part?.path) continue;
        const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
        const css = part ? scene.style(part, item).css : screenColor(7);
        dots.push([to[0] * x + to[2] * y + to[4], to[1] * x + to[3] * y + to[5], block || item.entity.type === 'point' ? DOT : Math.max(w, h, THIN), css]);
        continue;
      }
      this.shape(scene, item, item.shape, item.m ? mul(to, item.m) : to, on);
      if (item.attributes) this.shape(scene, item, item.attributes, to, on);
    }
    this.finish();
    // A point changes the fill color without the pen.
    this.css = '';
    for (const [x, y, side, css] of dots) {
      if (css !== this.css) g.fillStyle = this.css = css;
      g.fillRect(x - side / 2, y - side / 2, side, side);
    }
    this.css = '';
    return simplified;
  }
  private shape(scene: Scene, item: Item, { parts }: Shape, to: Matrix, on: boolean[]) {
    for (const part of parts) {
      if (!scene.shows(part, item, on)) continue;
      const m = part.m ? mul(to, part.m) : to;
      if (part.words) this.words(scene, item, part, m);
      else this.path(scene, item, part, m);
    }
  }

  /** Lines that look the same are drawn in one go. */
  private pen(css: string, line: number, cap: CanvasLineCap) {
    if (this.started && css === this.css && line === this.line && cap === this.cap) return;
    this.finish();
    const { g } = this;
    g.strokeStyle = g.fillStyle = this.css = css;
    g.lineWidth = this.line = line;
    g.lineCap = this.cap = cap;
    g.beginPath();
    this.started = true;
  }
  private finish() {
    if (this.started) this.g.stroke();
    this.started = false;
  }

  private path(scene: Scene, item: Item, part: Part, m: Matrix) {
    const { g } = this;
    const path = part.path!;
    const { css, weight, pattern } = scene.style(part, item);
    const size = scaleOf(m);
    if (path.length === 3) {
      this.finish();
      g.fillStyle = css;
      const [x, y] = [m[0] * path[0]! + m[2] * path[1]! + m[4], m[1] * path[0]! + m[3] * path[1]! + m[5]];
      g.fillRect(x - DOT / 2, y - DOT / 2, DOT, DOT);
      return;
    }
    const line = Math.max(this.thick ? Math.max(THIN, weight * 4) : THIN, part.width * size);
    let dash = pattern?.map((v) => v * size * part.typeScale * this.dashes);
    const period = dash?.reduce((sum, v) => sum + v, 0) ?? 0;
    if (period < SMALLEST_DASH) dash = undefined;
    this.pen(css, line, dash || part.width ? 'butt' : 'round');

    // Only what is in view is drawn: a long dashed line, zoomed in, would have millions of dashes.
    const edge = line + 2;
    const sees: Box = [-edge, -edge, this.width + edge, this.height + edge];
    let px = 0;
    let py = 0;
    let first = true;
    let joined = false;
    let along = 0;
    trace(path, m, size, (x, y) => {
      if (first) first = false;
      else if (!dash) {
        const far = Math.max(Math.abs(px), Math.abs(py), Math.abs(x), Math.abs(y)) > 1e5;
        const part = far ? clip(px, py, x, y, sees) : [0, 1];
        if (part) {
          const [from, to] = part as [number, number];
          if (!joined || from > 0) g.moveTo(px + (x - px) * from, py + (y - py) * from);
          g.lineTo(px + (x - px) * to, py + (y - py) * to);
          joined = to === 1;
        } else joined = false;
      } else {
        const length = Math.hypot(x - px, y - py);
        const part = length > 0 && clip(px, py, x, y, sees);
        if (part) {
          const to = along + length * part[1];
          let s = along + length * part[0];
          let k = 0;
          let left = s % period;
          while (left > dash[k]! && k < dash.length - 1) left -= dash[k++]!;
          const point = (d: number): Point2 => [px + ((x - px) * (d - along)) / length, py + ((y - py) * (d - along)) / length];
          if (part[0] > 0) joined = false;
          while (s < to) {
            const next = s + dash[k]! - left;
            if (k % 2 === 0) {
              if (!joined) g.moveTo(...point(s));
              // A dash is never shorter than the line is thick, so that a dot can be seen.
              const ink = Math.max(next, s - left + line);
              g.lineTo(...point(Math.min(ink, to)));
              joined = next > to;
            } else joined = false;
            s = next;
            left = 0;
            k = (k + 1) % dash.length;
          }
          if (part[1] < 1) joined = false;
        } else if (length > 0) joined = false;
        along += length;
      }
      [px, py] = [x, y];
    });
  }

  private words(scene: Scene, item: Item, part: Part, m: Matrix) {
    const { g } = this;
    const words = part.words!;
    const size = scaleOf(m);
    if (words.height * size < SMALLEST_TEXT) return;
    const { css, weight } = scene.style(part, item);
    this.pen(css, this.thick ? Math.max(THIN, weight * 4) : THIN, 'round');
    const { height, widthFactor, slant } = words;
    for (const { text, x, y, strokes } of words.lines) {
      // From letters that are 1 high to the screen.
      const to = mul(m, [height * widthFactor, 0, height * slant, height, x, y]);
      if (strokes) {
        for (const stroke of strokes)
          for (let i = 0; i < stroke.length; i += 2) {
            const sx = to[0] * stroke[i]! + to[2] * stroke[i + 1]! + to[4];
            const sy = to[1] * stroke[i]! + to[3] * stroke[i + 1]! + to[5];
            if (i) g.lineTo(sx, sy);
            else g.moveTo(sx, sy);
          }
      } else if (text) {
        g.save();
        const k = 1 / (100 * CAPITAL);
        g.transform(to[0] * k, to[1] * k, -to[2] * k, -to[3] * k, to[4], to[5]);
        g.font = words.font;
        g.fillText(text, 0, 0);
        g.restore();
      }
    }
  }

  /** What is at a place on the canvas: a marker, else the nearest line or text, else the smallest block around it. */
  pick(x: number, y: number): Item | Mark | null {
    const { scene } = this;
    const on = scene.layers.map((l) => l.on);
    const [wx, wy] = this.world(x, y);
    const reach = 8 / this.zoomed;
    if (this.marks) {
      const near = scene.marks.findLast(({ at }) => Math.hypot(wx - at[0], wy - at[1]) < reach * 1.3);
      if (near) return near;
    }
    let best: Item | null = null;
    let nearest = reach;
    let around: Item | null = null;
    let smallest = Infinity;
    for (const item of scene.items) {
      const { box } = item;
      if (wx < box[0] - reach || wx > box[2] + reach || wy < box[1] - reach || wy > box[3] + reach || !on[item.layer]) continue;
      const near = Math.min(
        this.gap(scene, item, item.shape, item.m ?? SAME, wx, wy, reach, on),
        item.attributes ? this.gap(scene, item, item.attributes, SAME, wx, wy, reach, on) : Infinity,
      );
      if (near <= nearest) [best, nearest] = [item, near];
      const area = (box[2] - box[0]) * (box[3] - box[1]);
      if (item.entity.type === 'insert' && area < smallest) [around, smallest] = [item, area];
    }
    return best ?? around;
  }
  private gap(scene: Scene, item: Item, shape: Shape, to: Matrix, x: number, y: number, reach: number, on: boolean[]) {
    let least = Infinity;
    for (const part of shape.parts) {
      if (!scene.shows(part, item, on)) continue;
      const m = part.m ? mul(to, part.m) : to;
      if (part.words) {
        const [a, b, c, d, e, f] = inverse(m);
        const [px, py] = [a * x + c * y + e, b * x + d * y + f];
        // A line that is very close wins over the text around it.
        if (px >= part.box[0] && px <= part.box[2] && py >= part.box[1] && py <= part.box[3]) least = Math.min(least, reach * 0.3);
        continue;
      }
      let px = NaN;
      let py = NaN;
      trace(part.path!, m, this.zoomed * scaleOf(m), (qx, qy) => {
        least = Math.min(least, Number.isNaN(px) ? Math.hypot(x - qx, y - qy) : distance(x, y, px, py, qx, qy));
        [px, py] = [qx, qy];
      });
    }
    return least;
  }
}
