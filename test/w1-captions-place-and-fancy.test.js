// @vitest-environment jsdom
/**
 * Wave 1, piece W1: the two caption fixes the last reviews found (A1, A2).
 *
 * 1. A1 - the Fancy title panel is given the caption's panel (`frame`). Without
 *    it, picking a look on a caption narrower than 75% of its panel did nothing
 *    at all in the app: fancy/panel.js asked fancyWidthPatch() for a widening
 *    with `frame` undefined and got null back. The check here goes through the
 *    real controls - the "🌟 Fancy title" button of the style panel, then the
 *    "Hero" look - and reads the caption the editor now holds.
 * 2. A2 - a new caption finds the selected thing's panel by where the thing
 *    sits, not only by a saved panelId (a fresh page's panels have no id), never
 *    starts above a short panel, and two new captions in a row never land on
 *    top of each other.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '../src/core/editor.js';
import { createComic, createObject, createPage } from '../src/format/comic.js';
import { effectivePanels } from '../src/packages/panels/effective.js';

// The renderer measures with a canvas, which jsdom has no context for: the
// measurement itself is another package's business, so it is answered here.
vi.mock('../src/core/textFit.js', async (importOriginal) => ({
  ...(await importOriginal()),
  canvasMeasure: () => () => 10,
  needsLetterWrap: () => false,
}));

const { setup: setupCaptions } = await import('../src/packages/captions/index.js');
const { registry } = await import('../src/core/registry.js');
const { updateObject } = await import('../src/core/edits.js');
const { FANCY_WIDTH_SHARE } = await import('../src/packages/captions/noBox.js');

/** A caption as createObject() gives it, placed in page units. */
function caption(x, y, props = {}) {
  return createObject('caption', { x, y, w: 300, h: 90, text: 'Later that night…', ...props });
}

/** An editor on the comic, with a view that samples nothing. */
function editorOn(comic) {
  const editor = new Editor({ comic });
  editor.view = {
    canvas: null,
    pageToScreen: (p) => p,
    screenToPage: (p) => p,
    requestRender() {},
  };
  return editor;
}

/** The caption the 📝 Caption tool just added, as the comic now holds it. */
function addedCaption(page) {
  const found = page.objects.filter((o) => o.type === 'caption');
  expect(found.length, 'the Caption tool adds one caption').toBeGreaterThan(0);
  return found[found.length - 1];
}

/** Do two boxes of the page overlap at all? */
function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** A fresh story page with the layout's own panels: no saved panels, no ids. */
function freshPage() {
  const comic = createComic('Test', 'tall');
  const page = createPage('story', '2');
  comic.pages.push(page);
  const editor = editorOn(comic);
  editor.setCurrentPage(page.id);
  return { comic, page, editor, frames: effectivePanels(comic, page) };
}

/** @type {(() => void)[]} */
const stops = [];
afterEach(() => {
  while (stops.length) stops.pop()();
  document.body.innerHTML = '';
});

