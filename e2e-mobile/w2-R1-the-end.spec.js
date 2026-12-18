/**
 * Wave 2, piece R1: the end of the comic, in the reader (plan C1, C27, C10).
 *
 * A comic now finishes properly. On the last page, with nothing left to
 * uncover, Next says "The end ▶" and opens a card: 🎉 The End with Read again,
 * Print, Save PDF and Make another episode — each one the action the app
 * already has, never a second copy of it. "From the start" is there once the
 * child has left page 1, and Full screen is offered only where the browser
 * really has it.
 *
 * Everything is pressed through the reader's real buttons, in a 1366x768 laptop
 * window. Laptop only: the reader's own checks all are.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

/** Next, whatever it says: it turns the page, uncovers a panel, or ends it. */
const NEXT_WORDS = /^(Next page ▶|Next panel ▶|The end ▶)$/;

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* a browser with no storage is not this test's business */ }
  });
});

/**
 * Open the sample comic in the reader.
 * @param {import('@playwright/test').Page} page
 */
async function openReader(page) {
  await page.goto('/');
  const read = page.getByRole('button', { name: /Read my comic/ });
  await expect(read).toBeVisible({ timeout: 20000 });
  await read.click();
  const reader = page.locator('.export-reader');
  await expect(reader).toBeVisible();
  return reader;
}

/**
 * Press Next until the reader says The end, and hand back that button.
 * @param {import('@playwright/test').Locator} reader
 */
async function readToTheEnd(reader) {
  const next = reader.getByRole('button', { name: NEXT_WORDS });
  for (let press = 0; press < 40; press += 1) {
    if ((await next.textContent()) === 'The end ▶') return next;
    await next.click();
    await expect(next).toBeVisible();
  }
  throw new Error('The reader never reached the end of the sample');
}

test('the last page says "The end ▶", and the card offers every way on', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const card = reader.locator('.export-reader-end');

  // The card is not there until it is asked for: the reader opens as it always
  // did, with no extra buttons on the page it starts on.
  await expect(card).toHaveCount(0);

  const next = await readToTheEnd(reader);
  // The very end is a place to stop, not a dead button.
  await expect(next).toBeEnabled();
  await expect(next).toHaveText('The end ▶');
  const lastWords = await counter.textContent();
  expect(lastWords).toMatch(/^Page \d+ \/ \d+$/);

  // One press, and The End is on screen with the plan's four ways on.
  await next.click();
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading', { name: '🎉 The End' })).toBeVisible();
  for (const label of ['🔁 Read again', '🖨️ Print', '📄 Save PDF', '✨ Make another episode']) {
    const button = card.getByRole('button', { name: label });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box.height, `${label} is a finger-sized button`).toBeGreaterThanOrEqual(44);
  }
  // The sample has no pen name, so no credit line is invented for it.
  await expect(card.locator('.export-end-by')).toBeHidden();
  // The counter is still the page the child was reading (Wave 1's rule).
  await expect(counter).toHaveText(lastWords);

  // Back to the page: the card shuts and the same page is still being read.
  await card.getByRole('button', { name: /Back to page \d+/ }).click();
  await expect(card).toHaveCount(0);
  await expect(counter).toHaveText(lastWords);

  // The same button opens it again, and Escape puts the card away first and the
  // reader second, one press each.
  await next.click();
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(reader).toBeVisible();
  await expect(counter).toHaveText(lastWords);
  // Back from the card went back to the last page, not to the page before it.
  await page.keyboard.press('Escape');
  await expect(reader).toBeHidden();
  expect(errors).toEqual([]);
});

test('"Read again" starts the comic over from the first page', async ({ page }) => {
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const card = reader.locator('.export-reader-end');
  const next = await readToTheEnd(reader);
  await next.click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: '🔁 Read again' }).click();
  await expect(card).toHaveCount(0);
  await expect(counter).toHaveText(/^Page 1 \/ \d+$/);
  // A cover is read whole, and the way on is a page turn again.
  await expect(reader.getByRole('button', { name: NEXT_WORDS })).toHaveText('Next page ▶');
});

