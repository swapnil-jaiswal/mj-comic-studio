/**
 * Reader review fixes R2: browser checks through the reader's real buttons.
 *
 * 1. Back that becomes disabled while it holds the keyboard hands focus to Next,
 *    and Enter then ArrowRight keep working on page 1.
 * 2. The crop glides with the page, so the panel being left stays in view.
 * 3. The crop and frame hold the stop's content-safe bounds (a protruding caption).
 * 4. Only the active stop's ▶ Play cartoon targets are shown and tabbable, and
 *    the active one stays wholly inside the crop.
 * 5. Back keeps panel by panel on the page before, all uncovered (a second Back
 *    re-covers its last stop); an uncovered page's Back is disabled.
 * 6. Speech is held open so cancel-before-new-speech is checked, and page 1 is
 *    saved panel by panel so "the page before opens with all panels showing" can fail.
 */
import { test, expect } from '@playwright/test';
import { BRANCH_URL } from './targets.js';
import {
  comicFile, pageOf, caption, flipbookAt, openComic, openReader,
} from './r2-fixtures.js';

const LAPTOP = 'chromium-laptop-1366x768';
const PHONE = 'chromium-pixel-412x915';
const IPHONE = 'webkit-iphone-390x844';
const READABLE = new Set([LAPTOP, PHONE, IPHONE]);
const PHONES = new Set([PHONE, IPHONE]);
const NEXT_WORDS = /^(Next page ▶|Next panel ▶|The end ▶)$/;

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(!READABLE.has(testInfo.project.name), `reader projects only (${testInfo.project.name})`);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* a browser with no storage is not this test's business */ }
  });
});

const TWO_PANELS = [
  { id: 'p1', x: 30, y: 60, w: 1180, h: 500 },
  { id: 'p2', x: 30, y: 600, w: 1180, h: 500 },
];

/** A one-page comic with two panels, saved panel by panel. */
function twoPanels() {
  return comicFile([pageOf({ id: 'page_one', panels: TWO_PANELS })], 'Two panels');
}

/** A caption in each panel, so each stop has words. */
function twoCaptions() {
  const objects = [
    caption('cap_a', TWO_PANELS[0], 'One'),
    caption('cap_b', TWO_PANELS[1], 'Two'),
  ];
  return comicFile([pageOf({ id: 'page_one', panels: TWO_PANELS, objects })], 'Two captions');
}

/** Clip-path inset of an element, as a rectangle in viewport pixels. */
async function clipRectOf(page, selector, scaled) {
  return page.evaluate(({ sel, useScale }) => {
    const el = document.querySelector(sel);
    const r = el.getBoundingClientRect();
    const m = /inset\(([^)]+)\)/.exec(getComputedStyle(el).clipPath);
    if (!m) return { raw: getComputedStyle(el).clipPath, rect: null };
    const parts = m[1].trim().split(/\s+/).map(Number.parseFloat);
    const [top, right = top, bottom = top, left = right] = parts;
    const f = useScale ? r.width / el.offsetWidth : 1;
    return {
      raw: getComputedStyle(el).clipPath,
      rect: {
        left: r.left + left * f,
        top: r.top + top * f,
        right: r.right - right * f,
        bottom: r.bottom - bottom * f,
      },
    };
  }, { sel: selector, useScale: scaled });
}

test('1: Back disabled at the first stop hands focus to Next, and the arrows still work', async ({ page }) => {
  await openComic(page, twoPanels(), 'two-panels.comic');
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const next = reader.locator('.export-reader-bar').getByRole('button', { name: NEXT_WORDS });
  const back = reader.locator('.export-reader-bar').getByRole('button', { name: /^◀ Back$/ });

  // Page 1 opens panel by panel (the page was saved that way), at its first panel.
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 1 of 2$/);
  await expect(back).toBeDisabled();

  // Next uncovers the second panel; Back is now live.
  await next.click();
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 2 of 2$/);
  await expect(back).toBeEnabled();
  await page.waitForTimeout(400);

  // Keyboard: focus Back and press Enter. It covers panel 2 again, and Back is
  // disabled at the first stop: focus must move to Next, not fall to <body>.
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 1 of 2$/);
  await expect(back).toBeDisabled();
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Next panel ▶');

  // ArrowRight still reaches the reader: it uncovers panel 2 again.
  await page.keyboard.press('ArrowRight');
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 2 of 2$/);
  await expect(back).toBeEnabled();
});

