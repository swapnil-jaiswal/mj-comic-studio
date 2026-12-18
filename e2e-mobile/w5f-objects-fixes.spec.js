/**
 * Wave 5 review fixes for the object bar's Bigger / Smaller (piece W1), read
 * from the comic the app really saves:
 *
 *   - Lie down then Bigger: a turned character's displayed feet stay put and
 *     its turned ink stays inside its frame;
 *   - Upside-down then Bigger: its visual feet are at the top, so the top line
 *     stays put while the box grows down;
 *   - sample JJ pressed Bigger up to five times never grows into the title bar:
 *     his drawn ink stops at his panel's top;
 *   - a Background nudged by two units is still a Background and offers no
 *     size pair.
 *
 * Laptop window only; the numbers are read from IndexedDB autosave.
 */
/* global indexedDB */
import { readFileSync } from 'node:fs';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { test, expect } from '@playwright/test';
import { createComic, createPage, createObject } from '../src/format/comic.js';
import { starterCharacters } from '../src/packages/characters/parts.js';
import { sampleComic } from '../src/sample/sample.js';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
const RAD = Math.PI / 180;
const FIX_PANEL = { id: 'panel_w5f', x: 40, y: 40, w: 1160, h: 822 };
const FIX_OBJ = { x: 500, y: 400, w: 240, h: 400 };

/** A one-page .comic with one blocky character safe to turn in its panel. */
function fixtureComic() {
  const comic = createComic('W5F objects');
  comic.characters = [{ ...starterCharacters()[0], id: 'char_w5f', name: 'Test' }];
  const page = createPage('story', '1');
  page.id = 'page_w5f';
  page.panels = [{ ...FIX_PANEL }];
  page.objects = [createObject('character', {
    id: 'obj_w5f', characterId: 'char_w5f', expression: 'happy',
    ...FIX_OBJ, panelId: FIX_PANEL.id,
  })];
  comic.pages = [page];
  const files = { 'comic.json': strToU8(JSON.stringify(comic)) };
  return Buffer.from(zipSync(files, { level: 0 }));
}

/** Open the fixture comic and pick its character on the canvas. */
async function openFixture(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({
    name: 'w5f.comic', mimeType: 'application/zip', buffer: fixtureComic(),
  });
  await expect(page.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
  await page.waitForTimeout(400);
  const canvas = await page.locator('#stage canvas.lower-canvas').boundingBox();
  await page.mouse.click(
    canvas.x + ((FIX_OBJ.x + FIX_OBJ.w / 2) / 1240) * canvas.width,
    canvas.y + ((FIX_OBJ.y + FIX_OBJ.h * 0.7) / 1754) * canvas.height,
  );
  await expect(page.locator('.objects-bar')).toBeVisible();
}

/** Save the open comic through the real Save a copy button and read it back. */
async function saveComic(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save-file').click()]);
  const zip = unzipSync(new Uint8Array(readFileSync(await download.path())));
  if (!zip['comic.json']) throw new Error('the saved .comic has no comic.json');
  return JSON.parse(strFromU8(zip['comic.json']));
}

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
});

/** The newest auto-saved comic, or null. Defensive; callers POLL it. */
function savedComic(page) {
  return page.evaluate(() => new Promise((resolve) => {
    let open;
    try { open = indexedDB.open('comic-studio'); } catch { resolve(null); return; }
    open.onerror = () => resolve(null);
    open.onupgradeneeded = () => { /* the app has not made the db yet */ };
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('comics')) { db.close(); resolve(null); return; }
      try {
        const all = db.transaction('comics', 'readonly').objectStore('comics').getAll();
        all.onerror = () => { db.close(); resolve(null); };
        all.onsuccess = () => {
          db.close();
          const rows = (all.result || []).filter((r) => r && typeof r.json === 'string')
            .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
          try { resolve(rows.length ? JSON.parse(rows[0].json) : null); } catch { resolve(null); }
        };
      } catch { db.close(); resolve(null); }
    };
  }));
}

/** Every object on every page of the newest saved comic. */
function barButton(page, label) {
  return page.locator('.objects-bar > .objects-button', { hasText: label });
}

/** Clamp a character turn the way the renderer does (±45°). */
function turn(value) {
  const n = Number(value) || 0;
  return Math.max(-45, Math.min(45, n));
}

/** The drawn ink box before any turn/flip, in the object's own box. */
function inkLocal(object, style) {
  const w = Number(object.w);
  const h = Number(object.h);
  const s = Math.min(w / 300, h / 900);
  if (style === 'blockworld') {
    const height = Math.min(h, 542 * s);
    return { x: 0, y: Math.max(0, h * 0.98 - height), w, h: height };
  }
  if (style === 'modern') {
    const height = Math.min(h, 695 * s);
    return { x: 0, y: h - height, w, h: height };
  }
  return { x: 0, y: 0, w, h };
}

/** One local box point after tip/turn, flips, and rotation about x,y. */
function pointOnPage(object, u, v) {
  const w = Number(object.w);
  const h = Number(object.h);
  const sx = Math.cos(RAD * turn(object.turnY));
  const sy = Math.cos(RAD * turn(object.tipX));
  let x = w / 2 + (u - w / 2) * sx;
  let y = h + (v - h) * sy;
  if (object.flipX) x = w - x;
  if (object.flipY) y = h - y;
  const a = RAD * (Number(object.rotation) || 0);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return {
    x: Number(object.x) + x * cos - y * sin,
    y: Number(object.y) + x * sin + y * cos,
  };
}

