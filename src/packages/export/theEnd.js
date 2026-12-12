/**
 * The End card, and the reader's two new buttons (plan C1, C27, C10).
 *
 * Plain data, so it can all be checked without a browser: what the card says and
 * which buttons it offers.
 *
 * Every button on the card runs an action the app already has — Read again is
 * the reader's own first page, Print is the reader's own sheet of pictures,
 * Save PDF is the rail's 📄 tile and Make another episode is the reader's own —
 * so the card holds no copy of any of them.
 */

/** What the card says at the top. */
export const END_HEADING = '🎉 The End';

/** What the reader's Next button says on the last page, nothing left to show. */
export const END_WORDS = 'The end ▶';

/** What the button that goes back to the first page says. */
export const START_WORDS = '⏮ From the start';

/** What the full screen button says. */
export const FULLSCREEN_WORDS = '⛶ Full screen';

/**
 * The buttons the card offers, top to bottom. `id` is what the reader acts on,
 * and `kind` picks one of the app's own button styles — the card adds no style
 * of its own.
 * @param {{ phone?: boolean }} [options] a phone has no printer to send a comic to
 * @returns {{ id: string, label: string, kind: 'big' | 'pill' }[]}
 */
export function endCardActions({ phone = false } = {}) {
  return [
    { id: 'again', label: '🔁 Read again', kind: 'big' },
    // The same rule the reader's own bar already follows: no Print on a phone.
    ...(phone ? [] : [{ id: 'print', label: '🖨️ Print', kind: 'pill' }]),
    { id: 'pdf', label: '📄 Save PDF', kind: 'pill' },
    { id: 'episode', label: '✨ Make another episode', kind: 'pill' },
  ];
}

/**
 * The card's one credit line: "By Robin", or nothing at all without a pen name.
 * The name is already one short line (captions/fancy/pen.js).
 * @param {string} [name]
 * @returns {string}
 */
export function signatureWords(name) {
  return name ? `By ${name}` : '';
}

/**
 * Can this browser put the reader in full screen (plan C10)? A phone's browser
 * cannot, and it gets no button at all rather than one that does nothing.
 * @param {Document} [doc]
 * @returns {boolean}
 */
export function fullscreenPossible(doc = globalThis.document) {
  if (!doc || doc.fullscreenEnabled !== true) return false;
  const root = doc.documentElement;
  return !!root && typeof root.requestFullscreen === 'function';
}
