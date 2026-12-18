/**
 * W10 (Astra N2): the sample note steps out of the way while a tool's panel
 * would cover it (hidden while it is open, back after; never marked as put
 * away), and on a phone it sits above the page, not over its top edge.
 *
 * The laptop tests use chromium-laptop-1366x768; the phone test uses
 * chromium-pixel-412x915 (drawn at 390x844, the phone size the finding names).
 */
/* global localStorage */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
const PHONE_PROJECT = 'chromium-pixel-412x915';

/** A first visit's sample note, on a device that may already have seen it. */
async function forgetNote(page) {
  await page.addInitScript(() => {
    try {
      localStorage.removeItem('comic-studio.sample-note-seen');
      localStorage.setItem('comic-studio.install-note-seen', '1');
    } catch { /* private browsing */ }
  });
}

/** Wait for the sample comic and its note, as the app opens them on a first visit. */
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

  test('the note hides while a tool panel covers it, and comes back after', async ({ page }) => {
    const note = await openSample(page);

    // The Panel colour panel opens over the note's corner.
    await page.locator('#tools button[data-tool="panel-colour"]').click();
    const popover = page.locator('.panels-colour-popover');
    await expect(popover).toBeVisible();
    await expect(note).toBeHidden();
    // Hidden, but not put away for good.
    expect(await page.evaluate(() => localStorage.getItem('comic-studio.sample-note-seen'))).toBeNull();

    await page.keyboard.press('Escape');
    await expect(popover).toBeHidden();
    await expect(note).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('comic-studio.sample-note-seen'))).toBeNull();
  });

  test('the message line is not a tool panel; focus moves into the tool that really opens', async ({ page }) => {
    const note = await openSample(page);

    // Put the app's own message line over the note's corner and show it.
    await page.evaluate(() => {
      const status = document.getElementById('status');
      status.style.left = '170px';
      status.style.top = '60px';
      status.style.right = 'auto';
      status.style.bottom = 'auto';
      status.style.maxWidth = '380px';
      document.dispatchEvent(new CustomEvent('app-message', {
        detail: { message: 'Your comic could not be saved in this browser. Please use "Save file" now.', sticky: true },
      }));
    });
    const status = page.locator('#status');
    await expect(status).toBeVisible();
    // The message line is not one of the tool panels: the note stays on show.
    await expect(note).toBeVisible();
    await expect(note).not.toHaveClass(/is-away/);
    await status.getByRole('button', { name: 'Hide this message' }).click();
    await expect(status).toBeHidden();
    await expect(note).toBeVisible();

    // Focus sits on the note's own button, then a real tool panel opens over
    // it (a scripted press, so focus does not jump to the rail first).
    const start = note.getByRole('button', { name: '✨ Make my own comic' });
    await start.focus();
    expect(await page.evaluate(() => document.activeElement && document.activeElement.dataset.shellNoteStart !== undefined)).toBe(true);
    await page.evaluate(() => {
      const tool = document.querySelector('#tools button[data-tool="panel-colour"]');
      if (tool) tool.click();
    });
    const popover = page.locator('.panels-colour-popover');
    await expect(popover).toBeVisible();
    await expect(note).toBeHidden();
    // Focus moved into the panel that opened, never left on the hidden button.
    expect(await page.evaluate(() => {
      const panel = document.querySelector('.panels-colour-popover');
      return Boolean(panel && document.activeElement && panel.contains(document.activeElement));
    }), 'focus lands in the tool panel').toBe(true);
    expect(await page.evaluate(() => document.activeElement && document.activeElement.dataset.shellNoteStart !== undefined)).toBe(false);
  });

  test('the note hides while the This thing dock covers it, and comes back after', async ({ page }) => {
    const note = await openSample(page);

    // The Story text panel sits on the right, so the dock takes the left side,
    // over the note's corner, when the sample caption is chosen.
    await page.locator('#tools button[data-tool="story"]').click();
    await expect(page.locator('.captions-panel')).toBeVisible();
    const canvas = page.locator('#stage canvas.upper-canvas');
    const box = await canvas.boundingBox();
    if (!box) throw new Error('the page canvas is not on screen');
    await page.mouse.click(box.x + box.width * (600 / 1240), box.y + box.height * (1530 / 1754));
    await expect(page.locator('.dock')).toBeVisible();
    await expect(note).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('comic-studio.sample-note-seen'))).toBeNull();

    // Closing the story panel sends the dock back to the right, clear of the note.
    await page.locator('[aria-label="Close story text"]').click();
    await expect(page.locator('.captions-panel')).toBeHidden();
    await expect(note).toBeVisible();
  });
});

test.describe('a phone', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== PHONE_PROJECT, `phone window only (${testInfo.project.name})`);
    // 390x844: the phone size at which the note used to cover the page's top edge.
    await page.setViewportSize({ width: 390, height: 844 });
    await forgetNote(page);
  });

  test('the note sits above the page, not over its top edge', async ({ page }) => {
    const note = await openSample(page);
    const spot = await page.evaluate(() => {
      const box = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, top: r.top, bottom: r.bottom, right: r.right };
      };
      return {
        note: box('[data-shell-note]'),
        canvas: box('#stage canvas.upper-canvas'),
        stage: box('#stage'),
        scrollWidth: document.documentElement.scrollWidth,
        viewWidth: window.innerWidth,
        phone: document.documentElement.dataset.phone || '',
      };
    });
    expect(spot.phone).not.toBe('');
    expect(spot.canvas).not.toBeNull();
    // The whole note is on screen and the page starts below it, with a clear gap.
    expect(spot.note.x).toBeGreaterThanOrEqual(-0.5);
    expect(spot.note.right).toBeLessThanOrEqual(spot.viewWidth + 0.5);
    expect(spot.canvas.top).toBeGreaterThanOrEqual(spot.note.bottom + 8);
    // The page still fits inside the stage, and nothing scrolls sideways.
    expect(spot.canvas.bottom).toBeLessThanOrEqual(spot.stage.bottom + 1);
    expect(spot.scrollWidth).toBeLessThanOrEqual(spot.viewWidth);

    // The note still works: its ✖ puts it away, and the page keeps the room.
    await note.getByRole('button', { name: 'Hide this note' }).tap();
    await expect(note).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('comic-studio.sample-note-seen'))).toBe('1');
  });
});
