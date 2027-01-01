import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Drawing, Entity } from '../src/format/types';

test.use({ baseURL: 'http://localhost:4174' });

const LIBREDWG = /^LIBREDWG_COMMIT=(\w+)$/m.exec(readFileSync('libredwg/versions.env', 'utf8'))![1]!;
const E = 2345600;
const N = 6789000;
const line = (layer: string, x: number, y: number, X: number, Y: number, extra: object = {}): Entity => ({ type: 'line', layer, start: [E + x, N + y, 0], end: [E + X, N + Y, 0], ...extra });
const pile = (n: number, x: number): Entity => ({
  type: 'insert', layer: 'S-PILE', block: 'PILE', position: [E + x, N, 100],
  attributes: [{ tag: 'ID', value: `P-${n}`, position: [E + x, N, 100], height: 1, visible: false }],
});
/** Three piles in a row, each a cap with a bolt inside, under a dashed line. The middle of the view is P-2. */
const plan: Drawing = {
  format: 'powerami-dwg', version: '1.0', units: 'ft',
  lineTypes: [
    { name: 'DASHED', pattern: [2, -1] },
    { name: 'FENCE_X', pattern: [2, -1], texts: [{ at: 1, text: 'X', style: 'Standard', height: 0.5, offset: [-0.7, -0.2] }] },
  ],
  textStyles: [{ name: 'Standard', font: 'romans.shx' }],
  layers: [
    { name: 'S-PILE', color: 1 }, { name: 'S-BOLT', color: 4 }, { name: 'C-FENC', color: 3, lineType: 'DASHED', lineWeight: 0.5 },
    { name: 'G-NOTE', color: 2 }, { name: 'OFF', color: 6, visible: false }, { name: 'UNUSED', color: 9 },
  ],
  blocks: [
    { name: 'BOLT', basePoint: [0, 0, 0], entities: [{ type: 'circle', layer: 'S-BOLT', center: [0, 0, 0], radius: 0.5 }] },
    {
      name: 'PILE', basePoint: [0, 0, 0], attributes: [{ tag: 'ID', position: [0, 3, 0], height: 1, visible: false }],
      entities: [
        { type: 'polyline', layer: '0', points: [[-2, -2], [2, -2], [2, 2], [-2, 2]], closed: true },
        { type: 'insert', layer: '0', block: 'BOLT', position: [1, 1, 0] },
      ],
    },
  ],
  entities: [
    pile(1, 0), pile(2, 20), pile(3, 40),
    line('C-FENC', -5, 12, 45, 12), line('G-NOTE', -5, -12, 45, -12), line('OFF', -5, 8, 45, 8),
  ],
};

const canvas = (page: Page | Locator) => page.locator('canvas');
const details = (page: Page | Locator) => page.locator('.picked');
async function open(page: Page, drawing: Drawing) {
  await page.goto('/');
  await page.getByRole('radio', { name: 'JSON to DWG' }).check();
  await page.locator('#file').setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(drawing)) });
  await expect(canvas(page)).toBeVisible({ timeout: 60_000 });
  await drawn(page);
}
/** Waits for the next drawing of the canvas. */
const drawn = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
/** How many pixels have a color, also where a thin line is mixed with the background. */
async function pixels(page: Page, target: Locator, [r, g, b]: [number, number, number]) {
  await drawn(page);
  return target.evaluate((c: HTMLCanvasElement, color) => {
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    let n = 0;
    const back = [20, 20, 19];
    const way = color.map((v, k) => v - back[k]!);
    const length = way.reduce((sum, v) => sum + v * v, 0);
    for (let i = 0; i < data.length; i += 4) {
      const from = back.map((v, k) => data[i + k]! - v);
      const share = from.reduce((sum, v, k) => sum + v * way[k]!, 0) / length;
      if (share > 0.4 && from.every((v, k) => Math.abs(v - share * way[k]!) < 12)) n++;
    }
    return n;
  }, [r, g, b]);
}
const RED: [number, number, number] = [255, 90, 82];
const CYAN: [number, number, number] = [79, 217, 230];
const GREEN: [number, number, number] = [79, 214, 107];
const YELLOW: [number, number, number] = [255, 225, 77];
const PINK: [number, number, number] = [238, 107, 238];
const ORANGE: [number, number, number] = [255, 162, 63];
const LIME: [number, number, number] = [215, 243, 107];

