import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Drawing, Entity } from '../src/format/types';

/** The largest files that the page takes, in both directions: npm run test:size */

test.use({ baseURL: 'http://localhost:4174' });
test.describe.configure({ mode: 'parallel' });
test.setTimeout(300_000);

const MB = 1024 * 1024;
const folder = 'tests/.files/size';
const base = { format: 'powerami-dwg', version: '1.0', units: 'ft' } as const;
const E = 2345678.125;
const N = 6789012.875;

/** Contours: few items with very many points. */
const contours = (count: number): Drawing => ({
  ...base,
  entities: Array.from({ length: count }, (_, i): Entity => ({
    type: 'polyline', layer: 'C-TOPO-MINR', elevation: 100 + i * 0.5,
    points: Array.from({ length: 500 }, (_, k) => [+(E + k * 3.37 + i / 7).toFixed(6), +(N + i * 4 + Math.sin(k / 3) * 9).toFixed(6)]),
  })),
});
/** As many items as the page takes. */
const many = (): Drawing => ({
  ...base,
  entities: Array.from({ length: 200_000 }, (_, i): Entity => ({
    type: 'line', layer: `L-${i % 20}`, start: [E + (i % 500) * 3, N + Math.floor(i / 500) * 5, 0], end: [E + (i % 500) * 3 + 2, N + Math.floor(i / 500) * 5 + 1, 0],
  })),
});

async function convert(page: Page, path: string, to: 'JSON to DWG' | 'DWG to JSON') {
  await page.goto('/');
  await page.getByRole('radio', { name: to }).check();
  const start = Date.now();
  await page.locator('#file').setInputFiles(path);
  const title = page.locator('#view h2').first();
  await expect(title).toHaveText(/Ready|too large|could not|No DWG/, { timeout: 150_000 });
  await expect(title).toContainText('Ready');
  const converted = Date.now() - start;
  await expect(page.locator('canvas')).toBeVisible({ timeout: 60_000 });
  const shown = Date.now() - start - converted;
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: to === 'JSON to DWG' ? 'Download DWG' : 'Download JSON' }).click();
  const name = `${path}.${to === 'JSON to DWG' ? 'dwg' : 'json'}`;
  await (await waiting).saveAs(name);
  return { name, text: `${(converted / 1000).toFixed(1)} s to convert, ${(shown / 1000).toFixed(1)} s to show` };
}

/** [what, drawing, least MB of JSON, and the least MB of its DWG when that is read back] */
const cases: [string, () => Drawing, number, number?][] = [
  ['the largest JSON', () => contours(3960), 59],
  // The JSON above gives a DWG of 22 MB, more than the 20 MB that the page reads.
  ['the largest DWG', () => contours(3550), 50, 19],
  ['the most items', many, 19, 2],
];

for (const [what, make, least, leastDwg] of cases)
  test(what, async ({ page }, { project }) => {
    mkdirSync(folder, { recursive: true });
    const path = `${folder}/${project.name}-${what.replaceAll(' ', '-')}.json`;
    writeFileSync(path, JSON.stringify(make()));
    const size = statSync(path).size / MB;
    expect(size).toBeGreaterThan(least);
    const dwg = await convert(page, path, 'JSON to DWG');
    console.log(`${project.name}, ${what}: ${size.toFixed(1)} MB of JSON, ${dwg.text}`);
    if (leastDwg === undefined) return;
    const dwgSize = statSync(dwg.name).size / MB;
    expect(dwgSize).toBeGreaterThan(leastDwg);
    const json = await convert(page, dwg.name, 'DWG to JSON');
    console.log(`${project.name}, ${what}: ${dwgSize.toFixed(1)} MB of DWG, ${json.text}`);
  });
