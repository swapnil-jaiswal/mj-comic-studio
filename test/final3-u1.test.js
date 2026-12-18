// @vitest-environment jsdom
/**
 * Final-check U1, both halves.
 *
 * (a) A picture's cover is that picture's own frame. The reading stop it used
 *     to be painted from is that frame grown to hold what is drawn in it (a
 *     figure's whole box, a bubble's tail), so the cover reached back over the
 *     title bar and over the picture that had just been revealed.
 *
 * (b) The reader says where the child is and what Next will do, which needs the
 *     picture count off the reveal: `panels()` says how many pictures are on
 *     screen now and how many the page has.
 *
 * Failing first, both.
 */
import { describe, expect, it } from 'vitest';
import { createComic, createPage } from '../src/format/comic.js';
import { revealPlan, createReveal } from '../src/packages/export/motion/reveal.js';

/** A story page with a title bar and two pictures stacked top to bottom. */
function titledPage() {
  const comic = createComic('R');
  const page = createPage('story', '2');
  page.titleBar = { text: 'Page 1 · Episode 1' };
  // Saved panels, so the frames are exactly the numbers below.
  page.panels = [
    { id: 'p1', x: 40, y: 180, w: 1160, h: 527 },
    { id: 'p2', x: 40, y: 737, w: 1160, h: 527 },
  ];
  comic.pages.push(page);
  return { comic, page };
}

/** A placed figure, complete enough for the reader to place it in a picture. */
const figure = (id, props) => ({
  id,
  type: 'character',
  characterId: 'c',
  rotation: 0,
  flipX: false,
  flipY: false,
  locked: false,
  panelId: null,
  ...props,
});

/** The picture stops only: the title bar and the narration are not pictures. */
const pictures = (plan) => plan.rects.filter((rect) => rect.kind === 'panel');

describe('a cover is its picture’s own frame', () => {
  it('does not reach back over the picture revealed before it', () => {
    const { comic, page } = titledPage();
    // The app's own block-world figure: its box is about 1.3x the figure, so it
    // starts well above the picture it is drawn in (as sample.js does).
    page.objects.push(figure('hero', { x: 300, y: 600, w: 300, h: 664, panelId: 'p2' }));
    const plan = revealPlan(comic, page);
    // The page is still read panel by panel: growing the stop is what notices a
    // thing outside every picture, and it still does.
    expect(plan.whole).toBe(false);
    const pics = pictures(plan);
    expect(pics.length).toBe(2);
    // Each cover is its own picture, edge to edge — not the grown stop.
    expect(pics.map((rect) => [rect.x, rect.y, rect.w, rect.h])).toEqual([
      [40, 180, 1160, 527],
      [40, 737, 1160, 527],
    ]);
    // And no stop overlaps the one before it, so nothing is hidden twice.
    for (let i = 1; i < plan.rects.length; i += 1) {
      const before = plan.rects[i - 1];
      expect(plan.rects[i].y).toBeGreaterThanOrEqual(before.y + before.h);
    }
  });

  it('does not reach up over the title bar', () => {
    const { comic, page } = titledPage();
    // A figure whose box pokes up into the title bar, the way the sample's does.
    page.objects.push(figure('hero', { x: 300, y: 60, w: 300, h: 200, panelId: 'p1' }));
    const plan = revealPlan(comic, page);
    const title = plan.rects.find((rect) => rect.kind === 'title');
    expect(title).toBeTruthy();
    const first = pictures(plan)[0];
    // The title bar is shown first and stays whole under the first cover.
    expect(first.y).toBeGreaterThanOrEqual(title.y + title.h);
    expect(title).toMatchObject({ x: 0, y: 0, w: 1240, h: title.h, kind: 'title' });
  });
});

describe('the picture count the reader speaks from', () => {
  it('counts the pictures on screen and the pictures on the page', () => {
    const { comic, page } = titledPage();
    const host = document.createElement('div');
    const r = createReveal({ host, comic, page });
    // The page opens on its title bar: no picture is on screen yet.
    expect(r.panels()).toEqual({ shown: 0, total: 2 });
    expect(r.next()).toBe(true); // the first picture is uncovered
    expect(r.panels()).toEqual({ shown: 1, total: 2 });
    expect(r.next()).toBe(true); // the second one
    expect(r.panels()).toEqual({ shown: 2, total: 2 });
    expect(r.next()).toBe(false);
    r.destroy();
  });

  it('a page shown whole has every picture on screen from the start', () => {
    const { comic, page } = titledPage();
    const r = createReveal({ host: document.createElement('div'), comic, page, whole: true });
    expect(r.panels()).toEqual({ shown: 2, total: 2 });
  });
});
