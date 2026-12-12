/**
 * "Pick underneath" (plan item C20), through the real buttons, at 1366x768.
 *
 * A sticker dropped on a sticker hides the one below it: the page cannot be
 * clicked through, so the child has no way back to it. 🔎 Pick underneath lists
 * what the chosen thing is lying on — a small picture and a plain name each,
 * top to bottom — and choosing a row picks that thing, with nothing moved, no
 * layer changed and no undo step made.
 *
 * The overlap here is made the way a child makes it: place a sticker, press
 * Ctrl+D (a copy 30 page units down and across, chosen), and the original is
 * underneath. What proves WHICH thing was picked is the comic the app really
 * saves, after one more press of the bar: 🗑️ Delete takes away the chosen
 * thing, so the one that survives says which was chosen.
 *
 * The last test is about when the button must NOT be offered: for a word (a
 * caption's own "This thing" panel is a picture the laptop comparison pins to
 * the pixel), for a thing with nothing under it, and for a group of things.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';
import { test, expect } from '@playwright/test';
import { addPage } from './joined.js';

const H = fileURLToPath(new URL('..', import.meta.url));
const PACK = JSON.parse(readFileSync(`${H}public/packs/blockworld-stickers/pack.json`, 'utf8'));

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.describe('🔎 Pick underneath', () => {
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

  /** The editor on a fresh page. */
  async function ready(page) {
    await page.goto('./');
    await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
    await addPage(page);
    await page.waitForTimeout(300);
  }

  /**
   * The first Blocks sticker, placed and chosen.
   * @returns {Promise<{ ref: string, name: string }>} its assetRef, and the plain
   *   name the list should call it
   */
  async function placeSticker(page) {
    await page.locator('#tools button[data-tool="block-stickers"]').click();
    const dialog = page.getByRole('dialog', { name: '🧊 Block stickers' });
    await expect(dialog).toBeVisible();
    await dialog.locator('button[role="tab"][data-tag="blocks"]').click();
    const first = dialog.locator('.stickers-grid:not([hidden]) button[data-item]').first();
    await expect(first).toBeVisible();
    const item = await first.getAttribute('data-item');
    await first.click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.objects-bar')).toBeVisible();
    const words = item.replace(/-/g, ' ');
    return { ref: `${PACK.id}/${item}`, name: words.charAt(0).toUpperCase() + words.slice(1) };
  }

  /** The bar's 🔎 button. */
  function pickButton(page) {
    return page.locator('.objects-bar > .objects-button', { hasText: '🔎 Pick underneath' });
  }

  /** The list it opens, with one row per thing underneath. */
  function list(page) {
    return page.locator('#objects-under');
  }

  /** A sticker on a page with a copy of itself 30 units down and across, chosen. */
  async function overlap(page) {
    const placed = await placeSticker(page);
    await page.keyboard.press('Control+d');
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo duplicate');
    return placed;
  }

  /**
   * The comic the app saves: this test's stickers, back to front, the original
   * before the copy.
   * @param {string} ref
   */
  async function savedStickers(page, ref) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate(() => /** @type {HTMLElement} */ (document.getElementById('save-file')).click()),
    ]);
    const entries = unzipSync(new Uint8Array(readFileSync(await download.path())));
    const comic = JSON.parse(strFromU8(entries['comic.json']));
    const out = [];
    for (const each of comic.pages) {
      for (const object of each.objects) {
        if (object.type === 'sticker' && object.assetRef === ref) out.push(object);
      }
    }
    return out;
  }

  test('reaches the sticker under another one, and changes nothing else', async ({ page }) => {
    await ready(page);
    const placed = await overlap(page);

    const button = pickButton(page);
    await expect(button, 'something really is underneath').toBeVisible();
    const before = await page.locator('#undo').getAttribute('title');
    await button.click();

    const rows = list(page).locator('.objects-under-row');
    await expect(list(page)).toBeVisible();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(placed.name);
    // A picture of the thing itself, and a decorative slot for it: the name
    // beside it is what says which row is which.
    await expect(rows.first().locator('img')).toHaveAttribute('src', /^data:image\/png/, { timeout: 20000 });
    await expect(rows.first().locator('img')).toHaveAttribute('alt', '');
    // A fingertip target, like every other button in the bar.
    const box = await rows.first().boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: 'test-results/w2-R8-underneath.png' });

    // Picking it chooses it, and makes no undo step of its own.
    await rows.first().click();
    await expect(list(page)).toBeHidden();
    expect(await page.locator('#undo').getAttribute('title')).toBe(before);

    // Which sticker is chosen? 🗑️ Delete takes away the chosen one, so the
    // sticker left on the page is the copy on top, not the one underneath.
    const both = await savedStickers(page, placed.ref);
    expect(both).toHaveLength(2);
    expect(both[1].y, 'the copy sits below and across from the original').toBeGreaterThan(both[0].y);
    await page.locator('.objects-bar').getByRole('button', { name: '🗑️ Delete' }).click();
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo delete');
    const left = await savedStickers(page, placed.ref);
    expect(left).toHaveLength(1);
    expect(left[0].id, 'the copy on top is what stayed').toBe(both[1].id);
  });

  test('Escape closes the list and leaves the choice where it was', async ({ page }) => {
    await ready(page);
    const placed = await overlap(page);

    await pickButton(page).click();
    await expect(list(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();

    // The copy made by Ctrl+D is still the chosen one: 🔒 Lock reaches it.
    // Counting from the back of the page, the copy is the second sticker.
    await page.locator('.objects-bar').getByRole('button', { name: '🔒 Lock' }).click();
    const saved = await savedStickers(page, placed.ref);
    expect(saved).toHaveLength(2);
    expect(saved[0].locked, 'the sticker underneath is untouched').toBe(false);
    expect(saved[1].locked, 'the copy on top is still the chosen one').toBe(true);
  });

  test('a locked thing underneath is listed, and can be reached again', async ({ page }) => {
    await ready(page);
    const placed = await placeSticker(page);
    await page.locator('.objects-bar').getByRole('button', { name: '🔒 Lock' }).click();
    await page.keyboard.press('Control+d');
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo duplicate');

    await pickButton(page).click();
    const row = list(page).locator('.objects-under-row').first();
    await expect(row).toHaveAttribute('aria-label', `${placed.name}, locked`);
    await row.click();
    // The locked sticker is chosen: the bar now offers to let it move again.
    await expect(page.locator('.objects-bar').getByRole('button', { name: '🔓 Unlock' })).toBeVisible();
  });

  test('is not offered for a word, for a thing with nothing under it, or for a group', async ({ page }) => {
    await ready(page);
    // A caption: the child's most common visit to "This thing", and the panel
    // the laptop comparison pins to the pixel.
    await page.locator('#tools button[data-tool="caption"]').click();
    await expect(page.locator('.objects-bar')).toBeVisible();
    await expect(pickButton(page)).toBeHidden();

    // A sticker alone on a page: nothing is underneath it but the page itself.
    await page.keyboard.press('Escape');
    await addPage(page);
    await placeSticker(page);
    await expect(pickButton(page)).toBeHidden();

    // One more sticker, copied: now something IS underneath, and offered.
    await page.keyboard.press('Control+d');
    await expect(pickButton(page)).toBeVisible();

    // Two things chosen: "the selected thing" has no single answer.
    await page.keyboard.press('Escape');
    await page.locator('#tools button[data-tool="arrange"]').click();
    await expect(page.locator('.objects-bar')).toBeVisible();
    await expect(pickButton(page)).toBeHidden();
  });
});
