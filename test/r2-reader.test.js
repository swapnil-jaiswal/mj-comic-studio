// @vitest-environment jsdom
/**
 * Reader fixes R2: the plain rules behind the reader's content-safe crop.
 *
 * Item 3 (Sol M1): the crop/frame uses the stop's content-safe bounds — its
 * frame grown to hold what is drawn in it — while a covered picture's cover
 * keeps the plain frame. The browser checks are in e2e-mobile/r2-reader.spec.js.
 */
import { describe, expect, it } from 'vitest';
import { createComic, createPage } from '../src/format/comic.js';
import { createReveal, revealPlan } from '../src/packages/export/motion/reveal.js';

function twoPanelsWithOverhang() {
  const comic = createComic('R2');
  comic.page = { width: 1240, height: 1754 };
  const page = createPage('story', '2');
  page.panels = [
    { id: 'p1', x: 30, y: 60, w: 1180, h: 400 },
    { id: 'p2', x: 30, y: 700, w: 1180, h: 400 },
  ];
  page.objects = [{
    id: 'cap_over', type: 'caption', text: 'Hangs below its panel.',
    x: 90, y: 300, w: 420, h: 300, rotation: 0, flipX: false, flipY: false,
    locked: false, panelId: 'p1', fill: '#fff6c8', stroke: '#000000',
    font: 'core/comic-body', fontSize: null, color: '#000000', align: 'left',
  }];
  comic.pages.push(page);
  return { comic, page };
}

describe('R2 item 3: the crop holds the content-safe bounds', () => {
  it('grows the frame to the caption below the panel, and keeps the cover on the plain frame', () => {
    const { comic, page } = twoPanelsWithOverhang();
    const plan = revealPlan(comic, page);
    expect(plan.whole).toBe(false);
    expect(plan.rects).toHaveLength(2);
    const [first, second] = plan.rects;
    // The cover is the raw panel frame (30,60,1180,400).
    expect(first.x).toBeCloseTo(30, 0);
    expect(first.y).toBeCloseTo(60, 0);
    expect(first.h).toBeCloseTo(400, 0);
    // The safe bounds reach the caption's bottom (300 + 300 = 600).
    expect(first.safe.y).toBeCloseTo(60, 0);
    expect(first.safe.y + first.safe.h).toBeCloseTo(600, 0);
    // The second picture has nothing hanging out, so its bounds are its frame.
    expect(second.safe.y).toBeCloseTo(700, 0);
    expect(second.safe.h).toBeCloseTo(400, 0);
  });

  it('hands the reveal the safe bounds as the frame to crop to', () => {
    const { comic, page } = twoPanelsWithOverhang();
    const host = document.createElement('div');
    const r = createReveal({ host, comic, page });
    const frame = r.frame();
    expect(frame.kind).toBe('panel');
    expect(frame.y).toBeCloseTo(60, 0);
    expect(frame.y + frame.h).toBeCloseTo(600, 0);
    r.next();
    const next = r.frame();
    expect(next.y).toBeCloseTo(700, 0);
    expect(next.h).toBeCloseTo(400, 0);
    r.destroy();
  });
});
