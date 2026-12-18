/**
 * Wave 5, piece W12: the words in the 📄 Save PDF box (C5, words only).
 *
 * A child sees "📄 A book (PDF)" at the top of the box, its page picker is
 * called "Which pages?" instead of "Choose pages", and its close control is a
 * plain 44 px "✖ Close" button that keeps "Close" as the name a screen reader
 * reads (and any test that knows the old word still finds). Paper size, the
 * page picker and Save as Word must still work exactly as before.
 *
 * Run on the laptop and on a phone: the same box opens from the rail or from
 * the phone's Add grid, and on both it must fit and its buttons must be 44 px.
 */
import { test, expect } from '@playwright/test';
import { openTool } from './joined.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* a browser with no storage is not this test's business */ }
  });
});

test('the Save PDF box says "📄 A book (PDF)", "Which pages?" and "✖ Close"', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await openTool(page, 'export-pdf');
  const box = page.locator('dialog.pdf-dialog');
  await expect(box).toBeVisible();

  // The heading a child reads, and not the old one.
  await expect(box.locator('.pdf-dialog-title')).toHaveText('📄 A book (PDF)');
  await expect(box.getByRole('heading', { name: '📄 A book (PDF)' })).toBeVisible();

  // Paper size and the main button are exactly as before.
  await expect(box.getByRole('button', { name: 'A4' })).toBeVisible();
  await expect(box.getByRole('button', { name: 'Letter' })).toBeVisible();
  await expect(box.getByRole('button', { name: '📄 Make PDF' })).toBeVisible();

  // "Choose pages" is now "Which pages?", and still opens the same picker.
  const door = box.getByRole('button', { name: 'Which pages?' });
  await expect(door).toBeVisible();
  await expect(box.getByRole('button', { name: 'Choose pages' })).toHaveCount(0);
  await expect(door).toHaveAttribute('aria-expanded', 'false');
  await expect(box.locator('.pdf-choose')).toBeHidden();
  await door.click();
  await expect(door).toHaveAttribute('aria-expanded', 'true');
  await expect(box.locator('.pdf-choose')).toBeVisible();
  await expect(box.locator('.pdf-choose-tick').first()).toBeVisible();
  await expect(box.locator('.pdf-choose-all')).toBeVisible();
  await expect(box.locator('.pdf-choose-none')).toBeVisible();

  // The close control: a plain 44 px button that reads "✖ Close", still named
  // "Close" so the old word keeps working for a screen reader and for tests.
  // ("📝 Save as Word" shares the .pdf-close class, so pick it by its name.)
  const close = box.getByRole('button', { name: 'Close', exact: true });
  await expect(close).toHaveText('✖ Close');
  await expect(close).toBeVisible();
  await expect(close).toHaveAttribute('aria-label', 'Close');
  expect(await close.getAttribute('class')).toBe('pdf-close');
  const target = await close.boundingBox();
  expect(target.width).toBeGreaterThanOrEqual(44);
  expect(target.height).toBeGreaterThanOrEqual(44);

  // The box fits the screen (no button pushed off the bottom).
  const viewport = page.viewportSize();
  const shown = await box.boundingBox();
  expect(shown.x).toBeGreaterThanOrEqual(0);
  expect(shown.y).toBeGreaterThanOrEqual(0);
  expect(shown.x + shown.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(shown.y + shown.height).toBeLessThanOrEqual(viewport.height + 1);

  // Pressing it shuts the box, as it always did.
  await close.click();
  await expect(box).toHaveCount(0);
  expect(errors).toEqual([]);
});
