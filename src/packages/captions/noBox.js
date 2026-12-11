/**
 * "No box" captions: words written straight on the picture (F4, piece D1).
 *
 * A caption is a coloured box with words in it. A child may want the words of
 * "Story title" or "Later that night..." to sit on the drawing itself, as a
 * comic's cover does. That is `box: 'none'`: no paper and no box line, just the
 * letters - so the letters get a thin outline and a colour that reads on the
 * picture (see contrast.js).
 *
 * Everything here is DATA or arithmetic, because it has to hold for the screen,
 * the PNG, the PDF and print alike: a function turns the child's tap into the
 * smallest patch one updateObject() command carries.
 */
import { fontFamily } from '../../core/fonts.js';
import { canvasMeasure, wrapLines } from '../../core/textFit.js';
import { CAPTION_LINE_HEIGHT, CAPTION_MIN_FONT, CAPTION_PAD } from './words.js';

/** The `box` value that draws no paper at all. */
export const NO_BOX = 'none';

/** Space kept between a snapped caption and its panel's edge, in page units. */
export const SNAP_MARGIN = 24;

/**
 * The share of its panel a caption is widened to when it becomes a Fancy title:
 * big cover lettering needs room, and a caption narrower than this reads as a
 * small box with tiny letters in it (final check, Fable 3).
 */
export const FANCY_WIDTH_SHARE = 0.75;

/** How many letter sizes the fit may try before it keeps the smallest one. */
const FIT_PASSES = 4;

/**
 * The thin letter outline a "No box" caption is given automatically: the same
 * width as the "Black" and "White" buttons of the style panel, so it is the
 * outline the child already knows, switched on.
 */
export const NO_BOX_OUTLINE_WIDTH = 3;

/** The three snap buttons, in the order they appear in the panel. */
export const SNAP_PLACES = Object.freeze([
  Object.freeze({ id: 'top', label: '⬆ Top', text: 'Top' }),
  Object.freeze({ id: 'bottom', label: '⬇ Bottom', text: 'Bottom' }),
  Object.freeze({ id: 'corner', label: '↖ Corner', text: 'Corner' }),
]);

/**
 * The two ready-made "No box" looks. They are data like the presets of
 * presets.js: a small patch over the caption's own fields, applied in one
 * command, so no look id is ever saved in the comic.
 *
 * "Story title" writes no words at all: the title of a comic is the child's.
 * "Place and time" writes no words either - its example ("Later that night…")
 * is a placeholder in the panel, never typed into the caption.
 *
 * `place` says where the look puts the caption and, when the look's letters are
 * a fixed size, that the box must be measured again to hold them: `at` is the
 * edge or corner a snap button would use, `fit` is the letter size to fit.
 * snapPatch() reads both, so one tap widens the caption as far as its panel
 * allows *and* moves it, in the same command.
 */
export const NO_BOX_LOOKS = Object.freeze([
  Object.freeze({
    id: 'story-title',
    label: 'Story title',
    emoji: '💥',
    hint: 'Big letters across the top of the panel. Type the title.',
    patch: Object.freeze({ box: NO_BOX, fontSize: 80, bold: true, align: 'center' }),
    place: Object.freeze({ at: 'top', fit: Object.freeze({ fontSize: 80, bold: true }) }),
  }),
  Object.freeze({
    id: 'place-time',
    label: 'Place and time',
    emoji: '🕰',
    hint: 'Small letters in the corner. Type the place and time, like "Later that night…".',
    patch: Object.freeze({ box: NO_BOX, fontSize: 28, align: 'left' }),
    place: Object.freeze({ at: 'corner', fit: Object.freeze({ fontSize: 28, bold: false }) }),
  }),
]);

/**
 * Is this object a caption whose words sit straight on the picture?
 * @param {object} object
 * @returns {boolean}
 */
export function isNoBox(object) {
  return !!object && typeof object === 'object' && object.box === NO_BOX;
}

/**
 * Does this caption draw its paper (a Rect or a torn Path) this time? A "No
 * box" caption draws neither, and so draws no box line either: the whole frame
 * part is left out, not merely made transparent.
 * @param {object} object
 * @returns {boolean}
 */
