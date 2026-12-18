// @vitest-environment jsdom
/**
 * Wave 2 R12: the Fancy title panel's two new parts, through the panel itself.
 *
 * 1. C28: every look tile carries the look's own picture under the look's name,
 *    and the name stays the button's own words.
 * 2. C13: the "Your pen name" box, its hint, its limit, and one write per
 *    change - never one per letter - with the name the panel was handed.
 *
 * The drawing itself is another file's job (and needs a canvas), so it is
 * answered here; what the panel does with it is what these tests are about.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';

vi.mock('../src/packages/captions/fancy/lookPreview.js', () => ({
  lookPreviewPicture: (lookId) => {
    const img = document.createElement('img');
    img.className = 'w2-r12-look-pic';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.setAttribute('data-look', lookId);
    return img;
  },
}));

const { mountFancyPanel } = await import('../src/packages/captions/fancy/panel.js');
const { PEN_HINT, PEN_MAX } = await import('../src/packages/captions/fancy/pen.js');

/** The panel's box, mounted for a plain caption with the options given. */
function mount(opts = {}) {
  const el = document.createElement('div');
  document.body.append(el);
  const panel = mountFancyPanel(el, {
    object: { id: 'o1', type: 'caption', text: 'Space cats' },
    onChange() {},
    ...opts,
  });
  return { el, panel };
}

