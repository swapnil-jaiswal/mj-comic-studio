/**
 * Fix round XA: the 4-page adventure's "Choose a picture" path.
 *
 * A normal phone-sized picture is put through the app's own picture import:
 * oriented, shrunk to 1600 px, re-encoded without EXIF, and its real size is
 * used for the pick and the saved comic. A cancelled or stale request leaves
 * no picture bytes behind. Laptop project only, as the kit is.
 */
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
const PAGE = { width: 1240, height: 1754 };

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

/** An empty comic: one page, no characters and nothing on the shelf. */
function emptyComicFile(characters = []) {
  const now = '2026-12-10T10:00:00.000Z';
  const comic = {
    format: 'comic-studio',
    version: 3,
    id: 'comic_f5x_xa',
    title: 'Empty',
    createdAt: now,
    updatedAt: now,
    page: { ...PAGE },
    credits: [],
    characters,
    assets: {},
    pages: [{
      id: 'page_f5x_xa_1', kind: 'story', layout: '1', titleBar: null, narration: '', dialogue: [],
      panels: [], objects: [],
    }],
  };
  return Buffer.from(zipSync({ 'comic.json': strToU8(JSON.stringify(comic)) }, { level: 0 }));
}

async function openKit(page, file) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({ name: 'empty.comic', mimeType: 'application/zip', buffer: file });
  await expect(page.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.locator('#tools button[data-tool="storyboard"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '📖 4-page adventure' }).click();
  return dialog;
}

async function savedComic(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save-file').click()]);
  const path = await download.path();
  if (!path) throw new Error('the comic was not written to a file');
  const zip = unzipSync(new Uint8Array(readFileSync(path)));
  return { path, comic: JSON.parse(strFromU8(zip['comic.json'])) };
}

async function assetKeys(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('comic-studio');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('assets')) {
        db.close();
        resolve([]);
        return;
      }
      const all = db.transaction('assets', 'readonly').objectStore('assets').getAllKeys();
      all.onsuccess = () => {
        db.close();
        resolve(all.result);
      };
      all.onerror = () => reject(all.error);
    };
  }));
}

/**
 * A slow decode, so a click made straight after choosing the file really
 * lands while the picture request is still waiting.
 */
async function delayDecode(page) {
  await page.addInitScript(() => {
    const orig = window.createImageBitmap;
    if (typeof orig !== 'function') return;
    window.createImageBitmap = async (...args) => {
      await new Promise((resolve) => { setTimeout(resolve, 400); });
      return orig.apply(window, args);
    };
  });
}

test('a 2400x1800 chosen picture is shrunk to 1600 px, saved, and the comic reopens', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openKit(page, emptyComicFile());
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'Big place.png', mimeType: 'image/png', buffer: flatPng(2400, 1800, [30, 160, 30]),
  });
  const chip = dialog.getByRole('button', { name: 'Big place', exact: true });
  await expect(chip).toBeVisible({ timeout: 20000 });
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await dialog.locator('.storyboard-pick[data-ready]').first().click();
  await dialog.getByRole('button', { name: '✅ Make my 4 pages' }).click();
  await expect(page.locator('.page-thumb')).toHaveCount(5, { timeout: 20000 });

  const { path, comic } = await savedComic(page);
  const sizes = Object.values(comic.assets).map((entry) => ({ width: entry.width, height: entry.height }));
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes.some((one) => one.width === 1600 && one.height === 1200)).toBe(true);
  for (const one of sizes) {
    expect(Math.max(one.width, one.height)).toBeLessThanOrEqual(1600);
  }
  for (const pageOf of comic.pages.slice(1)) {
    const backgrounds = pageOf.objects.filter((one) => one.type === 'image');
    expect(backgrounds.length).toBeGreaterThan(0);
    for (const background of backgrounds) {
      const asset = comic.assets[background.assetHash];
      expect(asset).toBeTruthy();
      expect(Math.max(asset.width, asset.height)).toBeLessThanOrEqual(1600);
    }
  }

  // Opening the saved copy goes through readComicFile / validateComic.
  await page.locator('input[accept*=".comic"]').setInputFiles(path);
  await expect(page.locator('.page-thumb')).toHaveCount(5, { timeout: 20000 });
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  expect(errors).toEqual([]);
});

test('cancelling the dialog after the picture is stored offers its bytes to the guarded cleanup', async ({ page }) => {
  const dialog = await openKit(page, emptyComicFile());
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'My place.png', mimeType: 'image/png', buffer: flatPng(320, 240, [30, 160, 30]),
  });
  await expect(dialog.getByRole('button', { name: 'My place', exact: true })).toBeVisible();
  expect((await assetKeys(page)).length).toBeGreaterThan(0);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect.poll(async () => (await assetKeys(page)).length).toBe(0);
});

test('a picture request dropped by another place pick stores and leaks nothing', async ({ page }) => {
  await delayDecode(page);
  const dialog = await openKit(page, emptyComicFile());
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'Slow place.png', mimeType: 'image/png', buffer: flatPng(320, 240, [30, 160, 30]),
  });
  await dialog.getByRole('button', { name: '⬜ Plain background' }).click();
  await page.waitForTimeout(700);
  await expect(dialog.getByRole('button', { name: '⬜ Plain background' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByRole('button', { name: 'Slow place', exact: true })).toHaveCount(0);
  expect((await assetKeys(page)).length).toBe(0);
});

test('a newer picture request wins and the older one leaves no bytes behind', async ({ page }) => {
  await delayDecode(page);
  const dialog = await openKit(page, emptyComicFile());
  const input = dialog.locator('input[type="file"]');
  await input.setInputFiles({ name: 'First.png', mimeType: 'image/png', buffer: flatPng(320, 240, [30, 160, 30]) });
  await input.setInputFiles({ name: 'Second.png', mimeType: 'image/png', buffer: flatPng(320, 240, [30, 30, 160]) });
  const second = dialog.getByRole('button', { name: 'Second', exact: true });
  await expect(second).toBeVisible({ timeout: 20000 });
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByRole('button', { name: 'First', exact: true })).toHaveCount(0);
  expect((await assetKeys(page)).length).toBe(1);
});

test('a ready-made chip says the comic own record name when that id is already saved', async ({ page }) => {
  const own = {
    id: 'char_jj', name: 'JJ', style: 'blocky', parts: {}, colors: {},
  };
  const dialog = await openKit(page, emptyComicFile([own]));
  const chip = dialog.locator('.storyboard-pick[data-ready="char_jj"]');
  await expect(chip.locator('.storyboard-pick-name')).toHaveText('JJ');
});

test('the paste hint says Cmd+V on a Mac and the dead hero note is gone', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
  });
  const dialog = await openKit(page, emptyComicFile());
  await expect(dialog.getByText('or paste one with Cmd+V')).toBeVisible();
  await expect(dialog.getByText('Make a character with 🧺 My stuff first.')).toHaveCount(0);
});
