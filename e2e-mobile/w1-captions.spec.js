/**
 * Wave 1, piece W1, in the 1366x768 laptop window: the two caption fixes.
 *
 * A1 - the Fancy title panel is given the caption's panel (W1 passes `frame`),
 *      so a look picked on a caption narrower than 75% of its panel widens it
 *      and centres it, in the same Undo step as the look. The caption here is
 *      narrowed the way a child narrows one: it is made in a page's four-panel
 *      layout and the page is then given one panel.
 * A2 - a new caption finds its panel by where the selected thing sits, not only
 *      by a saved panel id: a fresh page's panels have no id. The sound word
 *      lands in the lower panel, so the caption must join it there, and the
 *      second caption must take the next empty spot without covering the first.
 * A3 - "No box | Best colour for me" and "Top | Bottom | Corner" are full-width
 *      groups now: every button keeps its words on one line at this size.
 *
 * Everything is read back from the comic the app auto-saves (IndexedDB) or from
 * the boxes the browser really lays out, never from numbers this spec assumes.
 */
/* global indexedDB */
import { test, expect } from '@playwright/test';
import { effectivePanels } from '../src/packages/panels/effective.js';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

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

/** The index of the frame an object sits in, by its own box: -1 for none. */
function frameOfBox(object, frames) {
  const cx = Number(object.x) + Number(object.w) / 2;
  const cy = Number(object.y) + Number(object.h) / 2;
  return frames.findIndex((f) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h);
}

/** Do two boxes of the page overlap at all? */
function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The page the four-panel layout was put on: the one this test works on. */
async function fourPanelPage(page) {
  const comic = await savedComic(page);
  return (comic && (comic.pages || []).find((p) => p && p.layout === '4' && (p.panels || []).length === 4)) || null;
}

/** The objects of one page of the saved comic, newest last. */
function objectsOf(comic, pageId, type) {
  const page = (comic.pages || []).find((p) => p && p.id === pageId);
  return page ? (page.objects || []).filter((o) => o && o.type === type) : [];
}

/** How many line boxes the words inside this element fill: 2 means it wrapped. */
async function linesOfText(locator) {
  return locator.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getClientRects().length;
  });
}

test('A1: a narrow caption is widened to 75% of its panel, and one Undo puts it back', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');

  // A page with four panels, so a caption made there is a narrow one ...
  await page.locator('.page-add').click();
  await page.locator('#tools button[data-tool="layout"]').click();
  await page.getByRole('button', { name: '4️⃣ 4' }).click();
  await page.keyboard.press('Escape');

  // The page this test works on: the one the layout just gave four panels. Its
  // id is the handle on everything below, so the app's sample comic (which has
  // pages of its own) can never be mistaken for it.
  await expect.poll(async () => Boolean(await fourPanelPage(page)), { timeout: 15000 }).toBe(true);
  const pageId = (await fourPanelPage(page)).id;

  await page.locator('#tools button[data-tool="caption"]').click();
  const style = page.locator('.captions-style');
  await expect(style).toBeVisible();

  /** The caption as the app's own save now holds it, with the page it is on. */
  const captionNow = async () => {
    const comic = await savedComic(page);
    const pageDoc = (comic && (comic.pages || []).find((p) => p && p.id === pageId)) || null;
    const captions = pageDoc ? (pageDoc.objects || []).filter((o) => o && o.type === 'caption') : [];
    return { comic, page: pageDoc, object: captions.at(-1) || null, count: captions.length };
  };
  await expect.poll(async () => (await captionNow()).count, { timeout: 15000 }).toBe(1);

  // ... and then given one panel, which is four times as wide: the caption is
  // now well under three quarters of the panel it sits in.
  await page.locator('#tools button[data-tool="layout"]').click();
  await page.getByRole('button', { name: '1️⃣ 1' }).click();
  await page.keyboard.press('Escape');
  await expect(style, 'the caption is still the selected thing').toBeVisible();

  // The page now has one panel, as wide as the page: the app's own save says so.
  await expect.poll(async () => ((await captionNow()).page?.panels || []).length, { timeout: 15000 }).toBe(1);

  const start = (await captionNow()).object;
  const panel = (await captionNow()).page.panels[0];
  expect(start.w).toBeLessThan(panel.w * 0.75);

  // 🌟 Fancy title, then the Hero look: the caption widens and centres.
  await style.getByRole('button', { name: 'Fancy title' }).click();
  await page.getByRole('button', { name: 'Hero title' }).click();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo fancy title');

  await expect.poll(async () => (await captionNow()).object.w, { timeout: 10000 })
    .toBe(Math.round(panel.w * 0.75));
  const grown = (await captionNow()).object;
  expect(grown.fancy, 'the look is saved with the widening').toMatchObject({ look: 'hero' });
  // Centred across the panel, give or take the halving of an odd number.
  expect(Math.abs((grown.x + grown.w / 2) - (panel.x + panel.w / 2))).toBeLessThanOrEqual(1);
  // It still keeps the child's height and place down the panel.
  expect(grown.h).toBe(start.h);
  expect(grown.y).toBe(start.y);

  // One Undo: the box and the look go back together.
  await page.locator('#undo').click();
  await expect.poll(async () => (await captionNow()).object.w, { timeout: 10000 }).toBe(start.w);
  const back = (await captionNow()).object;
  expect(back.x).toBe(start.x);
  expect(back.fancy).toBeUndefined();

  expect(errors).toEqual([]);
});

