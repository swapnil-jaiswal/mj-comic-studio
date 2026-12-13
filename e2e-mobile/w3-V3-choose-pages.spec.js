/**
 * Wave 3, piece V3: "Choose pages" in the 📄 Save PDF box (plan C19).
 *
 * A child who wants to share only part of the adventure opens the PDF box, as
 * always, and presses "Choose pages": a numbered little picture of every page
 * with a tick on each, "All" and "None", and a count. The main button then says
 * how many pages the file will hold. Nothing is ticked off by opening it, so a
 * child who never presses it still gets exactly the file the box always made.
 *
 * Everything is pressed through the box's real buttons in a 1366x768 laptop
 * window, on the app's own build, and the file is read back from the download:
 * two pages in means two pages out, and they must be the very pages that were
 * ticked, in page order. Laptop only.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync, unzipSync } from 'fflate';
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

/** The fixture the four-page comic is built from: a real Wide comic. */
const SOURCE = fileURLToPath(new URL('../test/fixtures/wide-3page.comic', import.meta.url));

/** The comic's own name, which the file is named after: "wide-test-comic.pdf". */
const PDF_NAME = 'wide-test-comic.pdf';

/**
 * A four-page comic, built from the Wide fixture so its own format is the real
 * one: an empty cover, a busy story page, the empty cover again, and the page
 * with the character. Page 2 and page 4 are therefore pages a test can tell
 * apart by their pictures alone.
 * @returns {string} the path of the .comic file
 */
function makeFourPageComic() {
  const zipped = unzipSync(new Uint8Array(readFileSync(SOURCE)));
  const comic = JSON.parse(new TextDecoder().decode(zipped['comic.json']));
  const [cover, busy, character] = comic.pages;
  /** A copy of a page with ids of its own, so no two pages are the same page. */
  const copy = (page, suffix) => ({
    ...structuredClone(page),
    id: `${page.id}${suffix}`,
    objects: (page.objects || []).map((object) => ({ ...object, id: `${object.id}${suffix}` })),
  });
  comic.id = `${comic.id}_four`;
  comic.pages = [cover, busy, copy(cover, '_b'), copy(character, '_b')];
  const json = new TextEncoder().encode(JSON.stringify(comic));
  const dir = mkdtempSync(join(tmpdir(), 'w3-V3-'));
  const file = join(dir, 'four-pages.comic');
  writeFileSync(file, Buffer.from(zipSync({ 'comic.json': json })));
  return file;
}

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
 * Open the four-page comic through the child's own "📂 Open file" button.
 * @param {import('@playwright/test').Page} page
 */
async function openFourPages(page) {
  await page.goto('/');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#open-file').click(),
  ]);
  await chooser.setFiles(makeFourPageComic());
  await expect(page.locator('.page-thumb')).toHaveCount(4);
}

/** Open the Save PDF box from the rail's own tile. */
async function openPdfBox(page) {
  await page.locator('#tools button[data-tool="export-pdf"]').click();
  const box = page.locator('dialog.pdf-dialog');
  await expect(box).toBeVisible();
  return box;
}

/**
 * Press the box's main button and read the PDF that comes out.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} box
 */
async function makePdf(page, box) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    box.getByRole('button', { name: /Make PDF/ }).click(),
  ]);
  const bytes = readFileSync(await download.path());
  return { bytes, name: download.suggestedFilename() };
}

/** How many pages a PDF holds, from its page tree's MediaBoxes. */
function pageCount(bytes) {
  return (bytes.toString('latin1').match(/\/MediaBox/g) || []).length;
}

/**
 * Every picture in a PDF, in page order: the JPEG bytes of each one. Each page
 * of the writer's file is one DCTDecode image, so this reads them straight out
 * of the object table.
 * @param {Buffer} bytes
 * @returns {Buffer[]}
 */
