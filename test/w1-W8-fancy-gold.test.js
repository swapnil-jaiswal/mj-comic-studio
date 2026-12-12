// @vitest-environment jsdom
/**
 * W8, B5: a NEW Hero fancy title starts on the existing gold swatch (gold
 * letters, the set's dark outline) instead of red on red; a title already saved
 * keeps the colours it was saved with.
 *
 * W8, A1 (the fancy panel's half): the panel takes the `frame` the Caption tool
 * snaps and reads it again on every look press, so a caption that moved while
 * the panel was open is measured where it is now. The option's name, `frame`,
 * is the whole agreement with the caller.
 */
import { describe, it, expect, vi } from 'vitest';
import { FANCY_COLOURS, defaultFancy, normalizeFancy } from '../src/packages/captions/fancy/looks.js';
import { buildFancyParts } from '../src/packages/captions/fancy/render.js';
import { mountFancyPanel } from '../src/packages/captions/fancy/panel.js';

const GOLD = FANCY_COLOURS.gold;
const RED = FANCY_COLOURS.red;

/** A Fabric stand-in: text measures itself, paths keep their own `d`. */
function fakeFabric() {
  class FakeText {
    constructor(text, props = {}) {
      this.type = 'text';
      this.text = text;
      Object.assign(this, props);
      this.fontSize = this.fontSize || 20;
      this.width = [...text].reduce((sum, ch) => sum + (ch === ' ' ? 0.3 : 0.62) * this.fontSize, 0);
      this.height = this.fontSize;
    }
  }
  class FakePath {
    constructor(d, props = {}) {
      this.type = 'path';
      this.path = d;
      Object.assign(this, props);
    }
  }
  return { Text: FakeText, Path: FakePath };
}

/** The parts one caption draws, in a 420 x 140 box. */
const partsOf = (text, fancy) => buildFancyParts(fakeFabric(), { text, fancy, align: 'center' }, { x: 0, y: 0, w: 420, h: 140 });

/** A plain caption as the Caption tool leaves one, 300 wide. */
const caption = (extra = {}) => ({ id: 'c1', type: 'caption', text: 'Meanwhile...', w: 300, h: 130, x: 60, y: 60, ...extra });

const tap = (el, label) => el.querySelector(`button[aria-label="${label}"]`).click();

