/**
 * Reader wave R1 (approved 18 Dec 2026).
 *
 * P3  ✨ Make another episode leaves the reading bar on ordinary pages and
 *     stays on The End card; 🖨️ Print stays in the bar on a laptop, and a
 *     phone has no printer, so it gains a whole row back in its bar.
 *
 * Run on the laptop and the Pixel phone (chromium-pixel-412x915). Everything
 * is pressed through the reader's real buttons.
 */
import { test, expect } from '@playwright/test';

const LAPTOP = 'chromium-laptop-1366x768';
const PHONE = 'chromium-pixel-412x915';
const READABLE = new Set([LAPTOP, PHONE]);
const NEXT_WORDS = /^(Next page ▶|Next panel ▶|The end ▶)$/;

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(!READABLE.has(testInfo.project.name), `the laptop and the phone only (${testInfo.project.name})`);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* a browser with no storage is not this test's business */ }
  });
});

/** Open the sample comic in the reader, with its own tool. */
async function openReader(page) {
  await page.goto('/');
  await page.locator('#stage canvas.lower-canvas').waitFor({ timeout: 20000 });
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

/** Press Next until the reader says The end, and hand back that button. */
async function readToTheEnd(reader) {
  const next = reader.getByRole('button', { name: NEXT_WORDS });
  for (let press = 0; press < 40; press += 1) {
    if ((await next.textContent()) === 'The end ▶') return next;
    await next.click();
    await expect(next).toBeVisible();
  }
  throw new Error('The reader never reached the end of the sample');
}

/** A stand-in speech engine that records every word the reader asks it to say. */
function fakeSpeech(page) {
  return page.addInitScript(() => {
    const spoken = [];
    const synth = {
      getVoices: () => [{ name: 'English (United Kingdom)', lang: 'en-GB', localService: true, default: true }],
      speak(utter) {
        spoken.push(utter.text);
        setTimeout(() => { if (typeof utter.onend === 'function') utter.onend(); }, 0);
      },
      cancel() {},
      pause() {},
      resume() {},
      addEventListener() {},
      removeEventListener() {},
    };
    class Utterance {
      constructor(text) { this.text = text; }
    }
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
    window.__spoken = spoken;
  });
}

test('P3: no Make another episode in the reading bar, but it is on The End card', async ({ page }, testInfo) => {
  const reader = await openReader(page);
  const bar = reader.locator('.export-reader-bar');
  // Ordinary pages: the bar has no episode button at all.
  await expect(bar.getByRole('button', { name: /Make another episode/ })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: /Make another episode/ })).toHaveCount(0);

  // Print stays in the laptop's bar (the protected export-shapes test presses
  // it there); a phone has no printer and no Print.
  if (testInfo.project.name === LAPTOP) {
    const print = bar.getByRole('button', { name: /Print/ });
    await expect(print).toBeVisible();
    expect((await print.boundingBox()).height).toBeGreaterThanOrEqual(44);
  } else {
    await expect(bar.getByRole('button', { name: /Print/ })).toHaveCount(0);
  }

  // A phone's bar fits in two rows again: Back + Next, then the other ways on.
  if (testInfo.project.name === PHONE) {
    const rows = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.export-reader-bar button')]
        .filter((b) => !b.hidden && b.offsetParent !== null);
      return [...new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top)))].length;
    });
    expect(rows).toBeLessThanOrEqual(2);
  }

  // The End card still offers it, the same action as before.
  const next = await readToTheEnd(reader);
  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();
  const episode = card.getByRole('button', { name: '✨ Make another episode' });
  await expect(episode).toBeVisible();
  expect((await episode.boundingBox()).height).toBeGreaterThanOrEqual(44);
});

