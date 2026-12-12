// @vitest-environment jsdom
/**
 * C8 (the panel being read fills the screen) and C26 (the reader keeps its
 * place when the window is resized).
 *
 * The reader draws the page once and then moves it: `frameMove` is the whole of
 * that sum, so it is tested here on its own, and `restore`/`frame` on the
 * reveal are the two answers the reader asks for. The browser run
 * (e2e-mobile/w3-V1-frames.spec.js) proves the same two things through the real
 * buttons.
 */
import { describe, expect, it } from 'vitest';
import { createComic, createPage } from '../../src/format/comic.js';
import { createReveal, revealPlan, COVER_FADE_MS } from '../../src/packages/export/motion/reveal.js';
import { frameMove, MAX_PAGE_ZOOM } from '../../src/packages/export/index.js';

const PAGE = { width: 1240, height: 1754 };

/**
 * A page with four reading stops — its title bar, two pictures and the words
 * under them — read panel by panel.
 */
function fourStops() {
  const comic = createComic('R');
  comic.page = { ...PAGE };
  const page = createPage('story', '2');
  page.titleBar = { text: 'Robo lands', color: '#7fd3ff' };
  page.narration = 'And then it was done.';
  comic.pages.push(page);
  return { comic, page };
}

/**
 * Where a point of the page lands on screen once the page is moved: the page
 * picture's own corner, plus the slide, plus the scaled distance into it.
 * @param {{ left: number, top: number, width: number, height: number }} box
 * @param {{ x: number, y: number, scale: number }} move
 * @param {number} x page units @param {number} y page units
 */
function onScreen(box, move, x, y) {
  return {
    x: box.left + move.x + (x / PAGE.width) * box.width * move.scale,
    y: box.top + move.y + (y / PAGE.height) * box.height * move.scale,
  };
}

describe('frameMove: the panel fills the space above the buttons', () => {
  // A 1366x768 laptop: the stage is 1342 wide and 620 tall, and a Tall page is
  // drawn 400 x 566 in the middle of it.
  const room = { width: 1342, height: 620 };
  const box = { left: 471, top: 27, width: 400, height: 566 };
  const panel = { x: 30, y: 560, w: 1180, h: 500 };

  it('puts the panel inside the stage, with a small margin, at its biggest', () => {
    const move = frameMove(panel, PAGE, box, room);
    expect(move).not.toBeNull();
    const topLeft = onScreen(box, move, panel.x, panel.y);
    const bottomRight = onScreen(box, move, panel.x + panel.w, panel.y + panel.h);
    // Inside the stage, never cut off.
    expect(topLeft.x).toBeGreaterThanOrEqual(0);
    expect(topLeft.y).toBeGreaterThanOrEqual(0);
    expect(bottomRight.x).toBeLessThanOrEqual(room.width);
    expect(bottomRight.y).toBeLessThanOrEqual(room.height);
    // The margin is kept on both sides, and the panel is centred.
    expect(topLeft.x).toBeCloseTo(room.width - bottomRight.x, 1);
    expect(topLeft.y).toBeCloseTo(room.height - bottomRight.y, 1);
    // At least 85% of the stage in one direction, as a child expects. (A
    // three-panel Tall page is filled across, and stops at 3x down.)
    const shownW = bottomRight.x - topLeft.x;
    const shownH = bottomRight.y - topLeft.y;
    expect(Math.max(shownW / room.width, shownH / room.height)).toBeGreaterThanOrEqual(0.85);
  });

  it('never enlarges the picture more than 3x, however small the panel', () => {
    const tiny = { x: 30, y: 30, w: 200, h: 150 };
    const move = frameMove(tiny, PAGE, box, room);
    expect(move.scale).toBe(MAX_PAGE_ZOOM);
    // Capped, so the small panel simply leaves more room around it.
    const topLeft = onScreen(box, move, tiny.x, tiny.y);
    const bottomRight = onScreen(box, move, tiny.x + tiny.w, tiny.y + tiny.h);
    expect(bottomRight.x).toBeLessThan(room.width);
    expect(bottomRight.y).toBeLessThan(room.height);
    expect(topLeft.x).toBeGreaterThan(0);
  });

  it('fills a whole width or height for a panel that needs less than 3x', () => {
    // Half the page, so the middle of the stage is reached at about 2x.
    const half = { x: 40, y: 40, w: 1160, h: 860 };
    const move = frameMove(half, PAGE, box, room);
    expect(move.scale).toBeLessThan(MAX_PAGE_ZOOM);
    const topLeft = onScreen(box, move, half.x, half.y);
    const bottomRight = onScreen(box, move, half.x + half.w, half.y + half.h);
    // One of the two directions is filled to the margin.
    const spareX = room.width - (bottomRight.x - topLeft.x);
    const spareY = room.height - (bottomRight.y - topLeft.y);
    expect(Math.min(spareX, spareY)).toBeCloseTo(16, 0);
  });

  it('frames a title bar and a narration block the same way', () => {
    const title = { x: 0, y: 0, w: PAGE.width, h: 110 };
    const narration = { x: 21, y: 1346, w: 1198, h: 354 };
    for (const stop of [title, narration]) {
      const move = frameMove(stop, PAGE, box, room);
      expect(move).not.toBeNull();
      const topLeft = onScreen(box, move, stop.x, stop.y);
      expect(topLeft.y).toBeCloseTo((room.height - stop.h / PAGE.height * box.height * move.scale) / 2, 1);
      expect(move.scale).toBeLessThanOrEqual(MAX_PAGE_ZOOM);
    }
  });

  it('moves the ▶ buttons with the page, not onto it', () => {
    // The layer's own slide is the picture's slide plus the picture's place in
    // the stage, because its children are placed in stage coordinates: a page
    // point lands in the same place whether it is read through the picture or
    // through the layer over it.
    const move = frameMove(panel, PAGE, box, room);
    for (const u of [0, panel.x, panel.x + panel.w, PAGE.width]) {
      const inStage = box.left + (u / PAGE.width) * box.width;
      const throughLayer = inStage * move.scale + move.layerX;
      const throughPage = box.left + move.x + (u / PAGE.width) * box.width * move.scale;
      expect(throughLayer).toBeCloseTo(throughPage, 1);
    }
  });

  it('says nothing about a stop that has no area, or a page not yet drawn', () => {
    expect(frameMove(null, PAGE, box, room)).toBeNull();
    expect(frameMove({ x: 0, y: 0, w: 0, h: 0 }, PAGE, box, room)).toBeNull();
    expect(frameMove(panel, PAGE, { left: 0, top: 0, width: 0, height: 0 }, room)).toBeNull();
    expect(frameMove(panel, null, box, room)).toBeNull();
  });
});

