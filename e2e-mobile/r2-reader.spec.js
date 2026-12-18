/**
 * Reader review fixes R2: browser checks through the reader's real buttons.
 *
 * 1. Back that becomes disabled while it holds the keyboard hands focus to Next,
 *    and Enter then ArrowRight keep working on page 1.
 * 2. The crop glides with the page, so the panel being left stays in view.
 * 3. The crop and frame hold the stop's content-safe bounds (a protruding caption).
 * 4. Only the active stop's ▶ Play cartoon targets are shown and tabbable, and
 *    the active one stays wholly inside the crop.
 * 5. Back keeps panel by panel on the page before, all uncovered (a second Back
 *    re-covers its last stop); an uncovered page's Back is disabled.
 * 6. Speech is held open so cancel-before-new-speech is checked, and page 1 is
 *    saved panel by panel so "the page before opens with all panels showing" can fail.
 */
import { test, expect } from '@playwright/test';
import { BRANCH_URL } from './targets.js';
import {
  comicFile, pageOf, caption, flipbookAt, openComic, openReader,
} from './r2-fixtures.js';

const LAPTOP = 'chromium-laptop-1366x768';
const PHONE = 'chromium-pixel-412x915';
const IPHONE = 'webkit-iphone-390x844';
const READABLE = new Set([LAPTOP, PHONE, IPHONE]);
const PHONES = new Set([PHONE, IPHONE]);
const NEXT_WORDS = /^(Next page ▶|Next panel ▶|The end ▶)$/;

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(!READABLE.has(testInfo.project.name), `reader projects only (${testInfo.project.name})`);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* a browser with no storage is not this test's business */ }
  });
});

const TWO_PANELS = [
  { id: 'p1', x: 30, y: 60, w: 1180, h: 500 },
  { id: 'p2', x: 30, y: 600, w: 1180, h: 500 },
];

/** A one-page comic with two panels, saved panel by panel. */
function twoPanels() {
  return comicFile([pageOf({ id: 'page_one', panels: TWO_PANELS })], 'Two panels');
}

/** A caption in each panel, so each stop has words. */
function twoCaptions() {
  const objects = [
    caption('cap_a', TWO_PANELS[0], 'One'),
    caption('cap_b', TWO_PANELS[1], 'Two'),
  ];
  return comicFile([pageOf({ id: 'page_one', panels: TWO_PANELS, objects })], 'Two captions');
}

/** Clip-path inset of an element, as a rectangle in viewport pixels. */
async function clipRectOf(page, selector, scaled) {
  return page.evaluate(({ sel, useScale }) => {
    const el = document.querySelector(sel);
    const r = el.getBoundingClientRect();
    const m = /inset\(([^)]+)\)/.exec(getComputedStyle(el).clipPath);
    if (!m) return { raw: getComputedStyle(el).clipPath, rect: null };
    const parts = m[1].trim().split(/\s+/).map(Number.parseFloat);
    const [top, right = top, bottom = top, left = right] = parts;
    const f = useScale ? r.width / el.offsetWidth : 1;
    return {
      raw: getComputedStyle(el).clipPath,
      rect: {
        left: r.left + left * f,
        top: r.top + top * f,
        right: r.right - right * f,
        bottom: r.bottom - bottom * f,
      },
    };
  }, { sel: selector, useScale: scaled });
}

test('1: Back disabled at the first stop hands focus to Next, and the arrows still work', async ({ page }) => {
  await openComic(page, twoPanels(), 'two-panels.comic');
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const next = reader.locator('.export-reader-bar').getByRole('button', { name: NEXT_WORDS });
  const back = reader.locator('.export-reader-bar').getByRole('button', { name: /^◀ Back$/ });

  // Page 1 opens panel by panel (the page was saved that way), at its first panel.
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 1 of 2$/);
  await expect(back).toBeDisabled();

  // Next uncovers the second panel; Back is now live.
  await next.click();
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 2 of 2$/);
  await expect(back).toBeEnabled();
  await page.waitForTimeout(400);

  // Keyboard: focus Back and press Enter. It covers panel 2 again, and Back is
  // disabled at the first stop: focus must move to Next, not fall to <body>.
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 1 of 2$/);
  await expect(back).toBeDisabled();
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Next panel ▶');

  // ArrowRight still reaches the reader: it uncovers panel 2 again.
  await page.keyboard.press('ArrowRight');
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 2 of 2$/);
  await expect(back).toBeEnabled();
});
