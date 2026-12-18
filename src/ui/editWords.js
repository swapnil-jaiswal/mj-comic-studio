/**
 * The "Edit words" button (plan B4). Works for any selected object that has
 * a `text` field (bubbles, captions and sound effects), so text packages do
 * not each need their own editor.
 */
import { updateObject } from '../core/edits.js';
import { LIMITS } from '../format/comic.js';
// Importing this also starts the phone keyboard watcher (it also loads
// ui/mobile-dialogs.css), so every dialog is fitted, not only this one.
import { isPhoneOrTouch, revealField } from './keyboard.js';
// The top bar's fixed widths (piece F6): on the laptop the Edit words button
// always holds its place, and the Saved line keeps one room for all its words.
import './f5-F6.css';

/** Said on the disabled ✏️ Edit words button, so a child knows what to pick. */
const NO_WORDS_TITLE = 'Choose a bubble or caption first';
/** The laptop top bar's own width (app.css gives its buttons their tight look
 *  from this same line); below it there is no room to keep the button in view.
 *  A window 500 px tall or less is a phone to the app (ui/mobileShell.js
 *  phoneKind), whatever its width: the phone bar mirrors only `hidden`, so it
 *  keeps the old show-when-there-are-words way. */
const LAPTOP_TOP_BAR = '(min-width: 1200px) and (min-height: 500.02px)';

/**
 * Is the laptop's own top bar on screen? A phone (narrow or short) has its own
 * bar, and a narrower window keeps the old show-when-there-are-words way.
 * @returns {boolean}
 */
function hasLaptopTopBar() {
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia(LAPTOP_TOP_BAR).matches === true;
  } catch {
    return false;
  }
}

/**
 * @param {import('../core/editor.js').Editor} editor
 * @param {HTMLButtonElement} button
 * @param {HTMLDialogElement} dialog  contains a textarea and Save / Cancel buttons
 */
export function setupEditWords(editor, button, dialog) {
  const textarea = /** @type {HTMLTextAreaElement} */ (dialog.querySelector('textarea'));
  textarea.maxLength = LIMITS.maxTextLength;
  let targetId = null;

  const selectedText = () => {
    const ids = editor.selection;
    if (ids.length !== 1) return null;
    const object = editor.currentPage.objects.find((o) => o.id === ids[0]);
    return object && typeof object.text === 'string' ? object : null;
  };
  // On the laptop the button never leaves the top bar (piece F6): with nothing
  // to edit it stays in its place, greyed out, with a tooltip saying what to
  // pick first. Choosing something or saving then changes no button's place.
  // Everywhere else (a phone's own bar, or a window too narrow for the laptop's
  // row) the button keeps its old show-when-there-are-words way, and the phone
  // shell follows its `hidden` (ui/mobileShell.js).
  const refresh = () => {
    const chosen = Boolean(selectedText());
    if (!hasLaptopTopBar()) {
      button.hidden = !chosen;
      button.disabled = false;
      button.removeAttribute('title');
      return;
    }
    button.hidden = false;
    button.disabled = !chosen;
    if (chosen) button.removeAttribute('title');
    else button.title = NO_WORDS_TITLE;
  };
  editor.on('selection', refresh);
  editor.on('page', refresh);
  editor.on('change', refresh);
  refresh();
  // A laptop window made narrower (or a phone-sized window) changes the top
  // bar: the button must change the same way the bar does.
  window.addEventListener('resize', refresh);

  const open = () => {
    const object = selectedText();
    if (!object) return;
    targetId = object.id;
    textarea.value = object.text;
    dialog.returnValue = 'cancel'; // Escape must not reuse the last "save"
    dialog.showModal();
    textarea.focus();
    textarea.select();
    // On a phone the keyboard slides over the bottom of the page a moment
    // after the field takes the focus. keyboard.js keeps the dialog itself
    // above it; this keeps the field (and the caret) in view too.
    if (isPhoneOrTouch()) revealField(textarea);
  };
  button.addEventListener('click', open);

  dialog.addEventListener('close', () => {
    // Put the keyboard away again: a phone leaves it up after a dialog closes
    // unless the field is let go.
    if (isPhoneOrTouch()) textarea.blur();
    if (dialog.returnValue !== 'save' || !targetId) return;
    const object = editor.currentPage.objects.find((o) => o.id === targetId);
    if (object && object.text !== textarea.value) {
      editor.stack.sealLast();
      editor.stack.execute(updateObject(editor.comic, editor.currentPageId, targetId, { text: textarea.value }, 'edit words'));
      editor.stack.sealLast();
    }
    targetId = null;
  });

  // Double-clicking a text object also opens the editor.
  return { open };
}
