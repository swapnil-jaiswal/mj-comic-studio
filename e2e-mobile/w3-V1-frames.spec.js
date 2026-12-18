/**
 * V1: C8 (the panel being read fills the screen) and C26 (the reader keeps its
 * place when the device is turned or the window resized).
 *
 * The comic is made here — one Tall page, two saved panels, a caption in each —
 * and opened as a .comic file, then read in the app's own reader, through its
 * own buttons: no test reaches inside the reader to set anything up.
 *
 * What is measured is where the panel really lands on screen: the picture's own
 * box (which carries its move) is read in the browser, the panel's frame is
 * read off the picture, and the two are put together. Before this piece the
 * panel was a third of the stage; now it fills it.
 *
 * Laptop project only: these are a window's measurements.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { zipSync, strToU8 } from 'fflate';
import { test, expect } from '@playwright/test';
import { BRANCH_URL } from './targets.js';

const LAPTOP = 'chromium-laptop-1366x768';
const PAGE = { width: 1240, height: 1754 };
const PANELS = [
  { id: 'panel_top', x: 30, y: 60, w: 1180, h: 500 },
  { id: 'panel_bottom', x: 30, y: 600, w: 1180, h: 500 },
];

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP, 'a window to measure, not a phone');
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

const caption = (id, panel, text, at) => ({
  id,
  type: 'caption',
  text,
  x: panel.x + 60,
  y: panel.y + 60 + at,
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
});

/** One .comic file: a two-panel page, read panel by panel. */
function comicFile(extra = []) {
  const png = blockPng(200, 200, [200, 30, 30]);
  const hash = createHash('sha256').update(png).digest('hex');
  const now = '2026-12-12T10:00:00.000Z';
  const comic = {
    format: 'comic-studio',
    version: 7,
    id: 'comic_w3_v1',
    title: 'Two panels',
    createdAt: now,
    updatedAt: now,
    page: { ...PAGE },
    credits: [],
    characters: [],
    assets: { [hash]: { hash, mime: 'image/png', width: 200, height: 200 } },
    pages: [{
      id: 'page_w3_v1',
      kind: 'story',
      layout: '2',
      reveal: 'panels',
      titleBar: null,
      narration: '',
      dialogue: [],
      panels: PANELS.map((panel) => ({ ...panel })),
      objects: [
        caption('cap_top', PANELS[0], 'The top panel.', 0),
        caption('cap_bottom', PANELS[1], 'The bottom panel.', 0),
        {
          id: 'pic',
          type: 'image',
          assetHash: hash,
          x: 700,
          y: 660,
          w: 300,
          h: 300,
          rotation: 0,
          flipX: false,
          flipY: false,
          locked: false,
          panelId: PANELS[1].id,
        },
        ...extra,
      ],
    }],
  };
  const files = {
    'comic.json': strToU8(JSON.stringify(comic)),
    [`images/${hash}.png`]: [new Uint8Array(png), { level: 0 }],
  };
  return Buffer.from(zipSync(files, { level: 0 }));
}

async function openComic(page, extra) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('input[accept*=".comic"]').setInputFiles({
    name: 'w3-v1.comic', mimeType: 'application/zip', buffer: comicFile(extra),
  });
  await expect(page.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
  await page.waitForTimeout(300);
}

/** Open the reader with its own tool button. */
async function openReader(page) {
  await page.locator('#tools button[data-tool="read"]').click();
  const reader = page.locator('.export-reader');
  await expect(reader).toBeVisible();
  return reader;
}

/**
 * Where the stop being read is, on screen, in the stage's own coordinates: the
 * picture's box (which the move is on) and the frame it names for the stop.
 */
async function readPanel(page) {
  return page.evaluate(() => {
    const doc = globalThis.document;
    const img = doc.querySelector('.export-reader-page');
    const stage = doc.querySelector('.export-reader-stage');
    const imgBox = img.getBoundingClientRect();
    const stageBox = stage.getBoundingClientRect();
    const frame = (img.getAttribute('data-reader-frame') || '').split(',').map(Number);
    const pageSize = { width: 1240, height: 1754 };
    const shown = {
      left: imgBox.left + (frame[0] / pageSize.width) * imgBox.width,
      top: imgBox.top + (frame[1] / pageSize.height) * imgBox.height,
      width: (frame[2] / pageSize.width) * imgBox.width,
      height: (frame[3] / pageSize.height) * imgBox.height,
    };
    const style = globalThis.getComputedStyle(img);
    return {
      frame,
      zoom: Number(img.getAttribute('data-reader-zoom')),
      transform: style.transform,
      transition: style.transitionDuration,
      panel: {
        left: shown.left - stageBox.left,
        top: shown.top - stageBox.top,
        width: shown.width,
        height: shown.height,
      },
      stage: { width: stageBox.width, height: stageBox.height },
    };
  });
}

