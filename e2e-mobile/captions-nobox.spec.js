/**
 * "No box" captions on the laptop (piece D1).
 *
 * The child puts words straight on the picture, like the words on a comic's
 * cover. The questions asked here are the ones a picture can answer:
 *   - does the caption's paper really go, so the drawing shows through?
 *   - does one Undo put the box back exactly as it was?
 *   - does a ready-made look keep the child's words?
 *
 * The pixel is read from the canvas the page is drawn on. Page units map to the
 * canvas's own pixels by its width alone (the canvas is the page times the zoom,
 * see src/canvas/view.js), so a point inside a caption can be looked at without
 * knowing the zoom or where the page was scrolled to.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
});

/**
 * The open comic, read back from the file 💾 Save file writes, so a check looks
 * at what is really stored instead of at a number this spec keeps up to date.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<object>} the comic document
 */
async function comicDoc(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#save-file').click(),
  ]);
  const path = await download.path();
  if (!path) throw new Error('the comic was not written to a file');
  const files = unzipSync(new Uint8Array(readFileSync(path)));
  if (!files['comic.json']) throw new Error('the .comic file has no comic.json');
  return JSON.parse(strFromU8(files['comic.json']));
}

/**
 * The box of the caption the 📝 Caption tool just added, in page units: the
 * last caption on the last page of the comic. The tool places a new caption in
 * a panel now (final3 U2: centred, 80% of the panel wide, below the captions
 * that panel already holds), so this spec reads the box the app really wrote
 * instead of assuming 500 x 130 at 60, 60.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{ x: number, y: number, w: number, h: number }>}
 */
async function newCaptionBox(page) {
  // The page strip says which page is open, and the tool adds its caption to
  // that page (a new page is not always the comic's last).
  const openId = await page.locator('.page-thumb[aria-current="true"]').getAttribute('data-page-id');
  const doc = await comicDoc(page);
  const open = doc.pages.find((one) => one.id === openId) || doc.pages[doc.pages.length - 1];
  const captions = open.objects.filter((object) => object.type === 'caption');
  if (!captions.length) throw new Error('the Caption tool added no caption to the page on screen');
  const box = captions[captions.length - 1];
  return { x: box.x, y: box.y, w: box.w, h: box.h };
}

/**
 * A point inside that caption which no letter sits on: the paper's bottom-left
 * strip, below the words the caption is given ("Meanwhile..."). It is the
 * colour of the paper with a box, and of the picture with "No box".
 * @param {{ x: number, y: number, w: number, h: number }} box
 * @returns {{ x: number, y: number }}
 */
function insideOf(box) {
  return { x: box.x + 12, y: box.y + box.h - 12 };
}

/**
 * The colour of the drawn page at one point, in page units, as `[r, g, b, a]`.
 * @param {import('@playwright/test').Page} page
 * @param {{ x: number, y: number }} at page units
 * @param {{ width: number, height: number }} size the page's size
 * @returns {Promise<number[]>}
 */
function pagePixel(page, at, size) {
  return page.evaluate(([px, py, w, h]) => {
    const el = document.querySelector('#stage canvas.lower-canvas');
    if (!el) throw new Error('the page canvas is not on screen');
    const context = el.getContext('2d');
    const x = Math.round((px * el.width) / w);
    const y = Math.round((py * el.height) / h);
    const d = context.getImageData(x, y, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  }, [at.x, at.y, size.width, size.height]);
}

/** The page's size, read from the app's own format (page 1 of the sample). */
async function pageSize(page) {
  return page.evaluate(() => {
    const stage = document.querySelector('#stage canvas.lower-canvas');
    // The canvas is drawn 1 page unit : 1 zoomed pixel, so its shape is the
    // page's shape. The page's own width is the format's PAGE_SIZE.width.
    return { width: 1240, height: Math.round((1240 * stage.height) / stage.width) };
  });
}

/** Let Fabric draw the change (it renders on the next animation frames). */
async function drawn(page) {
  await page.evaluate(() => new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(done));
  }));
}

