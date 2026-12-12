/* global document, window, setTimeout, DataTransfer, File, Blob, Event */
/**
 * Item C23: "🖼️ Choose picture" on the "🧩 4 poses at once" step.
 *
 * A child who copies the words into ChatGPT and gets a 2x2 sheet back may save
 * that picture to the phone or the computer instead of pasting it. The new
 * button beside "📋 Copy the words" opens the device's own picture list, and
 * whatever it hands over goes through exactly the same reading as Ctrl+V: the
 * same four previews, the same pose names, the same refusals for a picture
 * that is not a grid or that cannot be read, and the same one-step save.
 *
 * The laptop runs at 1366x768 and must still show the whole step with nothing
 * to scroll; one phone project runs the tap path, because a phone has no
 * keyboard to press Ctrl+V with.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { test, expect } from '@playwright/test';

const LAPTOP = 'chromium-laptop-1366x768';
/** A phone with a finger and no keyboard: the tap path. */
const PHONE = 'chromium-pixel-412x915';
const PAGE = { width: 1240, height: 1754 };
const PASTE_LINE = 'Copy the words, paste them in ChatGPT, then Ctrl+V the picture here or press Choose picture.';
const NOT_A_GRID = "That doesn't look like 4 poses in a grid. Ask ChatGPT again with the words above.";
const READ_FAILED = 'That picture could not be read. Please try another one.';

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/**
 * A PNG drawn by `paint`, in truecolour: `paint(x, y)` returns `[r, g, b]`, or
 * null for plain white. The test carries no picture file of its own.
 * @param {number} width the picture's width in pixels
 * @param {number} height the picture's height in pixels
 * @param {(x: number, y: number) => (number[] | null)} paint
 * @returns {Buffer}
 */
