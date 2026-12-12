/**
 * Final-check U1: the reader says where the child is and what each button will
 * do, instead of a bare "2 / 3" and a bare "Next ▶".
 *
 * The sample's page 2 is the one to read: a title bar, two pictures and the
 * narration under them, so "panel 1 of 2" and a Next that says "Next panel" and
 * then "Next page" can both be seen there. Laptop only, like the rest of the
 * reader's own checks.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.beforeEach(async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
});

test('Read says where the child is, and Next says what it will do', async ({ page }) => {
  await page.goto('/');
  const read = page.getByRole('button', { name: /Read my comic/ });
  await expect(read).toBeVisible({ timeout: 20000 });
  await read.click();

  const reader = page.locator('.export-reader');
  await expect(reader).toBeVisible();
  const counter = reader.locator('.export-reader-count');
  const next = reader.getByRole('button', { name: /^Next (page|panel) ▶$/ });
  const switchBtn = reader.locator('.export-reader-bar [data-reading]');

  // The sample opens on its cover, read whole: no panel to speak of yet.
  await expect(counter).toHaveText(/^Page 1 \/ \d+$/);
  await expect(next).toHaveText('Next page ▶');
  // The switch says what pressing it will do, not which one is on.
  await expect(switchBtn).toHaveText('Panel by panel');
  await expect(switchBtn).toHaveAttribute('data-reading', 'whole');

  // Page 2: a title bar, two pictures, the narration.
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ \d+$/);

  // Panel by panel: the counter names the picture, and Next names its next act.
  await switchBtn.click();
  await expect(switchBtn).toHaveText('Whole page');
  await expect(switchBtn).toHaveAttribute('data-reading', 'panels');
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 1 of 2$/);
  await expect(next).toHaveText('Next panel ▶');

  // One more picture to uncover, and the counter follows it.
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 1 of 2$/);
  await expect(next).toHaveText('Next panel ▶');

  // The last picture: nothing left to uncover, so Next leaves the page.
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 2 of 2$/);
  await expect(next).toHaveText('Next page ▶');

  // Last stop on this page is the narration; then the page turns, whole again.
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 2 of 2$/);
  await next.click();
  await expect(counter).toHaveText(/^Page 3 \/ \d+$/);
  await expect(switchBtn).toHaveText('Panel by panel');

  // The last page has nowhere left to go.
  await expect(next).toBeDisabled();
});
