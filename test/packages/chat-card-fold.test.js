// @vitest-environment jsdom
/* global document, window, Event */
/**
 * A8: the "📌 Use the same chat for this comic" fold.
 *
 * The ✨ dialog keeps its answers but draws the whole form again on every chip,
 * pose and fill, so each drawing is a NEW <details>: an opened fold, and one
 * with a draft in it, has to come back open, or the box disappears under the
 * child's hands. The arrow in the fold's own words says which way it goes, and
 * WebKit draws no second triangle.
 *
 * The last describe drives the real ✨ dialog (the real card, not a fake), so
 * the re-render under test is the dialog's own render().
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  renderChatCard, ASK_TITLE, askTitle, ASK_ARROW_OPEN, ASK_ARROW_SHUT,
} from '../../src/packages/aipicture/chat/card.js';
import { Editor } from '../../src/core/editor.js';
import { registry } from '../../src/core/registry.js';
import { createComic } from '../../src/format/comic.js';
import { setup } from '../../src/packages/aipicture/index.js';

const model = (over = {}) => ({ saved: false, asking: false, message: null, draft: '', ...over });
const handlers = () => ({ onKeep: vi.fn(), onNotNow: vi.fn(), onNewChat: vi.fn(), onDraft: vi.fn() });

/** The browser's own act on a press of the summary: the fold turns over. */
function pressTheFold(fold) {
  fold.open = !fold.open;
  fold.dispatchEvent(new Event('toggle'));
}

/**
 * The ✨ dialog's own render(): the body is emptied and the card drawn again
 * from the model. Returns the new fold.
 */
function drewAgain(modelOver = {}) {
  const root = renderChatCard(model({ asking: true, ...modelOver }), handlers());
  document.body.append(root);
  return root.querySelector('details');
}

beforeEach(() => {
  // The dialog's own copy path: the ask card is only drawn after a copy, so the
  // clipboard must not throw. Nothing here opens a window.
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async () => {}) },
  });
  document.execCommand = vi.fn(() => true);
  vi.spyOn(window, 'open').mockImplementation(() => null);
});

afterEach(() => {
  const close = [...document.querySelectorAll('dialog.aipic-dialog button')]
    .find((b) => /Close/.test(b.textContent));
  if (close) close.click();
  vi.restoreAllMocks();
  while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
});

describe('the chat fold (card on its own)', () => {
  it('a draft is words the child can read: the fold opens itself', () => {
    const root = renderChatCard(model({ asking: true, draft: 'https://chatgpt.com/c/x' }), handlers());
    const fold = root.querySelector('details');
    expect(fold.open, 'a draft must not be hidden inside a shut fold').toBe(true);
    expect(fold.querySelector('summary').textContent).toBe(askTitle(true));
    expect(fold.querySelector('summary').textContent.endsWith(ASK_ARROW_OPEN)).toBe(true);
    expect(fold.querySelector('input[name=aipic-chat-link]').value).toBe('https://chatgpt.com/c/x');
  });

  it('nothing typed and nothing said: the fold starts shut, arrow ▸', () => {
    const fold = drewAgain();
    expect(fold.open).toBe(false);
    expect(fold.querySelector('summary').textContent).toBe(ASK_TITLE);
    expect(ASK_TITLE.endsWith(ASK_ARROW_SHUT)).toBe(true);
  });

  it('the arrow in the words turns ▸ / ▾ with the fold', () => {
    const fold = drewAgain();
    const summary = fold.querySelector('summary');
    pressTheFold(fold);
    expect(summary.textContent, 'an open fold says ▾').toBe(askTitle(true));
    expect(summary.textContent.endsWith(ASK_ARROW_OPEN)).toBe(true);
    pressTheFold(fold);
    expect(summary.textContent, 'and a shut one says ▸ again').toBe(ASK_TITLE);
  });

  it('the words still carry the same question, emoji and all', () => {
    expect(ASK_TITLE).toBe('📌 Use the same chat for this comic (optional) ▸');
    expect(askTitle(true)).toBe('📌 Use the same chat for this comic (optional) ▾');
  });

  it('the styles hide WebKit\'s own triangle beside the words', () => {
    // `display:block` hides the marker in Chromium only: iPad (WebKit) drew a
    // second arrow beside the ▸ in the words (review, A8).
    const css = readFileSync('src/ui/final3-U6.css', 'utf8');
    expect(css).toMatch(/\.aipic-chat summary::-webkit-details-marker\s*\{[^}]*display:\s*none/);
    expect(css).toMatch(/\.aipic-chat summary::marker\s*\{[^}]*content:\s*''/);
  });
});

