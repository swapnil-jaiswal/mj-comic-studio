/**
 * Final-check U1: the reader says where the child is and what each button will
 * do, instead of a bare "2 / 3" and a bare "Next ▶".
 *
 * The sample's page 2 is the one to read: a title bar, two pictures and the
 * narration under them. So the title bar has no picture to count yet, each of
 * the four stops is uncovered by one press, and the last stop is the narration
 * — which is exactly where "Next page" used to promise a page turn and uncover
 * the words instead (fix round A4) and where the counter used to read the same
 * words twice (A5). Laptop only, like the rest of the reader's own checks.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.beforeEach(async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
});

test('Read says where the child is, and Next says what it will do', async ({ page }) => {
  await page.goto('/');
  const read = page.getByRole('button', { name: /Read my comic/ });
  await expect(read).toBeVisible({ timeout: 20000 });
  await read.click();

  const reader = page.locator('.export-reader');
  await expect(reader).toBeVisible();
  const counter = reader.locator('.export-reader-count');
  // "The end ▶" is the third thing Next can say: on the last page, with nothing
  // left to uncover, it opens The End card (wave 2, C1), so it is asked for here
  // as well — the label rules under test are unchanged.
  const next = reader.getByRole('button', { name: /^(Next page ▶|Next panel ▶|The end ▶)$/ });
  const switchBtn = reader.locator('.export-reader-bar [data-reading]');
  /** The covers over the stops this page has not shown yet. */
  const covers = reader.locator('[data-reveal-cover]');

  // The sample opens on its cover, read whole: no panel to speak of yet.
  await expect(counter).toHaveText(/^Page 1 \/ \d+$/);
  await expect(next).toHaveText('Next page ▶');
  // The switch says what pressing it will do, not which one is on — and its
  // state itself is for a screen reader (A6).
  await expect(switchBtn).toHaveText('Panel by panel');
  await expect(switchBtn).toHaveAttribute('data-reading', 'whole');
  await expect(switchBtn).toHaveText('Panel by panel');
  await expect(switchBtn).not.toHaveAttribute('aria-pressed', /.*/);

  // Page 2: a title bar, two pictures, the narration.
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ \d+$/);

  // Panel by panel: the title bar is not a picture, so the counter still says
  // no panel part, and the first press will change those words (A5).
  await switchBtn.click();
  await expect(switchBtn).toHaveText('Whole page');
  await expect(switchBtn).toHaveAttribute('data-reading', 'panels');
  await expect(switchBtn).toHaveText('Whole page');
  await expect(counter).toHaveText(/^Page 2 \/ \d+$/);
  // Three stops are still covered here: both pictures and the narration.
  await expect(covers).toHaveCount(3);
  await expect(next).toHaveText('Next panel ▶');

  // Press 1: picture 1 really appears, and the words change with it.
  await next.click();
  await expect(covers).toHaveCount(2);
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 1 of 2$/);
  await expect(next).toHaveText('Next panel ▶');

  // Press 2: picture 2.
  await next.click();
  await expect(covers).toHaveCount(1);
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 2 of 2$/);
  // The narration is still covered, so Next must not promise the next page.
  await expect(next).toHaveText('Next panel ▶');

  // Press 3: the narration. Now nothing is left on this page, so Next says it
  // turns the page — and the label is only allowed to say that if it does.
  await next.click();
  await expect(covers).toHaveCount(0);
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 2 of 2$/);
  await expect(next).toHaveText('Next page ▶');

  // The press that says "Next page" really does change the page.
  await next.click();
  await expect(counter).toHaveText(/^Page 3 \/ \d+$/);
  await expect(switchBtn).toHaveText('Panel by panel');

  // The last page has nowhere left to go: Next stops offering a page turn and
  // says The End instead, which opens the reader's End card (wave 2, C1).
  await expect(next).toHaveText('The end ▶');
  await expect(next).toBeEnabled();
});

test('a press that says "Next page" never stays on the same page', async ({ page }) => {
  // The same rule as above, walked over the whole sample: every page read panel
  // by panel, every press checked against what its label promised. This is the
  // case the reviewers found — Next said "Next page" and uncovered the page's
  // narration instead.
  await page.goto('/');
  const read = page.getByRole('button', { name: /Read my comic/ });
  await expect(read).toBeVisible({ timeout: 20000 });
  await read.click();

  const reader = page.locator('.export-reader');
  const counter = reader.locator('.export-reader-count');
  const next = reader.getByRole('button', { name: /^(Next page ▶|Next panel ▶|The end ▶)$/ });
  const switchBtn = reader.locator('.export-reader-bar [data-reading]');
  await expect(reader).toBeVisible();

  /** @returns {Promise<number>} the page number on the counter */
  const pageNumber = async () => {
    const words = (await counter.textContent()) || '';
    const at = words.match(/Page (\d+) \//);
    expect(at, `the counter names a page: "${words}"`).not.toBeNull();
    return Number(at[1]);
  };

  for (let press = 0; press < 60; press += 1) {
    if (await next.isDisabled()) return;
    // "The end ▶" is the promise that nothing at all is left: it opens the End
    // card rather than turning anything, so the walk is over (wave 2, C1).
    if ((await next.textContent()) === 'The end ▶') return;
    // Each new page starts read whole, so ask it again for every page.
    if ((await switchBtn.textContent()) === 'Panel by panel') await switchBtn.click();
    const label = (await next.textContent()) || '';
    const before = await pageNumber();
    await next.click();
    const after = await pageNumber();
    // "Next page" is a promise: the page number must move on. "Next panel" is
    // the other promise: the press stays on this page and uncovers one more
    // of its stops.
    if (label.includes('Next page')) {
      expect(after, `"${label}" from page ${before} must turn the page`).not.toBe(before);
    } else {
      expect(after, `"${label}" from page ${before} must stay on the page`).toBe(before);
    }
  }
  throw new Error('Next was still pressable after 60 presses');
});