test('small items keep their own color after a point in another color', async ({ page }) => {
  const blue: [number, number, number] = [122, 146, 255];
  const small = (layer: string) => Array.from({ length: 30 }, (_, n): Entity => ({ type: 'circle', layer, center: [E + n, N + 5, 0], radius: 0.001 }));
  const marked = (entities: Entity[]): Drawing => ({
    ...plan,
    blocks: [{ name: 'MARK', basePoint: [0, 0, 0], entities: [
      { type: 'line', layer: 'S-PILE', start: [0, 0, 0], end: [30, 0, 0] },
      { type: 'point', layer: 'S-PILE', color: 5, position: [15, -5, 0] },
    ] }],
    entities: [...entities, { type: 'insert', layer: 'S-PILE', block: 'MARK', position: [E, N, 0] }],
  });
  await open(page, marked(small('G-NOTE')));
  const point = await pixels(page, canvas(page), blue);
  expect(point).toBeGreaterThan(0);
  const red = await pixels(page, canvas(page), RED);
  await open(page, marked(small('S-PILE')));
  expect(await pixels(page, canvas(page), blue)).toBe(point);
  expect(await pixels(page, canvas(page), RED)).toBeGreaterThan(red + 25);
});

test('draws the drawing, and shows what is clicked', async ({ page }) => {
  await open(page, plan);
  const c = canvas(page);
  for (const color of [RED, CYAN, GREEN, YELLOW]) expect(await pixels(page, c, color)).toBeGreaterThan(20);
  expect(await pixels(page, c, PINK)).toBe(0);
  await expect(page.getByText('Lines with text in them')).toBeVisible();

  await c.click();
  await expect(details(page)).toContainText('Block PILE');
  await expect(details(page)).toContainText('Layer S-PILE');
  await expect(details(page)).toContainText('East 2,345,620.000, north 6,789,000.000');
  await expect(details(page)).toContainText('ID P-2');
  expect(await pixels(page, c, LIME)).toBeGreaterThan(50);
  // The line at the top, which is dashed. It is 12 above the middle of a view that is 54.3 wide.
  const { width, height } = (await c.boundingBox())!;
  await c.click({ position: { x: width / 2, y: height / 2 - (12 * width * 0.92) / 50 } });
  await expect(details(page)).toContainText('LineLayer C-FENC');
  await expect(details(page)).toContainText('DASHED, 0.50 mm');
  await c.click({ position: { x: 5, y: 5 } });
  await expect(details(page)).toBeEmpty();
});

test('looks like the approved picture', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Each browser smooths lines in its own way');
  await open(page, {
    ...plan,
    blocks: [...plan.blocks!, { name: 'MIRRORED', basePoint: [5, 0, 0], entities: [{ type: 'text', layer: '0', position: [5, 0, 0], height: 1.5, text: 'Rg', rotation: 20 }, { type: 'insert', layer: 'S-BOLT', block: 'PILE', position: [0, 0, 0], scale: [0.5, 1, 1] }] }],
    textStyles: [...plan.textStyles!, { name: 'SLANTED', font: 'romans.shx', widthFactor: 0.8, oblique: 15 }],
    entities: [
      ...plan.entities,
      line('C-FENC', -5, 15, 45, 15, { lineType: 'FENCE_X', lineWeight: 1, color: 30 }),
      { type: 'polyline', layer: 'G-NOTE', points: [[E - 5, N - 15, 0.4], [E + 10, N - 15], [E + 20, N - 20]], width: 0.6 },
      { type: 'arc', layer: 'C-FENC', center: [E + 30, N - 18, 0], radius: 4, startAngle: 200, endAngle: 90 },
      { type: 'circle', layer: 'G-NOTE', center: [E + 42, N - 18, 0], radius: 3, color: 5, lineWeight: 0.7 },
      { type: 'point', layer: 'G-NOTE', position: [E + 42, N - 18, 0] },
      { type: 'text', layer: 'G-NOTE', position: [E - 5, N + 18, 0], height: 2, text: 'NOTE %%c6 25%%d', rotation: 10, style: 'SLANTED', widthFactor: 0.8, oblique: 15 },
      { type: 'mtext', layer: 'G-NOTE', position: [E + 45, N + 26, 0], height: 1.5, width: 14, attachment: 'topRight', text: 'BROKEN OVER LINES\nRIGHT' },
      { type: 'insert', layer: 'G-NOTE', block: 'MIRRORED', position: [E + 25, N + 21, 0], scale: [-1, 1.5, 1], rotation: 15 },
    ],
  });
  await expect(canvas(page)).toHaveScreenshot('everything.png', { maxDiffPixelRatio: 0.01, mask: [page.locator('.hint')] });
});

