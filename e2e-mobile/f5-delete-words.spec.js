/**
 * F5 (delete words) at 1366x768.
 *
 * The "This thing" panel's Delete button names what it will take away
 * ("🗑️ Delete caption", "🗑️ Delete bubble", "🗑️ Delete sound", … and
 * "🗑️ Delete 3 things" for a group) and still fits its tile on one line.
 * The protected e2e checks find it by "🗑️ Delete": its accessible name is its
 * own visible words, which begin with exactly those words.
 *
 * The laptop page strip's delete button names the current page
 * ("🗑️ Delete page 2") and keeps its aria-label / title "Delete this page" and
 * its two-button "are you sure" step.
 */
import { test, expect } from '@playwright/test';
import { addPage } from './joined.js';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.describe('delete words at 1366x768', () => {
  test.use({ viewport: { width: 1366, height: 768 }, hasTouch: false, isMobile: false });

  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
    await page.addInitScript(() => {
      try {
        localStorage.setItem('comic-studio.install-note-seen', '1');
        localStorage.setItem('comic-studio.sample-note-seen', '1');
      } catch { /* harmless */ }
    });
  });

  async function ready(page) {
    await page.goto('./');
    await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.page-thumb')).toHaveCount(3);
  }

  /** The bar's Delete button. */
  function deleteButton(page) {
    return page.locator('.objects-bar > .objects-button[data-f5="delete"]');
  }

  /** The button says `label`, stays on one line inside its tile, and is 44 px tall. */
  async function expectFitsOneLine(page, label) {
    const button = deleteButton(page);
    await expect(button).toHaveText(label);
    const box = await button.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        height: Math.round(r.height),
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
        whiteSpace: getComputedStyle(el).whiteSpace,
      };
    });
    expect(box.whiteSpace, `${label} may wrap`).toBe('nowrap');
    expect(box.scrollWidth, `${label} spills out of its tile`).toBeLessThanOrEqual(box.clientWidth + 1);
    expect(box.scrollHeight, `${label} is more than one line`).toBeLessThanOrEqual(box.clientHeight + 1);
    expect(box.height, `${label} is still a 44 px finger target`).toBeGreaterThanOrEqual(44);
  }

  test('a caption says "🗑️ Delete caption", fits its tile and still answers "🗑️ Delete"', async ({ page }) => {
    await ready(page);
    await page.locator('#tools button[data-tool="caption"]').click();
    await expect(page.locator('.objects-bar')).toBeVisible();

    await expectFitsOneLine(page, '🗑️ Delete caption');
    // The protected e2e checks search by "🗑️ Delete" (a substring match).
    await expect(page.locator('.objects-bar').getByRole('button', { name: '🗑️ Delete' })).toBeVisible();
    await expect(page.locator('.objects-bar').getByRole('button', { name: '🗑️ Delete caption' })).toBeVisible();

    await deleteButton(page).click();
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo delete');
  });

  test('a bubble and a sound word name themselves too', async ({ page }) => {
    await ready(page);
    await addPage(page);
    await page.keyboard.press('b');
    await expect(page.locator('.objects-bar')).toBeVisible();
    await expectFitsOneLine(page, '🗑️ Delete bubble');

    await page.keyboard.press('Escape');
    await page.locator('#tools button[data-tool="sfx"]').click();
    await page.getByRole('button', { name: 'POW!' }).click();
    await expect(page.locator('.objects-bar')).toBeVisible();
    await expectFitsOneLine(page, '🗑️ Delete sound');
  });

  test('a group of three says "🗑️ Delete 3 things", takes them away, and Undo brings them back', async ({ page }) => {
    await ready(page);
    await addPage(page);
    await page.keyboard.press('b');
    await page.keyboard.press('b');
    await page.locator('#tools button[data-tool="caption"]').click();
    // Select all three through the tool a child presses.
    await page.locator('#tools button[data-tool="arrange"]').click();
    await expect(page.locator('.objects-bar')).toBeVisible();
    await expectFitsOneLine(page, '🗑️ Delete 3 things');

    await deleteButton(page).click();
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo delete');
    await expect(page.locator('.objects-bar')).toBeHidden();
    await page.locator('#undo').click();
    // Undo puts the three things back: choosing everything again finds three.
    await expect(page.locator('#undo')).not.toHaveAttribute('title', 'Undo delete');
    await page.locator('#tools button[data-tool="arrange"]').click();
    await expect(deleteButton(page)).toHaveText('🗑️ Delete 3 things');
  });

  test('the laptop page strip says "🗑️ Delete page 2", keeps "Delete this page", and asks first', async ({ page }) => {
    await ready(page);
    const del = page.locator('#pages [data-page-action="delete"]');
    await expect(del).toHaveText('🗑️ Delete page 1');
    // The protected e2e checks read this spoken name, tooltip and confirm step.
    await expect(del).toHaveAttribute('aria-label', 'Delete this page');
    expect(await del.getAttribute('title')).toBe('Delete this page');
    await expect(page.getByRole('button', { name: 'Delete this page' })).toBeVisible();

    // Moving to page 2 rebuilds the strip with the new number.
    await page.locator('.page-thumb').nth(1).click();
    await expect(del).toHaveText('🗑️ Delete page 2');
    await expect(del).toHaveAttribute('aria-label', 'Delete this page');

    await del.click();
    const dialog = page.getByRole('dialog', { name: 'Delete page' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Delete page 2?');
    await dialog.getByRole('button', { name: '🗑️ Delete page' }).click();
    await expect(page.locator('.page-thumb')).toHaveCount(2);
  });
});
