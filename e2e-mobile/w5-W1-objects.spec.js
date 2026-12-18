/**
 * Wave 5, piece W1: the "This thing" panel in the real app.
 *
 *  F9: the layer buttons read "⬆️ Forward" and "⬇️ Backward" on one line each,
 *      while the long spoken names protected laptop tests press stay as their
 *      aria-labels; "↕️ Upside-down" fits one line too.
 *  C2: ➕ Bigger and ➖ Smaller are offered for a character and for a picture
 *      set as an Object; a character and a picture grow about their bottom
 *      middle (feet and bottom edge stay on the same line), one press is one
 *      Undo step, and the pair sits side by side on one row, with 🔄 Turn on a
 *      line of its own so the panel's pairs stay even. A Background (a picture
 *      covering a whole panel) is not offered the pair.
 *
 * The checks read the box the app really saves (IndexedDB autosave), not a
 * picture of the screen. The laptop describe runs in the 1366x768 project; the
 * phone describe sets its own 412x915 window and runs in every project.
 */
/* global indexedDB, DataTransfer, ClipboardEvent, localStorage */
import { test, expect } from '@playwright/test';
import { addPage } from './joined.js';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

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
async function savedObjects(page) {
  const comic = await savedComic(page);
  return comic ? comic.pages.flatMap((p) => p.objects || []) : [];
}

/** A bar button by the words on it. */
function barButton(page, label) {
  return page.locator('.objects-bar > .objects-button', { hasText: label });
}

/** The undo the child can press: the top bar's own. */
function undoButton(page) {
  return page.locator('#undo:visible, #mob-undo:visible').first();
}

/**
 * Does a button draw its words on ONE line, wholly inside its own edges?
 * @returns {{ lines: number, overflow: boolean, height: number, width: number }}
 */
function oneLine(page, label) {
  return barButton(page, label).evaluate((button) => {
    const range = document.createRange();
    range.selectNodeContents(button);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    const tops = new Set(rects.map((r) => Math.round(r.top)));
    const box = button.getBoundingClientRect();
    return {
      lines: tops.size,
      overflow: button.scrollWidth > button.clientWidth + 1,
      height: Math.round(box.height),
      width: Math.round(box.width),
    };
  });
}

/** Paint a test picture in the page and hand back its PNG bytes as base64. */
function png(page, which) {
  return page.evaluate((kind) => {
    const c = document.createElement('canvas');
    if (kind === 'busy') {
      c.width = 800;
      c.height = 400;
      const g = c.getContext('2d');
      for (let i = 0; i < 25; i += 1) {
        g.fillStyle = `hsl(${i * 14} 80% 50%)`;
        g.fillRect(0, i * 16, 800, 16);
      }
    } else {
      c.width = 400;
      c.height = 300;
      const g = c.getContext('2d');
      g.fillStyle = '#3366ff';
      g.fillRect(0, 0, 400, 300);
    }
    return c.toDataURL('image/png').split(',')[1];
  }, which);
}

