/**
 * Where a new speech bubble goes (wave 5, piece W2, idea C18).
 *
 * A child presses 💬 Bubble, and the new bubble should talk for somebody: the
 * character they chose, else the character in the blue-line panel with no
 * bubble yet, else the one nearest that panel's middle. It sits in that
 * character's own panel (never across the gutter), above the head, or beside
 * the head when there is no room above, and never over other words (captions,
 * bubbles, sounds - their real turned boxes, the same helper the caption
 * placement uses). Its tail tip lands on the face: a point in the top fifth of
 * the character's drawn figure.
 *
 * With no character about (a blank page, a page of pictures) the bubble goes
 * where it always went - the middle of the page, or above the one selected
 * thing - but never over words. When the full-size bubble has no word-free spot
 * in the panel, a smaller one is tried, so no word is ever covered.
 *
 * Nothing here touches the DOM, Fabric.js or the canvas, and no existing
 * object is ever changed: the caller adds the one new bubble as a single
 * command, so it is one Undo step.
 */
import { effectivePanels, frameOf } from '../panels/effective.js';
import { panelForPaste } from '../images/paste.js';
import { readingOrder } from '../publish/panelOrder.js';
import { rotatedBounds } from '../shapes/bounds.js';
import { characterTurn } from '../characters/turn.js';
import { hasStoryText, storyTextBox } from '../captions/story.js';
import { metricsFor } from '../panels/layouts.js';
import { normalizeTail } from './shape.js';

/** The box a new bubble starts with, as it always has. */
export const DEFAULT_BUBBLE_W = 420;
export const DEFAULT_BUBBLE_H = 260;
/**
 * Where on the drawn figure the face is, as a share of its height from its
 * top: a point in the top fifth (0.2 is the lower edge of the top fifth).
 */
export const FACE_SHARE = 0.15;
/** Object types that draw words: a new bubble never covers one. */
export const WORD_TYPES = Object.freeze(['caption', 'bubble', 'sfx']);
/** The margin a bubble keeps from the page's edge and the panel's edge. */
const PAGE_EDGE = 10;
const PANEL_EDGE = 10;
/** The air kept between the bubble and the head above it, or beside it. */
const ABOVE_GAP = 12;
const SIDE_GAP = 12;
/** Today's gap above the one selected thing (kept exactly). */
const ABOVE_SELECTED_GAP = 30;
/** Today's tail: below the box, pointing down-left. */
const DEFAULT_TAIL = Object.freeze({ x: 80, y: 70 });
/** Smaller bubble sizes tried, in order, when the full size has no clear spot. */
const SMALLER = Object.freeze([1, 0.8, 0.65, 0.5, 0.4, 0.3, 0.22]);

/** @param {unknown} v @param {number} fallback */
function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** @param {number} v @param {number} lo @param {number} hi */
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** A number rounded to one decimal place. */
function round1(v) {
  return Math.round(v * 10) / 10;
}

/**
 * The area two rectangles share (0 when they do not touch).
 * @param {{ x: number, y: number, w: number, h: number }} a
 * @param {{ x: number, y: number, w: number, h: number }} b
 * @returns {number}
 */
export function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Half the tail's width where it leaves the bubble outline (shape.js speechPath). */
const TAIL_HALF_BASE = 0.16;
/** A word area under this (square page units) is a touch, not a cover. */
const TOUCH_AREA = 1e-3;

/**
 * The triangle a bubble's tail fills on the page: the tip, and the two points
 * where the tail meets the outline. The tail is a drawn part of the speech
 * shape (bubbles/shape.js), so a spot clears the words only when both its
 * body and this tail miss them.
 * @param {number} x @param {number} y @param {number} w @param {number} h the bubble's box
 * @param {{ x: number, y: number }} tail the tip relative to the box's top-left corner
 * @returns {{ x: number, y: number }[]}
 */
