/**
 * E1: The End card (approved 18 Dec 2026).
 *
 * What the child sees when The End opens:
 * - the card covers the whole page area of the reader: the page behind it is
 *   not seen at all (no Recap strip, no panel line, no white corner);
 * - "🎉 The End" is the biggest words on the card, 56 px on the laptop and the
 *   tablet, in the comic font the app already uses for titles (Bangers), with
 *   "By <pen name>" at 20 px only when the comic has a pen name — smaller on a
 *   phone, so the card still fits without scrolling;
 * - one set of choices: the bar hides "The end ▶", Print, Make another episode
 *   and "From the start" (hidden, not greyed), and keeps Full screen and Close;
 * - "◀ Back to page N" is a normal 44 px button whose spoken name is its own
 *   words, and pressing it brings back exactly the bar the page had before;
 * - focus goes to the card's first button; Esc or Back returns to the page
 *   with focus on Next, and Tab never reaches a hidden bar button;
 * - an error from a card button is shown on the card, not painted under it;
 * - a phone held sideways (or a short window) never clips the heading: the
 *   card scrolls from its top when the words do not fit.
 *
 * Laptop checks run on the 1366x768 project, phone checks on the upright phone
 * projects, tablet checks on webkit-ipad-1024x768, and the sideways-phone
 * checks on webkit-iphone-844x390 — all through the app's own buttons (no test
 * sets the reader's inside state).
 */
import { test, expect } from '@playwright/test';

const LAPTOP = 'chromium-laptop-1366x768';
const NEXT_WORDS = /^(Next page ▶|Next panel ▶|The end ▶)$/;
const BACK_WORDS = /Back to page \d+/;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* a browser with no storage is not this test's business */ }
  });
});

/** A phone-sized window: an upright phone, or a phone held sideways. */
function isPhoneSize(view) {
  return view.width < 720 || view.height < 500;
}

/**
 * Open the comic that is on screen in the reader, with its own Read tool.
 * @param {import('@playwright/test').Page} page
 */
async function openReaderHere(page) {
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
 * Open the sample comic in the reader, with its own Read tool.
 * @param {import('@playwright/test').Page} page
 */
async function openReader(page) {
  await page.goto('/');
  return openReaderHere(page);
}

/**
 * Start a brand-new comic of the given shape (tall, wide or square), through
 * the child's own 📚 My comics form.
 * @param {import('@playwright/test').Page} page
 * @param {string} shape
 */
async function startNewComic(page, shape) {
  await page.locator('#my-comics').click();
  const dialog = page.locator('#comics-dialog');
  await expect(dialog).toBeVisible();
  await page.locator('#new-comic-name').fill(`The End ${shape} comic`);
  await dialog.locator(`.choose-card[data-shape="${shape}"]`).click();
  await dialog.locator('[data-new]').click();
  await expect(dialog).toBeHidden();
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

/** Does the card's box cover the page's own box, edge for edge? */
function cardCoversPage(state) {
  return Boolean(state.page && state.card && state.page.width > 0 && state.page.height > 0)
    && state.card.left <= state.page.left + 0.5
    && state.card.top <= state.page.top + 0.5
    && state.card.right >= state.page.right - 0.5
    && state.card.bottom >= state.page.bottom - 0.5;
}

/** Wait for the card to sit on the page box (the page picture may still be loading). */
async function expectCardCoversPage(page) {
  await expect.poll(async () => cardCoversPage(await cardAndPage(page)), {
    message: 'the card covers the whole page box',
  }).toBe(true);
  return cardAndPage(page);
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

/**
 * The note line's own pixels: is the thing drawn at its centre the note itself
 * (or something inside it) — not the opaque card painted over it?
 * @param {import('@playwright/test').Locator} note
 */
async function noteIsOnTop(note) {
  return note.evaluate((n) => {
    const r = n.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      onTop: Boolean(hit) && (hit === n || n.contains(hit)),
      hit: hit ? `${hit.tagName.toLowerCase()}${hit.className ? `.${String(hit.className).split(' ').join('.')}` : ''}` : null,
      box: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
    };
  });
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
  const { card: c, page: p, pageVisibility } = await expectCardCoversPage(page);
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
  // Once the comic font has arrived the card is placed again, so its box is
  // measured with the words as they are really drawn.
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
  await expect(reader.getByRole('button', { name: /From the start/ })).toHaveCount(0);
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
  // 4. "◀ Back to page N": the last page's number, a normal 44 px button, and
  // its spoken name is its own visible words (no aria-label override).
  const back = card.getByRole('button', { name: BACK_WORDS });
  await expect(back).toHaveText('◀ Back to page 3');
  await expect(back).toBeVisible();
  expect(await back.evaluate((b) => b.getAttribute('aria-label'))).toBeNull();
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
  await expect(card.getByRole('button', { name: BACK_WORDS })).toHaveText(`◀ Back to page ${lastPage}`);

  await card.getByRole('button', { name: BACK_WORDS }).click();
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
  const reader = await openReaderHere(page);
  const card = await openCard(page, reader);
  const by = card.locator('.export-end-by');
  await expect(by).toBeVisible();
  await expect(by).toHaveText('By Captain Ink');
  expect(await by.evaluate((n) => getComputedStyle(n).fontSize)).toBe('20px');
  // The heading is still the biggest thing on the card with the credit line.
  expect((await cardTextSizes(page)).headingIsBiggest).toBe(true);
});

test('Read again lands on Next, and Panel by panel keeps focus on its own button', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, `the laptop window only (${testInfo.project.name})`);
  const reader = await openReader(page);
  const card = await openCard(page, reader);
  await card.getByRole('button', { name: '🔁 Read again' }).click();
  await expect(reader.locator('.export-reader-end')).toHaveCount(0);
  await expect(reader.locator('.export-reader-count')).toHaveText(/^Page 1 \//);
  // Focus is on a button, not dropped onto the reader's own box.
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('Next page ▶');

  // Now Panel by panel, pressed while the card is up: the button stays on
  // screen, so it keeps the focus.
  await openCard(page, reader);
  const whole = reader.locator('.export-reader-bar').getByRole('button', { name: /^(Panel by panel|Whole page)$/ });
  await expect(whole).toHaveText('Panel by panel');
  await whole.click();
  await expect(reader.locator('.export-reader-end')).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('Whole page');
  expect(await page.evaluate(() => Boolean(document.activeElement.closest('.export-reader-bar')))).toBe(true);
});

