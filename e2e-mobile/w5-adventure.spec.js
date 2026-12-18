/**
 * W5 (Fable N5, Astra N3): the 4-page adventure's heroes are picture cards
 * (about 72 px pictures, the name under each, four to a row, a tick on the
 * chosen one) that fit the laptop without scrolling and phones without
 * overflow; in adventure mode the hint says "Pick a hero and a place" and the
 * toggle back says "◀ Back to my panels", with the typed panels kept.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
const PHONE_PROJECT = 'chromium-pixel-412x915';

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
});

/** Open the sample comic's storyboard dialog. */
async function openStoryboard(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('#tools button[data-tool="storyboard"]').click();
  const dialog = page.locator('.storyboard-dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test('laptop: hero picture cards, adventure words, and the dialog still fits 1366x768', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openStoryboard(page);

  // Type a panel first, to check the draft survives a trip into the adventure.
  const first = dialog.locator('.storyboard-field').first();
  await first.fill('Robo finds a map');
  await dialog.getByRole('button', { name: '📖 4-page adventure' }).click();

  await expect(dialog.locator('.storyboard-hint')).toHaveText('Pick a hero and a place');
  const back = dialog.getByRole('button', { name: '◀ Back to my panels' });
  await expect(back).toBeVisible();
  await expect(back).toHaveAttribute('aria-expanded', 'true');

  const cards = dialog.locator('.storyboard-heroes .storyboard-pick');
  const count = await cards.count();
  expect(count).toBeGreaterThanOrEqual(8);

  // Four to a row, each picture about 72 px with the name under it.
  const layout = await dialog.evaluate(() => {
    const row = document.querySelector('.storyboard-heroes');
    const all = [...row.querySelectorAll('.storyboard-pick')];
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom };
    };
    return {
      heroLabel: row.querySelector('.storyboard-count-label').textContent,
      heads: all.slice(0, 5).map(box),
      pictures: all.map((card) => box(card.querySelector('.storyboard-pick-picture'))),
      names: all.map((card) => box(card.querySelector('.storyboard-pick-name'))),
      cards: all.map(box),
    };
  });
  expect(layout.heroLabel).toBe('🦸 Pick your hero');
  // The first four cards share one row and the fifth starts the next row.
  for (let i = 1; i < 4; i += 1) expect(Math.abs(layout.heads[i].y - layout.heads[0].y)).toBeLessThanOrEqual(1);
  expect(layout.heads[4].y).toBeGreaterThan(layout.heads[0].bottom);
  for (let i = 0; i < layout.cards.length; i += 1) {
    const card = layout.cards[i];
    const picture = layout.pictures[i];
    const name = layout.names[i];
    // A finger's target, and a picture a child can tell heroes apart by.
    expect(card.w).toBeGreaterThanOrEqual(44);
    expect(card.h).toBeGreaterThanOrEqual(44);
    expect(picture.w).toBeGreaterThanOrEqual(64);
    expect(picture.w).toBeLessThanOrEqual(80);
    expect(Math.abs(picture.w - picture.h)).toBeLessThanOrEqual(2);
    // The name is under the picture, centred in the card.
    expect(name.y).toBeGreaterThanOrEqual(picture.bottom - 1);
    const cardMid = card.x + card.w / 2;
    const nameMid = name.x + name.w / 2;
    expect(Math.abs(cardMid - nameMid)).toBeLessThanOrEqual(2);
  }

  // The tick is on the chosen card alone.
  const tick = (i) => cards.nth(i).locator('.storyboard-pick-tick')
    .evaluate((node) => getComputedStyle(node).visibility);
  expect(await tick(0)).toBe('hidden');
  await cards.nth(0).click();
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'true');
  expect(await tick(0)).toBe('visible');
  expect(await tick(1)).toBe('hidden');
  await cards.nth(1).click();
  await expect(cards.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'false');
  expect(await tick(1)).toBe('visible');
  expect(await tick(0)).toBe('hidden');

  // The whole adventure fits the laptop screen, with nothing to scroll.
  const make = dialog.getByRole('button', { name: '✅ Make my 4 pages' });
  await expect(make).toBeInViewport();
  const fit = await dialog.evaluate((box) => {
    const kit = box.querySelector('.storyboard-kit');
    const foot = box.querySelector('.storyboard-foot');
    const makeButton = [...box.querySelectorAll('button')].find((b) => b.textContent === '✅ Make my 4 pages');
    const hint = box.querySelector('.storyboard-hint');
    const r = box.getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      dialogScroll: box.scrollHeight - box.clientHeight,
      kitScroll: kit.scrollHeight - kit.clientHeight,
      makeLeft: Math.round(makeButton.getBoundingClientRect().left),
      hintLeft: Math.round(hint.getBoundingClientRect().left),
      inFoot: foot.contains(makeButton),
    };
  });
  expect(fit.top).toBeGreaterThanOrEqual(0);
  expect(fit.bottom).toBeLessThanOrEqual(768);
  expect(fit.dialogScroll).toBeLessThanOrEqual(1);
  expect(fit.kitScroll).toBeLessThanOrEqual(1);
  expect(fit.inFoot).toBe(true);
  expect(fit.makeLeft).toBe(fit.hintLeft);

  // Back to the panels: the words return and the typed panel is still there.
  await back.click();
  await expect(dialog.locator('.storyboard-hint'))
    .toHaveText('Type what happens in each panel. The app draws the pages, bubbles and people.');
  await expect(dialog.getByRole('button', { name: '📖 4-page adventure' })).toBeVisible();
  await expect(dialog.locator('.storyboard-field').first()).toHaveValue('Robo finds a map');
  await expect(dialog.locator('.storyboard-summary')).toHaveText('1 panel → 1 page');
  expect(errors).toEqual([]);
});

