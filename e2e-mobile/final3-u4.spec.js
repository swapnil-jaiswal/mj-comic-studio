/**
 * U4 (final check 3) + A-decision (a): the "This thing" panel's rows at
 * 1366x768.
 *
 * What a child sees in the dock, top to bottom:
 *
 *   - 📄 Copy | 🔒 Lock, ⬆️ Forward | ⬇️ Backward, 🧲 Snap | 🗑️ Delete: six
 *     buttons in pairs, two to a row, with no "Layers" heading between them;
 *   - then the buttons only a sticker or a character is offered (↔️ Flip,
 *     ↕️ Upside-down, then 🔄 Turn on a line of its own with its pad right
 *     under it, then ➕ Bigger | ➖ Smaller on one row);
 *   - 🎬 Move last, across the whole panel.
 *
 * The long words ("📄 Make a copy", "⬆️ Forward: one layer up", "⬇️ Backward:
 * one layer down") are still each button's spoken name, because a protected
 * laptop test presses them; what the child reads is the short label.
 *
 * The last test is the point of decision (a): a caption's panel is no taller
 * than three rows of buttons, which is what it was on main before the "Layers"
 * heading and the full-width Delete row pushed it down.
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

  /** Where a bar button is drawn: its box, in the window's pixels. */
  function boxOf(page, text) {
    return page.locator('.objects-bar > .objects-button', { hasText: text }).first().boundingBox();
  }

  /**
   * Save two panels on the fresh page, the way a child does with the ▦ layout
   * tool: 🧲 Snap is offered only on a page whose panels are saved (a brand-new
   * page draws its frames from the layout and saves none).
   */
  async function withPanels(page) {
    await page.locator('#tools button[data-tool="layout"]').click();
    const two = page.locator('.panels-choice', { hasText: '2' }).first();
    await expect(two).toBeVisible();
    await two.click();
    // Out of the way again, with no colour or title picked.
    await page.keyboard.press('Escape');
  }

  test('reads top to bottom: six in pairs, then the sticker’s own, then Move', async ({ page }) => {
    await ready(page);
    await withPanels(page);
    await placeSticker(page);

    expect(await barOrder(page)).toEqual([
      '📄 Copy', '🔒 Lock', '⬆️ Forward', '⬇️ Backward', '🧲 Snap', '🗑️ Delete sticker',
      '↔️ Flip', '↕️ Upside-down', '🔄 Turn', 'turn-pad', '➕ Bigger', '➖ Smaller',
      // C20: offered last, and only while something is really underneath; this
      // page's sticker lies on its panel's colour, which is not a thing to pick.
      '🔎 Pick underneath', 'objects-under',
      'move',
    ]);
    await expect(page.locator('.objects-under-button')).toBeHidden();

    // No row has a heading of its own: "Layers" is gone from the panel.
    await expect(page.locator('.objects-bar .objects-bar-label')).toHaveCount(0);
    await expect(page.locator('.objects-bar')).not.toContainText('Layers');

    // The three pairs really are two to a row: same top edge, side by side.
    const pairs = [['📄 Copy', '🔒 Lock'], ['⬆️ Forward', '⬇️ Backward'], ['🧲 Snap', '🗑️ Delete sticker'], ['➕ Bigger', '➖ Smaller']];
    for (const [left, right] of pairs) {
      const a = await boxOf(page, left);
      const b = await boxOf(page, right);
      expect(Math.abs(a.y - b.y), `${left} and ${right} are not on one row`).toBeLessThanOrEqual(2);
      expect(b.x, `${left} is not left of ${right}`).toBeGreaterThanOrEqual(a.x + a.width - 1);
    }

    // Forward and Backward keep the old words as their spoken name (a protected
    // laptop test presses Backward).
    await expect(page.getByRole('button', { name: '⬆️ Forward: one layer up' })).toBeVisible();
    await expect(page.getByRole('button', { name: '⬇️ Backward: one layer down' })).toBeVisible();

    // 🎬 Move takes the whole panel width and sits last, under every button.
    const barBox = await page.locator('.objects-bar').boundingBox();
    const move = page.locator('.objects-bar > .objects-move-block');
    await expect(move).toBeVisible();
    const moveBox = await move.boundingBox();
    expect(Math.abs(moveBox.width - barBox.width)).toBeLessThanOrEqual(1);
    const lastRow = await boxOf(page, '➖ Smaller');
    expect(moveBox.y).toBeGreaterThanOrEqual(lastRow.y + lastRow.height - 1);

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

    // B1: one press is 30°, so a sticker's stops are 30 then 60, and the
    // number of degrees is still there in the angle's title.
    const angle = page.locator('#objects-turn .objects-turn-angle[data-angle="turnY"]');
    await page.locator('#objects-turn [data-turn="turnY"][data-direction="1"]').click();
    await expect(angle).toHaveText('a bit');
    expect(await angle.getAttribute('title')).toBe('30°');
    await page.locator('#objects-turn [data-turn="turnY"][data-direction="1"]').click();
    await expect(angle).toHaveText('side-on');
    expect(await angle.getAttribute('title')).toBe('60°');

    // A11: the Tip arrows use the row's own words, not Forward/Backward's.
    expect(await page.locator('#objects-turn [data-turn="tipX"][data-direction="1"]').getAttribute('aria-label'))
      .toBe('Tip it down, a 30° step');

    // Back to normal puts it straight again.
    await page.locator('#objects-turn .objects-button', { hasText: '↩️ Back to normal' }).click();
    await expect(angle).toHaveText('straight');
  });

  test('a caption’s panel is no taller than three rows of buttons', async ({ page }) => {
    await ready(page);
    await withPanels(page);
    // The 📝 tool adds a caption and opens its panel: the child's most common
    // visit to "This thing" (a caption is offered no Turn, Flip or Move).
    await page.locator('#tools button[data-tool="caption"]').click();
    const bar = page.locator('.objects-bar');
    await expect(bar).toBeVisible();

    const seen = await bar.evaluate((el) => {
      const rows = new Map();
      for (const button of el.querySelectorAll(':scope > .objects-button')) {
        if (!(button instanceof HTMLElement) || button.hidden || !button.offsetParent) continue;
        const r = button.getBoundingClientRect();
        const top = Math.round(r.top);
        rows.set(top, (rows.get(top) || []).concat([{ text: button.textContent.trim(), h: Math.round(r.height) }]));
      }
      return {
        height: Math.round(el.getBoundingClientRect().height),
        rowCount: rows.size,
        rows: [...rows.entries()].map(([top, buttons]) => ({ top, buttons })),
        labels: el.querySelectorAll('.objects-bar-label').length,
      };
    });

    // What a caption is offered: the six everyday buttons, nothing else.
    expect(seen.labels).toBe(0);
    expect(seen.rows.flatMap((row) => row.buttons.map((b) => b.text))).toEqual([
      '📄 Copy', '🔒 Lock', '⬆️ Forward', '⬇️ Backward', '🧲 Snap', '🗑️ Delete caption',
    ]);
    // Three rows, two buttons each: that is what the panel was on main.
    expect(seen.rowCount).toBe(3);
    for (const row of seen.rows) expect(row.buttons).toHaveLength(2);
    // Every row is one button tall, and the panel is exactly those three rows
    // plus the two gaps between them: a fourth row would add ~50 px.
    const rowHeight = Math.max(...seen.rows.map((row) => row.buttons[0].h));
    expect(seen.height).toBeLessThanOrEqual((3 * rowHeight) + (2 * 6) + 1);
  });
});
