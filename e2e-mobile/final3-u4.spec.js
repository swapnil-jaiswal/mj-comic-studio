/**
 * U4 (final check 3): the "This thing" panel's rows at 1366x768.
 *
 * What a child sees in the dock, top to bottom, and what the pad says:
 *
 *   - 📄 Copy, ↔️ Flip, ↕️ Upside-down are short enough for their button, and
 *     the long words ("📄 Make a copy", "↔️ Flip sideways", "↕️ Flip
 *     upside-down") are still the button's spoken name;
 *   - One layer up / One layer down sit under a small "Layers" heading;
 *   - Delete is the last button before 🎬 Move, on a full-width row of its own
 *     and no taller than any other button;
 *   - 🎬 Move takes the whole panel width and follows Delete;
 *   - 🔄 Turn opens its pad directly under itself, and the pad says how far a
 *     row is turned in the child's words ("straight", "a bit", "a lot",
 *     "side-on") while the number of degrees stays in the title.
 *
 * Laptop only: the dock is the 1366x768 window's own shape. The character's
 * hint / arrows / Add a pose order is checked on a placed figure in
 * f1-integration.spec.js, where a character is already on the page.
 */
import { test, expect } from '@playwright/test';
import { addPage } from './joined.js';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.describe('the "This thing" panel at 1366x768', () => {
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

  /** The first Blocks sticker, placed: the picker selects what it placed. */
  async function placeSticker(page) {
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

  /** The bar's children, named the way the child reads them, in DOM order. */
  function barOrder(page) {
    return page.locator('.objects-bar').evaluate((bar) => [...bar.children].map((kid) => {
      if (kid.id === 'objects-turn') return 'turn-pad';
      if (kid.classList.contains('objects-move-block')) return 'move';
      if (kid.classList.contains('objects-bar-label')) return `label:${kid.textContent.trim()}`;
      if (kid.classList.contains('objects-button')) return kid.textContent.trim();
      return kid.className || kid.tagName.toLowerCase();
    }));
  }

  test('reads top to bottom: layers named, Delete alone, Move last', async ({ page }) => {
    await ready(page);
    await placeSticker(page);

    expect(await barOrder(page)).toEqual([
      '📄 Copy', '↔️ Flip', '↕️ Upside-down', '🔄 Turn', 'turn-pad',
      '➕ Bigger', '➖ Smaller', 'label:Layers', 'One layer up', 'One layer down',
      '🔒 Lock', '🧲 Snap', '🗑️ Delete', 'move',
    ]);

    // Forward and Backward are a pair under their own word, and keep the old
    // words as their spoken name (a protected laptop test presses Backward).
    await expect(page.getByRole('button', { name: '⬆️ Forward: one layer up' })).toBeVisible();
    await expect(page.getByRole('button', { name: '⬇️ Backward: one layer down' })).toBeVisible();

    // Delete takes the panel's whole width, and keeps a button's own height:
    // it is alone on its row, so the row must not stretch it.
    const barBox = await page.locator('.objects-bar').boundingBox();
    const delBox = await page.locator('.objects-bar > .objects-delete-row').boundingBox();
    const oneBox = await page.locator('.objects-bar > .objects-button', { hasText: '🔒 Lock' }).boundingBox();
    expect(Math.abs(delBox.width - barBox.width)).toBeLessThanOrEqual(1);
    expect(delBox.height).toBeLessThanOrEqual(oneBox.height + 2);

    // 🎬 Move follows Delete, takes the whole width too, and sits inside the
    // panel rather than hanging out of it.
    const move = page.locator('.objects-bar > .objects-move-block');
    await expect(move).toBeVisible();
    const moveBox = await move.boundingBox();
    expect(Math.abs(moveBox.width - barBox.width)).toBeLessThanOrEqual(1);
    expect(moveBox.y).toBeGreaterThanOrEqual(delBox.y + delBox.height - 1);

    // No word spills over the edge of its own button.
    const spills = await page.locator('.objects-bar > .objects-button').evaluateAll((buttons) => buttons
      .filter((b) => b.scrollWidth > b.clientWidth + 1)
      .map((b) => b.textContent.trim()));
    expect(spills).toEqual([]);
  });

  test('the old words are still spoken, even where the button is short', async ({ page }) => {
    await ready(page);
    await placeSticker(page);
    await expect(page.getByRole('button', { name: '📄 Make a copy' })).toBeVisible();
    await expect(page.getByRole('button', { name: '↔️ Flip sideways' })).toBeVisible();
    await expect(page.getByRole('button', { name: '↕️ Flip upside-down' })).toBeVisible();
    // …and what the child reads is the short label.
    await expect(page.locator('.objects-bar > .objects-button', { hasText: '📄 Copy' })).toBeVisible();
    await expect(page.locator('.objects-bar > .objects-button', { hasText: '↕️ Upside-down' })).toBeVisible();
  });

  test('🔄 Turn opens its pad directly under itself, and the pad says how far', async ({ page }) => {
    await ready(page);
    await placeSticker(page);
    const turn = page.locator('.objects-bar > .objects-button', { hasText: '🔄 Turn' });
    await turn.click();
    const pop = page.locator('#objects-turn');
    await expect(pop).toBeVisible();

    // Directly under the button that opened it, not after Delete.
    const turnBox = await turn.boundingBox();
    const popBox = await pop.boundingBox();
    expect(popBox.y).toBeGreaterThanOrEqual(turnBox.y + turnBox.height - 1);
    expect(popBox.y - (turnBox.y + turnBox.height)).toBeLessThan(30);
    const barBox = await page.locator('.objects-bar').boundingBox();
    expect(Math.abs(popBox.width - barBox.width)).toBeLessThanOrEqual(1);

    // The words on the pad: what each row does, its two arrows, and how far it
    // is turned in words instead of degrees.
    const rows = await pop.evaluate((el) => [...el.querySelectorAll('.objects-turn-row')].map((row) => ({
      name: row.dataset.row || 'flat',
      kids: [...row.children].map((kid) => kid.textContent.trim()),
      oneLine: new Set([...row.children].map((kid) => {
        const r = kid.getBoundingClientRect();
        return Math.round(r.top + r.height / 2);
      })).size === 1,
    })));
    expect(rows.map((row) => row.name)).toEqual(['turnY', 'tipX', 'flat']);
    expect(rows[0].kids).toEqual(['Turn left / right', '⬅️', '➡️', 'straight']);
    expect(rows[1].kids).toEqual(['Tip up / down', '🔼', '🔽', 'straight']);
    expect(rows[2].kids).toEqual(['↩️ Back to normal']);
    for (const row of rows) expect(row.oneLine, `${row.name} is split across lines`).toBe(true);

    // One 15° press: the pad says "a bit", and the number is still there.
    const angle = page.locator('#objects-turn .objects-turn-angle[data-angle="turnY"]');
    await page.locator('#objects-turn [data-turn="turnY"][data-direction="1"]').click();
    await expect(angle).toHaveText('a bit');
    expect(await angle.getAttribute('title')).toBe('15°');
    await page.locator('#objects-turn [data-turn="turnY"][data-direction="1"]').click();
    await expect(angle).toHaveText('a lot');
    expect(await angle.getAttribute('title')).toBe('30°');

    // Back to normal puts it straight again.
    await page.locator('#objects-turn .objects-button', { hasText: '↩️ Back to normal' }).click();
    await expect(angle).toHaveText('straight');
  });
});
