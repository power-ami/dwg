import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { checkDrawing } from '../src/format/check';
import type { Drawing } from '../src/format/types';

test.use({ baseURL: 'http://localhost:4174' });

const LIBREDWG = /^LIBREDWG_COMMIT=(\w+)$/m.exec(readFileSync('libredwg/versions.env', 'utf8'))![1]!;
const sample = (name: string) => readFileSync(`tests/.files/samples-${LIBREDWG.slice(0, 7)}/${name}`);
const dwg = (buffer: Buffer, name = 'plan.dwg') => ({ name, mimeType: 'application/octet-stream', buffer });
const json = (value: unknown, name = 'plan.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)) });
const example = JSON.parse(readFileSync('docs/example-drainage-plan.json', 'utf8')) as Drawing;
const line = { type: 'line', layer: 'A', start: [0, 0, 0], end: [10, 5, 0] };
const drawing = (extra: object = {}) => ({ format: 'powerami-dwg', version: '1.0', units: 'ft', entities: [line], ...extra });

const title = (page: Page) => page.locator('#view h2').first();
async function open(page: Page, file: ReturnType<typeof dwg> | string, to: 'DWG to JSON' | 'JSON to DWG' = /\.json$/.test(typeof file === 'string' ? file : file.name) ? 'JSON to DWG' : 'DWG to JSON') {
  await page.getByRole('radio', { name: to }).check();
  await page.locator('#file').setInputFiles(file);
}
async function download(page: Page, name: string) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name }).click();
  const file = await waiting;
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('converts a DWG to JSON, and that JSON to a DWG, with no network after the page has loaded', async ({ page }) => {
  await page.waitForLoadState('networkidle');
  const requests: string[] = [];
  page.on('request', (request) => request.url().startsWith('blob:') || requests.push(request.url()));
  // Not only unused: gone.
  await page.context().setOffline(true);

  await open(page, dwg(sample('example_2018.dwg'), 'Cọc số 1.dwg'));
  await expect(title(page)).toHaveText('Cọc số 1.jsonReady', { timeout: 60_000 });
  await expect(page.getByRole('row', { name: 'Drawing version' })).toContainText('AutoCAD 2018 (AC1032)');
  await expect(page.getByText(/^\d+ items were left out$/)).toBeVisible();
  const file = await download(page, 'Download JSON');
  expect(file.name).toBe('Cọc số 1.json');
  const made = JSON.parse(file.bytes.toString()) as Drawing;
  expect(checkDrawing(made)).toEqual([]);
  const left = [...made.skipped!, ...[...made.blocks!, ...made.layouts!].flatMap((b) => b.skipped ?? [])].reduce((sum, s) => sum + s.count, 0);
  await expect(page.getByText(`${left} items were left out`)).toBeVisible();

  await open(page, json(file.bytes.toString()));
  await expect(title(page)).toHaveText('plan.dwgReady', { timeout: 60_000 });
  await expect(page.getByRole('row', { name: 'Read back and compared' })).toContainText(`All ${made.entities.length} items and 2 sheets match the JSON`);
  expect((await download(page, 'Download DWG')).bytes.subarray(0, 6).toString()).toBe('AC1015');
  expect((await download(page, 'Download DXF instead')).bytes.toString('latin1')).toContain('AC1015');
  expect(requests).toEqual([]);
});

test('the policy blocks other addresses', async ({ page }) => {
  const blocked = await page.evaluate(() => fetch('https://example.com/', { mode: 'no-cors' }).then(() => false, () => true));
  expect(blocked).toBe(true);
  const policy = (await (await page.request.get('/')).headersArray()).find((h) => h.name.toLowerCase() === 'content-security-policy')!.value;
  expect(policy).toContain("default-src 'none'");
  expect(policy).toContain("connect-src 'self'");
});

test('asks for units when the drawing has none', async ({ page }) => {
  await open(page, json(drawing({ units: 'unitless' })));
  await expect(title(page)).toHaveText('plan.dwgReady', { timeout: 60_000 });
  const { bytes } = await download(page, 'Download DWG');
  await open(page, dwg(bytes));
  await expect(title(page)).toHaveText('This drawing has no units', { timeout: 60_000 });
  await page.getByLabel('Units it was drawn in').selectOption('US survey feet');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('row', { name: 'Units' })).toContainText('US survey feet');
  const made = JSON.parse((await download(page, 'Download JSON')).bytes.toString()) as Drawing;
  expect(made).toMatchObject({ units: 'us-ft', source: { unitsFrom: 'user' } });

  await open(page, json(made));
  await expect(page.getByText('The DWG is labelled feet, not US survey feet')).toBeVisible({ timeout: 60_000 });
});