function tailTriangle(x, y, w, h, tail) {
  const cx = w / 2;
  const cy = h / 2;
  const rx = Math.max(1, w / 2 - 4);
  const ry = Math.max(1, h / 2 - 4);
  const t0 = Math.atan2((tail.y - cy) / ry, (tail.x - cx) / rx);
  const at = (a) => ({ x: x + cx + rx * Math.cos(a), y: y + cy + ry * Math.sin(a) });
  return [{ x: x + tail.x, y: y + tail.y }, at(t0 + TAIL_HALF_BASE), at(t0 - TAIL_HALF_BASE)];
}

/**
 * A convex polygon cut down to the part inside a rectangle (Sutherland-Hodgman).
 * @param {{ x: number, y: number }[]} points
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @returns {{ x: number, y: number }[]}
 */
function clipToRect(points, rect) {
  const planes = [
    {
      inside: (p) => p.x >= rect.x,
      edge: (a, b) => ({ x: rect.x, y: a.y + ((b.y - a.y) * (rect.x - a.x)) / (b.x - a.x) }),
    },
    {
      inside: (p) => p.x <= rect.x + rect.w,
      edge: (a, b) => ({ x: rect.x + rect.w, y: a.y + ((b.y - a.y) * (rect.x + rect.w - a.x)) / (b.x - a.x) }),
    },
    {
      inside: (p) => p.y >= rect.y,
      edge: (a, b) => ({ x: a.x + ((b.x - a.x) * (rect.y - a.y)) / (b.y - a.y), y: rect.y }),
    },
    {
      inside: (p) => p.y <= rect.y + rect.h,
      edge: (a, b) => ({ x: a.x + ((b.x - a.x) * (rect.y + rect.h - a.y)) / (b.y - a.y), y: rect.y + rect.h }),
    },
  ];
  let out = points;
  for (const plane of planes) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i += 1) {
      const cur = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      const curIn = plane.inside(cur);
      const prevIn = plane.inside(prev);
      if (curIn) {
        if (!prevIn) out.push(plane.edge(prev, cur));
        out.push(cur);
      } else if (prevIn) {
        out.push(plane.edge(prev, cur));
      }
    }
    if (out.length === 0) break;
  }
  return out;
}

/**
 * How much of a bubble's tail falls on a word's box, in square page units
 * (0 when the tail misses the box).
 * @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {{ x: number, y: number }} tail the tip relative to the box's top-left corner
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @returns {number}
 */
function tailWordArea(x, y, w, h, tail, rect) {
  const clipped = clipToRect(tailTriangle(x, y, w, h, tail), rect);
  if (clipped.length < 3) return 0;
  let twice = 0;
  for (let i = 0; i < clipped.length; i += 1) {
    const a = clipped[i];
    const b = clipped[(i + 1) % clipped.length];
    twice += a.x * b.y - b.x * a.y;
  }
  const area = Math.abs(twice) / 2;
  return area > TOUCH_AREA ? area : 0;
}

/**
 * A readable rectangle for an object, or null for one with no box: the turned
 * bounds of what it paints, tail included (rotatedBounds, the helper the
 * caption placement uses).
 * @param {object} object
 * @returns {{ x: number, y: number, w: number, h: number } | null}
 */
export function rectOf(object) {
  if (!object || typeof object !== 'object') return null;
  const w = num(object.w);
  const h = num(object.h);
  if (w <= 0 || h <= 0) return null;
  return rotatedBounds(object);
}

/**
 * The turned boxes of every word on a page (captions, bubbles and sounds):
 * what a new bubble must never cover.
 * @param {object[]} objects
 * @returns {{ x: number, y: number, w: number, h: number }[]}
 */
export function wordRects(objects) {
  const rects = [];
  for (const object of objects || []) {
    if (!object || !WORD_TYPES.includes(object.type)) continue;
    const rect = rectOf(object);
    if (rect) rects.push(rect);
  }
  return rects;
}

