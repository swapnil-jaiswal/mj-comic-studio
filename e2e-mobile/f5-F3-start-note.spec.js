/**
 * F3 (final fixes): the sample note's "✨ Start my own comic" button.
 *
 * The yellow note on the sample comic ("This is a sample comic. Change
 * anything, or start your own.") carries a button under its words. A press
 * opens the existing 📚 My comics new-comic form (its shape cards and its name
 * field) with the list filled in, exactly as if the child had pressed 📚 My
 * comics; × still puts the note away for good. The laptop's test checks the
 * whole way into a new Wide comic; the phone test checks the note fits and the
 * button opens the same form on a phone's screen. Phone projects only for the
 * second test, laptop project only for the first.
 */
/* global localStorage */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

/** A first visit's sample note, on a device that may already have seen it. */
async function forgetNote(page) {
  await page.addInitScript(() => {
    try {
      localStorage.removeItem('comic-studio.sample-note-seen');
      localStorage.setItem('comic-studio.install-note-seen', '1');
    } catch { /* private browsing */ }
  });
}

/** Wait for the sample comic, as the app opens it on a first visit. */
async function openSample(page) {
  await page.goto('/');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  const note = page.locator('[data-shell-note]');
  await expect(note).toBeVisible();
  return note;
}

test.describe('the laptop', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== LAPTOP_PROJECT, `laptop window only (${testInfo.project.name})`);
    await forgetNote(page);
  });

  test('the note offers ✨ Start my own comic below its words, and it opens My comics', async ({ page }) => {
    const note = await openSample(page);
    await expect(note).toContainText('This is a sample comic. Change anything, or start your own.');
    const start = note.getByRole('button', { name: '✨ Start my own comic' });
    await expect(start).toBeVisible();

    // Its target is 44 px or bigger, and it sits under the words, inside the note.
    const spot = await note.evaluate((el) => {
      const box = (n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right }; };
      const words = el.querySelector('p');
      const button = el.querySelector('[data-shell-note-start]');
      return { note: box(el), words: box(words), button: box(button) };
    });
    expect(spot.button.h).toBeGreaterThanOrEqual(44);
    expect(spot.button.w).toBeGreaterThanOrEqual(44);
    expect(spot.button.y).toBeGreaterThanOrEqual(spot.words.bottom - 1);
    expect(spot.button.right).toBeLessThanOrEqual(spot.note.right + 1);
    expect(spot.button.bottom).toBeLessThanOrEqual(spot.note.bottom + 1);

    // The words still let a click through to the page (the note takes no clicks);
    // the button takes its own.
    const through = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return !(el && el.closest('[data-shell-note]'));
    }, [spot.words.x + 6, spot.words.y + 6]);
    expect(through).toBe(true);
    const onButton = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return Boolean(el && el.closest('[data-shell-note-start]'));
    }, [spot.button.x + spot.button.w / 2, spot.button.y + spot.button.h / 2]);
    expect(onButton).toBe(true);

    // A press opens 📚 My comics' own new-comic form: the shape cards, the
    // name field, focused, ready to type.
    await start.click();
    const dialog = page.locator('#comics-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#new-comic-name')).toBeFocused();
    await expect(dialog.locator('.choose-card').first()).toBeVisible();

    // The child names it, picks Wide and starts it, as they would from My comics.
    await page.locator('#new-comic-name').fill('My rocket story');
    await dialog.locator('.choose-card[data-shape="wide"]').click();
    await dialog.locator('[data-new]').click();
    await expect(dialog).toBeHidden();
    // The sample note is gone: this is the child's own comic now, one Wide page.
    await expect(note).toBeHidden();
    await expect.poll(async () => {
      const box = await page.locator('#stage canvas.lower-canvas').boundingBox();
      return box ? Math.round((box.height / box.width) * 100) : 0;
    }).toBe(56);
  });

  test('× still puts the note away, button and all', async ({ page }) => {
    const note = await openSample(page);
    await note.getByRole('button', { name: 'Hide this note' }).click();
    await expect(note).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('comic-studio.sample-note-seen'))).toBe('1');
  });
});

test.describe('a phone', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === LAPTOP_PROJECT, 'a phone (or tablet) screen only');
    await forgetNote(page);
  });

  test('the note and its button fit the phone, and the button opens the same form', async ({ page }) => {
    const note = await openSample(page);
    const start = note.getByRole('button', { name: '✨ Start my own comic' });
    await expect(start).toBeVisible();
    const view = page.viewportSize();
    const spot = await note.evaluate((el) => {
      const box = (n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right }; };
      return { note: box(el), words: box(el.querySelector('p')), button: box(el.querySelector('[data-shell-note-start]')) };
    });
    // Whole on screen, the button under the words, and a 44 px target.
    expect(spot.note.x).toBeGreaterThanOrEqual(-0.5);
    expect(spot.note.right).toBeLessThanOrEqual(view.width + 0.5);
    expect(spot.button.h).toBeGreaterThanOrEqual(44);
    expect(spot.button.w).toBeGreaterThanOrEqual(44);
    expect(spot.button.y).toBeGreaterThanOrEqual(spot.words.bottom - 1);
    expect(spot.button.x).toBeGreaterThanOrEqual(-0.5);
    expect(spot.button.right).toBeLessThanOrEqual(view.width + 0.5);

    await start.tap();
    await expect(page.locator('#comics-dialog')).toBeVisible();
    await expect(page.locator('#new-comic-name')).toBeVisible();
    await expect(page.locator('#comics-dialog .choose-card').first()).toBeVisible();
  });
});