test('shows sheets, with the drawing in their viewports', async ({ page }) => {
  await open(page, {
    ...plan,
    layouts: [
      {
        name: 'S-101', paper: { size: [420, 297], unit: 'mm', margins: [10, 10, 10, 10] },
        entities: [
          { type: 'viewport', layer: 'OFF', center: [210, 200, 0], width: 400, height: 150, viewCenter: [E + 20, N], viewHeight: 30 },
          { type: 'viewport', layer: 'S-BOLT', center: [210, 70, 0], width: 100, height: 60, viewCenter: [E + 20, N], viewHeight: 30, hiddenLayers: ['S-PILE'] },
          { type: 'text', layer: 'G-NOTE', position: [20, 20, 0], height: 10, text: 'SHEET NOTE' },
        ],
      },
      { name: 'S-102', paper: { size: [36, 24], unit: 'in' }, entities: [] },
    ],
  });
  await expect(page.getByText('and 2 sheets with 2 viewports')).toBeVisible();
  await expect(page.getByText('All 6 items and 2 sheets match the JSON')).toBeVisible();
  const c = canvas(page);
  await page.getByRole('button', { name: 'S-101' }).click();
  expect(await pixels(page, c, RED)).toBe(0);
  // The first viewport is on a layer that is off, so it shows nothing until the layer is turned on.
  await page.locator('.check', { hasText: 'OFF' }).getByRole('checkbox').check();
  expect(await pixels(page, c, RED)).toBeGreaterThan(20);
  expect(await pixels(page, c, GREEN)).toBeGreaterThan(20);

  // The left edge of the second viewport: 160 mm from the left and 70 mm up, on paper that fills 92% of the view.
  const { width, height } = (await c.boundingBox())!;
  const k = 0.92 * Math.min(width / 420, height / 297);
  await c.click({ position: { x: width / 2 + (160 - 210) * k, y: height / 2 - (70 - 148.5) * k } });
  await expect(details(page)).toContainText('ViewportLayer S-BOLT');
  await expect(details(page)).toContainText('X 210.000, Y 70.000');
  await expect(details(page)).toContainText('Scale 1:152.4, hides S-PILE');
  // Full screen keeps the tabs.
  await page.getByRole('button', { name: 'Full screen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'S-102' }).click();
  await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'S-102' })).toHaveAttribute('aria-pressed', 'true');
  // Each tab keeps its own layers.
  await page.getByRole('button', { name: 'Model' }).click();
  await expect(page.locator('.check', { hasText: 'OFF' }).getByRole('checkbox')).not.toBeChecked();
});

test('finds by ID, and steps through more than one', async ({ page }) => {
  await open(page, plan);
  const find = page.getByLabel('Find a pile, block or text');
  await find.fill('p-3');
  await find.press('Enter');
  await expect(page.getByText('1 of 1')).toBeVisible();
  await expect(details(page)).toContainText('ID P-3');
  await find.fill('pile');
  await find.press('Enter');
  await expect(details(page)).toContainText('ID P-1');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('2 of 3')).toBeVisible();
  await expect(details(page)).toContainText('ID P-2');
  await find.fill('nothing here');
  await find.press('Enter');
  await expect(page.getByText('Nothing found')).toBeVisible();
});