/**
 * The words the page itself draws, as boxes a new bubble must keep clear of:
 * the title bar's band when the page has one, and the story text block
 * (narration or dialogue) when it has words in it. These are the same boxes
 * the page layers draw and the panels layout reserves (panels/layouts.js,
 * captions/story.js).
 * @param {object} page
 * @param {{ width: number, height: number }} pageSize
 * @returns {{ x: number, y: number, w: number, h: number }[]}
 */
export function pageWordRects(page, pageSize) {
  const size = pageSize || { width: 0, height: 0 };
  const rects = [];
  if (page && page.titleBar) {
    rects.push({ x: 0, y: 0, w: num(size.width), h: metricsFor(size).titleBar });
  }
  if (page && hasStoryText(page)) {
    const box = storyTextBox(size, typeof page.layout === 'string' ? page.layout : '');
    if (box) rects.push(box);
  }
  return rects;
}

/**
 * The real drawn body of a character inside its own box (0, 0)-(w, h),
 * before any turn, flip or rotation: the art frames leave empty rows around
 * the figure (the block-world pack's head starts about 38 % down its box; a
 * modern kid's ink is the bottom 695 of a 900 frame), so the face and the top
 * of the head are read from the ink, not from the empty box.
 * @param {object} character a character object
 * @param {object} [comic] the comic, to know the character's style
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
function inkInBox(character, comic) {
  const w = Math.max(1, num(character && character.w));
  const h = Math.max(1, num(character && character.h));
  const list = comic && Array.isArray(comic.characters) ? comic.characters : [];
  const def = list.find((c) => c && character && c.id === character.characterId);
  const style = def && def.style;
  const s = Math.min(w / 300, h / 900);
  if (style === 'blockworld') {
    const height = Math.min(h, 542 * s);
    return { x: 0, y: Math.max(0, h * 0.98 - height), w, h: height };
  }
  if (style === 'modern') {
    const height = Math.min(h, 695 * s);
    return { x: 0, y: h - height, w, h: height };
  }
  return { x: 0, y: 0, w, h };
}

/**
 * Where a point given in an object's own box coordinates (0, 0)-(w, h) is
 * drawn on the page: the transforms the canvas draws with (src/canvas/page.js
 * and characters/turn.js). A character's art is turned inside its box first
 * (foreshortened about its middle across and its floor down: turnY and tipX),
 * then the object is flipped inside its box (flipX, flipY), then turned about
 * its own x, y (rotation).
 * @param {object} object
 * @param {number} lx
 * @param {number} ly
 * @returns {{ x: number, y: number }}
 */
function boxToPage(object, lx, ly) {
  const x = num(object && object.x);
  const y = num(object && object.y);
  const w = Math.max(1, num(object && object.w));
  const h = Math.max(1, num(object && object.h));
  const turn = characterTurn(object);
  const rotation = num(object && object.rotation);
  const flipX = Boolean(object && object.flipX);
  const flipY = Boolean(object && object.flipY);
  if (turn.scaleX === 1 && turn.scaleY === 1 && !flipX && !flipY && !rotation) return { x: x + lx, y: y + ly };
  let px = w / 2 + (lx - w / 2) * turn.scaleX;
  let py = h + (ly - h) * turn.scaleY;
  if (flipX) px = w - px;
  if (flipY) py = h - py;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: x + px * cos - py * sin, y: y + px * sin + py * cos };
}

/**
 * The axis-aligned box on the page of a rectangle given in an object's own
 * box coordinates, carried through the object's turn, flip and rotation.
 * @param {object} object
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
function boxOnPage(object, rect) {
  const corners = [
    boxToPage(object, rect.x, rect.y),
    boxToPage(object, rect.x + rect.w, rect.y),
    boxToPage(object, rect.x + rect.w, rect.y + rect.h),
    boxToPage(object, rect.x, rect.y + rect.h),
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of corners) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * The real drawn body of a character as the child sees it: its ink cutout
 * with the same turn, flip and rotation the canvas draws it with.
 * @param {object} character a character object
 * @param {object} [comic] the comic, to know the character's style
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function characterInk(character, comic) {
  return boxOnPage(character, inkInBox(character, comic));
}

/**
 * The point a bubble's tail should touch: the middle of the character's face,
 * in the top fifth of its drawn figure, carried through the same cutout, flip,
 * tip and rotation the canvas draws it with.
 * @param {object} character
 * @param {object} [comic]
 * @returns {{ x: number, y: number }}
 */