test('"From the start" is there once the child has left the first page', async ({ page }) => {
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const start = reader.getByRole('button', { name: /From the start/ });
  const next = reader.getByRole('button', { name: NEXT_WORDS });

  // Page 1 is the first page: nothing to go back to, so no button.
  await expect(counter).toHaveText(/^Page 1 \/ \d+$/);
  await expect(start).toBeHidden();

  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ \d+$/);
  await expect(start).toBeVisible();
  const box = await start.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);

  // The illustration is on a later page; one press brings the cover back.
  await start.click();
  await expect(counter).toHaveText(/^Page 1 \/ \d+$/);
  await expect(start).toBeHidden();
  // ... and it works the keyboard's way too, a page in.
  await next.click();
  await expect(start).toBeVisible();
  await reader.getByRole('button', { name: NEXT_WORDS }).focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(counter).toHaveText(/^Page 1 \/ \d+$/);
});

test('Save PDF on the card opens the app\'s own Save PDF box', async ({ page }) => {
  const reader = await openReader(page);
  const card = reader.locator('.export-reader-end');
  const next = await readToTheEnd(reader);
  await next.click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: '📄 Save PDF' }).click();
  // The rail's own box, not a second one written for the card.
  const box = page.getByRole('dialog', { name: 'Save as PDF or Word' });
  await expect(box).toBeVisible();
  await expect(box.getByRole('heading', { name: '📄 A book (PDF)' })).toBeVisible();
  await expect(box.getByRole('button', { name: '📄 Make PDF' })).toBeVisible();
  await box.getByRole('button', { name: 'Close' }).click();
  await expect(box).toHaveCount(0);
  // The reader is still there, on the last page, with The End still showing.
  await expect(reader).toBeVisible();
  await expect(card).toBeVisible();
});

test('Print on the card makes the reader\'s own sheet of pages', async ({ page }) => {
  const reader = await openReader(page);
  const card = reader.locator('.export-reader-end');
  // The printer box itself is nobody's business here: count the presses.
  await page.evaluate(() => {
    globalThis.__printed = 0;
    globalThis.print = () => { globalThis.__printed += 1; };
  });
  const next = await readToTheEnd(reader);
  await next.click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: '🖨️ Print' }).click();
  await expect.poll(() => page.evaluate(() => globalThis.__printed), { timeout: 60000 }).toBe(1);
  // The sheet the reader makes for the printer, with every page on it — the
  // card pressed the same button the reader's own 🖨️ does.
  const sheet = page.locator('.export-print-sheet');
  await expect(sheet).toHaveCount(1);
  await expect(sheet.locator('img')).toHaveCount(await page.locator('.page-thumb').count());
});

test('Make another episode leaves this comic saved, whole, in My comics', async ({ page }) => {
  const reader = await openReader(page);
  const card = reader.locator('.export-reader-end');
  const pages = await page.locator('.page-thumb').count();
  expect(pages).toBeGreaterThan(1);

  const next = await readToTheEnd(reader);
  await next.click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: '✨ Make another episode' }).click();

  // The app's own question, and the answer that starts the episode.
  const ask = page.locator('dialog.export-dialog');
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('Your characters come too');
  await ask.getByRole('button', { name: '✨ Yes, start it' }).click();
  // A new episode: one fresh cover, and no reader left over it.
  await expect(reader).toBeHidden();
  await expect(page.locator('.page-thumb')).toHaveCount(1);

  // The comic the child just finished is in My comics, whole, and opens with
  // every page it had.
  await page.getByRole('button', { name: /My comics/ }).click();
  // The comic just finished, by its own name — ended so, rather than the new
  // episode's "… 2" beside it.
  const open = page.getByRole('button', { name: /JJ and Mikey$/ });
  await expect(open).toBeVisible();
  await open.click();
  await expect(page.locator('.page-thumb')).toHaveCount(pages);
});

