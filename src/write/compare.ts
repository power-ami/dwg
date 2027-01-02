import type { Prepared } from './prepare';

export const TOLERANCE = 1e-6;
const MAX_DIFFERENCES = 20;
/** Every DWG has these, so a file that did not list them gets them anyway. */
const BUILT_IN = { layers: ['0', 'Defpoints'], textStyles: ['Standard'] };

/** Lists where two drawings differ, up to 20 places. An empty list means that they match. */
export function compareDrawings(expected: Prepared, actual: Prepared): string[] {
  const differences: string[] = [];
  const say = (path: string, wanted: unknown, got: unknown) => {
    if (differences.length < MAX_DIFFERENCES)
      differences.push(`${path}: expected ${JSON.stringify(wanted)}, got ${JSON.stringify(got)}`);
  };

  const same = (path: string, wanted: unknown, got: unknown): void => {
    if (differences.length >= MAX_DIFFERENCES || wanted === got) return;
    if (typeof wanted === 'number' && typeof got === 'number') {
      const gap = Math.abs(wanted - got);
      const turn = /(rotation|oblique|twist|Angle)$/.test(path) ? Math.min(gap % 360, 360 - (gap % 360)) : gap;
      if (!(turn <= TOLERANCE)) say(path, wanted, got);
    } else if (Array.isArray(wanted) && Array.isArray(got)) {
      if (wanted.length !== got.length) return say(`${path}.length`, wanted.length, got.length);
      wanted.forEach((value, i) => same(`${path}[${i}]`, value, got[i]));
    } else if (typeof wanted === 'object' && typeof got === 'object' && wanted && got) {
      const a = wanted as Record<string, unknown>;
      const b = got as Record<string, unknown>;
      for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) same(`${path}.${field}`, a[field], b[field]);
    } else say(path, wanted, got);
  };

  same('units', expected.units, actual.units);
  same('lineTypeScale', expected.lineTypeScale, actual.lineTypeScale);
  for (const list of ['lineTypes', 'textStyles', 'layers', 'blocks'] as const) {
    const left = new Map<string, unknown>(actual[list].map((item) => [item.name, item]));
    for (const item of expected[list]) {
      const got = left.get(item.name);
      left.delete(item.name);
      if (got) same(`${list}["${item.name}"]`, item, got);
      else say(`${list}["${item.name}"]`, 'listed', 'missing');
    }
    for (const name of left.keys())
      if (!(list in BUILT_IN && BUILT_IN[list as keyof typeof BUILT_IN].includes(name))) say(`${list}["${name}"]`, 'nothing', 'listed');
  }
  same('entities', expected.entities, actual.entities);
  same('layouts', expected.layouts, actual.layouts);
  return differences;
}
