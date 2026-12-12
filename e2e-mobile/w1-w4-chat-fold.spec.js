/**
 * A8: the "📌 Use the same chat for this comic" fold, in a real browser.
 *
 * The ✨ dialog keeps its answers but draws the whole form again on every chip,
 * pose and fill, and each drawing makes a new <details>. An opened fold must
 * stay open under the child's hands, a draft in it must not be hidden, and the
 * arrow in the fold's own words must say which way it goes (▸ shut, ▾ open).
 *
 * Chromium at Pixel size: the copy flow needs a popup and the clipboard, which
 * is the same engine the laptop runs, without the laptop's build of main.
 */
import { test, expect } from '@playwright/test';
import { openTool } from './joined.js';

const PHONE_PROJECT = 'chromium-pixel-412x915';
const FOLD_WORDS = '📌 Use the same chat for this comic (optional)';
const LINK = 'https://chatgpt.com/c/6759a1b2-0c3d-8000-9e1f-123456789abc';

let outside = 0;

test.beforeEach(async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== PHONE_PROJECT, `Chromium in a phone window only (${testInfo.project.name})`);
  outside = 0;
  // Nothing leaves the laptop: the ChatGPT tab is a local stub, everything else
  // is aborted and counted.
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await context.route(/^https:\/\/chatgpt\.com\//, (route) => route.fulfill({
    status: 200, contentType: 'text/html', body: '<p>stub</p>',
  }));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => { outside += 1; return route.abort(); });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
});

/** Open ✨ (from the rail, or the Add sheet on a phone) and the "A place" form. */
async function openPlace(page) {
  await openTool(page, 'ai-picture');
  const dialog = page.locator('dialog.aipic-dialog');
  await expect(dialog).toBeVisible();
  const place = dialog.getByRole('button', { name: /A place/ });
  if (!(await place.isVisible())) await dialog.locator('.aipic-card', { hasText: 'A scene' }).click();
  await place.click();
}

/** Press the copy link; the tab it opens is stubbed and closed at once. */
async function copyAndOpen(page) {
  const popup = page.context().waitForEvent('page', { timeout: 5000 }).catch(() => null);
  await page.getByText('📋 Copy and open ChatGPT').first().click();
  const tab = await popup;
  if (!tab) return;
  await tab.waitForLoadState('domcontentloaded').catch(() => {});
  await tab.close();
}

/** The ask is offered the NEXT time ✨ opens, once the form has stepped aside. */
async function reopenDialog(page) {
  await expect(page.locator('dialog.aipic-dialog')).toBeHidden({ timeout: 8000 });
  await openTool(page, 'ai-picture');
  await expect(page.locator('dialog.aipic-dialog')).toBeVisible();
}

test('the fold stays open while the form is drawn again, and its arrow says which way', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });

  await openPlace(page);
  await copyAndOpen(page);
  await reopenDialog(page);

  const chat = page.locator('section[data-chat="asking"]');
  await expect(chat).toHaveCount(1);
  const fold = chat.locator('details.aipic-chatfold');
  const summary = chat.locator('summary');
  const link = chat.locator('input[name=aipic-chat-link]');

  // Shut: one line, the browser's own triangle hidden by the styles.
  await expect(fold).not.toHaveAttribute('open', '');
  await expect(summary).toHaveText(`${FOLD_WORDS} ▸`);
  await expect(link).toBeHidden();

  // The press that opens it: real, on the summary.
  await summary.click();
  await expect(fold).toHaveAttribute('open', '');
  await expect(link).toBeVisible();
  await expect(summary, 'an open fold says ▾ in its own words').toHaveText(`${FOLD_WORDS} ▾`);

  // A real press in the form: the dialog draws the whole card again, and the
  // fold the child opened comes back open (this is the bug this guards).
  await page.getByRole('button', { name: /A scene/ }).click();
  await expect(page.locator('section[data-chat="asking"] details.aipic-chatfold')).toHaveCount(1);
  await expect(link).toBeVisible();
  await expect(summary).toHaveText(`${FOLD_WORDS} ▾`);

  // Once more, from a chip on the request screen: the words typed in the box are
  // still there, and the fold is still open to show them.
  await page.getByRole('button', { name: /A place/ }).click();
  await link.fill(LINK);
  await page.getByRole('button', { name: /Sunset/ }).click();
  await expect(link).toBeVisible();
  await expect(link).toHaveValue(LINK);
  await expect(summary).toHaveText(`${FOLD_WORDS} ▾`);
  await expect(fold).toHaveAttribute('open', '');

  // The styles hide the triangle WebKit would draw beside the words.
  const marker = await summary.evaluate((node) => getComputedStyle(node, '::marker').content);
  expect(['none', 'normal', '""', "''"], 'no marker of its own is drawn beside the ▸/▾').toContain(marker);

  expect(outside, 'nothing asked for outside the laptop').toBe(0);
});