export function characterFace(character, comic) {
  const ink = inkInBox(character, comic);
  const at = boxToPage(character, ink.x + ink.w / 2, ink.y + ink.h * FACE_SHARE);
  return { x: round1(at.x), y: round1(at.y) };
}

/**
 * The page point a bubble's tail tip lands on: the stored tail is relative to
 * the bubble's top-left corner, and the bubble is drawn with its own flips and
 * rotation about its x, y (the same transforms as the canvas).
 * @param {object} bubble
 * @returns {{ x: number, y: number }}
 */
function bubbleTailTip(bubble) {
  const tail = normalizeTail(bubble.tail, Math.max(1, num(bubble.w)), Math.max(1, num(bubble.h)));
  return boxToPage(bubble, tail.x, tail.y);
}

/**
 * Does this character already have a bubble talking for it? A bubble is for a
 * character when its tail tip (the point it was aimed at, tail included as
 * shape.js reads it) lands on that character's drawn figure.
 * @param {object} character
 * @param {object[]} objects everything on the page
 * @param {object} [comic]
 * @returns {boolean}
 */
export function characterHasBubble(character, objects, comic) {
  const box = characterInk(character, comic);
  if (!(box.w > 0 && box.h > 0)) return false;
  const pad = Math.max(10, 0.06 * Math.max(box.w, box.h));
  const want = { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 };
  for (const object of objects || []) {
    if (!object || object.type !== 'bubble') continue;
    const tip = bubbleTailTip(object);
    if (tip.x >= want.x && tip.x <= want.x + want.w && tip.y >= want.y && tip.y <= want.y + want.h) return true;
  }
  return false;
}

/**
 * The index of the frame a character sits in: the frame holding its box
 * (frameOf), else the frame its saved panelId names.
 * @param {object} character
 * @param {{ id: string | null, x: number, y: number, w: number, h: number }[]} frames
 * @returns {number} the index, or -1
 */
export function characterFrameIndex(character, frames) {
  const found = frameOf(character, frames);
  if (found >= 0) return found;
  const panelId = character && character.panelId;
  if (typeof panelId === 'string' && panelId) {
    for (let i = 0; i < frames.length; i += 1) if (frames[i].id === panelId) return i;
  }
  return -1;
}

/**
 * The character of `list` nearest to the middle of its panel (or the page's
 * middle when it is in no panel). Ties keep the first in the page's order.
 * @param {object[]} list
 * @param {{ id: string | null, x: number, y: number, w: number, h: number }[]} frames
 * @param {{ id: string | null, x: number, y: number, w: number, h: number } | null} fallback
 * @param {{ width: number, height: number }} pageSize
 * @returns {object}
 */
function nearestToMiddle(list, frames, fallback, pageSize) {
  let best = list[0];
  let bestDistance = Infinity;
  for (const character of list) {
    const at = characterFrameIndex(character, frames);
    const frame = at >= 0 ? frames[at] : fallback;
    const middle = frame
      ? { x: num(frame.x) + num(frame.w) / 2, y: num(frame.y) + num(frame.h) / 2 }
      : { x: num(pageSize && pageSize.width) / 2, y: num(pageSize && pageSize.height) / 2 };
    const box = rotatedBounds(character);
    const distance = Math.hypot(box.x + box.w / 2 - middle.x, box.y + box.h / 2 - middle.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = character;
    }
  }
  return best;
}

/**
 * The panel the blue line goes round, as the editor draws it: the panel of the
 * one selected thing, else the panel last tapped (panelForPaste).
 * @param {{ id: string | null, x: number, y: number, w: number, h: number }[]} frames
 * @param {object[]} selected
 * @param {string | null} rememberedId
 * @returns {{ id: string | null, x: number, y: number, w: number, h: number } | null}
 */
