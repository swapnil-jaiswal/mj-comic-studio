/**
 * Wave 5, piece W13: the little map in the blocky-basic sticker pack, and the
 * map leaning on the stone block in the sample's "Look, a map!" panel.
 *
 * A child sees two things: the sample comic opens with a tan map beside the
 * block (painted on the page, its file loaded), and the sticker library now
 * offers a "map" sticker they can tap to put on their page. Both are checked
 * on the laptop's 1366x768 window and on a 412x915 phone, from the comic the
 * app really saves and from the canvas's own pixels.
 */
/* global indexedDB, document */
import { test, expect } from '@playwright/test';

/** The sticker pack being checked, read straight from its index on disk. */
const PACK_ID = 'blocky-basic';
const TOOL = 'sticker';

/**
 * The newest auto-saved comic, straight out of IndexedDB.
 * @param {import('@playwright/test').Page} page
 */
function savedComic(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('comic-studio');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('comics')) { db.close(); resolve(null); return; }
      const all = db.transaction('comics', 'readonly').objectStore('comics').getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => {
        db.close();
        const rows = all.result.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
        resolve(rows.length ? JSON.parse(rows[0].json) : null);
      };
    };
  }));
}

/** Every sticker of a comic with this assetRef, with the page it sits on. */
function stickersOf(comic, ref) {
  const found = [];
  for (const page of (comic && comic.pages) || []) {
    for (const object of page.objects || []) {
      if (object.type === 'sticker' && object.assetRef === ref) found.push({ page, object });
    }
  }
  return found;
}

/** How many of the lower canvas's pixels are exactly one colour. */
function countColour(page, r, g, b) {
  return page.evaluate(([cr, cg, cb]) => {
    const canvas = document.querySelector('#stage canvas.lower-canvas');
    if (!canvas) return -1;
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (Math.abs(data[i] - cr) <= 2 && Math.abs(data[i + 1] - cg) <= 2 && Math.abs(data[i + 2] - cb) <= 2 && data[i + 3] > 250) count += 1;
    }
    return count;
  }, [r, g, b]);
}

/** Open the sticker library on the ⭐ Stickers tab, phone or laptop. */
async function openStickers(page) {
  const add = page.locator('#mob-add');
  if (await add.isVisible()) {
    await add.click();
    await expect(page.locator('#add-sheet')).toBeVisible();
  }
  await page.locator(`#tools button[data-tool="${TOOL}"]`).click();
  const dialog = page.getByRole('dialog', { name: 'Add a sticker' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  // The two first-visit notes are already dismissed, so the stage is clear.
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* storage off: the notes are harmless */ }
  });
});

test('the sample opens with a painted map leaning on the stone block, next to the bubble and JJ', async ({ page }, testInfo) => {
  // The page strip this test turns to page 2 with is the laptop's; the phone
  // projects check the same sample through the library and the saved comic.
  test.skip(testInfo.project.name !== 'chromium-laptop-1366x768', `the laptop window only (${testInfo.project.name})`);
  const errors = [];
  const missing = [];
  const mapStatuses = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // WebKit does not know Android's interactive-widget key and says so once.
  page.on('console', (m) => { if (m.type() === 'error' && !/interactive-widget/.test(m.text())) errors.push(m.text()); });
  page.on('response', (res) => {
    if (res.status() === 404 && res.url().includes('/packs/')) missing.push(res.url());
    if (res.url().includes(`/packs/${PACK_ID}/map.svg`)) mapStatuses.push(res.status());
  });

  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });

  // Its own file was loaded, not a missing picture.
  await expect.poll(() => mapStatuses.length, { timeout: 15000 }).toBeGreaterThan(0);
  expect(mapStatuses.every((s) => s === 200)).toBe(true);
  expect(missing).toEqual([]);
  expect(errors).toEqual([]);

  // The map lives on the sample's story page (page 2): turn to it like a child
  // does, then read the canvas's own pixels.
  await expect(page.locator('.page-thumb')).toHaveCount(3);
  await page.locator('.page-thumb').nth(1).click();
  await expect(page.locator('.page-thumb').nth(1)).toHaveAttribute('aria-current', 'true');

  // It is really painted on the sample's page: the canvas holds the map's tan
  // paper and its red X (no other thing in the sample paints either colour).
  await expect.poll(() => countColour(page, 215, 184, 153), { timeout: 10000 }).toBeGreaterThan(200);
  expect(await countColour(page, 229, 57, 53)).toBeGreaterThan(20);
});

