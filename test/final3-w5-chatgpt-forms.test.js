// @vitest-environment jsdom
/* global document, localStorage -- this test runs in the jsdom environment */
/**
 * The wave-1 fixes of piece W5, at the dialog a child really has open.
 *
 *   B3  "📋 Copy and open ChatGPT" is the first thing in the form's button row
 *       and the one filled button in the dialog, in every ChatGPT form —
 *       drawn in the reader's own yellow ("Next ▶"), so no colour is invented.
 *       The ⭐ sticker step still moves on to "Bring in my sticker".
 *   B4  "Forget my saved character details" asks first, in the app's own
 *       two-button step ("Keep them" first and focused, Esc = Keep them), and
 *       only then does the star and the character requests go.
 *   A11 A ⭐ row that is built but never put in the page leaves no watcher
 *       behind (it stops looking after the frame it is built in).
 *
 * Every check goes through the dialog the child presses, never through a
 * helper called on its own: the two dialogs are opened with the tool and the
 * card a child presses.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AssetStore } from '../src/core/assets.js';
import { Editor } from '../src/core/editor.js';
import { registry } from '../src/core/registry.js';
import { createComic } from '../src/format/comic.js';
import { setup } from '../src/packages/aipicture/index.js';
// charStart.js is in this piece's file list; the ⭐ row is its whole business.
import { buildStartRow, FORGET_ASK, KEEP_WORDS, FORGET_WORDS } from '../src/packages/aipicture/charStart.js';

const STAR_KEY = 'comic-studio:ai-character-star';

let editor;
let cleanUp;

beforeEach(async () => {
  localStorage.clear();
  editor = new Editor({ comic: createComic('W5'), assets: await AssetStore.open() });
  cleanUp = setup(editor);
});

afterEach(() => {
  if (cleanUp) cleanUp();
  cleanUp = null;
  while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
  while (document.head.firstChild) document.head.removeChild(document.head.firstChild);
  localStorage.clear();
});

const dialog = () => document.querySelector('dialog.aipic-dialog');
const cards = () => [...dialog().querySelectorAll('.aipic-card')];
const card = (words) => cards().find((b) => new RegExp(words).test(b.textContent));
const buttonWith = (words, root) => [...(root || dialog()).querySelectorAll('button')]
  .find((b) => b.textContent.includes(words));
const linkWith = (words) => [...dialog().querySelectorAll('a')]
  .find((a) => a.textContent.includes(words));
/** The two-button question a press of Forget opens. */
const confirmDialog = () => [...document.querySelectorAll('dialog.words-dialog')]
  .find((d) => d.getAttribute('aria-label') === 'Forget my saved character details');

/** Open ✨ Make with ChatGPT and walk to one of its forms. */
function openForm(which) {
  registry.get('ai-picture').activate(editor);
  if (which === 'place' || which === 'panel') {
    card('A scene').click();
    buttonWith(which === 'place' ? '🏞️ A place' : '🎬 A whole panel').click();
    return;
  }
  if (which === 'character') card('A character').click();
  else if (which === 'object') card('An object').click();
  else card('A sticker').click();
}

/** Every form of the dialog, in the words of its own pick cards. */
const FORMS = ['place', 'panel', 'character', 'object', 'sticker'];

/** The controls a child can press in the dialog's pinned footer, in order. */
const footerControls = () => [...dialog().querySelector('.aipic-foot').querySelectorAll('a, button')];

describe('B3: the copy link is the one filled button, in every ChatGPT form', () => {
  for (const form of FORMS) {
    it(`${form}: the copy is first in its row and the only filled button`, () => {
      openForm(form);
      const copy = linkWith('Copy and open ChatGPT');
      expect(copy, 'the copy link is missing').toBeTruthy();
      // First: nothing else in the footer comes before it.
      expect(footerControls()[0]).toBe(copy);
      // Filled: the reader's own yellow button (plan B3), not a new colour.
      expect(copy.classList.contains('aipic-copy')).toBe(true);
      // The only one: nothing else in this dialog carries that fill.
      expect([...dialog().querySelectorAll('.aipic-copy')]).toEqual([copy]);
      // The old green "primary" is gone with it, so no form shows two fills.
      expect([...dialog().querySelectorAll('.aipic-done')]).toHaveLength(0);
    });
  }

  it('⭐ the sticker step still moves on to "Bring in my sticker"', () => {
    document.execCommand = () => true;
    openForm('sticker');
    const copy = linkWith('Copy and open ChatGPT');
    // The words are a real link in a new tab; this test is about what follows.
    copy.addEventListener('click', (e) => e.preventDefault());
    copy.click();
    const bring = buttonWith('⭐ Bring in my sticker');
    expect(bring).toBeTruthy();
    // Step 3 is the step the child is on, marked as the 1-2-3 marks it...
    expect(bring.getAttribute('aria-current')).toBe('step');
    const steps = [...dialog().querySelectorAll('.aipic-sticker-steps li')];
    expect(steps[2].getAttribute('aria-current')).toBe('step');
    // ...and the copy keeps the dialog's one fill, so there are never two.
    expect([...dialog().querySelectorAll('.aipic-copy')]).toEqual([copy]);
    expect(dialog().open).toBe(true);
  });
});