export function drawsPaper(object) {
  return !isNoBox(object);
}

/**
 * The patch a tap on "No box" writes: the paper goes, the letter outline comes
 * on thin, and the letters take the ink that reads on the picture. One command,
 * so one Undo puts the box and its colours back.
 * @param {object} object the caption as it is now
 * @param {{ color: string, outlineColor: string }} ink from contrast.chooseInk()
 * @returns {object} a patch for one updateObject() command
 */
export function noBoxPatch(object, ink) {
  /** @type {Record<string, unknown>} */
  const patch = { box: NO_BOX };
  const colour = ink && typeof ink.color === 'string' ? ink.color : '#ffffff';
  const outline = ink && typeof ink.outlineColor === 'string' ? ink.outlineColor : '#000000';
  if (object.color !== colour) patch.color = colour;
  if (object.outlineColor !== outline) patch.outlineColor = outline;
  if (Number(object.outlineWidth) !== NO_BOX_OUTLINE_WIDTH) patch.outlineWidth = NO_BOX_OUTLINE_WIDTH;
  return patch;
}

/**
 * The patch the "Pick for me" button writes on any caption: the letters' colour
 * and their outline, chosen from the picture. Kept as the same field names the
 * style panel already writes, so the child can change the colour afterwards.
 * @param {object} object
 * @param {{ color: string, outlineColor: string }} ink from contrast.chooseInk()
 * @returns {object}
 */
export function pickPatch(object, ink) {
  /** @type {Record<string, unknown>} */
  const patch = {};
  if (object.color !== ink.color) patch.color = ink.color;
  if (object.outlineColor !== ink.outlineColor) patch.outlineColor = ink.outlineColor;
  if (Number(object.outlineWidth) !== NO_BOX_OUTLINE_WIDTH) patch.outlineWidth = NO_BOX_OUTLINE_WIDTH;
  return patch;
}

/**
 * The frame of the panel an object sits in, in page units, or null.
 *
 * The panel is asked for by the object's own `panelId` first; a caption the
 * child placed inside neither panel (or on a page of one panel with no frames)
 * falls back to its nearest panel on the page. A page with no panels at all
 * answers null and the snap buttons do nothing.
 * @param {object} page
 * @param {object} object
 * @returns {{ x: number, y: number, w: number, h: number } | null}
 */
export function frameFor(page, object) {
  const panels = page && Array.isArray(page.panels) ? page.panels.filter((p) => p && Number.isFinite(p.w) && Number.isFinite(p.h)) : [];
  if (panels.length === 0) return null;
  const own = object && object.panelId ? panels.find((p) => p.id === object.panelId) : null;
  const panel = own || nearestPanel(panels, object);
  return panel ? { x: panel.x, y: panel.y, w: panel.w, h: panel.h } : null;
}

/**
 * The panel whose middle is closest to the object's middle.
 * @param {object[]} panels
 * @param {object} object
 * @returns {object}
 */
function nearestPanel(panels, object) {
  const cx = (Number(object && object.x) || 0) + (Number(object && object.w) || 0) / 2;
  const cy = (Number(object && object.y) || 0) + (Number(object && object.h) || 0) / 2;
  let best = panels[0];
  let bestAt = Infinity;
  for (const panel of panels) {
    const dx = panel.x + panel.w / 2 - cx;
    const dy = panel.y + panel.h / 2 - cy;
    const at = dx * dx + dy * dy;
    if (at < bestAt) {
      bestAt = at;
      best = panel;
    }
  }
  return best;
}