test('the sample map sits in the "Look, a map!" panel and the library places a new one', async ({ page }) => {
  const errors = [];
  const missing = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // WebKit does not know Android's interactive-widget key and says so once.
  page.on('console', (m) => { if (m.type() === 'error' && !/interactive-widget/.test(m.text())) errors.push(m.text()); });
  page.on('response', (res) => {
    if (res.status() === 404 && res.url().includes('/packs/')) missing.push(res.url());
  });

  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });

  const dialog = await openStickers(page);
  const tile = dialog.locator(`.stickers-grid:not([hidden]) button[data-pack="${PACK_ID}"][data-item="map"]`);
  await tile.scrollIntoViewIfNeeded();
  await expect(tile).toBeVisible();
  await expect(tile).toHaveAttribute('aria-label', 'map');
  // The thumbnail is the pack's own map file, loaded.
  const img = tile.locator('img');
  await expect.poll(() => img.evaluate((el) => el.complete && el.naturalWidth > 0), { timeout: 10000 }).toBe(true);
  expect(await img.evaluate((el) => el.currentSrc || el.src)).toContain(`/packs/${PACK_ID}/map.svg`);

  await page.evaluate(() => {
    globalThis.__mapAdds = 0;
    document.addEventListener('block-sticker-added', () => { globalThis.__mapAdds += 1; });
  });
  await tile.click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => globalThis.__mapAdds)).toBe(1);
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo add sticker');

  // The save the tap made holds the sample's own map and the new one.
  await expect.poll(async () => stickersOf(await savedComic(page), `${PACK_ID}/map`).length, { timeout: 10000 }).toBe(2);
  const comic = await savedComic(page);
  const story = comic.pages.find((p) => p.kind === 'story');
  const top = story.panels[0];
  const maps = stickersOf(comic, `${PACK_ID}/map`);
  const sampleMap = maps.find(({ page: p, object }) => p.id === story.id && object.rotation === -12);
  expect(sampleMap, 'the sample map is on the story page, leaning').toBeTruthy();
  const map = sampleMap.object;
  expect(map.panelId).toBe(top.id);

  // Beside the stone block, not across the panel from it.
  const stone = stickersOf(comic, `${PACK_ID}/block-stone`)[0].object;
  expect(map.x).toBeLessThan(stone.x + stone.w + 4);
  expect(map.x + map.w).toBeGreaterThan(stone.x);
  expect(map.y).toBeLessThan(stone.y + stone.h);
  expect(map.y + map.h).toBeGreaterThan(stone.y);

  // Inside its panel, and covering neither the bubble nor JJ.
  expect(map.x).toBeGreaterThanOrEqual(top.x);
  expect(map.y).toBeGreaterThanOrEqual(top.y);
  expect(map.x + map.w).toBeLessThanOrEqual(top.x + top.w);
  expect(map.y + map.h).toBeLessThanOrEqual(top.y + top.h);
  const bubble = story.objects.find((o) => o.type === 'bubble' && o.text === 'Look, a map!');
  const jj = story.objects.find((o) => o.type === 'character' && o.characterId === 'char_bw_jj');
  for (const other of [bubble, jj]) {
    const apart = map.x >= other.x + other.w || other.x >= map.x + map.w
      || map.y >= other.y + other.h || other.y >= map.y + map.h;
    expect(apart, `the map does not cover ${other.text || other.characterId}`).toBe(true);
  }
  expect(missing).toEqual([]);
  expect(errors).toEqual([]);
});
