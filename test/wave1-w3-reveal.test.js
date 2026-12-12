// @vitest-environment jsdom
/**
 * Wave 1, W3: two small reader fixes.
 *
 * A7  A bubble that waits for a slide must wait wherever the page draws it. Put
 *     under the sliding figure (an earlier layer), it used to be left out of
 *     that picture's motion group and painted into the shared still image, so it
 *     was on screen before the slide even started. The group keeps it — in page
 *     order, under the figure — and the motion layer holds it hidden until the
 *     slide ends, the way the reader behaved before the stacking change.
 *
 * A11 A picture stop and a picture frame are paired one at a time. One stop with
 *     no frame of its own (a picture squeezed to nothing) keeps its own grown
 *     rect instead of taking every cover on the page down with it.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { createComic, createPage } from '../src/format/comic.js';
import { revealPlan, createReveal, motionGroups } from '../src/packages/export/motion/reveal.js';
import { mountMotion } from '../src/packages/export/motion/layer.js';

/** Every drawn thing comes back as its own see-through picture, named after its id. */
vi.mock('../src/packages/export/motion/objectImage.js', () => ({
  renderObjectImage: vi.fn(async (_comic, object) => ({
    url: `data:obj-${object.id}`,
    box: { x: object.x, y: object.y, w: object.w, h: object.h },
  })),
}));

/** A story page with two pictures stacked top to bottom, saved as real panels. */
function twoPanelPage() {
  const comic = createComic('R');
  const page = createPage('story', '2');
  page.panels = [
    { id: 'p1', x: 40, y: 180, w: 1160, h: 527 },
    { id: 'p2', x: 40, y: 737, w: 1160, h: 527 },
  ];
  comic.pages.push(page);
  return { comic, page };
}

/** A bubble in the bottom picture. */
const bubble = (id, more = {}) => ({
  id,
  type: 'bubble',
  style: 'speech',
  text: 'Hi',
  x: 120,
  y: 820,
  w: 200,
  h: 120,
  rotation: 0,
  flipX: false,
  flipY: false,
  locked: false,
  panelId: 'p2',
  tail: { x: 10, y: 60 },
  ...more,
});

/** A figure in the bottom picture. */
const figure = (id, more = {}) => ({
  id,
  type: 'character',
  characterId: 'c',
  expression: 'happy',
  x: 300,
  y: 800,
  w: 200,
  h: 200,
  rotation: 0,
  flipX: false,
  flipY: false,
  locked: false,
  panelId: 'p2',
  ...more,
});

/** A Web Animations stand-in: jsdom has none, and the layer needs one to play. */
function fakeAnimations() {
  const made = [];
  Element.prototype.animate = function animate(keyframes, timing) {
    const animation = {
      keyframes,
      timing,
      node: this,
      playState: 'running',
      pause: vi.fn(() => { animation.playState = 'paused'; }),
      play: vi.fn(() => { animation.playState = 'running'; }),
      cancel: vi.fn(() => { animation.playState = 'idle'; animation.settle(); }),
      finished: null,
      settle: () => {},
    };
    animation.finished = new Promise((resolve) => { animation.settle = () => resolve(); });
    made.push(animation);
    return animation;
  };
  return made;
}

/** The order the layer paints its pictures in: the browser paints children last-on-top. */
function pictureUrls(host) {
  return [...host.querySelectorAll('img')].map((img) => img.getAttribute('src'));
}

let made = [];
beforeEach(() => {
  made = fakeAnimations();
});
afterEach(() => {
  delete Element.prototype.animate;
  vi.restoreAllMocks();
});

