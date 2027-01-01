const GRAYS = [51, 80, 105, 130, 190, 255];
const FIRST = [
  [255, 0, 0], [255, 255, 0], [0, 255, 0], [0, 255, 255], [0, 0, 255], [255, 0, 255], [255, 255, 255], [128, 128, 128], [192, 192, 192],
];

/** An AutoCAD color number, 1 to 255, as red, green and blue. */
export function colorNumberToRgb(n: number): [number, number, number] {
  if (n < 10) return FIRST[n - 1] as [number, number, number];
  if (n >= 250) return Array(3).fill(GRAYS[n - 250]) as [number, number, number];
  // 24 hues, each in 5 brightnesses, full (even numbers) or half as strong (odd numbers).
  const high = [255, 165, 127, 76, 38][Math.floor((n % 10) / 2)]!;
  const low = n % 2 ? high / 2 : 0;
  const hue = (Math.floor(n / 10) - 1) / 4;
  const part = (offset: number) => {
    const k = (offset + hue) % 6;
    return Math.round(low + (high - low) * (1 - Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [part(5), part(3), part(1)];
}

/** The color number closest to a true color. */
export function nearestColorNumber(rgb: number): number {
  const [r, g, b] = [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
  let best = 7;
  let least = Infinity;
  for (let n = 1; n <= 255; n++) {
    const [x, y, z] = colorNumberToRgb(n);
    const distance = (r - x) ** 2 + (g - y) ** 2 + (b - z) ** 2;
    if (distance < least) [best, least] = [n, distance];
  }
  return best;
}
