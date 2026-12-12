/**
 * The ✨ "A character" form on the laptop (1366 x 768), after the final check 2
 * fixes: the fixed bottom row is only the everyday buttons (Copy and open
 * ChatGPT, My past requests, Back), while the ⭐ row, its chips and the "keep
 * this chat" question belong to the part that scrolls, so Pose and Style are
 * reachable without the bottom of the dialog growing to four rows.
 *
 * Layout and words only: no colour, border, shadow or font is checked here.
 * Laptop only (chromium-laptop-1366x768), like the rest of f2.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
const VIEWPORT = { width: 1366, height: 768 };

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

/** Open ✨ and the character form. */
async function openCharacterForm(page) {
  await page.goto('/');
  await page.getByRole('button', { name: /Make with ChatGPT|✨/ }).first().click();
  await page.getByRole('button', { name: /A character/ }).click();
  await expect(page.locator('dialog.aipic-dialog')).toBeVisible();
}

/** The box of a locator, in the window. */
async function boxOf(locator, label) {
  await expect(locator, label).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, label).toBeTruthy();
  return box;
}

test('the fixed bottom row is only the everyday buttons', async ({ page }) => {
  await openCharacterForm(page);
  const dialog = page.locator('dialog.aipic-dialog');
  const foot = dialog.locator('.aipic-foot');

  // One row, and it is the everyday one.
  await expect(foot.locator('.aipic-actions')).toHaveCount(1);
  await expect(foot.getByRole('link', { name: /Copy and open ChatGPT/ })).toBeVisible();
  await expect(foot.getByRole('button', { name: /My past requests/ })).toBeVisible();
  await expect(foot.getByRole('button', { name: /⬅️ Back/ })).toBeVisible();

  // Nothing that wipes or saves anything is down there with them.
  for (const name of [/Remember this character/, /Use my remembered one/, /Empty the boxes/,
    /Forget my saved character details/]) {
    await expect(foot.getByRole('button', { name })).toHaveCount(0);
  }

  // The footer is one row of buttons tall, not four.
  const footBox = await boxOf(foot, 'the footer');
  const back = await boxOf(foot.getByRole('button', { name: /⬅️ Back/ }), 'Back');
  expect(Math.round(footBox.height), 'the footer is one button row tall')
    .toBeLessThanOrEqual(Math.round(back.height) + 40);
  expect(Math.round(footBox.y + footBox.height)).toBeLessThanOrEqual(VIEWPORT.height);

  // Pose and Style are on the screen with the form open: they used to be pushed away.
  await expect(dialog.getByRole('combobox', { name: /pose/i })).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: /style/i })).toBeVisible();
});

test('the ⭐ row sits in the scrolling form, under the heading, Forget last', async ({ page }) => {
  await openCharacterForm(page);
  const dialog = page.locator('dialog.aipic-dialog');
  const body = dialog.locator('.aipic-body');
  const row = body.locator('.aipic-start');

  await expect(row).toHaveCount(1);
  await expect(row.getByRole('button', { name: '⭐ Remember this character' })).toBeVisible();
  await expect(row.getByRole('button', { name: '🧹 Empty the boxes' })).toBeVisible();

  // Directly under the "🧑 A character" heading, above the first question.
  const heading = await boxOf(dialog.getByText('🧑 A character'), 'the heading');
  const rowBox = await boxOf(row, 'the ⭐ row');
  const who = await boxOf(dialog.getByRole('textbox', { name: /Who is it/ }), 'Who is it?');
  expect(Math.round(rowBox.y), 'the row starts at or below the heading')
    .toBeGreaterThanOrEqual(Math.round(heading.y + heading.height));
  expect(Math.round(rowBox.y + rowBox.height), 'the row ends above "Who is it?"')
    .toBeLessThanOrEqual(Math.round(who.y));

  // Forget is the very last thing in the scrolling part, below every field.
  const forget = body.getByRole('button', { name: 'Forget my saved character details' });
  await expect(forget).toHaveCount(1);
  const forgetBox = await boxOf(forget, 'Forget');
  const style = await boxOf(dialog.getByRole('combobox', { name: /style/i }), 'Style');
  expect(Math.round(forgetBox.y), 'Forget is below the form')
    .toBeGreaterThanOrEqual(Math.round(style.y + style.height));
});
