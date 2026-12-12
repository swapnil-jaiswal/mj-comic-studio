/**
 * The "keep this ChatGPT chat" card inside the ✨ dialog (owner: K3).
 * DOM only, no state: the dialog (K4) re-renders it from its model.
 * Existing dialog classes only; no new colours, borders, shadows or CSS except
 * the one folded line in src/ui/final3-U6.css.
 * No text ever goes through innerHTML.
 *
 * Root <section class="aipic-chat" data-chat="asking"|"saved">.
 * saved (wins over asking):
 *   <p class="aipic-tip">SAVED_LINE</p>  <button class="aipic-btn">NEW_CHAT_LABEL</button>
 *   <p class="aipic-message" role="alert">model.message</p>   (only when model.message)
 * asking: one pressable line (a <details>), so the question takes one row of the
 * form and not the screen the child needs for Pose and Style. It starts folded
 * and opens on a press; a refused paste is never hidden, so it opens itself
 * whenever there is a model.message to read. Once opened it stays open through
 * the dialog's later renders, and so does a draft (A8: the dialog draws the whole
 * form again on every chip, pose and fill). The arrow in the words is the fold's
 * own, ASK_ARROW_SHUT or ASK_ARROW_OPEN, because WebKit draws a triangle of its
 * own beside them.
 *   <details class="aipic-chatfold"[ open]>
 *     <summary class="aipic-question">askTitle(open)</summary>
 *     <ol class="aipic-steps"> one <li> per ASK_STEPS line </ol>
 *     <input type="text" class="aipic-text" name="aipic-chat-link" aria-label=PASTE_LABEL
 *            inputmode="url" autocomplete="off" spellcheck=false> (value = model.draft)
 *     <p class="aipic-message" role="alert">model.message</p>   (only when model.message)
 *     <div class="aipic-actions"> <button>KEEP_LABEL</button> <button>NOT_NOW_LABEL</button> </div>
 *     <p class="aipic-tip">PROJECT_HELP</p>
 *   </details>
 * Enter in the box = KEEP (onKeep with the box's current value).
 * neither: returns null.
 */

/** The arrow in the fold's own words: shut, and open. */
export const ASK_ARROW_SHUT = '▸';
export const ASK_ARROW_OPEN = '▾';
export const ASK_TITLE = `📌 Use the same chat for this comic (optional) ${ASK_ARROW_SHUT}`;

/**
 * The question's words with the arrow the fold is showing: the words carry it,
 * so it says which way the press goes and two arrows are never drawn (A8).
 * @param {boolean} open
 * @returns {string}
 */
export function askTitle(open) {
  return open ? `${ASK_TITLE.slice(0, -ASK_ARROW_SHUT.length)}${ASK_ARROW_OPEN}` : ASK_TITLE;
}

// The <ol> already numbers these; a 1️⃣/2️⃣ in the text numbered them twice.
export const ASK_STEPS = Object.freeze([
  'In ChatGPT, after you send, copy the address at the top (click it, Ctrl+C).',
  'Come back and paste it here.',
]);
export const PASTE_LABEL = 'The ChatGPT chat link';
export const KEEP_LABEL = '📌 Keep this chat';
export const NOT_NOW_LABEL = 'Not now';
export const SAVED_LINE = '💬 This comic has its own ChatGPT chat ✓';
export const NEW_CHAT_LABEL = '🆕 New chat';
export const PROJECT_HELP = 'Grown-ups: a ChatGPT Project link works too.';
/** The continue box's tip when the comic has a chat (replaces STAY_TIP). */
export const SAVED_CHAT_TIP = "Your comic's ChatGPT chat opens by itself, so it remembers the last picture.";

/**
 * @typedef {object} ChatCardModel
 * @property {boolean} saved     the comic has its own chat
 * @property {boolean} asking    show the paste card
 * @property {string | null} message  WRONG_LINK after a wrong paste, else null
 * @property {string} draft      what is in the paste box
 */
/**
 * @typedef {object} ChatCardHandlers
 * @property {(text: string) => void} onKeep
 * @property {() => void} onNotNow
 * @property {() => void} onNewChat
 * @property {(text: string) => void} [onDraft]  every input event
 */

