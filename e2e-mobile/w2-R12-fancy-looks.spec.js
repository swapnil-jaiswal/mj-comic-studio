/**
 * Wave 2 R12, C28: each look tile shows "WOW" drawn in that look (laptop only).
 *
 * "Show me the look before I pick it" is only true if the picture on the tile is
 * the app's own drawing and not a drawing someone uploaded: the four pictures
 * come from render.js - the same code that paints a real title on a page - so
 * the tiles must show four different pictures, each in its look's own lettering,
 * and the look's name must still be the button's own words.
 *
 * The drawing is a data URL made by Fabric once per look and kept for the rest
 * of the session: reopening the panel shows the very same picture, and this
 * spec reads it back twice to say so.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
});

/**
 * The four look tiles as the page holds them: the look's name, and the picture
 * under it with the size it was really drawn at.
 * @param {import('@playwright/test').Page} page
 */
function lookTiles(page) {
  return page.evaluate(() => [...document.querySelectorAll('.captions-style-btn.w2-r12-look')].map((tile) => {
    const img = tile.querySelector('img.w2-r12-look-pic');
    const box = img ? img.getBoundingClientRect() : null;
    return {
      name: tile.getAttribute('aria-label'),
      words: (tile.textContent || '').trim(),
      src: img ? img.getAttribute('src') || '' : '',
      alt: img ? img.getAttribute('alt') : null,
      naturalWidth: img ? img.naturalWidth : 0,
      naturalHeight: img ? img.naturalHeight : 0,
      shownWidth: box ? Math.round(box.width) : 0,
      shownHeight: box ? Math.round(box.height) : 0,
    };
  }));
}

/** Add a caption and open the Fancy title panel on it. */
async function openFancyPanel(page) {
  await page.locator('#tools button[data-tool="caption"]').click();
  const style = page.locator('.captions-style');
  await expect(style).toBeVisible();
  await style.getByRole('button', { name: 'Fancy title' }).click();
  await expect(page.locator('.captions-style-btn.w2-r12-look').first()).toBeVisible();
}

/** True once every tile carries a drawn picture. */
async function drawingsIn(page) {
  const tiles = await lookTiles(page);
  return tiles.length === 4 && tiles.every((t) => t.src.startsWith('data:image/png') && t.naturalWidth > 0);
}

test('every look tile shows WOW drawn in that look, and keeps its name', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
  await page.goto('./');

  await openFancyPanel(page);

  // The four pictures are drawn after the panel is up, so they are waited for.
  await expect.poll(() => drawingsIn(page), { timeout: 20000 }).toBe(true);

  const tiles = await lookTiles(page);
  const first = tiles.map((t) => t.src);
  expect(tiles.length).toBe(4);
  expect(tiles.map((t) => t.name)).toEqual(['Hero title', 'Ribbon banner', 'Spooky letters', 'Cool letters']);

  // The look's one-word name is the tile's own words (wave 5, P7), with the
  // picture beside it; the full name stays the accessible name (asserted above).
  expect(tiles.map((t) => t.words)).toEqual([
    '💥 Hero', '🎗️ Ribbon', '👻 Spooky', '😎 Cool',
  ]);
  // The picture says nothing itself: the words beside it are the name.
  for (const tile of tiles) expect(tile.alt).toBe('');

  // Four looks, four pictures: each tile is drawn in its own look, not copied.
  const pictures = new Set(tiles.map((t) => t.src));
  expect(pictures.size).toBe(4);

  // Big enough to see, and inside the tile.
  for (const tile of tiles) {
    expect(tile.naturalWidth).toBeGreaterThanOrEqual(100);
    expect(tile.naturalHeight).toBeGreaterThanOrEqual(40);
    expect(tile.shownWidth).toBeGreaterThanOrEqual(60);
    expect(tile.shownHeight).toBeGreaterThanOrEqual(40);
  }

  // A colour pick refreshes the panel without remounting it: the pictures are
  // the ones already drawn, not four new drawings (the once-per-look rule that
  // test/w2-r12-look-preview.test.js pins down).
  const style = page.locator('.captions-style');
  await style.getByRole('button', { name: 'Blue', exact: true }).click();
  await expect.poll(() => drawingsIn(page), { timeout: 20000 }).toBe(true);
  expect((await lookTiles(page)).map((t) => t.src)).toEqual(first);

  expect(errors).toEqual([]);
});

test('the line above the looks says which words they change, cut at 24 letters', async ({ page }) => {
  // Round 4, X3c: one line, above the looks and inside the looks area, naming
  // the words a look would restyle. It stops at 24 letters and says so with a
  // "…", so it is always one line and never a paragraph.
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
  await page.goto('./');
  await openFancyPanel(page);
  const style = page.locator('.captions-style');
  const line = style.locator('.w2-r12-for-line');
  // A new caption says "Meanwhile..." and the line says whose words those are.
  await expect(line).toHaveText('For: “Meanwhile...”');
  // Above the looks: the line ends before the first look tile begins.
  const lineBox = await line.boundingBox();
  const lookBox = await style.getByRole('button', { name: 'Hero title' }).boundingBox();
  expect(lineBox.y + lineBox.height).toBeLessThanOrEqual(lookBox.y + 1);

  // Longer words: the line is cut at 24 letters, and the cut is shown.
  const long = 'Two best friends. One giant treasure hunt.';
  await page.locator('#edit-words').click();
  const words = page.locator('#words-dialog textarea');
  await words.fill(long);
  await page.locator('#words-dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(line).toHaveText(`For: “${long.slice(0, 24)}…”`);
  // Still one line, and never wider than the panel it sits in.
  const cutBox = await line.boundingBox();
  expect(cutBox.y).toBe(lineBox.y);
  expect(cutBox.x + cutBox.width).toBeLessThanOrEqual(lineBox.x + lineBox.width + 1);
});

test('a pen name signs the cover, and Undo takes it off again', async ({ page }) => {
  await page.goto('./');
  await openFancyPanel(page);
  const box = page.getByLabel('Your pen name');
  await expect(box).toHaveValue('');
  await box.fill('Captain Ink');
  await box.press('Enter');
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo pen name');
  await page.locator('#undo').click();
  await expect(box).toHaveValue('');
});