function paintedPng(width, height, paint) {
  const stride = width * 3 + 1; // a filter byte, then three bytes a pixel
  const raw = Buffer.alloc(stride * height, 255);
  for (let y = 0; y < height; y += 1) {
    const row = y * stride;
    raw[row] = 0; // no filter
    for (let x = 0; x < width; x += 1) {
      const colour = paint(x, y);
      if (!colour) continue;
      const at = row + 1 + x * 3;
      raw[at] = colour[0];
      raw[at + 1] = colour[1];
      raw[at + 2] = colour[2];
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits a channel
  header[9] = 2; // truecolour RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const SHEET_COLOURS = [[255, 0, 0], [0, 170, 0], [0, 0, 255], [255, 136, 0]];

/**
 * ChatGPT's answer: a 2x2 grid, one coloured oval standing in each quarter on
 * plain white, so the plain space runs through the middle of the picture.
 * @param {number} [size] the picture's side
 * @returns {Buffer}
 */
function sheetPng(size = 400) {
  const quarter = size / 2;
  return paintedPng(size, size, (x, y) => {
    const across = Math.floor(x / quarter);
    const down = Math.floor(y / quarter);
    const cx = across * quarter + quarter / 2;
    const cy = down * quarter + quarter / 2;
    const dx = (x - cx) / (quarter * 0.25);
    const dy = (y - cy) / (quarter * 0.35);
    if (dx * dx + dy * dy > 1) return null;
    return SHEET_COLOURS[down * 2 + across];
  });
}

/** A single hero standing across the middle of the picture: not a sheet. */
function heroPng(size = 400) {
  const inset = Math.round(size * 0.3);
  return paintedPng(size, size, (x, y) => {
    if (x < inset || x > size - inset) return null;
    if (y < Math.round(size * 0.1) || y > Math.round(size * 0.9)) return null;
    return [51, 102, 204];
  });
}

/** A .comic file with one page and Robo, who has the single pose "Hello". */
function comicFile() {
  // A 300 x 600 pose, the size the comic's own asset record says it is.
  const png = paintedPng(300, 600, (x, y) => (x >= 75 && x < 225 && y >= 60 && y <= 540 ? [40, 40, 160] : null));
  const hash = createHash('sha256').update(png).digest('hex');
  const now = '2026-12-10T10:00:00.000Z';
  const comic = {
    format: 'comic-studio',
    version: 3,
    id: 'comic_w2_r10',
    title: 'Choose picture',
    createdAt: now,
    updatedAt: now,
    page: { ...PAGE },
    credits: [],
    characters: [{ id: 'char_robo', name: 'Robo', style: 'picture', parts: {}, colors: {}, poses: [{ name: 'Hello', hash }] }],
    assets: { [hash]: { hash, mime: 'image/png', width: 300, height: 600 } },
    pages: [{
      id: 'page_w2_r10_1', kind: 'story', layout: '1', titleBar: null, narration: '', dialogue: [], panels: [], objects: [],
    }],
  };
  return Buffer.from(zipSync({
    'comic.json': strToU8(JSON.stringify(comic)),
    [`images/${hash}.png`]: [new Uint8Array(png), { level: 0 }],
  }, { level: 0 }));
}

async function savedComic(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save-file').click()]);
  const zip = unzipSync(new Uint8Array(readFileSync(await download.path())));
  return JSON.parse(strFromU8(zip['comic.json']));
}

/**
 * The "🧩 4 poses at once" step for Robo, from the page that is already open:
 * My stuff, Characters, Robo's card, the four-poses button. The tool is tapped
 * in the Add grid on a phone and on the rail on a laptop.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<import('@playwright/test').Locator>} the step
 */
async function openStepNow(page) {
  const add = page.locator('#mob-add');
  if (await add.isVisible()) {
    await add.click();
    await expect(page.locator('#add-sheet')).toBeVisible();
  }
  await page.locator('#tools button[data-tool="mychars"]').click();
  const dialog = page.locator('dialog.mychars-dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('#mychars-tab-characters').click();
  await dialog.locator('.mychars-card', { hasText: 'Robo' }).getByRole('button', { name: '🧩 4 poses at once' }).click();
  const step = page.locator('dialog.mychars-dialog[open]').last();
  await expect(step.getByText(PASTE_LINE)).toBeVisible();
  return step;
}

/**
 * Open this comic and go to the step: the way a child starts work.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<import('@playwright/test').Locator>} the step
 */
async function openStep(page) {
  await page.goto('./');
  // A browser that has been here before asks "Keep working on …?" before it
  // draws anything (src/main.js waits for the answer). This test wants a comic
  // of its own, so the box is answered with a new one.
  const startFresh = page.getByRole('button', { name: 'Start a new comic' });
  if (await startFresh.isVisible().catch(() => false)) await startFresh.click();
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({ name: 'choose.comic', mimeType: 'application/zip', buffer: comicFile() });
  await page.waitForTimeout(500);
  return openStepNow(page);
}

/**
 * Hand one picture to the step through the button and the device's own picture
 * list, exactly as the child does; no keyboard is touched.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} step
 * @param {{ name: string, mimeType: string, buffer: Buffer }} file
 */
async function chooseFile(page, step, file) {
  const choose = step.getByRole('button', { name: '🖼️ Choose picture' });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose.click()]);
  await chooser.setFiles(file);
}

// ------------------------------------------------------------------ laptop
test.describe('the laptop', () => {

  // Playwright wants the first argument destructured; this hook reads none of it.
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== LAPTOP, 'laptop window');
  });

  test('a picked picture gives the same four poses as a pasted one, and one save keeps them', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const step = await openStep(page);

    // The button sits beside "📋 Copy the words" and is a real finger target.
    const choose = step.getByRole('button', { name: '🖼️ Choose picture' });
    await expect(choose).toBeVisible();
    await expect(step.getByRole('button', { name: '📋 Copy the words' })).toBeVisible();
    const box = await choose.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    // The picture list offers pictures only, and the box itself is never on show.
    const fileBox = step.locator('input[type="file"]');
    await expect(fileBox).toHaveAttribute('accept', 'image/*');
    await expect(fileBox).toBeHidden();

    await chooseFile(page, step, { name: 'sheet.png', mimeType: 'image/png', buffer: sheetPng() });

    // The same four previews and the same names a pasted sheet gets.
    await expect(step.locator('.mychars-card')).toHaveCount(4, { timeout: 20000 });
    await expect(step.locator('.mychars-name', { hasText: /^Standing$/ })).toBeVisible();
    await expect(step.locator('.mychars-name', { hasText: /^Waving$/ })).toBeVisible();
    const save = step.getByRole('button', { name: '✅ Save 4 poses' });
    await expect(save).toBeEnabled({ timeout: 20000 });
    await expect(step.getByRole('button', { name: '❌ Not this one' })).toBeVisible();
    await expect(step.locator('.mychars-message')).toHaveText('');

    await save.click();
    await expect(page.locator('dialog.mychars-dialog[open]')).toHaveCount(0);

    const after = await savedComic(page);
    expect(after.characters.find((c) => c.name === 'Robo').poses).toHaveLength(5);
    expect(errors).toEqual([]);
  });

  test('the very same picture can be chosen twice in a row', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const step = await openStep(page);
    const same = { name: 'sheet.png', mimeType: 'image/png', buffer: sheetPng() };

    await chooseFile(page, step, same);
    await expect(step.getByRole('button', { name: '✅ Save 4 poses' })).toBeEnabled({ timeout: 20000 });
    // The box is emptied as soon as its picture is read, which is what lets the
    // same file be handed over again: a box still holding it says nothing.
    await expect(step.locator('input[type="file"]')).toHaveJSProperty('value', '');

    await chooseFile(page, step, same);
    await expect(step.getByRole('button', { name: '✅ Save 4 poses' })).toBeEnabled({ timeout: 20000 });
    await expect(step.locator('.mychars-card')).toHaveCount(4);
    await expect(step.locator('.mychars-message')).toHaveText('');
    await expect(step.locator('input[type="file"]')).toHaveJSProperty('value', '');
    expect(errors).toEqual([]);
  });

  test('a picture that is not a grid, and one that cannot be read, are refused in the paste words', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const step = await openStep(page);
    const save = step.getByRole('button', { name: /✅ Save \d+ poses?/ });

    // One hero standing in the middle is cut into four quarters of one pose.
    await chooseFile(page, step, { name: 'hero.png', mimeType: 'image/png', buffer: heroPng() });
    await expect(step.getByText(NOT_A_GRID)).toBeVisible({ timeout: 20000 });
    await expect(save).toBeDisabled();
    await expect(step.locator('.mychars-card')).toHaveCount(0);

    // A file that is not a picture at all is refused with the paste's own words,
    // and the same button is ready again at once.
    await chooseFile(page, step, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') });
    await expect(step.getByText(READ_FAILED)).toBeVisible({ timeout: 20000 });
    await expect(save).toBeDisabled();
    await expect(step.getByRole('button', { name: '🖼️ Choose picture' })).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test('the step still fits the 1366x768 laptop with nothing to scroll', async ({ page }) => {
    const step = await openStep(page);
    const choose = step.getByRole('button', { name: '🖼️ Choose picture' });
    const chooseBox = await choose.boundingBox();
    expect(chooseBox.y + chooseBox.height).toBeLessThanOrEqual(768);
    // The tallest the step ever gets: the four previews on screen.
    await chooseFile(page, step, { name: 'sheet.png', mimeType: 'image/png', buffer: sheetPng() });
    const save = step.getByRole('button', { name: '✅ Save 4 poses' });
    await expect(save).toBeEnabled({ timeout: 20000 });
    const cards = step.locator('.mychars-card');
    await expect(cards).toHaveCount(4);
    for (let i = 0; i < 4; i += 1) {
      const card = await cards.nth(i).boundingBox();
      expect(card.y + card.height, `tile ${i + 1} ends inside the window`).toBeLessThanOrEqual(768);
    }
    const saveBox = await save.boundingBox();
    expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(768);
    // Nothing in the step needs a scroll: no box taller than the room it has.
    const scrolls = await step.evaluate((el) => [el, ...el.querySelectorAll('*')]
      .some((n) => n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)));
    expect(scrolls).toBe(false);
  });

  test('a picture handed over after the step was closed is not read', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const step = await openStep(page);
    const fileBox = step.locator('input[type="file"]');
    // Keep the step's own picture box by the hand, the way a browser that is
    // still holding a picture would.
    await fileBox.evaluate((el) => { window.w2r10Box = el; });
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      step.getByRole('button', { name: '🖼️ Choose picture' }).click(),
    ]);

    // The child backs out while the picture list is still up.
    await step.getByRole('button', { name: '✖️ Close' }).click();
    await expect(page.locator('dialog.mychars-dialog[open]')).toHaveCount(0);
    // A picture that arrives after that is read by nobody: the step let its
    // own file box and its own reading go when it went.
    const stillHeld = await page.evaluate(async () => {
      const box = window.w2r10Box;
      const data = new DataTransfer();
      data.items.add(new File([new Blob(['x'])], 'sheet.png', { type: 'image/png' }));
      box.files = data.files;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      return box.files.length;
    });
    expect(stillHeld).toBe(1);
    await chooser.setFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: sheetPng() }).catch(() => null);
    await page.waitForTimeout(800);

    // No step came back, nothing was said and nothing was added.
    await expect(page.locator('dialog.mychars-dialog[open]')).toHaveCount(0);
    expect(errors).toEqual([]);
    const after = await savedComic(page);
    expect(after.characters.find((c) => c.name === 'Robo').poses).toHaveLength(1);
  });

  test('a picture still being cut is dropped when the step closes', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const step = await openStep(page);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      step.getByRole('button', { name: '🖼️ Choose picture' }).click(),
    ]);
    // A big sheet takes a moment to cut: the child changes their mind on the
    // spot, the way a child does.
    await chooser.setFiles({ name: 'big.png', mimeType: 'image/png', buffer: sheetPng(1400) });
    await step.getByRole('button', { name: '✖️ Close' }).click();
    await expect(page.locator('dialog.mychars-dialog[open]')).toHaveCount(0);
    await page.waitForTimeout(1500);

    // The half-cut sheet never comes back: no step, no message, no pose.
    await expect(page.locator('dialog.mychars-dialog[open]')).toHaveCount(0);
    expect(errors).toEqual([]);
    const after = await savedComic(page);
    expect(after.characters.find((c) => c.name === 'Robo').poses).toHaveLength(1);
  });

  test('nothing is read while a sheet is already being cut', async ({ page }) => {
    const step = await openStep(page);
    const choose = step.getByRole('button', { name: '🖼️ Choose picture' });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose.click()]);
    // Watch the step from inside the page while the big sheet is being cut: the
    // picture button must be switched off for every moment of the work.
    const watching = page.evaluate(async () => {
      const dialog = [...document.querySelectorAll('dialog.mychars-dialog[open]')].pop();
      const message = dialog.querySelector('.mychars-message');
      const button = [...dialog.querySelectorAll('button')].find((b) => b.textContent.includes('Choose picture'));
      const seen = [];
      const end = Date.now() + 8000;
      while (Date.now() < end) {
        const working = message.textContent.includes('Working');
        if (working) seen.push(button.disabled);
        await new Promise((resolve) => setTimeout(resolve, 10));
        if (seen.length && !working) break;
      }
      return seen;
    });
    await chooser.setFiles({ name: 'big.png', mimeType: 'image/png', buffer: sheetPng(1400) });
    const seen = await watching;
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(Boolean)).toBe(true);
    // And the reading finishes into the usual four previews.
    await expect(step.locator('.mychars-card')).toHaveCount(4, { timeout: 20000 });
    await expect(step.getByRole('button', { name: '🖼️ Choose picture' })).toBeEnabled();
  });
});

// ------------------------------------------------------------------ phone

test('a phone with no keyboard picks the picture with a tap', async ({ page }) => {
  test.skip(test.info().project.name !== PHONE, 'one phone project');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const step = await openStep(page);

  const choose = step.getByRole('button', { name: '🖼️ Choose picture' });
  await expect(choose).toBeVisible();
  const box = await choose.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await chooseFile(page, step, { name: 'sheet.png', mimeType: 'image/png', buffer: sheetPng() });

  const save = step.getByRole('button', { name: '✅ Save 4 poses' });
  await expect(save).toBeEnabled({ timeout: 20000 });
  await save.click();
  await expect(page.locator('dialog.mychars-dialog[open]')).toHaveCount(0);

  // The four poses are in the comic: the words now ask only for the poses that
  // are still missing, so the four that landed are no longer wanted. (The same
  // page, not a reload: a phone that reloads is asked what to keep.)
  const again = await openStepNow(page);
  const words = await again.locator('textarea').inputValue();
  expect(words).toMatch(/sitting, pointing, surprised, laughing/);
  expect(words).not.toMatch(/standing|waving|running|jumping/);
  expect(errors).toEqual([]);
});