test('an error from a card button is read on the card itself, not painted under it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, `the laptop window only (${testInfo.project.name})`);
  const reader = await openReader(page);
  const card = await openCard(page, reader);
  // A full disk: every write to the browser's store is refused, so the card's
  // ✨ Make another episode cannot keep this comic and has to say so.
  await page.evaluate(() => {
    globalThis.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await card.getByRole('button', { name: '✨ Make another episode' }).click();
  await page.locator('dialog.export-dialog').getByRole('button', { name: '✨ Yes, start it' }).click();

  const note = reader.locator('.export-reader-note');
  await expect(note).toHaveText(/the new episode did not start/);
  // The note lives on the card now ...
  await expect(card.locator('.export-reader-note')).toHaveCount(1);
  // ... in the card's own ink, not the yellow line of the dark stage ...
  expect(await note.evaluate((n) => getComputedStyle(n).color)).toBe('rgb(47, 42, 63)');
  // ... and the pixels at its centre are its own: a pointer there hits the
  // note, not the opaque card that used to paint over it.
  const spot = await noteIsOnTop(note);
  expect(spot.onTop, `the note is painted under ${spot.hit}`).toBe(true);
  // It is on screen, inside the card's visible box.
  const boxes = await page.evaluate(() => {
    const n = document.querySelector('.export-reader-note').getBoundingClientRect();
    const c = document.querySelector('.export-reader-end').getBoundingClientRect();
    return { note: { top: n.top, bottom: n.bottom }, card: { top: c.top, bottom: c.bottom } };
  });
  expect(boxes.note.top).toBeGreaterThanOrEqual(boxes.card.top - 0.5);
  expect(boxes.note.bottom).toBeLessThanOrEqual(boxes.card.bottom + 0.5);

  // Back on the page, the note line is the reader's own again, on the stage.
  await card.getByRole('button', { name: BACK_WORDS }).click();
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => {
    const n = document.querySelector('.export-reader-note');
    return Boolean(n && n.parentElement && n.parentElement.classList.contains('export-reader-stage'));
  })).toBe(true);
});

