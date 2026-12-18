/**
 * W5 / C24 + N2: the last-panel question.
 *
 * - When a next page already exists with a free panel, the first answer is
 *   "➡️ Go on to page N": the copy stands in that page's first free panel, one
 *   undo step, and the thing already in the page's first panel is untouched.
 * - On the last page (or when the next page has no free panel) the first
 *   answer is still "➕ Add a page".
 * - At 1366x768 the question and both answers are fully visible: each answer
 *   on one line, full width, 44 px tall, stacked.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { test, expect } from '@playwright/test';

const LAPTOP = 'chromium-laptop-1366x768';
const PIXEL = 'chromium-pixel-412x915';
const PAGE = { width: 1240, height: 1754 };
const PANELS_1 = [
  { id: 'panel_a1', x: 30, y: 30, w: 1180, h: 500 },
  { id: 'panel_a2', x: 30, y: 560, w: 1180, h: 500 },
  { id: 'panel_a3', x: 30, y: 1090, w: 1180, h: 500 },
];
const PANELS_2 = [
  { id: 'panel_b1', x: 30, y: 30, w: 1180, h: 500 },
  { id: 'panel_b2', x: 30, y: 560, w: 1180, h: 500 },
];
const PANELS_3 = [
  ...PANELS_2,
  { id: 'panel_b3', x: 30, y: 1090, w: 1180, h: 500 },
];
const HERO_1 = { x: 400, y: 1140, w: 200, h: 400 };
const BLOCKER = { x: 200, y: 100, w: 200, h: 300 };
/** A speech bubble in page 2's first panel whose tail tip hangs into the second. */
const TAILED_BUBBLE = {
  id: 'obj_tail_bubble',
  type: 'bubble',
  x: 200, y: 60, w: 240, h: 180,
  rotation: 0, flipX: false, flipY: false, locked: false,
  panelId: 'panel_b1',
  style: 'speech', text: 'Hi!', tail: { x: 120, y: 560 },
  fill: '#ffffff', stroke: '#000000',
  font: 'core/comic-body', fontSize: null, color: '#000000', align: 'center',
};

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

/** A PNG made here: white, with a coloured block in the middle. */
function blockPng(w, h, [r, g, b]) {
  const stride = w * 3 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const inside = x > w * 0.25 && x < w * 0.75 && y > h * 0.1 && y < h * 0.9;
      const at = y * stride + 1 + x * 3;
      raw[at] = inside ? r : 255;
      raw[at + 1] = inside ? g : 255;
      raw[at + 2] = inside ? b : 255;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const robo = (id, box, panelId) => ({
  id,
  type: 'character',
  ...box,
  rotation: 0,
  flipX: false,
  flipY: false,
  locked: false,
  panelId,
  characterId: 'char_robo',
  expression: 'standing',
});

/**
 * One .comic file. `twoPages` adds a second page whose first panel is already
 * taken and whose second panel is free; `nextFull` makes that second page have
 * only the taken panel; `tailIntoNext` gives the second page three panels and
 * puts a bubble in the first whose tail hangs into the second, so only the
 * third panel is free. Without `twoPages` the comic is one page.
 */
function comicFile({ twoPages = true, nextFull = false, tailIntoNext = false } = {}) {
  const png = blockPng(300, 600, [200, 30, 30]);
  const hash = createHash('sha256').update(png).digest('hex');
  const now = '2026-12-10T10:00:00.000Z';
  const pages = [{
    id: 'page_w5_1',
    kind: 'story',
    layout: '3',
    titleBar: null,
    narration: '',
    dialogue: [],
    panels: PANELS_1.map((p) => ({ ...p })),
    objects: [robo('obj_robo_1', HERO_1, 'panel_a3')],
  }];
  if (twoPages) {
    const panels = tailIntoNext ? PANELS_3 : (nextFull ? PANELS_2.slice(0, 1) : PANELS_2);
    const objects = tailIntoNext
      ? [{ ...TAILED_BUBBLE, tail: { ...TAILED_BUBBLE.tail } }]
      : [robo('obj_blocker', BLOCKER, 'panel_b1')];
    pages.push({
      id: 'page_w5_2',
      kind: 'story',
      layout: tailIntoNext ? '3' : (nextFull ? '1' : '2'),
      titleBar: null,
      narration: '',
      dialogue: [],
      panels: panels.map((p) => ({ ...p })),
      objects,
    });
  }
  const comic = {
    format: 'comic-studio',
    version: 3,
    id: 'comic_w5_next',
    title: 'W5 next panel',
    createdAt: now,
    updatedAt: now,
    page: { ...PAGE },
    credits: [],
    characters: [{
      id: 'char_robo', name: 'Robo', style: 'picture', parts: {}, colors: {},
      poses: [{ name: 'standing', hash }],
    }],
    assets: { [hash]: { hash, mime: 'image/png', width: 300, height: 600 } },
    pages,
  };
  const files = { 'comic.json': strToU8(JSON.stringify(comic)) };
  files[`images/${hash}.png`] = [new Uint8Array(png), { level: 0 }];
  return Buffer.from(zipSync(files, { level: 0 }));
}

async function openComic(page, options) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({
    name: 'w5.comic', mimeType: 'application/zip', buffer: comicFile(options),
  });
  await expect(page.locator('.page-thumb')).toHaveCount(options && options.twoPages === false ? 1 : 2, { timeout: 20000 });
  await page.waitForTimeout(500);
}

