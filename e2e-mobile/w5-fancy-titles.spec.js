/**
 * Wave 5, piece W6 (fancy titles): P7, N3 and DeepSeek's N5 in the real app.
 *
 * P7 - look tiles are about 20 px shorter: the look's one-word name ("Hero",
 *      "Ribbon", "Spooky", "Cool") on ONE line at the label's own size, and
 *      the WOW drawn in a 110 px wide picture shown at 110 px, so the word is
 *      not smaller than its label. The full look name stays the button's
 *      accessible name ("Hero title").
 * N5 - the 1366x768 dock now shows the whole Fancy title panel when it opens
 *      from the "🌟 Fancy title" button: Colours, Curve, Make it pop and the
 *      pen-name box are all inside the dock's visible box without scrolling.
 * N3 - a caption with many words is told "Fancy titles work best with a few
 *      words." once a look is chosen for it; a caption with a few words is
 *      not; its own words are never changed.
 * Phone - the one-word labels and the picture fit the phone's sheet with no
 *      sideways overflow.
 *
 * Everything is read from what the browser really lays out and from the
 * words the app saves, through the same buttons a child presses.
 */
/* global indexedDB */
import { test, expect } from '@playwright/test';
import { openTool } from './joined.js';

const LAPTOP = 'chromium-laptop-1366x768';
const PHONE = 'chromium-pixel-412x915';
const NOTE = 'Fancy titles work best with a few words.';
const MANY = 'Two best friends. One giant treasure hunt. Then they go home for tea.';

/** Hide the two first-visit notes, as every other spec does. */
async function freshVisit(page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
}

/** Add a caption and press "🌟 Fancy title" on it. */
async function openFancy(page) {
  await openTool(page, 'caption');
  await expect(page.locator('.captions-style')).toBeVisible();
  const style = page.locator('.captions-style');
  await style.getByRole('button', { name: 'Fancy title' }).click();
  await expect(style.locator('.captions-style-btn.w2-r12-look').first()).toBeVisible();
  return style;
}

/** Rewrite the chosen caption's words through the real Edit words dialog. */
async function setWords(page, text) {
  await page.locator('#edit-words').click();
  const dialog = page.locator('#words-dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('textarea').fill(text);
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** What the four look tiles look like on screen right now. */
function lookTiles(page) {
  return page.evaluate(() => [...document.querySelectorAll('.captions-style-btn.w2-r12-look')].map((tile) => {
    const words = tile.querySelector('.w2-r12-look-words');
    const pic = tile.querySelector('img.w2-r12-look-pic');
    const wb = words ? words.getBoundingClientRect() : null;
    const pb = pic ? pic.getBoundingClientRect() : null;
    const tb = tile.getBoundingClientRect();
    return {
      name: tile.getAttribute('aria-label'),
      words: (tile.textContent || '').trim(),
      wordsHeight: wb ? Math.round(wb.height) : 0,
      wordsOverflow: words ? words.scrollWidth > words.clientWidth + 1 : false,
      picWidth: pb ? Math.round(pb.width) : 0,
      picHeight: pb ? Math.round(pb.height) : 0,
      tileWidth: Math.round(tb.width),
      tileHeight: Math.round(tb.height),
      overflowX: tile.scrollWidth > tile.clientWidth + 1,
    };
  }));
}

/**
 * Where the bottom half of the Fancy title panel is, against the dock's
 * visible box: Curve's three buttons, Make it pop and the pen-name box.
 */
function dockView(page) {
  return page.evaluate(() => {
    const dock = document.querySelector('.dock');
    const body = document.querySelector('.dock-body') || dock;
    if (!dock || !body) return null;
    const db = body.getBoundingClientRect();
    const box = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return {
        top: Math.round(b.top),
        bottom: Math.round(b.bottom),
        inside: b.top >= db.top - 1 && b.bottom <= db.bottom + 1 && b.bottom <= window.innerHeight && b.top >= 0,
      };
    };
    const btns = [...document.querySelectorAll('.captions-style-btn')];
    const curve = btns.filter((b) => ['Flat', 'Arch', 'Big arch'].includes(b.textContent));
    return {
      body: { top: Math.round(db.top), bottom: Math.round(db.bottom) },
      curve: curve.map(box),
      pop: box(btns.find((b) => (b.textContent || '').includes('Make it pop'))),
      pen: box(document.querySelector('.w2-r12-pen-box')),
      note: box(document.querySelector('.w2-r12-long-note')),
    };
  });
}

/** The newest auto-saved comic's caption texts, newest first. */
function savedCaptionWords(page) {
  return page.evaluate(() => new Promise((resolve) => {
    let open;
    try { open = indexedDB.open('comic-studio'); } catch { resolve([]); return; }
    open.onerror = () => resolve([]);
    open.onupgradeneeded = () => { /* not made yet */ };
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('comics')) { db.close(); resolve([]); return; }
      try {
        const all = db.transaction('comics', 'readonly').objectStore('comics').getAll();
        all.onerror = () => { db.close(); resolve([]); };
        all.onsuccess = () => {
          db.close();
          const rows = (all.result || []).filter((r) => r && typeof r.json === 'string')
            .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
          try {
            const comic = rows.length ? JSON.parse(rows[0].json) : null;
            const texts = comic
              ? comic.pages.flatMap((p) => (p.objects || []).filter((o) => o && o.type === 'caption').map((o) => o.text))
              : [];
            resolve(texts);
          } catch { resolve([]); }
        };
      } catch { db.close(); resolve([]); }
    };
  }));
}