for (const shape of ['wide', 'square']) {
  test(`the card covers the page of a ${shape} comic`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== LAPTOP, `the laptop window only (${testInfo.project.name})`);
    await page.goto('/');
    await page.locator('#stage canvas.lower-canvas').waitFor({ timeout: 20000 });
    await startNewComic(page, shape);
    const reader = await openReaderHere(page);
    const card = await openCard(page, reader);

    // The page really is that shape (a Wide page is a film frame, a Square
    // page a photo), and the card takes its whole box.
    const state = await expectCardCoversPage(page);
    const ratio = state.page.width / state.page.height;
    if (shape === 'wide') expect(ratio, 'a Wide page').toBeGreaterThan(1.3);
    else expect(ratio, 'a Square page').toBeCloseTo(1, 1);
    expect(state.pageVisibility).toBe('hidden');
    expect(state.card.left).toBeGreaterThanOrEqual(-0.5);
    expect(state.card.top).toBeGreaterThanOrEqual(-0.5);
    expect(state.card.right).toBeLessThanOrEqual(state.vw + 0.5);
    expect(state.card.bottom).toBeLessThanOrEqual(state.vh + 0.5);
    // 56 px heading, the biggest words on the card, as on the sample.
    const text = await cardTextSizes(page);
    expect(text.headingSize).toBe(56);
    expect(text.headingIsBiggest).toBe(true);
    // It names its one page, and Back brings the page's bar back.
    const back = card.getByRole('button', { name: BACK_WORDS });
    await expect(back).toHaveText('◀ Back to page 1');
    await back.click();
    await expect(card).toHaveCount(0);
    await expect(reader.getByRole('button', { name: /The end ▶/ })).toBeVisible();
  });
}

// ---------------------------------------------------------------------------
// The phones, the tablet, and a phone held sideways
// ---------------------------------------------------------------------------

test('on a phone the card covers the page, scales its heading down and still fits without scrolling', async ({ page }, testInfo) => {
  const view = page.viewportSize();
  test.skip(!isPhoneSize(view) || view.height < 500, `an upright phone window only (${testInfo.project.name} ${view.width}x${view.height})`);
  const reader = await openReader(page);
  const next = await readToTheEnd(reader);
  const before = await barState(page);
  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();

  const state = await expectCardCoversPage(page);
  // Nothing of the page shows behind it.
  expect(state.pageVisibility).toBe('hidden');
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
  const back = card.getByRole('button', { name: BACK_WORDS });
  await expect(back).toHaveText('◀ Back to page 3');
  expect(await back.evaluate((b) => b.getAttribute('aria-label'))).toBeNull();
  expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44);

  // One set of choices: the bar hides its copies (a phone keeps "From the
  // start" in its bottom bar, so the whole reader is asked), Close stays.
  const bar = reader.locator('.export-reader-bar');
  const top = reader.locator('.export-reader-top');
  await expect(bar.getByRole('button', { name: /The end ▶/ })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: /Make another episode/ })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: /From the start/ })).toHaveCount(0);
  expect(await page.evaluate(() => [...document.querySelectorAll('.export-reader-bar button')]
    .filter((b) => b.hidden).map((b) => b.textContent.trim()))).toEqual(expect.arrayContaining(['⏮ From the start']));
  await expect(top.getByRole('button', { name: '✖ Close' })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('🔁 Read again');

  // Back brings the page's own bar back.
  await back.click();
  await expect(card).toHaveCount(0);
  expect(await barState(page)).toEqual(before);
});

test('on a tablet the card covers the page and keeps the 56 px heading', async ({ page }, testInfo) => {
  const view = page.viewportSize();
  test.skip(testInfo.project.name === LAPTOP || isPhoneSize(view) || view.height < 500,
    `the tablet window only (${testInfo.project.name} ${view.width}x${view.height})`);
  const reader = await openReader(page);
  const next = await readToTheEnd(reader);
  const before = await barState(page);
  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();

  const state = await expectCardCoversPage(page);
  expect(state.pageVisibility).toBe('hidden');
  expect(state.fit.scroll, 'the card needs no scrolling on a tablet').toBeLessThanOrEqual(state.fit.client + 1);
  expect(state.card.left).toBeGreaterThanOrEqual(-0.5);
  expect(state.card.top).toBeGreaterThanOrEqual(-0.5);
  expect(state.card.right).toBeLessThanOrEqual(state.vw + 0.5);
  expect(state.card.bottom).toBeLessThanOrEqual(state.vh + 0.5);
  expect(state.card.bottom).toBeLessThanOrEqual(state.stage.bottom + 0.5);

  // A tablet's window is big enough for the laptop's own heading: 56 px,
  // Bangers, the biggest words on the card.
  const text = await cardTextSizes(page);
  expect(text.headingSize, 'the tablet keeps the 56 px heading').toBe(56);
  expect(text.headingFamily).toContain('Bangers');
  expect(text.headingCentred).toBe('center');
  expect(text.headingIsBiggest).toBe(true);
  await expect(card.locator('.export-end-by')).toBeHidden();

  // One set of choices across the whole reader, and the card's own buttons.
  const bar = reader.locator('.export-reader-bar');
  await expect(bar.getByRole('button', { name: /The end ▶/ })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: /Make another episode/ })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: /From the start/ })).toHaveCount(0);
  await expect(reader.locator('.export-reader-top').getByRole('button', { name: '✖ Close' })).toBeVisible();
  for (const label of ['🔁 Read again', '📄 Save PDF', '✨ Make another episode']) {
    const button = card.getByRole('button', { name: label });
    await expect(button).toBeVisible();
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  const back = card.getByRole('button', { name: BACK_WORDS });
  await expect(back).toHaveText('◀ Back to page 3');
  expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44);

  // Back restores the page's own bar.
  await back.click();
  await expect(card).toHaveCount(0);
  expect(await barState(page)).toEqual(before);
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('The end ▶');
});

