/**
 * Export package (plan A5): save a page as a picture, or read the whole comic
 * in a big, calm reader.
 *
 * Nothing here edits the comic except "Make another episode", which starts a
 * brand new comic (so it goes through editor.loadComic(), not the undo stack:
 * a new episode is a new document, not an edit of the old one).
 *
 * Both tools are one-shot, so they open a panel and never stay pressed.
 */
import { registry } from '../../core/registry.js';
import { renderPageImage } from '../../canvas/view.js';
import { DEFAULT_SCALE, exportAllPngs, renderPagePng } from './pages.js';
import { pngFileName, zipFileName } from './names.js';
import { nextEpisodeComic, nextEpisodeNumber } from './episode.js';
import { printCss, printImageWidth } from './printLayout.js';
import { openViewer } from '../flipbook/viewer.js';
import { objectCentre } from '../flipbook/place.js';
import { offerFile, isPhoneView } from '../../core/shareFile.js';
import { mountMotion, pageHasMotion } from './motion/layer.js';
import { createReveal, motionGroups, revealPlan, stopOf, COVER_FADE_MS } from './motion/reveal.js';
import { createReadAloud, pageWords, stopWords } from './readAloud.js';
import { prefersReducedMotion, watchHidden } from './motion/presets.js';
import {
  END_WORDS,
  FULLSCREEN_WORDS,
  START_WORDS,
  backToPageWords,
  endCardActions,
  endCardLines,
  fullscreenPossible,
  readingBarShown,
} from './theEnd.js';
import { penNameOf } from '../captions/fancy/pen.js';
import { fancyFontReady } from '../captions/fancy/render.js';
import '../../ui/w2-R1.css';

const STYLE_ID = 'export-style';

/**
 * A picture with nothing in it: the layers above the bottom one carry this and
 * their own moving things, so they never paint over the layer below.
 */
const CLEAR_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const CSS = `
.export-popover {
  position: fixed; top: 84px; left: 50%; transform: translateX(-50%);
  z-index: 9100; width: min(340px, 92vw);
  padding: 18px; border: 3px solid #2f2a3f; border-radius: 18px;
  background: #fffdf4; color: #2f2a3f;
  font: 18px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
}
.export-popover-title { margin: 0 0 10px; font-size: 22px; }
.export-big, .export-pill {
  font: inherit; cursor: pointer;
  border: 3px solid #2f2a3f; border-radius: 14px;
}
.export-big { display: block; width: 100%; margin: 10px 0; padding: 14px 16px; font-size: 22px; background: #ffe066; color: #2f2a3f; }
.export-pill { padding: 10px 18px; font-size: 18px; background: #fff3b0; color: #2f2a3f; }
.export-big:hover, .export-pill:hover { background: #ffd43b; }
.export-big:disabled, .export-pill:disabled { opacity: 0.5; cursor: progress; }
.export-small {
  display: block; width: 100%; margin-top: 8px; padding: 8px;
  font: inherit; background: none; border: none; color: #5a5470; cursor: pointer;
  text-decoration: underline;
}
.export-popover-status { min-height: 1.4em; margin: 6px 0 0; font-size: 16px; }
.export-popover-status[data-kind="error"] { color: #b3261e; font-weight: 700; }

.export-reader {
  position: fixed; inset: 0; z-index: 9000; display: flex; flex-direction: column;
  background: #17151f; color: #f6f2ff; outline: none;
  font: 18px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.export-reader-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; }
.export-reader-count { font-size: 22px; font-weight: 700; letter-spacing: 0.04em; }
.export-reader-stage {
  position: relative; flex: 1 1 auto; min-height: 0;
  display: flex; align-items: center; justify-content: center; padding: 0 12px;
}
.export-reader-page {
  max-width: 100%; max-height: 100%; border-radius: 8px; background: #ffffff;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
}
.export-reader-page.export-loading { opacity: 0.25; }
.export-reader-note {
  position: absolute; left: 50%; bottom: 4px; transform: translateX(-50%);
  margin: 0; font-size: 16px; color: #ffd43b; text-align: center;
}
.export-reader-bar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
  gap: 10px; padding: 12px 16px 16px;
}
.export-reader-bar .export-big { width: auto; min-width: 150px; margin: 0; font-size: 24px; }
.export-reader .export-pill { background: #2c2740; color: #f6f2ff; border-color: #f6f2ff; }
.export-reader .export-pill:hover { background: #3d3658; }
.export-reader .export-pill:disabled { opacity: 0.4; }

.export-print-sheet { display: none; }
.export-dialog {
  border: 3px solid #2f2a3f; border-radius: 18px; padding: 22px;
  background: #fffdf4; color: #2f2a3f; max-width: min(420px, 92vw);
  font: 18px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.export-dialog::backdrop { background: rgba(10, 8, 18, 0.7); }
.export-dialog-text { margin: 0 0 16px; font-size: 22px; }
.export-dialog-buttons { display: flex; flex-wrap: wrap; gap: 10px; justify-content: flex-end; }
.export-dialog .export-big { width: auto; margin: 0; }
.export-dialog .export-pill { background: #fff3b0; }
`;

/** Inject the package's stylesheet once. */
function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @param {string} label
 * @param {string} className
 * @returns {HTMLButtonElement}
 */
function makeButton(label, className) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = label;
  return b;
}

/** Let the browser paint before a long draw, so text and buttons update. */
function breathe() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * What the ✖ button says and does while a file is being made.
 *
 * A phone can stop a long job, and the button is the only thing on screen that
 * can: it stays live and reads "Stop". On the laptop nothing changed - the
 * close button is simply disabled until the file is made, as it always was.
 *
 * @param {boolean} phone
 * @param {boolean} busy
 * @returns {{ label: string, disabled: boolean, stops: boolean }}
 */
export function closeButtonPlan(phone, busy) {
  if (!phone) return { label: '✖ Close', disabled: busy, stops: false };
  return { label: busy ? '✖ Stop' : '✖ Close', disabled: false, stops: busy };
}

// ---------------------------------------------------------------------------
// "Picture" tool: a small panel with one page, or every page.
// ---------------------------------------------------------------------------

/** @type {null | (() => void)} */
let closePicturePanel = null;

/**
 * @param {import('../../core/editor.js').Editor} editor
 */
function openPicturePanel(editor) {
  ensureStyle();
  if (closePicturePanel) {
    closePicturePanel();
    return;
  }
  const pop = el('div', 'export-popover');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Save a picture');
  const heading = el('h2', 'export-popover-title', '🖼️ Save a picture');
  // On a phone the one page comes first and says "only": it is the quick,
  // safe thing to make there, and a whole comic can take a while (plan:
  // "this page only" first on phones).
  const oneBtn = makeButton(isPhoneView() ? '🖼️ This page only' : '🖼️ This page', 'export-big');
  // A child's words: no "(zip)" — the file name is added when it is saved.
  const allBtn = makeButton('📦 All pages', 'export-big');
  const status = el('p', 'export-popover-status', '');
  status.setAttribute('aria-live', 'polite');
  // The ✖ is an ordinary button in the box's own button style (C5): a normal
  // finger-sized button, not an underlined link.
  const closeBtn = makeButton('✖ Close', 'export-pill');
  pop.append(heading, oneBtn, allBtn, status, closeBtn);
  document.body.append(pop);

  /** Set while a file is being made: the job stops after the page it is on. */
  let busy = false;
  let cancelled = false;
  /** A phone can stop a long job; the laptop's box only waits, as before. */
  const onPhone = isPhoneView();
  /** Thrown from the progress callback to stop a run of pages (pages.js). */
  const STOPPED = { stopped: true };

  const setBusy = (value) => {
    busy = value;
    cancelled = false;
    oneBtn.disabled = value;
    allBtn.disabled = value;
    const plan = closeButtonPlan(onPhone, value);
    closeBtn.disabled = plan.disabled;
    closeBtn.textContent = plan.label;
  };
  /** @param {string} text @param {string} [kind] */
  const say = (text, kind = '') => {
    status.textContent = text;
    status.dataset.kind = kind;
  };

  const onOutside = (e) => {
    const target = e.target;
    if (!(target instanceof Node) || pop.contains(target)) return;
    // The tool's own button toggles the panel; everything else closes it.
    if (target instanceof Element && target.closest('[data-tool="export-png"]')) return;
    // The "Share or save" bar sits at the bottom of the screen, outside this
    // box: tapping it must not take the box (and its message) away.
    if (target instanceof Element && target.closest('.share-offer')) return;
    close();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  function close() {
    cancelled = true;
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    pop.remove();
    closePicturePanel = null;
  }
  closePicturePanel = close;
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey, true);

  // On a phone a tap while a file is being made stops it, and nothing
  // half-made is handed over; a tap when nothing is running closes the box.
  // (On the laptop the button is disabled while it works, so it only closes.)
  closeBtn.addEventListener('click', () => {
    if (!busy) {
      close();
      return;
    }
    if (!onPhone) return;
    cancelled = true;
    say('Stopping…');
  });

  oneBtn.addEventListener('click', async () => {
    setBusy(true);
    say('Making your picture…');
    try {
      const comic = editor.comic;
      const page = editor.currentPage;
      const index = Math.max(0, comic.pages.indexOf(page));
      const blob = await renderPagePng(comic, page, { scale: DEFAULT_SCALE, assets: editor.assets });
      if (cancelled) {
        say('Stopped. Nothing was saved.');
        return;
      }
      // A phone gets a fresh "Share or save" tap; everywhere else the picture
      // lands in the downloads the moment it is made, as it always did.
      const offer = offerFile(blob, pngFileName(comic, index), { title: comic.title, say });
      say(offer
        ? 'Your picture is ready. Tap “Share or save”.'
        : `Saved ✓ Page ${index + 1} is in your downloads.`);
    } catch (e) {
      console.error(e);
      say('Sorry, that picture did not work. Try again?', 'error');
    } finally {
      setBusy(false);
    }
  });

  allBtn.addEventListener('click', async () => {
    setBusy(true);
    say('Getting your pages ready…');
    try {
      const comic = editor.comic;
      const total = comic.pages.length;
      // Stopping throws from the progress callback, which pages.js calls
      // before each page: the pages already drawn are dropped with the job.
      const onProgress = (done, count) => {
        if (cancelled) throw STOPPED;
        say(`Making page ${done} of ${count}…`);
      };
      const zip = await exportAllPngs(comic, editor.assets, onProgress);
      if (cancelled) throw STOPPED;
      const offer = offerFile(zip, zipFileName(comic), { title: comic.title, say });
      say(offer
        ? 'Your pages are ready. Tap “Share or save”.'
        : `Saved ✓ All ${total} pages are in your downloads.`);
    } catch (e) {
      if (e === STOPPED) {
        say('Stopped. Nothing was saved.');
      } else {
        console.error(e);
        say('Sorry, the zip did not work. Try one page at a time?', 'error');
      }
    } finally {
      setBusy(false);
    }
  });
}

