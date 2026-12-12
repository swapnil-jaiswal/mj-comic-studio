/**
 * A small picture of page 1 and "4 pages" on each row of 📚 My comics (plan C6,
 * wave 2 piece R4).
 *
 * The picture is real here: the app's own renderPageImage draws page 1 into a
 * tiny JPEG after the comic is saved, the store keeps it beside the comic, and
 * the row shows it at a readable size. The unit tests (test/save/
 * comic-pictures.test.js) cover the store itself — what is carried forward, what
 * the picture is never inside — because a browser cannot look at the inside of a
 * .comic file.
 *
 * The laptop is the screen the rows were asked for; a phone's rows are the same
 * code in the same dialog, so the first check runs on every project.
 */
import { test, expect } from '@playwright/test';

const isPhone = (page) => {
  const size = page.viewportSize();
  return Boolean(size && (size.width <= 700 || size.height <= 500));
};

/** The picture is 160 px on its long side at most (plan C6). */
const LONG_SIDE = 160;

async function ready(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
}

/** Open "📚 My comics" from wherever this screen keeps it. */
async function openMyComics(page) {
  if (isPhone(page)) {
    const size = page.viewportSize();
    if (size.width <= size.height) await page.locator('#top-more').click();
    else await page.locator('#mobile-bar #mob-more').click();
    await expect(page.locator('#more-sheet')).toBeVisible();
    await page.locator('#more-sheet #my-comics').click();
  } else {
    await page.locator('#my-comics').click();
  }
  await expect(page.locator('#comics-dialog')).toBeVisible();
}

/** Start a new comic under this name, and come back to the page. */
async function startComic(page, name) {
  await openMyComics(page);
  await page.locator('#new-comic-name').fill(name);
  await page.locator('#comics-dialog [data-new]').click();
  await expect(page.locator('#comics-dialog')).toBeHidden();
  // A phone's sheet needs putting away as well.
  await page.keyboard.press('Escape');
  await expect(page.locator('#saved')).toHaveText('Saved ✓', { timeout: 15000 });
}

/** The row whose words include `name`. */
const rowFor = (page, name) => page.locator('#comics-dialog .comic-row', { hasText: name });

test('a saved comic\'s row shows "1 page" and its own page-1 picture', async ({ page }) => {
  await ready(page);
  await startComic(page, 'Space Cats');

  await openMyComics(page);
  const row = rowFor(page, 'Space Cats').first();
  await expect(row).toBeVisible();

  // The count is there at once, in its own element, and the row's own words are
  // exactly what they always were.
  await expect(row.locator('.comic-pages')).toHaveText('1 page');
  await expect(row.locator('.comic-now')).toHaveText('📖 Space Cats · open now');

  // The picture is a small JPEG of page 1, drawn by the app itself. It is made
  // AFTER the save, one at a time, so this waits for it rather than expecting it
  // in the same breath as the row.
  const picture = row.locator('.comic-pic img');
  await expect(picture).toBeVisible({ timeout: 15000 });
  const drawn = await picture.evaluate((img) => ({
    src: img.getAttribute('src') || '',
    alt: img.getAttribute('alt'),
    naturalWidth: img.naturalWidth,
    naturalHeight: img.naturalHeight,
    complete: img.complete,
  }));
  expect(drawn.complete).toBe(true);
  expect(drawn.src.startsWith('data:image/jpeg')).toBe(true);
  // alt="" on purpose: the comic's name is right beside it.
  expect(drawn.alt).toBe('');
  // A small picture, but a whole page: 160 px on the long side.
  expect(Math.max(drawn.naturalWidth, drawn.naturalHeight)).toBe(LONG_SIDE);
  expect(drawn.naturalWidth).toBeGreaterThan(0);
  expect(drawn.naturalHeight).toBeGreaterThan(0);
});

test('the row says "4 pages" for a comic of four pages, and the box keeps its room', async ({ page }) => {
  test.skip(isPhone(page), 'the phone tray adds pages another way; the rows are the same rows');
  await ready(page);
  await startComic(page, 'Space Cats');

  // Three more pages, the way a child adds them, and wait for the auto-save.
  for (let i = 0; i < 3; i += 1) await page.locator('.page-add').click();
  await expect(page.locator('.page-thumb')).toHaveCount(4);
  await expect(page.locator('#saved')).toHaveText('Saved ✓', { timeout: 15000 });

  await openMyComics(page);
  const row = rowFor(page, 'Space Cats').first();
  await expect(row.locator('.comic-pages')).toHaveText('4 pages');
  // The picture is still page 1.
  await expect(row.locator('.comic-pic img')).toBeVisible({ timeout: 15000 });

  // Every row keeps the room for its picture, whether or not it has one yet: the
  // box is the same size either way, so the rows cannot jump.
  const boxes = await page.locator('#comics-dialog .comic-row .comic-pic').evaluateAll((slots) => slots.map((slot) => {
    const r = slot.getBoundingClientRect();
    return { width: Math.round(r.width), height: Math.round(r.height), children: slot.children.length };
  }));
  expect(boxes.length).toBeGreaterThan(0);
  for (const box of boxes) {
    expect(box.children).toBe(1);
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
  }
  // The comic that was saved at start-up is in the list too, with its own
  // picture: every saved comic gets one, not only the one being drawn on.
  const others = page.locator('#comics-dialog .comic-row:not(:has(.comic-now))');
  expect(await others.count()).toBeGreaterThan(0);
  await expect(others.first().locator('.comic-pic img')).toBeVisible({ timeout: 20000 });
});
