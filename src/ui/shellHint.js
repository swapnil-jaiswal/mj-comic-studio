/**
 * The shell's first-run help, drawn over the stage.
 *
 * Two things live here:
 * - three big buttons on an empty page ("Pick panels", "Add a character",
 *   "Add a bubble") that open the same tools the rail does;
 * - a one-time note on the sample comic that can be put away for good, with a
 *   "✨ Make my own comic" button that opens 📚 My comics' new-comic form.
 *
 * Both are ordinary HTML on top of the page, never comic objects, so nothing
 * here is saved in the comic, printed or exported. The container lets the
 * mouse through everywhere except on the buttons themselves, so the child can
 * still click the page underneath.
 *
 * A panel colour is a locked object of its own (panels/colour.js), not
 * something the child added, so a page holding only colours still counts as
 * empty and keeps showing the first steps.
 */
import { isPanelColour } from '../packages/panels/isColour.js';
import './f5-F3.css';

/** Where the "I have read this" flag is kept. */
const NOTE_KEY = 'comic-studio.sample-note-seen';

/** The button on the sample note that opens the new-comic form. */
export const START_LABEL = '✨ Make my own comic';

/** Screens this small are phones: the query the shell, the dock and the CSS share. */
const PHONE_QUERY = '(max-width: 700px), (max-height: 500px)';

/** The breathing space kept between the note and the page on a phone. */
const NOTE_GAP = 8;

/** The three things a child is most likely to want on a blank page. */
const FIRST_STEPS = Object.freeze([
  { tool: 'layout', label: '🔲 Pick panels' },
  { tool: 'character', label: '🧍 Add a character' },
  { tool: 'bubble', label: '💬 Add a bubble' },
]);

/** localStorage, or null when the browser refuses it (private browsing). */
function safeStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * @param {import('../core/editor.js').Editor} editor
 * @param {object} options
 * @param {(id: string) => void} options.openTool  opens a tool by its id, as the rail does
 * @param {() => boolean} [options.isDrawing]      true while the pen is down
 * @param {string | null} [options.sampleId]       the id of the comic the sample makes
 * @param {{ getItem: (k: string) => string | null, setItem: (k: string, v: string) => void } | null} [options.storage]
 */
