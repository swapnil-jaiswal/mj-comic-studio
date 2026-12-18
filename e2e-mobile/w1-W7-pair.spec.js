/**
 * W7 / A10: "➕ Add a page" and "Stay here" (the last-panel question) are two
 * equal columns on one row at 1366x768, and the rule is in the app's own
 * stylesheet (src/ui/w1-W7.css), not only in My stuff's lazily injected one.
 * Laptop project only.
 */
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { zipSync, strToU8 } from 'fflate';
import { test, expect } from '@playwright/test';

const LAPTOP = 'chromium-laptop-1366x768';
const PAGE = { width: 1240, height: 1754 };
const PANELS = [
  { id: 'panel_1', x: 30, y: 30, w: 1180, h: 500 },
];
const HERO = { x: 400, y: 80, w: 200, h: 400 };

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, 'keys on the laptop window');
});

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

/** One .comic file: three panels, Robo with the poses standing, waving and jumping. */
function comicFile() {
  const colours = { standing: [200, 30, 30], waving: [30, 30, 200], jumping: [30, 160, 30] };
  const assets = {};
  const files = {};
  const poses = [];
  for (const [name, rgb] of Object.entries(colours)) {
    const png = blockPng(300, 600, rgb);
    const hash = createHash('sha256').update(png).digest('hex');
    assets[hash] = { hash, mime: 'image/png', width: 300, height: 600 };
    files[`images/${hash}.png`] = [new Uint8Array(png), { level: 0 }];
    poses.push({ name, hash });
  }
  const now = '2026-12-10T10:00:00.000Z';
  const comic = {
    format: 'comic-studio',
    version: 3,
    id: 'comic_w1_w7',
    title: 'W1 W7 pair',
    createdAt: now,
    updatedAt: now,
    page: { ...PAGE },
    credits: [],
    characters: [{ id: 'char_robo', name: 'Robo', style: 'picture', parts: {}, colors: {}, poses }],
    assets,
    pages: [{
      id: 'page_speed_1',
      kind: 'story',
      layout: '1',
      titleBar: null,
      narration: '',
      dialogue: [],
      panels: PANELS.map((p) => ({ ...p })),
      objects: [{
        id: 'obj_robo_1',
        type: 'character',
        ...HERO,
        rotation: 0,
        flipX: false,
        flipY: false,
        locked: false,
        panelId: 'panel_1',
        characterId: 'char_robo',
        expression: 'standing',
      }],
    }],
  };
  files['comic.json'] = strToU8(JSON.stringify(comic));
  return Buffer.from(zipSync(files, { level: 0 }));
}

async function openComic(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({ name: 'speed.comic', mimeType: 'application/zip', buffer: comicFile() });
  await expect(page.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
  await page.waitForTimeout(500);
}

/** Tap Robo, as a child does: page units to screen through the canvas box. */
async function selectRobo(page) {
  const canvas = await page.locator('#stage canvas.lower-canvas').boundingBox();
  const x = canvas.x + ((HERO.x + HERO.w / 2) / PAGE.width) * canvas.width;
  const y = canvas.y + ((HERO.y + HERO.h / 2) / PAGE.height) * canvas.height;
  await page.mouse.click(x, y);
  await expect(page.getByRole('toolbar', { name: 'Robo poses' })).toBeVisible();
}

test('W5 N2: the last-panel answers are stacked full-width lines in the app\'s own stylesheet', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openComic(page);
  await selectRobo(page);
  await page.keyboard.press(']');
  await expect(page.getByText('That was the last panel on this page.')).toBeVisible();
  const add = page.getByRole('button', { name: '➕ Add a page' });
  const stay = page.getByRole('button', { name: 'Stay here' });
  const a = await add.boundingBox();
  const s = await stay.boundingBox();
  // Stacked: the second answer sits under the first, full width, one line.
  expect(s.y).toBeGreaterThanOrEqual(a.y + a.height - 1);
  expect(Math.abs(a.width - s.width)).toBeLessThan(2);
  expect(a.height).toBeLessThanOrEqual(52);
  expect(s.height).toBeLessThanOrEqual(52);
  const answers = await add.evaluate((el) => {
    const style = getComputedStyle(el.parentElement);
    return { cls: el.parentElement.className, display: style.display, direction: style.flexDirection };
  });
  expect(answers).toEqual({ cls: 'mychars-ask-answers', display: 'flex', direction: 'column' });
  // The rule comes with the app's own stylesheet (a <link> in the build), so
  // the stack never depends on My stuff's injected one being there first.
  const inAppSheet = await page.evaluate(() => [...document.styleSheets].some((sheet) => {
    if (!sheet.ownerNode || sheet.ownerNode.tagName !== 'LINK') return false;
    try {
      return [...sheet.cssRules].some((rule) => rule.selectorText && rule.selectorText.includes('.mychars-ask-answers'));
    } catch {
      return false;
    }
  }));
  expect(inAppSheet).toBe(true);
  expect(errors).toEqual([]);
});
