/**
 * Wave 2, piece R6: the storyboard's three new helpers, pressed the way a child
 * presses them in the 1366x768 laptop window.
 *
 * C9 "🎲 Give me an idea" puts a story starter in the next empty panel and
 * never writes over the child's own words. C16 a fifth line of dialogue is
 * never thrown away: the panel offers to move the extra lines into a panel of
 * their own, and the pages are not made while a line would be lost. C22 one
 * button per cast character types "Name: " on a new line of the box used last.
 *
 * The sample comic loads with its own two characters (JJ and Mikey), so the
 * names are on offer without building anyone first.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.beforeEach(async ({ page }, testInfo) => {
  // A laptop window, a mouse and a keyboard: the phone projects never run this.
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
});

/** Open the app with the sample comic on screen and show the storyboard. */
async function openStoryboard(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('#tools button[data-tool="storyboard"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

/** One beat's "What happens?" or "Who says what?" box. */
const beatField = (dialog, beat, which) => dialog.locator('.storyboard-beat').nth(beat)
  .locator('.storyboard-field').nth(which);

test('🎲 Give me an idea fills an empty panel and keeps the child’s own words', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openStoryboard(page);
  // The child writes the first panel themselves.
  await beatField(dialog, 0, 0).fill('JJ finds a map.');
  const idea = dialog.getByRole('button', { name: '🎲 Give me an idea' });
  await expect(idea).toBeVisible();
  await idea.click();

  // Their own words are untouched, and the next empty panel has an idea in it.
  await expect(beatField(dialog, 0, 0)).toHaveValue('JJ finds a map.');
  const first = await beatField(dialog, 1, 0).inputValue();
  expect(first.length).toBeGreaterThan(10);
  // A second press brings a different idea, into the panel after it.
  await idea.click();
  const second = await beatField(dialog, 2, 0).inputValue();
  expect(second).not.toBe(first);
  await expect(beatField(dialog, 1, 0)).toHaveValue(first);

  // The draft keeps them, so a child who closes and comes back finds them.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.locator('#tools button[data-tool="storyboard"]').click();
  await expect(beatField(dialog, 0, 0)).toHaveValue('JJ finds a map.');
  await expect(beatField(dialog, 1, 0)).toHaveValue(first);
  expect(errors).toEqual([]);
});

test('a fifth line of dialogue is offered a panel of its own, never dropped', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openStoryboard(page);
  await beatField(dialog, 0, 0).fill('JJ finds a map.');
  await beatField(dialog, 0, 1).fill('JJ: One\nJJ: Two\nJJ: Three\nJJ: Four\nJJ: Five');

  const move = dialog.locator('.storyboard-beat').first().locator('.storyboard-more-btn');
  await expect(move).toBeVisible();
  await expect(move).toHaveText('✂️ Move extra lines to a new panel');
  // Nothing is made while the fifth line would be lost: the child is told which
  // button keeps it.
  await dialog.getByRole('button', { name: '📄 Make pages' }).click();
  await expect(dialog.locator('.storyboard-msg')).toContainText('Move extra lines to a new panel');
  await expect(dialog).toBeVisible();

  // The press keeps all five: four here, the fifth in the panel right after.
  await move.click();
  await expect(beatField(dialog, 0, 1)).toHaveValue('JJ: One\nJJ: Two\nJJ: Three\nJJ: Four');
  await expect(beatField(dialog, 1, 1)).toHaveValue('JJ: Five');
  await expect(dialog.locator('.storyboard-beat').first().locator('.storyboard-more-btn')).toBeHidden();

  // Now the pages can be made, as one undo step.
  await dialog.getByRole('button', { name: '📄 Make pages' }).click();
  await expect(page.locator('.page-thumb')).toHaveCount(4);
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo storyboard');
  expect(errors).toEqual([]);
});

test('tapping a cast name types "Name: " in the lines box used last', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openStoryboard(page);
  // The sample comic's own two characters, one button each.
  await expect(dialog.locator('.storyboard-cast-btn')).toHaveCount(2);
  await expect(dialog.locator('.storyboard-cast-btn').first()).toHaveText('JJ');

  // The child works in the second panel; the name goes there, not into the first.
  await beatField(dialog, 1, 1).fill('They dig a hole.');
  await dialog.getByRole('button', { name: 'Put Mikey in the words' }).click();
  await expect(beatField(dialog, 1, 1)).toHaveValue('They dig a hole.\nMikey: ');
  await expect(beatField(dialog, 0, 1)).toHaveValue('');

  // The caret is at the end of what the child made, so typing carries on.
  await page.keyboard.type('Treasure!');
  await expect(beatField(dialog, 1, 1)).toHaveValue('They dig a hole.\nMikey: Treasure!');
  // Closed and opened again, every tap is still there.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.locator('#tools button[data-tool="storyboard"]').click();
  await expect(beatField(dialog, 1, 1)).toHaveValue('They dig a hole.\nMikey: Treasure!');
  expect(errors).toEqual([]);
});
