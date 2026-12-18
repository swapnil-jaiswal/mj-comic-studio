// @vitest-environment jsdom
/**
 * Final-3 U2: where a new caption starts, and what the style panel says.
 *
 * 1. A new caption used to be born at 500 x 130 at (60, 60) with no panel: the
 *    page's top-left corner, on top of the title bar and any title there, and
 *    small enough that a "🌟 Fancy title" made from it was unreadable (Fable 3,
 *    Astra 3). It now starts in a panel: the selected thing's own panel, else
 *    the page's first panel in reading order, centred across 80% of it and below
 *    the captions that panel already holds, and it carries that panel's id.
 * 2. The style panel's words: "📌 Snap" is "📌 Put it at", "🎯 Pick for me" is
 *    "🎯 Best colour for me" with the hint under it, and the "🌟 Fancy title"
 *    heading that only repeated the button under it is gone (Fable 10, Astra 9).
 * 3. No box and Best colour for me are one two-column row, Top / Bottom /
 *    Corner are one three-column row (Fable 9).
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

/** @type {(() => void)[]} */
const stops = [];
afterEach(() => {
  while (stops.length) stops.pop()();
  document.body.innerHTML = '';
});

describe('where a new caption starts', () => {
  it('starts in the page\'s first panel, at the normal story-caption size, in a box that hugs its words', () => {
    const comic = createComic('Test', 'tall');
    const page = createPage('story', '2');
    comic.pages.push(page);
    const first = effectivePanels(comic, page)[0];
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    // F5 F2: Fit (no fixed fontSize), one line of "Meanwhile..." plus the
    // 16-unit padding, the wrapping slack and the room a Torn box needs
    // (measure is mocked to 10).
    expect(made.fontSize).toBeNull();
    expect(made.w).toBe(10 + 16 * 2 + 6 + 12 * 2);
    expect(made.h).toBe(Math.ceil(70 * 1.16) + 16 * 2 + 12 * 2);
    // Wholly inside the first panel ...
    expect(made.panelId).toBe(first.id);
    expect(made.x).toBeGreaterThanOrEqual(first.x);
    expect(made.y).toBeGreaterThanOrEqual(first.y);
    expect(made.x + made.w).toBeLessThanOrEqual(first.x + first.w);
    expect(made.y + made.h).toBeLessThanOrEqual(first.y + first.h);
    // The old start: 500 x 130 at 60, 60, with no panel at all.
    expect(made.x).not.toBe(60);
    expect(made.y).not.toBe(60);
  });

  it('does not sit on the title bar of a page that has one', () => {
    const comic = createComic('Test', 'tall');
    const page = createPage('cover', '1');
    page.titleBar = true;
    comic.pages.push(page);
    const first = effectivePanels(comic, page)[0];
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    expect(made.y).toBeGreaterThanOrEqual(first.y);
    // The title bar is the strip above the panel: the caption starts below it.
    expect(made.y).toBeGreaterThan(0 + 110);
  });

  it('starts in the selected thing\'s own panel, without covering the caption already there', () => {
    const comic = createComic('Test', 'tall');
    const page = createPage('story', '2');
    page.panels = [
      { id: 'panel_a', x: 40, y: 40, w: 1160, h: 800 },
      { id: 'panel_b', x: 40, y: 880, w: 1160, h: 834 },
    ];
    const already = caption(40 + 40, 880 + 30, { panelId: 'panel_b' });
    const hero = createObject('character', { x: 200, y: 900, w: 300, h: 500, panelId: 'panel_b' });
    page.objects.push(already, hero);
    comic.pages.push(page);
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);

    editor.select([hero.id]);
    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    expect(made.panelId).toBe('panel_b');
    expect(made.x).toBeGreaterThanOrEqual(40);
    expect(made.x + made.w).toBeLessThanOrEqual(40 + 1160);
    // The two boxes share no pixel (F5 F2: it takes the next empty spot in the
    // panel, top area first, instead of always going below the caption).
    const sharesPixel = made.x < already.x + already.w && already.x < made.x + made.w
      && made.y < already.y + already.h && already.y < made.y + made.h;
    expect(sharesPixel).toBe(false);
    expect(made.y + made.h).toBeLessThanOrEqual(880 + 834);
  });
});

describe('the caption style panel', () => {
  /** The panel's cells, wired to an editor and left on the page. */
  function panelOn() {
    const comic = createComic('Test', 'tall');
    const page = createPage('story', '2');
    const object = caption(100, 100);
    page.objects.push(object);
    comic.pages.push(page);
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);
    stops.push(setupCaptions(editor));
    editor.select([object.id]);
    return { editor, object };
  }

  /** Every heading word of the panel, in the order the panel shows them. */
  function headings() {
    return [...document.querySelectorAll('.captions-style-label')].map((el) => el.textContent);
  }

  /** The first live button with this spoken name. */
  function button(aria) {
    const found = [...document.querySelectorAll('.captions-style button')]
      .find((b) => b.getAttribute('aria-label') === aria && b.isConnected);
    expect(found, `no button "${aria}" in the panel`).toBeTruthy();
    return found;
  }

  it('says "Put it at" for the three snap buttons, and no longer "Snap"', () => {
    panelOn();
    expect(headings()).toContain('📌 Put it at');
    expect(headings()).not.toContain('📌 Snap');
  });

  it('says "Best colour for me", with the hint under it', () => {
    panelOn();
    const best = button('Best colour for me');
    expect(best.textContent).toBe('🎯 Best colour for me');
    expect(best.title).toBe('Light or dark letters so your words show up.');
    expect(document.body.textContent).toContain('Light or dark letters so your words show up.');
    // The old name is gone from the panel.
    expect([...document.querySelectorAll('.captions-style button')]
      .some((b) => b.textContent.includes('Pick for me'))).toBe(false);
  });

  it('has no "Fancy title" heading above the one button that says it', () => {
    panelOn();
    expect(headings()).not.toContain('🌟 Fancy title');
    // The button itself is still there, and still opens the fancy panel.
    expect(button('Fancy title').textContent).toBe('🌟 Fancy title');
  });

  it('puts No box and Best colour for me on one two-column row', () => {
    panelOn();
    const pair = document.querySelector('.captions-style-row.final3-u2-pair');
    expect(pair, 'the No box row is a two-column row').toBeTruthy();
    const names = [...pair.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Box shape none', 'Best colour for me']);
  });

  it('puts Top, Bottom and Corner on one three-column row', () => {
    panelOn();
    const trio = document.querySelector('.captions-style-row.final3-u2-trio');
    expect(trio, 'the Put it at row is a three-column row').toBeTruthy();
    const names = [...trio.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Snap to the top', 'Snap to the bottom', 'Snap to the corner']);
    expect(trio.parentElement.textContent).toContain('📌 Put it at');
  });
});
