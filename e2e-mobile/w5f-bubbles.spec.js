/**
 * Wave 5 review fixes (piece w5f-bubbles): a new bubble's tail is part of the
 * bubble, so a spot above the head whose body is clear of words is still
 * wrong when the tail that reaches down to the face crosses a caption.
 *
 * The test opens a comic made in the test itself: one panel, one block-style
 * character standing low, and one caption lying across the top of the head,
 * between the face and the free space above. Pressing 💬 Bubble must not draw
 * the bubble's body or its tail over that caption, and the tail tip must
 * still land on the face.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { createComic, createPage, createObject } from '../src/format/comic.js';
import { PAGE_SIZES } from '../src/format/shapes.js';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
});

const PAGE = PAGE_SIZES.tall;
const PANEL = { id: 'panel_1', x: 40, y: 40, w: PAGE.width - 80, h: PAGE.height - 80 };
const HERO = { x: 530, y: 1454, w: 180, h: 240 };
// The face of a block-style kid is 15 % down its drawn box, which fills the box.
const FACE = { x: HERO.x + HERO.w / 2, y: HERO.y + HERO.h * 0.15 };
// Under where a full-size bubble above the head ends (y 1442) and above the face (1490).
const CAPTION = { x: 540, y: 1444, w: 160, h: 40 };

/** A one-page comic with the hero and the caption, ready to open from a file. */
function comicFile() {
  const comic = createComic('Tail test');
  const page = createPage('story', '1');
  page.panels = [{ ...PANEL }];
  comic.characters.push({ id: 'char_hero', name: 'Hero', style: 'blocky', parts: {}, colors: {} });
  page.objects.push(
    createObject('character', { characterId: 'char_hero', expression: 'happy', ...HERO, panelId: PANEL.id }),
    createObject('caption', { text: 'Look out!', ...CAPTION, panelId: PANEL.id }),
  );
  comic.pages = [page];
  return Buffer.from(zipSync({ 'comic.json': strToU8(JSON.stringify(comic)) }, { level: 0 }));
}

/** A one-page comic whose whole page is already covered in words. */
function fullPageFile() {
  const comic = createComic('Full page');
  const page = createPage('story', '1');
  page.panels = [{ ...PANEL }];
  page.objects.push(createObject('caption', { text: 'Lots of words', x: 0, y: 0, w: PAGE.width, h: PAGE.height }));
  comic.pages = [page];
  return Buffer.from(zipSync({ 'comic.json': strToU8(JSON.stringify(comic)) }, { level: 0 }));
}

/** Save the open comic through the real button. */
async function savedComic(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save-file').click()]);
  const zip = unzipSync(new Uint8Array(readFileSync(await download.path())));
  if (!zip['comic.json']) throw new Error('the .comic file has no comic.json');
  return JSON.parse(strFromU8(zip['comic.json']));
}

/** The tail's three points as shape.js draws a speech tail, worked out here. */
function tailPoints(bubble) {
  const cx = bubble.x + bubble.w / 2;
  const cy = bubble.y + bubble.h / 2;
  const rx = Math.max(1, bubble.w / 2 - 4);
  const ry = Math.max(1, bubble.h / 2 - 4);
  const tip = { x: bubble.x + bubble.tail.x, y: bubble.y + bubble.tail.y };
  const t0 = Math.atan2((tip.y - cy) / ry, (tip.x - cx) / rx);
  const at = (a) => ({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  return [tip, at(t0 + 0.16), at(t0 - 0.16)];
}

/** Is a point inside a triangle? */
function inTriangle(p, [a, b, c]) {
  const d1 = (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y);
  const d2 = (p.x - c.x) * (b.y - c.y) - (b.x - c.x) * (p.y - c.y);
  const d3 = (p.x - a.x) * (c.y - a.y) - (c.x - a.x) * (p.y - a.y);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/** Does a bubble's drawn body or its tail cover any part of a word's box? */
function drawnCovers(bubble, rect) {
  const w = Math.max(0, Math.min(bubble.x + bubble.w, rect.x + rect.w) - Math.max(bubble.x, rect.x));
  const h = Math.max(0, Math.min(bubble.y + bubble.h, rect.y + rect.h) - Math.max(bubble.y, rect.y));
  if (w > 0 && h > 0) return true;
  const tri = tailPoints(bubble);
  for (let i = 1; i < 24; i += 1) {
    for (let j = 1; j < 10; j += 1) {
      const p = { x: rect.x + (rect.w * i) / 24, y: rect.y + (rect.h * j) / 10 };
      if (inTriangle(p, tri)) return true;
    }
  }
  return false;
}

test('the bubble tail never crosses a caption between the free space and the face', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({ name: 'tail.comic', mimeType: 'application/zip', buffer: comicFile() });
  await expect(page.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
  await page.waitForTimeout(500);

  // Choose the hero on the page, the way a child would.
  const canvas = await page.locator('#stage canvas.lower-canvas').boundingBox();
  await page.mouse.click(
    canvas.x + ((HERO.x + HERO.w / 2) / PAGE.width) * canvas.width,
    canvas.y + ((HERO.y + HERO.h / 2) / PAGE.height) * canvas.height,
  );
  await expect(page.locator('.objects-bar')).toBeVisible();

  // Press 💬 Bubble.
  await page.locator('#tools button[data-tool="bubble"]').click();
  await expect(page.locator('.bubbles-pop')).toBeVisible();

  const after = await savedComic(page);
  const cover = after.pages[0];
  expect(cover.objects).toHaveLength(3);
  const bubble = cover.objects[2];
  expect(bubble.type).toBe('bubble');

  // Inside the panel, never across the gutter.
  expect(bubble.x).toBeGreaterThanOrEqual(PANEL.x);
  expect(bubble.y).toBeGreaterThanOrEqual(PANEL.y);
  expect(bubble.x + bubble.w).toBeLessThanOrEqual(PANEL.x + PANEL.w);
  expect(bubble.y + bubble.h).toBeLessThanOrEqual(PANEL.y + PANEL.h);

  // The body and the tail keep off the caption.
  expect(drawnCovers(bubble, CAPTION)).toBe(false);

  // The tail tip still lands on the face.
  expect(bubble.x + bubble.tail.x).toBeCloseTo(FACE.x, 0);
  expect(bubble.y + bubble.tail.y).toBeCloseTo(FACE.y, 0);

  // Sanity: the full-size spot above the head would have crossed the caption
  // with its tail, so the caption is what moved the bubble.
  const aboveFullSize = { x: 410, y: 1182, w: 420, h: 260, tail: { x: 210, y: 308 } };
  expect(drawnCovers(aboveFullSize, CAPTION)).toBe(true);
  expect(errors).toEqual([]);
});

test('when no spot is clear of words, nothing is added and the child is told', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({ name: 'full.comic', mimeType: 'application/zip', buffer: fullPageFile() });
  await expect(page.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
  await page.waitForTimeout(500);

  const undoBefore = await page.locator('#undo').getAttribute('title');
  await page.locator('#tools button[data-tool="bubble"]').click();

  // The child is told, in the app's own status line, that there is no room.
  await expect(page.locator('#status')).toHaveText('No room for a bubble here. Make the words smaller or pick another panel.');
  // No undo step was opened and no bubble was added.
  await expect(page.locator('#undo')).not.toHaveAttribute('title', 'Undo add bubble');
  expect(await page.locator('#undo').getAttribute('title')).toBe(undoBefore);
  const after = await savedComic(page);
  expect(after.pages[0].objects).toHaveLength(1);
  expect(after.pages[0].objects[0].type).toBe('caption');
  expect(errors).toEqual([]);
});
