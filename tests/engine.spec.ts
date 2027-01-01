import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type {} from './page/main';

const dist = fileURLToPath(new URL('../libredwg/dist/', import.meta.url));
const commit = /^LIBREDWG_COMMIT=(\w+)$/m.exec(readFileSync(`${dist}../versions.env`, 'utf8'))![1]!;
const sample = (version: string) => `./samples-${commit.slice(0, 7)}/example_${version}.dwg`;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => 'convert' in window);
});

test('every file of the build is under the 25 MiB limit of Cloudflare Pages', () => {
  for (const file of readdirSync(dist)) expect(statSync(dist + file).size, file).toBeLessThan(25 * 1024 * 1024);
});

for (const version of ['r13', 'r14', '2000', '2004', '2007', '2010', '2013', '2018']) {
  test(`reads LibreDWG's ${version} sample drawing`, async ({ page }) => {
    const result = await page.evaluate((file) => window.convert(file, 'read'), sample(version));
    expect(result.crash).toBeUndefined();
    expect(result.code).toBeLessThan(128);
    expect(result.entities).toMatchObject({ ARC: 5, POINT: 46, SPLINE: 2, ATTDEF: 3, VIEWPORT: 2 });
  });
}

test('writes an R2000 DWG', async ({ page }) => {
  const result = await page.evaluate(() => window.convert('./made-up-plan.dxf', 'write'));
  expect(result).toMatchObject({ code: 0, start: 'AC1015' });
});

test('reads back what it wrote, and keeps layers that do not print', async ({ page }) => {
  const result = await page.evaluate(() => window.convert('./made-up-plan.dxf', 'round-trip'));
  expect(result.code).toBe(0);
  expect(result.entities).toMatchObject({ INSERT: 1, ATTRIB: 1, LINE: 1, CIRCLE: 2, TEXT: 1 });
  expect(result.layers).toMatchObject({ 'S-PILE': true, 'C-FENC': true, 'G-NPLT': false });
});

test('a file that is not a drawing gives an error and no output', async ({ page }) => {
  const result = await page.evaluate(() => window.convert('./made-up-plan.dxf', 'read'));
  expect(result.crash).toBeUndefined();
  expect(result).toMatchObject({ entities: null, size: 0 });
  expect(result.code).toBeGreaterThanOrEqual(128);
});

test('25 damaged drawings never hang or crash the page', async ({ page }) => {
  const outcomes = await page.evaluate(
    async ([old, recent]) => {
      const harm = [
        ...[0.02, 0.1, 0.3, 0.6, 0.9].map((keep) => ({ keep })),
        ...Array.from({ length: 20 }, (_, i) => ({ seed: i + 1, count: i % 2 ? 20 : 200 })),
      ];
      const results: string[] = [];
      for (const [i, damage] of harm.entries()) {
        const { code, crash, entities } = await window.convert((i % 3 ? old : recent)!, 'read', damage);
        results.push(crash ?? (code >= 128 ? 'refused' : entities ? 'read' : 'broken output'));
      }
      return results;
    },
    [sample('2000'), sample('2018')],
  );
  console.log(outcomes.join(', '));
  expect(outcomes).toHaveLength(25);
  expect(outcomes).not.toContain('took too long');
  // A worker may stop on a damaged file. The page must still work afterwards.
  const after = await page.evaluate((file) => window.convert(file, 'read'), sample('2000'));
  expect(after.entities).toMatchObject({ ARC: 5 });
});
