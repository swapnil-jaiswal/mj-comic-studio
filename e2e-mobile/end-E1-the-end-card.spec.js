/**
 * E1: The End card (approved 18 Dec 2026).
 *
 * What the child sees when The End opens:
 * - the card covers the whole page area of the reader: the page behind it is
 *   not seen at all (no Recap strip, no panel line, no white corner);
 * - "🎉 The End" is the biggest words on the card, 56 px on the laptop, in the
 *   comic font the app already uses for titles (Bangers), with "By <pen name>"
 *   at 20 px only when the comic has a pen name — smaller on a phone, so the
 *   card still fits without scrolling;
 * - one set of choices: the bar hides "The end ▶", Print, Make another episode
 *   and "From the start" (hidden, not greyed), and keeps Full screen and Close;
 * - "◀ Back to page N" is a normal 44 px button, and pressing it brings back
 *   exactly the bar the page had before;
 * - focus goes to the card's first button; Esc or Back returns to the page
 *   with focus on Next, and Tab never reaches a hidden bar button.
 *
 * Laptop checks run on the 1366x768 project, phone checks on the phone
 * projects, all through the app's own buttons (no test sets the reader's
 * inside state).
 */
import { test, expect } from '@playwright/test';

const LAPTOP = 'chromium-laptop-1366x768';
const NEXT_WORDS = /^(Next page ▶|Next panel ▶|The end ▶)$/;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* a browser with no storage is not this test's business */ }
  });
});

/**
 * Open the sample comic in the reader, with its own Read tool.
 * @param {import('@playwright/test').Page} page
 */
async function openReader(page) {
  await page.goto('/');
  await page.locator('#stage canvas.lower-canvas').waitFor({ timeout: 20000 });
  // A phone keeps its tools in the Add sheet; the laptop's rail is already out.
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

/** Open the card with its own Next button, and hand back the card. */
async function openCard(page, reader) {
  const next = await readToTheEnd(reader);
  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();
  return card;
}

/** The boxes the card and the page have right now, in the window. */
async function cardAndPage(page) {
  return page.evaluate(() => {
    const rect = (sel) => {
      const node = document.querySelector(sel);
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const img = document.querySelector('.export-reader-page');
    const card = document.querySelector('.export-reader-end');
    return {
      card: rect('.export-reader-end'),
      page: rect('.export-reader-page'),
      stage: rect('.export-reader-stage'),
      pageVisibility: img ? getComputedStyle(img).visibility : null,
      fit: card ? { scroll: card.scrollHeight, client: card.clientHeight } : null,
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });
}

/** The font size of every piece of text on the card, heading first. */
async function cardTextSizes(page) {
  return page.evaluate(() => {
    const card = document.querySelector('.export-reader-end');
    const heading = card.querySelector('h2');
    const ownText = (node) => [...node.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
    const all = [...card.querySelectorAll('*')].filter((n) => ownText(n));
    const size = (n) => Number.parseFloat(getComputedStyle(n).fontSize);
    const hs = getComputedStyle(heading);
    const others = all.filter((n) => n !== heading).map(size);
    return {
      headingSize: size(heading),
      headingFamily: hs.fontFamily,
      headingCentred: hs.textAlign,
      biggestOther: Math.max(0, ...others),
      headingIsBiggest: all.length > 0 && others.every((s) => s < size(heading)),
    };
  });
}

/** Every button of the reader's own bars: its words, and whether it is shown. */
async function barState(page) {
  return page.evaluate(() => [...document.querySelectorAll('.export-reader-top button, .export-reader-bar button')]
    .map((b) => ({
      label: b.textContent.trim(),
      hidden: b.hidden,
      disabled: b.disabled,
      shown: b.getClientRects().length > 0,
    })));
}

// ---------------------------------------------------------------------------
// The laptop
// ---------------------------------------------------------------------------

test('the card covers the page, says 🎉 The End big in the comic font, and leaves one set of choices', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, `the laptop window only (${testInfo.project.name})`);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const reader = await openReader(page);
  const card = await openCard(page, reader);

  // 1. The card covers the whole page area: the page under it is not seen at
  // all, and the card's box covers the page's own box.
  const { card: c, page: p, pageVisibility } = await cardAndPage(page);
  expect(pageVisibility, 'the page behind the card is hidden, not peeking out').toBe('hidden');
  expect(c.left).toBeLessThanOrEqual(p.left + 0.5);
  expect(c.top).toBeLessThanOrEqual(p.top + 0.5);
  expect(c.right).toBeGreaterThanOrEqual(p.right - 0.5);
  expect(c.bottom).toBeGreaterThanOrEqual(p.bottom - 0.5);

  // 2. "🎉 The End" is the biggest thing on the card: 56 px, centred, in
  // Bangers — the comic font the app already draws titles with.
  const heading = card.getByRole('heading', { name: '🎉 The End' });
  await expect(heading).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.fonts.check('56px Bangers'))).toBe(true);
  const text = await cardTextSizes(page);
  expect(text.headingSize, 'the heading is about 56 px at 1366x768').toBe(56);
  expect(text.headingFamily).toContain('Bangers');
  expect(text.headingCentred).toBe('center');
  expect(text.headingIsBiggest, 'no other words on the card are as big as the heading').toBe(true);
  // The sample has no pen name: no credit line is invented for it.
  await expect(card.locator('.export-end-by')).toBeHidden();

  // 3. One set of choices: the bar shows none of the card's own ways on, nor
  // "From the start" — hidden, not greyed — and keeps Full screen and Close.
  const top = reader.locator('.export-reader-top');
  const bar = reader.locator('.export-reader-bar');
  await expect(bar.getByRole('button', { name: /The end ▶/ })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: /🖨️ Print/ })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: /Make another episode/ })).toHaveCount(0);
  await expect(top.getByRole('button', { name: /From the start/ })).toHaveCount(0);
  const hiddenBar = await page.evaluate(() => [...document.querySelectorAll('.export-reader-top button, .export-reader-bar button')]
    .filter((b) => b.hidden).map((b) => b.textContent.trim()));
  expect(hiddenBar).toEqual(expect.arrayContaining([
    'The end ▶', '⏮ From the start', '🖨️ Print', '✨ Make another episode',
  ]));
  await expect(top.getByRole('button', { name: /Full screen/ })).toBeVisible();
  await expect(top.getByRole('button', { name: '✖ Close' })).toBeVisible();

  // The card keeps its own buttons, as endCardActions gives them.
  for (const label of ['🔁 Read again', '🖨️ Print', '📄 Save PDF', '✨ Make another episode']) {
    await expect(card.getByRole('button', { name: label })).toBeVisible();
  }
  // 4. "◀ Back to page N": the last page's number, a normal 44 px button.
  const back = card.getByRole('button', { name: /Back to the page/ });
  await expect(back).toHaveText('◀ Back to page 3');
  await expect(back).toBeVisible();
  const backBox = await back.boundingBox();
  expect(backBox.height).toBeGreaterThanOrEqual(44);
  expect(await back.evaluate((b) => getComputedStyle(b).textDecorationLine)).toBe('none');

  // 5. Focus goes to the card's first button when it opens.
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('🔁 Read again');
  expect(errors).toEqual([]);
});

