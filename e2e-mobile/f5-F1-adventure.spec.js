/**
 * F5 piece F1: the 4-page adventure is never a dead end.
 *
 * An empty comic (no picture characters, no background on the shelf) still
 * offers the ready-made heroes and a plain background, so "Make my 4 pages"
 * turns on and makes four pages in one undo step. A picture chosen with
 * "Choose a picture" is checked with the app's own words, becomes the place,
 * and joins the comic with the pages. Laptop window only, as the kit is.
 */
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
const PAGE = { width: 1240, height: 1754 };
const PANEL_COUNTS = [1, 3, 3, 2];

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
function emptyComicFile() {
  const now = '2026-12-10T10:00:00.000Z';
  const comic = {
    format: 'comic-studio',
    version: 3,
    id: 'comic_f5_f1',
    title: 'Empty',
    createdAt: now,
    updatedAt: now,
    page: { ...PAGE },
    credits: [],
    characters: [],
    assets: {},
    pages: [{
      id: 'page_f5_1', kind: 'story', layout: '1', titleBar: null, narration: '', dialogue: [],
      panels: [], objects: [],
    }],
  };
  return Buffer.from(zipSync({ 'comic.json': strToU8(JSON.stringify(comic)) }, { level: 0 }));
}

async function savedComic(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save-file').click()]);
  const zip = unzipSync(new Uint8Array(readFileSync(await download.path())));
  return JSON.parse(strFromU8(zip['comic.json']));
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

test('an empty comic makes 4 pages with a ready-made hero and a plain background, in one undo', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openKit(page, emptyComicFile());

  // Ready-made heroes are always offered, with a picture of the art they draw.
  const ready = dialog.locator('.storyboard-pick[data-ready]').first();
  await expect(ready).toBeVisible();
  await expect.poll(() => ready.locator('img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  const readyId = await ready.getAttribute('data-ready');
  expect(readyId).toBeTruthy();

  await expect(dialog.getByRole('button', { name: '⬜ Plain background' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '🖼️ Choose a picture' })).toBeVisible();
  await expect(dialog.getByText('or paste one with Ctrl+V')).toBeVisible();

  const make = dialog.getByRole('button', { name: '✅ Make my 4 pages' });
  await expect(make).toBeDisabled();
  await ready.click();
  await expect(make).toBeDisabled();
  await dialog.getByRole('button', { name: '⬜ Plain background' }).click();
  await expect(make).toBeEnabled();
  await make.click();

  await expect(page.locator('.page-thumb')).toHaveCount(5);
  const made = await savedComic(page);
  // The character is in the comic, as the Character tool would add it.
  const hero = made.characters.find((c) => c.id === readyId);
  expect(hero).toBeTruthy();
  expect(hero.style).not.toBe('picture');
  expect(Object.keys(hero.parts || {}).length).toBeGreaterThan(0);
  // A plain background: no pictures at all, one hero in every panel.
  const kitPages = made.pages.slice(1);
  kitPages.forEach((p, i) => {
    expect(p.objects.filter((o) => o.type === 'image')).toHaveLength(0);
    const heroes = p.objects.filter((o) => o.type === 'character' && o.characterId === readyId);
    expect(heroes).toHaveLength(PANEL_COUNTS[i]);
    for (const one of heroes) {
      expect(one.expression).toBe('happy');
      expect(one.w).toBeGreaterThan(0);
      expect(one.h).toBeGreaterThan(0);
    }
  });
  // One press is one undo step: the pages and the character go together.
  await page.keyboard.press('Control+z');
  await expect(page.locator('.page-thumb')).toHaveCount(1);
  expect((await savedComic(page)).characters.some((c) => c.id === readyId)).toBe(false);
  expect(errors).toEqual([]);
});

test('Choose a picture refuses what is not a picture and what is too big, with the app\'s words', async ({ page }) => {
  const dialog = await openKit(page, emptyComicFile());
  const input = dialog.locator('input[type="file"]');
  const placePicks = dialog.locator('.storyboard-count').filter({ hasText: '🏞️' }).locator('.storyboard-pick');

  await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') });
  await expect(dialog.locator('.storyboard-msg')).toHaveText('Please choose a PNG or JPEG picture.');
  await expect(placePicks).toHaveCount(1);

  const huge = Buffer.alloc(26 * 1024 * 1024, 1);
  await input.setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: huge });
  await expect(dialog.locator('.storyboard-msg')).toHaveText('That picture is 26.0 MB. Please choose one under 25 MB.');
  await expect(placePicks).toHaveCount(1);
  // Still nothing to make: the refused files never became a place.
  await dialog.locator('.storyboard-pick[data-ready]').first().click();
  await expect(dialog.getByRole('button', { name: '✅ Make my 4 pages' })).toBeDisabled();
});

test('a chosen picture becomes the place and joins the comic with the 4 pages', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openKit(page, emptyComicFile());
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'My place.png', mimeType: 'image/png', buffer: flatPng(320, 240, [30, 160, 30]),
  });
  const chip = dialog.getByRole('button', { name: 'My place', exact: true });
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await dialog.locator('.storyboard-pick[data-ready]').first().click();
  await dialog.getByRole('button', { name: '✅ Make my 4 pages' }).click();

  await expect(page.locator('.page-thumb')).toHaveCount(5);
  const made = await savedComic(page);
  made.pages.slice(1).forEach((p, i) => {
    const backgrounds = p.objects.filter((o) => o.type === 'image');
    expect(backgrounds).toHaveLength(PANEL_COUNTS[i]);
    for (const background of backgrounds) {
      expect(made.assets[background.assetHash]).toBeTruthy();
      expect(background.panelId).toBeTruthy();
    }
  });
  expect(errors).toEqual([]);
});
