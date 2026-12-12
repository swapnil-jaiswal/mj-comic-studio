/**
 * The blue line round the panel the next thing goes into (wave 2, piece R5, C7).
 *
 * A child who has chosen something, or who has just tapped a panel, sees one
 * blue line round the panel a new caption or picture will land in. The checks
 * here are made on the pixels of Fabric's top layer - the canvas the browser
 * keeps over the page - and on the saved comic, so they show both halves of the
 * promise: the line is round the right panel, and it is nowhere in the page
 * itself (not in the picture that exports, prints or the reader shows, and not
 * in the page JSON or an undo step).
 *
 * Every size here is in the screen's CSS pixels, whatever the screen's density
 * (a phone or tablet canvas holds two or three dots per pixel): the panels come
 * out of the saved comic, which is what the line has to agree with.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';

/** The selection blue (canvas/page.js): the handles' own colour. */
const BLUE = [0x2f, 0x6f, 0xdf];

/**
 * Save the open comic through 💾 Save file and read the comic.json back.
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

/** Let Fabric paint the change (it renders on the next animation frames). */
async function drawn(page) {
  await page.evaluate(() => new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(done));
  }));
}

/**
 * Every pixel of Fabric's top layer that is the selection blue, as one box.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<null | { x: number, y: number, w: number, h: number, count: number, width: number, height: number }>}
 *   the box in CSS pixels, with the canvas size; count 0 for no line
 */
async function blueLine(page) {
  return page.locator('#stage canvas.upper-canvas').evaluate((el, blue) => {
    const ctx = el.getContext('2d');
    const { width, height } = el;
    const data = ctx.getImageData(0, 0, width, height).data;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -1;
    let maxY = -1;
    let count = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = (y * width + x) * 4;
        if (data[at + 3] < 128) continue;
        if (Math.abs(data[at] - blue[0]) > 32) continue;
        if (Math.abs(data[at + 1] - blue[1]) > 32) continue;
        if (Math.abs(data[at + 2] - blue[2]) > 32) continue;
        count += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
    if (!count) return { width, height, count: 0, x: 0, y: 0, w: 0, h: 0 };
    const dots = width / el.getBoundingClientRect().width;
    return {
      width: width / dots,
      height: height / dots,
      count,
      x: minX / dots,
      y: minY / dots,
      w: (maxX - minX + 1) / dots,
      h: (maxY - minY + 1) / dots,
    };
  }, BLUE);
}

/**
 * The colour of one point of the page's own canvas (the one that exports,
 * prints and the reader are made from), given in CSS pixels.
 * @param {import('@playwright/test').Page} page
 * @param {number} x @param {number} y
 * @returns {Promise<number[]>}
 */
async function pageColour(page, x, y) {
  return page.locator('#stage canvas.lower-canvas').evaluate((el, [px, py]) => {
    const dots = el.width / el.getBoundingClientRect().width;
    const data = el.getContext('2d').getImageData(Math.round(px * dots), Math.round(py * dots), 1, 1).data;
    return [data[0], data[1], data[2]];
  }, [x, y]);
}

/** Is a colour the selection blue, give or take a little? */
function isBlue([r, g, b]) {
  return Math.abs(r - BLUE[0]) <= 32 && Math.abs(g - BLUE[1]) <= 32 && Math.abs(b - BLUE[2]) <= 32;
}

/**
 * The open app, on a fresh page with two panels one above the other. Returns
 * the geometry that the line has to agree with.
 * @param {import('@playwright/test').Page} page
 */