test('the panel being read fills the screen, and a resize keeps the place (C8, C26)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openComic(page);
  const reader = await openReader(page);

  // The page opens on its first panel, filling the stage.
  await expect(reader.locator('.export-reader-count')).toHaveText('Page 1 / 1 · Panel 1 of 2');
  await expect(reader.locator('.export-reader-page')).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/, { timeout: 20000 });
  // Let the glide finish before measuring where the panel came to rest.
  await page.waitForTimeout(500);
  const first = await readPanel(page);
  // The stop's content-safe bounds: the panel grown to its caption, give or take
  // the rounding of the saved stop fractions (R2 item 3).
  expect(first.frame[0]).toBeCloseTo(30, 0);
  expect(first.frame[1]).toBeCloseTo(60, 0);
  expect(first.frame[2]).toBeCloseTo(1180, 0);
  expect(first.frame[3]).toBeCloseTo(500, 0);
  // At least 85% of the stage across, with a small margin, and inside it.
  expect(first.panel.width / first.stage.width).toBeGreaterThanOrEqual(0.85);
  expect(first.panel.left).toBeGreaterThan(0);
  expect(first.panel.top).toBeGreaterThan(0);
  expect(first.panel.left + first.panel.width).toBeLessThanOrEqual(first.stage.width);
  expect(first.panel.top + first.panel.height).toBeLessThanOrEqual(first.stage.height);
  // Never blurrier than 3x, and the glide is the reader's own cover length.
  expect(first.zoom).toBeLessThanOrEqual(3);
  expect(first.transition).toContain('0.26s');
  expect(first.transform).not.toBe('none');

  // Next uncovers the second panel, and the page moves to it.
  await reader.getByRole('button', { name: 'Next panel ▶' }).click();
  await expect(reader.locator('.export-reader-count')).toHaveText('Page 1 / 1 · Panel 2 of 2');
  await page.waitForTimeout(400);
  const second = await readPanel(page);
  expect(second.frame[1]).toBeCloseTo(600, 0);
  expect(second.panel.width / second.stage.width).toBeGreaterThanOrEqual(0.85);
  expect(second.panel.top + second.panel.height).toBeLessThanOrEqual(second.stage.height);
  // Both panels are read, so no cover is left anywhere.
  await expect(reader.locator('[data-reveal-cover]')).toHaveCount(0);

  // C26: the window is resized. The reader keeps the SAME panel on screen, with
  // the same words — the two panels already read are not covered again.
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.waitForTimeout(900);
  await expect(reader.locator('.export-reader-count')).toHaveText('Page 1 / 1 · Panel 2 of 2');
  await expect(reader.locator('[data-reveal-cover]')).toHaveCount(0);
  const afterResize = await readPanel(page);
  expect(afterResize.frame[1]).toBeCloseTo(600, 0);
  expect(afterResize.panel.width / afterResize.stage.width).toBeGreaterThanOrEqual(0.85);
  expect(afterResize.panel.left + afterResize.panel.width).toBeLessThanOrEqual(afterResize.stage.width);
  expect(afterResize.panel.top + afterResize.panel.height).toBeLessThanOrEqual(afterResize.stage.height);

  // "Whole page" goes back to the full picture, and stays there when resized.
  await reader.getByRole('button', { name: 'Whole page' }).click();
  await expect(reader.locator('.export-reader-page')).not.toHaveAttribute('data-reader-frame', /./);
  await expect(reader.locator('.export-reader-count')).toHaveText('Page 1 / 1');
  await expect(reader.locator('[data-reveal-cover]')).toHaveCount(0);
  const wholeOne = await readPanel(page);
  expect(wholeOne.transform).toBe('none');
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.waitForTimeout(900);
  await expect(reader.locator('.export-reader-page')).not.toHaveAttribute('data-reader-frame', /./);
  await expect(reader.locator('.export-reader-count')).toHaveText('Page 1 / 1');
  expect((await readPanel(page)).transform).toBe('none');

  // Back to panel by panel: the panel being read fills the screen again.
  await reader.getByRole('button', { name: 'Panel by panel' }).click();
  await expect(reader.locator('.export-reader-page')).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/);
  await page.waitForTimeout(400);
  const again = await readPanel(page);
  expect(again.zoom).toBeLessThanOrEqual(3);
  expect(again.panel.width / again.stage.width).toBeGreaterThanOrEqual(0.85);
  expect(errors).toEqual([]);
});

