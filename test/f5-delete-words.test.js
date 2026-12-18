// @vitest-environment jsdom
/* global document -- this test runs in the jsdom environment */
/**
 * F5 (delete words): the "This thing" panel's Delete button says what it will
 * take away — "🗑️ Delete caption", "🗑️ Delete bubble", "🗑️ Delete picture",
 * … and "🗑️ Delete 3 things" for a group — following whatever is chosen.
 *
 * The bar is built with the real setup() on a real Editor with the real undo
 * stack, so the button is the one the child presses.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createComic, createObject, createPage } from '../src/format/comic.js';
import { Editor } from '../src/core/editor.js';
import { setup } from '../src/packages/objects/index.js';

/** @type {(() => void)[]} */
const running = [];

afterEach(() => {
  while (running.length) running.pop()();
  document.body.innerHTML = '';
});

/** The objects bar on a page holding `objects`. */
function make(objects) {
  const comic = createComic('Test');
  const page = createPage('story', '2');
  page.objects.push(...objects);
  comic.pages.push(page);
  const editor = new Editor({ comic });
  editor.setCurrentPage(page.id);
  running.push(setup(editor));
  return { editor, page };
}

/** The Delete button of the bar. */
function deleteButton() {
  const button = document.querySelector('.objects-bar > .objects-button[data-f5="delete"]');
  if (!button) throw new Error('no Delete button');
  return /** @type {HTMLButtonElement} */ (button);
}

/** One thing of each kind, named in the app's own plain words. */
const NAMED = [
  ['bubble', { text: 'Hi!', x: 10, y: 10, w: 200, h: 120 }, '🗑️ Delete bubble'],
  ['caption', { text: 'Later…', x: 10, y: 10, w: 220, h: 60 }, '🗑️ Delete caption'],
  ['sfx', { text: 'BOOM!', x: 10, y: 10, w: 200, h: 90 }, '🗑️ Delete sound'],
  ['image', { assetHash: 'abc123', x: 10, y: 10, w: 200, h: 120 }, '🗑️ Delete picture'],
  ['character', { characterId: 'cast_1', x: 10, y: 10, w: 160, h: 220 }, '🗑️ Delete character'],
  ['sticker', { assetRef: 'blocky-basic/star', x: 10, y: 10, w: 120, h: 120 }, '🗑️ Delete sticker'],
  ['drawing', { x: 10, y: 10, w: 200, h: 160 }, '🗑️ Delete drawing'],
  ['flipbook', { x: 10, y: 10, w: 200, h: 160 }, '🗑️ Delete cartoon'],
];

describe('the Delete button names what it deletes', () => {
  for (const [type, props, words] of NAMED) {
    it(`says "${words}" for one ${type}`, () => {
      const obj = createObject(type, props);
      const { editor } = make([obj]);
      editor.select([obj.id]);
      expect(deleteButton().textContent).toBe(words);
      // The id and class every bar button and test expects are kept.
      expect(deleteButton().className).toBe('objects-button');
    });
  }

  it('follows the chosen thing when the selection changes', () => {
    const caption = createObject('caption', { text: 'Hi', x: 10, y: 10, w: 200, h: 60 });
    const sticker = createObject('sticker', { assetRef: 'blocky-basic/star', x: 200, y: 200, w: 120, h: 120 });
    const { editor } = make([caption, sticker]);
    editor.select([caption.id]);
    expect(deleteButton().textContent).toBe('🗑️ Delete caption');
    editor.select([sticker.id]);
    expect(deleteButton().textContent).toBe('🗑️ Delete sticker');
  });

  it('counts a group: "🗑️ Delete 3 things", then takes the group away and Undo brings it back', () => {
    const caption = createObject('caption', { text: 'One', x: 10, y: 10, w: 200, h: 60 });
    const bubble = createObject('bubble', { text: 'Two', x: 10, y: 100, w: 200, h: 120 });
    const sticker = createObject('sticker', { assetRef: 'blocky-basic/star', x: 10, y: 250, w: 120, h: 120 });
    const { editor, page } = make([caption, bubble, sticker]);
    editor.select([caption.id, bubble.id, sticker.id]);
    const button = deleteButton();
    expect(button.textContent).toBe('🗑️ Delete 3 things');
    // The protected e2e checks find the button by "🗑️ Delete": its accessible
    // name is its own visible words, which begin with exactly those words.
    expect(button.getAttribute('aria-label')).toBeNull();

    button.click();
    expect(page.objects).toHaveLength(0);
    expect(editor.selection).toEqual([]);
    editor.stack.undo();
    expect(page.objects.map((o) => o.id)).toEqual([caption.id, bubble.id, sticker.id]);
  });

  it('counts two of the same kind as a group too', () => {
    const one = createObject('caption', { text: 'One', x: 10, y: 10, w: 200, h: 60 });
    const two = createObject('caption', { text: 'Two', x: 10, y: 100, w: 200, h: 60 });
    const { editor } = make([one, two]);
    editor.select([one.id, two.id]);
    expect(deleteButton().textContent).toBe('🗑️ Delete 2 things');
  });
});
