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
   * Does one of the app's floating panels sit over the note's box?
   *
   * A tool's panel is a layer put straight on <body> and floating over the
   * stage: the "This thing" dock, the sticker shelf, the layout and panel
   * colour popovers, the save menu, the reader. A dialog is left to
   * dialogOpen(); every other layer is simply compared with the note's own
   * rectangle, so a panel only hides the note when it really would cover it.
   */
  function panelCoversNote() {
    if (typeof note.getBoundingClientRect !== 'function') return false;
    const box = note.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return false;
    const body = document.body;
    if (!body || !body.children) return false;
    const view = document.defaultView || (typeof window !== 'undefined' ? window : null);
    for (const el of body.children) {
      if (el === container || el.contains(note)) continue;
      if (el.tagName === 'DIALOG') continue;
      const style = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(el) : null;
      const position = style ? style.position : el.style && el.style.position;
      if (position !== 'fixed' && position !== 'absolute') continue;
      if (style && (style.display === 'none' || style.visibility === 'hidden')) continue;
      const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!rect || rect.width <= 0 || rect.height <= 0) continue;
      const over = rect.left < box.right && box.left < rect.right
        && rect.top < box.bottom && box.top < rect.bottom;
      if (over) return true;
    }
    return false;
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
    // the moment the panel goes.
    const covered = Boolean(wantNote && !note.hidden && panelCoversNote());
    if (note.classList.contains('is-away') !== covered) note.classList.toggle('is-away', covered);
    // On a phone the note sits above the page, not over its top edge.
    reserveNoteRow(!note.hidden && !covered);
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
  // moves itself with `style`), so those are watched as well.
  if (typeof MutationObserver === 'function') {
    new MutationObserver(refresh).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open', 'hidden', 'style', 'class'],
    });
  } else {
    document.addEventListener('toggle', refresh, true);
  }
  // Turning a phone on its side changes the note's height and the room it needs.
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', refresh);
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
