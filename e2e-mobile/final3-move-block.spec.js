/**
 * U5, the 🎬 Move block inside "🧰 This thing" (final check: Fable 1, Astra 2).
 *
 * The block used to be one half of the dock's two-column grid: the tiles read
 * "No mo ve", "Wi ggl e", Spin and the fourth Slide arrow ran off the panel's
 * right edge, and "▶ Try it" was cut off below. Now the block is panel-wide,
 * every tile's words are on one line, the moves fall into rows of three, Speed
 * and Slide each own a full line, and ▶ Try it sits under the choices.
 *
 * The inspector is measured, not photographed: the chosen character opens the
 * dock by itself, and every box below is read off the browser. Laptop only,
 * because this is the 1366x768 window the report was made in.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.beforeEach(async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
});

/**
 * Put a Ready-made character on the page (the character tile, then the last
 * card the picker offers), which opens 🧰 This thing with the object chosen.
 */
async function placeStickFigure(page) {
  await page.goto('/');
  const tile = page.locator('#tools button[data-tool="character"]');
  await expect(tile).toBeVisible({ timeout: 20000 });
  await tile.click();
  const card = page.locator('.characters-card-pick').last();
  await expect(card).toBeVisible();
  await card.click();
  await page.getByRole('button', { name: '🎬 Move' }).click();
  await expect(page.locator('#objects-move-tiles')).toBeVisible();
}

/**
 * Scroll the block to the top of the dock and measure it against the dock's own
 * box. The dock scrolls (it has more controls than fit under the page), so the
 * block is brought into view first: what is checked is that it fits inside the
 * panel once there, not that the whole inspector fits on a 768px-high screen.
 */
function measure(page) {
  return page.evaluate(() => {
    const block = document.querySelector('.objects-move');
    const panel = block.closest('.dock-body');
    block.scrollIntoView({ block: 'start' });
    const panelBox = panel.getBoundingClientRect();
    const blockBox = block.getBoundingClientRect();
    /** One line of words: the text node's own boxes, one per line. */
    const lines = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length;
    };
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) };
    };
    const rowOf = (el) => el.closest('.objects-turn-row');
    const tiles = [...block.querySelectorAll('.objects-move-grid button, .objects-turn-row[data-row="speed"] button, .objects-turn-row[data-row="slide"] button, .objects-turn-row[data-row="zoom"] button, .objects-turn-row[data-row="try"] button')];
    const rows = [...block.querySelectorAll('.objects-turn-row')];
    return {
      panel: { left: Math.round(panelBox.left), right: Math.round(panelBox.right), top: Math.round(panelBox.top), bottom: Math.round(panelBox.bottom) },
      block: { left: Math.round(blockBox.left), right: Math.round(blockBox.right), top: Math.round(blockBox.top), width: Math.round(blockBox.width) },
      tiles: tiles.map((el) => ({ text: el.textContent.trim(), ...box(el), lines: lines(el), row: rowOf(el).dataset.row })),
      rows: rows.map((el) => ({ key: el.dataset.row, ...box(el), count: el.querySelectorAll('button').length })),
      tryRow: box(block.querySelector('.objects-turn-row[data-row="try"]')),
    };
  });
}

test('the Move block fits inside the inspector, three tiles a row, one line each', async ({ page }) => {
  await placeStickFigure(page);
  const seen = await measure(page);

  // 1. Every tile is inside the panel: nothing runs off the right edge any more.
  for (const tile of seen.tiles) {
    expect(tile.left, `"${tile.text}" starts left of the panel`).toBeGreaterThanOrEqual(seen.panel.left - 1);
    expect(tile.right, `"${tile.text}" runs past the panel's right edge`).toBeLessThanOrEqual(seen.panel.right + 1);
    expect(tile.top, `"${tile.text}" sits above the panel`).toBeGreaterThanOrEqual(seen.panel.top - 1);
    expect(tile.bottom, `"${tile.text}" is cut off below the panel`).toBeLessThanOrEqual(seen.panel.bottom + 1);
  }

  // 2. Every label is one line: "No mo ve" and "Wi ggl e" are gone.
  for (const tile of seen.tiles) {
    expect(tile.lines, `"${tile.text}" is broken over ${tile.lines} lines`).toBe(1);
  }

  // 3. The eight moves fall into rows of three, in order, never four abreast.
  const moves = seen.rows.find((row) => row.key === 'moves');
  expect(moves.count).toBe(8);
  const moveTiles = seen.tiles.filter((tile) => tile.row === 'moves');
  const lines = [...new Set(moveTiles.map((tile) => tile.top))];
  expect(lines.length).toBe(3);
  for (const top of lines) {
    const row = moveTiles.filter((tile) => tile.top === top);
    expect(row.length).toBeLessThanOrEqual(3);
    // ...and they are laid out left to right, so the eye reads them in order.
    expect(row.map((tile) => tile.left)).toEqual([...row.map((tile) => tile.left)].sort((a, b) => a - b));
  }
  expect(moveTiles[0].text).toBe('No move');

  // 4. Speed and Slide each own a full-width line of the block.
  for (const key of ['speed', 'slide']) {
    const row = seen.rows.find((r) => r.key === key);
    expect(row, `the ${key} row is missing`).toBeTruthy();
    expect(row.right - row.left, `the ${key} row is not a full line`).toBeGreaterThanOrEqual(seen.block.width - 1);
  }
  // The four Slide arrows stay on that one line.
  const slide = seen.tiles.filter((tile) => tile.row === 'slide');
  expect(slide.length).toBe(4);
  expect(new Set(slide.map((tile) => tile.top)).size).toBe(1);

  // 5. ▶ Try it is the last row and is never cut off: it sits under every choice
  //    and inside the panel.
  const tryIt = seen.tiles.find((tile) => tile.text.includes('Try it'));
  expect(tryIt).toBeTruthy();
  for (const tile of seen.tiles) {
    if (tile === tryIt) continue;
    expect(tryIt.top, `"${tile.text}" sits below ▶ Try it`).toBeGreaterThan(tile.top);
  }
  expect(tryIt.right).toBeLessThanOrEqual(seen.panel.right + 1);
  expect(tryIt.bottom).toBeLessThanOrEqual(seen.panel.bottom + 1);
  expect(tryIt.right - tryIt.left).toBeGreaterThanOrEqual(seen.block.width - 1);
});