describe('a new Hero title starts on the gold swatch (B5)', () => {
  it('uses the gold set the panel already offers, with its dark outline', () => {
    expect(defaultFancy('hero')).toEqual({ look: 'hero', colours: 'gold', curve: 1, pop: false });
    // The set is the existing one: gold letters, a dark outside line. Nothing
    // new is added to the palette for this.
    expect(GOLD.face).toBe('#f2b705');
    expect(GOLD.outer).toBe('#2a1c00');
  });

  it('draws the letters in gold, with the dark outline and no red at all', () => {
    const parts = partsOf('HERO', defaultFancy('hero'));
    const faces = parts.filter((part) => part.fill === GOLD.face);
    const outers = parts.filter((part) => part.fill === GOLD.outer && part.stroke === GOLD.outer);
    expect(faces).toHaveLength(4);
    expect(outers).toHaveLength(4);
    for (const face of faces) expect(face.stroke).toBe(GOLD.inner);
    // Red is nowhere in a new hero title: not the face, not the solid edge.
    expect(parts.filter((part) => part.fill === RED.face || part.fill === RED.extrude)).toEqual([]);
  });

  it('the panel sends the gold set, and shows the gold swatch as chosen', () => {
    const el = document.createElement('div');
    const onChange = vi.fn();
    const panel = mountFancyPanel(el, { object: caption(), onChange });

    tap(el, 'Hero title');
    const patch = onChange.mock.calls.at(-1)[0];
    expect(patch.fancy).toEqual({ look: 'hero', colours: 'gold', curve: 1, pop: false });

    // The app applies the patch and hands the new object back to the panel.
    panel.update({ ...caption(), fancy: patch.fancy });
    const goldSwatch = el.querySelector('button[aria-label="Gold"]');
    const redSwatch = el.querySelector('button[aria-label="Red"]');
    expect(goldSwatch.getAttribute('aria-pressed')).toBe('true');
    expect(redSwatch.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('a title already saved keeps the colours it was saved with (B5)', () => {
  it('an old red Hero title stays red', () => {
    const saved = { look: 'hero', colours: 'red', curve: 1, pop: false };
    expect(normalizeFancy(saved)).toEqual(saved);
    const parts = partsOf('HERO', saved);
    expect(parts.filter((part) => part.fill === RED.face)).toHaveLength(4);
    expect(parts.filter((part) => part.fill === GOLD.face)).toEqual([]);
  });

  it('an old Hero title whose colour was never stored still falls back to red, not to the new gold', () => {
    expect(normalizeFancy({ look: 'hero' })).toEqual({ look: 'hero', colours: 'red', curve: 1, pop: false });
    expect(partsOf('HERO', { look: 'hero' }).filter((part) => part.fill === RED.face)).toHaveLength(4);
  });

  it('an old saved title keeps its own colours when another look is picked', () => {
    const el = document.createElement('div');
    const onChange = vi.fn();
    mountFancyPanel(el, {
      object: caption({ fancy: { look: 'hero', colours: 'red', curve: 2, pop: true } }),
      onChange,
    });
    // Red is shown as the chosen swatch, because red is what the title is.
    expect(el.querySelector('button[aria-label="Red"]').getAttribute('aria-pressed')).toBe('true');
    tap(el, 'Spooky letters');
    expect(onChange).toHaveBeenLastCalledWith({ fancy: { look: 'spooky', colours: 'red', curve: 2, pop: true } });
  });
});

describe('the fancy panel re-reads the frame W1 passes in (A1)', () => {
  const first = { x: 100, y: 200, w: 600, h: 500 };
  const second = { x: 0, y: 0, w: 1000, h: 500 };

  it('a wide caption is widened to 75% of the frame it is in', () => {
    const el = document.createElement('div');
    const onChange = vi.fn();
    mountFancyPanel(el, { object: caption(), onChange, frame: first });
    tap(el, 'Hero title');
    const patch = onChange.mock.calls.at(-1)[0];
    // 75% of 600 is 450, centred in the panel: 100 + 75.
    expect({ w: patch.w, x: patch.x }).toEqual({ w: 450, x: 175 });
  });

  it('a frame given as a function is asked again, so a moved caption is measured where it is now', () => {
    const el = document.createElement('div');
    const onChange = vi.fn();
    let frame = first;
    const panel = mountFancyPanel(el, { object: caption(), onChange, frame: () => frame });

    tap(el, 'Hero title');
    const widened = onChange.mock.calls.at(-1)[0];
    expect({ w: widened.w, x: widened.x }).toEqual({ w: 450, x: 175 });

    // The child moves the caption into a wider panel while the panel is open:
    // the app applies the first patch and reports the new frame.
    panel.update({ ...caption(), w: widened.w, x: widened.x, fancy: widened.fancy });
    frame = second;
    tap(el, 'Ribbon banner');
    const again = onChange.mock.calls.at(-1)[0];
    // 75% of 1000 is 750, centred: 0 + 125. The old frame would have said 175.
    expect({ w: again.w, x: again.x }).toEqual({ w: 750, x: 125 });
    expect(again.fancy.look).toBe('ribbon');
  });

  it('a function that has no frame to give leaves the box alone', () => {
    const el = document.createElement('div');
    const onChange = vi.fn();
    mountFancyPanel(el, { object: caption(), onChange, frame: () => null });
    tap(el, 'Hero title');
    const patch = onChange.mock.calls.at(-1)[0];
    expect(Object.keys(patch)).toEqual(['fancy']);
  });
});