test('Z1: with reduced motion, Panel by panel is a jump cut that really goes panel by panel', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fakeSpeech(page);
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const next = reader.getByRole('button', { name: NEXT_WORDS });
  const pill = reader.getByRole('button', { name: /Read to me/ });
  const switchBtn = reader.locator('.export-reader-bar [data-reading]');
  const pageEl = reader.locator('.export-reader-page');
  const covers = reader.locator('[data-reveal-cover]');
  const spoken = () => page.evaluate(() => Array.from(globalThis.__spoken || []));
  const transitionOf = (locator) => locator.evaluate((el) => getComputedStyle(el).transitionDuration);

  // Page 2 is the one with a title bar, two pictures and the narration.
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ \d+$/);
  await expect(pill).toBeVisible();
  await pill.click();

  // Panel by panel: the title bar is the first stop, and the other three stops
  // are covered — no fade on any cover.
  await switchBtn.click();
  await expect(switchBtn).toHaveText('Whole page');
  await expect(covers).toHaveCount(3);
  const coverTimes = await page.evaluate(() => [...document.querySelectorAll('[data-reveal-cover]')]
    .map((cover) => getComputedStyle(cover).transitionDuration));
  expect(coverTimes.every((t) => t === '0s')).toBe(true);
  await expect(pageEl).toHaveAttribute('data-reader-frame', /./);
  const titleFrame = await pageEl.getAttribute('data-reader-frame');
  expect(await transitionOf(pageEl)).toBe('0s');
  // Read to me says the stop on screen: the title bar.
  await expect.poll(async () => (await spoken()).slice(-1)[0]).toBe('Page 1 · Episode 1');
  // Jump cut: no moving layers at all.
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);

  // Press 1: picture 1 — the page jumps to its frame and the counter moves.
  await next.click();
  await expect(covers).toHaveCount(2);
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 1 of 2$/);
  await expect(pageEl).not.toHaveAttribute('data-reader-frame', titleFrame);
  expect(await transitionOf(pageEl)).toBe('0s');
  expect(await pageEl.evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
  await expect.poll(async () => (await spoken()).slice(-1)[0]).toBe('Look, a map!');
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);

  // C25 with reduced motion: Back puts the picture's cover back at once (no
  // fade), the frame jumps to the title bar and the voice follows it.
  const backBtn = reader.locator('.export-reader-bar').getByRole('button', { name: /^◀ Back$/ });
  await backBtn.click();
  await expect(covers).toHaveCount(3);
  await expect(counter).toHaveText(/^Page 2 \/ \d+$/);
  await expect(pageEl).toHaveAttribute('data-reader-frame', titleFrame);
  expect(await transitionOf(pageEl)).toBe('0s');
  // All three covers are in front again, at once, with no transition to run.
  const backCoverState = await page.evaluate(() => [...document.querySelectorAll('[data-reveal-cover]')]
    .map((c) => ({
      hidden: c.hidden,
      opacity: c.style.opacity,
      transition: c.style.transition,
      duration: getComputedStyle(c).transitionDuration,
    })));
  expect(backCoverState).toHaveLength(3);
  expect(backCoverState.every((s) => !s.hidden && s.opacity === '1')).toBe(true);
  expect(backCoverState.filter((s) => s.transition === 'none')).toHaveLength(1);
  expect(backCoverState.every((s) => s.duration === '0s')).toBe(true);
  await expect.poll(async () => (await spoken()).slice(-1)[0]).toBe('Page 1 · Episode 1');
  // Next uncovers picture 1 again, still as a jump cut.
  await next.click();
  await expect(covers).toHaveCount(2);
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 1 of 2$/);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);

  // Press 2: picture 2.
  await next.click();
  await expect(covers).toHaveCount(1);
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 2 of 2$/);
  await expect.poll(async () => (await spoken()).slice(-1)[0]).toBe('Treasure! Let\'s go!');

  // Press 3: the narration; nothing is left, so Next promises the next page.
  await next.click();
  await expect(covers).toHaveCount(0);
  await expect(counter).toHaveText(/^Page 2 \/ \d+ · Panel 2 of 2$/);
  await expect(next).toHaveText('Next page ▶');
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('C25: Back in panel by panel covers the last stop again before turning the page', async ({ page }) => {
  const reader = await openReader(page);
  const counter = reader.locator('.export-reader-count');
  const next = reader.getByRole('button', { name: NEXT_WORDS });
  const back = reader.locator('.export-reader-bar').getByRole('button', { name: /^◀ Back$/ });
  const switchBtn = reader.locator('.export-reader-bar [data-reading]');
  const pageEl = reader.locator('.export-reader-page');
  const covers = reader.locator('[data-reveal-cover]');

  // Page 1's first stop: Back is disabled, as it always was.
  await expect(back).toBeDisabled();

  // Page 2, panel by panel: title bar, two pictures, narration.
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ \d+$/);
  await switchBtn.click();
  await expect(covers).toHaveCount(3);
  await expect(back).toBeEnabled();

  // Press 1 -> picture 1; press 2 -> picture 2.
  await next.click();
  await next.click();
  await expect(counter).toHaveText(/^Page 2 \/ 3 · Panel 2 of 2$/);
  await expect(covers).toHaveCount(1);
  await expect(pageEl).toHaveAttribute('data-reader-frame', /./);
  const frameTwo = await pageEl.getAttribute('data-reader-frame');

  // Back: picture 2 is covered again, the frame goes back to picture 1, the
  // counter and Next follow it, and focus stays on Back.
  await back.click();
  await expect(counter).toHaveText(/^Page 2 \/ 3 · Panel 1 of 2$/);
  await expect(covers).toHaveCount(2);
  await expect(next).toHaveText('Next panel ▶');
  await expect(pageEl).not.toHaveAttribute('data-reader-frame', frameTwo);
  const frameOne = await pageEl.getAttribute('data-reader-frame');
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toContain('Back');

  // Back again: the title bar stop, which is no picture to count.
  await back.click();
  await expect(counter).toHaveText(/^Page 2 \/ 3$/);
  await expect(covers).toHaveCount(3);
  await expect(pageEl).not.toHaveAttribute('data-reader-frame', frameOne);

  // Back at the first stop opens page 1: Back keeps panel by panel with every
  // panel showing (L4), so the cover page has one stop and Back is disabled
  // there, with the keyboard moving on to Next.
  await back.click();
  await expect(counter).toHaveText(/^Page 1 \/ 3 · Panel 1 of 1$/);
  await expect(covers).toHaveCount(0);
  await expect(switchBtn).toHaveText('Whole page');
  await expect(pageEl).not.toHaveAttribute('data-reader-frame', /./);
  await expect(back).toBeDisabled();
  expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('Next page ▶');

  // The End open: the bar's Back closes the card first, on the same page.
  const end = await readToTheEnd(reader);
  await end.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();
  const lastWords = await counter.textContent();
  await back.click();
  await expect(card).toHaveCount(0);
  await expect(counter).toHaveText(lastWords);
  await expect(reader).toBeVisible();
});