async function twoPanelPage(page) {
  await page.goto('./');
  const canvas = page.locator('#stage canvas.lower-canvas');
  await expect(canvas).toBeVisible();
  await page.locator('.page-add').click();
  await page.locator('#tools button[data-tool="layout"]').click();
  await page.locator('.panels-choice', { hasText: '2' }).first().click();
  await page.keyboard.press('Escape');
  await drawn(page);
  // The page the child is looking at: the one the strip marks as current.
  const current = Number(await page.locator('.page-thumb[aria-current="true"] span').textContent());
  const doc = await comicDoc(page);
  const index = current - 1;
  const pageDoc = doc.pages[index];
  // A fresh page with two panels and nothing on it yet.
  expect(pageDoc.panels).toHaveLength(2);
  expect(pageDoc.objects).toHaveLength(0);
  const size = await page.locator('#stage canvas.upper-canvas').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { width: r.width, height: r.height };
  });
  // One factor from page units to CSS pixels, for the whole page.
  const scale = size.width / doc.page.width;
  return {
    doc,
    index,
    size,
    scale,
    panels: Object.assign(pageDoc.panels.map((panel) => ({
      id: panel.id,
      x: panel.x * scale,
      y: panel.y * scale,
      w: panel.w * scale,
      h: panel.h * scale,
    })), { pageWidth: size.width }),
  };
}

/**
 * The panel a box is, within the few pixels the line is drawn with. The page may
 * have been fitted to another size since the panels were measured (a side panel
 * opened), so they are compared at the size the box was read at.
 */
function panelOf(box, panels) {
  const near = (a, b) => Math.abs(a - b * (box.width / panels.pageWidth)) <= 6;
  return panels.find((panel) => near(box.x, panel.x) && near(box.y, panel.y) && near(box.w, panel.w) && near(box.h, panel.h)) || null;
}

test('the line goes round the panel the chosen thing is in, and nowhere in the page', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // WebKit does not know Android's interactive-widget key and says so once.
  page.on('console', (m) => {
    if (m.type() === 'error' && !/interactive-widget/.test(m.text())) errors.push(m.text());
  });

  await page.setViewportSize({ width: 1366, height: 768 });
  const { panels, index } = await twoPanelPage(page);

  // An empty page with nothing chosen and nothing tapped: no line at all.
  expect((await blueLine(page)).count).toBe(0);

  // A caption goes into a panel and is chosen straight away.
  await page.locator('#tools button[data-tool="caption"]').click();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo add caption');
  await expect.poll(async () => panelOf(await blueLine(page), panels)?.id).toBeTruthy();

  const line = await blueLine(page);
  expect(line.count).toBeGreaterThan(0);
  const panel = panelOf(line, panels);
  expect(panel).not.toBeNull();
  // A panel is a strip of the page, never the whole page.
  expect(line.w).toBeLessThan(line.width - 8);

  // The panel the line names is the panel the caption really went into.
  const doc = await comicDoc(page);
  const objects = doc.pages[index].objects;
  const caption = objects.at(-1);
  expect(caption.type).toBe('caption');
  expect(caption.panelId).toBe(panel.id);
  // The line is not a thing in the page: the caption is all that was added.
  expect(objects.filter((o) => o.type === 'caption')).toHaveLength(1);

  // The line is on the top layer only. Along the panel's bottom edge - where
  // the caption's own handles are not - the page's own canvas has no blue at
  // all, so no export, print, thumbnail or reader picture can show it.
  for (const fx of [0.25, 0.5, 0.75]) {
    const colour = await pageColour(page, line.x + line.w * fx, line.y + line.h - 2);
    expect(isBlue(colour)).toBe(false);
  }

  // One Ctrl+Z takes the caption away, and the line with it: the line adds no
  // undo step of its own.
  await page.keyboard.press('Control+z');
  await expect(page.locator('#undo')).not.toHaveAttribute('title', 'Undo add caption');
  await drawn(page);
  expect((await blueLine(page)).count).toBe(0);
  expect(errors).toEqual([]);
});

