// @vitest-environment jsdom
/* global document -- this test runs in the jsdom environment */
/**
 * W4 (P6): the four choices of "✨ Make with ChatGPT" are a 2 x 2 grid of equal
 * cards, and the two choices a child mixes up (an object and a sticker) say in
 * plain words what each one is for. The dialog must still fit the laptop's
 * 768 px. Opened the way the child opens it: the tool's own entry in the
 * registry, drawing its real dialog and its real stylesheet into the page.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Editor } from '../../src/core/editor.js';
import { registry } from '../../src/core/registry.js';
import { createComic } from '../../src/format/comic.js';
import { setup } from '../../src/packages/aipicture/index.js';

/** Open the dialog on its pick step, as the tool rail does. */
function openDialog() {
  const editor = new Editor({ comic: createComic('Cards test') });
  const cleanUp = setup(editor);
  registry.get('ai-picture').activate(editor);
  return cleanUp;
}

/** The dialog's Close button, as the child presses it. */
function closeButton() {
  const dialog = document.querySelector('dialog.aipic-dialog');
  return dialog ? [...dialog.querySelectorAll('button')].find((b) => /Close/.test(b.textContent)) : null;
}

let cleanUp = null;

beforeEach(() => {
  cleanUp = openDialog();
});

afterEach(() => {
  const close = closeButton();
  if (close) close.click();
  if (cleanUp) cleanUp();
  cleanUp = null;
  while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
  while (document.head.firstChild) document.head.removeChild(document.head.firstChild);
});

describe('W4: the four choices of Make with ChatGPT', () => {
  it('shows four cards in one 2 x 2 grid, with the same titles as before', () => {
    const cards = [...document.querySelectorAll('.aipic-cards .aipic-card')];
    expect(cards).toHaveLength(4);
    const labels = cards.map((c) => c.querySelector('.aipic-card-label').textContent);
    expect(labels).toEqual(['A scene', 'A character', 'An object', 'A sticker']);
  });

  it('tells the object and the sticker apart in words a child can read', () => {
    const cards = [...document.querySelectorAll('.aipic-cards .aipic-card')];
    const object = cards.find((c) => c.querySelector('.aipic-card-label').textContent === 'An object');
    const sticker = cards.find((c) => c.querySelector('.aipic-card-label').textContent === 'A sticker');
    // The old titles stay at the front of the words a protected test reads.
    expect(object.textContent).toContain('An object');
    expect(object.querySelector('.aipic-card-sub').textContent)
      .toBe('something big in the scene, like a cave, a house or a tree');
    expect(sticker.textContent).toContain('A sticker');
    expect(sticker.querySelector('.aipic-card-sub').textContent)
      .toBe('a small thing to stick on top, like a star or a badge');
  });

  it('lays the cards out as a two-column grid that stacks on a narrow phone', () => {
    const css = [...document.head.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    const rules = css.replace(/\s+/g, ' ');
    expect(rules).toContain('.aipic-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 1fr;');
    expect(rules).toContain('@media (max-width: 600px) { .aipic-cards { grid-template-columns: minmax(0, 1fr);');
  });

  it('still opens the object form when the An object card is pressed', () => {
    const cards = [...document.querySelectorAll('.aipic-cards .aipic-card')];
    cards.find((c) => c.querySelector('.aipic-card-label').textContent === 'An object').click();
    const dialog = document.querySelector('dialog.aipic-dialog');
    const question = [...dialog.querySelectorAll('.aipic-question')].map((q) => q.textContent);
    expect(question).toContain('📦 An object');
    expect(dialog.querySelector('textarea.aipic-words')).toBeTruthy();
  });
});
