/** x' = a x + c y + e, y' = b x + d y + f */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
export type Box = [left: number, bottom: number, right: number, top: number];

export const SAME: Matrix = [1, 0, 0, 1, 0, 0];
/** Does `b` first, then `a`. */
export const mul = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
export const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
/** Turns by degrees, then moves. */
export const placed = (x: number, y: number, degrees = 0): Matrix => {
  const turn = (degrees * Math.PI) / 180;
  return [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), x, y];
};
export const inverse = ([a, b, c, d, e, f]: Matrix): Matrix => {
  const k = 1 / (a * d - b * c);
  return [d * k, -b * k, -c * k, a * k, (c * f - d * e) * k, (b * e - a * f) * k];
};

export const emptyBox = (): Box => [Infinity, Infinity, -Infinity, -Infinity];
export const isEmpty = (b: Box) => !(b[0] <= b[2] && b[1] <= b[3]);
export const grow = (b: Box, x: number, y: number) => {
  if (x < b[0]) b[0] = x;
  if (y < b[1]) b[1] = y;
  if (x > b[2]) b[2] = x;
  if (y > b[3]) b[3] = y;
};
/** Grows a box by another one after it is moved by `m`. */
export const growBox = (b: Box, by: Box, m: Matrix = SAME) => {
  if (isEmpty(by)) return;
  for (const x of [by[0], by[2]]) for (const y of [by[1], by[3]]) grow(b, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
};

/** x, y and bulge of each point. The bulge is for the part up to the next point. */
export type Path = Float64Array;

const STRAIGHT = 1e-9;
function arc(x: number, y: number, X: number, Y: number, b: number) {
  const k = (1 - b * b) / (4 * b);
  const cx = (x + X) / 2 - (Y - y) * k;
  const cy = (y + Y) / 2 + (X - x) * k;
  return { cx, cy, radius: Math.hypot(x - cx, y - cy), start: Math.atan2(y - cy, x - cx), turn: 4 * Math.atan(b) };
}

export function pathBox(path: Path): Box {
  const box = emptyBox();
  for (let i = 0; i < path.length; i += 3) {
    const [x, y, b] = [path[i]!, path[i + 1]!, path[i + 2]!];
    grow(box, x, y);
    if (Math.abs(b) < STRAIGHT || i + 3 >= path.length) continue;
    const { cx, cy, radius, start, turn } = arc(x, y, path[i + 3]!, path[i + 4]!, b);
    // The top, bottom and sides of the circle, where the arc passes them.
    for (let side = 0; side < 4; side++) {
      const angle = (side * Math.PI) / 2;
      const along = (((turn > 0 ? angle - start : start - angle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      if (along <= Math.abs(turn)) grow(box, cx + radius * Math.cos(angle), cy + radius * Math.sin(angle));
    }
  }
  return box;
}

/** Gives each point of a path after it is moved by `m`, with enough points on arcs to look round at `scale` pixels per unit. */
export function trace(path: Path, m: Matrix, scale: number, to: (x: number, y: number) => void) {
  const [a, b, c, d, e, f] = m;
  for (let i = 0; i < path.length; i += 3) {
    const x = path[i]!;
    const y = path[i + 1]!;
    const bend = path[i + 2]!;
    to(a * x + c * y + e, b * x + d * y + f);
    if (Math.abs(bend) < STRAIGHT || i + 3 >= path.length) continue;
    const { cx, cy, radius, start, turn } = arc(x, y, path[i + 3]!, path[i + 4]!, bend);
    const steps = Math.min(4096, Math.max(2, Math.ceil(Math.abs(turn) / (2 * Math.acos(1 - 0.2 / Math.max(1, radius * scale))))));
    for (let n = 1; n < steps; n++) {
      const angle = start + (turn * n) / steps;
      const px = cx + radius * Math.cos(angle);
      const py = cy + radius * Math.sin(angle);
      to(a * px + c * py + e, b * px + d * py + f);
    }
  }
}

/** The part of a line that is inside a box, as two places from 0 to 1, or null. */
export function clip(x: number, y: number, X: number, Y: number, box: Box): [number, number] | null {
  let from = 0;
  let to = 1;
  for (const [step, near, far] of [[X - x, box[0] - x, box[2] - x], [Y - y, box[1] - y, box[3] - y]] as const) {
    if (step === 0) {
      if (near > 0 || far < 0) return null;
      continue;
    }
    from = Math.max(from, Math.min(near / step, far / step));
    to = Math.min(to, Math.max(near / step, far / step));
  }
  return from <= to ? [from, to] : null;
}

/** How far a point is from a line. */
export function distance(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const [dx, dy] = [bx - ax, by - ay];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
