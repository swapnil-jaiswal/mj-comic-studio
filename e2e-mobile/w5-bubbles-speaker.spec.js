/**
 * Wave 5, piece W2 (idea C18): a new speech bubble aims at a speaker.
 *
 * Pressed on the sample comic's cover (two characters, two captions and a
 * sound word, no bubble yet), the Bubble tool must:
 *   - talk for the character nearest the panel's middle (no chosen character,
 *     and both characters have no bubble yet);
 *   - put the bubble inside the cover's panel, with its tail tip on that
 *     character's face (the top fifth of its drawn figure);
 *   - cover none of the words already on the page;
 *   - leave every object that was already there exactly as it was.
 * With a character chosen, the bubble talks for that one instead. One Undo
 * takes the bubble off again (laptop).
 *
 * Checked on the laptop window and on a Pixel-sized phone, read back from the
 * file the app's own Save writes.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { openTool } from './joined.js';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== LAPTOP_PROJECT && !testInfo.project.name.startsWith('chromium-pixel'),
    `laptop and Pixel windows only (${testInfo.project.name})`,
  );
});


/** Save the open comic through the real button (or the phone's More sheet). */
async function savedComic(page) {
  const phone = await page.evaluate(() => Boolean(document.documentElement.dataset.phone));
  let button;
  if (phone) {
    const box = page.viewportSize();
    if (box.width <= box.height) await page.locator('#top-more').click();
    else await page.locator('#mobile-bar #mob-more').click();
    await expect(page.locator('#more-sheet')).toBeVisible();
    button = page.locator('#more-sheet #save-file');
  } else {
    button = page.locator('#save-file');
  }
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  if (phone) {
    // The More sheet stays up after a save: close it as a child would.
    await page.keyboard.press('Escape');
    await expect(page.locator('#more-sheet')).toBeHidden();
  }
  const zip = unzipSync(new Uint8Array(readFileSync(await download.path())));
  if (!zip['comic.json']) throw new Error('the .comic file has no comic.json');
  return JSON.parse(strFromU8(zip['comic.json']));
}

/** The turned box an object covers (rotation about its top-left corner). */
function turned(object) {
  const w = Number(object.w) || 0;
  const h = Number(object.h) || 0;
  const x = Number(object.x) || 0;
  const y = Number(object.y) || 0;
  const deg = Number(object.rotation) || 0;
  const points = [[0, 0], [w, 0], [w, h], [0, h]];
  if (object.type === 'bubble' && object.tail) {
    points.push([Number(object.tail.x) || 0, Number(object.tail.y) || 0]);
  }
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const xs = points.map(([px, py]) => x + px * cos - py * sin);
  const ys = points.map(([px, py]) => y + px * sin + py * cos);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
}

