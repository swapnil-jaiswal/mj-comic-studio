/**
 * The drawn footprint of a character, for the object bar's Bigger / Smaller.
 *
 * A character's saved box is not always what the child sees: a block-world or
 * modern figure has empty rows above its head (and, for block-world, a little
 * below its feet), and a character can be tipped, turned, mirrored or rotated.
 * This module works out the ink box and the displayed feet point in page
 * coordinates using the same transforms the renderer uses, so sizing can keep
 * the feet still and measure the panel against what is really drawn.
 *
 * Pure data in and out: no DOM and no Fabric.js.
 */
import {
  BLOCKWORLD_INK_HEIGHT, BLOCKWORLD_STYLE, BLOCKWORLD_FRAME,
} from '../characters/blockworld.js';
import {
  MODERN_INK_HEIGHT, MODERN_STYLE, MODERN_FRAME,
} from '../characters/modern.js';
import { characterTurn } from '../characters/turn.js';

const RAD = Math.PI / 180;

/** @param {unknown} value @param {number} fallback */
function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * The drawn figure inside the character's box, before any flip, tip or
 * rotation: in the box's own coordinates (0, 0)-(w, h). The full box width is
 * kept, as bubbles/place.js does, and block-world and modern use only their
 * ink rows; every other style fills its box.
 * @param {object} object a character object
 * @param {string} [style] the character's style ('blockworld', 'modern', …)
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function characterInkLocal(object, style) {
  const w = Math.max(1, num(object && object.w));
  const h = Math.max(1, num(object && object.h));
  if (style === BLOCKWORLD_STYLE || style === 'blockworld') {
    const s = Math.min(w / BLOCKWORLD_FRAME.w, h / BLOCKWORLD_FRAME.h);
    const height = Math.min(h, BLOCKWORLD_INK_HEIGHT * s);
    return { x: 0, y: Math.max(0, h * 0.98 - height), w, h: height };
  }
  if (style === MODERN_STYLE || style === 'modern') {
    const s = Math.min(w / MODERN_FRAME.w, h / MODERN_FRAME.h);
    const height = Math.min(h, MODERN_INK_HEIGHT * s);
    return { x: 0, y: h - height, w, h: height };
  }
  return { x: 0, y: 0, w, h };
}

/**
 * One point of the character's flat box after its tip/turn, flips and rotation
 * about the box's top-left corner — the same order the renderer applies them.
 * @param {object} object a character object
 * @param {number} u x in the flat box's own coordinates
 * @param {number} v y in the flat box's own coordinates
 * @returns {{ x: number, y: number }}
 */
export function characterPointOnPage(object, u, v) {
  const w = Math.max(1, num(object && object.w));
  const h = Math.max(1, num(object && object.h));
  const turn = characterTurn(object);
  let x = w / 2 + (num(u) - w / 2) * turn.scaleX;
  let y = h + (num(v) - h) * turn.scaleY;
  if (object && object.flipX) x = w - x;
  if (object && object.flipY) y = h - y;
  const rad = num(object && object.rotation) * RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const left = num(object && object.x);
  const top = num(object && object.y);
  return {
    x: left + x * cos - y * sin,
    y: top + x * sin + y * cos,
  };
}

/**
 * The axis-aligned box the character's drawn ink covers on the page, after
 * its tip/turn, flips and rotation. Flips mirror the ink around the box's
 * middle, as Fabric draws them.
 * @param {object} object a character object
 * @param {string} [style]
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function characterInkBounds(object, style) {
  const ink = characterInkLocal(object, style);
  const corners = [
    characterPointOnPage(object, ink.x, ink.y),
    characterPointOnPage(object, ink.x + ink.w, ink.y),
    characterPointOnPage(object, ink.x + ink.w, ink.y + ink.h),
    characterPointOnPage(object, ink.x, ink.y + ink.h),
  ];
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * The displayed feet point: the bottom middle of the character's box after
 * its tip/turn, flips and rotation — the point `(w/2, h)` the renderer scales
 * and turns about. An upside-down character's feet are at the top of its box,
 * so that is where this point really is on the page.
 * @param {object} object a character object
 * @returns {{ x: number, y: number }}
 */
export function characterFeet(object) {
  const w = Math.max(1, num(object && object.w));
  const h = Math.max(1, num(object && object.h));
  return characterPointOnPage(object, w / 2, h);
}

/**
 * The style of a character object, looked up in the live comic (or read from
 * a style string, for callers that only have one). Unknown answers ''.
 * @param {object} object
 * @param {object | string | object[] | null} [comic] the comic, its characters, or a style
 * @returns {string}
 */
export function characterStyleOf(object, comic) {
  if (!object || object.type !== 'character') return '';
  if (typeof comic === 'string') return comic;
  const list = Array.isArray(comic)
    ? comic
    : comic && Array.isArray(comic.characters) ? comic.characters : null;
  if (list) {
    const def = list.find((c) => c && c.id === object.characterId);
    if (def && typeof def.style === 'string') return def.style;
  }
  return typeof object.style === 'string' ? object.style : '';
}
