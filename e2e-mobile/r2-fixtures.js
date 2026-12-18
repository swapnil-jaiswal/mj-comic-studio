/**
 * Reader fixes R2: small .comic files built here and opened through the app's
 * own "open a comic" control, so a browser test can read pages saved in any
 * shape it needs (a page saved panel by panel, a caption sticking out of its
 * panel, a cartoon near a panel's edge).
 */
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import { expect } from '@playwright/test';

export const PAGE = { width: 1240, height: 1754 };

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
export function blockPng(w, h, [r, g, b]) {
  const stride = w * 3 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const inside = x > w * 0.2 && x < w * 0.8 && y > h * 0.1 && y < h * 0.9;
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

/** A caption with its own words, in a panel. */
export function caption(id, panel, text, box = {}) {
  return {
    id,
    type: 'caption',
    text,
    x: panel.x + 60,
    y: panel.y + 60,
    w: 420,
    h: 140,
    rotation: 0,
    flipX: false,
    flipY: false,
    locked: false,
    panelId: panel.id,
    fill: '#fff6c8',
    stroke: '#000000',
    font: 'core/comic-body',
    fontSize: null,
    color: '#000000',
    align: 'left',
    ...box,
  };
}

/** A story page in the form a .comic file saves. */
export function pageOf({
  id, panels, objects = [], layout = '2', reveal = 'panels', titleBar = null, narration = '',
}) {
  return {
    id,
    kind: 'story',
    layout,
    ...(reveal ? { reveal } : {}),
    titleBar,
    narration,
    dialogue: [],
    panels: panels.map((panel) => ({ ...panel })),
    objects,
  };
}

/** One .comic file holding the pages given. */
export function comicFile(pages, title = 'R2 comic') {
  const png = blockPng(200, 200, [200, 30, 30]);
  const hash = createHash('sha256').update(png).digest('hex');
  const now = '2026-12-18T10:00:00.000Z';
  const comic = {
    format: 'comic-studio',
    version: 7,
    id: `comic_${title.replace(/\W+/g, '_')}`,
    title,
    createdAt: now,
    updatedAt: now,
    page: { ...PAGE },
    credits: [],
    characters: [],
    assets: { [hash]: { hash, mime: 'image/png', width: 200, height: 200 } },
    pages,
  };
  const files = {
    'comic.json': strToU8(JSON.stringify(comic)),
    [`images/${hash}.png`]: [new Uint8Array(png), { level: 0 }],
  };
  return Buffer.from(zipSync(files, { level: 0 }));
}

/** The flipbook the old test fixture carries, placed where the test wants it. */
export function flipbookAt(box, panelId, id = `fb_${panelId}`) {
  const old = JSON.parse(readFileSync(new URL('../test/fixtures/tall-legacy-v2.json', import.meta.url), 'utf8'));
  const flipbook = old.pages.flatMap((p) => p.objects).find((o) => o.type === 'flipbook');
  return { ...flipbook, ...box, id, rotation: 0, panelId };
}

/** Open a .comic file through the app's own file control. */
export async function openComic(page, buffer, name = 'r2.comic', pageCount = 1) {
  await page.goto('/');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({
    name, mimeType: 'application/zip', buffer,
  });
  await expect(page.locator('.page-thumb')).toHaveCount(pageCount, { timeout: 20000 });
  await page.waitForTimeout(300);
}

/** Open the reader with its own tool button. */
export async function openReader(page) {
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