/** The area two boxes share. */
function shared(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** The drawn part of a character's box: the block-world figure's ink. */
function drawnFigure(comic, character) {
  const def = comic.characters.find((c) => c.id === character.characterId);
  const s = Math.min(character.w / 300, character.h / 900);
  if (def && def.style === 'blockworld') {
    const h = 542 * s;
    return { x: character.x, y: character.y + character.h * 0.98 - h, w: character.w, h };
  }
  return { x: character.x, y: character.y, w: character.w, h: character.h };
}

/** How much of the page's other words a box covers. */
function wordCover(box, objects) {
  return objects
    .filter((o) => ['caption', 'bubble', 'sfx'].includes(o.type))
    .reduce((sum, o) => sum + shared(box, turned(o)), 0);
}

/** The character nearest the panel's middle, by its box's centre. */
function nearestToMiddle(characters, panel) {
  const mid = { x: panel.x + panel.w / 2, y: panel.y + panel.h / 2 };
  let best = null;
  let bestDistance = Infinity;
  for (const c of characters) {
    const b = turned(c);
    const d = Math.hypot(b.x + b.w / 2 - mid.x, b.y + b.h / 2 - mid.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = c;
    }
  }
  return best;
}

/** The face point a bubble's tail points at, from the saved shape. */
function tailTip(bubble) {
  return { x: bubble.x + bubble.tail.x, y: bubble.y + bubble.tail.y };
}

/** Is the point in the top fifth of the character's drawn figure? */
function onFace(comic, character, point) {
  const ink = drawnFigure(comic, character);
  return point.x >= ink.x && point.x <= ink.x + ink.w
    && point.y >= ink.y - 1 && point.y <= ink.y + ink.h * 0.2 + 1;
}

/** Wait for the page to be drawn before saving or pressing. */
async function ready(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(200);
}

test('a new bubble talks for a character in its panel and covers no words', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  const before = await savedComic(page);
  const coverBefore = before.pages[0];
  const panel = coverBefore.panels[0];
  const oldObjects = coverBefore.objects;
  expect(oldObjects.every((o) => o.type !== 'bubble')).toBe(true);

  await openTool(page, 'bubble');
  await expect(page.locator('.bubbles-pop')).toBeVisible();

  const after = await savedComic(page);
  const cover = after.pages[0];
  expect(cover.objects).toHaveLength(oldObjects.length + 1);
  // Nothing that was already there moved or changed.
  expect(cover.objects.slice(0, oldObjects.length)).toEqual(oldObjects);

  const bubble = cover.objects[cover.objects.length - 1];
  expect(bubble.type).toBe('bubble');
  const box = { x: bubble.x, y: bubble.y, w: bubble.w, h: bubble.h };

  // Wholly inside the cover's panel: never across the gutter.
  expect(bubble.x).toBeGreaterThanOrEqual(panel.x);
  expect(bubble.y).toBeGreaterThanOrEqual(panel.y);
  expect(bubble.x + bubble.w).toBeLessThanOrEqual(panel.x + panel.w);
  expect(bubble.y + bubble.h).toBeLessThanOrEqual(panel.y + panel.h);
  // Never over words (captions and the sound word; the old bubble list is empty).
  expect(wordCover(box, cover.objects.filter((o) => o.id !== bubble.id))).toBe(0);

  // The speaker is the character nearest the panel's middle, and the tail tip
  // lands on its face: the top fifth of its drawn figure.
  const characters = cover.objects.filter((o) => o.type === 'character');
  expect(characters).toHaveLength(2);
  const speaker = nearestToMiddle(characters, panel);
  expect(onFace(after, speaker, tailTip(bubble))).toBe(true);

  // Phones: the page still does not scroll sideways.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('a chosen character is the one the new bubble talks for', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  const before = await savedComic(page);
  const cover = before.pages[0];
  const panel = cover.panels[0];
  const characters = cover.objects.filter((o) => o.type === 'character');
  // Choose the character that is NOT nearest the panel's middle, so the
  // choice has to be what decides it.
  const nearest = nearestToMiddle(characters, panel);
  const chosen = characters.find((c) => c.id !== nearest.id);
  const ink = drawnFigure(before, chosen);

  // Tap it on the page, the way a child would.
  const canvas = await page.locator('#stage canvas.lower-canvas').boundingBox();
  const at = {
    x: canvas.x + ((chosen.x + chosen.w / 2) / before.page.width) * canvas.width,
    y: canvas.y + ((ink.y + ink.h * 0.6) / before.page.height) * canvas.height,
  };
  await page.mouse.click(at.x, at.y);
  // The object tools appear when it is chosen.
  await expect(page.locator('.objects-bar')).toBeVisible();

  await openTool(page, 'bubble');
  await expect(page.locator('.bubbles-pop')).toBeVisible();

  const after = await savedComic(page);
  const bubble = after.pages[0].objects[after.pages[0].objects.length - 1];
  expect(bubble.type).toBe('bubble');
  expect(onFace(after, chosen, tailTip(bubble))).toBe(true);
  const box = { x: bubble.x, y: bubble.y, w: bubble.w, h: bubble.h };
  expect(wordCover(box, after.pages[0].objects.filter((o) => o.id !== bubble.id))).toBe(0);
  expect(bubble.x).toBeGreaterThanOrEqual(panel.x);
  expect(bubble.x + bubble.w).toBeLessThanOrEqual(panel.x + panel.w);
  expect(bubble.y).toBeGreaterThanOrEqual(panel.y);
  expect(bubble.y + bubble.h).toBeLessThanOrEqual(panel.y + panel.h);
  expect(errors).toEqual([]);
});

test('one Undo takes the new bubble off again', async ({ page }) => {
  test.skip(test.info().project.name !== LAPTOP_PROJECT, 'the keyboard shortcut is the laptop\'s');
  await ready(page);
  const before = await savedComic(page);
  const count = before.pages[0].objects.length;

  await openTool(page, 'bubble');
  await expect(page.locator('.bubbles-pop')).toBeVisible();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo add bubble');

  await page.keyboard.press('Control+z');
  await expect(page.locator('#undo')).not.toHaveAttribute('title', 'Undo add bubble');
  const after = await savedComic(page);
  expect(after.pages[0].objects).toHaveLength(count);
  expect(after.pages[0].objects).toEqual(before.pages[0].objects);
});
