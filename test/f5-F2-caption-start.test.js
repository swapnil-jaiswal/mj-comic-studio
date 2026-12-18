// @vitest-environment jsdom
/**
 * F5 piece F2: a new caption's size, box and place.
 *
 * 1. The words are the size of a normal story caption on this page shape
 *    (70 units on a Tall page, about 22 px in the 1366 x 768 laptop window;
 *    scaled by the page's height for Wide and Square pages).
 * 2. The box hugs one line of the words plus the caption's own padding.
 * 3. It goes at the emptiest spot of its panel, top area first: over no
 *    words, over characters and pictures only when no clear spot exists, and
 *    two new captions in a row never sit on each other. A panel with no room
 *    at all puts it in the middle.
 * 4. Existing objects and saved captions are never changed.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '../src/core/editor.js';
import { createComic, createObject, createPage } from '../src/format/comic.js';
import { effectivePanels } from '../src/packages/panels/effective.js';
import { rotatedBounds } from '../src/packages/shapes/bounds.js';
import { captionFontSize, captionTextRule } from '../src/packages/captions/words.js';
import { fitText } from '../src/core/textFit.js';
import { sampleComic } from '../src/sample/sample.js';

// A predictable measure for the words "Meanwhile..." (11 letters, half a size
// wide each): the real canvas is another package's business.
const MEASURE = (s, size) => String(s).length * size * 0.5;
vi.mock('../src/core/textFit.js', async (importOriginal) => ({
  ...(await importOriginal()),
  canvasMeasure: () => (s, size) => String(s).length * size * 0.5,
  needsLetterWrap: () => false,
}));

await import('../src/packages/captions/index.js');
const { registry } = await import('../src/core/registry.js');

const TEXT = 'Meanwhile...';
const PAD = 16;
/** Torn paper keeps 12 units more inside its jagged edge (captions/index.js). */
const TORN = 12;

/** The size a caption's words are drawn at with the mocked measure. */
function drawnSize(object) {
  // Torn paper keeps TORN units more inside its jagged edge on every side
  // (captionParts in captions/index.js).
  const inset = object.box === 'torn' ? TORN : 0;
  return captionFontSize(object, object.w - inset * 2, object.h - inset * 2, MEASURE);
}

/** The clearance between two rectangles on the axis where they are apart. */
function clearance(a, b) {
  const x = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
  const y = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
  return Math.max(x, y);
}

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

/** The newest caption the 📝 Caption tool just added. */
function addedCaption(page) {
  const found = page.objects.filter((o) => o.type === 'caption');
  expect(found.length, 'the Caption tool adds one caption').toBeGreaterThan(0);
  return found[found.length - 1];
}