describe('reveal: the stop being read, and putting the place back', () => {
  it('names the stop on screen, and none for a whole page', () => {
    const { comic, page } = fourStops();
    const host = document.createElement('div');
    const r = createReveal({ host, comic, page });
    expect(r.total()).toBe(4);
    // The page opens on its first stop, which is the title bar.
    const first = revealPlan(comic, page).rects[0];
    expect(r.frame()).toEqual(first);
    expect(r.frame().kind).toBe('title');
    r.next();
    expect(r.frame().kind).toBe('panel');
    // The whole page has no stop standing out.
    const wholeOne = createReveal({ host: document.createElement('div'), comic, page, whole: true });
    expect(wholeOne.frame()).toBeNull();
    // And nor has a reader who asked for less motion, who is shown it whole.
    const quiet = createReveal({
      host: document.createElement('div'), comic, page, reducedMotion: true,
    });
    expect(quiet.frame()).toBeNull();
    r.destroy();
    wholeOne.destroy();
    quiet.destroy();
  });

  it('shows the stops already read again after a resize, and nothing is replayed', () => {
    const { comic, page } = fourStops();
    const host = document.createElement('div');
    const first = createReveal({ host, comic, page });
    const total = first.total();
    expect(total).toBe(4);
    first.next();
    first.next();
    expect(first.shown()).toBe(3);
    const before = first.frame();
    first.destroy();

    // The window was resized: the covers are made again, and the reader asks
    // for the place the child had reached.
    const second = createReveal({ host, comic, page });
    expect(second.shown()).toBe(1);
    second.restore(3);
    expect(second.shown()).toBe(3);
    // The same stop, so the same words and the same picture.
    expect(second.frame()).toEqual(before);
    // Two covers are gone and the rest are still in front, untouched.
    const left = [...host.querySelectorAll('[data-reveal-cover]')];
    expect(left).toHaveLength(total - 3);
    // Nothing faded in: what was put back was simply not there.
    const gone = [...host.querySelectorAll('div')].filter((cover) => cover.style.transition === 'none');
    expect(gone).toHaveLength(2);
    expect(gone.every((cover) => cover.hidden)).toBe(true);
    // And Next carries on from there, not from the top.
    expect(second.next()).toBe(true);
    expect(second.shown()).toBe(4);
    second.destroy();
  });

  it('never asks for more stops than the page has, and never goes behind the first', () => {
    const { comic, page } = fourStops();
    const host = document.createElement('div');
    const r = createReveal({ host, comic, page });
    r.restore(99);
    expect(r.shown()).toBe(r.total());
    const again = createReveal({ host: document.createElement('div'), comic, page });
    again.restore(0);
    expect(again.shown()).toBe(1);
    r.destroy();
    again.destroy();
  });

  it('fades a cover in the same time the page glides', () => {
    const { comic, page } = fourStops();
    const host = document.createElement('div');
    const r = createReveal({ host, comic, page });
    const cover = host.querySelector('[data-reveal-cover]');
    expect(cover.style.transition).toContain(`${COVER_FADE_MS}ms`);
    r.destroy();
  });
});
