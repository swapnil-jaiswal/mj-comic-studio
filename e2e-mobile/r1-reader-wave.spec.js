/**
 * Reader wave R1 (approved 18 Dec 2026).
 *
 * P3  ✨ Make another episode leaves the reading bar on ordinary pages and
 *     stays on The End card; 🖨️ Print stays in the bar on a laptop, and a
 *     phone has no printer, so it gains a whole row back in its bar.
 *
 * Run on the laptop and the Pixel phone (chromium-pixel-412x915). Everything
 * is pressed through the reader's real buttons.
 */
import { test, expect } from '@playwright/test';

const LAPTOP = 'chromium-laptop-1366x768';
const PHONE = 'chromium-pixel-412x915';
const READABLE = new Set([LAPTOP, PHONE]);
const NEXT_WORDS = /^(Next page ▶|Next panel ▶|The end ▶)$/;

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(!READABLE.has(testInfo.project.name), `the laptop and the phone only (${testInfo.project.name})`);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* a browser with no storage is not this test's business */ }
  });
});

/** Open the sample comic in the reader, with its own tool. */
async function openReader(page) {
  await page.goto('/');
  await page.locator('#stage canvas.lower-canvas').waitFor({ timeout: 20000 });
  const add = page.locator('#mob-add');
  if (await add.isVisible()) {
    await add.click();
    await expect(page.locator('#add-sheet')).toBeVisible();
  }
  await page.locator('#tools button[data-tool="read"]').click();
  const reader = page.locator('.export-reader');
  await expect(reader).toBeVisible();
  return reader;
}

/** Press Next until the reader says The end, and hand back that button. */
async function readToTheEnd(reader) {
  const next = reader.getByRole('button', { name: NEXT_WORDS });
  for (let press = 0; press < 40; press += 1) {
    if ((await next.textContent()) === 'The end ▶') return next;
    await next.click();
    await expect(next).toBeVisible();
  }
  throw new Error('The reader never reached the end of the sample');
}

test('P3: no Make another episode in the reading bar, but it is on The End card', async ({ page }, testInfo) => {
  const reader = await openReader(page);
  const bar = reader.locator('.export-reader-bar');
  // Ordinary pages: the bar has no episode button at all.
  await expect(bar.getByRole('button', { name: /Make another episode/ })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: /Make another episode/ })).toHaveCount(0);

  // Print stays in the laptop's bar (the protected export-shapes test presses
  // it there); a phone has no printer and no Print.
  if (testInfo.project.name === LAPTOP) {
    const print = bar.getByRole('button', { name: /Print/ });
    await expect(print).toBeVisible();
    expect((await print.boundingBox()).height).toBeGreaterThanOrEqual(44);
  } else {
    await expect(bar.getByRole('button', { name: /Print/ })).toHaveCount(0);
  }

  // A phone's bar fits in two rows again: Back + Next, then the other ways on.
  if (testInfo.project.name === PHONE) {
    const rows = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.export-reader-bar button')]
        .filter((b) => !b.hidden && b.offsetParent !== null);
      return [...new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top)))].length;
    });
    expect(rows).toBeLessThanOrEqual(2);
  }

  // The End card still offers it, the same action as before.
  const next = await readToTheEnd(reader);
  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();
  const episode = card.getByRole('button', { name: '✨ Make another episode' });
  await expect(episode).toBeVisible();
  expect((await episode.boundingBox()).height).toBeGreaterThanOrEqual(44);
});
