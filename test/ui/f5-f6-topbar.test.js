// @vitest-environment jsdom
/**
 * Piece F6: the laptop's top bar never moves.
 *
 * On the 1366 laptop ✏️ Edit words stays in the row at all times, greyed out
 * with a tooltip until something with words is chosen. A phone (with its own
 * top bar) or a window too narrow for the laptop's row keeps the old way, so
 * the button still shows and hides there as it always did.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { setupEditWords } from '../../src/ui/editWords.js';

const NO_WORDS = 'Choose a bubble or caption first';

/** A comic with one caption and one plain picture on the page. */
function fakeEditor(selected = []) {
  const caption = { id: 'c1', text: 'My rocket is ready' };
  const picture = { id: 'i1', type: 'image' };
  const handlers = new Map();
  const editor = {
    selection: selected,
    currentPageId: 'p1',
    currentPage: { id: 'p1', objects: [caption, picture] },
    comic: { pages: [{ id: 'p1', objects: [caption, picture] }] },
    on(name, fn) {
      if (!handlers.has(name)) handlers.set(name, []);
      handlers.get(name).push(fn);
      return () => {};
    },
    stack: { sealLast() {}, execute() {} },
    emit(name) {
      for (const fn of handlers.get(name) || []) fn();
    },
  };
  return editor;
}

/** The words button and its dialog, as index.html has them. */
function makeMarkup() {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'edit-words';
  button.hidden = true;
  const dialog = document.createElement('dialog');
  dialog.innerHTML = '<form method="dialog"><label>Words</label><textarea></textarea>'
    + '<div class="dialog-buttons"><button value="cancel">Cancel</button>'
    + '<button value="save">Save</button></div></form>';
  dialog.showModal = function showModal() { this.setAttribute('open', ''); };
  dialog.close = function close() { this.removeAttribute('open'); };
  document.body.append(button, dialog);
  return { button, dialog };
}

/** A window that answers the laptop top-bar query (min-width: 1200px). */
function lendMatchMedia(narrow) {
  window.matchMedia = (query) => ({ matches: !narrow.current && query.includes('min-width') });
}

describe('F6: the laptop top bar keeps its room', () => {
  /** @type {ReturnType<typeof makeMarkup>} */
  let markup;
  let narrow;

  afterEach(() => {
    markup.button.remove();
    markup.dialog.remove();
    delete window.matchMedia;
    narrow = null;
  });

  it('keeps Edit words in the bar, greyed with a tooltip until words are chosen', () => {
    narrow = { current: false };
    lendMatchMedia(narrow);
    markup = makeMarkup();
    const editor = fakeEditor([]);
    setupEditWords(editor, markup.button, markup.dialog);

    expect(markup.button.hidden).toBe(false);
    expect(markup.button.disabled).toBe(true);
    expect(markup.button.title).toBe(NO_WORDS);

    editor.selection = ['c1'];
    editor.emit('selection');
    expect(markup.button.hidden).toBe(false);
    expect(markup.button.disabled).toBe(false);
    expect(markup.button.hasAttribute('title')).toBe(false);

    // A picture has no words to edit: the button is greyed again, not gone.
    editor.selection = ['i1'];
    editor.emit('selection');
    expect(markup.button.hidden).toBe(false);
    expect(markup.button.disabled).toBe(true);
    expect(markup.button.title).toBe(NO_WORDS);

    // Nothing chosen at all.
    editor.selection = [];
    editor.emit('selection');
    expect(markup.button.hidden).toBe(false);
    expect(markup.button.disabled).toBe(true);
  });

  it('keeps the old hidden/show way in a wide but short window (a phone to the app)', () => {
    // A real reading of the query, at 1366 x 390: wide enough, too short.
    window.matchMedia = (query) => {
      const need = (re) => Number((query.match(re) || [0, 0])[1]);
      return { matches: 1366 >= need(/min-width:\s*([\d.]+)px/) && 390 >= need(/min-height:\s*([\d.]+)px/) };
    };
    markup = makeMarkup();
    setupEditWords(fakeEditor([]), markup.button, markup.dialog);
    expect(markup.button.hidden).toBe(true);
    expect(markup.button.disabled).toBe(false);
  });

  it('does not open the words dialog while nothing with words is chosen', () => {
    narrow = { current: false };
    lendMatchMedia(narrow);
    markup = makeMarkup();
    const editor = fakeEditor([]);
    const words = setupEditWords(editor, markup.button, markup.dialog);
    markup.button.click();
    expect(markup.dialog.hasAttribute('open')).toBe(false);
    expect(typeof words.open).toBe('function');
  });

  it('keeps the old hidden/show way on a phone or narrow window', () => {
    narrow = { current: true };
    lendMatchMedia(narrow);
    markup = makeMarkup();
    const editor = fakeEditor([]);
    setupEditWords(editor, markup.button, markup.dialog);

    expect(markup.button.hidden).toBe(true);
    expect(markup.button.disabled).toBe(false);
    expect(markup.button.hasAttribute('title')).toBe(false);

    editor.selection = ['c1'];
    editor.emit('selection');
    expect(markup.button.hidden).toBe(false);
    expect(markup.button.disabled).toBe(false);

    editor.selection = [];
    editor.emit('selection');
    expect(markup.button.hidden).toBe(true);
  });

  it('follows a window made narrow and wide again', () => {
    narrow = { current: false };
    lendMatchMedia(narrow);
    markup = makeMarkup();
    const editor = fakeEditor([]);
    setupEditWords(editor, markup.button, markup.dialog);
    expect(markup.button.hidden).toBe(false);
    expect(markup.button.disabled).toBe(true);

    narrow.current = true;
    window.dispatchEvent(new Event('resize'));
    expect(markup.button.hidden).toBe(true);
    expect(markup.button.disabled).toBe(false);

    narrow.current = false;
    window.dispatchEvent(new Event('resize'));
    expect(markup.button.hidden).toBe(false);
    expect(markup.button.disabled).toBe(true);
    expect(markup.button.title).toBe(NO_WORDS);
  });
});