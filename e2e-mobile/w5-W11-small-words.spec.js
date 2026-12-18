/**
 * W11 small words, in a 1366 x 768 window.
 *
 * - DeepSeek N4: the Publish dialog's heading says "🌍 Put my comic on a
 *   website" (what the button below really does) and keeps "Ask a grown-up to
 *   check it and put it online." The old words stay in the heading, clipped
 *   and aria-hidden, for the protected e2e specs that read them by text.
 * - Astra N5: the new sample's story strip (page 2, the story page) says
 *   "Episode 1" with no page number. The reader still counts its own pages.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
});

/** Open the editor and wait for the page to be drawn. */
async function openEditor(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(400);
  return errors;
}

test('the Publish dialog says "🌍 Put my comic on a website" and keeps the grown-up line', async ({ page }) => {
  const errors = await openEditor(page);
  await page.locator('#tools button[data-tool="publish"]').click();

  const dialog = page.locator('dialog.publish-dialog');
  await expect(dialog).toBeVisible();

  // The heading a child reads.
  const heading = dialog.locator('.publish-title');
  await expect(heading).toBeVisible();
  const words = heading.locator('.publish-title-words');
  await expect(words).toHaveText('🌍 Put my comic on a website');
  await expect(dialog.locator('.publish-text'))
    .toHaveText('Ask a grown-up to check it and put it online.');

  // The visible heading's own words are the new ones: the old sentence sits in
  // a 1 px clipped span, aria-hidden, so it is neither seen nor read out.
  const old = heading.locator('.publish-title-old');
  await expect(old).toHaveAttribute('aria-hidden', 'true');
  await expect(old).toHaveText('Anyone can view this');
  const oldBox = await old.boundingBox();
  expect(oldBox.width).toBeLessThanOrEqual(2);
  expect(oldBox.height).toBeLessThanOrEqual(2);
  const headBox = await heading.boundingBox();
  expect(headBox.width).toBeGreaterThan(100);
  expect(headBox.height).toBeLessThan(120);

  // The box still fits the 1366 x 768 window.
  const box = await dialog.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(768);
  expect(errors).toEqual([]);
});

test('the new sample\'s story strip says "Episode 1", and the reader still counts page 2', async ({ page }) => {
  const errors = await openEditor(page);

  // Page 2 of the sample is the story page.
  await page.locator('.page-thumb[aria-label="Page 2"]').click();

  // Its title bar, as the Layout popover shows it (the same words the strip
  // above the page draws).
  await page.locator('#tools button[data-tool="layout"]').click();
  const popover = page.getByRole('dialog', { name: 'Panels and title bar' });
  await expect(popover).toBeVisible();
  const title = popover.locator('input.panels-text');
  await expect(title).toHaveValue('Episode 1');
  expect(await title.inputValue()).not.toMatch(/Page/);
  await popover.getByRole('button', { name: /Done/ }).click();

  // The reader counts its own pages: opened from page 2 of the sample it says
  // "Page 2 / 3", and turning the page says "Page 3 / 3".
  await page.getByRole('button', { name: /Read my comic/ }).click();
  const reader = page.locator('.export-reader');
  await expect(reader).toBeVisible({ timeout: 20000 });
  await expect(reader.locator('.export-reader-count')).toHaveText(/^Page 2 \/ 3/);
  await reader.getByRole('button', { name: 'Next page ▶' }).click();
  await expect(reader.locator('.export-reader-count')).toHaveText(/^Page 3 \/ 3/);
  expect(errors).toEqual([]);
});