/** One page unit, rounded and never negative zero. */
function round(value) {
  const r = Math.round(value * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

/** The space a caption keeps from its panel's edge, never more than a quarter of it. */
function marginOf(frame) {
  return Math.max(0, Math.min(SNAP_MARGIN, frame.w / 4, frame.h / 4));
}

/** A frame with a usable size, or null. */
function usable(frame) {
  if (!frame || typeof frame !== 'object') return null;
  const x = Number(frame.x);
  const y = Number(frame.y);
  const w = Number(frame.w);
  const h = Number(frame.h);
  if (![x, y, w, h].every((value) => Number.isFinite(value)) || w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

/**
 * A measure of the caption's own letters, taken from the browser's canvas the
 * same way the renderer takes it (src/core/textFit.js), so the box is measured
 * with the letters that will be drawn in it. Null in a build with no DOM (a unit
 * test measures with its own function instead) - then nothing is fitted.
 * @param {object} object
 * @param {boolean} bold
 * @returns {((s: string, fontSize: number) => number) | null}
 */
function measureFor(object, bold) {
  if (typeof document === 'undefined') return null;
  try {
    const measure = canvasMeasure(fontFamily(object && object.font), bold ? 'bold' : 'normal');
    // A canvas that cannot measure (a stand-in DOM) answers 0 for everything;
    // a fit made of those numbers would shrink a caption to nothing.
    return measure('M', 100) > 0 ? measure : null;
  } catch {
    return null;
  }
}

/**
 * The box a caption's words need inside a panel at a fixed letter size, the
 * shape the "Story title" and "Place and time" looks are written in.
 *
 * The order is the one a child expects: widen first so the words fit on one
 * line, then grow taller so they fit on more lines, and only shrink the letters
 * when the panel itself is too small for them at that size. The box never
 * leaves the panel: it keeps SNAP_MARGIN from its edges.
 *
 * @param {object} object the caption as it is now (its words, its box)
 * @param {{ x: number, y: number, w: number, h: number }} frame the panel
 * @param {{ fontSize: number, bold?: boolean }} spec the look's letter size
 * @param {(s: string, fontSize: number) => number} [measure] page units per string
 * @returns {{ w: number, h: number, fontSize: number } | null} null when there is
 *   nothing to fit (no box, no words, no measure)
 */
export function wordsFit(object, frame, spec, measure) {
  const panel = usable(frame);
  const size0 = Number(spec && spec.fontSize);
  if (!panel || !(Number.isFinite(size0) && size0 > 0)) return null;
  const text = typeof object?.text === 'string' ? object.text : '';
  if (text.trim().length === 0) return null;
  const m = typeof measure === 'function' ? measure : measureFor(object, spec.bold === true || object.bold === true);
  if (!m) return null;
  const margin = marginOf(panel);
  // The panel's own inner box: the caption may grow this far and no further.
  const maxW = Math.max(1, panel.w - margin * 2);
  const maxH = Math.max(1, panel.h - margin * 2);
  const haveW = Math.max(1, Number(object.w) || 1);
  const haveH = Math.max(1, Number(object.h) || 1);
  let size = size0;
  /** @type {{ w: number, h: number, fontSize: number } | null} */
  let kept = null;
  for (let pass = 0; pass < FIT_PASSES; pass += 1) {
    // One line's worth of letters, plus the padding the renderer keeps.
    const oneLine = Math.ceil(m(text, size) + CAPTION_PAD * 2);
    const w = Math.max(1, Math.min(maxW, Math.max(haveW, oneLine)));
    const lines = wrapLines(text, Math.max(1, w - CAPTION_PAD * 2), size, m);
    const needH = Math.ceil(lines.length * size * CAPTION_LINE_HEIGHT + CAPTION_PAD * 2);
    kept = { w, h: Math.min(maxH, Math.max(haveH, needH)), fontSize: size };
    if (needH <= maxH) return kept;
    // Even the tallest box the panel allows cannot hold these lines at this
    // size: smaller letters, and measure them again.
    const next = Math.max(CAPTION_MIN_FONT, Math.floor(size * (maxH / needH)) - 1);
    if (!(next < size)) return kept;
    size = next;
  }
  return kept;
}

/**
 * Where a snap puts a caption: the place itself, and the letter size a look has
 * to fit. A snap button passes 'top' | 'bottom' | 'corner'; a look passes
 * `{ at, fit }`, so the same call both moves and widens it.
 * @param {string | { at?: string, fit?: { fontSize: number, bold?: boolean } }} place
 * @returns {{ at: string, fit: ({ fontSize: number, bold?: boolean } | null) }}
 */
function snapPlace(place) {
  if (place && typeof place === 'object') {
    return { at: typeof place.at === 'string' ? place.at : 'top', fit: place.fit || null };
  }
  return { at: typeof place === 'string' ? place : 'top', fit: null };
}

/**
 * The patch that moves a caption to an edge or corner of a panel, keeping its
 * size: "⬆ Top" centres it across the panel's top edge, "⬇ Bottom" across its
 * foot, "↖ Corner" puts it in the top-left corner. Every position keeps
 * SNAP_MARGIN from the panel's edge and never leaves the panel.
 *
 * A look whose letters are a fixed size also asks to be fitted (`fit`): the
 * caption is then widened - and, if it must be, grown taller - so its words sit
 * inside the box, and the letters shrink only when the panel is too small to
 * hold them. Without `fit` the size is never touched, so a snap button is still
 * only a move.
 * @param {object} object
 * @param {{ x: number, y: number, w: number, h: number }} frame
 * @param {string | { at?: string, fit?: { fontSize: number, bold?: boolean } }} place
 * @param {(s: string, fontSize: number) => number} [measure] for a unit test
 * @returns {{ x: number, y: number, w?: number, h?: number, fontSize?: number }}
 *   a patch for one updateObject() command
 */
export function snapPatch(object, frame, place, measure) {
  const { at, fit: spec } = snapPlace(place);
  const fit = spec ? wordsFit(object, frame, spec, measure) : null;
  const w = Math.max(1, Number(fit ? fit.w : object.w) || 1);
  const h = Math.max(1, Number(fit ? fit.h : object.h) || 1);
  const margin = Math.max(0, Math.min(SNAP_MARGIN, frame.w / 4, frame.h / 4));
  const left = frame.x + margin;
  const right = frame.x + frame.w - margin - w;
  const top = frame.y + margin;
  const bottom = frame.y + frame.h - margin - h;
  /**
   * A caption wider or taller than its panel keeps the panel's top-left corner:
   * the far edge is then behind the near one, and the near edge always wins.
   */
  const fitIn = (value, near, far) => Math.max(near, Math.min(value, Math.max(near, far)));
  /** @type {{ x: number, y: number, w?: number, h?: number, fontSize?: number }} */
  let patch;
  if (at === 'bottom') {
    patch = { x: round(fitIn(left + (frame.w - margin * 2 - w) / 2, left, right)), y: round(fitIn(bottom, top, bottom)) };
  } else if (at === 'corner') {
    patch = { x: round(fitIn(left, left, right)), y: round(fitIn(top, top, bottom)) };
  } else {
    patch = { x: round(fitIn(left + (frame.w - margin * 2 - w) / 2, left, right)), y: round(fitIn(top, top, bottom)) };
  }
  if (fit) {
    patch.w = round(w);
    patch.h = round(h);
    // Only a size the panel forced smaller is written: the look's own size is
    // already in the same command, and the same value twice is noise.
    if (fit.fontSize !== Number(spec.fontSize)) patch.fontSize = fit.fontSize;
  }
  return patch;
}

/**
 * The patch that widens a caption to about FANCY_WIDTH_SHARE of its panel and
 * centres it left to right, for the moment it becomes a Fancy title: cover
 * lettering drawn in a narrow box is cover lettering nobody can read.
 *
 * A caption already that wide is left alone (null), so the same tap on a second
 * look changes the look only. The height, the place down the panel and the
 * child's own sizing are kept.
 * @param {object} object
 * @param {{ x: number, y: number, w: number, h: number }} frame the panel (or page)
 * @returns {{ w: number, x: number } | null}
 */
export function fancyWidthPatch(object, frame) {
  const panel = usable(frame);
  if (!panel) return null;
  const margin = marginOf(panel);
  const have = Math.max(1, Number(object && object.w) || 1);
  const target = Math.min(Math.max(1, panel.w - margin * 2), Math.round(panel.w * FANCY_WIDTH_SHARE));
  if (!(target > have + 0.5)) return null;
  const centred = panel.x + (panel.w - target) / 2;
  const x = Math.max(panel.x + margin, Math.min(centred, panel.x + panel.w - margin - target));
  return { w: round(target), x: round(x) };
}