describe('A7: a bubble under the sliding figure still waits for the slide', () => {
  it('travels with that picture’s group, in page order, and is left out of the still picture', () => {
    const { comic, page } = twoPanelPage();
    // The bubble is drawn first, so the figure slides in over it.
    page.objects.push(bubble('bub'), figure('slide', { slideFrom: 'left' }));
    const groups = motionGroups(comic, page, { whole: false });
    // The bottom picture is the one with something moving in it.
    expect(groups.groups.map((group) => group.stop)).toEqual([1]);
    // The bubble is in the group, and still painted under the figure.
    expect(groups.groups[0].page.objects.map((o) => o.id)).toEqual(['bub', 'slide']);
    // It is not baked into the shared still image, so the layer above can hold it.
    expect(groups.still.objects.map((o) => o.id)).toEqual([]);
  });

  it('a bubble in a picture with no slide keeps to the shared still picture', () => {
    const { comic, page } = twoPanelPage();
    page.objects.push(bubble('bub', { panelId: 'p1', y: 260 }), figure('slide', { slideFrom: 'left' }));
    const groups = motionGroups(comic, page, { whole: false });
    expect(groups.groups[0].page.objects.map((o) => o.id)).toEqual(['slide']);
    expect(groups.still.objects.map((o) => o.id)).toEqual(['bub']);
  });

  it('the real layer paints it under the slide and holds it hidden until the slide ends', async () => {
    const { comic, page } = twoPanelPage();
    page.objects.push(bubble('bub'), figure('slide', { slideFrom: 'left' }));
    const groups = motionGroups(comic, page, { whole: false });
    const host = document.createElement('div');
    const stillPages = [];
    const renderPageImage = vi.fn(async (_c, pg) => {
      stillPages.push(pg.objects.map((o) => o.id));
      return 'data:base';
    });
    const layer = await mountMotion({
      host, comic, page: groups.groups[0].page, assets: {}, scale: 1, renderPageImage,
    });
    expect(layer).not.toBeNull();

    // The still raster never carries the bubble: it is drawn on the layer only.
    for (const ids of stillPages) expect(ids).not.toContain('bub');
    // The page's own order is kept: the bubble is painted under the figure.
    expect(pictureUrls(host)).toEqual(['data:base', 'data:obj-bub', 'data:obj-slide']);

    // Until the slide ends the bubble is on screen but invisible, and nothing is
    // playing on it yet.
    const bubImg = [...host.querySelectorAll('img')].find((img) => img.getAttribute('src') === 'data:obj-bub');
    expect(bubImg).toBeTruthy();
    expect(bubImg.style.opacity).toBe('0');
    expect(made.filter((animation) => animation.node === bubImg)).toHaveLength(0);
    // The one thing playing is the slide.
    expect(made).toHaveLength(1);

    // The slide finishes: only then does the bubble pop in.
    made[0].settle();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const pops = made.filter((animation) => animation.node === bubImg);
    expect(pops).toHaveLength(1);
    expect(pops[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    layer.destroy();
    expect(host.childElementCount).toBe(0);
  });
});

describe('A11: one picture stop without a frame keeps its own cover', () => {
  it('pairs the stops it can and gives the unpaired one its grown rect', () => {
    const { comic, page } = twoPanelPage();
    // A picture squeezed to nothing by an old conversion: no frame, no cover.
    page.panels[1] = { id: 'p2', x: 40, y: 737, w: 0, h: 527 };
    page.objects.push(figure('hero', { x: 60, y: 790, w: 200, h: 200 }));
    const plan = revealPlan(comic, page);
    expect(plan.whole).toBe(false);
    const pictures = plan.rects.filter((rect) => rect.kind === 'panel');
    expect(pictures.length).toBe(2);
    // The good picture is still covered by its own frame, edge to edge.
    expect([pictures[0].x, pictures[0].y, pictures[0].w, pictures[0].h]).toEqual([40, 180, 1160, 527]);
    // The one with no frame keeps its own grown stop, so its picture is covered.
    expect(pictures[1].w).toBeGreaterThan(0);
    expect(pictures[1].x).toBeLessThanOrEqual(60);
    expect(pictures[1].y + pictures[1].h).toBeGreaterThanOrEqual(990);
  });

  it('the reader’s own covers all cover something', () => {
    const { comic, page } = twoPanelPage();
    page.panels[1] = { id: 'p2', x: 40, y: 737, w: 0, h: 527 };
    page.objects.push(figure('hero', { x: 60, y: 790, w: 200, h: 200 }));
    const host = document.createElement('div');
    const reveal = createReveal({ host, comic, page });
    const covers = [...host.querySelectorAll('[data-reveal-cover]')];
    expect(covers.length).toBe(reveal.total() - 1);
    for (const cover of covers) {
      expect(parseFloat(cover.style.width)).toBeGreaterThan(0);
      expect(parseFloat(cover.style.height)).toBeGreaterThan(0);
    }
    reveal.destroy();
  });

  it('an unknown layout is read as one whole-page picture, not paired with a panel', () => {
    const { comic, page } = twoPanelPage();
    page.layout = 'from-a-newer-version';
    page.objects.push(figure('slide', { slideFrom: 'left' }));
    const plan = revealPlan(comic, page);
    expect(plan.rects.length).toBe(1);
    expect([plan.rects[0].x, plan.rects[0].y, plan.rects[0].w, plan.rects[0].h])
      .toEqual([0, 0, comic.page.width, comic.page.height]);
  });
});
