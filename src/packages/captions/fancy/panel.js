/**
 * The "🌟 Fancy title" panel: four big look tiles, five colour sets, a three
 * step curve control, a "Make it pop" switch and (page 1 only) a button that
 * makes a cover title. Plain buttons with the existing caption style classes.
 *
 * Each look tile also carries a small "WOW" drawn in that look by the app's own
 * title renderer (fancy/lookPreview.js, C28): the child sees the look before
 * choosing it, and the look's name stays as the button's own words.
 *
 * The page-1 section holds the pen name box too (fancy/pen.js, C13) when the
 * caller hands over the `pen` hook: the name a comic is signed with, saved in
 * this comic only.
 */
import { FANCY_LOOKS, FANCY_COLOURS, defaultFancy } from './looks.js';
import { lookPreviewPicture } from './lookPreview.js';
import { PEN_HINT, PEN_LABEL, PEN_MAX, cleanPen } from './pen.js';
import { fancyWidthPatch } from '../noBox.js';
import '../../../ui/final3-U3.css';
import '../../../ui/w2-R12.css';

/** The three curve steps, in words (no numbers for a child). */
const CURVE_LABELS = ['Flat', 'Arch', 'Big arch'];
/** Spoken names of the colour sets. */
const COLOUR_NAMES = {
  red: 'Red', blue: 'Blue', green: 'Green', purple: 'Purple', gold: 'Gold',
};
/**
 * How long the pen name box waits after a letter before it writes (C13), in
 * milliseconds: long enough that a typed name is one Undo step, short enough
 * that a child who stops typing has already saved it.
 */
const PEN_WRITE_WAIT = 500;
/** The pen name box and its hint, so the label can point at both. */
const PEN_BOX_ID = 'w2-r12-pen-name';
const PEN_HINT_ID = 'w2-r12-pen-hint';
/**
 * How many letters of the caption's own words the line above the looks shows
 * before it is cut (round 4, X3c): enough for a child to know which words the
 * looks will change, short enough that the line never wraps into a paragraph.
 */
export const FOR_MAX = 24;

/**
 * One-word names for the look tiles (wave 5, P7): the full name ("Hero title")
 * is still the button's accessible name, but a tile has room for one word on
 * one line at the label's own 18 px, so the child reads "Hero", "Ribbon",
 * "Spooky", "Cool" - the same names the looks have everywhere else, shortened
 * only to fit. An unknown look keeps its own label.
 * @type {Record<string, string>}
 */
const SHORT_LOOK_NAMES = Object.freeze({
  hero: 'Hero', ribbon: 'Ribbon', spooky: 'Spooky', cool: 'Cool',
});

/**
 * How many words a fancy title can carry and still read in big letters: past
 * this the letters get small, so the panel says so (wave 5, N3).
 */
export const MANY_WORDS = 4;

/** The words a caption longer than a few would be squeezed by the fancy letters (N3). */
export const MANY_WORDS_NOTE = 'Fancy titles work best with a few words.';

/**
 * Whether a caption's words are more than a fancy title can set in readable
 * letters: more than MANY_WORDS words.
 * @param {unknown} text
 * @returns {boolean}
 */
export function hasManyWords(text) {
  const words = typeof text === 'string' ? text.trim().split(/\s+/).filter(Boolean) : [];
  return words.length > MANY_WORDS;
}

/**
 * The one line above the looks: which words this title changes.
 *
 * It is read from the caption itself, so a look picked here is never a mystery:
 * "For: “Meanwhile…”". Long words are cut at FOR_MAX letters with a "…", and a
 * caption with no words at all says so in the child's own words.
 * @param {unknown} text the caption's text
 * @returns {string}
 */
export function forLine(text) {
  const words = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  if (!words) return 'For: no words yet';
  const cut = words.length > FOR_MAX ? `${words.slice(0, FOR_MAX).trimEnd()}…` : words;
  return `For: “${cut}”`;
}

/**
 * The fancy settings of an object, or the first look's defaults when it has
 * none yet.
 * @param {object} object
 * @returns {{look: string, colours: string, curve: number, pop: boolean}}
 */
function fancyOf(object) {
  if (object && object.fancy && typeof object.fancy === 'object') return object.fancy;
  return defaultFancy(FANCY_LOOKS[0].id);
}