function blueFrame(frames, selected, rememberedId) {
  if (!frames.length) return null;
  return panelForPaste({ panels: frames }, selected, rememberedId) || null;
}

/**
 * Who the new bubble talks for.
 *
 * 1. the chosen character (the selection holds a character);
 * 2. else a character in the blue-line panel that has no bubble yet;
 * 3. else the character in that panel nearest its middle;
 * 4. with no character in that panel (or none on the page), nobody.
 *
 * @param {object} comic
 * @param {object} page
 * @param {{ selected?: object[], rememberedId?: string | null }} [options]
 * @returns {object | null} the character object, or null
 */
export function chooseSpeaker(comic, page, { selected = [], rememberedId = null } = {}) {
  const objects = Array.isArray(page && page.objects) ? page.objects : [];
  const frames = effectivePanels(comic, page);
  const characters = objects.filter((o) => o && o.type === 'character');
  if (characters.length === 0) return null;
  const chosen = (Array.isArray(selected) ? selected : []).filter((o) => o && typeof o === 'object');
  const chosenChars = chosen.filter((o) => o.type === 'character');
  if (chosenChars.length > 0) return nearestToMiddle(chosenChars, frames, null, comic.page);

  if (!frames.length) {
    // A page with no panels at all: the whole page is the one frame.
    const fresh = characters.filter((c) => !characterHasBubble(c, objects, comic));
    const pool = fresh.length ? fresh : characters;
    return nearestToMiddle(pool, frames, null, comic.page);
  }
  let frame = blueFrame(frames, chosen, rememberedId);
  if (!frame) {
    const order = readingOrder(frames);
    frame = frames[order.length ? order[0] : 0];
  }
  const at = frames.indexOf(frame);
  const inFrame = characters.filter((c) => characterFrameIndex(c, frames) === at);
  if (inFrame.length === 0) return null;
  const fresh = inFrame.filter((c) => !characterHasBubble(c, objects, comic));
  const pool = fresh.length ? fresh : inFrame;
  return nearestToMiddle(pool, frames, frame, comic.page);
}

/**
 * The free spot in a box nearest to a wished-for point: over no words at all
 * when any such spot exists (the panel's corners and each thing's edges moved
 * just past the bubble are the only places a clear spot can start), over as
 * little of the other characters as possible, and nearest the wish. A word
 * the bubble's tail would cross counts as covered too.
 * @param {object} state
 * @param {(x: number, y: number) => { x: number, y: number }} [state.tailAt]
 *   the tail tip, relative to the box, for a bubble at (x, y)
 * @returns {{ x: number, y: number, wordArea: number, bodyArea: number }}
 */
function freeSpot({ left, top, right, bottom, w, h, words, bodies, prefer, tailAt }) {
  const xs = new Set([left, right]);
  const ys = new Set([top, bottom]);
  xs.add(clamp(Math.round(prefer.x), left, right));
  ys.add(clamp(Math.round(prefer.y), top, bottom));
  for (const r of [...words, ...bodies.map((b) => b.rect)]) {
    xs.add(clamp(Math.round(r.x - w), left, right));
    xs.add(clamp(Math.round(r.x + r.w), left, right));
    ys.add(clamp(Math.round(r.y - h), top, bottom));
    ys.add(clamp(Math.round(r.y + r.h), top, bottom));
  }
  let best = null;
  for (const y of ys) {
    for (const x of xs) {
      const box = { x, y, w, h };
      let wordArea = 0;
      for (const r of words) {
        wordArea += overlapArea(box, r);
        if (tailAt) wordArea += tailWordArea(x, y, w, h, tailAt(x, y), r);
      }
      if (best && wordArea > best.wordArea + 0.001) continue;
      let bodyArea = 0;
      for (const b of bodies) bodyArea += overlapArea(box, b.rect) * b.weight;
      const distance = Math.hypot(x - prefer.x, y - prefer.y);
      const better = !best
        || wordArea < best.wordArea - 0.001
        || (Math.abs(wordArea - best.wordArea) <= 0.001 && (bodyArea < best.bodyArea - 0.001
          || (Math.abs(bodyArea - best.bodyArea) <= 0.001 && distance < best.distance - 0.001)));
      if (better) best = { x, y, wordArea, bodyArea, distance };
    }
  }
  return { x: best.x, y: best.y, wordArea: best.wordArea, bodyArea: best.bodyArea };
}

