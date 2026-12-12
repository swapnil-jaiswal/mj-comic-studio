/**
 * The pen name: "By ___" on the cover title (wave 2, C13).
 *
 * A comic a child shows to the world carries their pen name and not the name
 * they live with, so the words are asked for, never guessed: the box is empty
 * until the child types in it, and the hint beside it says what it is for.
 *
 * Where the name lives: in the comic, and nowhere else. The cover's byline is
 * an ordinary caption on page 1 - a ribbon-banner title reading "By Ada" - so
 * it is drawn by the same renderer as every other title, on the screen, in the
 * Read viewer, in the PNG, in the PDF and in print, and it travels with the
 * comic into a save, a `.comic` file and a backup because it is part of the
 * comic. It is found again by its own `byline` field: page 1 holds at most one
 * byline, and nothing else carries that field. An empty name means no byline
 * caption at all, which is why nothing at all is shown.
 *
 * Everything here is one Undo step: typing a name adds the byline, changing it
 * retypes it, clearing it takes it away, and one Ctrl+Z puts the last one back.
 *
 * No DOM, no Fabric.js and no clock beyond the comic's own `updatedAt`, so the
 * rules can be tested in Node.
 */
import { createObject } from '../../../format/comic.js';
import { effectivePanels } from '../../panels/effective.js';
import { readingOrder } from '../../publish/panelOrder.js';
import { addObject, removeObject, updateObject } from '../../../core/edits.js';
import { defaultFancy } from './looks.js';

/** The longest pen name, in characters. Longer typing stops being taken. */
export const PEN_MAX = 24;
/** What every byline starts with, in the child's own words. */
export const BYLINE_PREFIX = 'By ';
/** The hint under the box: a pen name, never the name they live with. */
export const PEN_HINT = 'Use a pen name, not your real name.';
/** The words on the box, for a screen reader and for the child. */
export const PEN_LABEL = 'Your pen name';
/** The frame with no panels at all: the page inside this margin, in page units. */
const PAGE_MARGIN = 40;
/** The byline's own share of the cover frame: its height, its width, its gap. */
const BYLINE_HEIGHT_SHARE = 0.09;
const BYLINE_WIDTH_SHARE = 0.5;
const BYLINE_GAP_SHARE = 0.03;

/**
 * A name as it is kept: one line, no runs of spaces, no "By" in front (the
 * byline writes that itself), and never longer than PEN_MAX.
 * @param {unknown} raw
 * @returns {string}
 */
export function cleanPen(raw) {
  if (typeof raw !== 'string') return '';
  const oneLine = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  const withoutBy = oneLine.replace(/^by[\s:]+/i, '').trim();
  return withoutBy.slice(0, PEN_MAX).trim();
}

/**
 * The words drawn on the cover for a name: "By Ada", or nothing at all for an
 * empty name (an empty byline is never made, so nothing is shown).
 * @param {string} name
 * @returns {string}
 */
export function bylineTextOf(name) {
  const clean = cleanPen(name);
  return clean ? `${BYLINE_PREFIX}${clean}` : '';
}

/**
 * The byline caption of a page, or null when it has none.
 * @param {object} page
 * @returns {object | null}
 */
export function findByline(page) {
  const objects = page && Array.isArray(page.objects) ? page.objects : [];
  for (const object of objects) {
    if (object && object.byline === true && object.type === 'caption') return object;
  }
  return null;
}

/**
 * The pen name saved in this comic, or '' when it has none. This is the one
 * place the name is read from - a card that shows the name (the End card) asks
 * this and nothing else.
 * @param {object | null | undefined} comic
 * @returns {string}
 */
export function penNameOf(comic) {
  const pages = comic && Array.isArray(comic.pages) ? comic.pages : [];
  const byline = findByline(pages[0]);
  if (!byline) return '';
  const text = typeof byline.text === 'string' ? byline.text : '';
  return cleanPen(text.replace(new RegExp(`^${BYLINE_PREFIX.trim()}\\s+`, 'i'), ''));
}

