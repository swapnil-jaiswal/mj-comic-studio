/**
 * Wave 5 piece W8: no tool group ends beside a hole on the laptop rail.
 *
 * The rail is two columns. When a heading's group holds an odd number of
 * tools, its LAST tile fills both columns (same tile style, wider), by count
 * and never by tool name. On the real 22 tools "Put in" has 11 (its last is
 * Draw) and "Show it" has 5 (its last is Publish); "Page" has 6, so its last
 * tile keeps its own half. All 22 tools still fit 1366x768 without the rail
 * scrolling, and a phone's three-column Add sheet is untouched.
 *
 * The layout is measured on the live page, so a rule that does not reach the
 * real rail, or one that reaches a phone, fails here.
 */
import { test, expect } from '@playwright/test';

const onLaptop = (viewport) => Boolean(viewport) && viewport.width === 1366 && viewport.height === 768;

/** The rail as laid out: every child's box and the column edges of the tiles. */
function railLayout(page) {
  return page.locator('#tools').evaluate((nav) => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const items = [...nav.children].map((el) => ({
      heading: el.classList.contains('tools-heading'),
      text: el.textContent,
      tool: /** @type {HTMLElement} */ (el).dataset.tool || null,
      wide: el.classList.contains('tool-wide'),
      ...box(el),
    }));
    const tiles = items.filter((i) => i.tool);
    const first = tiles[0];
    const second = tiles[1];
    return {
      nav: box(nav),
      scroll: nav.scrollHeight - nav.clientHeight,
      items,
      tiles,
      colLeft: first.left,
      colRight: second.right,
      mid: (first.left + second.left) / 2,
    };
  });
}

/** Group the rail's tiles under the heading they stand beneath. */
function groupsOf(items) {
  /** @type {Record<string, any[]>} */
  const out = {};
  let title = '(none)';
  for (const item of items) {
    if (item.heading) {
      title = item.text;
      out[title] = [];
    } else if (item.tool) out[title].push(item);
  }
  return out;
}

test('the laptop rail fills the row with the last tile of every odd group, and all 22 fit', async ({ page }) => {
  test.skip(!onLaptop(page.viewportSize()), 'the two-column rail is the laptop layout; a phone has a three-column sheet');
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const layout = await railLayout(page);
  expect(layout.tiles).toHaveLength(22);
  expect(layout.scroll).toBeLessThanOrEqual(1);
  await expect(page.locator('#tools-more')).toBeHidden();
  for (const tile of layout.tiles) {
    expect(tile.bottom, `${tile.tool} stays inside the rail`).toBeLessThanOrEqual(layout.nav.bottom + 0.5);
    expect(tile.width, `${tile.tool} is a 44 px target wide`).toBeGreaterThanOrEqual(44);
    expect(tile.height, `${tile.tool} is a 44 px target tall`).toBeGreaterThanOrEqual(44);
  }

  const groups = groupsOf(layout.items);
  expect(Object.keys(groups)).toEqual(['Put in', 'Page', 'Show it']);
  expect(groups['Put in']).toHaveLength(11);
  expect(groups.Page).toHaveLength(6);
  expect(groups['Show it']).toHaveLength(5);

  // Odd groups: the last tile fills both columns, from the rail's left column
  // edge to its right column edge, and is marked as wide.
  for (const [name, expectedTool] of [['Put in', 'draw'], ['Show it', 'publish']]) {
    const last = groups[name].at(-1);
    expect(last.tool, `${name} ends on ${expectedTool}`).toBe(expectedTool);
    expect(last.wide, `${expectedTool} is the wide tile`).toBe(true);
    expect(Math.abs(last.left - layout.colLeft), `${expectedTool} starts at the left column`).toBeLessThanOrEqual(1);
    expect(Math.abs(last.right - layout.colRight), `${expectedTool} reaches the right column`).toBeLessThanOrEqual(1);
    expect(last.width, `${expectedTool} spans both columns`).toBeGreaterThan((layout.colRight - layout.colLeft) * 0.95);
    // Only the last tile of the group is wide.
    expect(groups[name].slice(0, -1).some((t) => t.wide), `only ${expectedTool} is wide in ${name}`).toBe(false);
  }

  // Even group: its last tile keeps its own half, on the right.
  const story = groups.Page.at(-1);
  expect(story.tool).toBe('story');
  expect(story.wide).toBe(false);
  expect(story.left).toBeGreaterThan(layout.mid);
  expect(story.width).toBeLessThan((layout.colRight - layout.colLeft) * 0.6);

  // No row of tiles ends with a hole: every row runs from the left column edge
  // to the right column edge, so its rightmost tile is either the right-column
  // tile or a wide one that fills both.
  /** @type {any[][]} */
  const rows = [];
  for (const tile of layout.tiles) {
    const row = rows.find((r) => Math.abs(r[0].top - tile.top) < 1);
    if (row) row.push(tile);
    else rows.push([tile]);
  }
  expect(rows.length, '22 tiles in two columns: 6 rows in Put in, 3 in Page, 3 in Show it').toBe(12);
  for (const row of rows) {
    expect(Math.abs(Math.min(...row.map((t) => t.left)) - layout.colLeft), `row at ${Math.round(row[0].top)} starts at the left`).toBeLessThanOrEqual(1);
    const rightmost = row.reduce((a, b) => (b.right > a.right ? b : a));
    expect(Math.abs(rightmost.right - layout.colRight), `row at ${Math.round(row[0].top)} ends with no hole`).toBeLessThanOrEqual(1);
    if (row.length === 1) expect(row[0].wide, `${row[0].tool} is alone in its row, so it is wide`).toBe(true);
    else expect(row).toHaveLength(2);
  }

  // Same tile style as its neighbours: the same height, background, corner and
  // label font - only the width differs.
  const draw = layout.tiles.find((t) => t.tool === 'draw');
  const bubble = layout.tiles.find((t) => t.tool === 'bubble');
  const looks = await page.locator('#tools').evaluate((nav) => {
    const of = (id) => {
      const tile = /** @type {HTMLElement} */ (nav.querySelector(`[data-tool="${id}"]`));
      const style = getComputedStyle(tile);
      const label = getComputedStyle(/** @type {HTMLElement} */ (tile.querySelector('.tool-label')));
      return [style.backgroundColor, style.borderTopLeftRadius, style.borderTopWidth, label.fontSize, label.fontFamily].join(' | ');
    };
    return { draw: of('draw'), bubble: of('bubble') };
  });
  expect(looks.draw, 'Draw wears the same tile style as Bubble').toBe(looks.bubble);
  expect(Math.abs(draw.height - bubble.height), 'the wide tile is the same height').toBeLessThanOrEqual(1);
});