test('P4: the zoomed panel is cropped to its frame plus 12 px, so the dark stage shows all round', async ({ page }) => {
  const reader = await openReader(page);
  const next = reader.getByRole('button', { name: NEXT_WORDS });
  const switchBtn = reader.locator('.export-reader-bar [data-reading]');
  const pageEl = reader.locator('.export-reader-page');

  // The sample's page 2, picture 1: its frame is 40,180,1160,527, grown to hold
  // the bubble and character assigned to it (content-safe bounds, R2 item 3).
  await next.click();
  await switchBtn.click();
  await next.click();
  await expect(pageEl).toHaveAttribute('data-reader-frame', '40.05,48.94,1160.02,664.06');
  await expect(pageEl).toHaveAttribute('data-reader-zoom', /^[0-9.]+$/);
  await page.waitForTimeout(500); // let the glide settle

  const seen = await page.evaluate(() => {
    const stageEl = document.querySelector('.export-reader-stage');
    const stage = stageEl.getBoundingClientRect();
    const imgEl = document.querySelector('.export-reader-page');
    const img = imgEl.getBoundingClientRect();
    const frame = (imgEl.getAttribute('data-reader-frame') || '').split(',').map(Number);
    const zoom = Number(imgEl.getAttribute('data-reader-zoom'));
    const pageW = 1240;
    const pageH = 1754;
    const mapX = (x) => img.left + (x / pageW) * img.width;
    const mapY = (y) => img.top + (y / pageH) * img.height;
    const parseInset = (value) => {
      const m = /inset\(([^)]+)\)/.exec(String(value));
      if (!m) return null;
      const parts = m[1].trim().split(/\s+/).map((p) => Number.parseFloat(p));
      if (!parts.length || parts.some((n) => Number.isNaN(n))) return null;
      const [top, right = top, bottom = top, left = right] = parts;
      return { top, right, bottom, left };
    };
    const clipRectOf = (el, scaled) => {
      const r = el.getBoundingClientRect();
      const clip = parseInset(getComputedStyle(el).clipPath);
      if (!clip) return { raw: getComputedStyle(el).clipPath, rect: null };
      const k = scaled ? zoom : 1;
      return {
        raw: getComputedStyle(el).clipPath,
        rect: {
          left: r.left + clip.left * k,
          top: r.top + clip.top * k,
          right: r.right - clip.right * k,
          bottom: r.bottom - clip.bottom * k,
        },
      };
    };
    const cover = document.querySelector('[data-reveal-cover]');
    const coverBox = cover ? cover.getBoundingClientRect() : null;
    return {
      stage: { left: stage.left, top: stage.top, right: stage.right, bottom: stage.bottom },
      page: {
        left: mapX(frame[0]),
        top: mapY(frame[1]),
        right: mapX(frame[0] + frame[2]),
        bottom: mapY(frame[1] + frame[3]),
        centre: { x: mapX(frame[0] + frame[2] / 2), y: mapY(frame[1] + frame[3] / 2) },
      },
      imgClip: clipRectOf(imgEl, true),
      playClip: clipRectOf(document.querySelector('.flipbook-read-layer'), false),
      cover: coverBox ? {
        left: coverBox.left, top: coverBox.top, right: coverBox.right, bottom: coverBox.bottom,
        // The covered picture is the second one: 40,737,1160,527 plus its line
        // and hair (3 page units all round, 8 on the right and bottom).
        expected: {
          left: mapX(37), top: mapY(734), right: mapX(1211), bottom: mapY(1275),
        },
      } : null,
    };
  });

  // The crop is the stop's frame plus 12 px on every side, on the page and on
  // the ▶ layer alike.
  expect(seen.imgClip.raw).not.toBe('none');
  expect(seen.playClip.raw).not.toBe('none');
  for (const [name, clip] of Object.entries({ imgClip: seen.imgClip, playClip: seen.playClip })) {
    expect(Math.abs(clip.rect.left - (seen.page.left - 12)), `${name} left`).toBeLessThan(1.5);
    expect(Math.abs(clip.rect.top - (seen.page.top - 12)), `${name} top`).toBeLessThan(1.5);
    expect(Math.abs(clip.rect.right - (seen.page.right + 12)), `${name} right`).toBeLessThan(1.5);
    expect(Math.abs(clip.rect.bottom - (seen.page.bottom + 12)), `${name} bottom`).toBeLessThan(1.5);
  }
  // Dark stage all round: the frame sits at least 12 px inside the stage.
  expect(seen.page.left - seen.stage.left).toBeGreaterThanOrEqual(12);
  expect(seen.page.top - seen.stage.top).toBeGreaterThanOrEqual(12);
  expect(seen.stage.right - seen.page.right).toBeGreaterThanOrEqual(12);
  expect(seen.stage.bottom - seen.page.bottom).toBeGreaterThanOrEqual(12);

  // The area beyond the crop really is the dark stage: a hit there misses the
  // page picture, while the middle of the panel is still the page.
  const hits = await page.evaluate((s) => {
    const img = document.querySelector('.export-reader-page');
    const marginX = (s.imgClip.rect.left + s.stage.left) / 2;
    const centreY = (s.stage.top + s.stage.bottom) / 2;
    const outside = document.elementFromPoint(marginX, centreY);
    const inside = document.elementFromPoint(s.page.centre.x, s.page.centre.y);
    return {
      outsideIsPage: outside === img || (Boolean(outside) && img.contains(outside)),
      insideIsPage: inside === img || (Boolean(inside) && img.contains(inside)),
      outsideTag: outside ? outside.className || outside.tagName : null,
    };
  }, seen);
  expect(hits.outsideIsPage).toBe(false);
  expect(hits.insideIsPage).toBe(true);

  // The covered second picture's cover still lines up with the same transform.
  expect(seen.cover).not.toBeNull();
  for (const side of ['left', 'top', 'right', 'bottom']) {
    expect(Math.abs(seen.cover[side] - seen.cover.expected[side]), `cover ${side}`).toBeLessThan(1.5);
  }

  // Whole page: no crop and no move, exactly as before.
  await reader.getByRole('button', { name: 'Whole page' }).click();
  await expect(pageEl).not.toHaveAttribute('data-reader-frame', /./);
  const whole = await page.evaluate(() => ({
    img: getComputedStyle(document.querySelector('.export-reader-page')).clipPath,
    play: getComputedStyle(document.querySelector('.flipbook-read-layer')).clipPath,
    transform: getComputedStyle(document.querySelector('.export-reader-page')).transform,
  }));
  expect(whole.img).toBe('none');
  expect(whole.play).toBe('none');
  expect(whole.transform).toBe('none');
});