/** Tap Robo, as a child does: page units to screen through the canvas box. */
async function selectRobo(page) {
  const canvas = await page.locator('#stage canvas.lower-canvas').boundingBox();
  const x = canvas.x + ((HERO_1.x + HERO_1.w / 2) / PAGE.width) * canvas.width;
  const y = canvas.y + ((HERO_1.y + HERO_1.h / 2) / PAGE.height) * canvas.height;
  await page.mouse.click(x, y);
  await expect(page.getByRole('toolbar', { name: 'Robo poses' })).toBeVisible();
}

/** Save to a file and read the comic back out of it (the dialogs must be closed). */
async function savedComic(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save-file').click()]);
  const zip = unzipSync(new Uint8Array(readFileSync(await download.path())));
  return JSON.parse(strFromU8(zip['comic.json']));
}

/**
 * Where the question and its two answers sit on screen, clipped by their
 * scroll box: every one is fully visible only when its box lies inside both
 * the scroll box and the window, and its words fill one line.
 */
function askLayout(page) {
  return page.evaluate(() => {
    const ask = document.querySelector('.mychars-ask');
    if (!ask) return null;
    const body = ask.closest('.dock-body');
    const box = body ? body.getBoundingClientRect() : { top: 0, bottom: innerHeight, left: 0, right: innerWidth };
    const clip = {
      top: Math.max(0, box.top),
      bottom: Math.min(innerHeight, box.bottom),
      left: Math.max(0, box.left),
      right: Math.min(innerWidth, box.right),
    };
    const describe = (el) => {
      const r = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = range.getClientRects().length;
      return {
        text: el.textContent,
        top: r.top, bottom: r.bottom, left: r.left, right: r.right,
        width: r.width, height: r.height, lines,
        scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
        fullyVisible: r.top >= clip.top - 1 && r.bottom <= clip.bottom + 1
          && r.left >= clip.left - 1 && r.right <= clip.right + 1,
      };
    };
    const line = ask.querySelector('.mychars-note');
    const buttons = [...ask.querySelectorAll('.mychars-ask-answers button')];
    const answers = ask.querySelector('.mychars-ask-answers');
    return {
      line: describe(line),
      buttons: buttons.map(describe),
      answersWidth: answers.getBoundingClientRect().width,
      clip,
    };
  });
}

