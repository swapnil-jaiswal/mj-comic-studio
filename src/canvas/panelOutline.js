/**
 * The blue line round the panel the next thing goes into (plan C7).
 *
 * A child who has chosen something, or who has just tapped a panel, should be
 * able to see which panel the next caption or picture will land in. One blue
 * line - the same blue the app already uses for what is chosen (the handles in
 * canvas/page.js, #2f6fdf) - goes round that panel.
 *
 * The line is painted on Fabric's top layer: the canvas the browser keeps over
 * the page and on which Fabric draws handles, the marquee and a pencil stroke.
 * Nothing else in the app ever reads that layer, so the line can never be in a
 * page-strip thumbnail, an export, Read my comic, the page JSON or an undo
 * step, and it is not an object, so it cannot be chosen, moved or saved.
 *
 * Which panel: the same answer a background picture or a new caption gets
 * (core/placeInPanel.js) - the panel of the chosen thing, else the panel the
 * child tapped last, else nothing at all.
 */
import { effectivePanels } from '../packages/panels/effective.js';
import { frameAt, targetFrame } from '../core/placeInPanel.js';
import { rememberPanel } from '../packages/images/paste.js';

/** The blue of a chosen thing (canvas/page.js): no new colour is invented. */
export const OUTLINE_COLOUR = '#2f6fdf';

/** How thick the line is, in screen pixels: as thick as a chosen thing's border. */
export const OUTLINE_WIDTH = 3;

/**
 * @typedef {{ x: number, y: number, w: number, h: number }} Box  screen pixels
 * @typedef {{ id: string | null, x: number, y: number, w: number, h: number }} Frame  page units
 */

/**
 * Is a drawing tool in charge of the page right now?
 *
 * The drawing package puts `drawing-on` on the body while it owns the page
 * (src/packages/drawing/index.js), the same flag the dock reads. The line is
 * gone while the child draws: they are making a picture, not choosing a panel,
 * and a blue box over the paper would be in the way.
 * @returns {boolean}
 */
export function drawingNow() {
  return typeof document !== 'undefined'
    && Boolean(document.body)
    && document.body.classList.contains('drawing-on');
}

/**
 * The frame the blue line goes round, or null when nothing names one.
 *
 * - The chosen thing's panel: its own `panelId`, else the frame its middle is
 *   in - exactly what targetFrame (core/placeInPanel.js) answers for a new
 *   caption or a pasted background, so the line never points at a panel those
 *   would not use.
 * - Nothing chosen: the panel under the last tap, looked up the same way a
 *   picture dropped at that spot is placed.
 * - A panel remembered for this page (the AI picture dialog sets one,
 *   images/paste.js) is named too: it is the panel the child chose.
 * - Nothing of those: null, and no line. A page with no panels at all (the
 *   cover, a fresh page before a layout is picked) never gets one.
 *
 * @param {object} comic
 * @param {object} page  the page on screen
 * @param {{ selected?: object[], point?: { x: number, y: number } | null, rememberedId?: string | null }} [where]
 * @returns {Frame | null}
 */
export function outlineFrame(comic, page, where = {}) {
  const opts = where || {};
  const frames = effectivePanels(comic, page);
  if (!frames.length) return null;
  const selected = Array.isArray(opts.selected) ? opts.selected.filter(Boolean) : [];
  const rememberedId = typeof opts.rememberedId === 'string' && opts.rememberedId ? opts.rememberedId : null;
  // Something is chosen: its panel wins over any tap, as it does for a picture
  // pasted with Ctrl+V.
  if (selected.length) return targetFrame(comic, page, { selected, rememberedId });
  const tapped = frameAt(frames, opts.point);
  if (tapped) return tapped;
  if (rememberedId) return targetFrame(comic, page, { rememberedId });
  return null;
}

/**
 * The child tapped the page at `point`: the panel under the finger is the panel
 * the next thing goes into, so it becomes the panel remembered for this page -
 * the same memory the AI picture dialog keeps (images/paste.js) - and a picture
 * pasted afterwards lands there instead of in the biggest panel.
 *
 * A tap in the margin names no panel and remembers nothing. A frame that comes
 * from the page's layout carries no id (packages/panels/effective.js), so there
 * is nothing to remember for it either; the point is still handed back, so the
 * line can go round the panel the child tapped.
 *
 * @param {import('../core/editor.js').Editor} editor
 * @param {{ x: number, y: number } | null | undefined} point  page units
 * @returns {{ x: number, y: number } | null} the tap, or null when it was in no panel
 */