test('Back to page 3 restores exactly the bar the page had, with focus on Next', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, `the laptop window only (${testInfo.project.name})`);
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const next = await readToTheEnd(reader);
  const lastWords = await counter.textContent();
  const match = /^Page (\d+) \/ (\d+)$/.exec(lastWords || '');
  expect(match, `the counter names the last page: "${lastWords}"`).not.toBeNull();
  const lastPage = Number(match[1]);
  const before = await barState(page);

  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: /Back to the page/ })).toHaveText(`◀ Back to page ${lastPage}`);

  await card.getByRole('button', { name: /Back to the page/ }).click();
  await expect(card).toHaveCount(0);
  await expect(reader).toBeVisible();
  await expect(counter).toHaveText(lastWords);
  // Every button the page had before is back, enabled as before, and the
  // hidden ones are still hidden.
  expect(await barState(page)).toEqual(before);
  // Esc and Back return to the page with focus on Next.
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('The end ▶');
});

test('Esc leaves the card with focus on Next, and Tab never reaches a hidden bar button', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, `the laptop window only (${testInfo.project.name})`);
  const reader = await openReader(page);
  const next = await readToTheEnd(reader);

  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('🔁 Read again');

  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(reader).toBeVisible();
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('The end ▶');

  // Open it again and walk the keyboard round it: no hidden bar button is
  // ever stopped on.
  await next.click();
  await expect(card).toBeVisible();
  const hiddenCount = await page.evaluate(() => {
    const hidden = [...document.querySelectorAll('.export-reader-top button, .export-reader-bar button')]
      .filter((b) => b.hidden);
    for (const b of hidden) b.dataset.e1HiddenBar = '1';
    return hidden.length;
  });
  expect(hiddenCount).toBeGreaterThanOrEqual(4);
  let visited = 0;
  for (let press = 0; press < 16; press += 1) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || !el.closest) return { leave: true, hiddenBar: false, text: '' };
      const inReader = !!el.closest('.export-reader');
      const label = el.dataset && el.dataset.e1HiddenBar ? (el.textContent || '').trim() : '';
      return { leave: !inReader, hiddenBar: !!label, text: label };
    });
    if (at.leave) break;
    visited += 1;
    expect(at.hiddenBar, `Tab stopped on the hidden bar button "${at.text}"`).toBe(false);
  }
  expect(visited, 'Tab walked the reader\'s own buttons').toBeGreaterThan(2);
});

