/**
 * The words box asks the browser's own offline spell checker (Wave 2, R7 / C14).
 *
 * #words-text is the one box where a child writes the words of a bubble or a
 * caption. It now says spellcheck="true" and lang="en-GB", so the browser
 * underlines a mistake and offers British spellings. A headless browser never
 * paints the red wavy line, so what is checked here is what the page tells the
 * browser: the attributes, the live DOM properties, and that the language the
 * box really resolves to (it looks up the tree) is en-GB. The box must still
 * work as before: typing, Save, one Undo step.
 */
import { test, expect } from '@playwright/test';
import { openTool } from './joined.js';

/** Open the words box of the selected bubble or caption, the way a child does. */
async function openWords(page) {
  await page.locator('#edit-words').dispatchEvent('click');
  const dialog = page.locator('#words-dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

/** What the browser itself will use for the box. */
async function spellState(box) {
  return box.evaluate((el) => ({
    attribute: el.getAttribute('spellcheck'),
    property: el.spellcheck,
    lang: el.getAttribute('lang'),
    // The language the box resolves to, whatever it inherits.
    language: el.closest('[lang]').getAttribute('lang'),
  }));
}

test('a bubble\'s words box is spell-checked in British English, and still saves', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });

  // A new bubble, through the real shortcut, selected.
  await page.keyboard.press('b');
  await expect(page.locator('.bubbles-pop')).toBeVisible();

  const dialog = await openWords(page);
  const box = dialog.locator('#words-text');
  expect(await spellState(box)).toEqual({
    attribute: 'true', property: true, lang: 'en-GB', language: 'en-GB',
  });

  // Typing and Save work exactly as before, with one Undo step.
  await box.fill('Colour the sky, colourful!');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo edit words');

  // The box keeps the checking when it is opened again.
  const again = await openWords(page);
  await expect(again.locator('#words-text')).toHaveValue('Colour the sky, colourful!');
  expect((await spellState(again.locator('#words-text'))).property).toBe(true);
  await again.getByRole('button', { name: 'Cancel' }).click();
  await expect(again).toBeHidden();

  expect(errors, errors.join(' | ')).toEqual([]);
});

test('a caption\'s words box is the same checked box', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await openTool(page, 'caption');
  await page.getByRole('button', { name: 'Meanwhile' }).click();

  const dialog = await openWords(page);
  await expect(dialog.locator('#words-text')).toHaveValue('Meanwhile...');
  expect(await spellState(dialog.locator('#words-text'))).toEqual({
    attribute: 'true', property: true, lang: 'en-GB', language: 'en-GB',
  });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(errors, errors.join(' | ')).toEqual([]);
});

test('the other dialogs keep the browser default: only the words box was asked', async ({ page }) => {
  await page.goto('./');
  // Nothing else in the page's own markup is switched on or off by this piece.
  const others = await page.evaluate(() => [...document.querySelectorAll('[spellcheck]')]
    .map((el) => el.id || el.tagName));
  expect(others).toEqual(['words-text']);
});
