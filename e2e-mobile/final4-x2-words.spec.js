/**
 * Final-check round 4, piece X2, in a 1366 x 768 window.
 *
 * - The character picker says "Pick a character to add it." at the top, and the
 *   comic's own characters sit under an "In this comic" heading that looks
 *   exactly like "Ready-made" and stands above them. The dialog keeps the
 *   accessible name "Add a character", which the older specs look it up by.
 * - The New comic form in "📚 My comics" says what each shape is like ("like a
 *   book", "like a film", "like a photo") instead of the page's pixels, and its
 *   top button reads "◀ Back to my comics" and still closes the box.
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
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(400);
}

test('the picker names the comic\'s own characters under its own heading', async ({ page }) => {
  await openEditor(page);
  await page.locator('#tools button[data-tool="character"]').click();

  const picker = page.getByRole('dialog', { name: 'Add a character' });
  await expect(picker).toBeVisible();

  // The words at the top of the panel, and the dialog name left alone.
  await expect(picker.locator('.characters-head')).toContainText('Pick a character to add it.');
  await expect(picker.locator('.characters-head')).not.toContainText('Add a character');

  // Two headings, the comic's own first.
  const inThisComic = picker.getByRole('heading', { name: 'In this comic' });
  const readyHeading = picker.getByRole('heading', { name: 'Ready-made' });
  await expect(inThisComic).toBeVisible();
  await expect(readyHeading).toBeVisible();

  // The same look: same size, weight, colour and family.
  const look = (locator) => locator.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.fontFamily, s.fontSize, s.fontWeight, s.color, s.letterSpacing].join('|');
  });
  expect(await look(inThisComic)).toBe(await look(readyHeading));

  // Above the comic's own cards, and above "Ready-made".
  const ownCard = picker.getByRole('button', { name: '🧍 JJ' }).first();
  const own = await ownCard.boundingBox();
  const inBox = await inThisComic.boundingBox();
  const readyBox = await readyHeading.boundingBox();
  expect(inBox.y).toBeLessThan(own.y);
  expect(inBox.y).toBeLessThan(readyBox.y);

  // The instruction line is still one line at this width (not cut off).
  const head = picker.locator('.characters-head');
  const headBox = await head.boundingBox();
  const headOverflow = await head.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(headOverflow).toBeLessThanOrEqual(1);
  expect(headBox.width).toBeGreaterThan(200);
});

test('the New comic form speaks a child\'s words, and Back goes back', async ({ page }) => {
  await openEditor(page);
  await page.locator('#my-comics').click();

  const dialog = page.locator('#comics-dialog');
  await expect(dialog).toBeVisible();

  // The three cards: the shape's name, then what it is like.
  const sizes = await dialog.locator('.choose-card-size').allTextContents();
  expect(sizes).toEqual(['like a book', 'like a film', 'like a photo']);
  await expect(dialog.locator('.choose-cards')).not.toContainText('1240');
  await expect(dialog.locator('.choose-cards')).not.toContainText('1754');

  // The top button says where it goes, and is the same button as before.
  const back = dialog.locator('.choose-cancel');
  await expect(back).toHaveText('◀ Back to my comics');
  const box = await back.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await back.click();
  await expect(dialog).toBeHidden();
});