test('a tap in another panel moves the line there, and drawing takes it away', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 1366, height: 768 });
  const { panels } = await twoPanelPage(page);
  const [top, bottom] = panels;
  const box = await page.locator('#stage canvas.upper-canvas').boundingBox();
  // A point near a panel's right edge: the page's own "start here" buttons sit
  // in the middle of a blank page, and a tap there would land on one of them.
  const corner = (panel) => ({
    x: box.x + panel.x + panel.w * 0.9,
    y: box.y + panel.y + panel.h * 0.5,
  });

  // A tap in the lower panel names it, with nothing chosen.
  const low = corner(bottom);
  await page.mouse.click(low.x, low.y);
  await drawn(page);
  let line = await blueLine(page);
  expect(line.count).toBeGreaterThan(0);
  expect(panelOf(line, panels)?.id).toBe(bottom.id);

  // A drawing tool owns the page: the line is gone, and the stroke is what the
  // child is making.
  await page.locator('#tools button[data-tool="draw"]').click();
  await drawn(page);
  expect((await blueLine(page)).count).toBe(0);

  // Out of the drawing tool, the line comes back where the child's tap put it.
  await page.keyboard.press('Escape');
  await drawn(page);
  line = await blueLine(page);
  expect(line.count).toBeGreaterThan(0);
  expect(panelOf(line, panels)?.id).toBe(bottom.id);

  // A tap in the upper panel moves it there, and it is one panel only.
  const high = corner(top);
  await page.mouse.click(high.x, high.y);
  await drawn(page);
  line = await blueLine(page);
  expect(panelOf(line, panels)?.id).toBe(top.id);
  expect(errors).toEqual([]);
});

test('with nothing chosen, a new caption goes into the panel the line names', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const { panels, index } = await twoPanelPage(page);
  const bottom = panels[1];
  const box = await page.locator('#stage canvas.upper-canvas').boundingBox();
  await page.mouse.click(box.x + bottom.x + bottom.w * 0.9, box.y + bottom.y + bottom.h * 0.5);
  await drawn(page);
  expect(panelOf(await blueLine(page), panels)?.id).toBe(bottom.id);

  // Make with ChatGPT starts from the same panel.
  await page.locator('#tools button[data-tool="ai-picture"]').click();
  const dialog = page.getByRole('dialog', { name: 'Make with ChatGPT' });
  await dialog.locator('.aipic-card', { hasText: 'A scene' }).click();
  await dialog.getByRole('button', { name: '🏞️ A place' }).click();
  await expect(dialog.getByRole('button', { name: '2', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.locator('#tools button[data-tool="caption"]').click();
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo add caption');
  const doc = await comicDoc(page);
  expect(doc.pages[index].objects.at(-1).panelId).toBe(bottom.id);
});

test('a picture asked for one panel still lands there after a tap in another', async ({ page, browserName }) => {
  // Firefox empties the clipboard of a paste event made by a script, so there is
  // no picture in it to place; the other engines cover this.
  test.skip(browserName === 'firefox', 'a scripted paste carries no picture in Firefox');
  await page.context().route('https://chatgpt.com/**', (route) => route.fulfill({
    status: 200, contentType: 'text/html', body: '<p>stub</p>',
  }));
  await page.setViewportSize({ width: 1366, height: 768 });
  const { panels, index } = await twoPanelPage(page);
  const [top, bottom] = panels;

  // Copy a request for the lower panel.
  await page.locator('#tools button[data-tool="ai-picture"]').click();
  const dialog = page.getByRole('dialog', { name: 'Make with ChatGPT' });
  await dialog.locator('.aipic-card', { hasText: 'A scene' }).click();
  await dialog.getByRole('button', { name: '🏞️ A place' }).click();
  await dialog.getByRole('button', { name: '2', exact: true }).click();
  const popup = page.waitForEvent('popup');
  await dialog.getByRole('link', { name: /Copy and open ChatGPT/ }).click();
  await (await popup).close();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Tap the upper panel: the line keeps showing where the next paste goes.
  const box = await page.locator('#stage canvas.upper-canvas').boundingBox();
  await page.mouse.click(box.x + top.x + top.w * 0.9, box.y + top.y + top.h * 0.5);
  await drawn(page);
  expect(panelOf(await blueLine(page), panels)?.id).toBe(bottom.id);

  // Ctrl+V a picture: it lands in the panel it was asked for.
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 300;
    const g = c.getContext('2d');
    g.fillStyle = '#3366ff';
    g.fillRect(0, 0, 400, 300);
    const blob = await new Promise((done) => { c.toBlob(done, 'image/png'); });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo paste picture');
  const doc = await comicDoc(page);
  expect(doc.pages[index].objects.at(-1).panelId).toBe(bottom.id);
});