// ---------------------------------------------------------------------------
// "Read my comic" tool: a full-screen reader.
// ---------------------------------------------------------------------------

/**
 * The buttons the reader's own bar offers on an ordinary page, left to right
 * (P3): Back, Next, Pause/Replay, the Panel by panel switch and Read to me,
 * plus 🖨️ Print on a laptop. ✨ Make another episode is The End card's own
 * choice only — it is not in the bar on an ordinary page — and a phone has no
 * printer, so it gets no Print. The phone's own top-bar buttons (From the
 * start, Full screen) join its bar after these.
 * @param {{ phone?: boolean }} [options]
 * @returns {string[]}
 */
export function readerBarButtons({ phone = false } = {}) {
  return ['back', 'next', 'pause', 'replay', 'whole', 'read', ...(phone ? [] : ['print'])];
}

/**
 * What the reader's Next button says. It names what the press will do on the
 * page being read: "Next panel ▶" while a covered stop is left there (a
 * picture, or the narration under the last one), and "Next page ▶" only when
 * that press really turns the page. Never a label that promises the next page
 * and then uncovers something on this one.
 * @param {boolean} leftOnThisPage is a covered stop left on the page being read?
 * @returns {string}
 */
export function nextWords(leftOnThisPage) {
  return leftOnThisPage ? 'Next panel ▶' : 'Next page ▶';
}

/**
 * What the reader's counter says: the page, and — once a picture of it is on
 * screen — which picture. The title bar is not a picture, so a page opened on
 * its title bar says "Page 2 / 3" with no panel part, and the first press
 * changes those words ("Page 2 / 3 · Panel 1 of 3") instead of repeating them.
 *
 * The "Page X / Y" part stays exactly as it always was: the protected Read
 * test looks for "2 / 3".
 * @param {number} pageAt the page being read, numbered from 1
 * @param {number} pages how many pages the comic has
 * @param {null | { shown: number, total: number }} place
 *   the pictures of this page, or null while it is read whole
 * @returns {string}
 */
export function counterWords(pageAt, pages, place) {
  const words = `Page ${pageAt} / ${pages}`;
  if (!place || !(place.shown >= 1)) return words;
  const at = Math.min(place.shown, place.total);
  return `${words} · Panel ${at} of ${place.total}`;
}

/**
 * The gap left around the panel the reader is reading, so no edge of the child's
 * drawing ever touches the screen's own edge (C8). It is the 12 px of page the
 * crop keeps around the frame plus 12 px of dark stage beyond that (P4).
 */
const FRAME_MARGIN = 24;

/**
 * How much of the enlarged page is kept around the stop's frame, in screen
 * pixels (P4): the panel frame and its own line sit inside this window, and the
 * dark stage shows beyond it. Without the crop the white page margin ran from
 * the panel to the buttons.
 */
const FRAME_CROP_PAD = 12;

/**
 * The most the page picture is ever enlarged (C8). Past this the picture turns
 * blurry, so a small panel stays 3x and simply leaves more room around it.
 */
export const MAX_PAGE_ZOOM = 3;

/**
 * Where the page has to move, and how much to enlarge it, for one reading stop
 * to fill the stage above the buttons (C8).
 *
 * The page is drawn once and then transformed: the picture's own box, the
 * covers over it and the moving things over those all take the same slide and
 * scale, so they move as one picture. Every number is in screen pixels for the
 * stage, worked out from the panel's own frame in page units.
 *
 * @param {{ x: number, y: number, w: number, h: number }} rect the stop's frame, in page units
 * @param {{ width: number, height: number }} pageSize the comic's page, in page units
 * @param {{ left: number, top: number, width: number, height: number }} box
 *   the page picture as it sits in the stage, before any move
 * @param {{ width: number, height: number }} room the space to fill (the stage)
 * @returns {null | { scale: number, x: number, y: number }}
 */
export function frameMove(rect, pageSize, box, room) {
  if (!rect || !pageSize || !box || !room) return null;
  const pageW = Number(pageSize.width);
  const pageH = Number(pageSize.height);
  if (!(pageW > 0) || !(pageH > 0) || !(box.width > 0) || !(box.height > 0)) return null;
  const w = (Number(rect.w) || 0) / pageW;
  const h = (Number(rect.h) || 0) / pageH;
  if (!(w > 0) || !(h > 0)) return null;
  const panelW = w * box.width;
  const panelH = h * box.height;
  if (!(panelW > 0) || !(panelH > 0)) return null;
  // The room the panel may fill, and never more than 3x the picture.
  const roomW = Math.max(1, Number(room.width) - FRAME_MARGIN * 2);
  const roomH = Math.max(1, Number(room.height) - FRAME_MARGIN * 2);
  const scale = Math.min(MAX_PAGE_ZOOM, roomW / panelW, roomH / panelH);
  // The panel's own middle goes to the middle of the stage, at that size.
  const left = (Number(room.width) - panelW * scale) / 2;
  const top = (Number(room.height) - panelH * scale) / 2;
  const x = ((Number(rect.x) || 0) / pageW) * box.width;
  const y = ((Number(rect.y) || 0) / pageH) * box.height;
  return {
    scale,
    x: left - Number(box.left) - x * scale,
    y: top - Number(box.top) - y * scale,
  };
}

/** @type {null | (() => void)} */
let closeReaderOverlay = null;

/**
 * @param {import('../../core/editor.js').Editor} editor
 */