/**
 * The frame the cover title is written across: page 1's first panel in reading
 * order, else (a page with no panels) the page inside its margin. The same
 * frame the hero title uses, so a byline always sits on the panel the title is
 * on.
 * @param {object} comic
 * @param {object} page
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function coverFrame(comic, page) {
  const frames = effectivePanels(comic, page);
  if (Array.isArray(frames) && frames.length > 0) {
    const order = readingOrder(frames);
    const first = frames[order.length > 0 ? order[0] : 0];
    if (first && Number.isFinite(first.w) && Number.isFinite(first.h)) {
      return { x: first.x, y: first.y, w: first.w, h: first.h };
    }
  }
  const size = comic && comic.page ? comic.page : { width: 1240, height: 1754 };
  return {
    x: PAGE_MARGIN,
    y: PAGE_MARGIN,
    w: Math.max(1, size.width - PAGE_MARGIN * 2),
    h: Math.max(1, size.height - PAGE_MARGIN * 2),
  };
}

/**
 * The byline caption for a name: "By Ada" on the gold ribbon banner, across the
 * bottom of the cover frame, so it never covers the title at the top. Words
 * already standing there are not covered either: the banner sits just above
 * them, unless that would lift it into the top half.
 * @param {string} name
 * @param {{ x: number, y: number, w: number, h: number }} frame
 * @param {object[]} [objects] what is on the page already
 * @returns {object}
 */
export function bylineObject(name, frame, objects = []) {
  const f = frame && Number.isFinite(frame.w) && Number.isFinite(frame.h) ? frame : { x: 0, y: 0, w: 1240, h: 800 };
  const h = Math.max(24, Math.round(f.h * BYLINE_HEIGHT_SHARE));
  const w = Math.max(60, Math.round(f.w * BYLINE_WIDTH_SHARE));
  const gap = Math.round(f.h * BYLINE_GAP_SHARE);
  const x = Math.round(f.x + (f.w - w) / 2);
  const bottom = Math.round(f.y + f.h - h - gap);
  let y = bottom;
  const words = (Array.isArray(objects) ? objects : [])
    .filter((o) => o && (o.type === 'caption' || o.type === 'bubble'))
    .sort((a, b) => b.y - a.y);
  for (const o of words) {
    if (o.x < x + w && o.x + o.w > x && o.y < y + h && o.y + o.h > y) y = Math.round(o.y - h - gap / 2);
  }
  if (y < f.y + f.h / 2) y = bottom;
  return createObject('caption', {
    x,
    y,
    w,
    h,
    text: bylineTextOf(name),
    align: 'center',
    // The ribbon banner is the cover's own subtitle look, so a byline reads as
    // part of the cover and not as a caption the child put there.
    fancy: defaultFancy('ribbon'),
    // How the byline is found again (findByline): the only object with it.
    byline: true,
  });
}

/**
 * Save a pen name in the comic, in ONE Undo step: the byline caption on page 1
 * is added, retyped or taken away, and nothing else on the page moves.
 * @param {{ comic: object, stack: { sealLast: () => void, transaction: (label: string, fn: () => void) => void, execute: (cmd: object) => void } }} editor
 * @param {unknown} raw
 * @returns {boolean} false when the name was already this one (nothing written)
 */
export function setPenName(editor, raw) {
  const name = cleanPen(raw);
  if (!editor || !editor.comic || !editor.stack) return false;
  const comic = editor.comic;
  if (name === penNameOf(comic)) return false;
  const page = Array.isArray(comic.pages) ? comic.pages[0] : null;
  if (!page) return false;
  const byline = findByline(page);
  editor.stack.sealLast();
  editor.stack.transaction('pen name', () => {
    if (!name) {
      if (byline) editor.stack.execute(removeObject(comic, page.id, byline.id));
      return;
    }
    if (byline) {
      editor.stack.execute(updateObject(comic, page.id, byline.id, { text: bylineTextOf(name) }, 'pen name'));
      return;
    }
    editor.stack.execute(addObject(comic, page.id, bylineObject(name, coverFrame(comic, page), page.objects)));
  });
  editor.stack.sealLast();
  return true;
}

/**
 * The hook the Fancy title panel is given (fancy/panel.js `pen` option): read
 * the name this comic holds, and change it. Built here so the panel never has
 * to know the editor or the comic. The hook is for the comic that is open now:
 * a box left half typed while another comic opens must not sign that one.
 * @param {{ comic: object, stack: object }} editor
 * @returns {{ name: () => string, change: (raw: unknown) => boolean }}
 */
export function penHook(editor) {
  const comic = editor.comic;
  return {
    name: () => penNameOf(comic),
    change: (raw) => editor.comic === comic && setPenName(editor, raw),
  };
}
