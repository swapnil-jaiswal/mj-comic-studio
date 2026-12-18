/**
 * R9 (C21): every hero and every place the 4-page adventure offers shows a
 * small picture of what the kit will paint, beside its name, and the chosen one
 * shows a tick. The state a screen reader reads is the chip's own aria-pressed.
 *
 * The .comic file made here has two picture characters (Robo, Bo) and one kept
 * background (Hill), so both rows have a choice to make and the tick can be
 * watched moving from one to the other. The pictures are real bytes in the
 * file, so a chip that never got one would show up as a 0-wide image: this is
 * the check that the picture store really hands a picture out through the chip.
 *
 * Laptop project only: the rows are laid out for the 1366x768 window, and this
 * spec is about the desktop dialog rather than the phone tray.
 */
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { zipSync, strToU8 } from 'fflate';
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
const PAGE = { width: 1240, height: 1754 };
const PANEL = { x: 60, y: 60, w: 1120, h: 1634 };

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

function flatPng(w, h, [r, g, b]) {
  const stride = w * 3 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const at = y * stride + 1 + x * 3;
      raw[at] = r;
      raw[at + 1] = g;
      raw[at + 2] = b;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * The test comic: one page, Robo and Bo as picture characters, Hill kept on the
 * background shelf.
 * @returns {{ file: Buffer, roboHash: string, boHash: string, hillHash: string }}
 */
function comicFile() {
  const files = {};
  const assets = {};
  const add = (png, w, h, extra = {}) => {
    const hash = createHash('sha256').update(png).digest('hex');
    assets[hash] = { hash, mime: 'image/png', width: w, height: h, ...extra };
    files[`images/${hash}.png`] = [new Uint8Array(png), { level: 0 }];
    return hash;
  };
  const roboHash = add(flatPng(300, 600, [200, 30, 30]), 300, 600);
  const boHash = add(flatPng(240, 480, [30, 120, 200]), 240, 480);
  const hillHash = add(flatPng(320, 240, [30, 30, 200]), 320, 240, {
    shelf: 'background', label: 'Hill', shelvedAt: '2026-12-10T09:00:00.000Z',
  });
  const panel = { id: 'panel_r9_1', ...PANEL };
  const now = '2026-12-10T10:00:00.000Z';
  const comic = {
    format: 'comic-studio',
    version: 3,
    id: 'comic_r9_picks',
    title: 'R9 picks',
    createdAt: now,
    updatedAt: now,
    page: { ...PAGE },
    credits: [],
    characters: [
      { id: 'char_robo', name: 'Robo', style: 'picture', parts: {}, colors: {}, poses: [{ name: 'standing', hash: roboHash }] },
      { id: 'char_bo', name: 'Bo', style: 'picture', parts: {}, colors: {}, poses: [{ name: 'standing', hash: boHash }] },
    ],
    assets,
    pages: [{
      id: 'page_r9_1', kind: 'cover', layout: '1', titleBar: null, narration: '', dialogue: [],
      panels: [panel],
      objects: [],
    }],
  };
  files['comic.json'] = strToU8(JSON.stringify(comic));
  return { file: Buffer.from(zipSync(files, { level: 0 })), roboHash, boHash, hillHash };
}

/** Open the app on the test comic and show the kit's two pick rows. */
async function openKit(page, file) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({ name: 'r9.comic', mimeType: 'application/zip', buffer: file });
  await expect(page.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.locator('#tools button[data-tool="storyboard"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '📖 4-page adventure' }).click();
  return dialog;
}

/** The row whose label carries `word` (the 🦸 or 🏞️ of its heading). */
function row(dialog, word) {
  return dialog.locator('.storyboard-count').filter({ hasText: word });
}

/** The pick chips of a row, in the order the dialog draws them. */
function chips(dialog, word) {
  return row(dialog, word).locator('.storyboard-pick');
}

test('each hero and the place show the picture the kit will paint, beside its name', async ({ page }) => {
  const { file } = comicFile();
  const dialog = await openKit(page, file);

  const heroes = chips(dialog, '🦸');
  // The comic's own heroes come first, then the ready-made ones (F5 F1).
  await expect(heroes.nth(0).locator('.storyboard-pick-name')).toHaveText('Robo');
  await expect(heroes.nth(1).locator('.storyboard-pick-name')).toHaveText('Bo');
  // (Bo is found exactly: "Bo" is inside "Robo", and a substring would find both.)
  await expect(dialog.getByRole('button', { name: 'Robo', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Bo', exact: true })).toBeVisible();

  // Every chip's picture really loaded: a width of 0 would mean no picture.
  const hill = dialog.getByRole('button', { name: 'Hill', exact: true });
  for (const chip of [heroes.nth(0), heroes.nth(1), hill]) {
    const picture = chip.locator('.storyboard-pick-picture');
    await expect(picture).toBeVisible();
    await expect(picture).toHaveAttribute('alt', '');
    await expect.poll(() => picture.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(hill.locator('.storyboard-pick-name')).toHaveText('Hill');
  // Plain background has no picture at all: its ⬜ and its name only.
  const plain = dialog.getByRole('button', { name: '⬜ Plain background' });
  await expect(plain.locator('.storyboard-pick-name')).toHaveText('⬜ Plain background');
  await expect(plain.locator('.storyboard-pick-picture')).toHaveCount(0);

  // A finger's target: the picture makes the chip no smaller than 44 px.
  const box = await heroes.nth(0).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
});

test('the tick is on the chosen chip alone, it says so in aria-pressed, and nothing moves', async ({ page }) => {
  const { file } = comicFile();
  const dialog = await openKit(page, file);
  const heroes = chips(dialog, '🦸');

  const tickVisibility = (chip) => chip.locator('.storyboard-pick-tick')
    .evaluate((node) => getComputedStyle(node).visibility);
  const nameBox = (chip) => chip.locator('.storyboard-pick-name').boundingBox();

  // Nothing chosen yet: no tick is shown, and the row says so.
  await expect(heroes.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await expect(heroes.nth(1)).toHaveAttribute('aria-pressed', 'false');
  expect(await tickVisibility(heroes.nth(0))).toBe('hidden');
  const nameBefore = await nameBox(heroes.nth(0));

  heroes.nth(0).click();
  const after = chips(dialog, '🦸');
  await expect(after.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(after.nth(1)).toHaveAttribute('aria-pressed', 'false');
  expect(await tickVisibility(after.nth(0))).toBe('visible');
  expect(await tickVisibility(after.nth(1))).toBe('hidden');
  // The tick keeps its room on every chip, so choosing moves no word. The one
  // pixel is the chip's own pressed border (3 px becomes 4 px), which the
  // storyboard's pressed look has always had; nothing else may move.
  const nameAfter = await nameBox(after.nth(0));
  expect(Math.abs(Math.round(nameAfter.x) - Math.round(nameBefore.x))).toBeLessThanOrEqual(1);
  expect(Math.abs(Math.round(nameAfter.y) - Math.round(nameBefore.y))).toBeLessThanOrEqual(1);

  // A second press moves the tick, and never leaves two on.
  after.nth(1).click();
  const later = chips(dialog, '🦸');
  await expect(later.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await expect(later.nth(1)).toHaveAttribute('aria-pressed', 'true');
  expect(await tickVisibility(later.nth(0))).toBe('hidden');
  expect(await tickVisibility(later.nth(1))).toBe('visible');

  // The place row works the same way.
  const place = chips(dialog, '🏞️').first();
  await expect(place).toHaveAttribute('aria-pressed', 'false');
  await place.click();
  await expect(chips(dialog, '🏞️').first()).toHaveAttribute('aria-pressed', 'true');
});

test('a chip can be chosen with the keyboard, and the dialog still fits the laptop', async ({ page }) => {
  const { file } = comicFile();
  const dialog = await openKit(page, file);
  const heroes = chips(dialog, '🦸');

  // Tab to the first chip and press it: the row is rebuilt under the child's
  // focus, and the focus goes back to the chip they pressed.
  await heroes.nth(0).focus();
  await page.keyboard.press('Enter');
  await expect(chips(dialog, '🦸').nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(chips(dialog, '🦸').nth(0)).toBeFocused();

  // The whole adventure fits 1366x768 with no scrolling of the dialog itself.
  const make = dialog.getByRole('button', { name: '✅ Make my 4 pages' });
  await expect(make).toBeInViewport();
  const box = await dialog.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(768);
  const scroll = await dialog.evaluate((node) => ({ scroll: node.scrollHeight, client: node.clientHeight }));
  expect(scroll.scroll).toBeLessThanOrEqual(scroll.client + 1);

  // And the four pages still get made, with no picture missing from the state
  // the child chose (the tick is only a picture of the state, never the state).
  await chips(dialog, '🏞️').first().click();
  await make.click();
  await expect(page.locator('.page-thumb')).toHaveCount(5);
});