/**
 * A bubble for a character, in that character's panel: above the head, else
 * beside the head, else the nearest clear spot in the panel. Its tail tip is
 * always the face point. When the full size fits nowhere clear of words, a
 * smaller bubble is tried, so no word is covered.
 * @param {object} character
 * @param {{ id: string | null, x: number, y: number, w: number, h: number }} frame
 * @param {object[]} objects
 * @param {{ width: number, height: number }} pageSize
 * @param {object} comic
 * @param {object} page
 * @returns {{ x: number, y: number, w: number, h: number, tail: { x: number, y: number } }}
 */
function placeForSpeaker(character, frame, objects, pageSize, comic, page) {
  const margin = Math.max(0, Math.min(PANEL_EDGE, num(frame.w) / 4, num(frame.h) / 4));
  const fullW = Math.min(DEFAULT_BUBBLE_W, Math.max(1, num(pageSize.width) - PAGE_EDGE * 2));
  const fullH = Math.min(DEFAULT_BUBBLE_H, Math.max(1, num(pageSize.height) - PAGE_EDGE * 2));
  const left = Math.ceil(num(frame.x) + margin);
  const top = Math.ceil(num(frame.y) + margin);
  const right = Math.max(left, Math.floor(num(frame.x) + num(frame.w) - margin));
  const bottom = Math.max(top, Math.floor(num(frame.y) + num(frame.h) - margin));

  const box = rotatedBounds(character);
  const head = characterInk(character, comic);
  const face = characterFace(character, comic);
  const words = [...wordRects(objects), ...pageWordRects(page, pageSize)];
  // The tail always ends on the face, so where it hangs from depends on the
  // candidate's own corner; a bubble never puts its body or its tail over words.
  const tailAt = (x, y) => ({ x: face.x - x, y: face.y - y });
  // Other characters' drawn figures, and the speaker's own (heavier, so a spot
  // that keeps off the speaker's hands and legs wins over one that does not).
  const bodies = [{ rect: head, weight: 5 }];
  for (const object of objects || []) {
    if (!object || object === character || object.type !== 'character') continue;
    bodies.push({ rect: characterInk(object, comic), weight: 1 });
  }

  /**
   * The sizes that may take the first choice (above the head, else beside the
   * head) without the bubble getting small, and the width below which a tidy
   * spot anywhere in the panel stops counting as a good bubble.
   */
  const PREFERRED = Object.freeze([1, 0.8, 0.65, 0.5]);
  const TIDY_W = 200;

  /** One size's box, the two places the brief names, and the room they get. */
  const shape = (scale) => {
    const w = Math.max(1, Math.min(Math.round(fullW * scale), Math.floor(num(frame.w) - margin * 2)));
    const h = Math.max(1, Math.min(Math.round(fullH * scale), Math.floor(num(frame.h) - margin * 2)));
    const maxX = Math.max(left, right - w);
    const maxY = Math.max(top, bottom - h);
    const coversWords = (c) => words.some((r) => overlapArea({ x: c.x, y: c.y, w, h }, r) > 0
      || tailWordArea(c.x, c.y, w, h, tailAt(c.x, c.y), r) > 0);
    const coversBodies = (c) => bodies.some((b) => overlapArea({ x: c.x, y: c.y, w, h }, b.rect) > 0);
    const inside = (c) => c.x >= left && c.x <= maxX && c.y >= top && c.y <= maxY;
    // 1. Above the head, centred over it.
    const overX = clamp(Math.round(head.x + head.w / 2 - w / 2), left, maxX);
    const aboveY = Math.round(head.y - ABOVE_GAP - h);
    const aboveFits = aboveY >= top;
    const above = { x: overX, y: clamp(aboveY, top, maxY) };
    // 2. Beside the head, on the side with more room.
    const sideY = clamp(Math.round(face.y - h / 2), top, maxY);
    const leftX = Math.round(box.x - SIDE_GAP - w);
    const rightX = Math.round(box.x + box.w + SIDE_GAP);
    const leftRoom = box.x - SIDE_GAP - left;
    const rightRoom = num(frame.x) + num(frame.w) - margin - (box.x + box.w + SIDE_GAP);
    const sides = [];
    if (leftX >= left && leftX <= maxX) sides.push({ x: leftX, y: sideY, room: leftRoom });
    if (rightX >= left && rightX <= maxX) sides.push({ x: rightX, y: sideY, room: rightRoom });
    sides.sort((a, b) => b.room - a.room);
    const candidates = [];
    if (aboveFits) candidates.push(above);
    for (const side of sides) candidates.push({ x: side.x, y: side.y });
    const prefer = {
      x: aboveFits ? above.x : overX,
      y: aboveFits ? above.y : clamp(aboveY, top, maxY),
    };
    return { scale, w, h, maxX, maxY, coversWords, coversBodies, inside, candidates, prefer };
  };

  // First choice: above the head, else beside the head, at a fair size.
  for (const scale of PREFERRED) {
    const s = shape(scale);
    const clear = s.candidates.find((c) => s.inside(c) && !s.coversWords(c) && !s.coversBodies(c));
    if (clear) return finishBubble(clear, s.w, s.h, face);
  }

  // Then anywhere in the panel that keeps off words and drawn figures, at any
  // size; else the largest word-free bubble; else the least word overlap.
  let best = null; // least word overlap, for a panel so full no spot is clear
  let wordFree = null; // the largest word-free spot, kept for the end
  for (const scale of SMALLER) {
    const s = shape(scale);
    const spot = freeSpot({
      left, top, right: s.maxX, bottom: s.maxY, w: s.w, h: s.h, words, bodies, prefer: s.prefer, tailAt,
    });
    if (spot.wordArea === 0) {
      if (spot.bodyArea === 0 && s.w >= TIDY_W) return finishBubble(spot, s.w, s.h, face);
      if (!wordFree) wordFree = { ...spot, w: s.w, h: s.h };
      continue;
    }
    const loose = s.candidates.find((c) => s.inside(c) && !s.coversWords(c));
    if (loose) {
      if (!wordFree) wordFree = { ...loose, w: s.w, h: s.h };
      continue;
    }
    if (!best || spot.wordArea < best.wordArea) best = { ...spot, w: s.w, h: s.h };
  }
  if (wordFree) return finishBubble(wordFree, wordFree.w, wordFree.h, face);
  const pick = best || { x: left, y: top, w: fullW, h: fullH };
  return finishBubble(pick, pick.w, pick.h, face);
}

