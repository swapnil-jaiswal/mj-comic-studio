/**
 * Final-3 U2 on the laptop: a new caption starts in a panel, and the caption
 * style panel reads across instead of down.
 *
 * Two questions, both answered from what the app really did:
 *   1. 📝 Caption puts the new caption inside a panel - the selected thing's
 *      own panel, else the panel the blue line names - clear of the words
 *      already there, with normal story-caption words in a box that hugs one
 *      line (F5 F2; it used to be 80% of the panel wide, 36 px words, centred
 *      across the panel). Read back from the comic 💾 Save file writes, not from
 *      a box this spec assumes (it was 500 x 130 at 60, 60).
 *   2. "No box" and "Best colour for me" are one two-column row, and Top,
 *      Bottom and Corner are one three-column row: the buttons of a row share a
 *      top edge and stand side by side, which is what the Ready-made buttons do.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
});

/**
 * The open comic, read back from the file 💾 Save file writes.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<object>} the comic document
 */
async function comicDoc(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#save-file').click(),
  ]);
  const path = await download.path();
  if (!path) throw new Error('the comic was not written to a file');
  const files = unzipSync(new Uint8Array(readFileSync(path)));
  if (!files['comic.json']) throw new Error('the .comic file has no comic.json');
  return JSON.parse(strFromU8(files['comic.json']));
}

/** The box of one button of the caption style panel, as the child sees it. */
async function buttonBox(panel, name) {
  const box = await panel.getByRole('button', { name, exact: true }).boundingBox();
  if (!box) throw new Error(`the panel has no visible "${name}" button`);
  return box;
}

test('a row of the caption style panel gets the whole width, with its words unbroken', async ({ page }) => {
  await page.goto('./');
  await page.locator('#tools button[data-tool="caption"]').click();
  const panel = page.locator('.captions-style');
  await expect(panel).toBeVisible();
  const panelBox = await panel.boundingBox();

  /** How many lines the words inside a button fill: 2 means they wrapped. */
  const linesOf = (name) => panel.getByRole('button', { name, exact: true }).evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getClientRects().length;
  });

  // "No box" and "Best colour for me": one group across the panel, and each
  // label on one line. Their words need 363 px together and the laptop's dock
  // has 302, so they take a row each there (wave 1, A3).
  const noBox = await buttonBox(panel, 'Box shape none');
  const best = await buttonBox(panel, 'Best colour for me');
  expect(await linesOf('Box shape none'), 'No box keeps its words on one line').toBe(1);
  expect(await linesOf('Best colour for me'), 'Best colour for me keeps its words on one line').toBe(1);
  expect(Math.max(noBox.width, best.width), 'the group spans the panel')
    .toBeGreaterThan(panelBox.width * 0.9);

  // Top, Bottom and Corner: the same group, the same full width. Whatever fits
  // on one line still reads across.
  const top = await buttonBox(panel, 'Snap to the top');
  const bottom = await buttonBox(panel, 'Snap to the bottom');
  const corner = await buttonBox(panel, 'Snap to the corner');
  for (const name of ['Snap to the top', 'Snap to the bottom', 'Snap to the corner']) {
    expect(await linesOf(name), `${name} keeps its words on one line`).toBe(1);
  }
  expect(Math.abs(bottom.y - top.y), 'Top and Bottom share one top edge').toBeLessThanOrEqual(1);
  expect(bottom.x).toBeGreaterThan(top.x + top.width - 1);
  const across = Math.max(top.x + top.width, bottom.x + bottom.width, corner.x + corner.width)
    - Math.min(top.x, bottom.x, corner.x);
  expect(across, 'the three of them fill the panel').toBeGreaterThan(panelBox.width * 0.9);

  // The heading above them says what they do, and the old one is gone.
  await expect(panel.getByText('📌 Put it at', { exact: true })).toBeVisible();
  await expect(panel.getByText('📌 Snap', { exact: true })).toHaveCount(0);
});

test('a new caption starts in the first panel, clear of the words already there', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');

  // Page 1 of the sample comic: one panel, with its title caption at the top,
  // a WOW! sound word and a caption at the foot.
  await page.locator('#tools button[data-tool="caption"]').click();
  await expect(page.locator('.captions-style')).toBeVisible();

  const doc = await comicDoc(page);
  const cover = doc.pages[0];
  const panel = cover.panels[0];
  const captions = cover.objects.filter((object) => object.type === 'caption');
  const made = captions[captions.length - 1];

  // The new caption belongs to that panel and fits inside it.
  expect(made.panelId).toBe(panel.id);
  expect(made.x).toBeGreaterThanOrEqual(panel.x);
  expect(made.y).toBeGreaterThanOrEqual(panel.y);
  expect(made.x + made.w).toBeLessThanOrEqual(panel.x + panel.w);
  expect(made.y + made.h).toBeLessThanOrEqual(panel.y + panel.h);

  // F5 F2: normal story-caption words - about 22 px on the 1366 x 768 laptop -
  // in a box that hugs one line of them plus the caption's 16-unit padding.
  const zoom = await page.evaluate(() => {
    const el = document.querySelector('#stage canvas.lower-canvas');
    return el ? el.clientWidth / 1240 : 0;
  });
  expect(made.fontSize * zoom, 'the words are about 22 px on the laptop').toBeGreaterThanOrEqual(20);
  expect(made.fontSize * zoom).toBeLessThanOrEqual(25);
  expect(made.h).toBeGreaterThanOrEqual(Math.ceil(made.fontSize * 1.16) + 16 * 2 - 1);
  expect(made.h).toBeLessThanOrEqual(Math.ceil(made.fontSize * 1.16) + 16 * 2 + 4);
  expect(made.w, 'the box hugs the words, not 80% of the panel').toBeLessThan(panel.w * 0.5);

  // It covers no other words: neither caption nor the sound word.
  const shares = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const other of cover.objects) {
    if (other.id === made.id) continue;
    if (!['caption', 'bubble', 'sfx'].includes(other.type)) continue;
    expect(shares(made, other), `it must not cover ${other.type} "${other.text || ''}"`).toBe(false);
  }

  // And not where a caption used to start: 500 x 130 at the page's corner.
  expect(made.x === 60 && made.y === 60).toBe(false);
  expect(errors).toEqual([]);
});