test('phone: the hero cards stay inside the dialog and the adventure words work', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== PHONE_PROJECT, `the phone window only (${testInfo.project.name})`);
  await page.goto('/');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.locator('button[data-tool="storyboard"]').click();
  const dialog = page.locator('.storyboard-dialog');
  await expect(dialog).toBeVisible();
  const first = dialog.locator('.storyboard-field').first();
  await first.fill('A big splash');
  await dialog.getByRole('button', { name: '📖 4-page adventure' }).click();

  await expect(dialog.locator('.storyboard-hint')).toHaveText('Pick a hero and a place');
  await expect(dialog.getByRole('button', { name: '◀ Back to my panels' })).toBeVisible();
  const cards = dialog.locator('.storyboard-heroes .storyboard-pick');
  expect(await cards.count()).toBeGreaterThanOrEqual(8);
  const seen = await dialog.evaluate((box) => {
    const all = [...box.querySelectorAll('.storyboard-heroes .storyboard-pick')];
    const r = box.getBoundingClientRect();
    return {
      dialogScrollX: box.scrollWidth - box.clientWidth,
      pageScrollX: document.documentElement.scrollWidth - window.innerWidth,
      cards: all.map((card) => {
        const b = card.getBoundingClientRect();
        const name = card.querySelector('.storyboard-pick-name').getBoundingClientRect();
        const picture = card.querySelector('.storyboard-pick-picture').getBoundingClientRect();
        return { w: b.width, h: b.height, right: b.right, nameRight: name.right, picW: picture.width, left: r.left };
      }),
    };
  });
  expect(seen.dialogScrollX).toBeLessThanOrEqual(1);
  expect(seen.pageScrollX).toBeLessThanOrEqual(1);
  for (const card of seen.cards) {
    expect(card.w).toBeGreaterThanOrEqual(44);
    expect(card.h).toBeGreaterThanOrEqual(44);
    expect(card.picW).toBeGreaterThanOrEqual(40);
    // Neither the card nor its name runs past the dialog's edge.
    expect(card.nameRight).toBeLessThanOrEqual(card.right + 1);
    expect(card.right).toBeLessThanOrEqual(seen.cards[0].left + 412);
  }

  await dialog.getByRole('button', { name: '◀ Back to my panels' }).click();
  await expect(dialog.locator('.storyboard-hint'))
    .toHaveText('Type what happens in each panel. The app draws the pages, bubbles and people.');
  await expect(dialog.getByRole('button', { name: '📖 4-page adventure' })).toBeVisible();
  await expect(dialog.locator('.storyboard-field').first()).toHaveValue('A big splash');
});