test.describe('the laptop window', () => {
  // Playwright wants the first argument destructured; this hook reads none of it.
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== LAPTOP, `the laptop window only (${testInfo.project.name})`);
  });

  test('look tiles are shorter with one-word names and a 110 px preview, and the whole panel fits the dock', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await freshVisit(page);
    await openFancy(page);

    const tiles = await lookTiles(page);
    expect(tiles.length).toBe(4);
    // The full look name is still the accessible name; the tile shows one word.
    expect(tiles.map((t) => t.name)).toEqual(['Hero title', 'Ribbon banner', 'Spooky letters', 'Cool letters']);
    expect(tiles.map((t) => t.words)).toEqual(['💥 Hero', '🎗️ Ribbon', '👻 Spooky', '😎 Cool']);
    for (const tile of tiles) {
      // One line of words (two lines were 42 px tall before).
      expect(tile.wordsHeight).toBeLessThanOrEqual(30);
      expect(tile.wordsOverflow).toBe(false);
      // The picture is about 110 px wide, and the tile about 20 px shorter
      // than the 120 px it was (42 px words + 64 px picture + padding).
      expect(tile.picWidth).toBeGreaterThanOrEqual(100);
      expect(tile.picWidth).toBeLessThanOrEqual(116);
      expect(tile.tileHeight).toBeLessThanOrEqual(104);
      expect(tile.overflowX).toBe(false);
    }

    // N5: once the panel opens, the dock has scrolled so Curve, Make it pop
    // and the pen-name box are all inside the dock's visible box - no scrolling
    // by the test: the panel did it.
    await expect.poll(async () => {
      const view = await dockView(page);
      return Boolean(view && view.curve.length === 3 && view.curve.every((c) => c.inside)
        && view.pop && view.pop.inside && view.pen && view.pen.inside);
    }, { timeout: 10000 }).toBe(true);
    const view = await dockView(page);
    expect(view.curve.every((c) => c.inside)).toBe(true);
    expect(view.pop.inside).toBe(true);
    expect(view.pen.inside).toBe(true);
    // The pen-name box is a 44 px target, as before.
    expect(view.pen.bottom - view.pen.top).toBeGreaterThanOrEqual(44);

    expect(errors).toEqual([]);
  });

  test('a caption with many words is told to use a few, and its words are kept', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await freshVisit(page);
    await openFancy(page);

    await setWords(page, MANY);
    const note = page.locator('.captions-style .w2-r12-long-note');
    // Before a look is picked the plain caption is not told off.
    await expect(note).toBeHidden();

    const style = page.locator('.captions-style');
    await style.getByRole('button', { name: 'Hero title' }).click();
    await expect(note).toBeVisible();
    await expect(note).toHaveText(NOTE);
    // The note is inside the looks group, under the tiles, and not over them.
    const placed = await page.evaluate(() => {
      const n = document.querySelector('.w2-r12-long-note');
      const tiles = [...document.querySelectorAll('.captions-style-btn.w2-r12-look')];
      const nb = n.getBoundingClientRect();
      return tiles.every((t) => t.getBoundingClientRect().bottom <= nb.top + 1) && tiles.every((t) => !t.contains(n));
    });
    expect(placed).toBe(true);

    // The child's words are exactly as they were; only a fancy field was added.
    const dialog = await (async () => {
      await page.locator('#edit-words').click();
      const d = page.locator('#words-dialog');
      await expect(d).toBeVisible();
      return d;
    })();
    await expect(dialog.locator('textarea')).toHaveValue(MANY);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    // Autosave runs a moment after the change: wait for it rather than read early.
    await expect.poll(() => savedCaptionWords(page), { timeout: 10000 }).toContain(MANY);

    // A few words: the note is not shown on a new look pick.
    await setWords(page, 'Space cats');
    await expect(note).toBeHidden();
    await style.getByRole('button', { name: 'Spooky letters' }).click();
    await expect(note).toBeHidden();

    expect(errors).toEqual([]);
  });
});

test.describe('the phone', () => {
  // Playwright wants the first argument destructured; this hook reads none of it.
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== PHONE, `the phone project only (${testInfo.project.name})`);
  });

  test('the one-word look tiles and their 110 px previews fit the phone sheet', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await freshVisit(page);
    await openFancy(page);

    const tiles = await lookTiles(page);
    expect(tiles.length).toBe(4);
    expect(tiles.map((t) => t.words)).toEqual(['💥 Hero', '🎗️ Ribbon', '👻 Spooky', '😎 Cool']);
    for (const tile of tiles) {
      expect(tile.wordsHeight).toBeLessThanOrEqual(30);
      expect(tile.wordsOverflow).toBe(false);
      expect(tile.overflowX).toBe(false);
      expect(tile.picWidth).toBeLessThanOrEqual(tile.tileWidth);
    }
    // The phone has no sideways page scroll.
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
});