test('2: the crop glides with the page, so the panel being left is still visible mid-glide', async ({ page }) => {
  await openComic(page, twoPanels(), 'two-panels.comic');
  const reader = await openReader(page);
  const next = reader.locator('.export-reader-bar').getByRole('button', { name: NEXT_WORDS });
  const pageEl = reader.locator('.export-reader-page');
  await expect(pageEl).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/);
  await page.waitForTimeout(500);

  await next.click();
  const mid = await page.evaluate(() => new Promise((resolve) => {
    const img = document.querySelector('.export-reader-page');
    const layer = document.querySelector('.flipbook-read-layer');
    let best = 0;
    let first = null;
    const t0 = performance.now();
    const sample = () => {
      const style = getComputedStyle(img);
      const imgRect = img.getBoundingClientRect();
      const k = imgRect.width / img.offsetWidth;
      const m = /inset\(([^)]+)\)/.exec(style.clipPath);
      const parts = m ? m[1].trim().split(/\s+/).map(Number.parseFloat) : [0, 0, 0, 0];
      const [top, right = top, bottom = top, left = right] = parts;
      const clip = {
        left: imgRect.left + left * k,
        top: imgRect.top + top * k,
        right: imgRect.right - right * k,
        bottom: imgRect.bottom - bottom * k,
      };
      // The leaving panel: 30,60,1180,500 of the 1240x1754 page.
      const leave = {
        left: imgRect.left + (30 / 1240) * imgRect.width,
        right: imgRect.left + (1210 / 1240) * imgRect.width,
        top: imgRect.top + (60 / 1754) * imgRect.height,
        bottom: imgRect.top + (560 / 1754) * imgRect.height,
      };
      const overlapW = Math.max(0, Math.min(clip.right, leave.right) - Math.max(clip.left, leave.left));
      const overlapH = Math.max(0, Math.min(clip.bottom, leave.bottom) - Math.max(clip.top, leave.top));
      const area = (leave.right - leave.left) * (leave.bottom - leave.top);
      if (area > 0) best = Math.max(best, (overlapW * overlapH) / area);
      if (!first) {
        first = {
          transition: style.transitionProperty,
          duration: style.transitionDuration,
          playTransition: getComputedStyle(layer).transitionProperty,
        };
      }
      if (performance.now() - t0 < 230) requestAnimationFrame(sample);
      else resolve({ ...first, leaveVisible: best });
    };
    requestAnimationFrame(sample);
  }));
  expect(mid.transition).toContain('clip-path');
  expect(mid.duration).toContain('0.26s');
  expect(mid.playTransition).toContain('clip-path');
  // The panel being left has not vanished: the moving crop still shows it.
  expect(mid.leaveVisible).toBeGreaterThan(0.3);

  // It settles on the second panel's crop.
  await page.waitForTimeout(450);
  const settled = await page.evaluate(() => {
    const img = document.querySelector('.export-reader-page');
    const r = img.getBoundingClientRect();
    const m = /inset\(([^)]+)\)/.exec(getComputedStyle(img).clipPath);
    const p = m[1].trim().split(/\s+/).map(Number.parseFloat);
    const k = r.width / img.offsetWidth;
    return { top: r.top + p[0] * k, bottom: r.bottom - (p[2] ?? p[0]) * k };
  });
  const imgBox = await pageEl.boundingBox();
  // The second panel starts at page y 600: its crop starts at 600 mapped - 12.
  const secondY = imgBox.y + (600 / 1754) * imgBox.height;
  expect(Math.abs(settled.top - (secondY - 12))).toBeLessThan(2);
});

test('2b: with reduced motion the crop is a jump cut, as instant as the move', async ({ browser }) => {
  const context = await browser.newContext({
    reducedMotion: 'reduce', viewport: { width: 1366, height: 768 },
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      try {
        localStorage.setItem('comic-studio.install-note-seen', '1');
        localStorage.setItem('comic-studio.sample-note-seen', '1');
      } catch { /* nothing to remember */ }
    });
    await page.goto(BRANCH_URL);
    await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
    await page.locator('input[accept*=".comic"]').setInputFiles({
      name: 'two-panels.comic', mimeType: 'application/zip', buffer: twoPanels(),
    });
    await expect(page.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
    const reader = await openReader(page);
    const next = reader.locator('.export-reader-bar').getByRole('button', { name: NEXT_WORDS });
    await expect(reader.locator('.export-reader-page')).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/);
    await page.waitForTimeout(300);
    await next.click();
    const now = await page.evaluate(() => new Promise((resolve) => {
      requestAnimationFrame(() => {
        const img = document.querySelector('.export-reader-page');
        const style = getComputedStyle(img);
        resolve({
          transition: style.transitionProperty,
          duration: style.transitionDuration,
          animations: document.getAnimations().length,
          frame: img.getAttribute('data-reader-frame'),
        });
      });
    }));
    expect(now.transition).toBe('none');
    expect(now.duration).toBe('0s');
    expect(now.animations).toBe(0);
    expect(now.frame).toMatch(/^30\.0/);
  } finally {
    await context.close();
  }
});