test('a phone’s ➕ Add sheet keeps its three columns: no tile is stretched wide', async ({ page }) => {
  // The phone sheet is drawn only where a phone layout is used: width <= 700
  // or height <= 500 (mobileShell.js). A tablet such as 1024x768 has the
  // laptop's rail, where the odd group's last tile is meant to span.
  const size = page.viewportSize();
  test.skip(!size || (size.width > 700 && size.height > 500), 'the phone sheet is not drawn on a laptop or tablet');
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  const add = page.locator('#mob-add');
  if (await add.isVisible()) await add.click();
  const draw = page.locator('#tools button[data-tool="draw"]');
  await expect(draw).toBeVisible();

  const facts = await page.locator('#tools').evaluate((nav) => {
    const grid = nav.getBoundingClientRect();
    const box = (id) => {
      const tile = /** @type {HTMLElement} */ (nav.querySelector(`[data-tool="${id}"]`));
      const r = tile.getBoundingClientRect();
      const style = getComputedStyle(tile);
      return {
        left: r.left, right: r.right, top: r.top, width: r.width,
        columnStart: style.gridColumnStart, columnEnd: style.gridColumnEnd,
      };
    };
    const tiles = [...nav.querySelectorAll('button[data-tool]')].map((t) => {
      const r = t.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width };
    });
    return { gridWidth: grid.width, draw: box('draw'), publish: box('publish'), tiles };
  });

  // A phone keeps the sheet's own three columns: the span rule never reaches
  // the tiles, and Draw takes about a third of the grid, not all of it.
  expect(facts.draw.columnStart).toBe('auto');
  expect(facts.draw.columnEnd).toBe('auto');
  expect(facts.publish.columnStart).toBe('auto');
  expect(facts.draw.width).toBeLessThan(facts.gridWidth / 2);
  expect(facts.publish.width).toBeLessThan(facts.gridWidth / 2);
  // The first three tiles share a row (until Change shape, hidden on phones,
  // leaves three to a row): Bubble, Caption and Sound stand side by side.
  const firstRow = facts.tiles.filter((t) => Math.abs(t.top - facts.tiles[0].top) < 1);
  expect(firstRow.length).toBe(3);
  // And the sheet does not scroll sideways.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