/** Do two boxes share a pixel? */
function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The area two boxes share, in square page units. */
function shared(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** A fresh comic with one saved panel, its objects, and an editor on it. */
function panelOn(panel, objects = [], shape = 'tall') {
  const comic = createComic('Test', shape);
  const page = createPage('story', '2');
  page.panels = [panel];
  page.objects.push(...objects);
  comic.pages.push(page);
  const editor = editorOn(comic);
  editor.setCurrentPage(page.id);
  return { comic, page, editor };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('F2: a new caption starts with the page\'s normal words', () => {
  it('is Fit (no fixed fontSize), in a box that draws about the story-caption size and hugs one line', () => {
    const comic = createComic('Test', 'tall');
    const page = createPage('story', '2');
    comic.pages.push(page);
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    expect(made.text).toBe(TEXT);
    // No fixed size: Fit keeps longer words inside this box (they shrink,
    // they never spill out of it).
    expect(made.fontSize).toBeNull();
    // 11 letters at half their size = 385 wide at 70, plus the 16-unit padding
    // each side, the small slack that keeps Fabric from wrapping the line, and
    // the room a Torn box keeps inside its jagged edge (12 each side).
    expect(made.w).toBe(Math.ceil(TEXT.length * 70 * 0.5) + PAD * 2 + 6 + TORN * 2);
    expect(made.h).toBe(Math.ceil(70 * 1.16) + PAD * 2 + TORN * 2);
    // The size Fit really draws: about the story-caption size (70).
    const drawn = drawnSize(made);
    expect(drawn).toBeGreaterThanOrEqual(70);
    expect(drawn).toBeLessThanOrEqual(76);
  });

  it('shrinks a long sentence inside its box instead of spilling out', () => {
    const comic = createComic('Test', 'tall');
    const page = createPage('story', '2');
    comic.pages.push(page);
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);
    registry.get('caption').activate(editor);
    const made = addedCaption(page);

    const long = 'The dragon flew over the castle and landed on the tower';
    const typed = { ...made, text: long };
    const drawn = drawnSize(typed);
    expect(drawn).toBeLessThan(drawnSize(made));
    expect(drawn).toBeGreaterThanOrEqual(14);
    const rule = captionTextRule(typed.w, typed.h);
    const fit = fitText(long, { ...rule, measure: MEASURE });
    expect(fit.fits).toBe(true);
    expect(fit.fontSize).toBe(drawn);
    // Every line fits inside the padded box, and the block fits its height.
    for (const line of fit.lines) expect(MEASURE(line, drawn)).toBeLessThanOrEqual(rule.width);
    expect(fit.lines.length * drawn * rule.lineHeight).toBeLessThanOrEqual(rule.height + 1e-6);
  });

  it('keeps "Meanwhile..." whole on one line when its box shape is Torn', () => {
    const comic = createComic('Test', 'tall');
    const page = createPage('story', '2');
    comic.pages.push(page);
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);
    registry.get('caption').activate(editor);
    const made = addedCaption(page);

    const torn = { ...made, box: 'torn' };
    const drawn = drawnSize(torn);
    // Still about the story-caption size (never broken down by letter: the
    // whole word fits the torn box's narrower inner width).
    expect(drawn).toBeGreaterThanOrEqual(66);
    expect(drawn).toBeLessThanOrEqual(71);
    const innerWidth = torn.w - TORN * 2 - PAD * 2;
    expect(MEASURE(TEXT, drawn)).toBeLessThanOrEqual(innerWidth);
    // And the torn box still holds one line of those words.
    expect(drawn * 1.16).toBeLessThanOrEqual(torn.h - TORN * 2 - PAD * 2 + 1e-6);
  });

  it('scales with the page shape', () => {
    const targets = {};
    const drawn = {};
    for (const shape of ['tall', 'wide', 'square']) {
      const comic = createComic('Test', shape);
      const page = createPage('story', '2');
      comic.pages.push(page);
      const editor = editorOn(comic);
      editor.setCurrentPage(page.id);
      registry.get('caption').activate(editor);
      const made = addedCaption(page);
      expect(made.fontSize).toBeNull();
      drawn[shape] = drawnSize(made);
      targets[shape] = Math.max(28, Math.round(70 * comic.page.height / 1754));
    }
    // Wide and Square pages are shorter, and the canvas fits a page by its height.
    expect(targets.tall).toBe(70);
    expect(targets.wide).toBe(Math.round(70 * 990 / 1754));
    expect(targets.square).toBe(Math.round(70 * 1240 / 1754));
    expect(targets.wide).toBeGreaterThanOrEqual(28);
    for (const shape of ['tall', 'wide', 'square']) {
      expect(drawn[shape], `${shape}: about the story-caption size`)
        .toBeGreaterThanOrEqual(targets[shape]);
      expect(drawn[shape], `${shape}: about the story-caption size`)
        .toBeLessThanOrEqual(targets[shape] + 6);
    }
  });
});

