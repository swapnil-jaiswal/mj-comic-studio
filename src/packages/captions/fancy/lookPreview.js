/**
 * The "WOW" on every look tile (wave 2, C28).
 *
 * A child picks a look by its name and its emoji today, which says what the
 * look is called but not what it will look like. Each look's tile therefore
 * carries a small picture of the word WOW drawn by the app's own title
 * renderer (render.js, buildFancyParts): the very code that draws a real title
 * on a page, so the picture cannot promise something the page will not do.
 *
 * The word is drawn ONCE per look and kept for the rest of the session (a look
 * never changes: its starting colours and curve come from looks.js), so the
 * panel can be opened and closed as often as a child likes without drawing
 * again. Drawing waits for the bundled comic font, so the first tile shows the
 * real lettering and not a fallback face.
 *
 * Nothing here reads the child's caption: a preview is the look alone. A
 * preview that cannot be drawn (a browser without canvas) leaves the tile with
 * its words and no picture, which is a tile the child can still press.
 */
import * as fabric from 'fabric';
import { defaultFancy } from './looks.js';
import { buildFancyParts, fancyFontReady } from './render.js';

/** The word every tile shows. */
export const PREVIEW_TEXT = 'WOW';
/**
 * The box the preview is drawn in, in CSS pixels (the tile shows it at this
 * same width, 110 px - wave 5, P7). It was 132 x 64: the drawn box was wider
 * than the word, so most of the tile's picture was empty and the WOW came out
 * narrower than its label. At 110 x 64 the box is about the word's own shape,
 * so the WOW fills more of the 110 px strip the tile shows.
 */
export const PREVIEW_W = 110;
export const PREVIEW_H = 64;
/**
 * The preview is drawn at twice its shown size, so it is sharp on a phone, and
 * always at the same size whatever the screen: one drawing serves every screen.
 */
export const PREVIEW_SCALE = 2;

/** @type {Map<string, string>} look id -> the drawn picture, once per session */
const drawn = new Map();
/** @type {Map<string, Promise<string | null>>} the drawing in flight, per look */
const inFlight = new Map();

/**
 * The caption object a preview draws: the look's own starting colours and
 * curve, and the word WOW. A plain object, so a test can read it in Node.
 * @param {string} lookId
 * @returns {{ id: string, type: 'caption', text: string, fancy: object, x: number, y: number, w: number, h: number }}
 */
export function lookPreviewObject(lookId) {
  return {
    id: `fancy-look-${lookId}`,
    type: 'caption',
    text: PREVIEW_TEXT,
    fancy: defaultFancy(lookId),
    x: 0,
    y: 0,
    w: PREVIEW_W,
    h: PREVIEW_H,
  };
}

/** @type {boolean | null} whether this browser draws on a canvas at all */
let canvasWorks = null;

/**
 * Whether a canvas can be drawn on here. Asked once and remembered: a browser
 * without one (a test runner, an old phone) leaves every tile with its words.
 * @returns {boolean}
 */
function canDraw() {
  if (canvasWorks !== null) return canvasWorks;
  try {
    const probe = document.createElement('canvas');
    canvasWorks = Boolean(probe.getContext && probe.getContext('2d'));
  } catch {
    canvasWorks = false;
  }
  return canvasWorks;
}

/**
 * Draw one preview with Fabric, off-screen, and hand back a PNG data URL.
 * The temporary canvas is freed straight away, the way a page thumbnail is
 * (renderPageImage, canvas/view.js).
 * @param {object} object the caption from lookPreviewObject
 * @returns {Promise<string | null>}
 */
async function drawPreview(object) {
  if (typeof document === 'undefined' || !canDraw()) return null;
  // The bundled comic font first: the tile must show the lettering a page uses.
  await fancyFontReady();
  const el = document.createElement('canvas');
  const canvas = new fabric.StaticCanvas(el, {
    width: PREVIEW_W,
    height: PREVIEW_H,
    enableRetinaScaling: false,
    renderOnAddRemove: false,
    backgroundColor: '',
  });
  try {
    const parts = buildFancyParts(fabric, object, { w: object.w, h: object.h });
    if (parts.length === 0) return null;
    canvas.add(...parts);
    canvas.renderAll();
    return canvas.toDataURL({ format: 'png', multiplier: PREVIEW_SCALE });
  } finally {
    await canvas.dispose();
  }
}

/**
 * The picture of one look, `data:` URL, or null when it cannot be drawn. The
 * first ask draws it; every later ask - and every ask made while it is still
 * being drawn - gets the same one, so a look is drawn once.
 * @param {string} lookId
 * @param {(object: object) => (string | null | Promise<string | null>)} [render]
 *   how to draw it; the browser uses Fabric, a test can hand back a stub
 * @returns {Promise<string | null>}
 */
export function lookPreviewUrl(lookId, render = drawPreview) {
  const kept = drawn.get(lookId);
  if (kept !== undefined) return Promise.resolve(kept);
  const started = inFlight.get(lookId);
  if (started !== undefined) return started;
  // The drawing starts on the next turn of the loop, so the promise below is
  // already in `inFlight` when it runs: a second ask made in the same breath
  // joins it instead of drawing again.
  const job = Promise.resolve().then(async () => {
    try {
      const url = await render(lookPreviewObject(lookId));
      if (typeof url === 'string' && url) {
        drawn.set(lookId, url);
        return url;
      }
      return null;
    } catch {
      // A tile with no picture is still a tile: the words say what the look is.
      return null;
    } finally {
      inFlight.delete(lookId);
    }
  });
  inFlight.set(lookId, job);
  return job;
}

/**
 * The picture element for one look tile: empty until the drawing is ready, then
 * the picture. `alt` is empty because the look's name is written beside it in
 * the same button, so a screen reader reads the words once and the picture not
 * at all.
 * @param {string} lookId
 * @returns {HTMLImageElement}
 */
export function lookPreviewPicture(lookId) {
  const img = document.createElement('img');
  img.className = 'w2-r12-look-pic';
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.decoding = 'async';
  void lookPreviewUrl(lookId).then((url) => {
    if (url) img.src = url;
  });
  return img;
}

/**
 * Forget every drawing. Only a test calls this: in the app a look never
 * changes, so a drawing kept for the session is never wrong.
 */
export function forgetLookPreviews() {
  drawn.clear();
  inFlight.clear();
}