/**
 * A short way to make an element. No text ever goes through innerHTML.
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @param {string} label
 * @param {() => void} onClick
 * @returns {HTMLButtonElement}
 */
function button(label, onClick) {
  const b = /** @type {HTMLButtonElement} */ (el('button', 'aipic-btn', label));
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/**
 * Whether the child has the fold open. The dialog keeps its answers, but it
 * draws the card again from the model on every chip, pose and fill, and each
 * drawing is a new <details>: so this one fact has to live here, beside the
 * words, or the fold shuts under the child's hands (A8).
 */
let foldOpen = false;

/**
 * Is this drawing part of a dialog that is already on the page? Every render
 * inside a live dialog is the same opening of it; a drawing with no dialog on
 * the page is the first one of a new opening, where the fold starts folded.
 * @returns {boolean}
 */
function insideOpenDialog() {
  return Boolean(document.querySelector('dialog.aipic-dialog'));
}

/**
 * Build the card, detached from the document.
 * @param {ChatCardModel} model
 * @param {ChatCardHandlers} handlers
 * @returns {HTMLElement | null}
 */
export function renderChatCard(model, handlers) {
  if (model.saved) {
    foldOpen = false; // no question here: the next one starts folded
    const card = /** @type {HTMLElement} */ (el('section', 'aipic-chat'));
    card.dataset.chat = 'saved';
    card.append(el('p', 'aipic-tip', SAVED_LINE));
    card.append(button(NEW_CHAT_LABEL, () => handlers.onNewChat()));
    // A refused press (the comic is full) still gets its one sentence here.
    if (model.message) {
      const message = el('p', 'aipic-message', model.message);
      message.setAttribute('role', 'alert');
      card.append(message);
    }
    return card;
  }
  if (!model.asking) return null;

  const card = /** @type {HTMLElement} */ (el('section', 'aipic-chat'));
  card.dataset.chat = 'asking';

  // One pressable line for the whole question: the folded card keeps the form
  // short enough for Pose and Style to be on the screen. A refused paste has a
  // sentence to read, so the fold opens itself rather than hiding it; a draft is
  // words the child typed in this fold; a fold they opened stays open while the
  // dialog draws itself again (A8).
  if (!insideOpenDialog()) foldOpen = false; // a new opening of the dialog
  const open = Boolean(model.message || model.draft) || foldOpen;
  foldOpen = open;
  const fold = /** @type {HTMLDetailsElement} */ (el('details', 'aipic-chatfold'));
  fold.open = open;
  const summary = el('summary', 'aipic-question', askTitle(open));
  // The words' arrow follows the fold, whether the browser's own toggle or the
  // panel's next render is what changes it.
  fold.addEventListener('toggle', () => {
    foldOpen = fold.open;
    summary.textContent = askTitle(fold.open);
  });
  fold.append(summary);
  card.append(fold);

  const steps = /** @type {HTMLOListElement} */ (el('ol', 'aipic-steps'));
  for (const line of ASK_STEPS) steps.append(el('li', '', line));
  fold.append(steps);

  const box = /** @type {HTMLInputElement} */ (el('input', 'aipic-text'));
  box.type = 'text';
  box.name = 'aipic-chat-link';
  box.setAttribute('aria-label', PASTE_LABEL);
  box.inputMode = 'url';
  box.autocomplete = 'off';
  box.spellcheck = false;
  box.value = model.draft;
  box.addEventListener('input', () => {
    if (handlers.onDraft) handlers.onDraft(box.value);
  });
  box.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    handlers.onKeep(box.value);
  });
  fold.append(box);

  if (model.message) {
    const message = el('p', 'aipic-message', model.message);
    message.setAttribute('role', 'alert');
    fold.append(message);
  }

  const actions = /** @type {HTMLElement} */ (el('div', 'aipic-actions'));
  actions.append(
    button(KEEP_LABEL, () => handlers.onKeep(box.value)),
    button(NOT_NOW_LABEL, () => handlers.onNotNow()),
  );
  fold.append(actions);

  fold.append(el('p', 'aipic-tip', PROJECT_HELP));
  return card;
}