/** A pen hook that keeps its name in a variable, like the comic does. */
function penHook(name = '') {
  let kept = name;
  const change = vi.fn((next) => {
    kept = next;
    return true;
  });
  return { hook: { name: () => kept, change }, change, kept: () => kept };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('C28: a picture of the look in every look tile', () => {
  it('every tile has its own picture under its own name', () => {
    const { el } = mount();
    const tiles = [...el.querySelectorAll('button.w2-r12-look')];
    expect(tiles.length).toBe(4);
    const looks = tiles.map((tile) => tile.querySelector('img.w2-r12-look-pic').getAttribute('data-look'));
    expect(looks).toEqual(['hero', 'ribbon', 'spooky', 'cool']);
    for (const tile of tiles) {
      const img = tile.querySelector('img');
      expect(img.getAttribute('alt')).toBe('');
      expect(img.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('the look\'s one-word name is the tile\'s words, the full name is its accessible name', () => {
    const { el } = mount();
    const texts = [...el.querySelectorAll('button.w2-r12-look')].map((b) => b.textContent);
    // Wave 5, P7: one word on one line at the label's own size, so the tile is
    // short enough for the dock to show Curve and the pen name below it.
    expect(texts).toEqual(['💥 Hero', '🎗️ Ribbon', '👻 Spooky', '😎 Cool']);
    expect([...el.querySelectorAll('button.w2-r12-look')].map((b) => b.getAttribute('aria-label')))
      .toEqual(['Hero title', 'Ribbon banner', 'Spooky letters', 'Cool letters']);
    // ... and the words sit in their own element, above the picture.
    for (const tile of el.querySelectorAll('button.w2-r12-look')) {
      expect(tile.querySelector('.w2-r12-look-words').textContent).toBe(tile.textContent);
      expect(tile.lastElementChild.tagName).toBe('IMG');
    }
  });

  it('a tile still presses the look it shows', () => {
    const onChange = vi.fn();
    const { el } = mount({ onChange });
    el.querySelector('img.w2-r12-look-pic[data-look="spooky"]').closest('button').click();
    expect(onChange).toHaveBeenLastCalledWith({ fancy: { look: 'spooky', colours: 'green', curve: 1, pop: false } });
  });
});

describe('C13: the pen name box', () => {
  it('is not drawn at all without the hook: an older caller looks the same', () => {
    const { el } = mount({ onCover() {} });
    expect(el.querySelector('.w2-r12-pen')).toBe(null);
    expect(el.querySelector('input')).toBe(null);
  });

  it('is not drawn on a page that has no cover title (no onCover)', () => {
    const { el } = mount({ pen: penHook().hook });
    expect(el.querySelector('.w2-r12-pen')).toBe(null);
  });

  it('on page 1 it is a labelled box with the hint, and it starts empty', () => {
    const { el } = mount({ onCover() {}, pen: penHook().hook });
    const box = el.querySelector('input#w2-r12-pen-name');
    expect(box).not.toBe(null);
    const label = el.querySelector(`label[for="${box.id}"]`);
    expect(label.textContent).toContain('Your pen name');
    expect(box.getAttribute('maxlength')).toBe(String(PEN_MAX));
    expect(box.value).toBe('');
    const hint = el.querySelector('.w2-r12-pen .captions-note');
    expect(hint.textContent).toBe(PEN_HINT);
    expect(box.getAttribute('aria-describedby')).toBe(hint.id);
  });

  it('holds the name this comic already saved', () => {
    const { el } = mount({ onCover() {}, pen: penHook('Ada').hook });
    expect(el.querySelector('input#w2-r12-pen-name').value).toBe('Ada');
  });

  it('writes the cleaned name on change, and nothing when it has not changed', () => {
    const one = penHook();
    const { el } = mount({ onCover() {}, pen: one.hook });
    const box = el.querySelector('input#w2-r12-pen-name');
    box.value = '  By Ada ';
    box.dispatchEvent(new Event('change'));
    expect(one.change).toHaveBeenCalledTimes(1);
    expect(one.change).toHaveBeenLastCalledWith('Ada');
    // Leaving the box again writes nothing.
    box.dispatchEvent(new Event('blur'));
    expect(one.change).toHaveBeenCalledTimes(1);
  });

  it('typing writes once the child pauses, not once per letter', async () => {
    vi.useFakeTimers();
    try {
      const one = penHook();
      const { el } = mount({ onCover() {}, pen: one.hook });
      const box = el.querySelector('input#w2-r12-pen-name');
      for (const value of ['A', 'Ad', 'Ada']) {
        box.value = value;
        box.dispatchEvent(new Event('input'));
      }
      expect(one.change).toHaveBeenCalledTimes(0);
      vi.advanceTimersByTime(600);
      expect(one.change).toHaveBeenCalledTimes(1);
      expect(one.change).toHaveBeenLastCalledWith('Ada');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a name typed and left in the box is written when the panel closes', () => {
    const one = penHook();
    const { el, panel } = mount({ onCover() {}, pen: one.hook });
    const box = el.querySelector('input#w2-r12-pen-name');
    box.value = 'Ada';
    box.dispatchEvent(new Event('input'));
    panel.destroy();
    expect(one.change).toHaveBeenCalledTimes(1);
    expect(one.kept()).toBe('Ada');
  });

  it('clearing the box writes "nothing shown" as an empty name', () => {
    const one = penHook('Ada');
    const { el } = mount({ onCover() {}, pen: one.hook });
    const box = el.querySelector('input#w2-r12-pen-name');
    box.value = '';
    box.dispatchEvent(new Event('change'));
    expect(one.change).toHaveBeenLastCalledWith('');
  });

  it('follows the comic after an Undo, but never over a name being typed', () => {
    let saved = 'Ada';
    const { el, panel } = mount({ onCover() {}, pen: { name: () => saved, change: () => true } });
    const box = el.querySelector('input#w2-r12-pen-name');
    saved = '';
    panel.update({ id: 'o1', type: 'caption', text: 'Space cats' });
    expect(box.value).toBe('');
    box.value = 'Bea';
    box.dispatchEvent(new Event('input'));
    saved = 'Ada';
    panel.update({ id: 'o1', type: 'caption', text: 'Space cats' });
    expect(box.value).toBe('Bea');
    panel.destroy();
  });

  it('Enter writes at once, without waiting', () => {
    const one = penHook();
    const { el } = mount({ onCover() {}, pen: one.hook });
    const box = el.querySelector('input#w2-r12-pen-name');
    box.value = 'Ada';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(one.change).toHaveBeenCalledTimes(1);
  });
});