export function noteTap(editor, point) {
  if (!editor || !editor.comic) return null;
  const page = editor.currentPage;
  if (!page) return null;
  const x = Number(point && point.x);
  const y = Number(point && point.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const frame = frameAt(effectivePanels(editor.comic, page), { x, y });
  if (!frame) return null;
  if (frame.id) rememberPanel(editor.currentPageId, frame.id);
  return { x, y };
}

/**
 * A frame as a box on the top layer, in the pixels of the page as drawn.
 * Turning and zooming are read from the canvas's own viewport transform, so a
 * zoomed page keeps the line on its panel.
 * @param {Frame} frame  page units
 * @param {object} canvas  a fabric.Canvas
 * @returns {Box | null} null when the box has no area
 */
export function screenBox(frame, canvas) {
  const vpt = (canvas && canvas.viewportTransform) || [1, 0, 0, 1, 0, 0];
  const sx = Number(vpt[0]) || 1;
  const sy = Number(vpt[3]) || 1;
  const x = Number(frame.x) * sx + Number(vpt[4] || 0);
  const y = Number(frame.y) * sy + Number(vpt[5] || 0);
  const w = Number(frame.w) * sx;
  const h = Number(frame.h) * sy;
  if (![x, y, w, h].every((n) => Number.isFinite(n)) || w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

/**
 * How many device pixels the browser gives the top layer for each pixel the
 * child sees (2 on a retina phone, 1 on the laptop).
 * @param {object} canvas
 * @returns {number}
 */
function retinaScale(canvas) {
  const scale = canvas && typeof canvas.getRetinaScaling === 'function' ? Number(canvas.getRetinaScaling()) : 1;
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

/**
 * The blue line on the top layer.
 *
 * It paints itself after every paint of the page (Fabric's own `after:render`),
 * and after Fabric has wiped the top layer for a marquee or a pencil stroke, so
 * the line is never left behind in the wrong place and never left off.
 */
export class PanelOutline {
  /**
   * @param {object} canvas  a fabric.Canvas
   * @param {() => (Frame | null)} frameFor  the frame to go round right now
   * @param {() => boolean} [hidden]  true while the line must not show
   */
  constructor(canvas, frameFor, hidden = drawingNow) {
    this.canvas = canvas;
    this.frameFor = typeof frameFor === 'function' ? frameFor : () => null;
    this.hidden = typeof hidden === 'function' ? hidden : drawingNow;
    /** The box last painted on the top layer, or null. */
    this.drawn = null;
    this.onAfterRender = (event) => this.afterRender(event && event.ctx);
    if (canvas && typeof canvas.on === 'function') canvas.on('after:render', this.onAfterRender);
  }

  /**
   * The page has been painted, or Fabric has repainted the top layer for a
   * marquee or a stroke: put the line where it belongs now.
   * @param {CanvasRenderingContext2D} [ctx] the context that was just painted
   */
  afterRender(ctx) {
    const canvas = this.canvas;
    if (!canvas || !canvas.contextTop) return;
    if (ctx === canvas.contextTop) {
      // Fabric wiped the whole top layer before drawing its own things on it,
      // so our line went with it.
      this.drawn = null;
      this.paint();
      return;
    }
    // The page itself (or a picture of it for a thumbnail) was painted. The top
    // layer may or may not have been wiped, so take our own line away first.
    this.erase();
    this.paint();
  }

  /** Paint the line again from the model, for a tap that names another panel. */
  refresh() {
    this.erase();
    this.paint();
  }

  /** Draw the line where it belongs now, if anywhere. */
  paint() {
    const canvas = this.canvas;
    const ctx = canvas && canvas.contextTop;
    if (!ctx) return;
    const frame = this.hidden() ? null : this.frameFor();
    const box = frame ? screenBox(frame, canvas) : null;
    if (!box) return;
    const scale = retinaScale(canvas);
    ctx.save();
    if (typeof ctx.setTransform === 'function') ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.strokeStyle = OUTLINE_COLOUR;
    ctx.lineWidth = OUTLINE_WIDTH;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.stroke();
    ctx.restore();
    this.drawn = box;
  }

  /** Take the line away, if it is there. */
  erase() {
    const box = this.drawn;
    this.drawn = null;
    const ctx = this.canvas && this.canvas.contextTop;
    if (!box || !ctx || typeof ctx.clearRect !== 'function') return;
    const scale = retinaScale(this.canvas);
    // A little wider than the line, so a half-drawn edge goes too.
    const pad = OUTLINE_WIDTH;
    ctx.save();
    if (typeof ctx.setTransform === 'function') ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(box.x - pad, box.y - pad, box.w + pad * 2, box.h + pad * 2);
    ctx.restore();
  }
}
