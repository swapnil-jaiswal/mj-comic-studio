/**
 * The laptop tool rail's three headings, and the one-letter key badge.
 *
 * Piece R3, approved by the owner on 12 Dec: the tool list itself may change
 * (nothing outside it does). The rail was already full at 1366x768, so this
 * spec also guards the thing that is easy to lose while adding a heading row:
 * all 22 tools still fit, two to a row, with no scrolling and no 44 px target
 * lost.
 *
 * The badge is a hint for a keyboard: it shows on a machine with a mouse that
 * hovers and a fine pointer, and a finger never sees it. It must never change
 * the words of a tile, so "💬 Bubble" still reads as "💬 Bubble" everywhere.
 *
 * A laptop-only spec for the rail layout (a phone draws the same tiles as a
 * three-column sheet), plus one phone test for the hidden badge: the laptop
 * project runs the first two and skips the third, the phone projects the other
 * way round, so the whole suite can be run in one go.
 */
import { test, expect } from '@playwright/test';

/** The laptop the app is made for. */
const SCREEN = { width: 1366, height: 768 };

/** Words the rail's headings use, in the order the rail draws them. */
const HEADINGS = ['Put in', 'Page', 'Show it'];

/** A phone or tablet: the tool sheet, where the badge must not appear. */
const onLaptop = ({ viewport }) => !!viewport && viewport.width === SCREEN.width && viewport.height === SCREEN.height;

/**
 * The rail as the page has laid it out: each heading and tile with its box, so
 * "spans both columns", "two tiles a row" and "44 px tall" are measured, not
 * assumed from the stylesheet.
 */
function railLayout(page) {
  return page.locator('#tools').evaluate((nav) => {
    const navBox = nav.getBoundingClientRect();
    const row = (el) => {
      const box = el.getBoundingClientRect();
      return {
        text: el.textContent,
        tool: el.dataset.tool || null,
        heading: el.classList.contains('tools-heading'),
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
      };
    };
    return {
      nav: { left: navBox.left, right: navBox.right, top: navBox.top, bottom: navBox.bottom, height: navBox.height },
      scroll: nav.scrollHeight - nav.clientHeight,
      items: [...nav.children].map(row),
    };
  });
}

/** The smallest tile side on the rail, in pixels. */
function smallestSide(items) {
  const tiles = items.filter((item) => item.tool);
  return Math.min(...tiles.flatMap((tile) => [tile.width, tile.height]));
}

test('the laptop rail reads in three groups, and every tool still fits', async ({ page }) => {
  test.skip(!onLaptop({ viewport: page.viewportSize() }), 'the rail is the laptop layout; a phone has a tool sheet');
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  await expect(page.locator('#tools button[data-tool]')).toHaveCount(22);
  await page.evaluate(() => document.fonts.ready);

  const { nav, scroll, items } = await railLayout(page);
  const headings = items.filter((item) => item.heading);

  // Three headings, in order, and each one a real heading for a screen reader.
  expect(headings.map((h) => h.text)).toEqual(HEADINGS);
  for (const word of HEADINGS) {
    await expect(page.getByRole('heading', { name: word, level: 3 })).toBeVisible();
  }

  // Every heading is a row of its own across both columns: it starts at the
  // rail's left edge and is as wide as the rail.
  for (const heading of headings) {
    expect(Math.abs(heading.left - nav.left)).toBeLessThan(12);
    expect(heading.right).toBeGreaterThan(nav.left + (nav.right - nav.left) * 0.75);
  }

  // Each heading stands above the tools it names, and the first tool of a group
  // starts a new row at the left column, so a group never runs on from the one
  // before it.
  const firstTileLeft = items.find((item) => item.tool).left;
  headings.forEach((heading, i) => {
    const after = items.slice(items.indexOf(heading) + 1).find((item) => item.tool);
    expect(after, `a tile follows ${heading.text}`).toBeTruthy();
    expect(after.top, `${heading.text} stands above its tools`).toBeGreaterThanOrEqual(heading.bottom - 0.5);
    expect(Math.abs(after.left - firstTileLeft), `${heading.text} starts a new row`).toBeLessThan(1);
    if (i > 0) expect(after.top, `${heading.text} starts a new row`).toBeGreaterThan(headings[i - 1].bottom + 40);
  });

  // All 22 tiles fit inside the rail, two to a row, with no scrolling and no
  // "there is more" arrow.
  expect(scroll).toBeLessThanOrEqual(1);
  const tiles = items.filter((item) => item.tool);
  expect(tiles).toHaveLength(22);
  for (const tile of tiles) expect(tile.bottom).toBeLessThanOrEqual(nav.bottom + 0.5);
  expect(tiles[0].top).toBe(tiles[1].top);
  expect(tiles[1].left).toBeGreaterThan(tiles[0].left);
  expect(tiles[2].top).toBeGreaterThan(tiles[0].top);
  expect(Math.abs(tiles[2].left - tiles[0].left)).toBeLessThan(1);
  await expect(page.locator('#tools-more')).toBeHidden();

  // No 44 px tap target was lost to the headings.
  expect(smallestSide(items)).toBeGreaterThanOrEqual(44);
});

