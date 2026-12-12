/**
 * The F1 helpers the object bar needs, next to ops.js (owner A2).
 *
 * A character turns like a sticker, but with its own, smaller limit: 30 degree
 * steps, 45 degrees (two presses: 0, 30, 45) each way, against a sticker's 60
 * (30, 60). The turn is a paper-cutout tilt, so `turnY` and `tipX` are absent
 * when the character is flat - the same rule ops.js keeps for stickers, so an
 * untouched character saves exactly as it did.
 *
 * Everything here is plain data in, plain data out (docs/FORMAT.md), so it can
 * be unit-tested in Node. A locked object answers null (and canTurn false)
 * everywhere: a locked character never changes.
 *
 * The format-side twin of turnLimitFor lives in src/format/motion.js; this
 * module keeps its own copy so the object bar works even before that module is
 * loaded (it never imports the format's stub).
 */
import { STICKER_TURN_LIMIT } from '../../format/comic.js';

/** The hint line above the Turn pad's arrows for characters (exact words). */
export const CHARACTER_TURN_HINT = 'Tilt the cutout';
export const LIE_DOWN_LABEL = 'Lie down';
/** The way back out of the pad: "Flat again" sounded like "Lie down". */
export const FLAT_LABEL = '↩️ Back to normal';
/** The name of each row of the pad: what it moves, and which way. */
export const TURN_ROW_LABELS = Object.freeze({ turnY: 'Turn left / right', tipX: 'Tip up / down' });

/**
 * How far an object is turned, in the child's words: the pad shows one of
 * these instead of the number of degrees (the number stays in the title and
 * the aria-label of the button and of the angle itself).
 *
 *   0 "straight", 30 "a bit", 45 "a lot", 60 and over "side-on"
 *
 * A press is 30 degrees, so those are the stops: a character reaches 30 then
 * 45 ("a bit", "a lot"), a sticker 30 then 60 ("a bit", "side-on"). Direction
 * is the arrow's business, so the word is about how far, not which way.
 *
 * @param {number} degrees
 * @returns {string}
 */
export function turnWords(degrees) {
  const turned = Math.abs(Math.round(Number(degrees) || 0));
  if (turned === 0) return 'straight';
  if (turned < 37.5) return 'a bit';
  if (turned < 52.5) return 'a lot';
  return 'side-on';
}

/**
 * How much one press of Turn or Tip changes a character, in degrees (B1). The
 * object bar's turnPatch uses the sticker's step for both kinds, which is this
 * same 30.
 */
export const CHARACTER_TURN_STEP = 30;
/** How far a character may turn with turnY/tipX, in degrees. */
export const CHARACTER_TURN_LIMIT = 45;

/** The object types that may turn with turnY/tipX. */
const TURN_TYPES = new Set(['sticker', 'character']);

/**
 * How far an object of this type may turn with turnY/tipX: 60 for a sticker,
 * 45 for a character (F1), 0 for every other type.
 * @param {string} type
 * @returns {number}
 */
export function turnLimitFor(type) {
  if (type === 'character') return CHARACTER_TURN_LIMIT;
  if (type === 'sticker') return STICKER_TURN_LIMIT;
  return 0;
}

/**
 * @param {object} object
 * @returns {boolean} true for an unlocked sticker or character
 */
export function canTurn(object) {
  if (!object || typeof object !== 'object') return false;
  if (object.locked) return false;
  return TURN_TYPES.has(object.type);
}

/**
 * "Flat again": takes turnY and tipX off ({ turnY: undefined, tipX: undefined }),
 * or null when already flat or locked. Never writes 0.
 * @param {object} object
 * @returns {object | null}
 */
export function flatPatch(object) {
  if (!canTurn(object)) return null;
  const turned = (Number(object.turnY) || 0) !== 0 || (Number(object.tipX) || 0) !== 0;
  if (!turned) return null;
  return { turnY: undefined, tipX: undefined };
}

/**
 * "Lie down" (characters only): a quarter turn in the page plane. rotation
 * becomes 90 when it is not 90, else 0. null for a non-character or a locked one.
 * The box (x, y, w, h) is never changed.
 * @param {object} object
 * @returns {object | null}
 */
export function lieDownPatch(object) {
  if (!canTurn(object) || object.type !== 'character') return null;
  return { rotation: Number(object.rotation) === 90 ? 0 : 90 };
}