test('C5 words: the Save PNG box says this page / all pages, and Close is a normal 44 px button', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.locator('#stage canvas.lower-canvas').waitFor({ timeout: 20000 });
  const add = page.locator('#mob-add');
  if (await add.isVisible()) {
    await add.click();
    await expect(page.locator('#add-sheet')).toBeVisible();
  }
  await page.locator('#tools button[data-tool="export-png"]').click();
  const pop = page.locator('.export-popover');
  await expect(pop).toBeVisible();

  // Child words: no "(zip)", and the phone keeps its quick "This page only".
  const one = pop.getByRole('button', { name: /This page/ });
  await expect(one).toHaveText(testInfo.project.name === PHONE ? '🖼️ This page only' : '🖼️ This page');
  const all = pop.getByRole('button', { name: /All pages/ });
  await expect(all).toHaveText('📦 All pages');
  await expect(pop).not.toContainText('(zip)');

  // "✖ Close" is an ordinary button: 44 px or more, not underlined, not the
  // old plain link style, and still closes the box.
  const close = pop.getByRole('button', { name: '✖ Close' });
  await expect(close).toBeVisible();
  await expect(close).toHaveText('✖ Close');
  const box = await close.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await close.evaluate((b) => getComputedStyle(b).textDecorationLine)).toBe('none');
  expect(await close.evaluate((b) => getComputedStyle(b).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  expect(await close.evaluate((b) => b.classList.contains('export-small'))).toBe(false);
  await close.click();
  await expect(pop).toHaveCount(0);
});