test('layers change only the view', async ({ page }) => {
  await open(page, plan);
  const c = canvas(page);
  const box = (name: string) => page.locator('.check', { hasText: name }).getByRole('checkbox');
  await expect(box('OFF')).not.toBeChecked();
  const file = async () => {
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download DWG' }).click();
    return readFileSync(await (await waiting).path());
  };
  const before = await file();

  await box('S-BOLT').uncheck();
  expect(await pixels(page, c, CYAN)).toBe(0);
  expect(await pixels(page, c, RED)).toBeGreaterThan(20);
  await page.getByRole('button', { name: 'Show only G-NOTE' }).click();
  expect(await pixels(page, c, RED)).toBe(0);
  expect(await pixels(page, c, YELLOW)).toBeGreaterThan(20);
  await page.getByRole('button', { name: 'Show all' }).click();
  expect(await pixels(page, c, PINK)).toBeGreaterThan(20);
  expect((await file()).equals(before)).toBe(true);

  // 0, Defpoints and UNUSED have nothing on them.
  await page.getByRole('button', { name: 'Hide empty layers' }).click();
  await expect(page.getByRole('button', { name: 'Layers 5' })).toBeVisible();
  await expect(box('UNUSED')).toBeHidden();
  await page.getByRole('button', { name: 'Show empty layers (3)' }).click();
  await expect(box('UNUSED')).toBeVisible();
  await page.getByLabel('Filter layers').fill('s-');
  await expect(page.locator('.list li:visible')).toHaveCount(2);
  await page.getByLabel('Filter layers').fill('zzz');
  await expect(page.getByText('No layer matches.')).toBeVisible();
});

test('circles a block, and opens it and the block inside it', async ({ page }) => {
  await open(page, plan);
  await page.getByRole('button', { name: 'Blocks 1' }).click();
  await page.getByRole('button', { name: /^PILE/ }).click();
  expect(await pixels(page, canvas(page), LIME)).toBeGreaterThan(100);
  await page.getByRole('button', { name: 'Open block PILE' }).click();
  const window = page.getByRole('dialog');
  await expect(window.getByRole('heading')).toHaveText('Block PILE');
  await expect(window.getByText('Used 3 times in the drawing')).toBeVisible();
  expect(await pixels(page, canvas(window), CYAN)).toBeGreaterThan(20);
  await expect(window.getByRole('button', { name: 'Back' })).toBeHidden();
  await window.getByLabel('Find a pile, block or text').fill('bolt');
  await window.getByRole('button', { name: 'Find' }).click();
  await expect(details(window)).toContainText('X 1.000, Y 1.000');
  await window.getByRole('button', { name: 'Open block' }).click();
  await expect(window.getByRole('heading')).toHaveText('Block BOLT');
  await expect(window.getByText('Inside PILE')).toBeVisible();
  await window.getByRole('button', { name: 'Back' }).click();
  await expect(window.getByRole('heading')).toHaveText('Block PILE');
  await page.keyboard.press('Escape');
  await expect(window).toBeHidden();
  // The drawing is as it was.
  await expect(page.getByRole('button', { name: /^PILE/ })).toHaveAttribute('aria-pressed', 'true');
});

test('works from the keyboard', async ({ page }) => {
  await open(page, plan);
  const c = canvas(page);
  await c.focus();
  const before = await pixels(page, c, RED);
  for (let i = 0; i < 4; i++) await page.keyboard.press('+');
  await page.keyboard.press('Enter');
  await expect(details(page)).toContainText('ID P-2');
  for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowDown');
  expect(await pixels(page, c, RED)).toBe(0);
  await page.keyboard.press('0');
  expect(Math.abs((await pixels(page, c, RED)) - before)).toBeLessThan(60);
});

test('the page scrolls over the drawing until it is clicked', async ({ page }) => {
  await open(page, plan);
  const c = canvas(page);
  await c.scrollIntoViewIfNeeded();
  await c.hover();
  const top = () => page.evaluate(() => scrollY);
  const start = await top();
  await page.mouse.wheel(0, 100);
  await expect.poll(top).toBeGreaterThan(start);
  const view = async () => c.evaluate((e: HTMLCanvasElement) => e.toDataURL());
  await c.click();
  await drawn(page);
  const [place, picture] = [await top(), await view()];
  await page.mouse.wheel(0, -200);
  await expect.poll(view).not.toBe(picture);
  expect(await top()).toBe(place);
});

