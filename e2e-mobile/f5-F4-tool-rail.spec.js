/**
 * F5 piece F4: the laptop tool rail's one-line tile names and key badges.
 *
 * The laptop shows short words on five long tiles (their full names stay
 * the tile's own text, accessible name and tooltip), the icon never touches
 * the words, and every key letter is a small dark box in the tile's top
 * right. All 22 tools still fit 1366x768 without the rail scrolling. A phone's
 * ➕ Add sheet keeps the full names.
 */
import { test, expect } from '@playwright/test';

const LAPTOP = ({ viewport }) => Boolean(viewport) && viewport.width === 1366 && viewport.height === 768;

/** The computed style facts of the rail at 1366x768. */
function railFacts(page) {
  return page.evaluate(() => {
    const nav = document.getElementById('tools');
    return {
      overflow: nav.scrollHeight - nav.clientHeight,
      moreHidden: document.getElementById('tools-more').hidden,
      count: nav.querySelectorAll('button[data-tool]').length,
      tiles: [...nav.querySelectorAll('button[data-tool]')].map((tile) => {
        const label = tile.querySelector('.tool-label');
        const icon = tile.querySelector('.tool-icon');
        const key = tile.querySelector('.tool-key');
        const tb = tile.getBoundingClientRect();
        const lb = label.getBoundingClientRect();
        const ib = icon.getBoundingClientRect();
        const kb = key ? key.getBoundingClientRect() : null;
        const ks = key ? getComputedStyle(key) : null;
        const before = getComputedStyle(label, '::before').content;
        const lh = parseFloat(getComputedStyle(label).lineHeight) || lb.height;
        return {
          id: tile.dataset.tool,
          text: tile.textContent,
          ariaLabel: tile.getAttribute('aria-label'),
          title: tile.title,
          short: before && before !== 'none' ? before.replace(/^"|"$/g, '') : null,
          labelTop: lb.top,
          labelBottom: lb.bottom,
          labelLeft: lb.left,
          labelRight: lb.right,
          iconBottom: ib.bottom,
          tileLeft: tb.left,
          tileRight: tb.right,
          tileTop: tb.top,
          lineHeight: lh,
          key: kb ? {
            x: kb.x,
            y: kb.y,
            right: kb.right,
            bottom: kb.bottom,
            color: ks.color,
            fontSize: ks.fontSize,
            opacity: ks.opacity,
            borderTopWidth: ks.borderTopWidth,
            borderRadius: ks.borderTopLeftRadius,
          } : null,
        };
      }),
    };
  });
}

test('the laptop rail shows short one-line names, an icon gap and dark key boxes', async ({ page }) => {
  test.skip(!LAPTOP({ viewport: page.viewportSize() }), 'the laptop rail is the 1366x768 one');
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const facts = await railFacts(page);
  expect(facts.count).toBe(22);
  expect(facts.overflow).toBeLessThanOrEqual(1);
  expect(facts.moreHidden).toBe(true);

  const shorts = Object.fromEntries(facts.tiles.filter((t) => t.short).map((t) => [t.id, t.short]));
  expect(shorts).toEqual({
    'ai-picture': 'ChatGPT',
    'block-stickers': 'Blocks',
    'change-shape': 'Page shape',
    'panel-colour': 'Colour',
    read: 'Read it',
  });

  for (const t of facts.tiles) {
    // One line of words, inside the tile, and the icon does not touch them.
    expect(t.labelBottom - t.labelTop, `${t.id} label is one line`).toBeLessThanOrEqual(t.lineHeight + 1.5);
    expect(t.labelLeft, `${t.id} label stays inside`).toBeGreaterThanOrEqual(t.tileLeft - 0.5);
    expect(t.labelRight, `${t.id} label stays inside`).toBeLessThanOrEqual(t.tileRight + 0.5);
    expect(t.labelTop - t.iconBottom, `${t.id} icon has air above the words`).toBeGreaterThanOrEqual(1.5);
  }

  // Full names stay the tile text, accessible name and tooltip.
  const tile = (id) => facts.tiles.find((t) => t.id === id);
  expect(tile('ai-picture').text).toBe('✨ Make with ChatGPT');
  expect(tile('ai-picture').ariaLabel).toBe('✨ Make with ChatGPT');
  expect(tile('ai-picture').title).toBe('Make with ChatGPT');
  expect(tile('block-stickers').text).toBe('🧊 Block stickers');
  expect(tile('change-shape').title).toBe('Change shape');
  expect(tile('panel-colour').text).toBe('🎨 Panel colour');
  expect(tile('read').title).toBe('Read my comic (Shortcut: R)');

  // Every key badge: about 12 px, the app's ink colour, the same for all,
  // inside a small rounded box at the tile's top right.
  const keyed = facts.tiles.filter((t) => t.key);
  expect(keyed.map((t) => t.id).sort()).toEqual(
    ['bubble', 'caption', 'character', 'draw', 'image', 'layout', 'read', 'sfx', 'sticker'],
  );
  const ink = await page.evaluate(() => getComputedStyle(document.body).color);
  for (const t of keyed) {
    expect(t.key.color, `${t.id} key is ink`).toBe(ink);
    expect(t.key.opacity, `${t.id} key is solid`).toBe('1');
    expect(parseFloat(t.key.fontSize), `${t.id} key is about 12 px`).toBeGreaterThanOrEqual(11);
    expect(parseFloat(t.key.fontSize), `${t.id} key is about 12 px`).toBeLessThanOrEqual(13);
    expect(parseFloat(t.key.borderTopWidth), `${t.id} key has a box`).toBeGreaterThan(0);
    expect(parseFloat(t.key.borderRadius), `${t.id} key box is rounded`).toBeGreaterThan(0);
    expect(t.key.right, `${t.id} key sits inside the tile`).toBeLessThanOrEqual(t.tileRight);
    expect(t.key.x, `${t.id} key sits at the right`).toBeGreaterThan(t.tileLeft + (t.tileRight - t.tileLeft) / 2);
    expect(t.key.y - t.tileTop, `${t.id} key sits at the top`).toBeLessThanOrEqual(6);
  }
  // The Picture tile's "I" matches the others.
  const colours = new Set(keyed.map((t) => t.key.color));
  expect(colours.size).toBe(1);
});

test('a phone’s ➕ Add sheet keeps the full names', async ({ page }) => {
  test.skip(LAPTOP({ viewport: page.viewportSize() }), 'the laptop has its own rail');
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  const add = page.locator('#mob-add');
  if (await add.isVisible()) await add.click();
  const label = page.locator('#tools button[data-tool="ai-picture"] .tool-label');
  await expect(label).toBeVisible();
  await expect(label).toHaveText('Make with ChatGPT');
  expect(await label.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('none');
  const full = page.locator('#tools button[data-tool="ai-picture"] .tool-full');
  await expect(full).toBeVisible();
});