describe('the chat fold through the ✨ dialog', () => {
  /** Open ✨, copy a request (so the next opening asks), close, and open again. */
  async function askForTheChat() {
    const editor = new Editor({ comic: createComic('Fold test') });
    setup(editor);
    registry.get('ai-picture').activate(editor);
    const dialog = () => document.querySelector('dialog.aipic-dialog');
    const press = (root, pattern) => {
      const found = [...root.querySelectorAll('button, a.aipic-btn')]
        .find((b) => pattern.test(b.textContent));
      expect(found, `a pressable "${pattern}"`).toBeTruthy();
      found.click();
    };
    press(dialog(), /A scene/);
    press(dialog(), /A place/);
    press(dialog(), /Copy and open ChatGPT/);
    press(dialog(), /Close/);
    registry.get('ai-picture').activate(editor);
    expect(dialog(), 'the dialog opens again').toBeTruthy();
    const card = dialog().querySelector('section[data-chat="asking"]');
    expect(card, 'the second opening asks about the chat').toBeTruthy();
    return { dialog, press, card, editor };
  }

  it('the fold the child opened stays open while the dialog draws itself again', async () => {
    const { dialog, press, card } = await askForTheChat();
    const first = card.querySelector('details');
    expect(first.open, 'it starts folded, as written').toBe(false);
    pressTheFold(first);
    expect(first.open).toBe(true);

    // A real press in the form: the dialog's own render() draws the card again.
    press(dialog(), /A scene/);
    const shorn = dialog().querySelector('section[data-chat="asking"] details');
    expect(shorn, 'the card is still there').toBeTruthy();
    expect(shorn, 'the fold does not shut under the child\'s hands').not.toBe(first);
    expect(shorn.open).toBe(true);
    expect(shorn.querySelector('summary').textContent.endsWith(ASK_ARROW_OPEN)).toBe(true);

    // And once more, from a chip on the next screen.
    press(dialog(), /A place/);
    press(dialog(), /Sunset/);
    const third = dialog().querySelector('section[data-chat="asking"] details');
    expect(third.open).toBe(true);
    expect(third.querySelector('summary').textContent.endsWith(ASK_ARROW_OPEN)).toBe(true);
  });

  it('what the child typed is still in the box after the dialog draws again', async () => {
    const { dialog, press, card } = await askForTheChat();
    pressTheFold(card.querySelector('details'));
    const box = card.querySelector('input[name=aipic-chat-link]');
    box.value = 'https://chatgpt.com/c/abc';
    box.dispatchEvent(new Event('input', { bubbles: true }));

    press(dialog(), /A scene/);
    const again = dialog().querySelector('section[data-chat="asking"] details');
    expect(again.open, 'a draft keeps the fold open by itself').toBe(true);
    expect(again.querySelector('input[name=aipic-chat-link]').value).toBe('https://chatgpt.com/c/abc');
  });

  it('a later opening of the dialog starts folded again', async () => {
    const { dialog, press, card, editor } = await askForTheChat();
    pressTheFold(card.querySelector('details'));
    expect(card.querySelector('details').open).toBe(true);

    // "Not now" takes the card away; the same comic asks again next opening.
    press(dialog(), /Not now/);
    expect(dialog().querySelector('section[data-chat="asking"]'), 'not now takes the card away').toBeNull();
    press(dialog(), /Close/);
    registry.get('ai-picture').activate(editor);

    const next = dialog().querySelector('section[data-chat="asking"] details');
    expect(next, 'the comic still has no chat: it asks again').toBeTruthy();
    expect(next.open, 'a new opening starts folded, as written').toBe(false);
    expect(next.querySelector('summary').textContent).toBe(ASK_TITLE);
  });
});
