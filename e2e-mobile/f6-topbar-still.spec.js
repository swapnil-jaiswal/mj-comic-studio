/**
 * Piece F6 in a 1366 x 768 window: nothing in the top bar moves.
 *
 * ✏️ Edit words always keeps its place in the row: with nothing to edit it is
 * greyed out with a tooltip saying what to pick first. The Saved line keeps one
 * fixed room. Choosing a thing, or the save state changing, therefore moves no
 * button: My comics, Open file, Save a copy and the rest stay exactly where
 * they were.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
const NO_WORDS = 'Choose a bubble or caption first';
const BAR_IDS = ['saved', 'my-comics', 'open-file', 'save-file', 'edit-words', 'zoom-fit', 'undo', 'redo'];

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

/**
 * Where every top-bar button sits, and the brand's shape, in whole pixels.
 * The Saved line is the one thing whose own words appear and disappear, so for
 * it only its place and fixed room are compared; the buttons are compared whole.
 */
async function places(page) {
  return page.evaluate((ids) => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
    };
    const out = {};
    for (const id of ids) {
      const el = document.getElementById(id);
      if (id === 'saved') {
        const r = el.getBoundingClientRect();
        out[id] = [Math.round(r.left), Math.round(r.width)];
      } else {
        out[id] = box(el);
      }
    }
    out.brand = box(document.querySelector('.brand'));
    out.bar = box(document.querySelector('.topbar'));
    return out;
  }, BAR_IDS);
}

test('choosing a bubble and saving leave every top-bar button where it was', async ({ page }) => {
  await openEditor(page);
  const edit = page.locator('#edit-words');

  // At rest: still in the row, greyed and disabled, with its tooltip.
  await expect(edit).toBeVisible();
  await expect(edit).toBeDisabled();
  await expect(edit).toHaveAttribute('title', NO_WORDS);
  await expect(edit).toHaveText('✏️ Edit words');
  const rest = await places(page);

  // Add a bubble: it lands chosen, so Edit words comes alive.
  await page.locator('.page-add').click();
  await expect(page.locator('.page-thumb')).toHaveCount(4);
  await page.keyboard.press('b');
  await expect(edit).toBeEnabled();
  await expect(edit).not.toHaveAttribute('title', NO_WORDS);
  expect(await places(page)).toEqual(rest);

  // The save state changes "Saving…" -> "Saved ✓": still nothing moves.
  await expect(page.locator('#saved')).toHaveText('Saved ✓', { timeout: 15000 });
  expect(await places(page)).toEqual(rest);

  // Nothing chosen again: the button is greyed, not gone, and the row is still.
  await page.keyboard.press('Escape');
  await expect(edit).toBeDisabled();
  await expect(edit).toHaveAttribute('title', NO_WORDS);
  expect(await places(page)).toEqual(rest);

  // The words editor opens only once something with words is chosen.
  await edit.click({ force: true });
  await expect(page.locator('#words-dialog')).toBeHidden();
});

test('choosing a caption turns Edit words on, opens its words, and moves nothing', async ({ page }) => {
  await openEditor(page);
  const edit = page.locator('#edit-words');
  const rest = await places(page);

  await page.locator('#tools button[data-tool="caption"]').click();
  await expect(page.locator('.captions-style')).toBeVisible();
  await page.getByRole('button', { name: 'Meanwhile' }).click();
  await expect(edit).toBeEnabled();
  expect(await places(page)).toEqual(rest);

  await edit.click();
  const dialog = page.locator('#words-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('textarea')).toHaveValue(/Meanwhile/);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(await places(page)).toEqual(rest);
});

test('the Saved line keeps one room while its words change', async ({ page }) => {
  await openEditor(page);
  const saved = page.locator('#saved');
  const box = async () => saved.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.width)];
  });

  // The first change puts "Saved ✓" up and fixes the line's place and room.
  await page.locator('.page-add').click();
  await expect(page.locator('.page-thumb')).toHaveCount(4);
  await expect(saved).toHaveText('Saved ✓', { timeout: 15000 });
  const done = await box();

  // Another change turns it into "Saving…" and back: same place, same room.
  await page.locator('.page-add').click();
  await expect(page.locator('.page-thumb')).toHaveCount(5);
  await expect(saved).toHaveText('Saving…');
  expect(await box()).toEqual(done);
  await expect(saved).toHaveText('Saved ✓', { timeout: 15000 });
  expect(await box()).toEqual(done);
  expect(done[1]).toBeGreaterThan(60);
});