test('a one-letter key is a small hint on a laptop, and the words stay as they were', async ({ page }) => {
  test.skip(!onLaptop({ viewport: page.viewportSize() }), 'a finger has no key to press; the phone test below covers it');
  await page.goto('./');
  await expect(page.locator('#tools button[data-tool="bubble"]')).toBeVisible();
  const bubble = page.locator('#tools button[data-tool="bubble"]');

  // The tile still says exactly what it always said.
  await expect(bubble).toHaveText('💬 Bubble');
  // The tooltip names the key, and the badge is hidden from a screen reader.
  await expect(bubble).toHaveAttribute('title', 'Shortcut: B');
  const badge = bubble.locator('.tool-key');
  await expect(badge).toHaveCount(1);
  await expect(badge).toHaveAttribute('aria-hidden', 'true');
  await expect(badge).toBeVisible();

  // It draws the key's own letter, from the stylesheet, and stays inside the
  // tile's corner.
  expect(await badge.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('"B"');
  const box = await badge.boundingBox();
  const tile = await bubble.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(tile.x);
  expect(box.y).toBeGreaterThanOrEqual(tile.y);
  expect(box.x + box.width).toBeLessThanOrEqual(tile.x + tile.width);
  expect(box.y + box.height).toBeLessThanOrEqual(tile.y + tile.height);

  // Every tool that has a key shows one, and a tool without a key shows none.
  for (const tool of ['caption', 'sfx', 'character', 'image', 'sticker', 'draw', 'layout', 'read']) {
    await expect(page.locator(`#tools button[data-tool="${tool}"] .tool-key`), `${tool} shows its key`).toHaveCount(1);
  }
  await expect(page.locator('#tools button[data-tool="ai-picture"]')).toHaveText('✨ Make with ChatGPT');
  await expect(page.locator('#tools button[data-tool="ai-picture"] .tool-key')).toHaveCount(0);

  // The key the badge promises really works: a new page, then B for a bubble.
  await page.locator('.page-add').click();
  await page.keyboard.press('b');
  await expect(page.locator('#edit-words')).toBeVisible();
});

test('a finger sees no key badge', async ({ page }) => {
  test.skip(onLaptop({ viewport: page.viewportSize() }), 'the laptop has a keyboard: its badge is drawn there');
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();

  // A phone keeps the rail in its ➕ Add sheet; a tablet has the rail on the
  // page already. Either way the tiles are in front of the child here.
  const addButton = page.locator('#mob-add');
  if (await addButton.isVisible()) await addButton.click();
  await expect(page.locator('#tools button[data-tool="bubble"]')).toBeVisible();

  const badge = page.locator('#tools button[data-tool="bubble"] .tool-key');
  await expect(badge).toHaveCount(1);
  // Drawn only where a mouse hovers over a fine pointer, so a finger sees the
  // tile's words and nothing else.
  await expect(badge).toBeHidden();
  expect(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)).toBe(false);
});