/** Ctrl+V a picture, as the browser does for a real paste. */
async function pastePicture(page, which) {
  const bytes = await png(page, which);
  await page.evaluate((b64) => {
    const data = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([data], 'image.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    }));
  }, bytes);
}

/** Open the editor on a fresh page (laptop). */
async function readyLaptop(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await addPage(page);
  await page.waitForTimeout(300);
}

/** Save two panels on the fresh page, the way the ▦ layout tool does. */
async function withPanels(page) {
  await page.locator('#tools button[data-tool="layout"]').click();
  const two = page.locator('.panels-choice', { hasText: '2' }).first();
  await expect(two).toBeVisible();
  await two.click();
  await page.keyboard.press('Escape');
}

/** Place the first Blocks sticker: the picker selects what it placed. */
async function placeStickerLaptop(page) {
  await page.locator('#tools button[data-tool="block-stickers"]').click();
  const dialog = page.getByRole('dialog', { name: '🧊 Block stickers' });
  await expect(dialog).toBeVisible();
  await dialog.locator('button[role="tab"][data-tag="blocks"]').click();
  const first = dialog.locator('.stickers-grid:not([hidden]) button[data-item]').first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.objects-bar')).toBeVisible();
}

/** Place one more character with the app's own 🧍 tile, and return its object id. */
async function placeCharacter(page) {
  await page.locator('#tools button[data-tool="character"]').click();
  const card = page.locator('.characters-card-pick').last();
  await expect(card).toBeVisible();
  const name = ((await card.getAttribute('aria-label')) || '').replace(/^\s*🧍\s*/, '');
  await card.click();
  let placed = '';
  await expect.poll(async () => {
    const comic = await savedComic(page);
    const character = comic ? (comic.characters || []).find((c) => c.name === name) : null;
    const all = comic ? comic.pages.flatMap((p) => p.objects || []) : [];
    const object = character
      ? all.filter((o) => o.type === 'character' && o.characterId === character.id).at(-1)
      : null;
    placed = object ? object.id : '';
    return Boolean(object);
  }, { timeout: 15000 }).toBe(true);
  return placed;
}

test.describe('laptop 1366x768', () => {
  test.use({ viewport: { width: 1366, height: 768 }, hasTouch: false, isMobile: false });

  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
    await page.addInitScript(() => {
      try {
        localStorage.setItem('comic-studio.install-note-seen', '1');
        localStorage.setItem('comic-studio.sample-note-seen', '1');
      } catch { /* harmless */ }
    });
  });

  test('Forward, Backward and Upside-down each read on one line, and the pairs stay even', async ({ page }) => {
    await readyLaptop(page);
    await withPanels(page);
    await placeStickerLaptop(page);

    // F9: the visible words, not the old ones; the spoken name is unchanged.
    await expect(barButton(page, '⬆️ Forward')).toBeVisible();
    await expect(barButton(page, '⬇️ Backward')).toBeVisible();
    await expect(page.locator('.objects-bar')).not.toContainText('Layer up');
    await expect(page.locator('.objects-bar')).not.toContainText('Layer down');
    await expect(page.getByRole('button', { name: '⬆️ Forward: one layer up' })).toBeVisible();
    await expect(page.getByRole('button', { name: '⬇️ Backward: one layer down' })).toBeVisible();

    for (const label of ['⬆️ Forward', '⬇️ Backward', '↕️ Upside-down']) {
      const shape = await oneLine(page, label);
      expect(shape.lines, `${label} wraps onto more than one line`).toBe(1);
      expect(shape.overflow, `${label} spills over its button`).toBe(false);
      expect(shape.height, `${label} is not a 44 px target`).toBeGreaterThanOrEqual(44);
    }

    // The pairs: same top edge, side by side; the pair shares one row.
    const box = async (label) => barButton(page, label).boundingBox();
    for (const [left, right] of [
      ['⬆️ Forward', '⬇️ Backward'],
      ['↔️ Flip', '↕️ Upside-down'],
      ['➕ Bigger', '➖ Smaller'],
    ]) {
      const a = await box(left);
      const b = await box(right);
      expect(Math.abs(a.y - b.y), `${left} and ${right} are not one row`).toBeLessThanOrEqual(1);
      expect(Math.round(a.y + a.height), `${left} row`).toBe(Math.round(b.y + b.height));
      expect(b.x, `${left} is not left of ${right}`).toBeGreaterThanOrEqual(a.x + a.width - 1);
    }

    // 🔄 Turn owns a whole line: it sits under Upside-down, above Bigger and,
    // being alone on it, is as wide as the panel's inner row (both columns).
    const turn = await box('🔄 Turn');
    const up = await box('↕️ Upside-down');
    const bigger = await box('➕ Bigger');
    const copy = await box('📄 Copy');
    expect(turn.y).toBeGreaterThanOrEqual(up.y + up.height - 1);
    expect(bigger.y).toBeGreaterThanOrEqual(turn.y + turn.height - 1);
    expect(turn.width).toBeGreaterThan(copy.width * 1.8);
  });

  test('a character grows and shrinks about its feet, one press one Undo', async ({ page }) => {
    await readyLaptop(page);
    await withPanels(page);
    const placedId = await placeCharacter(page);
    const ch = async () => (await savedObjects(page)).find((o) => o.id === placedId) || {};

    await expect(barButton(page, '➕ Bigger')).toBeVisible();
    await expect(barButton(page, '➖ Smaller')).toBeVisible();
    expect(await barButton(page, '➕ Bigger').getAttribute('aria-label')).toBe('Make the character bigger');
    // The pair is one row.
    const biggerBox = await barButton(page, '➕ Bigger').boundingBox();
    const smallerBox = await barButton(page, '➖ Smaller').boundingBox();
    expect(Math.abs(biggerBox.y - smallerBox.y)).toBeLessThanOrEqual(1);
    expect(smallerBox.x).toBeGreaterThanOrEqual(biggerBox.x + biggerBox.width - 1);

    const start = await ch();
    const bottom = start.y + start.h;
    const middle = start.x + start.w / 2;
    await barButton(page, '➕ Bigger').click();
    await expect.poll(async () => (await ch()).w, { timeout: 10000 }).toBeGreaterThan(start.w);
    const grown = await ch();
    // Feet and middle stay put; the box grows upward and sideways.
    expect(grown.y + grown.h).toBe(bottom);
    expect(grown.x + grown.w / 2).toBeCloseTo(middle, 0);
    expect(grown.h).toBeGreaterThan(start.h);
    expect(grown.w / grown.h).toBeCloseTo(start.w / start.h, 1);

    // One press is one Undo step, back to exactly where it stood.
    await undoButton(page).click();
    await expect.poll(async () => (await ch()).w, { timeout: 10000 }).toBe(start.w);
    const back = await ch();
    expect([back.x, back.y, back.w, back.h]).toEqual([start.x, start.y, start.w, start.h]);

    // ➖ Smaller shrinks it about the same feet.
    await barButton(page, '➖ Smaller').click();
    await expect.poll(async () => (await ch()).w, { timeout: 10000 }).toBeLessThan(start.w);
    const shrunk = await ch();
    expect(shrunk.y + shrunk.h).toBe(bottom);
  });

  test('a picture set as an Object grows from its bottom; a Background is not offered the pair', async ({ page }) => {
    await readyLaptop(page);
    await withPanels(page);
    // A plain solid block comes in as an Object picture on the page.
    await pastePicture(page, 'block');
    await expect(barButton(page, '➕ Bigger')).toBeVisible();
    await expect(barButton(page, '➖ Smaller')).toBeVisible();
    expect(await barButton(page, '➕ Bigger').getAttribute('aria-label')).toBe('Make the picture bigger');
    // A picture has no Turn: Flip takes that whole line, and Bigger | Smaller
    // still share one row below it (no button beside a hole).
    {
      const flip = await barButton(page, '↔️ Flip').boundingBox();
      const big = await barButton(page, '➕ Bigger').boundingBox();
      const small = await barButton(page, '➖ Smaller').boundingBox();
      expect(big.y).toBeGreaterThanOrEqual(flip.y + flip.height - 1);
      expect(flip.width).toBeGreaterThan(big.width * 1.8);
      expect(Math.abs(big.y - small.y)).toBeLessThanOrEqual(1);
      expect(small.x).toBeGreaterThanOrEqual(big.x + big.width - 1);
    }

    const pictureOf = async () => (await savedObjects(page)).filter((o) => o.type === 'image').at(-1) || {};
    await expect.poll(async () => (await pictureOf()).type, { timeout: 10000 }).toBe('image');
    const start = await pictureOf();
    const bottom = start.y + start.h;
    const middle = start.x + start.w / 2;
    await barButton(page, '➕ Bigger').click();
    await expect.poll(async () => (await pictureOf()).w, { timeout: 10000 }).toBe(Math.round(start.w * 1.25));
    const grown = await pictureOf();
    expect(grown.h).toBe(Math.round(start.h * 1.25));
    expect(grown.y + grown.h).toBe(bottom);
    expect(grown.x + grown.w / 2).toBeCloseTo(middle, 0);
    await undoButton(page).click();
    await expect.poll(async () => (await pictureOf()).w, { timeout: 10000 }).toBe(start.w);

    // Now a busy wide picture: it comes in as a Background (the whole panel).
    await pastePicture(page, 'busy');
    await expect(page.locator('.objects-bar')).toBeVisible();
    await expect(barButton(page, '📄 Copy')).toBeVisible();
    await expect(barButton(page, '➕ Bigger')).toBeHidden();
    await expect(barButton(page, '➖ Smaller')).toBeHidden();
  });
});