test('a window resized behind The End still shows the last panel whole', async ({ page }) => {
  await openComic(page);
  const reader = await openReader(page);
  await expect(reader.locator('.export-reader-page')).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/, { timeout: 20000 });
  await reader.getByRole('button', { name: /Next panel/ }).click();
  await reader.getByRole('button', { name: /The end ▶/ }).click();
  await expect(reader.getByRole('button', { name: /Back to page \d+/ })).toBeVisible();
  await page.setViewportSize({ width: 900, height: 560 });
  await page.waitForTimeout(600);
  await reader.getByRole('button', { name: /Back to page \d+/ }).click();
  await page.waitForTimeout(1200);
  const { panel, stage } = await readPanel(page);
  await expect(reader.locator('.export-reader-count')).toHaveText('Page 1 / 1 · Panel 2 of 2');
  // Laid out for this window, not the old one: it fills the width or the height.
  expect(Math.max(panel.width / stage.width, panel.height / stage.height)).toBeGreaterThan(0.85);
  expect(panel.left).toBeGreaterThanOrEqual(0);
  expect(panel.top).toBeGreaterThanOrEqual(0);
  expect(panel.left + panel.width).toBeLessThanOrEqual(stage.width + 1);
  expect(panel.top + panel.height).toBeLessThanOrEqual(stage.height + 1);
});

test('The End opened while a resize is still being drawn keeps its card quiet', async ({ page }) => {
  await openComic(page);
  const reader = await openReader(page);
  await expect(reader.locator('.export-reader-page')).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/, { timeout: 20000 });
  await reader.getByRole('button', { name: /Next panel/ }).click();
  await expect(reader.getByRole('button', { name: /The end ▶/ })).toBeVisible();
  // The picture says when its redraw starts; the card opens at that moment.
  await page.evaluate(() => {
    const picture = document.querySelector('.export-reader-page');
    const next = [...document.querySelectorAll('.export-reader button')].find((b) => /The end ▶/.test(b.textContent));
    const watch = new MutationObserver(() => {
      if (!picture.classList.contains('export-loading')) return;
      watch.disconnect();
      next.click();
    });
    watch.observe(picture, { attributes: true, attributeFilter: ['class'] });
  });
  await page.setViewportSize({ width: 900, height: 560 });
  await expect(reader.getByRole('button', { name: /Back to page \d+/ })).toBeVisible();
  await page.waitForTimeout(2000);
  // While the card is up the bar shows no "The end ▶" at all: hidden, not a
  // greyed-out second way in.
  await expect(reader.getByRole('button', { name: /The end ▶/ })).toHaveCount(0, { timeout: 500 });
  // Back on the page, it is drawn for the new window at the same place.
  await reader.getByRole('button', { name: /Back to page \d+/ }).click();
  await page.waitForTimeout(1200);
  const { panel, stage } = await readPanel(page);
  expect(Math.max(panel.width / stage.width, panel.height / stage.height)).toBeGreaterThan(0.85);
  await expect(reader.locator('.export-reader-count')).toHaveText('Page 1 / 1 · Panel 2 of 2');
  await expect(reader.getByRole('button', { name: /The end ▶/ })).toBeEnabled();
});

test('the cartoon button follows its flipbook into the zoom at its own size', async ({ page }) => {
  const old = JSON.parse(readFileSync(new URL('../test/fixtures/tall-legacy-v2.json', import.meta.url), 'utf8'));
  const flipbook = old.pages.flatMap((p) => p.objects).find((o) => o.type === 'flipbook');
  const spot = { x: 200, y: 180, w: 400, h: 300 };
  await openComic(page, [{ ...flipbook, ...spot, rotation: 0, panelId: PANELS[0].id }]);
  const reader = await openReader(page);
  const picture = reader.locator('.export-reader-page');
  await expect(picture).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/, { timeout: 20000 });
  await page.waitForTimeout(600);
  const seen = await page.evaluate((s) => {
    const img = document.querySelector('.export-reader-page').getBoundingClientRect();
    const b = document.querySelector('.flipbook-read-play').getBoundingClientRect();
    return {
      height: b.height,
      dx: b.left + b.width / 2 - (img.left + ((s.x + s.w / 2) / 1240) * img.width),
      dy: b.top + b.height / 2 - (img.top + ((s.y + s.h / 2) / 1754) * img.height),
    };
  }, spot);
  expect(seen.height).toBeGreaterThanOrEqual(44);
  expect(seen.height).toBeLessThan(60);
  expect(Math.abs(seen.dx)).toBeLessThan(2);
  expect(Math.abs(seen.dy)).toBeLessThan(2);
});

