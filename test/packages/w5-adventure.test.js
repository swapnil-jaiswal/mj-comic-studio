// @vitest-environment jsdom
/* global document, window -- this test runs in the jsdom environment */
/**
 * W5 (Fable N5, Astra N3): the 4-page adventure's hero choices are picture
 * cards (a picture with the name under it, in a four-column grid, a tick on
 * the chosen one), and while the adventure is open the sentence at the top
 * says "Pick a hero and a place" and the toggle back says "◀ Back to my
 * panels" without losing the typed panels.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Editor } from '../../src/core/editor.js';
import { registry } from '../../src/core/registry.js';
import { createComic } from '../../src/format/comic.js';
import { setup } from '../../src/packages/storyboard/index.js';

/** The storyboard dialog. */
function dialog() {
  return document.querySelector('dialog.storyboard-dialog');
}

/** The adventure's button in the title row. */
function kitToggle() {
  return [...dialog().querySelectorAll('button')]
    .find((one) => one.classList.contains('storyboard-kit-toggle'));
}

/** The row whose label starts with `word`. @param {string} word */
function row(word) {
  return [...dialog().querySelectorAll('.storyboard-count')]
    .find((one) => (one.querySelector('.storyboard-count-label') || {}).textContent?.startsWith(word));
}

/** The adventure's make button (now in the footer). */
function makeKit() {
  return [...dialog().querySelectorAll('button')]
    .find((one) => one.textContent === '✅ Make my 4 pages');
}

describe('the 4-page adventure: picture-card heroes and adventure words (W5)', () => {
  /** @type {null | (() => void)} */
  let cleanUp = null;
  /** @type {Editor} */
  let editor = null;

  beforeEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
    window.localStorage.clear();
    editor = new Editor({ comic: createComic() });
    cleanUp = setup(editor);
    registry.get('storyboard').activate(editor);
  });

  afterEach(() => {
    if (cleanUp) cleanUp();
    cleanUp = null;
  });

  it('changes the hint and the toggle back in adventure mode, and keeps the draft', () => {
    const box = dialog();
    const hint = box.querySelector('.storyboard-hint');
    const field = box.querySelector('.storyboard-field');
    expect(hint.textContent).toBe('Type what happens in each panel. The app draws the pages, bubbles and people.');
    expect(kitToggle().textContent).toBe('📖 4-page adventure');
    field.value = 'Robo finds a map';
    field.dispatchEvent(new window.Event('input'));

    kitToggle().click();
    expect(hint.textContent).toBe('Pick a hero and a place');
    expect(kitToggle().textContent).toBe('◀ Back to my panels');
    expect(kitToggle().getAttribute('aria-expanded')).toBe('true');
    expect(box.classList.contains('storyboard-kit-open')).toBe(true);
    // The typed panel is hidden, not thrown away.
    expect(field.value).toBe('Robo finds a map');

    kitToggle().click();
    expect(hint.textContent).toBe('Type what happens in each panel. The app draws the pages, bubbles and people.');
    expect(kitToggle().textContent).toBe('📖 4-page adventure');
    expect(kitToggle().getAttribute('aria-expanded')).toBe('false');
    expect(box.classList.contains('storyboard-kit-open')).toBe(false);
    expect(field.value).toBe('Robo finds a map');
    expect(box.querySelector('.storyboard-summary').textContent).toBe('1 panel → 1 page');
  });

  it('draws the hero choices as cards: picture first, name under it, tick on the chosen one', () => {
    kitToggle().click();
    const heroes = row('🦸');
    expect(heroes.classList.contains('storyboard-heroes')).toBe(true);
    const cards = heroes.querySelectorAll('.storyboard-pick');
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      const picture = card.querySelector('.storyboard-pick-picture');
      const name = card.querySelector('.storyboard-pick-name');
      const tick = card.querySelector('.storyboard-pick-tick');
      expect(picture).toBeTruthy();
      expect(picture.getAttribute('alt')).toBe('');
      expect(name).toBeTruthy();
      expect(tick).toBeTruthy();
      // The name comes after the picture in the button, so it draws under it
      // in the card's column layout.
      expect(picture.compareDocumentPosition(name) & window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(tick.getAttribute('aria-hidden')).toBe('true');
      expect(tick.textContent).toBe('✓');
    }
    expect(cards[0].getAttribute('aria-pressed')).toBe('false');
    cards[0].click();
    const after = row('🦸').querySelectorAll('.storyboard-pick');
    expect(after[0].getAttribute('aria-pressed')).toBe('true');
    expect(after[1].getAttribute('aria-pressed')).toBe('false');
    // The place row stays a row of chips, not hero cards.
    expect(row('🏞️').classList.contains('storyboard-heroes')).toBe(false);
  });

  it('keeps "✅ Make my 4 pages" in the footer only while the adventure is open', () => {
    const make = makeKit();
    expect(make.parentElement.classList.contains('storyboard-foot')).toBe(true);
    expect(make.style.display).toBe('none');
    kitToggle().click();
    expect(make.style.display).toBe('');
    kitToggle().click();
    expect(make.style.display).toBe('none');
  });
});
