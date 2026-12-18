// @vitest-environment jsdom
/**
 * Wave 5, piece W6 (fancy titles): P7, N3 and DeepSeek's N5, through the
 * panel's own public path.
 *
 * P7 - the look preview is drawn in a box about the word's own shape, 110 px
 *      wide (was 132 x 64), so at the 110 px the tile shows it the WOW fills
 *      more of the strip and is not smaller than its one-word label.
 * N3 - a caption with many words is told "Fancy titles work best with a few
 *      words." once a look is chosen for it; a caption with few words is not;
 *      the caption's own words are never changed.
 * N5 - when the panel is mounted inside a box that scrolls (the dock) it
 *      scrolls that box so the whole panel - Curve and the pen name at its
 *      foot - is in view; a box shorter than the panel shows the panel's top.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  MANY_WORDS, MANY_WORDS_NOTE, hasManyWords, mountFancyPanel,
} from '../src/packages/captions/fancy/panel.js';
import {
  PREVIEW_H, PREVIEW_W, forgetLookPreviews, lookPreviewObject,
} from '../src/packages/captions/fancy/lookPreview.js';

const MANY = 'Two best friends. One giant treasure hunt.';
const FEW = 'Space cats';

afterEach(() => {
  document.body.innerHTML = '';
});

/** Wait for the two animation frames the panel's reveal waits for. */
async function frames() {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => { requestAnimationFrame(() => resolve(null)); });
  }
}

/** Mount the panel the way the Caption style panel does: onChange writes and updates. */
function mountLive(object, extra = {}) {
  const el = document.createElement('div');
  document.body.append(el);
  let current = object;
  const onChange = vi.fn((patch) => {
    current = { ...current, ...patch };
    panel.update(current);
  });
  const panel = mountFancyPanel(el, { object: current, onChange, ...extra });
  const tile = (name) => [...el.querySelectorAll('button.w2-r12-look')]
    .find((b) => b.getAttribute('aria-label') === name);
  return { el, panel, onChange, tile, current: () => current };
}

describe('P7: the look preview is drawn in a word-shaped 110 px box', () => {
  it('draws at 110 x 64 (was 132 x 64) so the WOW is not narrower than its label', () => {
    expect(PREVIEW_W).toBe(110);
    expect(PREVIEW_H).toBe(64);
    for (const look of ['hero', 'ribbon', 'spooky', 'cool']) {
      const object = lookPreviewObject(look);
      expect(object.w).toBe(PREVIEW_W);
      expect(object.h).toBe(PREVIEW_H);
      expect(object.text).toBe('WOW');
    }
    forgetLookPreviews();
  });
});

describe('N3: a title with many words is given a few words of advice', () => {
  it('counts words: more than MANY_WORDS is many, and nothing else is', () => {
    expect(MANY_WORDS).toBe(4);
    expect(hasManyWords(MANY)).toBe(true);
    expect(hasManyWords('one two three four five')).toBe(true);
    expect(hasManyWords('one two three four')).toBe(false);
    expect(hasManyWords(FEW)).toBe(false);
    expect(hasManyWords('')).toBe(false);
    expect(hasManyWords(null)).toBe(false);
  });

  it('shows the note only after a look is chosen on a caption with many words, and keeps the words', () => {
    const { el, onChange, tile, current } = mountLive({ id: 'o1', type: 'caption', text: MANY });
    const note = el.querySelector('.w2-r12-long-note');
    expect(note).not.toBeNull();
    expect(note.textContent).toBe(MANY_WORDS_NOTE);
    expect(MANY_WORDS_NOTE).toBe('Fancy titles work best with a few words.');
    // A plain caption is not told off before a look is picked.
    expect(note.hidden).toBe(true);

    tile('Hero title').click();
    expect(onChange).toHaveBeenCalledTimes(1);
    // Only the fancy field is written: the child's words are untouched.
    expect(Object.keys(onChange.mock.calls[0][0])).toEqual(['fancy']);
    expect(current().text).toBe(MANY);
    expect(note.hidden).toBe(false);
  });

  it('says nothing for a caption with a few words', () => {
    const { el, tile } = mountLive({ id: 'o1', type: 'caption', text: FEW });
    tile('Hero title').click();
    expect(el.querySelector('.w2-r12-long-note').hidden).toBe(true);
  });

  it('shows the note for a saved fancy title with many words (the page itself is not touched)', () => {
    const fancy = { look: 'hero', colours: 'gold', curve: 1, pop: false };
    const el = document.createElement('div');
    document.body.append(el);
    const panel = mountFancyPanel(el, { object: { id: 'o1', type: 'caption', text: MANY, fancy }, onChange() {} });
    const note = el.querySelector('.w2-r12-long-note');
    expect(note.hidden).toBe(false);
    // Words edited down to a few: the note goes away and the panel stays one panel.
    panel.update({ id: 'o1', type: 'caption', text: FEW, fancy });
    expect(note.hidden).toBe(true);
    panel.update({ id: 'o1', type: 'caption', text: MANY, fancy });
    expect(note.hidden).toBe(false);
    expect(el.querySelectorAll('.w2-r12-long-note').length).toBe(1);
    panel.destroy();
  });
});

describe('N5: the panel scrolls its dock so Curve and the pen name are in view', () => {
  /** A stand-in scroll box: 300 px tall showing a 1000 px list, at y 100..400. */
  function scrollBox() {
    const box = document.createElement('div');
    box.style.overflowY = 'auto';
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 300 });
    box.getBoundingClientRect = () => ({ top: 100, bottom: 400, height: 300, left: 0, right: 300, width: 300 });
    document.body.append(box);
    return box;
  }

  /** Give the panel's root the box the test wants it to have. */
  function placeRoot(el, top, height) {
    const root = el.firstElementChild;
    root.getBoundingClientRect = () => ({ top, bottom: top + height, height, left: 0, right: 300, width: 300 });
  }

  it('scrolls down so a panel that fits is wholly in view (its foot included)', async () => {
    const box = scrollBox();
    const el = document.createElement('div');
    box.append(el);
    mountFancyPanel(el, { object: { id: 'o1', type: 'caption', text: FEW }, onChange() {}, onCover() {}, pen: { name: () => '', change: () => true } });
    // The panel sits low: 432..682, 250 px tall, in a box showing 100..400.
    placeRoot(el, 432, 250);
    box.scrollTop = 0;
    await frames();
    expect(box.scrollTop).toBe(682 - 396);
  });

  it('a box shorter than the panel shows the top of the panel instead', async () => {
    const box = scrollBox();
    const el = document.createElement('div');
    box.append(el);
    mountFancyPanel(el, { object: { id: 'o1', type: 'caption', text: FEW }, onChange() {}, onCover() {}, pen: { name: () => '', change: () => true } });
    // A 500 px panel in a 300 px box, scrolled low by the page: 700..1200.
    placeRoot(el, 700, 500);
    box.scrollTop = 200;
    await frames();
    // Its top lands at the top of the box (100 + 4 px of padding): 700 - (100 + 4).
    expect(box.scrollTop).toBe(200 + 700 - 104);
  });
});