test.describe('phone 412x915', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: false });

  test('the panel pairs stay even on the phone sheet, every button on screen', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
    await addPage(page);

    const add = page.locator('#mob-add');
    if (await add.isVisible()) {
      await add.click();
      await expect(page.locator('#add-sheet')).toBeVisible();
    }
    await page.locator('#tools button[data-tool="block-stickers"]').click();
    const dialog = page.getByRole('dialog', { name: '🧊 Block stickers' });
    await expect(dialog).toBeVisible();
    await dialog.locator('button[role="tab"][data-tag="blocks"]').click();
    const first = dialog.locator('.stickers-grid:not([hidden]) button[data-item]').first();
    await expect(first).toBeVisible();
    await first.click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.objects-bar')).toBeVisible();

    const windowSize = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    for (const label of ['⬆️ Forward', '⬇️ Backward', '↕️ Upside-down']) {
      const shape = await oneLine(page, label);
      expect(shape.lines, `${label} wraps on the phone`).toBe(1);
      expect(shape.overflow, `${label} spills on the phone`).toBe(false);
    }
    const box = async (label) => barButton(page, label).boundingBox();
    const bigger = await box('➕ Bigger');
    const smaller = await box('➖ Smaller');
    // One row, side by side, inside the screen, 44 px tall.
    expect(Math.abs(bigger.y - smaller.y)).toBeLessThanOrEqual(1);
    expect(smaller.x).toBeGreaterThanOrEqual(bigger.x + bigger.width - 1);
    for (const one of [bigger, smaller]) {
      expect(one.height).toBeGreaterThanOrEqual(44);
      expect(one.x).toBeGreaterThanOrEqual(-0.5);
      expect(one.x + one.width).toBeLessThanOrEqual(windowSize.w + 0.5);
    }
    // Turn is on its own line above the pair.
    const turn = await box('🔄 Turn');
    expect(bigger.y).toBeGreaterThanOrEqual(turn.y + turn.height - 1);
  });
});
