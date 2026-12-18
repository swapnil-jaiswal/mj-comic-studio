/**
 * W4 (P6): the four choices of "✨ Make with ChatGPT" on the laptop (1366 x 768)
 * and on a narrow phone (412 x 915).
 *
 *   - a 2 x 2 grid of equal cards on the laptop, so no choice sits alone
 *     beside a hole;
 *   - the object and the sticker say in plain words what each one is for;
 *   - the whole dialog still fits the 768 px laptop window, with the pick step
 *     needing no scroll;
 *   - on a narrow phone the four cards stack in one column and stay inside it.
 */
import { test, expect } from '@playwright/test';
import { openTool } from './joined.js';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
const PHONE_PROJECT = 'chromium-pixel-412x915';

test.beforeEach(async ({ page, context }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
});

/** Open ✨ Make with ChatGPT on its pick step. */
async function openPicker(page) {
  await page.goto('/');
  await openTool(page, 'ai-picture');
  const dialog = page.getByRole('dialog', { name: 'Make with ChatGPT' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.aipic-cards .aipic-card')).toHaveCount(4);
  return dialog;
}

/** The four cards' boxes, in the page. */
function cardBoxes(page) {
  return page.locator('dialog.aipic-dialog .aipic-cards .aipic-card').evaluateAll((cards) =>
    cards.map((c) => {
      const r = c.getBoundingClientRect();
      return {
        left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height,
        label: c.querySelector('.aipic-card-label').textContent,
        sub: c.querySelector('.aipic-card-sub').textContent,
        words: c.textContent,
      };
    }));
}

const near = (a, b) => Math.abs(a - b) <= 1;

test('laptop: four equal cards in a 2 x 2 grid, and the dialog fits 768 px', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openPicker(page);
  const boxes = await cardBoxes(page);

  // Two columns: card 1 and 2 share a row, so do 3 and 4; card 3 sits under 1.
  expect(near(boxes[0].top, boxes[1].top), 'the first two cards are not on one row').toBe(true);
  expect(near(boxes[2].top, boxes[3].top), 'the last two cards are not on one row').toBe(true);
  expect(boxes[2].top, 'the second row is not below the first').toBeGreaterThan(boxes[0].bottom - 1);
  expect(near(boxes[0].left, boxes[2].left), 'card 3 is not under card 1').toBe(true);
  expect(near(boxes[1].left, boxes[3].left), 'card 4 is not under card 2').toBe(true);
  expect(boxes[1].left).toBeGreaterThan(boxes[0].right - 1);

  // Equal cards: one width and one height for all four, no lone full-width card.
  for (const b of boxes) {
    expect(near(b.width, boxes[0].width), `${b.label} width ${b.width} vs ${boxes[0].width}`).toBe(true);
    expect(near(b.height, boxes[0].height), `${b.label} height ${b.height} vs ${boxes[0].height}`).toBe(true);
    expect(b.height, `${b.label} is under 44 px tall`).toBeGreaterThanOrEqual(44);
  }
  const gridWidth = await page.locator('dialog.aipic-dialog .aipic-cards').evaluate((g) => g.getBoundingClientRect().width);
  expect(boxes[0].width, 'a card spans both columns').toBeLessThan(gridWidth * 0.55);

  // The words a child reads to tell an object and a sticker apart.
  const object = boxes.find((b) => b.label === 'An object');
  const sticker = boxes.find((b) => b.label === 'A sticker');
  expect(object.words).toContain('An object');
  expect(object.sub).toBe('something big in the scene, like a cave, a house or a tree');
  expect(sticker.words).toContain('A sticker');
  expect(sticker.sub).toBe('a small thing to stick on top, like a star or a badge');

  // The whole dialog is inside the 768 px window, and the pick step needs no scroll.
  const dlg = await dialog.boundingBox();
  expect(dlg).toBeTruthy();
  expect(dlg.y).toBeGreaterThanOrEqual(0);
  expect(dlg.y + dlg.height).toBeLessThanOrEqual(768.5);
  const fit = await dialog.evaluate((d) => {
    const body = d.querySelector('.aipic-body');
    const bodyBox = body.getBoundingClientRect();
    const cards = [...d.querySelectorAll('.aipic-cards .aipic-card')].map((c) => c.getBoundingClientRect());
    return {
      needsScroll: body.scrollHeight > body.clientHeight + 1,
      bodyBottom: bodyBox.bottom,
      cardBottoms: cards.map((c) => c.bottom),
      footButtons: [...d.querySelectorAll('.aipic-foot button')].filter((b) => b.offsetParent !== null).length,
    };
  });
  expect(fit.needsScroll, 'the pick step scrolls at 1366x768').toBe(false);
  for (const bottom of fit.cardBottoms) expect(bottom).toBeLessThanOrEqual(fit.bodyBottom + 1);
  expect(fit.footButtons).toBeGreaterThanOrEqual(2);
  await expect(dialog.getByRole('button', { name: /My past requests/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Ideas/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('phone: the four choices stack in one column inside the screen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== PHONE_PROJECT, `the 412 px phone only (${testInfo.project.name})`);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openPicker(page);
  const boxes = await cardBoxes(page);

  // One column: same left, same width, each card below the one before it.
  for (let i = 1; i < boxes.length; i += 1) {
    expect(near(boxes[i].left, boxes[0].left), `card ${i + 1} is not in the same column`).toBe(true);
    expect(near(boxes[i].width, boxes[0].width), `card ${i + 1} has a different width`).toBe(true);
    expect(boxes[i].top, `card ${i + 1} is not below card ${i}`).toBeGreaterThan(boxes[i - 1].bottom - 1);
  }
  // Nothing runs off the side of the phone.
  const view = page.viewportSize();
  const dlg = await dialog.boundingBox();
  expect(dlg.x).toBeGreaterThanOrEqual(0);
  expect(dlg.x + dlg.width).toBeLessThanOrEqual(view.width + 0.5);
  for (const b of boxes) {
    expect(b.left).toBeGreaterThanOrEqual(0);
    expect(b.right).toBeLessThanOrEqual(view.width + 0.5);
    expect(b.height, `${b.label} is under 44 px tall`).toBeGreaterThanOrEqual(44);
  }
  const overflow = await dialog.evaluate((d) => {
    const body = d.querySelector('.aipic-body');
    return body.scrollWidth - body.clientWidth;
  });
  expect(overflow, 'the dialog scrolls sideways on the phone').toBeLessThanOrEqual(1);

  // The two tell-apart lines are the same on the phone.
  const object = boxes.find((b) => b.label === 'An object');
  const sticker = boxes.find((b) => b.label === 'A sticker');
  expect(object.sub).toBe('something big in the scene, like a cave, a house or a tree');
  expect(sticker.sub).toBe('a small thing to stick on top, like a star or a badge');
  expect(errors).toEqual([]);
});
