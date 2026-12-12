/**
 * A "No box" look measures its words again (final check, piece U3; laptop only).
 *
 * Fable 11: with "No box" and "Story title" the end of the words was cut off -
 * "Meanwhile.." - because the look made the letters 80 high but left the box at
 * its old 500 x 130, so the last dot was drawn outside it. The look now measures
 * the words, widens the caption as far as its panel allows, grows it taller when
 * it has to, and shrinks the letters only when the panel itself cannot hold them.
 *
 * Everything is read from the comic the app auto-saves (IndexedDB), so the check
 * is on the numbers the PNG, the PDF and print will use, not on a picture.
 */
/* global indexedDB, localStorage */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

/** The caption's own padding and the space the snap keeps, in page units. */
const CAPTION_PAD = 16;
const SNAP_MARGIN = 24;
/** The words "Story title" writes at. */
const STORY_FONT = 80;
/** A title far longer than any panel is wide, for the second half of the check. */
const LONG_TITLE = 'The Amazing Story of JJ and Mikey and their Space Rocket to the Moon';

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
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

/**
 * The width the words take on one line at a size, measured with the same font
 * stack the app draws them in (src/core/fonts.js's fallback), so the number the
 * caption was fitted with can be checked from outside.
 * @param {import('@playwright/test').Page} page
 * @param {string} text
 * @param {number} size
 * @returns {Promise<number>} page units
 */
function wordsWidth(page, text, size) {
  return page.evaluate(([t, s]) => {
    const context = document.createElement('canvas').getContext('2d');
    context.font = `bold ${s}px "Comic Neue", "Comic Sans MS", "Chalkboard SE", "Comic Relief", sans-serif`;
    return context.measureText(t).width;
  }, [text, size]);
}

/** The panel a caption sits in, from the saved page; null when the page has none. */
function panelOf(page, object) {
  const sizes = page && Array.isArray(page.panels) ? page.panels : [];
  if (!object) return null;
  if (object.panelId) {
    const own = sizes.find((panel) => panel && panel.id === object.panelId);
    if (own) return own;
  }
  const cx = (Number(object.x) || 0) + (Number(object.w) || 0) / 2;
  const cy = (Number(object.y) || 0) + (Number(object.h) || 0) / 2;
  return sizes.find((panel) => panel && cx >= panel.x && cx <= panel.x + panel.w
    && cy >= panel.y && cy <= panel.y + panel.h) || null;
}

test('Story title widens a No box caption until every letter is inside it', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
  await page.goto('./');

  await page.locator('#tools button[data-tool="caption"]').click();
  await expect(page.locator('.captions-style')).toBeVisible();

  /** The caption this test added (the newest one in the saved comic). */
  const mine = async () => {
    const comic = await savedComic(page);
    const captions = comic
      ? comic.pages.flatMap((p) => (p.objects || []).filter((o) => o && o.type === 'caption'))
      : [];
    return { comic, object: captions.at(-1) || null };
  };
  await expect.poll(async () => Boolean((await mine()).object), { timeout: 15000 }).toBe(true);
  const before = (await mine()).object;
  expect(before.text).toBe('Meanwhile...');

  await page.getByRole('button', { name: 'Ready-made Story title' }).click();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo ready-made style');

  // The look is on, and the box now holds the whole word: the last dot used to
  // be drawn outside the old 500-wide box.
  await expect.poll(async () => (await mine()).object.fontSize, { timeout: 10000 }).toBe(STORY_FONT);
  const fitted = (await mine()).object;
  const oneLine = await wordsWidth(page, fitted.text, STORY_FONT);
  expect(fitted.w - CAPTION_PAD * 2).toBeGreaterThanOrEqual(oneLine);
  // The height still holds a single line of the look's big letters.
  expect(fitted.h).toBeGreaterThanOrEqual(Math.ceil(STORY_FONT * 1.16 + CAPTION_PAD * 2) - 1);

  // It grew, and it stays inside its panel (or the page, when it has no panels).
  expect(fitted.w).toBeGreaterThan(500);
  const saved = await savedComic(page);
  const savedPage = saved.pages.find((p) => (p.objects || []).some((o) => o.id === fitted.id));
  const panel = panelOf(savedPage, fitted);
  const box = panel || { x: 0, y: 0, w: saved.page.width, h: saved.page.height };
  expect(fitted.x).toBeGreaterThanOrEqual(box.x);
  expect(fitted.y).toBeGreaterThanOrEqual(box.y);
  expect(fitted.x + fitted.w).toBeLessThanOrEqual(box.x + box.w + 0.5);
  expect(fitted.y + fitted.h).toBeLessThanOrEqual(box.y + box.h + 0.5);

  // A title far longer than the panel is wide wraps into a taller box, and its
  // letters only shrink when even that cannot fit (still inside the panel).
  await page.locator('#edit-words').click();
  const dialog = page.locator('#words-dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('textarea').fill(LONG_TITLE);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Ready-made Story title' }).click();

  await expect.poll(async () => (await mine()).object.text, { timeout: 10000 }).toBe(LONG_TITLE);
  const long = (await mine()).object;
  const want = await wordsWidth(page, LONG_TITLE, long.fontSize);
  // Wider than the old box, never wider than the panel, and tall enough for the
  // line it could not fit: 24 units of margin on each side of a panel.
  expect(long.w).toBeGreaterThan(500);
  expect(long.w).toBeLessThanOrEqual(box.w - SNAP_MARGIN * 2 + 2);
  if (long.fontSize === STORY_FONT) {
    const lines = Math.ceil(want / (long.w - CAPTION_PAD * 2));
    expect(long.h).toBeGreaterThanOrEqual(Math.ceil(lines * STORY_FONT * 1.16 + CAPTION_PAD * 2) - 1);
  } else {
    // The panel was too small for the big letters: they were made smaller.
    expect(long.fontSize).toBeLessThan(STORY_FONT);
    expect(want).toBeLessThanOrEqual(long.w - CAPTION_PAD * 2);
  }
  expect(long.x).toBeGreaterThanOrEqual(box.x);
  expect(long.x + long.w).toBeLessThanOrEqual(box.x + box.w + 0.5);
  expect(long.y + long.h).toBeLessThanOrEqual(box.y + box.h + 0.5);

  expect(errors).toEqual([]);
});

test('the fancy panel puts Make it pop and Make my cover title on one row, with no heading', async ({ page }) => {
  await page.goto('./');
  await page.locator('#tools button[data-tool="caption"]').click();
  await expect(page.locator('.captions-style')).toBeVisible();

  const fancy = page.locator('.captions-style').getByRole('button', { name: 'Fancy title' });
  await expect(fancy).toBeVisible();
  await fancy.click();

  const pop = page.getByRole('button', { name: 'Make it pop' });
  const cover = page.getByRole('button', { name: 'Make my cover title' });
  await expect(pop).toBeVisible();
  await expect(cover).toBeVisible();
  const a = await pop.boundingBox();
  const b = await cover.boundingBox();
  // Side by side on one row: the same top (within a pixel), left to right.
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
  expect(b.x).toBeGreaterThan(a.x + a.width - 1);
  // Fable 10: no heading repeats the words of the single button under it.
  const headings = await page.locator('.captions-style').locator('.captions-style-label').allTextContents();
  expect(headings).not.toContain('Pop');
  expect(headings).not.toContain('Cover');
});
