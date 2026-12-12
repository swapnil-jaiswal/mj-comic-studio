/**
 * The End card, and the reader's two new buttons (plan C1, C27, C10).
 *
 * Plain data and one optional hook, so it can all be checked without a browser:
 * what the card says, which buttons it offers, and the pen name (C13) the cover
 * may keep inside this comic.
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

/** The most letters a pen name may have before it is cut short. */
export const MAX_PEN_NAME = 20;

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
 * The pen name this comic's cover asks to be signed with (plan C13), or '' when
 * there is none. This is the ONE optional hook the card reads it through: the
 * cover keeps the name inside this comic, so the card asks here and nowhere
 * else, and a comic without one shows no credit line at all.
 *
 * R12 owns where the name is stored. When that is reported, only the two lines
 * below change; nothing else in the reader has to know.
 * @param {object} [comic]
 * @returns {string}
 */
export function penNameOf(comic) {
  const own = comic && comic.penName;
  const cover = comic && comic.cover && comic.cover.penName;
  return String(own || cover || '');
}

/**
 * The card's one credit line: "By Robin", or nothing at all when the pen name
 * is empty. A long name is cut short, so the line always fits the card.
 * @param {string} [name]
 * @returns {string}
 */
export function signatureWords(name) {
  const clean = String(name === undefined || name === null ? '' : name).replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= MAX_PEN_NAME) return `By ${clean}`;
  return `By ${clean.slice(0, MAX_PEN_NAME - 1).trimEnd()}…`;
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
