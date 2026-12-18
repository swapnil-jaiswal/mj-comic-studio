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
 * What the card's way back says: the page it returns to, by its number, so a
 * child always knows which page is behind the card ("◀ Back to page 3").
 * @param {number} page the last page, numbered from 1
 * @returns {string}
 */
export function backToPageWords(page) {
  return `◀ Back to page ${page}`;
}

/**
 * The words a card shows above its buttons, top to bottom: the heading, and
 * the credit line only when the comic has a pen name (never an empty "By").
 * @param {string} [penName]
 * @returns {{ heading: string, by: string }}
 */
export function endCardLines(penName) {
  return { heading: END_HEADING, by: signatureWords(penName) };
}

/**
 * One set of choices while The End card is up: the card holds the ways on
 * (Read again, Print, Make another episode), so the reading bar hides its own
 * copies of them — and "From the start", which "Read again" already does. The
 * bar keeps what the card does not do: Back, Panel by panel, Read to me, Full
 * screen and Close. Hidden, not greyed: a child sees one way on, and Tab never
 * lands on a put-away button.
 * @param {{ cardOpen?: boolean, onFirstPage?: boolean, hasMotion?: boolean }} [state]
 * @returns {{ next: boolean, start: boolean, print: boolean, episode: boolean,
 *   pause: boolean, replay: boolean }} true = the button is shown
 */
export function readingBarShown({ cardOpen = false, onFirstPage = false, hasMotion = false } = {}) {
  return {
    next: !cardOpen,
    start: !cardOpen && !onFirstPage,
    print: !cardOpen,
    episode: !cardOpen,
    pause: !cardOpen && hasMotion,
    replay: !cardOpen && hasMotion,
  };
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