function pictures(bytes) {
  const head = Buffer.from('/Filter /DCTDecode /Length ');
  const tail = Buffer.from(' >>\nstream\n');
  const out = [];
  let at = bytes.indexOf(head);
  while (at !== -1) {
    const lengthAt = at + head.length;
    const streamAt = bytes.indexOf(tail, lengthAt);
    expect(streamAt).toBeGreaterThan(lengthAt);
    const length = Number(bytes.subarray(lengthAt, streamAt).toString('latin1'));
    const start = streamAt + tail.length;
    out.push(bytes.subarray(start, start + length));
    at = bytes.indexOf(head, start + length);
  }
  return out;
}

/** A fingerprint of one picture, byte for byte. @param {Buffer} picture */
function fingerprint(picture) {
  return createHash('sha256').update(picture).digest('hex');
}

test('the box makes the whole comic unless pages are chosen', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openFourPages(page);
  const box = await openPdfBox(page);

  // Exactly the box it always was: one press, every page, the same name.
  await expect(box.getByRole('button', { name: '📄 Make PDF' })).toBeVisible();
  await expect(box.locator('.pdf-choose')).toBeHidden();

  const made = await makePdf(page, box);
  expect(made.name).toBe(PDF_NAME);
  expect(pageCount(made.bytes)).toBe(4);
  const shots = pictures(made.bytes);
  expect(shots).toHaveLength(4);
  // The four pages really are four different pictures.
  expect(new Set(shots.map(fingerprint)).size).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test('the tick sits under the picture, beside its number, and never on it', async ({ page }) => {
  // Round 4, X3a: the tick used to be drawn over the picture's top-left
  // corner, on the very page a child is choosing by. It now shares one row
  // under the picture with the page's number, centred, and the whole tile is
  // still the one 44 px label that ticks it.
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openFourPages(page);
  const box = await openPdfBox(page);
  await box.getByRole('button', { name: 'Choose pages' }).click();
  const tiles = box.locator('.pdf-choose-item');
  await expect(tiles).toHaveCount(4);

  for (let index = 0; index < 4; index += 1) {
    const tile = tiles.nth(index);
    const pic = await tile.locator('.pdf-choose-pic').boundingBox();
    const tick = await tile.locator('.pdf-choose-tick').boundingBox();
    const num = await tile.locator('.pdf-choose-num').boundingBox();
    const label = await tile.boundingBox();
    // Under the picture: nothing of the tick is over it.
    expect(tick.y).toBeGreaterThanOrEqual(pic.y + pic.height - 0.5);
    // Beside the number, on its row.
    expect(tick.x + tick.width).toBeLessThanOrEqual(num.x + 1);
    expect(Math.abs((tick.y + tick.height / 2) - (num.y + num.height / 2))).toBeLessThanOrEqual(5);
    // The pair is centred under the picture.
    const rowMiddle = (tick.x + num.x + num.width) / 2;
    expect(Math.abs(rowMiddle - (pic.x + pic.width / 2))).toBeLessThanOrEqual(6);
    // Still one label, and still a finger's target.
    expect(label.width).toBeGreaterThanOrEqual(44);
    expect(label.height).toBeGreaterThanOrEqual(44);
  }
  // A thumb on the picture still ticks the page: the tile is the label.
  const picture = tiles.nth(2).locator('.pdf-choose-pic');
  await picture.click();
  await expect(box.getByRole('checkbox', { name: 'Page 3' })).not.toBeChecked();
  await expect(box.locator('.pdf-choose-count')).toHaveText('3 of 4 pages');
  expect(errors).toEqual([]);
});

test('two pages ticked make a two-page file of those very pages', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openFourPages(page);
  const box = await openPdfBox(page);

  // The whole comic first, so the two chosen pages can be held against it.
  const whole = await makePdf(page, box);
  expect(pageCount(whole.bytes)).toBe(4);
  const everyPage = pictures(whole.bytes).map(fingerprint);

  // The same box again ("Saved ✓" keeps it open), and its page door.
  await box.getByRole('button', { name: 'Close' }).click();
  await expect(box).toBeHidden();
  const again = await openPdfBox(page);
  await again.getByRole('button', { name: 'Choose pages' }).click();
  await expect(again.getByRole('button', { name: 'Choose pages' })).toHaveAttribute('aria-expanded', 'true');

  // A numbered picture with a tick on each, all of them in.
  const ticks = again.locator('.pdf-choose-tick');
  await expect(ticks).toHaveCount(4);
  for (const name of ['Page 1', 'Page 2', 'Page 3', 'Page 4']) {
    await expect(again.getByRole('checkbox', { name })).toBeChecked();
  }
  await expect(again.locator('.pdf-choose-count')).toHaveText('4 of 4 pages');
  await expect(again.getByRole('button', { name: 'Make PDF from 4 pages' })).toBeVisible();
  // The pictures really are drawn, one at a time, by the app's own page drawing.
  await expect(again.locator('.pdf-choose-img').first()).toHaveAttribute('src', /^blob:/);
  await expect(again.locator('.pdf-choose-img')).toHaveCount(4);

  // A tick is a 44 px target, and the keyboard works it like a mouse.
  const target = await again.locator('.pdf-choose-item').nth(1).boundingBox();
  expect(target.width).toBeGreaterThanOrEqual(44);
  expect(target.height).toBeGreaterThanOrEqual(44);

  // Page 1 off with the mouse, page 3 off with the keyboard: pages 2 and 4 stay.
  await again.getByRole('checkbox', { name: 'Page 1' }).uncheck();
  await again.getByRole('checkbox', { name: 'Page 3' }).focus();
  await page.keyboard.press('Space');
  await expect(again.getByRole('checkbox', { name: 'Page 3' })).not.toBeChecked();
  await expect(again.locator('.pdf-choose-count')).toHaveText('2 of 4 pages');

  const main = again.getByRole('button', { name: 'Make PDF from 2 pages' });
  await expect(main).toBeVisible();
  const chosen = await makePdf(page, again);
  // The same comic, so the same name.
  expect(chosen.name).toBe(PDF_NAME);
  expect(pageCount(chosen.bytes)).toBe(2);
  const made = pictures(chosen.bytes).map(fingerprint);
  // Pages 2 and 4, in page order, and no other page at all.
  expect(made).toEqual([everyPage[1], everyPage[3]]);
  expect(made[0]).not.toBe(made[1]);

  // The comic itself is untouched: four pages, still in the strip.
  await again.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.page-thumb')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('"None" waits, and says what for', async ({ page }) => {
  await openFourPages(page);
  const box = await openPdfBox(page);
  await box.getByRole('button', { name: 'Choose pages' }).click();
  await box.getByRole('button', { name: 'None' }).click();

  await expect(box.locator('.pdf-choose-count')).toHaveText('0 of 4 pages');
  await expect(box.locator('.pdf-choose-hint')).toBeVisible();
  await expect(box.locator('.pdf-choose-hint')).toHaveText('Pick a page first.');
  await expect(box.locator('.pdf-action')).toBeDisabled();

  // Tucked away, the box still says why its button waits.
  await box.getByRole('button', { name: 'Choose pages' }).click();
  await expect(box.locator('.pdf-choose-hint')).toBeHidden();
  await expect(box.locator('.pdf-action')).toBeDisabled();
  await expect(box.getByText('Pick a page first.').filter({ visible: true })).toHaveCount(1);
  await box.getByRole('button', { name: 'Choose pages' }).click();
  await expect(box.getByText('Pick a page first.').filter({ visible: true })).toHaveCount(1);

  // "All" brings every page back, and the box can make the file again.
  await box.getByRole('button', { name: 'All' }).click();
  await expect(box.locator('.pdf-choose-count')).toHaveText('4 of 4 pages');
  await expect(box.locator('.pdf-choose-hint')).toBeHidden();
  await expect(box.getByRole('button', { name: 'Make PDF from 4 pages' })).toBeEnabled();
});