test('A2: a new caption joins the panel of the selected thing, and the next one lands beside it', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');

  // A new page with two panels, one above the other.
  await page.locator('.page-add').click();
  await page.locator('#tools button[data-tool="layout"]').click();
  await page.getByRole('button', { name: '2️⃣ 2' }).click();
  await page.keyboard.press('Escape');
  // 💥 Sound puts its word in the middle of the page, which is the lower panel;
  // the word carries no panel id, so the caption can only join it by position.
  await page.locator('#tools button[data-tool="sfx"]').click();
  await page.locator('#tools button[data-tool="caption"]').click();
  const style = page.locator('.captions-style');
  await expect(style).toBeVisible();
  await page.locator('#tools button[data-tool="caption"]').click();

  // The page this test works on: the only one whose sound word names no panel.
  // Every sound word the app's own sample comic has carries a panel id, so this
  // page is this test's page and never the sample's (whose save races ours).
  const mine = async () => {
    const comic = await savedComic(page);
    const pageDoc = comic && (comic.pages || []).find((p) => (p.objects || [])
      .some((o) => o && o.type === 'sfx' && !o.panelId));
    if (!pageDoc) return null;
    const frames = effectivePanels(comic, pageDoc);
    return {
      comic,
      page: pageDoc,
      frames,
      sfx: objectsOf(comic, pageDoc.id, 'sfx')[0] || null,
      captions: objectsOf(comic, pageDoc.id, 'caption'),
    };
  };
  await expect.poll(async () => (await mine())?.page.panels.length ?? 0, { timeout: 15000 }).toBe(2);
  await expect.poll(async () => (await mine())?.captions.length ?? 0, { timeout: 15000 }).toBe(2);
  const state = await mine();

  expect(state.page.layout, 'the two-panel layout was put on this page').toBe('2');
  expect(state.page.panels.length, 'the page has two panels').toBe(2);
  expect(state.frames.length).toBe(2);
  expect(state.sfx.panelId, 'the sound word names no panel: only its place does').toBeNull();
  const sfxFrame = frameOfBox(state.sfx, state.frames);
  expect(sfxFrame, 'the sound word is inside a frame').toBeGreaterThanOrEqual(0);

  const [first, second] = state.captions;
  // Before the fix both captions were put in panel 1, whatever was selected.
  expect(frameOfBox(first, state.frames), 'the caption joined the sound word\'s panel').toBe(sfxFrame);
  expect(frameOfBox(second, state.frames), 'the second caption joined it too').toBe(sfxFrame);

  // Neither caption starts above or ends below the panel it is in ...
  const frame = state.frames[sfxFrame];
  for (const caption of [first, second]) {
    expect(caption.y).toBeGreaterThanOrEqual(frame.y);
    expect(caption.y + caption.h).toBeLessThanOrEqual(frame.y + frame.h);
    expect(caption.x).toBeGreaterThanOrEqual(frame.x);
    expect(caption.x + caption.w).toBeLessThanOrEqual(frame.x + frame.w);
  }
  // ... and the second one takes the next empty spot without sharing a pixel
  // with the first (F5 F2: top area first, so it lands beside it; they used to
  // be placed on top of each other, to the unit).
  expect(overlaps(first, second)).toBe(false);
  expect(first.x === second.x && first.y === second.y).toBe(false);

  expect(errors).toEqual([]);
});

test('A3: the No box pair and the Put it at buttons fill the panel, no label broken over two lines', async ({ page }) => {
  await page.goto('./');
  await page.locator('#tools button[data-tool="caption"]').click();
  const style = page.locator('.captions-style');
  await expect(style).toBeVisible();
  const panelBox = await style.boundingBox();

  /** The box and the line count of one button of the panel. */
  const look = async (name) => {
    const button = style.getByRole('button', { name, exact: true });
    const box = await button.boundingBox();
    if (!box) throw new Error(`the panel has no visible "${name}" button`);
    return { box, lines: await linesOfText(button) };
  };

  // "No box" and "Best colour for me": one full-width group, no label broken
  // over two lines (it was three lines in a quarter of the panel).
  const noBox = await look('Box shape none');
  const best = await look('Best colour for me');
  expect(noBox.lines, 'No box keeps its words on one line').toBe(1);
  expect(best.lines, 'Best colour for me keeps its words on one line').toBe(1);
  for (const one of [noBox, best]) {
    expect(one.box.height, 'one line of words is one button tall').toBeLessThanOrEqual(52);
  }
  // The group spans the panel, so a button is at least half of it.
  expect(Math.max(noBox.box.width, best.box.width)).toBeGreaterThan(panelBox.width * 0.45);

  // "Top | Bottom | Corner": the same for the three snap buttons.
  const top = await look('Snap to the top');
  const bottom = await look('Snap to the bottom');
  const corner = await look('Snap to the corner');
  for (const [name, one] of [['Top', top], ['Bottom', bottom], ['Corner', corner]]) {
    expect(one.lines, `${name} keeps its words on one line`).toBe(1);
    expect(one.box.height, `${name} is one button tall, not two`).toBeLessThanOrEqual(52);
  }
  // The three of them fill the panel's width: the row is not a quarter of it.
  const rowWidth = Math.max(
    top.box.x + top.box.width, bottom.box.x + bottom.box.width, corner.box.x + corner.box.width,
  ) - Math.min(top.box.x, bottom.box.x, corner.box.x);
  expect(rowWidth).toBeGreaterThan(panelBox.width * 0.9);
});