test('C24: on page 1 of 2 the first answer is "➡️ Go on to page 2" and the copy lands in the free panel', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, 'the laptop window');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openComic(page);
  await selectRobo(page);

  await page.keyboard.press(']');
  await expect(page.getByText('That was the last panel on this page.')).toBeVisible();
  await expect(page.getByRole('button', { name: '➡️ Go on to page 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stay here' })).toBeVisible();
  await expect(page.getByRole('button', { name: '➕ Add a page' })).toHaveCount(0);
  // The longer "Go on to page 2" label is still one line, whole in its button.
  await page.waitForTimeout(150);
  const layout = await askLayout(page);
  expect(layout.buttons.map((b) => b.text)).toEqual(['➡️ Go on to page 2', 'Stay here']);
  for (const button of layout.buttons) {
    expect(button.fullyVisible).toBe(true);
    expect(button.lines).toBe(1);
    expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
  }

  await page.getByRole('button', { name: '➡️ Go on to page 2' }).click();
  // Still two pages: the copy went into page 2's second (free) panel.
  await expect(page.locator('.page-thumb')).toHaveCount(2);
  await expect(page.getByText('That was the last panel on this page.')).toBeHidden();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo next panel');
  const current = await page.locator('.page-thumb').evaluateAll((thumbs) => thumbs.findIndex((t) => t.getAttribute('aria-current') === 'true'));
  expect(current).toBe(1);
  const after = await savedComic(page);
  expect(after.pages).toHaveLength(2);
  const second = after.pages[1];
  const blocker = second.objects.find((o) => o.id === 'obj_blocker');
  expect(blocker).toMatchObject({ x: BLOCKER.x, y: BLOCKER.y, w: BLOCKER.w, h: BLOCKER.h });
  const copies = second.objects.filter((o) => o.type === 'character' && o.id !== 'obj_blocker');
  expect(copies).toHaveLength(1);
  expect(copies[0].panelId).toBe('panel_b2');
  expect(copies[0]).toMatchObject({ w: HERO_1.w, h: HERO_1.h, expression: 'standing' });
  expect(copies[0].x).toBeGreaterThanOrEqual(PANELS_2[1].x);
  expect(copies[0].y).toBeGreaterThanOrEqual(PANELS_2[1].y);
  expect(copies[0].x + copies[0].w).toBeLessThanOrEqual(PANELS_2[1].x + PANELS_2[1].w);
  expect(copies[0].y + copies[0].h).toBeLessThanOrEqual(PANELS_2[1].y + PANELS_2[1].h);
  // The copy is the selected thing, with its pose bar.
  await expect(page.getByRole('toolbar', { name: 'Robo poses' })).toBeVisible();
  // Page 1 is as it was.
  expect(after.pages[0].objects.map((o) => o.id)).toEqual(['obj_robo_1']);

  // One undo takes the copy away again and shows the page the child was on.
  await page.locator('#undo').click();
  const undone = await savedComic(page);
  expect(undone.pages[1].objects.map((o) => o.id)).toEqual(['obj_blocker']);
  await expect.poll(async () => page.locator('.page-thumb').evaluateAll(
    (thumbs) => thumbs.findIndex((t) => t.getAttribute('aria-current') === 'true'),
  )).toBe(0);
  expect(errors).toEqual([]);
});

test('C24: a bubble tail that hangs into the next panel keeps that panel from being used', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, 'the laptop window');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openComic(page, { tailIntoNext: true });
  await selectRobo(page);

  await page.keyboard.press(']');
  await expect(page.getByText('That was the last panel on this page.')).toBeVisible();
  await page.getByRole('button', { name: '➡️ Go on to page 2' }).click();

  // Still two pages; the copy skipped the second panel (the tail hangs there)
  // and landed in the third one, clear of the bubble.
  await expect(page.locator('.page-thumb')).toHaveCount(2);
  const after = await savedComic(page);
  expect(after.pages).toHaveLength(2);
  const second = after.pages[1];
  const bubble = second.objects.find((o) => o.id === 'obj_tail_bubble');
  expect(bubble).toMatchObject({ x: 200, y: 60, w: 240, h: 180, tail: { x: 120, y: 560 } });
  const copies = second.objects.filter((o) => o.type === 'character');
  expect(copies).toHaveLength(1);
  expect(copies[0].panelId).toBe('panel_b3');
  expect(copies[0].y).toBeGreaterThanOrEqual(PANELS_3[2].y);
  expect(copies[0].y + copies[0].h).toBeLessThanOrEqual(PANELS_3[2].y + PANELS_3[2].h);
  expect(errors).toEqual([]);
});