test('a phone held sideways (or a short window): the card scrolls from its top and never clips its heading', async ({ page }, testInfo) => {
  const view = page.viewportSize();
  test.skip(view.height >= 500, `a short window only (${testInfo.project.name} ${view.width}x${view.height})`);
  const reader = await openReader(page);
  const next = await readToTheEnd(reader);
  const before = await barState(page);
  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();

  const state = await expectCardCoversPage(page);
  expect(state.pageVisibility).toBe('hidden');
  expect(state.card.left).toBeGreaterThanOrEqual(-0.5);
  expect(state.card.top).toBeGreaterThanOrEqual(-0.5);
  expect(state.card.right).toBeLessThanOrEqual(state.vw + 0.5);
  expect(state.card.bottom).toBeLessThanOrEqual(state.vh + 0.5);

  // The heading is the card's first words, whole and inside the card's visible
  // box: a card that has to scroll starts from its very top.
  const heading = card.getByRole('heading', { name: '🎉 The End' });
  await expect(heading).toBeVisible();
  const top = await page.evaluate(() => {
    const card = document.querySelector('.export-reader-end');
    const h = card.querySelector('h2');
    const c = card.getBoundingClientRect();
    const b = h.getBoundingClientRect();
    return {
      scrollTop: card.scrollTop,
      cardTop: c.top,
      cardBottom: c.bottom,
      headTop: b.top,
      headBottom: b.bottom,
      size: parseFloat(getComputedStyle(h).fontSize),
      family: getComputedStyle(h).fontFamily,
    };
  });
  expect(top.scrollTop, 'the card starts at its top').toBe(0);
  expect(top.headTop).toBeGreaterThanOrEqual(top.cardTop);
  expect(top.headBottom, 'the heading is not clipped by the card edges').toBeLessThanOrEqual(top.cardBottom);
  // The heading is sized by the window's height as well as its width: on a
  // short window it is the height that pulls it down.
  expect(top.size).toBeLessThan(56);
  expect(top.size).toBeGreaterThanOrEqual(18);
  expect(top.size).toBeLessThanOrEqual(Math.ceil(state.vh * 0.07));
  expect(top.family).toContain('Bangers');

  // Buttons stay finger-sized even here.
  const back = card.getByRole('button', { name: BACK_WORDS });
  await expect(back).toHaveText('◀ Back to page 3');
  for (const label of ['🔁 Read again', '📄 Save PDF', '✨ Make another episode']) {
    const button = card.getByRole('button', { name: label });
    expect((await button.boundingBox()).height, `${label} is a finger-sized button`).toBeGreaterThanOrEqual(44);
  }
  // When the words do not fit, the card scrolls (down to its last button) and
  // still never clips the heading: scrolling back up shows it whole again.
  if (state.fit.scroll > state.fit.client + 1) {
    const reached = await card.evaluate((c) => {
      c.scrollTop = c.scrollHeight;
      const last = c.querySelector('.export-end-buttons button:last-child');
      const cb = c.getBoundingClientRect();
      const lb = last.getBoundingClientRect();
      const fits = lb.top >= cb.top - 0.5 && lb.bottom <= cb.bottom + 0.5;
      c.scrollTop = 0;
      return fits;
    });
    expect(reached, 'the last button can be scrolled into view').toBe(true);
  }
  // Still one set of choices, and Back restores the page's bar.
  await expect(reader.locator('.export-reader-bar').getByRole('button', { name: /The end ▶/ })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: /From the start/ })).toHaveCount(0);
  await back.click();
  await expect(card).toHaveCount(0);
  expect(await barState(page)).toEqual(before);
});
