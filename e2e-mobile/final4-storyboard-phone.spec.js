/**
 * The Storyboard on a phone: its fixed rows used to take the whole height and
 * leave the typing boxes a strip a few pixels tall. There the box scrolls as
 * one piece, so both typing boxes open at full size and every button is reached.
 */
import { test, expect } from '@playwright/test';

test('both typing boxes can be used on a phone, and Make pages is reached', async ({ page }, testInfo) => {
  test.skip(!/iphone|pixel|412x915/.test(testInfo.project.name), 'phones only');
  await page.goto('/');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.locator('button[data-tool="storyboard"]').click();
  const dialog = page.locator('.storyboard-dialog');
  await expect(dialog).toBeVisible();
  // How much of an element really shows, once it is scrolled to.
  const shown = async (locator) => {
    await locator.scrollIntoViewIfNeeded();
    return locator.evaluate((node) => {
      const box = node.getBoundingClientRect();
      let top = box.top;
      let bottom = box.bottom;
      for (let up = node.parentElement; up && up !== document.body; up = up.parentElement) {
        if (getComputedStyle(up).overflowY === 'visible') continue;
        const clip = up.getBoundingClientRect();
        top = Math.max(top, clip.top);
        bottom = Math.min(bottom, clip.bottom);
      }
      return Math.round(Math.min(bottom, innerHeight) - Math.max(top, 0));
    });
  };
  const boxes = dialog.locator('textarea');
  expect(await shown(boxes.nth(0))).toBeGreaterThanOrEqual(44);
  expect(await shown(boxes.nth(1))).toBeGreaterThanOrEqual(44);
  await boxes.nth(0).fill('A map!');
  const make = dialog.getByRole('button', { name: /Make pages/ });
  expect(await shown(make)).toBeGreaterThanOrEqual(44);
  await expect(make).toBeEnabled();
});