test('3: the crop holds a caption that sticks out below its panel', async ({ page }) => {
  const panels = [
    { id: 'p1', x: 30, y: 60, w: 1180, h: 400 },
    { id: 'p2', x: 30, y: 700, w: 1180, h: 400 },
  ];
  // Caption assigned to panel 1, hanging 140 page units below its frame.
  const cap = caption('cap_over', panels[0], 'This caption hangs below its panel.', {
    x: 90, y: 300, w: 420, h: 300,
  });
  await openComic(page, comicFile([pageOf({ id: 'page_one', panels, objects: [cap] })], 'Overhang'), 'overhang.comic');
  const reader = await openReader(page);
  const pageEl = reader.locator('.export-reader-page');
  await expect(pageEl).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/);
  await page.waitForTimeout(500);

  // The frame is the content-safe stop: grown down to the caption's bottom (600).
  const frame = (await pageEl.getAttribute('data-reader-frame')).split(',').map(Number);
  expect(frame[0]).toBeCloseTo(30, 0);
  expect(frame[1]).toBeCloseTo(60, 0);
  expect(frame[2]).toBeCloseTo(1180, 0);
  expect(frame[1] + frame[3]).toBeGreaterThanOrEqual(599);

  // And the crop really shows the caption's bottom on screen.
  const clip = await clipRectOf(page, '.export-reader-page', true);
  const imgBox = await pageEl.boundingBox();
  const captionBottom = imgBox.y + (600 / 1754) * imgBox.height;
  expect(clip.rect.bottom).toBeGreaterThanOrEqual(captionBottom - 1);
});

function flipbookComic() {
  const panels = [
    { id: 'p1', x: 30, y: 60, w: 1180, h: 500 },
    { id: 'p2', x: 30, y: 650, w: 1180, h: 500 },
  ];
  // Panel 1's cartoon sits right against the panel's right edge; panel 2's is central.
  const near = flipbookAt({ x: 1145, y: 420, w: 60, h: 60 }, 'p1');
  const middle = flipbookAt({ x: 400, y: 800, w: 400, h: 300 }, 'p2');
  return comicFile([pageOf({ id: 'page_one', panels, objects: [near, middle] })], 'Cartoons');
}

test('4: only the active stop has a live ▶ Play cartoon, and it stays inside the crop', async ({ page }) => {
  await openComic(page, flipbookComic(), 'cartoons.comic');
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const next = reader.locator('.export-reader-bar').getByRole('button', { name: NEXT_WORDS });
  const back = reader.locator('.export-reader-bar').getByRole('button', { name: /^◀ Back$/ });
  const buttons = reader.locator('.flipbook-read-play');
  await expect(buttons).toHaveCount(2);
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 1 of 2$/);
  await expect(reader.locator('.export-reader-page')).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/);
  await page.waitForTimeout(500);

  // Panel 1 is the active stop: only its ▶ is shown and tabbable.
  await expect(buttons.nth(0)).toBeVisible();
  await expect(buttons.nth(1)).toBeHidden();
  const secondInert = await buttons.nth(1).evaluate((el) => ({ hidden: el.hidden, tabIndex: el.tabIndex }));
  expect(secondInert).toEqual({ hidden: true, tabIndex: -1 });

  // Tabbing through the reader never lands on the covered panel's ▶.
  await next.focus();
  let landedOnHidden = false;
  for (let step = 0; step < 8; step += 1) {
    await page.keyboard.press('Tab');
    const onHidden = await buttons.nth(1).evaluate((el) => document.activeElement === el);
    if (onHidden) landedOnHidden = true;
  }
  expect(landedOnHidden).toBe(false);

  // The active target's whole 44 px box is inside the crop window (nudged inward).
  const playClip = await clipRectOf(page, '.flipbook-read-layer', false);
  const box = await buttons.nth(0).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(playClip.rect.left - 0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(playClip.rect.right + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(playClip.rect.top - 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(playClip.rect.bottom + 0.5);

  // Next panel: panel 1's target goes, panel 2's arrives.
  await next.click();
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 2 of 2$/);
  await expect(buttons.nth(0)).toBeHidden();
  await expect(buttons.nth(1)).toBeVisible();

  // A focused ▶ that hides hands focus to Next.
  await buttons.nth(1).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(counter).toHaveText(/^Page 1 \/ 1 · Panel 1 of 2$/);
  await expect(buttons.nth(1)).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Next panel ▶');
  await expect(back).toBeDisabled();
});