/**
 * A bubble's box and its tail on the face.
 * @param {{ x: number, y: number }} spot
 * @param {number} w @param {number} h
 * @param {{ x: number, y: number }} face
 * @returns {{ x: number, y: number, w: number, h: number, tail: { x: number, y: number } }}
 */
function finishBubble(spot, w, h, face) {
  const x = Math.round(spot.x);
  const y = Math.round(spot.y);
  return { x, y, w, h, tail: { x: round1(face.x - x), y: round1(face.y - y) } };
}

/**
 * A bubble when no character is chosen (or on the page): where it always went,
 * the middle of the page or above the one selected thing, but never over
 * words. If the full size cannot keep off the words it shrinks, as a bubble
 * for a character does.
 * @param {object} page
 * @param {object[]} selected
 * @param {{ width: number, height: number }} pageSize
 * @returns {{ x: number, y: number, w: number, h: number, tail: { x: number, y: number } }}
 */
function placeWithoutSpeaker(page, selected, pageSize) {
  const objects = Array.isArray(page && page.objects) ? page.objects : [];
  const words = [...wordRects(objects), ...pageWordRects(page, pageSize)];
  let best = null; // least word overlap, for a page so full no spot is clear
  for (const scale of SMALLER) {
    const w = Math.max(1, Math.round(Math.min(DEFAULT_BUBBLE_W, Math.max(1, num(pageSize.width) - PAGE_EDGE * 2)) * scale));
    const h = Math.max(1, Math.round(Math.min(DEFAULT_BUBBLE_H, Math.max(1, num(pageSize.height) - PAGE_EDGE * 2)) * scale));
    let x = (num(pageSize.width) - w) / 2;
    let y = (num(pageSize.height) - h) / 2;
    if (selected.length === 1) {
      x = num(selected[0].x) + num(selected[0].w) / 2 - w / 2;
      y = num(selected[0].y) - h - ABOVE_SELECTED_GAP;
    }
    x = Math.round(clamp(x, PAGE_EDGE, Math.max(PAGE_EDGE, num(pageSize.width) - w - PAGE_EDGE)));
    y = Math.round(clamp(y, PAGE_EDGE, Math.max(PAGE_EDGE, num(pageSize.height) - h - PAGE_EDGE)));
    const tail = { x: DEFAULT_TAIL.x, y: h + DEFAULT_TAIL.y };
    const box = { x, y, w, h };
    if (words.every((r) => overlapArea(box, r) === 0 && tailWordArea(x, y, w, h, tail, r) === 0)) {
      return { x, y, w, h, tail };
    }
    const left = PAGE_EDGE;
    const top = PAGE_EDGE;
    const right = Math.max(left, Math.floor(num(pageSize.width) - PAGE_EDGE - w));
    const bottom = Math.max(top, Math.floor(num(pageSize.height) - PAGE_EDGE - h));
    const spot = freeSpot({
      left, top, right, bottom, w, h, words, bodies: [], prefer: { x, y }, tailAt: () => tail,
    });
    if (spot.wordArea === 0) return { x: spot.x, y: spot.y, w, h, tail };
    if (!best || spot.wordArea < best.wordArea) best = { x: spot.x, y: spot.y, w, h, tail, wordArea: spot.wordArea };
  }
  return best ? { x: best.x, y: best.y, w: best.w, h: best.h, tail: best.tail } : { x: PAGE_EDGE, y: PAGE_EDGE, w: 1, h: 1, tail: { x: DEFAULT_TAIL.x, y: 1 } };
}