/**
 * Show the fancy title controls inside `container`.
 * `onCover` is only passed on page 1; without it there is no cover button.
 * `pen` (also page 1 only, and only when the caller has one) is the comic's pen
 * name: `{ name: () => string, change: (raw) => void }` from
 * fancy/pen.js (`penHook(editor)`). One function reads the name this comic
 * saved, the other writes it as one Undo step. Without the hook the box is not
 * drawn at all, so a panel mounted by an older caller looks exactly as it did.
 * `frame` is the panel (or page) the caption sits in: with it, the first look
 * picked on a caption narrower than FANCY_WIDTH_SHARE of that frame also widens
 * the caption and centres it left to right, in the same undo step as the look.
 * It may be the frame itself or a function that returns it; a function is
 * asked again on every look press, so a caption that moved while the panel was
 * open is measured where it is now (the option's name, `frame`, is the whole
 * agreement with the caller).
 * Each tap calls onChange once with the changed part only: `{ fancy }` with
 * the whole new fancy object, so one tap is one undo step.
 * @param {HTMLElement} container
 * @param {{ object: object, onChange: (patch: object) => void, onCover?: () => void,
 *   pen?: { name: () => string, change: (raw: unknown) => boolean },
 *   frame?: ({ x: number, y: number, w: number, h: number } | null
 *     | (() => ({ x: number, y: number, w: number, h: number } | null))) }} opts
 * @returns {{ update: (object: object) => void, destroy: () => void }}
 */