function openReader(editor) {
  ensureStyle();
  if (closeReaderOverlay) return;

  const overlay = el('div', 'export-reader');
  overlay.tabIndex = -1;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Reading your comic');

  const top = el('div', 'export-reader-top');
  const counter = el('span', 'export-reader-count', 'Page 1 / 1');
  counter.setAttribute('aria-live', 'polite');
  // Back to the first page, once the child has left it (C27). It takes no room
  // on page 1, so the reader opens exactly as it always did.
  const startBtn = makeButton(START_WORDS, 'export-pill');
  startBtn.title = 'Go back to the first page';
  startBtn.hidden = true;
  // Full screen, only where the browser really has it (C10): an iPhone's
  // browser cannot, and gets no button rather than one that does nothing.
  const canFullscreen = fullscreenPossible(document);
  const fullBtn = makeButton(FULLSCREEN_WORDS, 'export-pill');
  const closeBtn = makeButton('✖ Close', 'export-pill');
  // A phone's top bar keeps the counter and Close, exactly as it always had: a
  // second row of words there would squeeze the page. The two new buttons join
  // the reader's own bar instead, where the reading buttons already wrap. On the
  // laptop both fit beside Close in its one row.
  const onPhone = isPhoneView();
  const newButtons = [startBtn, ...(canFullscreen ? [fullBtn] : [])];
  const topActions = el('div', 'export-reader-top-actions');
  topActions.append(...newButtons);
  top.append(counter, ...(onPhone ? [] : [topActions]), closeBtn);

  const stage = el('div', 'export-reader-stage');
  const img = document.createElement('img');
  img.className = 'export-reader-page export-loading';
  img.alt = 'Comic page';
  const note = el('p', 'export-reader-note', '');
  // On The End card the note sits at the card's top; a card that scrolls (a
  // phone held sideways) brings it back into view whenever it has news.
  if (typeof MutationObserver === 'function') {
    new MutationObserver(() => {
      if (!note.textContent || !note.closest('.export-reader-end')) return;
      if (typeof note.scrollIntoView === 'function') note.scrollIntoView({ block: 'nearest' });
    }).observe(note, { childList: true, characterData: true, subtree: true });
  }
  stage.append(img, note);

  const bar = el('div', 'export-reader-bar');
  const backBtn = makeButton('◀ Back', 'export-big');
  const nextBtn = makeButton('Next page ▶', 'export-big');
  // Only a page with something moving shows these two (the plan: Pause / Replay
  // in Read only). Hidden, they take no room, so a still page's bar is the same
  // as it always was.
  const pauseBtn = makeButton('Pause', 'export-pill');
  const replayBtn = makeButton('Replay', 'export-pill');
  pauseBtn.hidden = true;
  replayBtn.hidden = true;
  // Panel by panel is the reader's own setting: it is never written into the
  // comic, so a page is shown whole again the next time it is read. The button
  // says what pressing it will do ("Panel by panel" while the page is whole,
  // "Whole page" while the panels are being uncovered), never which one is on.
  const wholeBtn = makeButton('Panel by panel', 'export-pill');
  // 🔊 Read to me (C12): there only where the browser has a voice that stays on
  // the device. Its words are the thing, not the action, so aria-pressed says
  // whether the reading is on.
  const readBtn = makeButton('🔊 Read to me', 'export-pill');
  readBtn.setAttribute('aria-pressed', 'false');
  const readAloud = createReadAloud({
    onChange: ({ on, available }) => {
      readBtn.hidden = !available;
      readBtn.setAttribute('aria-pressed', String(on));
    },
  });
  readBtn.hidden = !readAloud.available();
  const printBtn = makeButton('🖨️ Print', 'export-pill');
  // The bar's own buttons, left to right, as readerBarButtons plans them:
  // ✨ Make another episode is on The End card only (P3), and a phone gets no
  // Print (it has no printer to send a comic to).
  const barButtons = { back: backBtn, next: nextBtn, pause: pauseBtn, replay: replayBtn, whole: wholeBtn, read: readBtn, print: printBtn };
  const barIds = readerBarButtons({ phone: onPhone });
  for (const id of barIds) bar.append(barButtons[id]);
  if (onPhone) bar.append(...newButtons);


  overlay.append(top, stage, bar);

  /** page index to JPEG data URL, for the page on screen and the next one */
  const cache = new Map();
  const start = editor.comic.pages.findIndex((p) => p.id === editor.currentPageId);
  let index = start < 0 ? 0 : start;
  let token = 0;
  let busy = false;
  let resizeTimer = 0;
  let closed = false;
  /** The last finer picture, so going back and forth does not draw it again. */
  let sharp = null;
  /** Finer pictures are drawn one after another, never two at once. */
  let sharpLine = Promise.resolve();
  /** The window changed size behind The End: the page is laid out again after it. */
  let resizedBehindCard = false;

  /** How wide to draw a page so it fills the reader's height. */
  function pictureWidth() {
    const { page } = editor.comic;
    const byHeight = Math.round((stage.clientHeight - 8) * (page.width / page.height));
    return Math.max(240, Math.min(byHeight, Math.max(240, stage.clientWidth - 24)));
  }

  /**
   * How many times finer a picture is drawn while the panels are read one at a
   * time, so a panel enlarged to fill the screen stays crisp. Never finer than
   * the PDF's own pictures: past that an old laptop waits for nothing visible.
   * @returns {number}
   */
  function sharpness() {
    if (whole) return 1;
    return Math.max(1, Math.min(MAX_PAGE_ZOOM, (editor.comic.page.width * 1.5) / pictureWidth()));
  }

  /** Pages being drawn, so a page is never drawn twice at once. */
  const pending = new Map();
  /** Only one page is drawn at a time, to keep memory low (plan B7). */
  let queue = Promise.resolve();

  // --- ▶ Play cartoon: a button over each flipbook on the page ------------

  // --- Animations: one layer over the picture, and one for the panel covers --
  //
  // Both are sized and placed to sit exactly on the page picture, kept inline
  // so this file's stylesheet changes nothing outside openReader, and added
  // BEFORE the flipbook buttons so those stay on top and clickable.

  /** The moving things, drawn over the still page. */
  const motionHost = el('div');
  motionHost.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;';
  /** The panel-by-panel covers, over both the picture and the moving things. */
  const revealHost = el('div');
  revealHost.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;';
  /**
   * What the moving layers are drawn in, at the size the page had when they
   * were made. A resize scales it instead of making them again, so a move the
   * child has seen is not played twice and Pause stays pressed (C26).
   */
  const motionInner = el('div');
  motionInner.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:0 0;';
  let motionWidth = 0;
  /** How finely the layers on screen were drawn (see sharpness). */
  let motionsFiner = 1;
  motionHost.append(motionInner);
  stage.append(motionHost, revealHost);

  /**
   * The moving layers on screen: one per reading stop that has something
   * moving, so a covered panel's moves wait for it. `live` says whether that
   * layer is running now (a covered panel's is not).
   * @type {{ stop: number, layer: object, live: boolean }[]}
   */
  let motions = [];
  /** @type {null | { next(): boolean, showAll(): void, shown(): number, total(): number,
   *   panels(): { shown: number, total: number }, destroy(): void }} */
  let reveal = null;
  /** Stop a half-made layer landing after its page has gone. */
  let motionToken = 0;
  /** The tab-hidden listener, while a moving page is on screen. */
  let hiddenWatch = null;
  /** True once the child presses Pause; the tab coming back must not restart it. */
  let userPaused = false;
  /** The reader's own choice, never written into the comic. */
  let whole = true;

  /**
   * The page picture's box as it sits in the stage, with the reader's own move
   * taken off — the box the covers and the moving layers are placed on.
   *
   * The move cannot be lifted off the picture to read this, because a glide in
   * progress would keep answering the box it is gliding to; so the box it
   * answers is turned back into its own place here, with the move the browser
   * is painting at this moment. Nothing is written, so nothing can be triggered.
   * @returns {{ left: number, top: number, width: number, height: number }}
   */
  function pageBox() {
    const stageBox = stage.getBoundingClientRect();
    const imgBox = img.getBoundingClientRect();
    const view = img.ownerDocument.defaultView;
    const moved = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(img).transform : 'none';
    let scaleX = 1;
    let scaleY = 1;
    let dx = 0;
    let dy = 0;
    // The reader only ever slides and scales the page, so the matrix is
    // scale(a, d) with a slide(e, f) and no turn.
    const matrix = /matrix\(([^)]*)\)/.exec(String(moved || ''));
    if (matrix) {
      const [a, , , d, e, f] = matrix[1].split(',').map(Number);
      if (Number.isFinite(a) && a !== 0) scaleX = a;
      if (Number.isFinite(d) && d !== 0) scaleY = d;
      if (Number.isFinite(e)) dx = e;
      if (Number.isFinite(f)) dy = f;
    }
    return {
      left: imgBox.left - stageBox.left - dx,
      top: imgBox.top - stageBox.top - dy,
      width: imgBox.width / scaleX,
      height: imgBox.height / scaleY,
    };
  }

  /** Put both layers exactly on the page picture, in the stage's own coordinates. */
  function placeLayers() {
    const box = pageBox();
    for (const host of [motionHost, revealHost]) {
      // Not rounded: the covers sit on the picture's own edges, and rounding
      // would part them from it once the reader enlarges the page.
      host.style.left = `${box.left.toFixed(2)}px`;
      host.style.top = `${box.top.toFixed(2)}px`;
      host.style.width = `${box.width.toFixed(2)}px`;
      host.style.height = `${box.height.toFixed(2)}px`;
    }
    motionInner.style.transform = motionWidth > 0 && box.width > 0
      ? `scale(${(box.width / motionWidth).toFixed(5)})`
      : '';
    if (cardOpen) placeCard();
  }

  /**
   * Put The End card on the box of the page it replaces, so no part of the
   * page under it can show around it (a recap strip, a panel line, a white
   * corner): the card covers the whole page area of the reader. Its box is
   * clamped to the stage, and where the page is too small for the card's own
   * words (a phone held sideways has a short, narrow page) the card takes the
   * room the stage has, centred on the page, never past the stage's edge.
   */
  function placeCard() {
    if (!cardOpen || !card) return;
    const box = pageBox();
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    let left = Math.max(0, Math.min(box.left, W));
    let top = Math.max(0, Math.min(box.top, H));
    const right = Math.max(left, Math.min(box.left + box.width, W));
    const bottom = Math.max(top, Math.min(box.top + box.height, H));
    let w = right - left;
    let h = bottom - top;
    const comfyW = Math.min(Math.max(0, W - 8), 320);
    if (w < comfyW) {
      const centre = left + w / 2;
      w = comfyW;
      left = Math.max(0, Math.min(W - w, centre - w / 2));
    }
    card.style.left = `${left.toFixed(2)}px`;
    card.style.top = `${top.toFixed(2)}px`;
    card.style.width = `${w.toFixed(2)}px`;
    card.style.height = `${h.toFixed(2)}px`;
    // If the words still do not fit, grow around the page, up to the stage.
    if (card.scrollHeight > card.clientHeight + 1) {
      const need = Math.min(Math.max(0, H - 8), card.scrollHeight + 2);
      if (need > h) {
        const centre = top + h / 2;
        h = need;
        top = Math.max(0, Math.min(H - h, centre - h / 2));
        card.style.top = `${top.toFixed(2)}px`;
        card.style.height = `${h.toFixed(2)}px`;
      }
    }
  }

  /**
   * Take the page picture, its covers and its moving things back to the whole
   * page, at once (a turned page starts from the full picture, C8).
   */
  function clearFrame() {
    framed = null;
    for (const node of [img, motionHost, revealHost]) {
      node.style.transition = 'none';
      node.style.transform = '';
      node.style.transformOrigin = '';
    }
    // The stage clips, so the enlarged page never reaches the buttons; with the
    // whole page in it there is nothing to clip. The crop around a stop's frame
    // (P4) goes with the move.
    stage.style.overflow = '';
    playLayer.style.transition = 'none';
    playCrop = null;
    for (const node of [img, motionHost, revealHost, playLayer]) node.style.clipPath = '';
    img.removeAttribute('data-reader-frame');
    img.removeAttribute('data-reader-zoom');
    placePlayButtons();
  }

  /** The time the frame's current glide lands (0: no glide running). */
  let glideEndsAt = 0;

  /**
   * Move the page so the stop the child is reading fills the stage above the
   * buttons (C8), or put it back to the whole page.
   *
   * The covers and the moving layer take the same slide and scale as the
   * picture, so they sit on it exactly as they did before the move. A child who
   * asked for less motion is moved as a jump cut (Z1): the same framing, with
   * no transition at all.
   * @param {{ glide?: boolean }} [opts] glide: false jumps, with no transition
   */
  function applyFrame(opts = {}) {
    const glide = opts.glide !== false && !prefersReducedMotion(window);
    const rect = whole || !reveal || typeof reveal.frame !== 'function' ? null : reveal.frame();
    const box = rect ? pageBox() : null;
    const move = rect
      ? frameMove(rect, editor.comic.page, box, {
        width: stage.clientWidth,
        height: stage.clientHeight,
      })
      : null;
    if (!move) {
      clearFrame();
      return;
    }
    // The crop glides with the page (P4): the clip is part of the same move, so
    // the panel being left stays in view until the slide has carried it out.
    const transition = glide
      ? `transform ${COVER_FADE_MS}ms ease, clip-path ${COVER_FADE_MS}ms ease`
      : 'none';
    const spec = `translate(${move.x.toFixed(2)}px, ${move.y.toFixed(2)}px) scale(${move.scale.toFixed(4)})`;
    // When this glide lands; a resize before then keeps it gliding (L1).
    glideEndsAt = glide ? Date.now() + COVER_FADE_MS : 0;
    for (const node of [img, motionHost, revealHost]) {
      node.style.transition = transition;
      node.style.transformOrigin = '0 0';
      node.style.transform = spec;
    }
    // The ▶ buttons' own crop window in the stage glides with them too.
    playLayer.style.transition = glide ? `clip-path ${COVER_FADE_MS}ms ease` : 'none';
    // The ▶ buttons follow their flipbooks but keep their own size: enlarged
    // with the page they would hide the panel. They are placed after the crop
    // is known, so an edge target can be nudged inside it.
    framed = move;
    // The stage is what the child sees: an enlarged page is clipped to it, so
    // no part of the picture can paint over the buttons or the counter.
    stage.style.overflow = 'hidden';
    // P4: the enlarged page is cropped to the stop's frame plus a small pad,
    // so the dark stage shows all round the panel, not the white page margin.
    cropToFrame(rect, box, move);
    placePlayButtons({ glide });
    img.setAttribute('data-reader-frame', [rect.x, rect.y, rect.w, rect.h].map((n) => Number(n).toFixed(2)).join(','));
    img.setAttribute('data-reader-zoom', move.scale.toFixed(4));
  }

  /**
   * Crop the enlarged page stack to the stop's frame plus a small pad of the
   * page around it, in screen pixels (P4). Beyond the crop is the dark stage:
   * scaling alone left the page's own white margin running to the buttons.
   *
   * The picture, the covers and the moving things are one transformed stack,
   * so one `clip-path` in their own coordinates (divided by the zoom, because
   * the clip travels with the transform) crops them all together and they stay
   * lined up. The ▶ buttons live in the stage itself and are cropped by the
   * same window in stage pixels.
   * @param {{ x: number, y: number, w: number, h: number, kind?: string }} rect the stop's frame, in page units
   * @param {{ left: number, top: number, width: number, height: number }} box the page picture, in the stage
   * @param {{ x: number, y: number, scale: number }} move the frame's move
   */
  function cropToFrame(rect, box, move) {
    const page = editor.comic.page || {};
    const pageW = Number(page.width) > 0 ? Number(page.width) : 1;
    const pageH = Number(page.height) > 0 ? Number(page.height) : 1;
    if (!box || !(box.width > 0) || !(box.height > 0)) return;
    const pad = FRAME_CROP_PAD / move.scale;
    const fx = ((Number(rect.x) || 0) / pageW) * box.width;
    const fy = ((Number(rect.y) || 0) / pageH) * box.height;
    const fw = ((Number(rect.w) || 0) / pageW) * box.width;
    const fh = ((Number(rect.h) || 0) / pageH) * box.height;
    const left = Math.max(0, fx - pad);
    const top = Math.max(0, fy - pad);
    const right = Math.max(0, box.width - (fx + fw + pad));
    const bottom = Math.max(0, box.height - (fy + fh + pad));
    const inset = `inset(${top.toFixed(2)}px ${right.toFixed(2)}px ${bottom.toFixed(2)}px ${left.toFixed(2)}px)`;
    for (const node of [img, motionHost, revealHost]) node.style.clipPath = inset;
    const sx = box.left + move.x + fx * move.scale;
    const sy = box.top + move.y + fy * move.scale;
    const sw = fw * move.scale;
    const sh = fh * move.scale;
    const pl = Math.max(0, sx - FRAME_CROP_PAD);
    const pt = Math.max(0, sy - FRAME_CROP_PAD);
    const pr = Math.max(0, stage.clientWidth - (sx + sw + FRAME_CROP_PAD));
    const pb = Math.max(0, stage.clientHeight - (sy + sh + FRAME_CROP_PAD));
    playLayer.style.clipPath = `inset(${pt.toFixed(2)}px ${pr.toFixed(2)}px ${pb.toFixed(2)}px ${pl.toFixed(2)}px)`;
    // The same window in the stage, so a ▶ button can stay wholly inside it.
    playCrop = { left: pl, top: pt, right: stage.clientWidth - pr, bottom: stage.clientHeight - pb };
  }

  /**
   * Swap the page picture for a finer one of the same page, at the same place
   * and size, while the panels are read one at a time. The ordinary picture is
   * on screen until it is ready, and stays if it cannot be drawn.
   */
  function sharpen() {
    const finer = sharpness();
    // A reduced-motion reader still gets a crisp panel: drawing the page finer
    // is a still picture, not a move (Z1).
    if (finer <= 1 || !reveal || img.hasAttribute('data-reader-sharp')) return;
    const mine = token;
    const at = index;
    const stale = () => closed || whole || mine !== token || img.hasAttribute('data-reader-sharp');
    const width = Math.round(pictureWidth() * finer);
    // After the next page is ready, and outside its queue: a page turn never
    // waits for a finer picture of the page being left.
    const draw = async () => {
      if (stale()) return;
      const comic = editor.comic;
      const kept = sharp && sharp.at === at && sharp.width === width ? sharp.url : null;
      const url = kept || await renderPageImage(comic, comic.pages[at], {
        width,
        assets: editor.assets,
        quality: 0.8,
      });
      if (closed) return;
      sharp = { at, width, url };
      // Ready to paint before it is shown, so the page never blinks.
      const ready = new Image();
      ready.src = url;
      if (typeof ready.decode === 'function') await ready.decode();
      if (stale()) return;
      const box = pageBox();
      img.style.width = `${box.width}px`;
      img.style.height = `${box.height}px`;
      img.setAttribute('data-reader-sharp', '');
      img.src = url;
    };
    pictureFor(at + 1).catch(() => null).then(() => {
      sharpLine = sharpLine.then(draw).catch((e) => console.error(e));
    });
  }

  /** The ordinary picture is coming back: its own size decides again. */
  function unsharpen() {
    img.style.width = '';
    img.style.height = '';
    img.removeAttribute('data-reader-sharp');
  }

  /** Take the moving layers away: nothing left running, no nodes left behind. */
  function stopMotion() {
    motionToken += 1;
    if (hiddenWatch) {
      hiddenWatch();
      hiddenWatch = null;
    }
    const gone = motions;
    motions = [];
    for (const entry of gone) {
      try {
        entry.layer.destroy();
      } catch (e) {
        console.error(e);
      }
    }
    motionInner.textContent = '';
    motionWidth = 0;
    motionInner.style.width = '100%';
    motionInner.style.height = '100%';
    motionInner.style.transform = '';
    pauseBtn.hidden = true;
    replayBtn.hidden = true;
    userPaused = false;
  }

  /** Take the panel covers away. */
  function stopReveal() {
    if (reveal) {
      const gone = reveal;
      reveal = null;
      try {
        gone.destroy();
      } catch (e) {
        console.error(e);
      }
    }
    revealHost.textContent = '';
  }

  /**
   * Is a covered reading stop left on this page — a picture, or the narration
   * under the last one? That is exactly what Next does next: uncover one more
   * stop here, and only turn the page once nothing is left. A page marked
   * uncovered (or read whole) has no stops at all, so Next turns the page.
   */
  function panelsLeft() {
    if (whole || !reveal) return false;
    return reveal.shown() < reveal.total();
  }

  /**
   * Where the child is on this page, as pictures, while panel by panel is on.
   * Null when the page is being read whole (or has no pictures to count),
   * because then there is nothing to say about panels.
   * @returns {null | { shown: number, total: number }}
   */
  function panelPlace() {
    if (whole || !reveal || typeof reveal.panels !== 'function') return null;
    const { shown, total } = reveal.panels();
    if (!total) return null;
    return { shown, total };
  }

  /**
   * Say where the child is, in words a 10-year-old reads without asking:
   * "Page 2 / 3", and " · Panel 1 of 3" once a picture of that page is on
   * screen. The title bar counts as no picture, so the words change on the
   * first press instead of repeating "Panel 1" twice.
   */
  function updateCounter() {
    counter.textContent = counterWords(index + 1, editor.comic.pages.length, panelPlace());
  }

  /**
   * The Next button says what it will do next — uncover the next panel, turn
   * the page, or (on the last page, with nothing left) open The End — and the
   * switch says what pressing it will do.
   */
  function updateNext() {
    const last = editor.comic.pages.length - 1;
    const left = panelsLeft();
    // The very end is a place to stop, not a dead button (C1): on the last page,
    // once nothing is left to uncover there, Next offers the card instead. While
    // the card is up it waits: the card's own buttons are the only choices.
    // The card is the one set of choices while it is up: the bar offers no
    // second "The end ▶" (hidden, not a greyed-out button still in the way).
    const bar = readingBarShown({ cardOpen, onFirstPage: index === 0, hasMotion: motions.length > 0 });
    nextBtn.disabled = cardOpen;
    nextBtn.hidden = !bar.next;
    nextBtn.textContent = index === last && !left ? END_WORDS : nextWords(left);
    wholeBtn.textContent = whole ? 'Panel by panel' : 'Whole page';
    wholeBtn.setAttribute('data-reading', whole ? 'whole' : 'panels');
    // Its words are the action ("Whole page" while the panels are uncovered one
    // at a time), so it carries no aria-pressed: "Whole page, pressed" would
    // tell a screen reader the opposite of what is on screen.
    updateStart();
    updateBack();
    updateCounter();
  }

  /**
   * Back is there to undo one step (C25): at a later stop of this page it
   * covers that stop again, and at the first stop it opens the page before.
   * On page 1's first stop there is nothing before it, so Back stays disabled
   * there, exactly as it always did. While The End card is up, the bar's Back
   * closes the card on any page after the first, also as before.
   */
  function updateBack() {
    const firstStop = whole || !reveal || reveal.isWhole() || reveal.shown() <= 1;
    backBtn.disabled = cardOpen ? index === 0 : index === 0 && firstStop;
  }

  /**
   * "From the start" is there only after the first page (C27), and not while
   * The End is up: the card's own "Read again" does that job, so the bar shows
   * one set of choices at a time.
   */
  function updateStart() {
    startBtn.hidden = !readingBarShown({ cardOpen, onFirstPage: index === 0 }).start;
  }

  // --- The End: a card at the end of the comic (C1) -----------------------

  /** The card's element, made the first time it is opened, or null. */
  let card = null;
  /** Is the card the child is looking at on screen now? */
  let cardOpen = false;

  /**
   * The card, made once and then kept. Every button on it runs an action the
   * app already has, so a press here does exactly what the reader's own bar
   * does — nothing is copied.
   */
  function buildCard() {
    if (card) return card;
    const box = el('div', 'export-dialog export-reader-end');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'The End');
    // One inner block, centred on the card by its own auto margins: when the
    // words are taller than the card it starts at the very top instead, so the
    // heading is never pushed above the edge (see w2-R1.css).
    const inner = el('div', 'export-end-inner');
    // The heading, and the pen name read through one optional hook (C13): a
    // comic without one shows no line at all, rather than an empty "By".
    const lines = endCardLines(penNameOf(editor.comic));
    inner.append(el('h2', 'export-dialog-text', lines.heading));
    const by = el('p', 'export-end-by', lines.by);
    by.hidden = !by.textContent;
    inner.append(by);
    const buttons = el('div', 'export-end-buttons');
    for (const action of endCardActions({ phone: isPhoneView() })) {
      const b = makeButton(action.label, action.kind === 'big' ? 'export-big' : 'export-pill');
      b.addEventListener('click', () => runEndAction(action.id));
      buttons.append(b);
    }
    // A way back for a finger as well as a keyboard, without hunting for the
    // bar. It names the page it goes back to, and is an ordinary 44 px button.
    const cardBack = makeButton(backToPageWords(editor.comic.pages.length), 'export-pill');
    // No aria-label: the button's visible words ("◀ Back to page 3") are its
    // accessible name too, so a voice command says what the screen shows.
    cardBack.addEventListener('click', backToPage);
    buttons.append(cardBack);
    inner.append(buttons);
    box.append(inner);
    card = box;
    return card;
  }

  /** Do what a card button says, through the action the app already has. */
  function runEndAction(id) {
    if (id === 'again') {
      // The same first page the reader opens on, with the same rules for it.
      closeCard();
      showPage(0);
      // Focus lands on a button again (Next), not on the reader's own box.
      if (!closed) nextBtn.focus();
      return;
    }
    if (id === 'print') {
      // The reader's own sheet of pictures, exactly as its 🖨️ button makes it.
      printAll();
      return;
    }
    if (id === 'pdf') {
      // The rail's own 📄 Save PDF: one press of that tile, with no second copy
      // of what it does.
      const tool = registry.get('export-pdf');
      if (tool && tool.activate) tool.activate(editor);
      return;
    }
    if (id === 'episode') makeEpisode();
  }

  /** Show the card over the last page; the reader's own bar stays in reach. */
  function openCard() {
    if (closed || cardOpen) return;
    cardOpen = true;
    showBarForCard();
    // The card takes the page's place: nothing of the page behind it shows.
    overlay.classList.add('export-card-open');
    // 🎉 The End is drawn in the comic font the app already uses for titles.
    // The card is placed once more when that font has arrived, so its box is
    // measured with the words as they are really drawn.
    fancyFontReady().then(() => {
      if (cardOpen && !closed) placeCard();
    }, () => {});
    // Nothing carries on moving behind the card, as when the tab is hidden.
    pauseMotions();
    // Nor is anything read out behind it.
    readAloud.stop();
    stage.append(buildCard());
    // The reader's note line moves to the top of the card while it is open:
    // it is where an error about a card button ("the new episode did not
    // start") is said, and on the stage the card would paint over it. At the
    // top it is read first, even when the words then scroll.
    note.textContent = '';
    card.prepend(note);
    placeCard();
    const first = card.querySelector('button');
    if (first) first.focus();
  }

  /** Pause and Replay show only with something moving to press them for. */
  function showMotionPills() {
    const bar = readingBarShown({ cardOpen, hasMotion: motions.length > 0 });
    pauseBtn.hidden = !bar.pause;
    replayBtn.hidden = !bar.replay;
  }

  /** While the card is up it has the choices: the bar does not offer them twice. */
  function showBarForCard() {
    const bar = readingBarShown({ cardOpen });
    printBtn.hidden = !bar.print;
    showMotionPills();
    updateNext();
  }

  /** Shut the card: the child is back on the last page, where they were. */
  function closeCard() {
    if (!cardOpen) return;
    cardOpen = false;
    overlay.classList.remove('export-card-open');
    showBarForCard();
    // The note line goes back on the stage, where it was, before the card goes.
    img.after(note);
    if (card) card.remove();
    if (!userPaused) playMotions();
    // And any layer made while the card was up starts now.
    syncMotions();
    overlay.focus();
    if (resizedBehindCard) {
      resizedBehindCard = false;
      layOutAgain();
    }
  }

  /** Back from the card to the last page, which is read out again. */
  function backToPage() {
    closeCard();
    sayStop();
    // The way on is where a keyboard child lands again: pressing Enter opens
    // the card (or uncovers the next panel) exactly where they were.
    if (!closed) nextBtn.focus();
  }

  /**
   * Read out what is on screen now, when the child has the reading on: the
   * whole page in Whole page mode, otherwise the stop just uncovered. A stop
   * with no words says '', which also ends whatever was being said.
   */
  function sayStop() {
    const page = editor.comic.pages[index];
    if (!page || cardOpen || !readAloud.on()) return;
    readAloud.say(whole || !reveal || reveal.isWhole()
      ? pageWords(editor.comic, page)
      : stopWords(editor.comic, page, reveal.shown() - 1));
  }

  /**
   * Cover this page's panels again, from the top (or show it whole).
   *
   * A rebuild can also happen under a child who is halfway through the page —
   * the device was turned, the window resized (C26). `keepShown` says how many
   * stops they had already seen: those are put back at once, so no panel they
   * have read is covered again and nothing is replayed.
   * @param {object} page
   * @param {number} [keepShown] the stops the child had seen before the rebuild
   */
  function buildReveal(page, keepShown = 0) {
    stopReveal();
    if (!page) {
      updateNext();
      return;
    }
    try {
      reveal = createReveal({
        host: revealHost,
        comic: editor.comic,
        page,
        whole,
        reducedMotion: prefersReducedMotion(window),
      });
      if (keepShown > 1 && reveal && typeof reveal.restore === 'function') reveal.restore(keepShown);
    } catch (e) {
      console.error(e);
      reveal = null;
    }
    updateNext();
  }

  /** A page with nothing moving never gets a layer; a broken layer never breaks Read. */
  function hasMotion(page) {
    try {
      return pageHasMotion(page);
    } catch (e) {
      console.error(e);
      return false;
    }
  }

  /**
   * One layer per reading stop, bottom first, each born held still. Only the
   * bottom layer paints the still page (what the page draws under the first
   * picture's lowest mover), because each layer's own still would otherwise sit
   * on top of the layer below and hide its moving things. The layers above it
   * carry a clear picture, their own movers and everything the page draws over
   * those movers, so a zooming background never paints over a character.
   *
   * The layers are always split by reading stop, whatever the reader is looking
   * at now: a page read whole simply plays them all, and switching to panel by
   * panel then holds the covered ones without building anything again. A page
   * with no stops to read is one group holding the whole page.
   * @param {object} page
   * @returns {Promise<{ stop: number, layer: object, live: boolean }[]>}
   */
  async function makeLayers(page, finer) {
    const comic = editor.comic;
    const scale = motionHost.clientWidth / comic.page.width;
    const { groups, still } = motionGroups(comic, page, { whole: false });
    if (!groups.length) return [];
    let stillUrl = null;
    if (still) {
      try {
        stillUrl = await renderForLayer(comic, still, {
          width: Math.max(1, Math.round(comic.page.width * scale)),
          quality: 0.85,
        });
      } catch (e) {
        console.error(e);
        return [];
      }
    }
    const out = [];
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      const picture = i === 0
        ? (stillUrl ? async () => stillUrl : renderForLayer)
        : async () => CLEAR_PICTURE;
      let layer = null;
      try {
        layer = await mountMotion({
          host: motionInner,
          comic,
          page: group.page,
          assets: editor.assets,
          scale,
          finer,
          reducedMotion: false,
          once: false,
          renderPageImage: picture,
        });
      } catch (e) {
        console.error(e);
      }
      if (!layer) continue;
      // A layer starts playing the moment it is mounted; hold it here, so a
      // panel that is still covered never shows a finished move when its turn
      // comes. play() resumes the moves it was holding, from where it stopped.
      try {
        layer.pause();
      } catch (e) {
        console.error(e);
      }
      out.push({ stop: group.stop, layer, live: false });
    }
    return out;
  }

  /** The last stop the reader can see; every stop when the page is read whole. */
  function shownStops() {
    if (whole || !reveal) return Infinity;
    return reveal.shown();
  }

  /** Run the layers of the stops on screen; hold the covered ones still. */
  function syncMotions() {
    if (cardOpen) return; // closeCard() calls this again
    const shown = shownStops();
    for (const entry of motions) {
      // Pause is the child's own switch: until Replay, nothing starts again.
      const awake = !userPaused && entry.stop < shown;
      if (awake === entry.live) continue;
      entry.live = awake;
      try {
        if (awake) entry.layer.play();
        else entry.layer.pause();
      } catch (e) {
        console.error(e);
      }
    }
  }

  /** Stop every layer, whether or not it is on screen. */
  function pauseMotions() {
    for (const entry of motions) {
      try {
        entry.layer.pause();
      } catch (e) {
        console.error(e);
      }
    }
  }

  /** Start again every layer that is on screen. */
  function playMotions() {
    if (cardOpen) return; // nothing moves behind The End
    for (const entry of motions) {
      if (!entry.live) continue;
      try {
        entry.layer.play();
      } catch (e) {
        console.error(e);
      }
    }
  }

  /** Draw this page's moving things again, finer or coarser; Pause stays as it is. */
  function redrawMotion() {
    const paused = userPaused;
    stopMotion();
    startMotion(editor.comic.pages[index], index, paused).catch((e) => console.error(e));
  }

  /**
   * Draw the finished still page, then the moving things over it, one layer per
   * reading stop. A page with nothing moving, and reduced motion, keep the
   * still page they have. Nothing runs on a panel that is still covered: its
   * layer is made, then held, and started when the reader uncovers it.
   * @param {object} page
   * @param {number} at
   */
  async function startMotion(page, at, paused = false) {
    userPaused = paused;
    const mine = ++motionToken;
    placeLayers();
    if (prefersReducedMotion(window)) return;
    if (!hasMotion(page)) return;
    const finer = sharpness();
    const width = motionHost.offsetWidth;
    const height = motionHost.offsetHeight;
    const made = await makeLayers(page, finer);
    // The page was turned, resized or closed while the layers were being made.
    if (!made.length || closed || mine !== motionToken || at !== index) {
      for (const entry of made) {
        try {
          entry.layer.destroy();
        } catch (e) {
          console.error(e);
        }
      }
      return;
    }
    motions = made;
    motionsFiner = finer;
    motionWidth = width;
    motionInner.style.width = `${width}px`;
    motionInner.style.height = `${height}px`;
    showMotionPills();
    // Nothing runs while the tab is hidden; coming back does not overrule Pause.
    hiddenWatch = watchHidden(document, (hidden) => {
      if (!motions.length) return;
      if (hidden) pauseMotions();
      else if (!userPaused) playMotions();
    });
    if (!userPaused) syncMotions();
    placeLayers();
  }

  /**
   * The page as one picture, for the motion layer's own draws. The layer may
   * ask for a width; when it does not, the reader's picture width is used.
   * @param {object} comic
   * @param {object} page
   * @param {object} [opts]
   * @returns {Promise<string>}
   */
  function renderForLayer(comic, page, opts = {}) {
    return renderPageImage(comic, page, {
      width: Math.round((opts.width || pictureWidth()) * sharpness()),
      assets: editor.assets,
      quality: opts.quality || 0.8,
    });
  }

  /** A layer over the page picture that holds one ▶ button per flipbook. */
  const playLayer = el('div', 'flipbook-read-layer');
  playLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  stage.append(playLayer);
  /** @type {Array<{ button: HTMLButtonElement, object: object, stop: number }>} */
  let playButtons = [];
  /** The page's move now (frameMove), or null while the whole page shows. */
  let framed = null;
  /** The ▶ layer's crop window in the stage, or null while the whole page shows. */
  let playCrop = null;

  /** Put every button over the real middle of its flipbook, on the picture's shown size. */
  function placePlayButtons({ glide = false } = {}) {
    if (!playButtons.length) return;
    const move = framed || { x: 0, y: 0, scale: 1 };
    const box = pageBox();
    const pageSize = editor.comic.page;
    // Panel by panel, only the stop being read has live ▶ buttons: the covered
    // panels' cartoons are out of the crop and out of the tab order (M2).
    const active = whole || !reveal || reveal.isWhole() ? Infinity : reveal.shown() - 1;
    for (const entry of playButtons) {
      const { button, object } = entry;
      const show = entry.stop === active || active === Infinity;
      // A button the keyboard was on that just hid hands focus to Next.
      if (!show && document.activeElement === button && !nextBtn.hidden && !nextBtn.disabled) nextBtn.focus();
      button.hidden = !show;
      button.tabIndex = show ? 0 : -1;
      // A turned box turns about its top-left corner, so its middle has moved.
      const centre = objectCentre(object);
      let cx = box.left + move.x + (centre.x / pageSize.width) * box.width * move.scale;
      let cy = box.top + move.y + (centre.y / pageSize.height) * box.height * move.scale;
      if (show && playCrop) {
        // Keep the whole 44 px button inside the crop window: nudged inward,
        // never cut by the frame's edge.
        const hw = (button.offsetWidth || 88) / 2;
        const hh = (button.offsetHeight || 44) / 2;
        const fit = (value, low, high, half) => (high - low >= half * 2
          ? Math.max(low + half, Math.min(high - half, value))
          : (low + high) / 2);
        cx = fit(cx, playCrop.left, playCrop.right, hw);
        cy = fit(cy, playCrop.top, playCrop.bottom, hh);
      }
      button.style.transition = glide ? `left ${COVER_FADE_MS}ms ease, top ${COVER_FADE_MS}ms ease` : 'none';
      button.style.left = `${Math.round(cx)}px`;
      button.style.top = `${Math.round(cy)}px`;
    }
  }

  /** Forget the buttons: the page changed or the reader closed. */
  function clearPlayButtons() {
    playLayer.textContent = '';
    playButtons = [];
    playCrop = null;
  }

  /** @param {object | undefined} page */
  function buildPlayButtons(page) {
    clearPlayButtons();
    if (!page || !Array.isArray(page.objects)) return;
    // Which reading stop each cartoon belongs to, so a covered panel's button
    // can wait with the panel it is drawn in.
    let plan = null;
    try {
      plan = revealPlan(editor.comic, page);
    } catch (e) {
      console.error(e);
    }
    for (const object of page.objects) {
      if (!object || object.type !== 'flipbook') continue;
      const b = makeButton('▶ Play cartoon', 'flipbook-read-play');
      // Kept inline, so this file's stylesheet changes nothing outside openReader.
      b.style.cssText = [
        'position:absolute', 'left:0px', 'top:0px', 'transform:translate(-50%,-50%)',
        'min-height:44px', 'padding:8px 18px',
        'font:18px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif',
        'color:#2f2a3f', 'background:#ffe066', 'border:3px solid #2f2a3f',
        'border-radius:14px', 'cursor:pointer', 'pointer-events:auto',
        'box-shadow:0 4px 12px rgba(0,0,0,0.35)',
      ].join(';');
      b.addEventListener('click', () => {
        openViewer(object, { title: editor.comic.title, editor });
      });
      playLayer.append(b);
      const stop = plan ? stopOf(editor.comic, page, object, plan) : 0;
      playButtons.push({ button: b, object, stop });
    }
    placePlayButtons();
  }

  /** @param {number} at @returns {Promise<string | null>} */
  function pictureFor(at) {
    if (cache.has(at)) return Promise.resolve(cache.get(at));
    if (pending.has(at)) return pending.get(at);
    const job = queue.then(async () => {
      // Skip pages the child has already clicked past while waiting.
      if (closed || (at !== index && at !== index + 1)) return null;
      const comic = editor.comic;
      const page = comic.pages[at];
      if (!page) return null;
      const url = await renderPageImage(comic, page, {
        width: pictureWidth(),
        assets: editor.assets,
        quality: 0.8,
      });
      cache.set(at, url);
      return url;
    });
    const settled = job.finally(() => pending.delete(at));
    pending.set(at, settled);
    queue = settled.catch(() => null);
    return settled;
  }

  /** Keep only the page on screen and the one after it in memory (plan B7). */
  function forgetOthers(keep) {
    for (const key of [...cache.keys()]) {
      if (key !== keep && key !== keep + 1) cache.delete(key);
    }
  }

  /** Resolves once the page picture has the size it will be shown at. */
  function pictureShown() {
    if (img.complete) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        resolve();
      };
      img.addEventListener('load', done);
      img.addEventListener('error', done);
    });
  }

  /**
   * Next uncovers one more panel, and only turns the page once this page has
   * nothing left to show. The whole page goes on to the next page at once. On
   * the last page, with nothing left, it opens The End (C1) — and the right
   * arrow key shuts the card again.
   */
  function goNext() {
    if (cardOpen) {
      backToPage();
      return;
    }
    if (!whole && reveal) {
      // `next()` uncovers one panel and says whether there was one to uncover.
      if (reveal.next()) {
        // The panel that has just appeared starts its moves now; the ones still
        // covered stay still.
        syncMotions();
        updateNext();
        // And the page glides so that panel fills the screen (C8).
        applyFrame();
        sayStop();
        return;
      }
    }
    // Nowhere further to go: this is The End.
    if (index >= editor.comic.pages.length - 1) {
      openCard();
      return;
    }
    showPage(index + 1);
  }

  /**
   * Back one step (C25). While The End card is up it closes the card first, as
   * it always did. In panel by panel with more than the first stop showing, it
   * covers the last uncovered stop again — the page glides back to the stop
   * before, that stop's moves stop and the voice says the stop now on screen —
   * so Next uncovers it again. Only at the first stop does Back open the page
   * before, with all its panels showing.
   */
  function goBack() {
    const wasOnBack = document.activeElement === backBtn;
    if (cardOpen) {
      backToPage();
      return;
    }
    if (!whole && reveal && typeof reveal.back === 'function' && reveal.shown() > 1) {
      if (reveal.back()) {
        // The panel just covered stops its moves; the ones before stay as they
        // were. The frame glides back and the words follow the stop on screen.
        syncMotions();
        updateNext();
        applyFrame();
        sayStop();
        keepFocusInReader(wasOnBack);
        return;
      }
    }
    // On page 1 there is nothing before: stay put (the Back button is disabled).
    if (index <= 0) return;
    // Back keeps the child in panel by panel on the page before, with every
    // panel uncovered, so one more Back re-covers its last stop (L4). From
    // Whole page it opens the page before whole, as it always did.
    const turned = showPage(index - 1, whole ? { wholePage: true } : { allPanels: true });
    // Focus is settled once the page before is built: Back is disabled only
    // while it loads, so the keyboard goes back to Back (or to Next when Back
    // really is disabled), and a second Enter goes back again, not forward.
    if (wasOnBack) {
      Promise.resolve(turned).then(() => {
        if (closed) return;
        if (!backBtn.disabled) backBtn.focus();
        else keepFocusInReader(true);
      });
    }
  }

  /**
   * Back has just become disabled while it held the keyboard (the first stop of
   * page 1, whatever branch got there): hand focus to Next, which is still a
   * live button, so the arrow keys and Enter keep working in the reader instead
   * of focus falling out onto the page behind it.
   * @param {boolean} wasOnBack did Back have focus before the step?
   */
  function keepFocusInReader(wasOnBack) {
    if (closed || !wasOnBack || !backBtn.disabled || nextBtn.hidden || nextBtn.disabled) return;
    nextBtn.focus();
  }

  /**
   * @param {number} wanted
   * @param {{ quiet?: boolean, keepShown?: number, allPanels?: boolean, wholePage?: boolean }} [opts]
   *   quiet: the same page again (a resize), so the reader's own switch and its
   *   line are left alone; keepShown: how many stops of it the child had read;
   *   allPanels: open it panel by panel with every panel already uncovered
   *   (Back to the page before, C25); wholePage: open it whole (Back from Whole page).
   */
  async function showPage(wanted, { quiet = false, keepShown = 0, allPanels = false, wholePage = false } = {}) {
    const comic = editor.comic;
    const last = comic.pages.length - 1;
    const at = Math.max(0, Math.min(last, wanted));
    index = at;
    const mine = ++token;
    // A new page: nothing from the old one keeps running. The same page after a
    // resize keeps its moving things as they are, if it has them already.
    const keepMotion = quiet && motions.length > 0;
    if (!keepMotion) stopMotion();
    // The same page keeps its covers until the new ones are made, so nothing
    // unread shows and Next still uncovers one panel.
    if (!quiet) stopReveal();
    // A turned page starts from the full picture, never from the last page's
    // zoom (C8). The same page, made again after a resize, keeps its place.
    if (!quiet) {
      clearFrame();
      // The last page's words never run on over the new one.
      readAloud.stop();
    }
    buildPlayButtons(comic.pages[at]);
    if (!quiet) {
      note.textContent = '';
      // The switch starts as this page asks: panel by panel only when the page
      // was saved that way. It is the reader's setting, not the comic's.
      // Back to the page before stays in the mode the child was reading in
      // (C25, L4): panel by panel with every panel uncovered, or whole.
      whole = wholePage || (allPanels ? false : comic.pages[at]?.reveal !== 'panels');
    }
    // Where this page starts and what Next does, in words.
    updateNext();
    img.classList.toggle('export-loading', !cache.has(at));
    try {
      const url = await pictureFor(at);
      if (closed || mine !== token) return;
      if (!url) return;
      // The End opened while this page was being drawn again: it stays as it was
      // read, and closeCard() draws it for the new window.
      if (quiet && cardOpen) {
        resizedBehindCard = true;
        img.classList.remove('export-loading');
        return;
      }
      unsharpen();
      img.src = url;
      img.classList.remove('export-loading');
      forgetOthers(at);
      pictureFor(at + 1).catch(() => {}); // have the next page ready
      // The finished still page first, then the moving things over it.
      await pictureShown();
      if (closed || mine !== token) return;
      placeLayers();
      if (quiet && cardOpen) {
        resizedBehindCard = true;
        return;
      }
      // Next may have been pressed while the picture was being drawn again.
      buildReveal(comic.pages[at], quiet && !whole && reveal ? reveal.shown() : (allPanels ? Infinity : keepShown));
      // Then the whole page moves so the stop being read fills the screen (C8);
      // a page made again after a resize jumps there instead of gliding.
      applyFrame({ glide: !quiet });
      sharpen();
      if (!quiet) sayStop();
      if (keepMotion && motions.length && motionsFiner >= sharpness()) syncMotions();
      else if (keepMotion) redrawMotion();
      else startMotion(comic.pages[at], at).catch((e) => console.error(e));
    } catch (e) {
      console.error(e);
      if (mine === token) {
        img.classList.remove('export-loading');
        note.textContent = 'Sorry, this page did not draw. Try the next one.';
      }
    }
  }

  // --- Print: every page on one sheet, portrait or landscape by its shape ---

  async function printAll() {
    if (busy) return;
    busy = true;
    printBtn.disabled = true;
    // The print sheet stands beside the reader, not inside it, so full screen
    // would leave it out of what is printed.
    leaveFullscreen();
    const sheet = el('div', 'export-print-sheet');
    sheet.setAttribute('aria-hidden', 'true');
    let done = false;
    const cleanUp = () => {
      if (done) return;
      done = true;
      window.removeEventListener('afterprint', cleanUp);
      sheet.remove();
      note.textContent = '';
    };
    try {
      const comic = editor.comic;
      const total = comic.pages.length;
      // The print CSS belongs to the page shape: landscape paper for Wide.
      const style = document.createElement('style');
      style.textContent = printCss(comic.page);
      sheet.append(style);
      for (let i = 0; i < total; i++) {
        note.textContent = `Making page ${i + 1} of ${total}…`;
        await breathe();
        const url = await renderPageImage(comic, comic.pages[i], {
          width: printImageWidth(comic.page),
          assets: editor.assets,
          quality: 0.9,
        });
        const pageImage = document.createElement('img');
        pageImage.className = 'export-print-page';
        pageImage.alt = `Page ${i + 1}`;
        pageImage.src = url;
        sheet.append(pageImage);
      }
      document.body.append(sheet);
      await Promise.all(
        [...sheet.querySelectorAll('img')].map((pageImage) => pageImage.decode().catch(() => {})),
      );
      note.textContent = 'The printer box should open.';
      window.addEventListener('afterprint', cleanUp);
      window.print();
      // Some browsers skip "afterprint" if the printer box is cancelled.
      setTimeout(cleanUp, 120000);
    } catch (e) {
      console.error(e);
      cleanUp();
      note.textContent = 'Sorry, printing did not work.';
    } finally {
      busy = false;
      printBtn.disabled = false;
    }
  }

  // --- Another episode: keep the cast, start fresh pages ------------------

  /** @param {number} number @returns {Promise<boolean>} */
  function askAboutEpisode(number) {
    return new Promise((resolve) => {
      const dialog = document.createElement('dialog');
      dialog.className = 'export-dialog';
      const text = el('p', 'export-dialog-text', `Start episode ${number}? Your characters come too.`);
      const buttons = el('div', 'export-dialog-buttons');
      const noBtn = makeButton('↩️ Keep reading', 'export-pill');
      const yesBtn = makeButton('✨ Yes, start it', 'export-big');
      buttons.append(noBtn, yesBtn);
      dialog.append(text, buttons);
      const finish = (answer) => {
        if (dialog.open) dialog.close();
        dialog.remove();
        resolve(answer);
      };
      noBtn.addEventListener('click', () => finish(false));
      yesBtn.addEventListener('click', () => finish(true));
      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        finish(false);
      });
      document.body.append(dialog);
      dialog.showModal();
      yesBtn.focus();
    });
  }

  /**
   * Put the comic on screen into My comics, whole, before anything replaces it.
   *
   * The autosave only writes a comic that was edited since it last saved, so a
   * comic a child made and only read would otherwise be gone the moment the next
   * episode takes its place. When it cannot be saved this throws, and the next
   * episode does not start.
   */
  async function keepThisComic() {
    const keep = editor.services && editor.services.keepOpenComic;
    if (typeof keep !== 'function') throw new Error('This browser is not keeping comics.');
    await keep();
  }

  /** Is an episode being started? Saving takes a moment, and one press is one episode. */
  let starting = false;

  async function makeEpisode() {
    if (busy || starting) return;
    starting = true;
    try {
      const yes = await askAboutEpisode(nextEpisodeNumber(editor.comic.title));
      if (!yes) return;
      // This comic is kept, whole, before the next episode takes its place: the
      // child can open it again from My comics (C1, "Make another episode").
      await keepThisComic();
      // Build it from the comic as it is right now, not from a saved copy.
      const nextComic = nextEpisodeComic(editor.comic);
      close();
      editor.loadComic(nextComic);
    } catch (e) {
      console.error(e);
      note.textContent = 'Sorry, the new episode did not start, because this comic could not be saved. It is still open. Please try again.';
    } finally {
      starting = false;
    }
  }

  // --- Wiring -------------------------------------------------------------

  function close() {
    if (closed) return;
    closed = true;
    token += 1;
    clearTimeout(resizeTimer);
    if (stageWatch) {
      stageWatch.disconnect();
      stageWatch = null;
    }
    window.removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    // Leaving the reader leaves full screen too, so the browser's own bar never
    // stays behind with nothing in it (C10).
    leaveFullscreen();
    // Nothing keeps running, and nothing is left behind on the screen.
    stopMotion();
    stopReveal();
    readAloud.destroy();
    cardOpen = false;
    card = null;
    motionHost.remove();
    revealHost.remove();
    overlay.remove();
    cache.clear();
    sharp = null;
    clearPlayButtons();
    playLayer.remove();
    img.removeAttribute('src');
    closeReaderOverlay = null;
    editor.requestRender();
  }
  closeReaderOverlay = close;

  /** Is the reader the thing in full screen right now? Nothing else may be. */
  function inFullscreen() {
    return !!document.fullscreenElement;
  }

  /** Come out of full screen if we are in it: never throws into the reader. */
  function leaveFullscreen() {
    if (!inFullscreen()) return;
    try {
      const done = document.exitFullscreen();
      if (done && typeof done.catch === 'function') done.catch(() => {});
    } catch (e) {
      console.error(e);
    }
  }

  /**
   * Full screen on and off (C10). The button's name is the thing it makes
   * happen, so aria-pressed says whether it is happening: "Full screen,
   * pressed" is a reader filling the screen, which is exactly what is on it.
   */
  async function toggleFullscreen() {
    try {
      if (inFullscreen()) await document.exitFullscreen();
      else await overlay.requestFullscreen();
    } catch (e) {
      console.error(e);
      note.textContent = 'Sorry, full screen did not work on this browser.';
    }
    onFullscreenChange();
  }

  /** Keep the button's pressed state true to the screen. */
  function onFullscreenChange() {
    fullBtn.setAttribute('aria-pressed', String(inFullscreen()));
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);

  closeBtn.addEventListener('click', close);
  backBtn.addEventListener('click', goBack);
  nextBtn.addEventListener('click', goNext);
  startBtn.addEventListener('click', () => {
    closeCard();
    showPage(0);
  });
  if (canFullscreen) {
    onFullscreenChange();
    fullBtn.addEventListener('click', () => {
      toggleFullscreen();
    });
  }
  pauseBtn.addEventListener('click', () => {
    if (!motions.length) return;
    userPaused = true;
    pauseMotions();
  });
  replayBtn.addEventListener('click', () => {
    if (!motions.length) return;
    userPaused = false;
    // Replay what the reader can see; a covered panel waits for its own turn.
    syncMotions();
    for (const entry of motions) {
      if (!entry.live) continue;
      try {
        entry.layer.replay();
      } catch (e) {
        console.error(e);
      }
    }
  });
  wholeBtn.addEventListener('click', () => {
    // A resize behind the card is caught up with below, in the new mode.
    const resized = resizedBehindCard;
    resizedBehindCard = false;
    closeCard();
    whole = !whole;
    buildReveal(editor.comic.pages[index]);
    // Whole page: everything moves, and the picture glides back to the full
    // page; panel by panel: it glides in to the stop being read (C8).
    applyFrame();
    // Whole page: everything moves. Panel by panel: only the panels on screen.
    syncMotions();
    sharpen();
    // The moving things were drawn for the whole page: draw them finer too.
    if (!whole && hasMotion(editor.comic.pages[index]) && (!motions.length || motionsFiner < sharpness())) {
      redrawMotion();
    }
    if (resized) layOutAgain();
    sayStop();
    // The pressed button is still on screen: focus stays on it, not on the box.
    if (!closed) wholeBtn.focus();
  });
  readBtn.addEventListener('click', () => {
    readBtn.setAttribute('aria-pressed', String(readAloud.toggle()));
    sayStop();
  });
  printBtn.addEventListener('click', printAll);
  // The page picture changes size when it loads, so the ▶ buttons and the two
  // layers follow it.
  img.addEventListener('load', () => {
    placePlayButtons();
    placeLayers();
  });

  overlay.addEventListener('keydown', (e) => {
    // Keep every shortcut away from the editor while the reader is open.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      // Full screen first, then the card, then the reader (C10, C1): one press
      // undoes one thing, innermost first.
      if (inFullscreen()) {
        leaveFullscreen();
        return;
      }
      if (cardOpen) {
        backToPage();
        return;
      }
      close();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      // The same step as the Back button: the card first, then one stop or the
      // page before (C25).
      goBack();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    }
  });

  function onResize() {
    clearTimeout(resizeTimer);
    // A finer picture is held at the old window's size; let it fit the new one.
    unsharpen();
    placeLayers();
    // Places the cartoon buttons too, with or without a zoom.
    applyFrame({ glide: false });
    if (cardOpen) resizedBehindCard = true;
    resizeTimer = setTimeout(() => {
      // Behind The End the page stays as it was read: drawing it again would
      // cover its panels and start its moving things under the card.
      if (cardOpen) return;
      layOutAgain();
    }, 250);
  }

  /** Draw this page for the window's new size, at the place the child had reached. */
  function layOutAgain() {
    // The device was turned or the window resized: the covers are made again,
    // but the child keeps the place they had reached (C26).
    const reached = !whole && reveal ? reveal.shown() : 0;
    cache.clear();
    sharp = null;
    showPage(index, { quiet: true, keepShown: reached });
  }
  /** The stage's size changes when the reading bar wraps (a phone's words
   *  change): the layers and the frame follow it, with no window resize. */
  let stageWatch = null;
  /** Settles a glide after a mid-move stage resize (L1); null when none waits. */
  let settleGlide = null;
  function watchGlideEnd() {
    if (settleGlide) img.removeEventListener('transitionend', settleGlide);
    settleGlide = (e) => {
      if (e.target !== img || e.propertyName !== 'transform') return;
      img.removeEventListener('transitionend', settleGlide);
      settleGlide = null;
      if (closed || !framed) return;
      placeLayers();
      applyFrame({ glide: false });
    };
    img.addEventListener('transitionend', settleGlide);
  }
  if (typeof ResizeObserver === 'function') {
    stageWatch = new ResizeObserver(() => {
      if (closed) return;
      placeLayers();
      // A move already running keeps gliding to the new box instead of being
      // cut short; once it lands, the frame is placed once more (L1).
      const gliding = !!framed && Date.now() < glideEndsAt;
      applyFrame({ glide: gliding });
      if (gliding) watchGlideEnd();
    });
    stageWatch.observe(stage);
  }

  window.addEventListener('resize', onResize);

  document.body.append(overlay);
  overlay.focus();
  showPage(index);
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

registry.register({
  id: 'export-png',
  label: 'Save PNG',
  icon: '📤',
  group: 'page',
  order: 50,
  oneShot: true,
  activate: (editor) => openPicturePanel(editor),
});

registry.register({
  id: 'read',
  label: 'Read my comic',
  icon: '📖',
  group: 'page',
  order: 40,
  oneShot: true,
  shortcut: 'r',
  activate: (editor) => openReader(editor),
});