/**
 * The box and tail of a new bubble, ready for createObject('bubble', ...).
 * @param {object} comic
 * @param {object} page
 * @param {{ selected?: object[], rememberedId?: string | null }} [options]
 * @returns {{ x: number, y: number, w: number, h: number, tail: { x: number, y: number } }}
 */
export function bubblePlacement(comic, page, { selected = [], rememberedId = null } = {}) {
  const pageSize = comic.page;
  const objects = Array.isArray(page && page.objects) ? page.objects : [];
  const chosen = (Array.isArray(selected) ? selected : []).filter((o) => o && typeof o === 'object');
  const frames = effectivePanels(comic, page);
  const speaker = chooseSpeaker(comic, page, { selected: chosen, rememberedId });
  if (!speaker) return placeWithoutSpeaker(page, chosen, pageSize);

  const at = characterFrameIndex(speaker, frames);
  let frame = at >= 0 ? frames[at] : blueFrame(frames, chosen, rememberedId);
  if (!frame && frames.length) {
    const order = readingOrder(frames);
    frame = frames[order.length ? order[0] : 0];
  }
  if (!frame) {
    frame = {
      id: null,
      x: PAGE_EDGE,
      y: PAGE_EDGE,
      w: Math.max(1, num(pageSize.width) - PAGE_EDGE * 2),
      h: Math.max(1, num(pageSize.height) - PAGE_EDGE * 2),
    };
  }
  return placeForSpeaker(speaker, frame, objects, pageSize, comic, page);
}
