/**
 * The "Make my cover title" start: a Hero title across the top of the page-1
 * panel and an empty Ribbon subtitle under it, ready to type.
 */
import { createObject } from '../../../format/comic.js';
import { defaultFancy } from './looks.js';
import { bylineObject, findByline, penNameOf } from './pen.js';

/** What the title says when the comic has none. */
const FALLBACK_TITLE = 'My Comic';
/** Longest title put on the cover (a caption's text limit is far larger). */
const MAX_TITLE = 60;
/** The page's usual panel when no frame is given. */
const DEFAULT_FRAME = { x: 0, y: 0, w: 1240, h: 800 };

/**
 * The caption objects of a cover: [heroCaption, ribbonCaption] and, when the
 * comic has a pen name, the byline ("By Ada") as a third. They are plain
 * captions with `fancy` fields; the caller adds them (one undo step) to the
 * page.
 * @param {{ title?: string, pages?: object[] }} comic
 * @param {object} [page] page 1: a byline already on it is not made twice
 * @param {{ x: number, y: number, w: number, h: number }} [panelFrame] the page-1 panel
 * @returns {object[]} [heroCaption, ribbonCaption] (and the byline, when named)
 */
export function coverTitleObjects(comic, page, panelFrame) {
  const f = panelFrame && Number.isFinite(panelFrame.w) && Number.isFinite(panelFrame.h)
    ? panelFrame : DEFAULT_FRAME;
  const fx = Number.isFinite(f.x) ? f.x : 0;
  const fy = Number.isFinite(f.y) ? f.y : 0;
  const margin = Math.round(f.w * 0.05);
  const w = Math.max(40, Math.round(f.w - margin * 2));
  const heroH = Math.max(30, Math.round(f.h * 0.24));
  const ribbonH = Math.max(20, Math.round(f.h * 0.1));
  const gap = Math.round(f.h * 0.02);
  const title = typeof comic?.title === 'string' && comic.title.trim().length > 0
    ? comic.title.trim().slice(0, MAX_TITLE) : FALLBACK_TITLE;
  const top = fy + Math.round(f.h * 0.03);
  // Both titles start exactly as a new title from the Fancy panel does
  // (defaultFancy): the hero on the gold swatch with its dark outline (B5), the
  // ribbon on the gold banner. One list of starting points, so the cover and the
  // panel cannot drift apart.
  const hero = createObject('caption', {
    x: fx + margin,
    y: top,
    w,
    h: heroH,
    text: title,
    align: 'center',
    fancy: defaultFancy('hero'),
  });
  const ribbon = createObject('caption', {
    x: fx + margin,
    y: top + heroH + gap,
    w,
    h: ribbonH,
    text: '',
    align: 'center',
    fancy: defaultFancy('ribbon'),
  });
  // A comic that already has a pen name (the Fancy panel's "Your pen name" box,
  // C13) gets its byline with the title, unless the page already carries one:
  // the byline is the cover's own third line, an ordinary caption that draws
  // "By Ada" on the gold banner at the bottom of the same panel.
  const made = [hero, ribbon];
  const pen = penNameOf(comic);
  if (pen && !findByline(page)) made.push(bylineObject(pen, f, page && page.objects));
  return made;
}
