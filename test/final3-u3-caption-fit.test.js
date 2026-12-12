// @vitest-environment jsdom
/**
 * Final check, piece U3: a caption measured again for its letters.
 *
 * Fable 11: "No box" + a look whose letters are a fixed size clipped the end of
 * the words ("Meanwhile.." with its last dot cut off), because the look changed
 * the letter size but never the box. The look now asks to be fitted: the box is
 * widened (then grown taller), and the letters shrink only when the panel itself
 * cannot hold them.
 *
 * Fable 3: a caption made into a Fancy title in a narrow box drew tiny cover
 * lettering. A look picked on a caption narrower than 75% of its panel widens it
 * and centres it, in the same undo step as the look.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  FANCY_WIDTH_SHARE, NO_BOX_LOOKS, SNAP_MARGIN, fancyWidthPatch, snapPatch, wordsFit,
} from '../src/packages/captions/noBox.js';
import { CAPTION_LINE_HEIGHT, CAPTION_MIN_FONT, CAPTION_PAD } from '../src/packages/captions/words.js';
import { wrapLines } from '../src/core/textFit.js';
import { mountFancyPanel } from '../src/packages/captions/fancy/panel.js';

/** Half the letter size per character: wide enough that the numbers are easy to read. */
const measure = (text, size) => String(text).length * size * 0.5;

/** A caption as the Caption tool leaves one: 500 x 130 at the page's corner. */
const caption = (extra = {}) => ({ id: 'c1', type: 'caption', text: 'Meanwhile...', w: 500, h: 130, x: 60, y: 60, ...extra });

/** The panel of the sample's first page, in page units. */
const PANEL = { x: 100, y: 200, w: 600, h: 500 };

const look = (id) => NO_BOX_LOOKS.find((entry) => entry.id === id);

/** How many lines the caption's words take at a size inside a box of this width. */
const linesOf = (text, w, size) => wrapLines(text, Math.max(1, w - CAPTION_PAD * 2), size, measure).length;

describe('a look with big letters fits its words into its panel', () => {
  it('widens a 500-wide caption so "Meanwhile..." keeps all three dots', () => {
    const object = caption();
    const fit = wordsFit(object, PANEL, look('story-title').place.fit, measure);
    // 12 letters at 80 is 480 wide, plus the 16-unit padding on each side.
    expect(fit).toEqual({ w: 512, h: 130, fontSize: 80 });
    // The old 500-wide box held 468 units of inner width: the words wrapped to
    // a second line and the third dot was drawn below the box.
    expect(linesOf(object.text, 500, 80)).toBe(2);
    expect(linesOf(object.text, fit.w, 80)).toBe(1);
  });

  it('moves and widens in one patch, inside the panel', () => {
    const object = caption();
    const patch = snapPatch(object, PANEL, look('story-title').place, measure);
    expect(patch).toEqual({ x: 144, y: 200 + SNAP_MARGIN, w: 512, h: 130 });
    expect(patch.x).toBeGreaterThanOrEqual(PANEL.x + SNAP_MARGIN);
    expect(patch.x + patch.w).toBeLessThanOrEqual(PANEL.x + PANEL.w - SNAP_MARGIN);
  });

  it('grows taller when the panel is not wide enough for one line', () => {
    const object = caption({ text: 'The Amazing Story of JJ and Mikey' });
    const fit = wordsFit(object, PANEL, look('story-title').place.fit, measure);
    expect(fit.w).toBe(PANEL.w - SNAP_MARGIN * 2);
    expect(fit.fontSize).toBe(80);
    const lines = linesOf(object.text, fit.w, 80);
    expect(lines).toBeGreaterThan(1);
    // Tall enough for every line, and still inside the panel.
    expect(fit.h).toBe(Math.ceil(lines * 80 * CAPTION_LINE_HEIGHT + CAPTION_PAD * 2));
    expect(fit.h).toBeLessThanOrEqual(PANEL.h - SNAP_MARGIN * 2);
  });

  it('shrinks the letters only when the panel cannot hold them', () => {
    const object = caption({ text: 'The Amazing Story of JJ and Mikey' });
    const small = { x: 0, y: 0, w: 300, h: 120 };
    const fit = wordsFit(object, small, look('story-title').place.fit, measure);
    expect(fit.fontSize).toBeLessThan(80);
    expect(fit.fontSize).toBeGreaterThanOrEqual(CAPTION_MIN_FONT);
    expect(fit.w).toBeLessThanOrEqual(small.w - SNAP_MARGIN * 2);
    expect(fit.h).toBeLessThanOrEqual(small.h - SNAP_MARGIN * 2);
  });

  it('leaves a plain snap button alone: a snap is still only a move', () => {
    const object = caption();
    for (const place of ['top', 'bottom', 'corner']) {
      expect(Object.keys(snapPatch(object, PANEL, place)).sort()).toEqual(['x', 'y']);
    }
  });

  it('does nothing without words, without a box or without a measure', () => {
    expect(wordsFit(caption({ text: '   ' }), PANEL, { fontSize: 80 }, measure)).toBeNull();
    expect(wordsFit(caption(), null, { fontSize: 80 }, measure)).toBeNull();
    expect(wordsFit(caption(), PANEL, { fontSize: 0 }, measure)).toBeNull();
    // No DOM and no measure: the patch is a move, never a guess.
    expect(wordsFit(caption(), PANEL, { fontSize: 80 }, undefined)).toBeNull();
    // A move only, at the caption's own 500-wide size (150 is its centre).
    expect(snapPatch(caption(), PANEL, look('story-title').place)).toEqual({ x: 150, y: 200 + SNAP_MARGIN });
  });
});