test('Full screen fills the screen, and Escape leaves it before the reader', async ({ page }) => {
  const reader = await openReader(page);
  const full = reader.getByRole('button', { name: /Full screen/ });
  await expect(full).toBeVisible();
  expect((await full.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(full).toHaveAttribute('aria-pressed', 'false');

  await full.click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await expect(full).toHaveAttribute('aria-pressed', 'true');

  // Escape comes out of full screen and leaves the reader where it was...
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await expect(reader).toBeVisible();
  await expect(full).toHaveAttribute('aria-pressed', 'false');
  // ... and only the next Escape closes the reader.
  await page.keyboard.press('Escape');
  await expect(reader).toBeHidden();
});

test('leaving the reader leaves full screen too', async ({ page }) => {
  const reader = await openReader(page);
  await reader.getByRole('button', { name: /Full screen/ }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await reader.getByRole('button', { name: '✖ Close' }).click();
  await expect(reader).toBeHidden();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
});

test('there is no Full screen button where the browser has none', async ({ page }) => {
  // An iPhone's Safari cannot put a page in full screen. Take the browser's own
  // way of doing it away before the app starts, as that browser does.
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false, configurable: true });
    delete Element.prototype.requestFullscreen;
  });
  await page.goto('/');
  // The app has to be told the browser's answer after it has been changed.
  await page.getByRole('button', { name: /Read my comic/ }).click();
  const reader = page.locator('.export-reader');
  await expect(reader).toBeVisible();
  await expect(reader.getByRole('button', { name: /Full screen/ })).toHaveCount(0);
  // The reader is otherwise exactly itself: Close and the way on are there.
  await expect(reader.getByRole('button', { name: '✖ Close' })).toBeVisible();
  await expect(reader.getByRole('button', { name: NEXT_WORDS })).toBeVisible();
});

test('when this comic cannot be saved, no episode starts and the saved comic stays', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Read my comic/ })).toBeVisible({ timeout: 20000 });
  await page.locator('.page-add').click();
  await expect(page.locator('.page-thumb')).toHaveCount(4);
  await page.waitForTimeout(2500); // the autosave waits a second after the last change
  await page.locator('#my-comics').click();
  const row = page.getByText(/JJ and Mikey · open now/);
  await expect(row).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /Read my comic/ }).click();
  const reader = page.locator('.export-reader');
  await (await readToTheEnd(reader)).click();
  // A full disk: every write to the browser's store is refused.
  await page.evaluate(() => {
    globalThis.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await reader.locator('.export-reader-end').getByRole('button', { name: '✨ Make another episode' }).click();
  await page.locator('dialog.export-dialog').getByRole('button', { name: '✨ Yes, start it' }).click();
  const note = reader.locator('.export-reader-note');
  await expect(note).toHaveText(/the new episode did not start/);
  // It is really on top, not just in the DOM: the pixel at the note's centre
  // belongs to the note itself, not to the opaque card painted over it.
  const onTop = await note.evaluate((n) => {
    const r = n.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Boolean(hit) && (hit === n || n.contains(hit));
  });
  expect(onTop, 'the error note is painted over by the card').toBe(true);
  await expect(page.locator('.page-thumb')).toHaveCount(4);

  // The button asks again: the one that failed is over.
  await reader.locator('.export-reader-end').getByRole('button', { name: '✨ Make another episode' }).click();
  await expect(page.locator('dialog.export-dialog').getByRole('button', { name: '✨ Yes, start it' })).toBeVisible();

  // The comic saved before is still there after a fresh start.
  await page.evaluate(() => { IDBObjectStore.prototype.put = globalThis.__put; });
  await page.reload();
  await page.getByRole('button', { name: 'Yes, open it' }).click();
  await expect(page.locator('.page-thumb')).toHaveCount(4);
});

test('the card signs the comic with its pen name, and From the start is back once the card shuts', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tools button[data-tool="caption"]').click();
  await page.locator('.captions-style').getByRole('button', { name: 'Fancy title' }).click();
  const pen = page.getByLabel('Your pen name');
  await pen.fill('Captain Ink');
  await pen.press('Enter');
  await page.getByRole('button', { name: /Read my comic/ }).click();
  const reader = page.locator('.export-reader');
  await (await readToTheEnd(reader)).click();
  await expect(reader.locator('.export-end-by')).toHaveText('By Captain Ink');
  // While the card is up the bar does not offer "From the start" too: the
  // card's own "Read again" does that job, so there is one set of choices.
  await expect(reader.getByRole('button', { name: '⏮ From the start' })).toHaveCount(0);
  // Back on the page, the bar is its own self again: From the start is there
  // and still starts the comic over from page 1.
  await reader.locator('.export-reader-end').getByRole('button', { name: /Back to page \d+/ }).click();
  await expect(reader.locator('.export-reader-end')).toHaveCount(0);
  await reader.getByRole('button', { name: '⏮ From the start' }).click();
  await expect(reader.locator('.export-reader-count')).toHaveText(/^Page 1 /);
});
