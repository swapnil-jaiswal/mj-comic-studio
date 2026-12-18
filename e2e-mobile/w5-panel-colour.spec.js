/**
 * W9 / Fable N4: the Panel colour box ends above the page strip on the laptop.
 *
 * On a 1366 x 768 laptop the box used to run down to about y=694 and cover the
 * top of the page strip (the bottom 7rem of the window). Now "Sky and ground"
 * and "No colour" stand side by side on one row and the grey hint is one short
 * line, so the whole box — every one of the 24 swatches, both choices, Done
 * and the hint — stands clear above the strip without scrolling. On a phone
 * the box keeps its own place (src/ui/mobile-packages.css) and stays inside
 * the screen.
 */
import { test, expect } from '@playwright/test';

/** Open the editor and wait until the page has been drawn. */
async function ready(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(300);
}

/** Open a tool the way the device does: the Add sheet on a phone, the rail on the laptop. */
async function openTool(page, tool) {
  const add = page.locator('#mob-add');
  if (await add.isVisible()) {
    await add.click();
    await expect(page.locator('#add-sheet')).toBeVisible();
  }
  await page.locator(`#tools button[data-tool="${tool}"]`).click();
  await page.waitForTimeout(300);
}

/** The boxes of the popover, its two last choices and the page strip. */
function measure(page) {
  return page.evaluate(() => {
    const box = (node) => {
      const r = node.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    const pop = document.querySelector('.panels-colour-popover');
    const strip = document.querySelector('#pages');
    const more = [...pop.querySelectorAll('.panels-colour-more button')];
    const swatches = [...pop.querySelectorAll('.panels-colour-swatch')];
    const done = [...pop.querySelectorAll('button')].find((b) => /Done/.test(b.textContent));
    const note = pop.querySelector('.panels-colour-note');
    return {
      pop: box(pop),
      strip: box(strip),
      sky: box(more[0]),
      none: box(more[1]),
      swatches: swatches.map(box),
      done: box(done),
      note: note ? { text: note.textContent, ...box(note) } : null,
      scrollHeight: pop.scrollHeight,
      clientHeight: pop.clientHeight,
      scrollWidth: pop.scrollWidth,
      clientWidth: pop.clientWidth,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      phone: document.documentElement.dataset.phone || null,
    };
  });
}

test.describe('laptop 1366x768', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('the Panel colour box ends above the page strip, its last two choices on one row', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await ready(page);
    // A page with three panels — the layout whose buttons fill the first row —
    // so the box is checked at its tallest useful state, not just one panel.
    await page.locator('.page-add').click();
    await openTool(page, 'layout');
    await page.locator('.panels-choice', { hasText: '3️⃣ 3' }).first().click();
    await page.keyboard.press('Escape');

    await openTool(page, 'panel-colour');
    const popover = page.locator('.panels-colour-popover');
    await expect(popover).toBeVisible();
    const m = await measure(page);

    // It is the laptop layout (not a phone's), with the strip along the bottom.
    expect(m.phone).toBeNull();
    expect(m.strip.height).toBeGreaterThan(80);
    // The box ends ABOVE the page strip: no part of it is over the pictures or
    // the strip's buttons.
    expect(m.pop.bottom).toBeLessThanOrEqual(m.strip.top);
    // And everything in it is on screen without scrolling: 24 swatches, the
    // two last choices, Done, and the one-line hint.
    expect(m.scrollHeight).toBeLessThanOrEqual(m.clientHeight + 1);
    expect(m.note.bottom).toBeLessThanOrEqual(m.pop.bottom);
    expect(m.note.height).toBeLessThan(40);

    // "Sky and ground" and "No colour" sit side by side, each on one line.
    expect(Math.abs(m.sky.top - m.none.top)).toBeLessThanOrEqual(1);
    expect(m.none.left).toBeGreaterThanOrEqual(m.sky.right - 1);
    expect(m.sky.height).toBeLessThan(48);
    expect(m.none.height).toBeLessThan(48);
    // Both are finger-sized targets and still say what they did.
    for (const choice of [m.sky, m.none]) {
      expect(choice.height).toBeGreaterThanOrEqual(44);
      expect(choice.width).toBeGreaterThanOrEqual(44);
    }

    // All 24 swatches are still there, six to a row, each 44 px, all above the strip.
    expect(m.swatches).toHaveLength(24);
    const rows = new Set(m.swatches.map((s) => Math.round(s.top)));
    expect(rows.size).toBe(4);
    for (const s of m.swatches) {
      expect(s.width).toBeGreaterThanOrEqual(44);
      expect(s.height).toBeGreaterThanOrEqual(44);
      expect(s.bottom).toBeLessThanOrEqual(m.strip.top);
    }

    // Done is above the strip too, and pressing it closes the box.
    expect(m.done.bottom).toBeLessThanOrEqual(m.strip.top);
    await popover.getByRole('button', { name: /Done/ }).click();
    await expect(popover).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('it still colours a panel and takes the colour away', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await ready(page);
    await page.locator('.page-add').click();
    await openTool(page, 'layout');
    await page.locator('.panels-choice', { hasText: '2️⃣ 2' }).first().click();
    await page.keyboard.press('Escape');
    await openTool(page, 'panel-colour');
    const popover = page.locator('.panels-colour-popover');
    await popover.getByRole('button', { name: /Sky and ground/ }).click();
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo colour panel');
    await popover.getByRole('button', { name: /No colour/ }).click();
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo take colour off panel');
    expect(errors).toEqual([]);
  });
});

test.describe('phone 412x915', () => {
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: false });

  test('the Panel colour box stays inside the screen with its choices reachable', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await ready(page);
    await openTool(page, 'panel-colour');
    await expect(page.locator('.panels-colour-popover')).toBeVisible();
    const m = await measure(page);

    expect(m.phone).toBe('portrait');
    // Inside the screen, nothing cut off, no sideways scrolling.
    expect(m.pop.left).toBeGreaterThanOrEqual(-1);
    expect(m.pop.right).toBeLessThanOrEqual(m.viewport.width + 1);
    expect(m.pop.top).toBeGreaterThanOrEqual(-1);
    expect(m.pop.bottom).toBeLessThanOrEqual(m.viewport.height + 1);
    expect(m.scrollWidth).toBeLessThanOrEqual(m.clientWidth + 1);
    // The two last choices share a row (or wrap cleanly), and every control is
    // a 44 px finger target.
    for (const choice of [m.sky, m.none, m.done]) {
      expect(choice.width).toBeGreaterThanOrEqual(44);
      expect(choice.height).toBeGreaterThanOrEqual(44);
      expect(choice.right).toBeLessThanOrEqual(m.viewport.width + 1);
    }
    // All 24 swatches are there and a finger can hit each one.
    expect(m.swatches).toHaveLength(24);
    for (const s of m.swatches) {
      expect(s.width).toBeGreaterThanOrEqual(44);
      expect(s.height).toBeGreaterThanOrEqual(44);
    }
    // Pressing one colours the page and nothing is logged as broken.
    await page.locator('.panels-colour-popover').getByRole('button', { name: /Sky and ground/ }).click();
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo colour panel');
    expect(errors).toEqual([]);
  });
});