export function setupShellHint(editor, {
  openTool,
  isDrawing = () => false,
  sampleId = null,
  storage = safeStorage(),
} = {}) {
  const read = (key) => {
    try {
      return storage ? storage.getItem(key) : null;
    } catch {
      return null;
    }
  };
  const write = (key, value) => {
    try {
      storage && storage.setItem(key, value);
    } catch {
      // Private browsing: it simply shows again next time.
    }
  };

  const container = document.createElement('div');
  container.className = 'shell-hint';
  container.dataset.shellHint = '';
  container.hidden = true;

  /** A note put away while the app is running stays away. */
  let dismissed = read(NOTE_KEY) === '1';

  const steps = document.createElement('div');
  steps.className = 'shell-empty';
  steps.dataset.shellEmpty = '';
  steps.hidden = true;
  for (const step of FIRST_STEPS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'shell-big';
    button.dataset.hintTool = step.tool;
    button.textContent = step.label;
    button.addEventListener('click', () => openTool(step.tool));
    steps.append(button);
  }

  const note = document.createElement('div');
  note.className = 'shell-note';
  note.dataset.shellNote = '';
  note.hidden = true;
  const noteText = document.createElement('p');
  noteText.textContent = 'This is a sample comic. Change anything, or start your own.';
  const noteClose = document.createElement('button');
  noteClose.type = 'button';
  noteClose.className = 'shell-note-close';
  noteClose.dataset.shellNoteClose = '';
  noteClose.setAttribute('aria-label', 'Hide this note');
  noteClose.textContent = '✖';
  noteClose.addEventListener('click', () => {
    write(NOTE_KEY, '1');
    dismissed = true;
    refresh();
  });
  // "Make my own comic": the same way in as pressing 📚 My comics itself, so
  // the child lands on its own new-comic form (the shape cards and the name
  // field) with the list filled in and the comic saved first, exactly as if
  // they had opened that dialog themselves. The button lives in shellHint.js
  // only: it presses the top bar's own button, which owns every step.
  const noteStart = document.createElement('button');
  noteStart.type = 'button';
  noteStart.className = 'shell-note-start';
  noteStart.dataset.shellNoteStart = '';
  noteStart.textContent = START_LABEL;
  noteStart.addEventListener('click', () => {
    const myComics = document.getElementById('my-comics');
    if (myComics && typeof myComics.click === 'function') myComics.click();
  });
  note.append(noteText, noteClose, noteStart);

  container.append(steps, note);
  document.body.append(container);

  const dialogOpen = () => Boolean(document.querySelector('dialog[open]'));

  /** True on the phones the CSS treats as phones (a narrow or short screen). */
  function onPhone() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    try {
      return Boolean(window.matchMedia(PHONE_QUERY).matches);
    } catch {
      return false;
    }
  }

  /**
   * The tool panels that float over the stage. Each is put straight on <body>
   * by its own module; the message line (`#status`), the reading layers and
   * small floating things are not on this list.
   */
  const PANEL_SELECTORS = [
    '.dock',
    '.objects-bar',
    '.panels-popover',
    '.panels-colour-popover',
    '.stickers-pop',
    '.captions-panel',
    '.captions-popover',
    '.captions-style',
    '.characters-pop',
    '.images-pop',
    '.bubbles-pop',
    '.sounds-bar',
    '.draw-bar',
    '.flipbook-bar',
    '.export-popover',
    '.export-reader',
    '.mychars-bar',
    '.install-note',
  ].join(', ');

  /** A panel is at least this big; a tiny floating badge is not one. */
  const PANEL_MIN_WIDTH = 96;
  const PANEL_MIN_HEIGHT = 64;

  /**
   * The real tool panel that sits over the note's box, or null.
   *
   * Only the panels above count (not the app's message line and not tiny
   * floating things), and only when they really overlap the note's rectangle:
   * a panel hides the note only when it would cover it. Dialogs are left to
   * dialogOpen().
   */
  function panelCoveringNote() {
    if (typeof note.getBoundingClientRect !== 'function') return null;
    const box = note.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return null;
    const body = document.body;
    if (!body || typeof body.querySelectorAll !== 'function') return null;
    const view = document.defaultView || (typeof window !== 'undefined' ? window : null);
    for (const el of body.querySelectorAll(PANEL_SELECTORS)) {
      if (el === container || el.contains(note)) continue;
      const style = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(el) : null;
      if (style && (style.display === 'none' || style.visibility === 'hidden')) continue;
      const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!rect || rect.width < PANEL_MIN_WIDTH || rect.height < PANEL_MIN_HEIGHT) continue;
      const over = rect.left < box.right && box.left < rect.right
        && rect.top < box.bottom && box.top < rect.bottom;
      if (over) return el;
    }
    return null;
  }

  /** The first control inside a panel that a child can land on. */
  function firstFocusable(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return null;
    const view = document.defaultView || (typeof window !== 'undefined' ? window : null);
    for (const el of root.querySelectorAll('button, [href], input, select, textarea, [tabindex]')) {
      if (el.disabled || el.hidden) continue;
      if (el.getAttribute('tabindex') === '-1') continue;
      const style = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(el) : null;
      if (style && (style.display === 'none' || style.visibility === 'hidden')) continue;
      return el;
    }
    return null;
  }

  /**
   * The note has stepped aside while one of its own buttons had focus: move
   * focus to the tool that opened (its panel's first control), else the stage,
   * so focus never stays on an invisible button (Opus LOW).
   */
  function moveFocusAway(cover) {
    const target = firstFocusable(cover);
    if (target && typeof target.focus === 'function') {
      target.focus();
      return;
    }
    const stage = document.getElementById('stage');
    if (!stage) return;
    if (!stage.hasAttribute('tabindex')) stage.setAttribute('tabindex', '-1');
    if (typeof stage.focus === 'function') stage.focus();
  }

  /**
   * On a phone the note takes a row of its own above the page instead of
   * sitting over the page's top edge: the stage gives up the note's height
   * (its own bottom edge plus a small gap) at the top, so the page is fitted
   * below it. While the note is away (a panel over it, a dialog, put away),
   * the stage gets its room back. Only CSS reads the measurement (f5-F3.css).
   */
  function reserveNoteRow(shown) {
    const body = document.body;
    const root = document.documentElement;
    if (!body) return;
    // Only touch an attribute that really changes: the observer above watches
    // `hidden`, `class` and `style`, so writing the same value again would call
    // refresh in a loop.
    const setClass = (on) => {
      if (body.classList.contains('shell-note-above') !== on) body.classList.toggle('shell-note-above', on);
    };
    const setSpace = (value) => {
      if (!root || !root.style || typeof root.style.setProperty !== 'function') return;
      if (value === null) {
        if (root.style.getPropertyValue && root.style.getPropertyValue('--shell-note-space')) {
          root.style.removeProperty('--shell-note-space');
        }
      } else if (root.style.getPropertyValue('--shell-note-space') !== value) {
        root.style.setProperty('--shell-note-space', value);
      }
    };
    if (!shown || !onPhone()) {
      setClass(false);
      setSpace(null);
      return;
    }
    const noteBox = note.getBoundingClientRect ? note.getBoundingClientRect() : null;
    const top = container.getBoundingClientRect ? container.getBoundingClientRect().top : 0;
    const bottom = noteBox ? noteBox.bottom : 0;
    const space = Math.max(Math.round(bottom - top) + NOTE_GAP, 0);
    setSpace(`${space}px`);
    setClass(true);
  }

  /** A page is empty when nothing the child added is on it; a panel colour
   * alone does not count (it is a setting, not a thing). */
  function hasChildWork(page) {
    if (!page) return false;
    const objects = Array.isArray(page.objects) ? page.objects : [];
    return objects.some((object) => !isPanelColour(object));
  }

  /** True once the page has a panel colour of its own. */
  function hasPanelColour(page) {
    if (!page) return false;
    const objects = Array.isArray(page.objects) ? page.objects : [];
    return objects.some((object) => isPanelColour(object));
  }

  /** Show or hide both parts from the page, the tool in hand and the dialogs. */
  function refresh() {
    const page = editor.currentPage;
    const empty = !hasChildWork(page);
    const busy = isDrawing() || dialogOpen();
    // Write an attribute only when it changes: the observer watches `hidden`
    // and `class` too, and a same-value write would call refresh again.
    const setHidden = (element, hidden) => {
      if (element.hidden !== hidden) element.hidden = hidden;
    };
    setHidden(steps, !(empty && !busy));
    const wantNote = Boolean(
      sampleId && editor.comic && editor.comic.id === sampleId && !dismissed && !busy,
    );
    if (note.hidden === wantNote) note.hidden = !wantNote;
    // A tool's panel over the note hides it for as long as the panel is open.
    // It is hidden with a class (visibility: hidden, so its own box can still
    // be measured while it is away) and is NOT marked as dismissed: it is back
    // the moment the panel goes. Only real tool panels count (not the message
    // line or tiny floating things), and focus never stays on the invisible note.
    const cover = wantNote && !note.hidden ? panelCoveringNote() : null;
    const covered = Boolean(cover);
    if (note.classList.contains('is-away') !== covered) note.classList.toggle('is-away', covered);
    if (covered && note.contains(document.activeElement)) moveFocusAway(cover);
    // On a phone the note sits above the page, not over its top edge. The row
    // stays reserved while the note is only stepped aside for a panel, so the
    // page does not jump when the panel opens or closes.
    reserveNoteRow(!note.hidden);
    // A page the child has coloured with a panel colour is not blank any more:
    // the steps go to the bottom of the stage, off the page, so a click aimed
    // at the page cannot land on one (review 20).
    const docked = empty && hasPanelColour(page);
    if (container.classList.contains('is-docked') !== docked) container.classList.toggle('is-docked', docked);
    setHidden(container, steps.hidden && note.hidden);
    return container.hidden;
  }

  // The page, the comic in it and the tool in hand all change what is useful.
  editor.on('change', refresh);
  editor.on('page', refresh);
  editor.on('comic', refresh);
  // A dialog opening or closing is not an editor event, and Chromium 112 does
  // not send "toggle" for a <dialog>, so watch the attribute itself. The
  // floating panels open in their own ways too (a popover is put on <body> and
  // taken off again, the sticker shelf and the dock flip `hidden`, the dock
  // moves itself with `style`), so those are watched as well. Mutations are
  // coalesced into at most one refresh per frame (DeepSeek LOW): dragging a
  // thing moves the dock's style many times a second, and each check reads
  // layout for every panel.
  let queued = false;
  const scheduleRefresh = () => {
    if (queued) return;
    queued = true;
    const run = () => {
      queued = false;
      refresh();
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 0);
  };
  if (typeof MutationObserver === 'function') {
    new MutationObserver(scheduleRefresh).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open', 'hidden', 'style', 'class'],
    });
  } else {
    document.addEventListener('toggle', scheduleRefresh, true);
  }
  // Turning a phone on its side changes the note's height and the room it needs.
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', scheduleRefresh);
  }

  refresh();

  return {
    element: container,
    refresh,
    dismissNote() {
      write(NOTE_KEY, '1');
      dismissed = true;
      refresh();
    },
  };
}