test('5a: a page that cannot be hidden (uncovered) keeps Back disabled on page 1', async ({ page }) => {
  const panels = [
    { id: 'p1', x: 30, y: 60, w: 570, h: 500 },
    { id: 'p2', x: 640, y: 60, w: 570, h: 500 },
  ];
  // A caption across both panels: not inside any stop, so the page is uncovered
  // and is shown whole, while still counting two reading stops.
  const cap = caption('cap_wide', { id: 'p1', x: 0, y: 0, w: 0, h: 0 }, 'Across the page', {
    x: 200, y: 900, w: 840, h: 200, panelId: null,
  });
  await openComic(page, comicFile([pageOf({ id: 'page_one', panels, objects: [cap] })], 'Uncovered'), 'uncovered.comic');
  const reader = await openReader(page);
  const back = reader.locator('.export-reader-bar').getByRole('button', { name: /^◀ Back$/ });
  await expect(reader.locator('.export-reader-count')).toHaveText(/^Page 1 \/ 1/);
  await expect(reader.locator('.export-reader-page')).not.toHaveAttribute('data-reader-frame', /./);
  await expect(back).toBeDisabled();
});

function twoPages() {
  const panels = (prefix) => [
    { id: `${prefix}1`, x: 30, y: 60, w: 1180, h: 500 },
    { id: `${prefix}2`, x: 30, y: 600, w: 1180, h: 500 },
  ];
  return comicFile([
    pageOf({ id: 'page_one', panels: panels('a') }),
    pageOf({ id: 'page_two', panels: panels('b') }),
  ], 'Two pages');
}

test('5b: Back opens the page before panel by panel with all panels showing, so a second Back re-covers', async ({ page }) => {
  await openComic(page, twoPages(), 'two-pages.comic', 2);
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const next = reader.locator('.export-reader-bar').getByRole('button', { name: NEXT_WORDS });
  const back = reader.locator('.export-reader-bar').getByRole('button', { name: /^◀ Back$/ });
  const switchBtn = reader.locator('.export-reader-bar [data-reading]');
  const covers = reader.locator('[data-reveal-cover]');
  const pageEl = reader.locator('.export-reader-page');

  // Page 1 was saved panel by panel: read it, then turn to page 2.
  await expect(counter).toHaveText(/^Page 1 \/ 2 · Panel 1 of 2$/);
  await next.click();
  await expect(counter).toHaveText(/^Page 1 \/ 2 · Panel 2 of 2$/);
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ 2 · Panel 1 of 2$/);
  await page.waitForTimeout(400);

  // Back to page 1: panel by panel, every panel uncovered, framed on its last stop.
  await back.click();
  await expect(counter).toHaveText(/^Page 1 \/ 2 · Panel 2 of 2$/);
  await expect(covers).toHaveCount(0);
  await expect(switchBtn).toHaveText('Whole page');
  await expect(back).toBeEnabled();
  await expect(pageEl).toHaveAttribute('data-reader-frame', /^30\.0/);

  // A second Back re-covers page 1's last stop (C25 across the page turn).
  await back.click();
  await expect(counter).toHaveText(/^Page 1 \/ 2 · Panel 1 of 2$/);
  await expect(covers).toHaveCount(1);
  await expect(back).toBeDisabled();
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Next panel ▶');
});

test('5d: with the keyboard, Back onto the page before keeps focus on Back, so Enter again goes back', async ({ page }) => {
  await openComic(page, twoPages(), 'two-pages.comic', 2);
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const next = reader.locator('.export-reader-bar').getByRole('button', { name: NEXT_WORDS });
  const back = reader.locator('.export-reader-bar').getByRole('button', { name: /^◀ Back$/ });

  await next.click();
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ 2 · Panel 1 of 2$/);
  await page.waitForTimeout(400);

  // Enter on Back turns to page 1 (all panels showing); focus stays on Back.
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(counter).toHaveText(/^Page 1 \/ 2 · Panel 2 of 2$/);
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('◀ Back');
  // Enter again goes back one more stop, never forward to page 2.
  await page.keyboard.press('Enter');
  await expect(counter).toHaveText(/^Page 1 \/ 2 · Panel 1 of 2$/);
});