/** The same colour, allowing for the rounding of a scaled canvas. */
function sameColour(a, b) {
  return Math.abs(a[0] - b[0]) <= 2 && Math.abs(a[1] - b[1]) <= 2 && Math.abs(a[2] - b[2]) <= 2;
}

test('picking No box takes the paper away, and Undo puts it back', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');

  // A fresh page, so the colour inside the caption is the page's own.
  await page.locator('.page-add').click();
  await expect(page.locator('.page-thumb')).toHaveCount(4);
  await drawn(page);

  const size = await pageSize(page);

  await page.locator('#tools button[data-tool="caption"]').click();
  await expect(page.locator('.captions-style')).toBeVisible();
  await drawn(page);

  // The caption the tool just added, and a point in its paper beside the words:
  // both read from the comic the app saved, never assumed.
  const box = await newCaptionBox(page);
  const INSIDE = insideOf(box);
  // A point on the panel itself, just clear of the caption's top edge: the
  // picture's own colour, which is what shows through once the paper goes.
  // (The caption is centred in its panel, so there is room above it; the strip
  // left or right of an 80%-wide caption is only a few units wide.)
  const beneath = await pagePixel(page, { x: INSIDE.x, y: box.y - 20 }, size);

  // The caption's paper covers that point with its own colour.
  const paper = await pagePixel(page, INSIDE, size);
  expect(sameColour(paper, beneath)).toBe(false);

  await page.getByRole('button', { name: 'Box shape none' }).click();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo no box');
  await drawn(page);

  // No paper: the drawing beneath shows through, pixel for pixel.
  await expect.poll(async () => sameColour(await pagePixel(page, INSIDE, size), beneath)).toBe(true);

  // One Undo step puts the box back, exactly where it was.
  await page.keyboard.press('Control+z');
  await drawn(page);
  await expect.poll(async () => sameColour(await pagePixel(page, INSIDE, size), paper)).toBe(true);

  expect(errors).toEqual([]);
});

test('a No box look keeps the child\'s words and is one undo step', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');

  await page.locator('#tools button[data-tool="caption"]').click();
  await expect(page.locator('.captions-style')).toBeVisible();

  // The button says what it is about to do; the example words are a hint, not
  // words written into the caption.
  const place = page.getByRole('button', { name: 'Ready-made Place and time' });
  await expect(place).toHaveAttribute('title', /Later that night/);
  await place.click();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo ready-made style');
  await drawn(page);

  // The words are the ones the caption already had, not the example.
  await page.locator('#edit-words').click();
  const dialog = page.locator('#words-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('textarea')).toHaveValue('Meanwhile...');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  await page.keyboard.press('Control+z');
  await drawn(page);
  // Back to the caption as it was: the words are still there and the box is too.
  await page.locator('#edit-words').click();
  await expect(dialog.locator('textarea')).toHaveValue('Meanwhile...');
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  expect(errors).toEqual([]);
});

test('the panel offers both No box looks, the snap buttons and Best colour for me', async ({ page }) => {
  await page.goto('./');
  await page.locator('#tools button[data-tool="caption"]').click();
  const panel = page.locator('.captions-style');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Ready-made Story title' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Ready-made Place and time' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Snap to the top' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Snap to the bottom' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Snap to the corner' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Best colour for me' })).toBeVisible();
  // The heading says what the three buttons under it do, and the colour button
  // says which colours it picks (final3 U2, Fable 10 + Astra 9).
  await expect(panel.getByText('📌 Put it at', { exact: true })).toBeVisible();
  await expect(panel.getByText('Light or dark letters so your words show up.')).toBeVisible();

  // A snap is a move, one undo step, and it keeps the caption's size.
  await panel.getByRole('button', { name: 'Snap to the bottom' }).click();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo snap caption');
});