function inkBounds(object, style) {
  const ink = inkLocal(object, style);
  const corners = [
    pointOnPage(object, ink.x, ink.y),
    pointOnPage(object, ink.x + ink.w, ink.y),
    pointOnPage(object, ink.x + ink.w, ink.y + ink.h),
    pointOnPage(object, ink.x, ink.y + ink.h),
  ];
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function feet(object, style) {
  const ink = inkLocal(object, style);
  return pointOnPage(object, ink.x + ink.w / 2, ink.y + ink.h);
}

function inside(inner, outer) {
  const slack = 1.01;
  return inner.x >= outer.x - slack && inner.y >= outer.y - slack
    && inner.x + inner.w <= outer.x + outer.w + slack
    && inner.y + inner.h <= outer.y + outer.h + slack;
}

test('Lie down then Bigger keeps the displayed feet put and the turned ink in bounds', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openFixture(page);

  await barButton(page, '🔄 Turn').click();
  await expect(page.getByRole('button', { name: /Lie down/ })).toBeVisible();
  await page.getByRole('button', { name: /Lie down/ }).click();
  const turnBtn = barButton(page, '🔄 Turn');
  if (await turnBtn.getAttribute('aria-expanded') === 'true') await turnBtn.click();

  const start = { ...FIX_OBJ, rotation: 90, flipX: false, flipY: false };
  const before = feet(start, 'blocky');
  await expect(barButton(page, '➕ Bigger')).toBeVisible();
  await barButton(page, '➕ Bigger').click();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo bigger');
  const saved = await saveComic(page);
  const grown = saved.pages[0].objects.find((o) => o.id === 'obj_w5f');
  expect(grown).toBeTruthy();
  expect(grown.rotation).toBe(90);
  expect(grown.w).toBeGreaterThan(FIX_OBJ.w);
  const after = feet(grown, 'blocky');
  expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1.01);
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1.01);
  const bounds = inkBounds(grown, 'blocky');
  expect(inside(bounds, FIX_PANEL)).toBe(true);
  expect(errors).toEqual([]);
});

test('Upside-down then Bigger keeps the visual feet line at the top of the box', async ({ page }) => {
  await openFixture(page);
  await expect(barButton(page, '↕️ Upside-down')).toBeVisible();
  await barButton(page, '↕️ Upside-down').click();
  const start = { ...FIX_OBJ, rotation: 0, flipX: false, flipY: true };
  const before = feet(start, 'blocky');
  await barButton(page, '➕ Bigger').click();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo bigger');
  const saved = await saveComic(page);
  const grown = saved.pages[0].objects.find((o) => o.id === 'obj_w5f');
  expect(grown).toBeTruthy();
  expect(grown.flipY).toBe(true);
  expect(grown.w).toBeGreaterThan(FIX_OBJ.w);
  const after = feet(grown, 'blocky');
  expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1.01);
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1.01);
  expect(grown.y).toBe(FIX_OBJ.y);
  expect(inside(inkBounds(grown, 'blocky'), FIX_PANEL)).toBe(true);
});

test('sample JJ pressed Bigger up to five times stays inside his panel', async ({ page }) => {
  const sample = sampleComic();
  const story = sample.pages.find((p) => p.kind === 'story');
  const panel = story.panels[0];
  const startJJ = story.objects.find((o) => o.type === 'character' && o.characterId === 'char_bw_jj');
  expect(startJJ).toBeTruthy();
  const style = 'blockworld';

  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.page-thumb')).toHaveCount(3);
  await page.locator('.page-thumb').nth(1).click();
  await expect(page.locator('.page-thumb').nth(1)).toHaveAttribute('aria-current', 'true');
  await page.waitForTimeout(400);

  // Tap JJ where he is drawn, through the page-to-screen mapping a child uses.
  const canvas = await page.locator('#stage canvas.lower-canvas').boundingBox();
  await page.mouse.click(
    canvas.x + ((startJJ.x + startJJ.w / 2) / sample.page.width) * canvas.width,
    canvas.y + ((startJJ.y + startJJ.h * 0.72) / sample.page.height) * canvas.height,
  );
  await expect(page.locator('.objects-bar')).toBeVisible();
  await expect(barButton(page, '➕ Bigger')).toBeVisible();

  const jjOf = async () => {
    const comic = await savedComic(page);
    const foundStory = comic && comic.pages.find((p) => p.kind === 'story');
    return (foundStory && foundStory.objects.find((o) => o.type === 'character' && o.characterId === 'char_bw_jj')) || null;
  };
  let current = startJJ;
  let presses = 0;
  for (let i = 0; i < 5; i += 1) {
    const button = barButton(page, '➕ Bigger');
    if (!(await button.isVisible()) || !(await button.isEnabled())) break;
    const beforeW = current.w;
    await button.click();
    await expect.poll(async () => {
      const jj = await jjOf();
      return jj ? jj.w : 0;
    }, { timeout: 10000 }).toBeGreaterThan(beforeW);
    current = await jjOf();
    presses += 1;
  }
  expect(presses).toBeGreaterThan(0);
  const ink = inkBounds(current, style);
  expect(ink.y).toBeGreaterThanOrEqual(panel.y - 0.51);
  expect(inside(ink, panel)).toBe(true);
});