test('the card signs the comic with its pen name, and has no credit line without one', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, `the laptop window only (${testInfo.project.name})`);
  await page.goto('/');
  await page.locator('#tools button[data-tool="caption"]').click();
  await page.locator('.captions-style').getByRole('button', { name: 'Fancy title' }).click();
  const pen = page.getByLabel('Your pen name');
  await pen.fill('Captain Ink');
  await pen.press('Enter');
  await page.locator('#tools button[data-tool="read"]').click();
  const reader = page.locator('.export-reader');
  await expect(reader).toBeVisible();
  const card = await openCard(page, reader);
  const by = card.locator('.export-end-by');
  await expect(by).toBeVisible();
  await expect(by).toHaveText('By Captain Ink');
  expect(await by.evaluate((n) => getComputedStyle(n).fontSize)).toBe('20px');
  // The heading is still the biggest thing on the card with the credit line.
  expect((await cardTextSizes(page)).headingIsBiggest).toBe(true);
});

// ---------------------------------------------------------------------------
// The phones
// ---------------------------------------------------------------------------

test('on a phone the card covers the page, scales its heading down and still fits without scrolling', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === LAPTOP, 'the phone projects only (the laptop has its own checks above)');
  const reader = await openReader(page);
  const next = await readToTheEnd(reader);
  const before = await barState(page);
  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();

  const state = await cardAndPage(page);
  // The card covers the whole page box, and nothing of the page shows behind it.
  expect(state.pageVisibility).toBe('hidden');
  expect(state.card.left).toBeLessThanOrEqual(state.page.left + 0.5);
  expect(state.card.top).toBeLessThanOrEqual(state.page.top + 0.5);
  expect(state.card.right).toBeGreaterThanOrEqual(state.page.right - 0.5);
  expect(state.card.bottom).toBeGreaterThanOrEqual(state.page.bottom - 0.5);
  // It fits the screen without scrolling.
  expect(state.fit.scroll, 'the card needs no scrolling on a phone').toBeLessThanOrEqual(state.fit.client + 1);
  expect(state.card.left).toBeGreaterThanOrEqual(-0.5);
  expect(state.card.top).toBeGreaterThanOrEqual(-0.5);
  expect(state.card.right).toBeLessThanOrEqual(state.vw + 0.5);
  expect(state.card.bottom).toBeLessThanOrEqual(state.vh + 0.5);
  expect(state.card.bottom).toBeLessThanOrEqual(state.stage.bottom + 0.5);

  // The heading is scaled down from 56 px, still the biggest words on the card.
  const text = await cardTextSizes(page);
  expect(text.headingSize).toBeLessThan(56);
  expect(text.headingSize).toBeGreaterThanOrEqual(28);
  expect(text.headingFamily).toContain('Bangers');
  expect(text.headingIsBiggest).toBe(true);
  await expect(card.locator('.export-end-by')).toBeHidden();

  // The card's own buttons are all there (no Print on a phone), each 44 px.
  for (const label of ['🔁 Read again', '📄 Save PDF', '✨ Make another episode']) {
    const button = card.getByRole('button', { name: label });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box.height, `${label} is a finger-sized button`).toBeGreaterThanOrEqual(44);
  }
  const back = card.getByRole('button', { name: /Back to the page/ });
  await expect(back).toHaveText('◀ Back to page 3');
  expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44);

  // One set of choices: the bar hides its copies, Close stays.
  const bar = reader.locator('.export-reader-bar');
  const top = reader.locator('.export-reader-top');
  await expect(bar.getByRole('button', { name: /The end ▶/ })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: /Make another episode/ })).toHaveCount(0);
  await expect(top.getByRole('button', { name: /From the start/ })).toHaveCount(0);
  await expect(top.getByRole('button', { name: '✖ Close' })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('🔁 Read again');

  // Back brings the page's own bar back.
  await back.click();
  await expect(card).toHaveCount(0);
  expect(await barState(page)).toEqual(before);
});