describe('a caption made into a Fancy title widens to 75% of its panel', () => {
  const frame = { x: 100, y: 200, w: 600, h: 500 };

  it('widens a narrow caption and centres it left to right', () => {
    // 300 wide in a 600-wide panel is half of it: too narrow for cover lettering.
    const patch = fancyWidthPatch(caption({ w: 300 }), frame);
    // 75% of 600 is 450, centred in the panel: 100 + 75.
    expect(patch).toEqual({ w: 450, x: 175 });
    expect(patch.w).toBe(Math.round(frame.w * FANCY_WIDTH_SHARE));
  });

  it('leaves a caption that is already that wide alone', () => {
    expect(fancyWidthPatch(caption({ w: 460 }), frame)).toBeNull();
    expect(fancyWidthPatch(caption(), null)).toBeNull();
  });

  it('a look tap sends the new box with the look, as one patch', () => {
    const el = document.createElement('div');
    const onChange = vi.fn();
    mountFancyPanel(el, { object: caption({ w: 300 }), onChange, frame });
    el.querySelector('button[aria-label="Hero title"]').click();
    const patch = onChange.mock.calls.at(-1)[0];
    // B5: a new Hero title starts on gold, with the set's dark outline.
    expect(patch.fancy).toEqual({ look: 'hero', colours: 'gold', curve: 1, pop: false });
    expect({ w: patch.w, x: patch.x }).toEqual({ w: 450, x: 175 });
    // The height and the place down the panel are the child's, not ours.
    expect(patch.h).toBeUndefined();
    expect(patch.y).toBeUndefined();
  });

  it('a panel it does not know leaves the box as it is', () => {
    const el = document.createElement('div');
    const onChange = vi.fn();
    mountFancyPanel(el, { object: caption({ w: 300 }), onChange });
    el.querySelector('button[aria-label="Hero title"]').click();
    expect(onChange).toHaveBeenLastCalledWith({ fancy: { look: 'hero', colours: 'gold', curve: 1, pop: false } });
  });
});

describe('the fancy panel stops saying a button\'s words twice', () => {
  /** The words written above each row of buttons. */
  const headings = (el) => [...el.querySelectorAll('.captions-style-label')].map((label) => label.textContent);

  it('puts Make it pop and Make my cover title on one row, with no heading', () => {
    const el = document.createElement('div');
    mountFancyPanel(el, { object: caption(), onChange() {}, onCover() {} });
    const pop = [...el.querySelectorAll('button')].find((b) => b.textContent === '💥 Make it pop');
    const cover = [...el.querySelectorAll('button')].find((b) => b.textContent === '📖 Make my cover title');
    expect(cover.parentElement).toBe(pop.parentElement);
    // Fable 10: a heading that only repeats the button under it is noise.
    expect(headings(el)).toEqual(['Look', 'Colours', 'Curve']);
  });

  it('keeps no empty heading when there is no cover button', () => {
    const el = document.createElement('div');
    mountFancyPanel(el, { object: caption(), onChange() {} });
    expect(headings(el)).toEqual(['Look', 'Colours', 'Curve']);
    expect([...el.querySelectorAll('button')].some((b) => /cover title/.test(b.textContent))).toBe(false);
  });
});
