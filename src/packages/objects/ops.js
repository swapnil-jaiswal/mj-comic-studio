/**
 * Pure helpers for the object tools (package "objects", plan B3 "Objects" row).
 *
 * Everything here takes plain comic data (docs/FORMAT.md) and returns plain
 * data, so it can be unit-tested in Node without a DOM or a Fabric canvas.
 * The package's index.js turns the results into commands from
 * src/core/edits.js; nothing in this file changes a comic by itself.
 */
import { PAGE_SIZE, newId, objectPictureHashes, STICKER_TURNS, STICKER_TURN_STEP } from '../../format/comic.js';
import { actorCharacterIds } from '../../format/flipbook.js';
import { LOOK_LIMITS } from '../../format/look.js';
import { canTurn, turnLimitFor } from './turns.js';
import { characterFeet, characterInkBounds, characterStyleOf } from './footprint.js';

/** How far a copy lands from its original, in page units. */
export const DUPLICATE_OFFSET = 30;

/** Free space left between a snapped object and the panel frame. */
export const SNAP_MARGIN = 16;

/** How much one press of ➕ Bigger, or ➖ Smaller, changes a sticker. */
export const SIZE_STEP = 1.25;

/** The smallest a sticker may be made, in page units: its shorter side. */
export const STICKER_MIN_SIDE = 40;

/**
 * A deep copy of plain JSON data, so a copy never shares arrays or objects
 * with its original (a bubble's `tail` would otherwise move both bubbles).
 * @param {object} value
 * @returns {object}
 */