test('the example file converts without changes', async ({ page }) => {
  await open(page, json(example));
  await expect(page.getByText(`All ${example.entities.length} items match the JSON`)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Changed to fit in a DWG')).toBeHidden();
});

test.describe('says what is wrong', () => {
  const locked = Buffer.from(sample('example_2018.dwg'));
  locked[0x18] = 1;
  // Playwright sends at most 50 MB from memory.
  const largeJson = 'tests/.files/large.json';
  test.beforeAll(() => writeFileSync(largeJson, Buffer.alloc(60 * 1024 * 1024 + 1, ' ')));
  const cases: [string, ReturnType<typeof dwg> | string, string, string | RegExp][] = [
    ['not a DWG', dwg(Buffer.from('hello, this is text')), 'The drawing could not be read', 'plan.dwg is not a DWG'],
    ['empty', dwg(Buffer.alloc(0)), 'The drawing could not be read', 'plan.dwg is empty'],
    ['cut short', dwg(sample('example_2018.dwg').subarray(0, 5000)), 'The drawing could not be read', 'plan.dwg looks damaged or cut short'],
    ['password', dwg(locked), 'The drawing could not be read', 'plan.dwg is password-protected'],
    ['old version', dwg(Buffer.from('AC1009 and more')), 'The drawing could not be read', /Its version is AC1009/],
    ['large DWG', dwg(Buffer.alloc(20 * 1024 * 1024 + 1)), 'This DWG is too large', /The limit is 20 MB/],
    ['large JSON', largeJson, 'This JSON is too large', /The limit is 60 MB/],
    ['not JSON', json('{"format": '), 'No DWG was made', 'plan.json is not a JSON file'],
    ['no units', json(drawing({ units: undefined })), 'This JSON has no units', '“units” is missing'],
    ['a wrong radius', json(drawing({ entities: [line, { type: 'circle', layer: 'A', center: [0, 0, 0], radius: -1 }] })), 'No DWG was made', 'entities[1].radius must be a number above 0.'],
    ['too many items', json(drawing({ entities: Array(200_001).fill(line) })), 'No DWG was made', /200,001 items. The limit is 200,000/],
  ];
  for (const [name, file, heading, message] of cases)
    test(name, async ({ page }) => {
      await open(page, file);
      await expect(title(page)).toHaveText(heading, { timeout: 60_000 });
      await expect(page.getByText(message)).toBeVisible();
      // The page goes on without a reload.
      await page.getByRole('button', { name: 'Try another file' }).click();
      await expect(page.getByRole('button', { name: 'Choose a file' })).toBeFocused();
    });
});

test('offers only the DXF when the DWG does not match', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The clipboard can be read only in Chromium');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  // LibreDWG cuts text at 64 KB.
  await open(page, json(drawing({ entities: [{ type: 'text', layer: 'SECRET-LAYER', position: [0, 0, 0], height: 1, text: 'x'.repeat(70_000) }] }), 'client name.json'));
  await expect(title(page)).toHaveText('The DWG did not match the JSON', { timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Download DWG' })).toBeHidden();
  expect((await download(page, 'Download DXF')).name).toBe('client name.dxf');
  await page.getByRole('button', { name: 'Copy error details' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(/mismatch[\s\S]*Page \d/);
  expect(copied).not.toMatch(/client|secret|xxx/i);
});

test('cancels, and converts the next file', async ({ page }) => {
  await open(page, json(drawing({ entities: Array.from({ length: 100_000 }, () => line) })));
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(title(page)).toHaveText('Drop a JSON file here');
  await open(page, json(drawing()));
  await expect(page.getByText('The item matches the JSON')).toBeVisible({ timeout: 60_000 });
});

test('a file that cannot be used still replaces the one before', async ({ page }) => {
  await open(page, json(drawing({ entities: Array.from({ length: 100_000 }, () => line) })));
  await expect(title(page)).toHaveText('Converting plan.json');
  const empty = () => {
    const data = new DataTransfer();
    data.items.add(new File([], 'empty.json'));
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  };
  await page.evaluate(empty);
  await expect(page.getByText('empty.json is empty')).toBeVisible();
  // Longer than the first file needs.
  await page.waitForTimeout(8000);
  await expect(page.getByText('empty.json is empty')).toBeVisible();
});

test('a dropped file picks its own direction', async ({ page }) => {
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'plan.json'));
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  }, JSON.stringify(drawing()));
  await expect(title(page)).toHaveText('plan.dwgReady', { timeout: 60_000 });
  await expect(page.getByRole('radio', { name: 'JSON to DWG' })).toBeChecked();
});

test('links to the license, the exact source, LibreDWG and the sign-out', async ({ page }) => {
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'License' })).toHaveAttribute('href', /power-ami\/dwg\/blob\/[0-9a-f]{40}\/LICENSE$/);
  await expect(footer.getByRole('link', { name: 'Source of this page' })).toHaveAttribute('href', /power-ami\/dwg\/tree\/[0-9a-f]{40}$/);
  await expect(footer.getByRole('link', { name: 'LibreDWG source' })).toHaveAttribute('href', /power-ami\/dwg\/releases\/tag\/v\d/);
  await expect(footer.getByRole('link', { name: 'Other notices' })).toHaveAttribute('href', /NOTICES\.md$/);
  await expect(page.getByText(/no warranty\. Page .* LibreDWG [0-9a-f]{7}\./)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign out' }).first()).toHaveAttribute('href', 'https://page.powerami.org/sign-out');
});

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);
  await page.getByLabel('Menu').first().click();
  await expect(page.getByRole('link', { name: 'Sign out' })).toBeVisible();
  await open(page, json(example, `${'a-very-long-file-name-'.repeat(5)}.json`));
  await expect(page.getByText('match the JSON')).toBeVisible({ timeout: 60_000 });
  expect(await fits()).toBe(true);
});