describe('F2: a new caption goes at the emptiest spot, top area first', () => {
  it('starts in the top area of an empty panel, inside its margin', () => {
    const panel = { id: 'panel_a', x: 40, y: 40, w: 1160, h: 600 };
    const { page, editor } = panelOn(panel);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    expect(made.panelId).toBe('panel_a');
    expect(made.x).toBe(panel.x + 24);
    expect(made.y).toBe(panel.y + 24);
  });

  it('never covers other words: no title, sound or caption is covered on the sample cover', () => {
    const comic = sampleComic();
    const page = comic.pages[0];
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    const panel = page.panels[0];
    expect(made.panelId).toBe(panel.id);
    expect(made.x).toBeGreaterThanOrEqual(panel.x);
    expect(made.y).toBeGreaterThanOrEqual(panel.y);
    expect(made.x + made.w).toBeLessThanOrEqual(panel.x + panel.w);
    expect(made.y + made.h).toBeLessThanOrEqual(panel.y + panel.h);
    for (const other of page.objects) {
      if (other.id === made.id) continue;
      if (!['caption', 'bubble', 'sfx'].includes(other.type)) continue;
      expect(overlaps(made, other), `must not cover the ${other.type} "${other.text || ''}"`).toBe(false);
    }
    // The title is at the top of the panel and WOW! is under it: the new
    // caption is below the sound word, not across the title.
    const title = page.objects.find((o) => o.type === 'caption' && o.text.includes('Amazing'));
    expect(made.y).toBeGreaterThanOrEqual(title.y + title.h);
  });

  it('keeps clear of a character when there is a clear spot', () => {
    const panel = { id: 'panel_a', x: 40, y: 40, w: 1160, h: 600 };
    const hero = createObject('character', { x: 64, y: 64, w: 300, h: 200, panelId: 'panel_a' });
    const { page, editor } = panelOn(panel, [hero]);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    expect(shared(made, hero)).toBe(0);
  });

  it('two new captions in a row never sit on each other', () => {
    const panel = { id: 'panel_a', x: 40, y: 40, w: 1160, h: 600 };
    const { page, editor } = panelOn(panel);

    registry.get('caption').activate(editor);
    const first = addedCaption(page);
    registry.get('caption').activate(editor);
    const second = addedCaption(page);

    expect(second.id).not.toBe(first.id);
    expect(overlaps(first, second)).toBe(false);
    expect(second.x).toBeGreaterThanOrEqual(panel.x);
    expect(second.y).toBeGreaterThanOrEqual(panel.y);
    expect(second.x + second.w).toBeLessThanOrEqual(panel.x + panel.w);
    expect(second.y + second.h).toBeLessThanOrEqual(panel.y + panel.h);
  });

  it('keeps the promised 16 units of air from other words', () => {
    const panel = { id: 'panel_a', x: 40, y: 40, w: 1160, h: 600 };
    const word = caption(64, 64, { w: 300, h: 90, text: 'An old caption', panelId: 'panel_a' });
    const { page, editor } = panelOn(panel, [word]);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    expect(overlaps(made, word)).toBe(false);
    expect(clearance(made, word), 'the new caption keeps 16 units of air from a word').toBeGreaterThanOrEqual(16);
  });

  it('keeps clear of a word turned on the page (its real turned bounds)', () => {
    const panel = { id: 'panel_a', x: 40, y: 40, w: 1160, h: 600 };
    // Upright, its box starts at x 530, clear of the top-left spot (64, 64),
    // 447 wide. Turned 30 degrees, its painted corner reaches x ~485: over
    // that spot.
    const word = caption(530, 64, { w: 300, h: 90, rotation: 30, panelId: 'panel_a' });
    const { page, editor } = panelOn(panel, [word]);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    const turned = rotatedBounds(word);
    expect(turned.x).toBeLessThan(word.x);
    expect(shared(made, turned), 'the new caption shares no pixel with the turned word').toBe(0);
    expect(clearance(made, turned), 'and keeps its 16 units of air from it').toBeGreaterThanOrEqual(15.9);
  });

  it('keeps clear of a bubble\'s tail (part of the bubble\'s own bounds)', () => {
    const panel = { id: 'panel_a', x: 40, y: 40, w: 1160, h: 600 };
    const bubble = createObject('bubble', {
      x: 64, y: 64, w: 200, h: 100, tail: { x: 100, y: 250 }, panelId: 'panel_a',
    });
    const { page, editor } = panelOn(panel, [bubble]);

    registry.get('caption').activate(editor);

    const made = addedCaption(page);
    const bounds = rotatedBounds(bubble);
    expect(bounds.h).toBeGreaterThan(bubble.h);
    expect(shared(made, bounds), 'the new caption shares no pixel with the bubble or its tail').toBe(0);
    expect(clearance(made, bounds), 'and keeps its 16 units of air from them').toBeGreaterThanOrEqual(15.9);
  });

  it('falls back to the panel\'s middle only when no spot is clear of words, and the next one does not overlap it', () => {
    const panel = { id: 'panel_a', x: 40, y: 40, w: 1160, h: 600 };
    const full = caption(panel.x, panel.y, { w: panel.w, h: panel.h, panelId: 'panel_a', text: 'Fills the panel' });
    const { page, editor } = panelOn(panel, [full]);

    registry.get('caption').activate(editor);
    const made = addedCaption(page);
    // Centred in the panel (within a unit of rounding).
    expect(Math.abs((made.x + made.w / 2) - (panel.x + panel.w / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs((made.y + made.h / 2) - (panel.y + panel.h / 2))).toBeLessThanOrEqual(1);

    // A second one in the same full panel shares no pixel with the first one
    // (rectangles, not just top-left corners) and stays inside the panel.
    registry.get('caption').activate(editor);
    const second = addedCaption(page);
    expect(second.id).not.toBe(made.id);
    expect(overlaps(second, made), 'the second new caption never overlaps the first').toBe(false);
    expect(second.x).toBeGreaterThanOrEqual(panel.x + 24);
    expect(second.y).toBeGreaterThanOrEqual(panel.y + 24);
    expect(second.x + second.w).toBeLessThanOrEqual(panel.x + panel.w - 24);
    expect(second.y + second.h).toBeLessThanOrEqual(panel.y + panel.h - 24);
  });

  it('a panel mostly (not wholly) full of words: the second new caption still never sits on the first', () => {
    const panel = { id: 'panel_a', x: 40, y: 40, w: 1160, h: 600 };
    // 87% of the panel; the strip left beside it is narrower than a caption.
    const most = caption(panel.x + 150, panel.y, { w: panel.w - 150, h: panel.h, panelId: 'panel_a', text: 'Most of it' });
    const { page, editor } = panelOn(panel, [most]);

    registry.get('caption').activate(editor);
    const made = addedCaption(page);
    registry.get('caption').activate(editor);
    const second = addedCaption(page);
    expect(second.id).not.toBe(made.id);
    expect(overlaps(second, made), 'the second new caption never overlaps the first').toBe(false);
  });

  it('leaves every existing object exactly as it was', () => {
    const comic = sampleComic();
    const page = comic.pages[0];
    const before = JSON.stringify(page.objects);
    const editor = editorOn(comic);
    editor.setCurrentPage(page.id);

    registry.get('caption').activate(editor);

    expect(JSON.stringify(page.objects.slice(0, -1))).toBe(before);
    // The panel's frames decide where it goes and are never moved.
    expect(effectivePanels(comic, page)[0]).toMatchObject({
      x: page.panels[0].x, y: page.panels[0].y, w: page.panels[0].w, h: page.panels[0].h,
    });
  });
});