function deepCopy(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Keep a position on the page: never negative, never past the far edge.
 * @param {number} value
 * @param {number} max the largest allowed value
 * @returns {number}
 */
function keepOnPage(value, max) {
  return Math.round(Math.min(Math.max(0, value), Math.max(0, max)));
}

/**
 * A copy of one object, ready to add to the same page.
 *
 * The copy gets a fresh id (undo and saved files find objects by id), sits
 * `offset` page units down and to the right of the original, and is nudged
 * back inside the page so it cannot be dropped out of reach.
 *
 * A join id is never copied: one bubble on its own is not a join, and a lone
 * joinId would leave the page with a group of one. To copy a whole joined
 * group with a join of its own, use duplicateObjects.
 *
 * `page` must be the comic's live page size (`comic.page`), not a built-in
 * one: a Wide page is 1760 x 990 and a Square page 1240 x 1240, so a Tall box
 * would let the copy hang off either of them. The Tall default is only for
 * old callers.
 * @param {object} object a format v1 object
 * @param {number} [offset] page units, default 30
 * @param {{ width: number, height: number }} [page] the comic's page size, default the Tall page
 * @returns {object} a complete new object
 */
export function duplicateObject(object, offset = DUPLICATE_OFFSET, page = PAGE_SIZE) {
  if (!object || typeof object !== 'object') throw new TypeError('duplicateObject needs an object.');
  const copy = deepCopy(object);
  copy.id = newId('obj');
  copy.x = keepOnPage(copy.x + offset, page.width - copy.w);
  copy.y = keepOnPage(copy.y + offset, page.height - copy.h);
  delete copy.joinId;
  // A copy of "By Ada" is plain words: the pen name is signed once (C13).
  delete copy.byline;
  return copy;
}

/**
 * Copies of a list of objects, keeping the joins among them.
 *
 * A group that is copied whole gets one fresh joinId shared by its copies, so
 * duplicating a pair makes a second pair rather than a group of four. An
 * object whose partners are not in the list is copied unjoined, because a
 * join of one is not a join.
 * @param {object[]} objects the objects being copied, as they are on the page
 * @param {number} [offset] page units, default 30
 * @param {{ width: number, height: number }} [page] the comic's page size
 * @returns {object[]} complete new objects, in the same order
 */
export function duplicateObjects(objects, offset = DUPLICATE_OFFSET, page = PAGE_SIZE) {
  if (!Array.isArray(objects)) throw new TypeError('duplicateObjects needs a list of objects.');
  const copies = objects.map((object) => duplicateObject(object, offset, page));
  rejoinCopies(objects, copies);
  return copies;
}

/**
 * Give a list of copies joins of their own: each join that is copied whole
 * gets one fresh id, shared only by its copies. A lone bubble stays unjoined.
 * @param {object[]} originals the objects that were copied
 * @param {object[]} copies the copies, same order
 */
export function rejoinCopies(originals, copies) {
  const sizes = new Map();
  for (const object of originals) {
    if (object && object.joinId !== undefined) sizes.set(object.joinId, (sizes.get(object.joinId) || 0) + 1);
  }
  const fresh = new Map();
  copies.forEach((copy, i) => {
    const from = originals[i] && originals[i].joinId;
    if (from === undefined || sizes.get(from) < 2) return;
    if (!fresh.has(from)) fresh.set(from, newId('join').slice(0, LOOK_LIMITS.maxJoinId));
    copy.joinId = fresh.get(from);
  });
  return copies;
}

/**
 * How much two boxes overlap, in square page units. Touching edges count as
 * no overlap, so an object that only touches a panel frame is not inside it.
 * @param {{ x: number, y: number, w: number, h: number }} a
 * @param {{ x: number, y: number, w: number, h: number }} b
 * @returns {number}
 */
function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * The panel an object sits over most, or null when it overlaps none.
 * @param {object} object
 * @param {{ id: string, x: number, y: number, w: number, h: number }[]} panels
 * @returns {{ id: string, x: number, y: number, w: number, h: number } | null}
 */
function bestPanel(object, panels) {
  let best = null;
  let bestArea = 0;
  for (const panel of panels) {
    const area = overlapArea(object, panel);
    if (area > bestArea) {
      best = panel;
      bestArea = area;
    }
  }
  return best;
}

/**
 * The patch that tucks an object inside the panel it overlaps most: fully
 * inside, with a small margin, keeping the object's shape. An object bigger
 * than the panel is shrunk to fit (same width-to-height ratio); anything that
 * already fits keeps its size and is centred in the panel.
 *
 * The object's rotation is ignored, because the comic format stores the box
 * unrotated, and a snapped object keeps its rotation.
 * @param {object} object a format v1 object
 * @param {{ id: string, x: number, y: number, w: number, h: number }[]} panels
 *   `page.panels`; empty or missing means nothing to snap to
 * @returns {{ x: number, y: number, w: number, h: number, rotation: number, panelId: string } | null}
 */
export function snapToPanel(object, panels) {
  if (!Array.isArray(panels) || panels.length === 0) return null;
  if (!object || typeof object !== 'object') return null;
  const panel = bestPanel(object, panels);
  if (!panel) return null;
  // A tiny panel still leaves a little room inside its frame.
  const roomW = Math.max(1, panel.w - SNAP_MARGIN * 2);
  const roomH = Math.max(1, panel.h - SNAP_MARGIN * 2);
  let w = object.w;
  let h = object.h;
  if (w > roomW || h > roomH) {
    const scale = Math.min(roomW / w, roomH / h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }
  return {
    x: Math.round(panel.x + (panel.w - w) / 2),
    y: Math.round(panel.y + (panel.h - h) / 2),
    w,
    h,
    // Straighten it, so the whole box really sits inside the panel.
    rotation: 0,
    panelId: panel.id,
  };
}

/**
 * The objects a paste should add: a copy of each clipboard object with a new
 * id, moved by 30 page units and no longer tied to a panel (the panel it was
 * snapped to is on the page it came from, so keeping the id would name a panel
 * this page does not have).
 *
 * A joined group pasted whole gets a fresh join of its own; a single pasted
 * bubble is pasted unjoined, so it can never leave a group of one behind.
 *
 * `page` must be the live `comic.page` (see duplicateObject).
 * @param {object[]} clipboard objects to paste, as kept by Ctrl+C
 * @param {string} pageId the page they are pasted onto (needed by the caller)
 * @param {{ width: number, height: number }} [page] the comic's page size, default the Tall page
 * @returns {object[]} complete new objects
 */
export function pasteObjects(clipboard, pageId, page = PAGE_SIZE) {
  if (typeof pageId !== 'string' || !pageId) throw new TypeError('pasteObjects needs the page to paste onto.');
  if (!Array.isArray(clipboard)) throw new TypeError('pasteObjects needs a list of objects.');
  const pasted = clipboard.map((object) => ({ ...duplicateObject(object, DUPLICATE_OFFSET, page), panelId: null }));
  return rejoinCopies(clipboard, pasted);
}

/** Types whose words must never be mirrored. */
const TEXT_TYPES = new Set(['caption', 'sfx']);

/**
 * The patch that mirrors an object left to right, or null if it cannot be
 * mirrored. A bubble keeps its words readable: only its tail swaps sides.
 * @param {object} object
 * @returns {object | null}
 */
export function flipPatch(object) {
  if (TEXT_TYPES.has(object.type)) return null;
  if (object.type === 'bubble') {
    const tail = object.tail || { x: object.w / 2, y: object.h };
    return { tail: { x: Math.round(object.w - tail.x), y: tail.y } };
  }
  return { flipX: !object.flipX };
}

/**
 * The patch that turns an object upside-down, or null if it cannot be turned
 * that way. A sticker tips, and so does a character: F1 approved ↕️ for both
 * (a character lying on its head reads as knocked over or asleep). Anything
 * else keeps the button hidden, because an upside-down mirror of a picture or
 * a page of a cartoon reads as broken.
 * @param {object} object
 * @returns {object | null}
 */
export function flipVPatch(object) {
  if (!object || !canTurn(object)) return null;
  return { flipY: !object.flipY };
}

/**
 * The patch for one press of Turn or Tip: a sticker's or character's `turnY`
 * (around the up-down line) or `tipX` (forwards/back) moves by one step, and
 * the field is taken off again when it lands back at flat, so an object that
 * never turned saves exactly as it did.
 *
 * The limit is the object's own: 60 degrees for a sticker, 45 for a character
 * (B1: two presses each way, a paper-cutout tilt). A locked object never
 * changes.
 * @param {object} object
 * @param {'turnY' | 'tipX'} key
 * @param {1 | -1} direction
 * @returns {object | null} null when this object cannot turn that way, or is already as far as it goes
 */
export function turnPatch(object, key, direction) {
  if (!canTurn(object) || !STICKER_TURNS.includes(key)) return null;
  const limit = turnLimitFor(object.type);
  if (!(limit > 0)) return null;
  const now = Number(object[key]) || 0;
  // The stops are the whole steps and the limit itself (0, 30, 45 for a
  // character), the same on both sides of flat. A press goes to the next stop
  // that way, so -45 comes back through -30 exactly as 45 comes back through
  // 30, and a 15 saved before this round goes to 30 or to flat.
  const way = direction < 0 ? -1 : 1;
  const along = now * way;
  const whole = (Math.floor(along / STICKER_TURN_STEP) + 1) * STICKER_TURN_STEP;
  const stop = Math.max(-limit, Math.min(limit, whole));
  if (stop <= along) return null; // already at the limit: nothing to do
  const next = stop * way || 0;
  return { [key]: next === 0 ? undefined : next };
}

/**
 * Is this box wholly inside the panel, with no side hanging over its frame?
 * @param {{ x: number, y: number, w: number, h: number }} object
 * @param {{ x: number, y: number, w: number, h: number }} panel
 * @returns {boolean}
 */
function sitsInside(object, panel) {
  const x = Number(object.x);
  const y = Number(object.y);
  const w = Number(object.w);
  const h = Number(object.h);
  if (!(w > 0) || !(h > 0)) return false;
  return x >= panel.x && y >= panel.y
    && x + w <= panel.x + panel.w && y + h <= panel.y + panel.h;
}

/**
 * The panel a sticker is measured against while it is resized: the panel it
 * covers most right now, or null when the page has none.
 *
 * A sticker's saved `panelId` is deliberately not consulted. It is written
 * when the sticker is placed, and a drag never updates it, so it can name a
 * panel the sticker left long ago. Measuring against that stale panel is what
 * left ➕ Bigger stuck (no room in a panel the sticker was no longer in) and
 * let ➖ Smaller jump the sticker back across the page. Where the sticker is
 * now is where its edges are.
 *
 * A panel from the page layout is drawn, not saved, and has no id (the
 * stickers package places into one with `panelId: null`), so no id can answer
 * for those either way.
 * @param {object} object
 * @param {{ id: string | null, x: number, y: number, w: number, h: number }[]} panels
 * @returns {{ id: string | null, x: number, y: number, w: number, h: number } | null}
 */
export function panelAround(object, panels) {
  if (!Array.isArray(panels) || panels.length === 0) return null;
  if (!object || typeof object !== 'object') return null;
  return bestPanel(object, panels);
}

/** How far a picture may be nudged off a panel frame and still be its background. */
const BACKGROUND_SLOP = 2;

/**
 * Is this picture a Background: a picture painted over a whole panel, its box
 * the panel's frame? The same rule the renderer's backgroundFrame uses: an
 * unturned picture matching one effective panel frame (with 2 units of slack,
 * so a background nudged by the arrow keys is still that panel's background),
 * and not saved as belonging to a different panel. A picture placed as an
 * Object or a Character elsewhere is not a Background and can be sized.
 * @param {object} object
 * @param {{ id?: string | null, x: number, y: number, w: number, h: number }[]} panels
 * @returns {boolean}
 */
export function isBackgroundPicture(object, panels) {
  if (!object || object.type !== 'image' || !Array.isArray(panels)) return false;
  const rotation = Number(object.rotation);
  if (Number.isFinite(rotation) && rotation % 360 !== 0) return false;
  const x = Number(object.x);
  const y = Number(object.y);
  const w = Number(object.w);
  const h = Number(object.h);
  if (![x, y, w, h].every(Number.isFinite)) return false;
  const frame = panels.find((one) => one
    && Math.abs(Number(one.x) - x) <= BACKGROUND_SLOP
    && Math.abs(Number(one.y) - y) <= BACKGROUND_SLOP
    && Math.abs(Number(one.w) - w) <= BACKGROUND_SLOP
    && Math.abs(Number(one.h) - h) <= BACKGROUND_SLOP);
  if (!frame) return false;
  // The same saved-panel check backgroundFrame makes: a picture told it belongs
  // to another panel is not this panel's background.
  if (typeof object.panelId === 'string' && frame.id && frame.id !== object.panelId) return false;
  return true;
}

/**
 * Can ➕ Bigger and ➖ Smaller be offered for this object? A sticker, a
 * character, or a picture that is not a Background.
 * @param {object} object
 * @param {{ x: number, y: number, w: number, h: number }[]} [panels] `page.panels`, or the layout's frames
 * @returns {boolean}
 */
export function canSize(object, panels = []) {
  if (!object) return false;
  if (object.type === 'sticker' || object.type === 'character') return true;
  if (object.type === 'image') return !isBackgroundPicture(object, panels);
  return false;
}

/** Floating-point slack when checking a rounded box against its frame. */
const SIZE_EPS = 1e-9;

/** Is this displayed box wholly inside the frame? */
function boundsFit(bounds, frame) {
  return bounds.x >= frame.x - SIZE_EPS && bounds.y >= frame.y - SIZE_EPS
    && bounds.x + bounds.w <= frame.x + frame.w + SIZE_EPS
    && bounds.y + bounds.h <= frame.y + frame.h + SIZE_EPS;
}

/**
 * How far a character may grow, as a scale factor, keeping the displayed feet
 * fixed: the displayed ink scales about that point, so each frame edge it is
 * heading towards gives one ceiling.
 * @param {{ x: number, y: number, w: number, h: number }} bounds displayed ink bounds
 * @param {{ x: number, y: number }} anchor displayed feet
 * @param {{ x: number, y: number, w: number, h: number }} frame
 * @returns {number}
 */
function growthFactor(bounds, anchor, frame) {
  let max = Infinity;
  const axis = (anchorAt, minAt, maxAt, frameMin, frameMax) => {
    if (minAt < anchorAt) {
      const room = anchorAt - frameMin;
      const span = anchorAt - minAt;
      if (span > 0) max = Math.min(max, room / span);
    }
    if (maxAt > anchorAt) {
      const room = frameMax - anchorAt;
      const span = maxAt - anchorAt;
      if (span > 0) max = Math.min(max, room / span);
    }
  };
  axis(anchor.x, bounds.x, bounds.x + bounds.w, frame.x, frame.x + frame.w);
  axis(anchor.y, bounds.y, bounds.y + bounds.h, frame.y, frame.y + frame.h);
  return max;
}

/**
 * Keep a box's saved x/y as whole page units when it is unturned (as before),
 * and preserve three decimals when it is turned so its rotated feet point is
 * not nudged by rounding.
 * @param {number} value
 * @param {unknown} rotation
 * @returns {number}
 */
function sizeCoordinate(value, rotation) {
  const deg = Number(rotation) || 0;
  if (deg % 360 === 0) return Math.round(value);
  return Math.round(value * 1000) / 1000;
}

/**
 * Nudge a rounded box minimally inside its frame when rounding pushed it a
 * fraction of a unit over an edge.
 * @param {object} object
 * @param {{ x: number, y: number, w: number, h: number }} bounds
 * @param {{ x: number, y: number, w: number, h: number }} frame
 * @param {string} style
 * @returns {{ x: number, y: number } | null}
 */
function shiftInside(object, bounds, frame, style) {
  let dx = 0;
  let dy = 0;
  if (bounds.w <= frame.w + SIZE_EPS) {
    if (bounds.x < frame.x - SIZE_EPS) dx = frame.x - bounds.x;
    else if (bounds.x + bounds.w > frame.x + frame.w + SIZE_EPS) dx = frame.x + frame.w - (bounds.x + bounds.w);
  }
  if (bounds.h <= frame.h + SIZE_EPS) {
    if (bounds.y < frame.y - SIZE_EPS) dy = frame.y - bounds.y;
    else if (bounds.y + bounds.h > frame.y + frame.h + SIZE_EPS) dy = frame.y + frame.h - (bounds.y + bounds.h);
  }
  if (!dx && !dy) return { x: object.x, y: object.y };
  const x = sizeCoordinate(object.x + dx, object.rotation);
  const y = sizeCoordinate(object.y + dy, object.rotation);
  const next = { ...object, x, y };
  return boundsFit(characterInkBounds(next, style), frame) ? { x, y } : null;
}

/**
 * The character branch of sizePatch: measure the displayed ink, keep the
 * displayed feet fixed, and stop the turned bounds at the panel (or page).
 * @param {object} object a character object
 * @param {1 | -1} direction
 * @param {{ id: string | null, x: number, y: number, w: number, h: number }[]} panels
 * @param {{ width: number, height: number }} page
 * @param {object | string | object[] | null} comic
 * @returns {{ x: number, y: number, w: number, h: number } | null}
 */
function sizeCharacterPatch(object, direction, panels, page, comic) {
  const w = Number(object.w);
  const h = Number(object.h);
  if (!(w > 0) || !(h > 0)) return null;
  const style = characterStyleOf(object, comic);
  const short = Math.min(w, h);
  if (direction < 0 && short <= STICKER_MIN_SIDE) return null;
  const pageBox = page || PAGE_SIZE;
  const pageW = Number(pageBox.width);
  const pageH = Number(pageBox.height);
  if (!(pageW > 0) || !(pageH > 0)) return null;
  const nowBounds = characterInkBounds(object, style);
  const anchor = characterFeet(object);
  const panel = panelAround(nowBounds, panels);
  const frame = panel && sitsInside(nowBounds, panel)
    ? panel
    : { x: 0, y: 0, w: pageW, h: pageH };
  let factor = direction > 0 ? SIZE_STEP : 1 / SIZE_STEP;
  if (direction > 0) {
    const limit = growthFactor(nowBounds, anchor, frame);
    if (Number.isFinite(limit)) factor = Math.min(factor, limit);
    if (!(factor > 0)) return null;
  } else {
    factor = Math.max(factor, STICKER_MIN_SIDE / short);
  }
  // Rounded dimensions can leave the exact factor by half a unit; ease the
  // factor back a touch until the displayed bounds really fit.
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const nw = Math.round(w * factor);
    const nh = Math.round(h * factor);
    if (nw < 1 || nh < 1) return null;
    if (direction > 0 ? (nw <= w || nh <= h) : (nw >= w || nh >= h)) return null;
    const flat = { ...object, x: 0, y: 0, w: nw, h: nh };
    const offset = characterFeet(flat);
    const x = sizeCoordinate(anchor.x - offset.x, object.rotation);
    const y = sizeCoordinate(anchor.y - offset.y, object.rotation);
    const next = { ...object, x, y, w: nw, h: nh };
    const bounds = characterInkBounds(next, style);
    if (boundsFit(bounds, frame)) return { x, y, w: nw, h: nh };
    if (direction < 0) {
      const moved = shiftInside(next, bounds, frame, style);
      if (moved) return { x: moved.x, y: moved.y, w: nw, h: nh };
    }
    factor *= 0.995;
    if (!(factor > 0)) return null;
  }
  return null;
}

/**
 * The patch for one press of ➕ Bigger (+1) or ➖ Smaller (-1) on a sticker, a
 * character or a picture set as Character or Object (never a Background).
 *
 * A sticker grows or shrinks about its centre; a character and a picture grow
 * or shrink about their displayed bottom middle, so a character's feet stay on
 * the same line and a picture keeps resting on the same edge. For a character
 * the displayed point accounts for rotation about x,y, flips and tip/turn, and
 * the panel limit is measured on the displayed, turned ink box (for block-world
 * and modern figures that is the drawn figure, not its taller empty box). Both
 * sides scale by the same factor and are rounded to whole page units. Flips and
 * turns are never touched. Two limits bend the step rather than refuse it, so a
 * press never overshoots:
 *
 *   - the panel it sits in — the one it covers most right now, never the
 *     panel id it was saved with (see panelAround) — which may shrink the
 *     step to just fit the nearest edge. That limit only applies to a sticker
 *     that already sat wholly inside that panel: a sticker left hanging over
 *     an edge on purpose just scales about its centre, where the child put it,
 *     and is held only to the page itself (it may never grow past the sheet).
 *     On a page with no panel under it, the page frame is the limit instead;
 *   - STICKER_MIN_SIDE on its shorter side, which may shrink the step to land
 *     exactly there instead of under it.
 *
 * A press with nowhere to go returns null, which the bar shows as a disabled
 * button. A sticker turned with Turn or Tip is measured by the box the format
 * stores for it (unrotated), as snapping measures it, and keeps its turn.
 * @param {object} object a format v1 object
 * @param {1 | -1} direction +1 grows it, -1 shrinks it
 * @param {{ id: string | null, x: number, y: number, w: number, h: number }[]} panels `page.panels`, or the layout's own frames
 * @param {{ width: number, height: number }} [page] the comic's page size
 * @param {object | string | object[] | null} [comic] the comic (or the character's style), to read a character's ink rows
 * @returns {{ x: number, y: number, w: number, h: number } | null} null when it cannot move that way
 */
export function sizePatch(object, direction, panels, page = PAGE_SIZE, comic = null) {
  if (!canSize(object, panels)) return null;
  if (object.type === 'character') return sizeCharacterPatch(object, direction, panels, page, comic);
  // A sticker scales about its centre; a character or a picture about its
  // bottom middle, so the feet (or the bottom edge) stay on the same line.
  const footed = object.type !== 'sticker';
  const w = Number(object.w);
  const h = Number(object.h);
  if (!(w > 0) || !(h > 0)) return null;
  const short = Math.min(w, h);
  const panel = panelAround(object, panels);
  const pageBox = page || PAGE_SIZE;
  // The frame the thing is kept inside, or null when it is free to grow
  // past a panel edge it was already over.
  const frame = (panel && sitsInside(object, panel) ? panel : null)
    || (panel ? null : { x: 0, y: 0, w: pageBox.width, h: pageBox.height });
  const cx = Number(object.x) + w / 2;
  const cy = Number(object.y) + h / 2;
  const bottom = Number(object.y) + h;
  let factor = direction > 0 ? SIZE_STEP : 1 / SIZE_STEP;
  if (direction > 0) {
    if (frame) {
      // How far it may grow before an edge leaves the panel: twice the room
      // left of the centre sideways (and up and down for a sticker); a
      // bottom-anchored thing only grows upward, into the room above its feet.
      const roomX = (2 * Math.min(cx - frame.x, frame.x + frame.w - cx)) / w;
      const roomY = footed
        ? (bottom - frame.y) / h
        : (2 * Math.min(cy - frame.y, frame.y + frame.h - cy)) / h;
      factor = Math.min(factor, roomX, roomY);
    } else if (footed) {
      // Hanging over a panel edge on purpose: no panel holds it, but the page
      // still does. Growing up from its feet, kept between the page's sides.
      const roomX = (2 * Math.min(cx, pageBox.width - cx)) / w;
      const roomY = bottom / h;
      factor = Math.min(factor, roomX, roomY);
    } else {
      // Hanging over a panel edge on purpose: no panel holds it, but the page
      // still does. A sticker must never grow past the sheet it is drawn on -
      // a step that would is cut back to the page, and a press at the page's
      // own size closes Bigger instead of growing it off the edge.
      factor = Math.min(factor, pageBox.width / w, pageBox.height / h);
    }
  } else {
    if (short <= STICKER_MIN_SIDE) return null; // already as small as it goes
    factor = Math.max(factor, STICKER_MIN_SIDE / short);
  }
  const nw = Math.round(w * factor);
  const nh = Math.round(h * factor);
  if (nw < 1 || nh < 1) return null;
  // Nothing left to give at this edge: the button closes instead of nudging.
  if (direction > 0 ? (nw <= w || nh <= h) : (nw >= w || nh >= h)) return null;
  let x = Math.round(cx - nw / 2);
  let y = footed ? Math.round(bottom - nh) : Math.round(cy - nh / 2);
  // Rounding may put a rounded corner half a unit over an edge it just fit.
  if (frame && nw <= frame.w) x = Math.round(Math.min(Math.max(x, frame.x), frame.x + frame.w - nw));
  if (frame && nh <= frame.h) y = Math.round(Math.min(Math.max(y, frame.y), frame.y + frame.h - nh));
  return { x, y, w: nw, h: nh };
}

/**
 * The characters a list of objects needs: the ones they show, and the ones a
 * flipbook's actors move. One place, so a paste and a picture's poses agree.
 * @param {object[]} objects
 * @returns {Set<string>}
 */
export function pastedCharacterIds(objects) {
  const ids = new Set();
  for (const object of objects || []) {
    if (!object) continue;
    if (object.type === 'character' && typeof object.characterId === 'string') ids.add(object.characterId);
    for (const id of actorCharacterIds(object)) ids.add(id);
  }
  return ids;
}

/**
 * The characters and picture entries that copied objects need, so a paste
 * into another comic (or after an undo) can bring them back.
 *
 * A character that only moves as a flipbook actor comes along too, or the
 * pasted cartoon would name a character the comic does not have.
 *
 * A picture character is only usable with its poses, and every pose is a
 * picture of its own, so those hashes come along too.
 * @param {object[]} objects
 * @param {object} comic
 * @returns {{ characters: object[], assets: object[] }}
 */
export function clipboardNeeds(objects, comic) {
  const characterIds = pastedCharacterIds(objects);
  // A picture sticker shows a picture just like an image object, so its
  // asset comes along with the paste (format v6). A flipbook's actors are
  // objects too, so the picture a picture-sticker actor shows comes along
  // (a 🌟 sticker moved by a flipbook used to be left behind).
  const hashes = new Set();
  for (const object of objects || []) {
    for (const hash of objectPictureHashes(object)) hashes.add(hash);
  }
  const characters = comic.characters.filter((c) => characterIds.has(c.id));
  for (const character of characters) collectPoseHashes(character, hashes);
  return JSON.parse(JSON.stringify({
    characters,
    assets: [...hashes].map((h) => comic.assets[h]).filter(Boolean),
  }));
}

/**
 * Add the picture hashes of a character's poses to a set.
 * @param {{ poses?: { hash?: string }[] }} character
 * @param {Set<string>} hashes
 */
export function collectPoseHashes(character, hashes) {
  const poses = character && Array.isArray(character.poses) ? character.poses : [];
  for (const pose of poses) {
    if (pose && typeof pose.hash === 'string' && pose.hash) hashes.add(pose.hash);
  }
  return hashes;
}

/**
 * Does anything a paste will add — an image object or a picture character —
 * show this picture?
 * @param {object[]} pasted the complete new objects the paste will add
 * @param {{ id?: string, poses?: { hash: string }[] }[]} characters the
 *   characters the paste brings with it
 * @param {string} hash
 * @returns {boolean}
 */
export function pastedUses(pasted, characters, hash) {
  if (pasted.some((o) => objectPictureHashes(o).includes(hash))) return true;
  // A picture character may be on the page or moving as a flipbook actor.
  const ids = pastedCharacterIds(pasted);
  return (characters || []).some((c) => ids.has(c.id)
    && Array.isArray(c.poses) && c.poses.some((pose) => pose.hash === hash));
}

/**
 * Can this object be pasted, given what the comic has or will get?
 * @param {object} object
 * @param {Set<string>} characterIds characters the comic will have
 * @param {Set<string>} hashes pictures the comic will have
 */
export function pasteable(object, characterIds, hashes) {
  if (object.type === 'character') return characterIds.has(object.characterId);
  // Every picture the object uses, actors of a flipbook included: a pasted
  // flipbook whose actor's picture is missing could not be valid.
  const pictures = objectPictureHashes(object);
  if (pictures.length) return pictures.every((hash) => hashes.has(hash));
  return true;
}