test('5c: a stage resize during a glide keeps gliding to the new box instead of snapping', async ({ page }, testInfo) => {
  test.skip(!PHONES.has(testInfo.project.name), 'a phone top bar wraps when the counter gains its panel words');
  // Saved whole, so the reader opens on the whole page with the short counter.
  await openComic(page, comicFile([pageOf({ id: 'page_one', panels: TWO_PANELS, reveal: null })], 'Two panels'), 'two-panels.comic');
  const reader = await openReader(page);
  const switchBtn = reader.locator('.export-reader-bar [data-reading]');
  await expect(reader.locator('.export-reader-count')).toHaveText('Page 1 / 1');
  await expect(switchBtn).toHaveText('Panel by panel');
  await page.waitForTimeout(300);

  // Watch the stage from outside: the reader's own observer runs first, so what
  // is recorded is the state the resize left the page in.
  await page.evaluate(() => {
    const stageEl = document.querySelector('.export-reader-stage');
    const img = document.querySelector('.export-reader-page');
    const seen = [];
    window.__r2resize = { seen, start: stageEl.getBoundingClientRect().height };
    new ResizeObserver(() => {
      seen.push({
        height: stageEl.getBoundingClientRect().height,
        transition: img.style.transition,
        transform: img.style.transform,
      });
    }).observe(stageEl);
  });
  // Panel by panel: the counter gains " · Panel 1 of 2", the phone's top bar
  // wraps and the stage gets shorter, all while the page glides to panel 1.
  await switchBtn.click();
  await page.waitForTimeout(600);
  const result = await page.evaluate(() => window.__r2resize);
  const resized = result.seen.filter((r) => Math.abs(r.height - result.start) > 0.5);
  // The stage really did change size during the move.
  expect(resized.length).toBeGreaterThan(0);
  // And the page kept its glide: not snapped to the end by the resize.
  expect(resized.every((r) => r.transition !== 'none' && /transform/.test(r.transition))).toBe(true);
  await expect(reader.locator('.export-reader-count')).toHaveText('Page 1 / 1 · Panel 1 of 2');
  await expect(reader.locator('.export-reader-page')).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/);
});

test('6b: moving to the next stop cancels the voice that is still speaking, then speaks the new stop', async ({ page }) => {
  // A speech engine whose utterances are held open: only the reader's own
  // cancel() can stop the first one, so the order of events is what is checked.
  await page.addInitScript(() => {
    const log = [];
    const synth = {
      getVoices: () => [{ name: 'English (United Kingdom)', lang: 'en-GB', localService: true, default: true }],
      speak(utter) { log.push({ type: 'speak', text: utter.text }); },
      cancel() { log.push({ type: 'cancel' }); },
      pause() {}, resume() {}, addEventListener() {}, removeEventListener() {},
    };
    class Utterance {
      constructor(text) { this.text = text; }
    }
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
    window.__speechLog = log;
  });
  await openComic(page, twoCaptions(), 'two-captions.comic');
  const reader = await openReader(page);
  const pill = reader.locator('.export-reader-bar').getByRole('button', { name: /Read to me/ });
  const next = reader.locator('.export-reader-bar').getByRole('button', { name: NEXT_WORDS });
  await expect(pill).toBeVisible();
  await pill.click();
  await expect.poll(async () => (await page.evaluate(() => window.__speechLog.length))).toBeGreaterThan(0);

  // Panel 1 is speaking (held open): press Next.
  await next.click();
  await expect.poll(async () => (await page.evaluate(() => window.__speechLog.filter((e) => e.type === 'speak').length))).toBe(2);
  const log = await page.evaluate(() => window.__speechLog);
  const speaks = log.map((e, i) => ({ ...e, i })).filter((e) => e.type === 'speak');
  expect(speaks[0].text).toContain('One');
  expect(speaks[1].text).toContain('Two');
  // A cancel sits between the held utterance and the new speech.
  const cancelAt = log.findIndex((e, i) => e.type === 'cancel' && i > speaks[0].i && i < speaks[1].i);
  expect(cancelAt).toBeGreaterThan(-1);
});