test('an enlarged panel is drawn finely enough, in the same place', async ({ page }) => {
  await openComic(page);
  const reader = await openReader(page);
  const picture = reader.locator('.export-reader-page');
  await expect(picture).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/, { timeout: 20000 });
  await expect(picture).toHaveAttribute('data-reader-sharp', '', { timeout: 20000 });
  await page.waitForTimeout(400);
  const seen = await picture.evaluate((img) => {
    const box = img.getBoundingClientRect();
    const cover = document.querySelector('[data-reveal-cover]').getBoundingClientRect();
    return {
      drawn: img.naturalWidth, shown: box.width, ratio: box.width / box.height, left: box.left,
      // The covered panel's line ends 8 page units past its frame.
      coverEnd: ((cover.right - box.left) / box.width) * 1240,
    };
  });
  // At least as many pixels drawn as shown, give or take a rounding.
  expect(seen.drawn / seen.shown).toBeGreaterThan(0.98);
  expect(Math.abs(seen.ratio - PAGE.width / PAGE.height)).toBeLessThan(0.01);
  expect(seen.coverEnd).toBeGreaterThanOrEqual(PANELS[1].x + PANELS[1].w + 8);
});

test('the page jumps for a child who asked for less motion, and glides for everyone else (C8)', async ({ page, browser }) => {
  await openComic(page);
  const reader = await openReader(page);
  await expect(reader.locator('.export-reader-page')).toHaveAttribute('data-reader-frame', /./, { timeout: 20000 });
  // Everyone else: the glide has the reader's own cover length (transform and crop).
  expect((await readPanel(page)).transition).toContain('0.26s');

  // The same reader, in a window where the child asked for less motion.
  const quietContext = await browser.newContext({
    reducedMotion: 'reduce',
    viewport: { width: 1366, height: 768 },
  });
  try {
    const quietPage = await quietContext.newPage();
    const quietErrors = [];
    quietPage.on('pageerror', (e) => quietErrors.push(e.message));
    await quietPage.goto(BRANCH_URL);
    await expect(quietPage.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
    await quietPage.locator('input[accept*=".comic"]').setInputFiles({
      name: 'w3-v1.comic', mimeType: 'application/zip', buffer: comicFile(),
    });
    await expect(quietPage.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
    const quietReader = await openReader(quietPage);
    // Z1: panel by panel still steps through the panels, as jump cuts — the
    // page is framed on the first panel, with no transition of any kind, and
    // the second panel is still covered until Next.
    await expect(quietReader.locator('.export-reader-page')).toHaveAttribute('data-reader-frame', /./, { timeout: 20000 });
    await expect(quietReader.locator('.export-reader-page')).toHaveAttribute('src', /^data:/, { timeout: 20000 });
    await quietPage.waitForTimeout(600);
    const still = await readPanel(quietPage);
    expect(still.frame[0]).toBeCloseTo(30, 0);
    expect(still.frame[1]).toBeCloseTo(60, 0);
    expect(still.frame[2]).toBeCloseTo(1180, 0);
    expect(still.frame[3]).toBeCloseTo(500, 0);
    expect(still.transform).not.toBe('none');
    expect(still.transition).toBe('0s');
    await expect(quietReader.locator('[data-reveal-cover]')).toHaveCount(1);
    await expect(quietReader.locator('.export-reader-count')).toHaveText('Page 1 / 1 · Panel 1 of 2');
    expect(await quietPage.evaluate(() => document.getAnimations().length)).toBe(0);
    // One press: the next panel, at once and with no glide or fade.
    await quietReader.getByRole('button', { name: 'Next panel ▶' }).click();
    await expect(quietReader.locator('.export-reader-count')).toHaveText('Page 1 / 1 · Panel 2 of 2');
    await expect(quietReader.locator('[data-reveal-cover]')).toHaveCount(0);
    const moved = await readPanel(quietPage);
    expect(moved.frame[0]).toBeCloseTo(30, 0);
    expect(moved.frame[1]).toBeCloseTo(600, 0);
    expect(moved.frame[2]).toBeCloseTo(1180, 0);
    expect(moved.frame[3]).toBeCloseTo(500, 0);
    expect(moved.transition).toBe('0s');
    expect(await quietPage.evaluate(() => document.getAnimations().length)).toBe(0);
    expect(quietErrors).toEqual([]);
  } finally {
    await quietContext.close();
  }
});
