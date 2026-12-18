// @vitest-environment jsdom
/**
 * Reader wave R1: the plain rules behind the reader's changes.
 *
 * P3  ✨ Make another episode leaves the reading bar on ordinary pages (it
 *     stays on The End card); 🖨️ Print stays in the bar on a laptop, and a
 *     phone still gets no printer.
 * Z1  Reduced motion keeps panel by panel, with jump cuts.
 * C25 Back covers the last uncovered stop again before turning to the page
 *     before.
 *
 * The browser checks are in e2e-mobile/r1-reader-wave.spec.js.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createComic, createPage } from '../src/format/comic.js';
import { closeButtonPlan, readerBarButtons } from '../src/packages/export/index.js';
import { endCardActions } from '../src/packages/export/theEnd.js';
import { createReveal, revealPlan, COVER_FADE_MS } from '../src/packages/export/motion/reveal.js';

/** A story page with a title bar, two pictures and the narration under them. */
function fourStops() {
  const comic = createComic('R');
  comic.page = { width: 1240, height: 1754 };
  const page = createPage('story', '2');
  page.titleBar = { text: 'Robo lands' };
  page.narration = 'And then it was done.';
  page.panels = [
    { id: 'p1', x: 40, y: 180, w: 1160, h: 527 },
    { id: 'p2', x: 40, y: 737, w: 1160, h: 527 },
  ];
  comic.pages.push(page);
  return { comic, page };
}

describe('P3: the reading bar on an ordinary page', () => {
  it('has no "✨ Make another episode" on a laptop or a phone', () => {
    expect(readerBarButtons({ phone: false })).not.toContain('episode');
    expect(readerBarButtons({ phone: true })).not.toContain('episode');
  });

  it('keeps 🖨️ Print in the bar on a laptop, and leaves it off a phone', () => {
    expect(readerBarButtons({ phone: false })).toContain('print');
    expect(readerBarButtons({ phone: true })).not.toContain('print');
  });

  it('leaves Make another episode on The End card', () => {
    expect(endCardActions().map((a) => a.id)).toContain('episode');
    expect(endCardActions({ phone: true }).map((a) => a.id)).toContain('episode');
  });

  it('still offers the reading buttons, in their old order', () => {
    expect(readerBarButtons({ phone: false }).slice(0, 6))
      .toEqual(['back', 'next', 'pause', 'replay', 'whole', 'read']);
  });
});

describe('C25: Back covers the last uncovered stop again', () => {
  it('re-covers one stop at a time, and Next uncovers it again with its fade', () => {
    const { comic, page } = fourStops();
    const host = document.createElement('div');
    const r = createReveal({ host, comic, page });
    const rects = revealPlan(comic, page).rects;
    // The frame the reader crops to is the stop's content-safe bounds.
    const boundsOf = (rect) => ({ x: rect.safe.x, y: rect.safe.y, w: rect.safe.w, h: rect.safe.h, kind: rect.kind });
    expect(r.total()).toBe(4);
    // At the first stop there is nothing to cover again.
    expect(r.back()).toBe(false);
    expect(r.shown()).toBe(1);

    r.next();
    r.next();
    expect(r.shown()).toBe(3);
    expect(r.frame()).toEqual(boundsOf(rects[2]));
    // Back: one stop covered, the frame is the stop before, at once.
    expect(r.back()).toBe(true);
    expect(r.shown()).toBe(2);
    expect(r.frame()).toEqual(boundsOf(rects[1]));
    const putBack = [...host.querySelectorAll('div')].find((c) => c.hasAttribute('data-reveal-cover') && c.style.opacity === '1');
    expect(putBack).toBeTruthy();
    expect(putBack.hidden).toBe(false);
    expect(putBack.style.transition).toBe('none');

    // Next gives it its fade again before taking it off.
    expect(r.next()).toBe(true);
    expect(r.shown()).toBe(3);
    expect(r.frame()).toEqual(boundsOf(rects[2]));
    expect(putBack.hasAttribute('data-reveal-cover')).toBe(false);
    expect(putBack.style.transition).toContain(`${COVER_FADE_MS}ms`);
    r.destroy();
  });

  it('with reduced motion the cover comes back at once, and goes at once', () => {
    const { comic, page } = fourStops();
    const host = document.createElement('div');
    const r = createReveal({ host, comic, page, reducedMotion: true });
    expect(r.next()).toBe(true);
    expect(r.shown()).toBe(2);
    expect(r.back()).toBe(true);
    expect(r.shown()).toBe(1);
    const putBack = [...host.querySelectorAll('div')].find((c) => c.hasAttribute('data-reveal-cover') && c.style.opacity === '1');
    expect(putBack).toBeTruthy();
    expect(putBack.hidden).toBe(false);
    expect(putBack.style.transition).toBe('none');
    expect(r.next()).toBe(true);
    expect(putBack.hidden).toBe(true);
    expect(putBack.style.opacity).toBe('0');
    r.destroy();
  });
});

describe('C5 words: the Save PNG box', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/packages/export/index.js'), 'utf8');
  // Only the Save PNG box's own source: the reader has its own "✖ Close" in the
  // same file, which must not be able to satisfy this check (Opus L5).
  const boxStart = src.indexOf('function openPicturePanel');
  const boxEnd = src.indexOf('// "Read my comic" tool', boxStart);
  const boxSrc = boxStart >= 0 && boxEnd > boxStart ? src.slice(boxStart, boxEnd) : '';

  it('says "📦 All pages" and no longer "All pages (zip)"', () => {
    expect(boxSrc).toContain('📦 All pages');
    expect(boxSrc).not.toContain('All pages (zip)');
  });

  it('has a normal button that says "✖ Close", not the underlined "Close the box"', () => {
    expect(boxSrc).not.toContain('Close the box');
    expect(boxSrc).toMatch(/makeButton\('✖ Close', 'export-pill'\)/);
    expect(closeButtonPlan(false, false).label).toBe('✖ Close');
    expect(closeButtonPlan(false, true).label).toBe('✖ Close');
    expect(closeButtonPlan(true, false).label).toBe('✖ Close');
    expect(closeButtonPlan(true, true).label).toBe('✖ Stop');
  });

  it('keeps a first button whose words a protected e2e test finds: "This page"', () => {
    // e2e/tools.spec.js presses a button named /This page/.
    expect(boxSrc).toContain("isPhoneView() ? '🖼️ This page only' : '🖼️ This page'");
  });
});