test('N2: at 1366x768 the question and both answers are fully visible, one line each, stacked full width', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, 'the laptop window');
  await openComic(page, { twoPages: false });
  await selectRobo(page);
  await page.keyboard.press(']');
  await expect(page.getByText('That was the last panel on this page.')).toBeVisible();
  // The scroll that brings it into view happens in the next frame.
  await page.waitForTimeout(150);

  const layout = await askLayout(page);
  expect(layout).not.toBeNull();
  expect(layout.line.fullyVisible).toBe(true);
  expect(layout.buttons.map((b) => b.text)).toEqual(['➕ Add a page', 'Stay here']);
  for (const button of layout.buttons) {
    expect(button.fullyVisible).toBe(true);
    expect(button.lines).toBe(1);
    expect(button.height).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeLessThanOrEqual(52);
    // Full width: as wide as the answer column.
    expect(Math.abs(button.width - layout.answersWidth)).toBeLessThan(2);
  }
  // Stacked: the second answer sits under the first, never beside it.
  const [first, second] = layout.buttons;
  expect(second.top).toBeGreaterThanOrEqual(first.bottom - 1);
  expect(layout.line.bottom).toBeLessThanOrEqual(first.top + 1);
  // The question itself stays in the viewport.
  expect(layout.line.top).toBeGreaterThanOrEqual(0);
  expect(layout.line.bottom).toBeLessThanOrEqual(768);
});

test('C24: when the next page is full, the first answer falls back to "➕ Add a page"', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, 'the laptop window');
  await openComic(page, { nextFull: true });
  await selectRobo(page);
  await page.keyboard.press(']');
  await expect(page.getByText('That was the last panel on this page.')).toBeVisible();
  await expect(page.getByRole('button', { name: '➕ Add a page' })).toBeVisible();
  await expect(page.getByRole('button', { name: '➡️ Go on to page 2' })).toHaveCount(0);

  // "Add a page" adds page 3 after page 1 and puts the copy in its first panel.
  await page.getByRole('button', { name: '➕ Add a page' }).click();
  await expect(page.locator('.page-thumb')).toHaveCount(3);
  const after = await savedComic(page);
  expect(after.pages).toHaveLength(3);
  const made = after.pages[1];
  expect(made.objects.filter((o) => o.type === 'character')).toHaveLength(1);
  // Page 2's taken panel is untouched.
  const pageTwo = after.pages[2];
  expect(pageTwo.objects.map((o) => o.id)).toEqual(['obj_blocker']);
});

test('N2 on a phone: the question and its answers are stacked and fully on screen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== PIXEL, 'the phone window');
  await openComic(page, { twoPages: false });
  await selectRobo(page);
  await page.keyboard.press(']');
  await expect(page.getByText('That was the last panel on this page.')).toBeVisible();
  await page.waitForTimeout(200);
  const layout = await askLayout(page);
  expect(layout).not.toBeNull();
  expect(layout.line.fullyVisible).toBe(true);
  expect(layout.buttons.map((b) => b.text)).toEqual(['➕ Add a page', 'Stay here']);
  for (const button of layout.buttons) {
    expect(button.fullyVisible).toBe(true);
    expect(button.lines).toBe(1);
    expect(button.height).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeLessThanOrEqual(52);
  }
  const [first, second] = layout.buttons;
  expect(second.top).toBeGreaterThanOrEqual(first.bottom - 1);
  await page.getByRole('button', { name: 'Stay here' }).click();
  await expect(page.getByText('That was the last panel on this page.')).toBeHidden();
});