export function mountFancyPanel(container, { object, onChange, onCover, pen, frame }) {
  let current = object;

  /**
   * The frame as it is at this moment: null when the caller gave none (a page
   * with no panels), so a look pick only changes the look.
   * @returns {{ x: number, y: number, w: number, h: number } | null}
   */
  const frameNow = () => {
    const raw = typeof frame === 'function' ? frame() : frame;
    return raw !== null && typeof raw === 'object' ? raw : null;
  };

  const root = document.createElement('div');
  root.className = 'captions-style-grid';
  /** @type {Array<{ el: HTMLElement, on: (fancy: object) => boolean }>} */
  const marks = [];

  // A group with no label draws no heading: a heading over a single button that
  // already says what it does only makes the child read the same words twice
  // (final check, Fable 10).
  const group = (label, wide) => {
    const cell = document.createElement('div');
    cell.className = wide ? 'captions-style-group captions-style-wide' : 'captions-style-group';
    if (label) {
      const name = document.createElement('div');
      name.className = 'captions-style-label';
      name.textContent = label;
      cell.append(name);
    }
    const row = document.createElement('div');
    row.className = 'captions-style-row';
    cell.append(row);
    root.append(cell);
    return row;
  };

  const change = (part) => {
    // A plain caption has no fancy yet: its first look pick starts from that
    // look's own colours and curve, not from Hero's.
    const plain = !(current && current.fancy && typeof current.fancy === 'object');
    const base = plain && part.look ? defaultFancy(part.look) : fancyOf(current);
    const next = { ...base, ...part };
    // Cover lettering drawn in a narrow box is cover lettering nobody can read:
    // a look picked on a caption narrower than FANCY_WIDTH_SHARE of its panel
    // widens it and centres it, in the same command as the look
    // (fancyWidthPatch, src/packages/captions/noBox.js). The frame is read
    // again here, not kept from mount: the caption may have been moved since.
    const wider = part.look ? fancyWidthPatch(current, frameNow()) : null;
    onChange(wider ? { fancy: next, ...wider } : { fancy: next });
  };

  const button = (row, text, aria, part, on) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'captions-style-btn';
    b.textContent = text;
    b.setAttribute('aria-label', aria);
    b.title = aria;
    b.addEventListener('click', () => change(typeof part === 'function' ? part() : part));
    row.append(b);
    marks.push({ el: b, on });
    return b;
  };

  // Whose words this title changes: one line above the looks (round 4, X3c).
  // It sits in the looks area, under the Caption style buttons, and says the
  // caption's own words, so a look picked here is never a mystery.
  const forCell = document.createElement('div');
  forCell.className = 'captions-style-group captions-style-wide w2-r12-for';
  const forWords = document.createElement('p');
  forWords.className = 'captions-note w2-r12-for-line';
  forWords.textContent = forLine(current && current.text);
  forCell.append(forWords);
  root.append(forCell);

  const looks = group('Look', true);
  for (const look of FANCY_LOOKS) {
    // One word on the tile, on one line at the label's own size (P7); the full
    // name "Hero title" stays the button's accessible name and tooltip.
    const short = SHORT_LOOK_NAMES[look.id] || look.label;
    const tile = button(looks, `${look.emoji} ${short}`, look.label, { look: look.id }, (f) => f.look === look.id);
    // The tiles are the one row in this panel the child picks a picture from, so
    // each carries the word WOW drawn in that look (C28). The full look's name
    // stays the button's accessible name (aria-label, above), for the screen
    // reader and for the specs that read it; the picture under the one word
    // says nothing (alt="").
    tile.classList.add('w2-r12-look');
    const words = document.createElement('span');
    words.className = 'w2-r12-look-words';
    words.textContent = tile.textContent;
    tile.textContent = '';
    tile.append(words, lookPreviewPicture(look.id));
  }
  // The words a long caption would squeeze into tiny letters (N3). It is shown
  // only once the caption carries a fancy title, so a saved title's page and a
  // plain caption's panel look exactly as they did; the words themselves are
  // never cut or changed.
  const longNote = document.createElement('p');
  longNote.className = 'captions-note w2-r12-long-note';
  longNote.textContent = MANY_WORDS_NOTE;
  longNote.hidden = true;
  if (looks.parentElement) looks.parentElement.append(longNote);

  const colours = group('Colours', true);
  for (const id of Object.keys(FANCY_COLOURS)) {
    const set = FANCY_COLOURS[id];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'captions-style-swatch';
    b.style.background = set.face;
    b.setAttribute('aria-label', COLOUR_NAMES[id] || id);
    b.title = COLOUR_NAMES[id] || id;
    b.addEventListener('click', () => change({ colours: id }));
    colours.append(b);
    marks.push({ el: b, on: (f) => f.colours === id });
  }

  const curves = group('Curve', true);
  CURVE_LABELS.forEach((label, step) => {
    button(curves, label, label, { curve: step }, (f) => f.curve === step);
  });

  // "💥 Make it pop" and "📖 Make my cover title" sit on one row: they are the
  // two ways to finish a title, and neither needs a heading of its own (the
  // ready-made rows of the caption style panel are laid out the same way).
  const makes = group(null, true);
  makes.classList.add('final3-u3-pair');
  const popBtn = button(makes, '💥 Make it pop', 'Make it pop', () => ({ pop: !fancyOf(current).pop }), (f) => f.pop === true);

  if (typeof onCover === 'function') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'captions-style-btn';
    b.textContent = '📖 Make my cover title';
    b.setAttribute('aria-label', 'Make my cover title');
    b.title = 'Make my cover title';
    b.addEventListener('click', () => onCover());
    makes.append(b);
  }

  // ------------------------------------------------------------- the pen ---
  // "✍️ Your pen name" (C13): the name a cover is signed with, saved in this
  // comic only (fancy/pen.js). One box, one hint, and nothing at all until the
  // child types: a name is never guessed and never filled in for them.
  const penHook = pen && typeof pen === 'object' && typeof pen.name === 'function'
    && typeof pen.change === 'function' ? pen : null;
  /** What the comic last saved, so a box that still says it writes nothing. */
  let penSaved = '';
  /** @type {HTMLInputElement | null} */
  let penBox = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let penWait = null;
  /** Set once the panel is gone: a late timer must not write to another comic. */
  let dead = false;
  const nameIn = () => cleanPen(penBox ? penBox.value : '');
  const penNameNow = () => {
    try {
      return cleanPen(penHook ? penHook.name() : '');
    } catch {
      return '';
    }
  };
  const writePen = () => {
    if (dead || !penBox || !penHook) return;
    const name = nameIn();
    if (name === penSaved) return;
    penSaved = name;
    try {
      penHook.change(name);
    } catch {
      // The name stays in the box, so the child can try the same one again.
      penSaved = penNameNow();
    }
  };
  const stopPenWait = () => {
    if (penWait !== null) {
      clearTimeout(penWait);
      penWait = null;
    }
  };
  // Typing writes once the child pauses, so a word of eight letters is one Undo
  // step and not eight (C13). Enter, leaving the box and closing the panel all
  // write at once, so nothing typed is ever left behind.
  const waitThenWritePen = () => {
    stopPenWait();
    penWait = setTimeout(() => {
      penWait = null;
      writePen();
    }, PEN_WRITE_WAIT);
  };

  if (penHook && typeof onCover === 'function') {
    penSaved = penNameNow();
    const cell = document.createElement('div');
    cell.className = 'captions-style-group captions-style-wide w2-r12-pen';
    const label = document.createElement('label');
    label.className = 'captions-style-label';
    label.htmlFor = PEN_BOX_ID;
    label.textContent = `✍️ ${PEN_LABEL}`;
    penBox = document.createElement('input');
    penBox.type = 'text';
    penBox.id = PEN_BOX_ID;
    penBox.className = 'captions-input w2-r12-pen-box';
    penBox.maxLength = PEN_MAX;
    penBox.autocomplete = 'off';
    penBox.setAttribute('autocapitalize', 'words');
    penBox.setAttribute('aria-describedby', PEN_HINT_ID);
    // The comic's own name, or an empty box: never prefilled with anything else.
    penBox.value = penSaved;
    const hint = document.createElement('p');
    hint.className = 'captions-note';
    hint.id = PEN_HINT_ID;
    hint.textContent = PEN_HINT;
    penBox.addEventListener('input', waitThenWritePen);
    penBox.addEventListener('change', () => {
      stopPenWait();
      writePen();
    });
    penBox.addEventListener('blur', () => {
      stopPenWait();
      writePen();
    });
    penBox.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      stopPenWait();
      writePen();
    });
    cell.append(label, penBox, hint);
    root.append(cell);
  }

  // Undo, or the byline deleted on the page: the box says what the comic says,
  // but never while a typed name is still waiting to be written.
  const syncPen = () => {
    if (!penBox || penWait !== null) return;
    const name = penNameNow();
    if (name === penSaved) return;
    penSaved = name;
    penBox.value = name;
  };

  const refresh = () => {
    syncPen();
    const fancy = fancyOf(current);
    const hasFancy = Boolean(current && current.fancy && typeof current.fancy === 'object');
    forWords.textContent = forLine(current && current.text);
    // N3: only a caption that carries a fancy title with many words is told so.
    longNote.hidden = !(hasFancy && hasManyWords(current && current.text));
    for (const mark of marks) mark.el.setAttribute('aria-pressed', String(mark.on(fancy)));
  };

  /**
   * Bring the whole of this panel into view inside whatever scrolls it (the
   * dock body on a laptop and a phone) - wave 5, N5. The Fancy title panel sits
   * at the foot of the Caption style controls, below the fold of a 1366x768
   * dock; when the child presses "Fancy title" the panel drops down out of
   * sight, and the Curve row and pen name box below it could only be reached by
   * guessing that the dock scrolls. This scrolls the dock the shortest way that
   * shows the panel's foot (Curve, Make it pop, the pen name), leaving the top
   * of the panel in view too whenever the whole panel fits. It never scrolls a
   * page, only the nearest box that already scrolls; and when the panel already
   * fits where it is (or nothing scrolls, as in a test window) it does nothing.
   */
  const reveal = () => {
    if (dead) return;
    let box = root.parentElement;
    while (box && box !== document.documentElement && box !== document.body) {
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(box) : null;
      const scrolls = style && /(auto|scroll)/.test(`${style.overflowY} ${style.overflow}`);
      if (scrolls && box.scrollHeight > box.clientHeight + 1) break;
      box = box.parentElement;
    }
    if (!box || box === document.body || box === document.documentElement) return;
    const panel = root.getBoundingClientRect();
    const view = box.getBoundingClientRect();
    if (!panel.height || !view.height) return;
    const pad = 4;
    if (panel.height <= view.height - 2 * pad) {
      // The whole panel fits in the box: scroll the shortest way that shows
      // all of it, so Curve and the pen name at its foot are in view.
      const over = panel.bottom - (view.bottom - pad);
      if (over > 0) box.scrollTop += over;
      else if (panel.top < view.top + pad) box.scrollTop -= (view.top + pad) - panel.top;
    } else {
      // A box shorter than the panel (a phone's sheet): start the child at the
      // top of the panel, the looks, and the rest scrolls below it as before.
      box.scrollTop += panel.top - (view.top + pad);
    }
  };

  container.append(root);
  refresh();
  void popBtn;

  // After the dock's own layout pass (it places the dock on the next frame),
  // so the box this panel scrolls is already where it will stay (N5).
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(reveal));
  } else if (typeof setTimeout === 'function') {
    setTimeout(reveal, 0);
  }

  return {
    update(next) {
      current = next;
      refresh();
    },
    destroy() {
      // A name the child typed and left in the box is written before the panel
      // goes: closing the panel must never lose the name (C13).
      stopPenWait();
      writePen();
      dead = true;
      penBox = null;
      root.remove();
      marks.length = 0;
    },
  };
}