describe('B4: Forget asks first', () => {
  /** A saved ⭐ character, made the way a child makes one. */
  function keepACharacter() {
    openForm('character');
    const who = [...dialog().querySelectorAll('input')].find((i) => i.type === 'text');
    who.value = 'a robot';
    who.dispatchEvent(new Event('input', { bubbles: true }));
    buttonWith('⭐ Remember this character').click();
    expect(localStorage.getItem(STAR_KEY)).not.toBe(null);
  }

  it('opens the app\'s two-button step, with the safe answer first and focused', () => {
    keepACharacter();
    buttonWith('Forget my saved character details').click();
    const ask = confirmDialog();
    expect(ask, 'no question was asked').toBeTruthy();
    expect(ask.textContent).toContain(FORGET_ASK);
    const buttons = [...ask.querySelectorAll('.dialog-buttons button')];
    expect(buttons.map((b) => b.textContent)).toEqual([KEEP_WORDS, FORGET_WORDS]);
    expect(document.activeElement).toBe(buttons[0]);
    // It is a question over the form, not a replacement for it.
    expect(dialog().open).toBe(true);
    // Nothing has gone yet: the question is asked before anything is wiped.
    expect(localStorage.getItem(STAR_KEY)).not.toBe(null);
  });

  it('"Keep them" keeps the ⭐ character and every request', () => {
    keepACharacter();
    buttonWith('Forget my saved character details').click();
    const ask = confirmDialog();
    buttonWith(KEEP_WORDS, ask).click();
    expect(confirmDialog()).toBeUndefined();
    expect(localStorage.getItem(STAR_KEY)).not.toBe(null);
  });

  it('Esc answers "Keep them": the star is still there', () => {
    keepACharacter();
    buttonWith('Forget my saved character details').click();
    const ask = confirmDialog();
    // A browser closes a dialog on Esc with the answer it opened with.
    ask.dispatchEvent(new Event('cancel'));
    ask.close ? ask.close() : ask.dispatchEvent(new Event('close'));
    expect(confirmDialog()).toBeUndefined();
    expect(localStorage.getItem(STAR_KEY)).not.toBe(null);
  });

  it('"Forget them" is the only thing that forgets', async () => {
    keepACharacter();
    buttonWith('Forget my saved character details').click();
    const ask = confirmDialog();
    buttonWith(FORGET_WORDS, ask).click();
    // The wipe runs after the answer, so it is not done in the click itself.
    await Promise.resolve();
    expect(confirmDialog()).toBeUndefined();
    expect(localStorage.getItem(STAR_KEY)).toBe(null);
    // And the row offers it no longer.
    expect(buttonWith('⭐ Use my remembered one').hidden).toBe(true);
  });
});

describe('A11: a ⭐ row that is never put in the page stops watching', () => {
  it('leaves no watcher behind when the row is never attached', async () => {
    const Real = globalThis.MutationObserver;
    const made = [];
    /** A MutationObserver that says when it was disconnected. */
    class Watched extends Real {
      constructor(callback) {
        super(callback);
        this.disconnected = false;
        made.push(this);
      }

      disconnect() {
        this.disconnected = true;
        super.disconnect();
      }
    }
    globalThis.MutationObserver = Watched;
    try {
      const row = buildStartRow({
        doc: document,
        storage: localStorage,
        comicId: 'never',
        getForm: () => ({ who: '' }),
        setForm: () => {},
        onFilled: () => {},
      });
      expect(made, 'no watcher was made at all').toHaveLength(1);
      expect(made[0].disconnected, 'it stops watching before the page is drawn').toBe(false);
      // A row that is never put in the page is given one frame, and no more.
      await new Promise((resolve) => {
        requestAnimationFrame(() => setTimeout(resolve, 0));
      });
      expect(made[0].disconnected, 'the watcher outlives a row that never arrives').toBe(true);
      expect(row.element.isConnected).toBe(false);
    } finally {
      globalThis.MutationObserver = Real;
    }
  });
});
