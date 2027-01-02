import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.use({ baseURL: 'http://localhost:4174' });

test('the two pages open from the header and footer, and their files download', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'JSON format' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('JSON format');
  for (const [name, file] of [['Download an example', 'example-drainage-plan.json'], ['Download the JSON Schema', 'powerami-dwg-1.0.schema.json']] as const) {
    const href = (await page.getByRole('link', { name }).getAttribute('href'))!;
    expect(await (await request.get(href)).text()).toBe(readFileSync(`docs/${file}`, 'utf8'));
  }
  await page.getByRole('contentinfo').getByRole('link', { name: 'CAD standard' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('CAD standard');
  const downloads = { 'Download the PDF': '%PDF-', 'Black and gray plot table (CTB)': 'PIAFILEVERSION_2.0', 'Color plot table (CTB)': 'PIAFILEVERSION_2.0' };
  for (const [name, start] of Object.entries(downloads)) {
    const href = (await page.getByRole('link', { name }).getAttribute('href'))!;
    expect((await (await request.get(href)).body()).subarray(0, start.length).toString('latin1')).toBe(start);
  }
});

test('filters the layers', async ({ page }) => {
  await page.goto('/cad-standard');
  const table = page.getByRole('region', { name: 'Core layer list table' }).first();
  await page.getByLabel('Filter layers').first().fill('fence');
  await expect(table.getByRole('row', { name: /^C-FENC/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /^S-PILE / })).toBeHidden();
  await page.getByLabel('Filter layers').first().fill('no such layer');
  await expect(page.getByText('No layer matches.').first()).toBeVisible();
  await page.getByLabel('Filter layers').first().fill('');
  await expect(table.getByRole('row', { name: /^S-PILE / })).toBeVisible();
});

for (const address of ['/format', '/cad-standard'])
  test(`${address} fits a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(address);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

test('wrong JSON leads to the format page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'JSON to DWG' }).check();
  await page.locator('#file').setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await page.getByRole('link', { name: 'See the JSON format' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('JSON format');
});