test('full screen keeps the view and closes with Escape', async ({ page }) => {
  await open(page, plan);
  await canvas(page).click();
  const { width } = (await canvas(page).boundingBox())!;
  await page.getByRole('button', { name: 'Full screen' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect((await canvas(page).boundingBox())!.width).toBeGreaterThan(width);
  await expect(details(page)).toContainText('ID P-2');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Full screen', exact: true })).toBeFocused();
  await expect(page.locator('#view canvas')).toBeVisible();
  expect(await pixels(page, canvas(page), RED)).toBeGreaterThan(20);
});

test('marks what was left out of a DWG', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file').setInputFiles(`tests/.files/samples-${LIBREDWG.slice(0, 7)}/example_2018.dwg`);
  await expect(canvas(page)).toBeVisible({ timeout: 60_000 });
  const c = canvas(page);
  const box = page.getByRole('checkbox', { name: /^Mark \d+ left-out items$/ });
  expect(await pixels(page, c, ORANGE)).toBeGreaterThan(20);
  // Clicks the middle of a marker, where its sign is.
  const spot = await c.evaluate((e: HTMLCanvasElement) => {
    const { data } = e.getContext('2d')!.getImageData(0, 0, e.width, e.height);
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === 255 && data[i + 1] === 162 && data[i + 2] === 63) {
        const k = e.getBoundingClientRect().width / e.width;
        return { x: ((i / 4) % e.width) * k, y: Math.floor(i / 4 / e.width) * k + 3 };
      }
    return null;
  });
  await c.click({ position: spot! });
  await expect(details(page)).toContainText('Left out of the JSON: not supported');
  await box.uncheck();
  await expect(details(page)).toBeEmpty();
  expect(await pixels(page, c, ORANGE)).toBe(0);
});

test('works by touch', async ({ browser, browserName }) => {
  test.skip(browserName === 'firefox', 'Playwright has no touch in Firefox');
  const context = await browser.newContext({ baseURL: 'http://localhost:4174', hasTouch: true, viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  await open(page, plan);
  const c = canvas(page);
  expect(await c.evaluate((e) => getComputedStyle(e).touchAction)).toBe('pan-y');
  await c.tap();
  expect(await c.evaluate((e) => getComputedStyle(e).touchAction)).toBe('none');
  await expect(details(page)).toContainText('ID P-2');
  const before = await pixels(page, c, CYAN);
  // Two fingers move apart.
  await c.evaluate((e) => {
    const { left, top, width, height } = e.getBoundingClientRect();
    const send = (type: string, id: number, x: number) =>
      e.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: left + width / 2 + x, clientY: top + height / 2, bubbles: true }));
    e.setPointerCapture = () => {};
    send('pointerdown', 11, -20); send('pointerdown', 12, 20);
    for (let i = 20; i <= 100; i += 10) { send('pointermove', 11, -i); send('pointermove', 12, i); }
    send('pointerup', 11, -100); send('pointerup', 12, 100);
  });
  expect(await pixels(page, c, CYAN)).toBeGreaterThan(before * 1.3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

test('if the viewer fails, the download still works', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await page.getByRole('radio', { name: 'JSON to DWG' }).check();
  await page.locator('#file').setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(plan)) });
  await expect(page.getByText('The drawing cannot be shown here')).toBeVisible({ timeout: 60_000 });
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download DWG' }).click();
  expect((await waiting).suggestedFilename()).toBe('plan.dwg');
});

test('50,000 piles stay usable', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Timed in Chromium only');
  const many = Array.from({ length: 50_000 }, (_, n) => pile(n, (n % 250) * 10)).map((e, n) => {
    const y = N + Math.floor(n / 250) * 10;
    const p = e as Entity & { type: 'insert' };
    return { ...p, position: [p.position[0], y, 100], attributes: [] } as Entity;
  });
  await open(page, { ...plan, entities: many });
  const slowest = await canvas(page).evaluate(async (e) => {
    let worst = 0;
    for (const key of ['+', '+', 'ArrowLeft', '0', '-', '0']) {
      const start = performance.now();
      e.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
      worst = Math.max(worst, performance.now() - start);
    }
    return worst;
  });
  console.log(`50,000 piles: the slowest step took ${Math.round(slowest)} ms`);
  expect(slowest).toBeLessThan(1000);
});