describe('A2: a new caption finds its panel by position, not only by panelId', () => {
  it('starts in the panel of the selected thing on a page whose panels have no id', () => {
    const { page, editor, frames } = freshPage();
    const second = frames[1];
    const hero = createObject('character', {
      x: second.x + 100, y: second.y + 100, w: 300, h: 500,
    });
    page.objects.push(hero);
    editor.select([hero.id]);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    // A fresh page's panels have no id, so the caption cannot say which one it
    // is in: it says it by where it sits.
    expect(made.panelId).toBeNull();
    expect(made.y).toBeGreaterThanOrEqual(second.y);
    expect(made.y + made.h).toBeLessThanOrEqual(second.y + second.h);
    expect(made.x).toBeGreaterThanOrEqual(second.x);
    expect(made.x + made.w).toBeLessThanOrEqual(second.x + second.w);
    // The old start always answered with panel 1, whatever was selected.
    expect(made.y).toBeGreaterThanOrEqual(frames[0].y + frames[0].h);
  });

  it('keeps every caption in its panel and never exactly on another, even when the panel is full', () => {
    const { page, editor, frames } = freshPage();
    for (let i = 0; i < 10; i += 1) registry.get('caption').activate(editor);
    const made = page.objects.filter((o) => o.type === 'caption');
    expect(made).toHaveLength(10);
    for (const one of made) {
      expect(one.x).toBeGreaterThanOrEqual(frames[0].x);
      expect(one.y).toBeGreaterThanOrEqual(frames[0].y);
      expect(one.x + one.w).toBeLessThanOrEqual(frames[0].x + frames[0].w);
      expect(one.y + one.h).toBeLessThanOrEqual(frames[0].y + frames[0].h);
    }
    expect(new Set(made.map((o) => `${o.x},${o.y}`)).size).toBe(10);
  });

  it('stacks two new captions in a row instead of landing them on each other', () => {
    const { page, editor, frames } = freshPage();

    registry.get('caption').activate(editor);
    const first = addedCaption(page);
    registry.get('caption').activate(editor);
    const second = addedCaption(page);

    expect(second.id).not.toBe(first.id);
    // F5 F2: the second takes the next empty spot in the panel (top area
    // first), so the two boxes share no pixel. Before the fix they were placed
    // on top of each other, to the unit.
    expect(overlaps(first, second)).toBe(false);
    expect(first.x === second.x && first.y === second.y).toBe(false);
    // And both stay in the panel they started in.
    expect(second.y + second.h).toBeLessThanOrEqual(frames[0].y + frames[0].h);
  });

  it('keeps a short panel\'s caption inside the panel', () => {
    const comic = createComic('Test', 'tall');
    const page = createPage('story', '2');
    page.panels = [{ id: 'panel_short', x: 40, y: 40, w: 500, h: 100 }];
    comic.pages.push(page);
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    // 130 was the floor whatever the panel: in a 100-high one the caption began
    // above the panel's top edge.
    expect(made.h).toBeLessThanOrEqual(100);
    expect(made.y).toBeGreaterThanOrEqual(40);
    expect(made.y + made.h).toBeLessThanOrEqual(140);
  });

  it('still lands inside the page when the page has no panels at all', () => {
    const { page, editor, comic } = freshPage();
    page.layout = 'splash';

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    expect(made.x).toBeGreaterThanOrEqual(0);
    expect(made.y).toBeGreaterThanOrEqual(0);
    expect(made.x + made.w).toBeLessThanOrEqual(comic.page.width);
    expect(made.y + made.h).toBeLessThanOrEqual(comic.page.height);
  });
});

describe('A1: the Fancy title panel widens a narrow caption', () => {
  /** The style panel wired to an editor, with one narrow caption selected. */
  function panelOn(props = {}) {
    const comic = createComic('Test', 'tall');
    const page = createPage('story', '2');
    page.panels = [{ id: 'panel_a', x: 40, y: 40, w: 1160, h: 1600 }];
    const object = caption(40 + 430, 300, { w: 300, h: 160, ...props });
    page.objects.push(object);
    comic.pages.push(page);
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);
    stops.push(setupCaptions(editor));
    editor.select([object.id]);
    return { editor, object, page };
  }

  /** The first live button of the caption UI with this spoken name. */
  function button(aria) {
    const found = [...document.querySelectorAll('.captions-style button')]
      .find((b) => b.getAttribute('aria-label') === aria && b.isConnected);
    expect(found, `no button "${aria}" in the panel`).toBeTruthy();
    return found;
  }

  /** The caption as the editor holds it now. */
  const live = (page, id) => page.objects.find((o) => o.id === id);

  it('widens a 300-wide caption to 75% of its panel and centres it, in one Undo', () => {
    const { editor, object, page } = panelOn();

    button('Fancy title').click();
    button('Hero title').click();

    const grown = live(page, object.id);
    expect(grown.fancy).toMatchObject({ look: 'hero' });
    // 75% of 1160 is 870, centred in a panel that starts at 40.
    expect(grown.w).toBe(Math.round(1160 * FANCY_WIDTH_SHARE));
    expect(grown.x + grown.w / 2).toBeCloseTo(40 + 1160 / 2, 0);

    // One Undo puts the box and the look back: the widening is part of the look.
    editor.stack.undo();
    const back = live(page, object.id);
    expect({ x: back.x, w: back.w }).toEqual({ x: 40 + 430, w: 300 });
    expect(back.fancy).toBeUndefined();
  });

  it('uses the panel the caption has moved to while the panel is open', () => {
    const { editor, object, page } = panelOn();
    page.panels.push({ id: 'panel_b', x: 40, y: 1700, w: 600, h: 800 });
    button('Fancy title').click();

    // The caption moves into the smaller panel while the fancy panel is open.
    editor.stack.sealLast();
    editor.stack.execute(updateObject(editor.comic, editor.currentPageId, object.id,
      { panelId: 'panel_b', x: 100, y: 1760 }, 'move'));
    editor.stack.sealLast();

    button('Hero title').click();
    const grown = live(page, object.id);
    // 75% of 600 is 450 - the panel it is in now, not the one it left.
    expect(grown.w).toBe(Math.round(600 * FANCY_WIDTH_SHARE));
    expect(grown.x).toBe(40 + Math.round((600 - 450) / 2));
  });
});
