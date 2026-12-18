/**
 * Storyboard tool (plan B2 point 4, item C2, milestone M3).
 *
 * The child types the story beats and the dialogue, and this tool lays out
 * the pages, panels, captions, bubbles and characters. The draft is kept per
 * comic in localStorage, so closing the dialog loses nothing.
 *
 * The maths lives in ./plan.js and the page building in ./build.js; this file
 * is only the <dialog> and its buttons. Every change to the comic goes through
 * editor.stack.execute(), inside one transaction, so undo works.
 */
import { registry } from '../../core/registry.js';
import '../../ui/w2-R6.css';
import { LIMITS, createObject, createPage, newId } from '../../format/comic.js';
import { shapeOf } from '../../format/shapes.js';
import { CastStore } from '../../core/castStore.js';
import { ComicStore } from '../../save/projects.js';
import { addAssetCommand } from '../../core/assetEdits.js';
import { hashBlob } from '../../core/assets.js';
import { addObject, addPage, putCharacter } from '../../core/edits.js';
import { applyLayout } from '../panels/apply.js';
import { effectivePanels } from '../panels/effective.js';
import { layoutFor } from '../panels/layouts.js';
import { cropToCover } from '../images/cropCover.js';
import { readPixels, pixelsBlob } from '../images/index.js';
import { ensureMycharsStyles } from '../mychars/index.js';
import { MAX_NAME, PICTURE_STYLE, cleanLabel } from '../mychars/poses.js';
import { checkPictureBytes, checkPictureFile } from '../images/files.js';
import { characterArtUrl } from '../characters/builder.js';
import { makeStoryboardPages } from './build.js';
import { IDEA_STORAGE_KEY, ideaFrom, parseBag } from './ideas.js';
import {
  adventureBoard, freeKitCrops, kitArt, kitHeroOf, kitHeroes, kitPlaces, readableCastHero,
  readyMadeHeroes,
} from './kit.js';
import { dressPick, isAppleDevice, pasteHintWords, readyMadeChipLabel } from './kitPick.js';
import '../../ui/w5-adventure.css';
import {
  DEFAULT_PANELS_PER_PAGE,
  MAX_BEATS,
  MAX_LINES_PER_BEAT,
  MAX_WHAT,
  PANEL_COUNTS,
  formatLines,
  normaliseBoard,
  newBeat,
  pageCount,
  parseLines,
  spokenLineCount,
  summaryText,
} from './plan.js';

const STYLE_ID = 'storyboard-style';
/**
 * The count line in the footer. With nothing typed yet the count says nothing
 * a child can act on, so it says what to do first. It counts panels, because a
 * panel on the page is one beat of the story: one card, one panel.
 * The line is hidden while the 4-page adventure is open: that has its own
 * "Pick a hero and a place first." under its grey button.
 * @param {Parameters<typeof summaryText>[0]} board
 * @returns {string}
 */
function summaryLine(board) {
  return pageCount(board) !== 0 ? summaryText(board) : 'Write what happens in panel 1 first.';
}

/** The draft of one comic, so two comics never share a storyboard. */
const DRAFT_PREFIX = 'comic-studio:storyboard:';

/**
 * The story starters this browser has already given (C9). Kept beside the
 * drafts, not in the comic: an idea is a help for the child, not part of their
 * story. A blocked store only means an idea may come round again sooner.
 * @returns {number[]} the ideas not yet given
 */
function readIdeaBag() {
  try {
    return parseBag(window.localStorage.getItem(IDEA_STORAGE_KEY));
  } catch {
    return [];
  }
}

/** @param {number[]} bag the ideas not yet given */
function writeIdeaBag(bag) {
  try {
    window.localStorage.setItem(IDEA_STORAGE_KEY, JSON.stringify(bag));
  } catch {
    // The next press may repeat an idea; nothing else changes.
  }
}

/** @type {null | { open: () => void, close: () => void, destroy: () => void }} */
let ui = null;
/** Warn about a full or blocked localStorage only once, not on every keystroke. */
let storageWarned = false;
const STORAGE_WARNING = 'This browser will not keep the storyboard after you close it. Make the pages before you leave. 💾';

const CSS = `
.storyboard-dialog {
  width: min(880px, 94vw);
  max-width: 94vw;
  max-height: 90vh;
  padding: 0;
  border: 4px solid #222222;
  border-radius: 24px;
  background: #fffdf5;
  color: #141414;
  font-family: system-ui, sans-serif;
  font-size: 18px;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.35);
}
.storyboard-dialog[open] { display: flex; flex-direction: column; }
.storyboard-dialog::backdrop { background: rgba(20, 20, 30, 0.55); }
.storyboard-head { padding: 18px 24px 4px; }
/* The title and "📖 4-page adventure" share one row, so the storyboard opens
   with its first panel's two boxes on screen instead of a row lower down. */
/* A phone is narrower than the title and this button side by side, so the row
   wraps there and the button keeps a line of its own, as it had before. */
.storyboard-head-row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.storyboard-title { margin: 0; font-size: 28px; line-height: 1.2; }
.storyboard-head-row > .storyboard-title { flex: 1 1 auto; }
.storyboard-head-row > .storyboard-kit-toggle { flex: 0 0 auto; margin: 0; }
.storyboard-hint { margin: 6px 0 0; font-size: 18px; color: #444444; }
.storyboard-count {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  padding: 14px 24px 6px;
}
.storyboard-count-label { font-weight: 700; margin-right: 4px; }
.storyboard-toggle {
  min-width: 68px;
  min-height: 54px;
  font: 700 24px/1 system-ui, sans-serif;
  color: #141414;
  background: #f2f2f2;
  border: 3px solid #222222;
  border-radius: 14px;
  cursor: pointer;
}
.storyboard-toggle[aria-pressed='true'] { background: #ffd23f; color: #1d1d1d; border-width: 4px; }
.storyboard-list {
  flex: 1 1 auto;
  min-height: 120px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 10px 24px 4px;
  overscroll-behavior: contain;
}
.storyboard-empty { margin: 4px 0; color: #555555; }
.storyboard-warn { margin: 2px 0 0; font-weight: 700; color: #8a4b00; }
.storyboard-warn[hidden] { display: none; }
.storyboard-beat {
  border: 3px solid #9aa7b4;
  border-radius: 18px;
  padding: 10px 12px 12px;
  background: #ffffff;
}
.storyboard-beat-head { display: flex; align-items: center; gap: 8px; }
.storyboard-num {
  display: grid;
  place-items: center;
  min-width: 40px;
  height: 40px;
  padding: 0 12px;
  border-radius: 999px;
  background: #e8f1ff;
  font-weight: 800;
  font-size: 20px;
  white-space: nowrap;
}
.storyboard-beat-head .storyboard-icon-btn:first-of-type { margin-left: auto; }
.storyboard-label { display: block; margin: 10px 0 4px; font-weight: 700; }
.storyboard-field {
  display: block;
  width: 100%;
  box-sizing: border-box;
  min-height: 62px;
  padding: 10px 12px;
  font: 18px/1.4 system-ui, sans-serif;
  color: #141414;
  background: #fbfbff;
  border: 2px solid #333333;
  border-radius: 12px;
  resize: vertical;
}
.storyboard-field:focus { outline: 3px solid #2f6bd8; outline-offset: 1px; }
.storyboard-icon-btn {
  min-width: 50px;
  min-height: 50px;
  font: 20px/1 system-ui, sans-serif;
  background: #f2f2f2;
  border: 2px solid #222222;
  border-radius: 12px;
  cursor: pointer;
}
.storyboard-icon-btn:disabled { opacity: 0.35; cursor: default; }
.storyboard-icon-btn:hover:enabled { background: #e6f0ff; }
.storyboard-add, .storyboard-kit-toggle {
  min-height: 54px;
  margin: 4px 24px 8px;
  padding: 0 18px;
  font: 700 18px/1 system-ui, sans-serif;
  color: #141414;
  background: #d9f2dc;
  border: 3px solid #222222;
  border-radius: 14px;
  cursor: pointer;
}
.storyboard-add:disabled { opacity: 0.6; cursor: default; }
.storyboard-msg { min-height: 26px; margin: 0; padding: 0 24px; font-weight: 700; color: #b00020; }
/* The adventure's own rows sit inside the scrolling list, which already pads
   its left edge: without this their headings, rows and its green button would
   stand 24 px in from the sentence at the top. */
.storyboard-kit > .storyboard-count { padding-left: 0; padding-right: 0; }
.storyboard-kit > .storyboard-count > .storyboard-add { margin-left: 0; margin-right: 0; }
/* Under "Pick a place": the small line that says a picture can be pasted too.
   Only a laptop with a mouse has Ctrl+V/Cmd+V to press, so phones keep it hidden. */
.storyboard-kit-hint { display: none; margin: -6px 0 0; font-size: 14px; color: #555555; }
@media (min-width: 700.02px) and (min-height: 500.02px) and (hover: hover) and (pointer: fine) {
  .storyboard-kit-hint { display: block; }
}
/* The picture chooser is a chip like the places beside it, with words and no
   picture of its own. */
.storyboard-kit-choose { display: inline-flex; align-items: center; padding: 0 14px; }
/* The adventure's picks are many (the comic's own, My cast's and the
   ready-made ones), so on the laptop they are sized to fit the dialog without
   scrolling: 46 px targets, the dialog's own 18 px words, a smaller picture and
   tick. Phones keep their 54 px chips, the chip's own look. */
@media (min-width: 700.02px) and (min-height: 500.02px) and (hover: hover) and (pointer: fine) {
  .storyboard-kit .storyboard-pick,
  .storyboard-kit .storyboard-kit-choose {
    min-height: 46px;
    padding: 0 12px 0 8px;
    gap: 6px;
    font: 700 18px/1.2 system-ui, sans-serif;
  }
  .storyboard-kit .storyboard-pick-picture { width: 32px; height: 32px; }
  .storyboard-kit .storyboard-pick-tick { width: 16px; font-size: 18px; }
}
.storyboard-kit > .storyboard-count { padding-top: 8px; padding-bottom: 2px; }
.storyboard-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: flex-end;
  padding: 10px 24px 18px;
  border-top: 3px solid #e4e4e4;
}
.storyboard-summary { margin-right: auto; font-weight: 700; }
.storyboard-primary, .storyboard-secondary {
  min-height: 54px;
  padding: 0 20px;
  font: 700 18px/1 system-ui, sans-serif;
  border: 3px solid #222222;
  border-radius: 14px;
  cursor: pointer;
}
.storyboard-primary { background: #2f8f46; color: #ffffff; }
/* Not ready yet: dark words on the light green (no see-through white on pale
   green, which a child cannot read), still plainly not the bright button. */
.storyboard-primary:disabled { opacity: 1; background: #d9f2dc; color: #141414; cursor: default; }
.storyboard-secondary { background: #f2f2f2; color: #141414; }
`;

function injectStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

function removeStyle() {
  const style = document.getElementById(STYLE_ID);
  if (style) style.remove();
}

/** @param {string} tag @param {string} className @param {string} [text] */
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @param {string} text @param {string} label */
function iconButton(text, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'storyboard-icon-btn';
  button.textContent = text;
  button.title = label;
  button.setAttribute('aria-label', label);
  return button;
}

/**
 * A free name for a copy of a My cast character: the item's own name when this
 * comic has not taken it, else "Name 2", "Name 3"… and never past MAX_NAME.
 * @param {unknown} name
 * @param {{ name?: string }[]} others  the characters this comic already has
 * @returns {string}
 */
function freeCastName(name, others) {
  const taken = new Set((others || []).map((one) => (one && typeof one.name === 'string' ? one.name : '')));
  const stem = (cleanLabel(typeof name === 'string' ? name : '') || 'Hero').slice(0, MAX_NAME);
  if (!taken.has(stem)) return stem;
  for (let n = 2; n < 100; n += 1) {
    const next = `${stem} ${n}`.slice(0, MAX_NAME);
    if (!taken.has(next)) return next;
  }
  return stem;
}

/**
 * Copy a My cast picture character into this comic, so the 4-page adventure can
 * draw it exactly like a character the child made here. The pictures are already
 * in the store every comic reads them from, so only their records come along.
 * The copy keeps the item's `castId`: a second kit finds it and copies nothing.
 * @param {import('../../core/editor.js').Editor} editor
 * @param {object} item  a My cast character (its poses and their pictures)
 * @returns {string} the id of the character now in this comic
 * @throws {Error} when the item has no picture this comic can use
 */
function copyCastCharacter(editor, item) {
  const comic = editor.comic;
  const pictures = item && item.assets && typeof item.assets === 'object' ? item.assets : {};
  const poses = (Array.isArray(item.poses) ? item.poses : [])
    .filter((pose) => pose && typeof pose.hash === 'string' && pose.hash && pictures[pose.hash]);
  if (!poses.length) throw new Error('That character has no picture yet.');
  const made = {
    id: newId('char'),
    name: freeCastName(item.name, comic.characters || []),
    style: PICTURE_STYLE,
    parts: {},
    colors: {},
    poses: poses.map((pose) => {
      const one = { name: cleanLabel(pose.name) || 'pose', hash: pose.hash };
      if (typeof pose.scale === 'number' && Number.isFinite(pose.scale)) one.scale = pose.scale;
      return one;
    }),
    castId: item.castId,
  };
  for (const pose of made.poses) {
    if (comic.assets && comic.assets[pose.hash]) continue;
    const entry = pictures[pose.hash];
    editor.stack.execute(addAssetCommand(comic, {
      hash: pose.hash, mime: entry.mime, width: entry.width, height: entry.height,
    }));
  }
  editor.stack.execute(putCharacter(comic, made, `add ${made.name}`));
  return made.id;
}

/**
 * Are these bytes already in the store? Asked BEFORE every put, so a picture
 * that was there before this run — one another comic shows, or one an earlier
 * press of this tray stored — is never named as this run's to free.
 * A store that cannot answer counts as "was there": an extra picture costs a
 * little room, a picture taken away cannot be got back.
 * @param {{ has?: Function, get?: Function }} assets
 * @param {Blob} blob
 * @returns {Promise<boolean>}
 */
async function storedBefore(assets, blob) {
  try {
    const hash = await hashBlob(blob);
    if (typeof assets.has === 'function') return await assets.has(hash);
    if (typeof assets.get === 'function') return Boolean(await assets.get(hash));
    return true;
  } catch {
    return true;
  }
}

/**
 * Are the bytes of this picture still in the store, ready to be drawn? A record
 * in `comic.assets` or in a My cast item says only that the picture was once
 * there; a picture whose bytes are gone paints nothing, so the kit asks the
 * store itself before it makes anything (review S4).
 * @param {{ get?: Function, has?: Function } | null} assets
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
async function storedPicture(assets, hash) {
  if (!assets || typeof hash !== 'string' || !hash) return false;
  try {
    if (typeof assets.get === 'function') return Boolean(await assets.get(hash));
    if (typeof assets.has === 'function') return await assets.has(hash);
    return true;
  } catch {
    // The store could not be read: nothing is made with a picture it cannot draw.
    return false;
  }
}

/** My comics and their bin, read off the database the pictures live in. */
let savedComics = null;

/**
 * The comics saved on this device, for the shared-picture guards: a picture is
 * only let go when no other comic shows it, and that question is asked of the
 * same store the save path asks (src/save/comicFile.js). A store that cannot be
 * opened is null, which every caller reads as "the saved comics cannot be
 * asked": nothing goes.
 * @param {import('../../core/editor.js').Editor} editor
 * @returns {Promise<object | null>}
 */
async function savedComicsFor(editor) {
  if (savedComics) return savedComics;
  try {
    const castStore = await CastStore.open(undefined, { assets: editor.assets });
    savedComics = castStore && castStore.db ? new ComicStore(castStore.db) : null;
  } catch (error) {
    console.warn('Could not read My comics for the kit:', error);
    savedComics = null;
  }
  return savedComics;
}

/** The setting's pixels cut to each panel shape, one picture per shape: the
 * format has no crop, so a background that fills a panel without squashing is
 * the centred part of the picture that has the panel's shape (A2's cropToCover,
 * src/packages/images/cropCover.js). The picture's own type goes in, as
 * mychars/save.js placeBackgroundOnFrame does, so a JPEG photo stays a JPEG
 * instead of a PNG several times its size.
 * A shape the picture already has, and a picture that cannot be read, keep the
 * setting itself (the same rule save.js applies: no copy to store).
 *
 * The cuts are stored into `crops` and `ledger`, both owned by the caller, so a
 * cut already put when this throws is freed with the rest (review D2-4). Only a
 * hash THIS run itself put into the store goes into `ledger`: a cut is the same
 * bytes as any other cut of the same place at the same panel size, so the store
 * is asked about the hash BEFORE the put, and a picture that was already there
 * belongs to another comic or to an earlier press and is never this run's to
 * free (review: the shared-picture rule).
 *
 * `stopped` is asked after every await, so a closed or reopened dialog stops
 * the cutting before the next picture is stored (review S5).
 * @param {import('../../core/editor.js').Editor} editor
 * @param {object} comic
 * @param {object[]} pages the 4 pages, before they join the comic
 * @param {{ hash: string, width: number, height: number, mime?: string } | null} setting
 * @param {Map<string, { hash: string } | null>} crops one entry per panel shape
 * @param {Set<string>} ledger the hashes this run stored that were not there before
 * @param {() => boolean} stopped true once this run may not go on
 * @returns {Promise<void>}
 */
async function kitCropEntries(editor, comic, pages, setting, crops, ledger, stopped) {
  if (!setting || !editor.assets) return;
  const type = typeof setting.mime === 'string' && setting.mime ? setting.mime : 'image/png';
  let blob = null;
  try {
    blob = await editor.assets.get(setting.hash);
  } catch (error) {
    // A picture read from the store did not come: the kit still paints with it.
    console.warn('A background could not be read for the kit:', error);
  }
  if (!blob || stopped()) return;
  for (const page of pages) {
    for (const frame of effectivePanels(comic, page)) {
      if (stopped()) return;
      const key = `${Math.round(frame.w)}x${Math.round(frame.h)}`;
      if (crops.has(key)) continue;
      crops.set(key, null);
      try {
        const cut = await cropToCover(blob, setting.width, setting.height, frame, type);
        if (stopped()) return;
        const whole = cut && cut.width === setting.width && cut.height === setting.height;
        if (whole) continue;
        const known = await storedBefore(editor.assets, cut.blob);
        if (stopped()) return;
        const entry = await editor.assets.put(cut.blob, { width: cut.width, height: cut.height });
        crops.set(key, entry);
        if (!known && entry && typeof entry.hash === 'string' && entry.hash) ledger.add(entry.hash);
      } catch (error) {
        console.warn('A background could not be cropped for the kit:', error);
      }
    }
  }
}

/**
 * Take the kit's cut pictures out of the store again, for a run that stops
 * before it puts them on a page (review C2-3). Only the hashes this press
 * itself stored are offered, and they go through the shared-picture guards in
 * kit.js freeKitCrops — another comic, My cast or a saved comic that shows the
 * same bytes keeps them.
 * @param {import('../../core/editor.js').Editor} editor
 * @param {Set<string>} ledger the hashes this press stored itself
 * @param {object} comic the comic the cuts were made for
 * @returns {Promise<void>}
 */
async function freeCrops(editor, ledger, comic) {
  if (!ledger || !ledger.size || !editor.assets) return;
  const store = await savedComicsFor(editor);
  await freeKitCrops(editor.assets, ledger, { comic, store, openComic: editor.comic });
  // The run is over: what is left is someone else's to keep, not this run's.
  ledger.clear();
}

/**
 * @param {import('../../core/editor.js').Editor} editor
 * @returns {{ open: () => void, close: () => void, destroy: () => void }}
 */
function createUI(editor) {
  /** @type {import('./plan.js').Storyboard} */
  let board = { panelsPerPage: DEFAULT_PANELS_PER_PAGE, beats: [] };
  /** The comic this board belongs to, so two comics never mix drafts. */
  let boardComicId = null;
  /** False after a save failed: the board in memory is then newer than storage. */
  let saved = true;

  const dialog = document.createElement('dialog');
  dialog.className = 'storyboard-dialog';
  dialog.setAttribute('aria-label', 'Storyboard');

  const head = element('div', 'storyboard-head');
  const headRow = element('div', 'storyboard-head-row');
  headRow.append(element('h2', 'storyboard-title', '📋 Storyboard'));
  head.append(headRow);
  const hint = element('p', 'storyboard-hint', 'Type what happens in each panel. The app draws the pages, bubbles and people.');
  head.append(hint);

  const countRow = element('div', 'storyboard-count');
  // The four choices are one group; the names that share the row are another.
  const countGroup = element('div', 'storyboard-count-group');
  countGroup.setAttribute('role', 'group');
  countGroup.setAttribute('aria-label', 'Panels on each page');
  countGroup.append(element('span', 'storyboard-count-label', 'Panels on each page'));
  countRow.append(countGroup);
  /** @type {HTMLButtonElement[]} */
  const toggles = [];
  for (const count of PANEL_COUNTS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'storyboard-toggle';
    button.textContent = String(count);
    button.dataset.count = String(count);
    button.setAttribute('aria-label', `${count} ${count === 1 ? 'panel' : 'panels'} on each page`);
    button.addEventListener('click', () => {
      board.panelsPerPage = count;
      commit();
    });
    toggles.push(button);
    countGroup.append(button);
  }

  const list = element('div', 'storyboard-list');

  const addButton = document.createElement('button');
  addButton.type = 'button';
  addButton.className = 'storyboard-add';
  addButton.textContent = '➕ Add a panel';
  addButton.addEventListener('click', () => {
    if (board.beats.length >= MAX_BEATS) return;
    board.beats.push(newBeat());
    commitAndRender();
    const fields = list.querySelectorAll('.storyboard-field');
    const last = fields[fields.length - 1];
    if (last && typeof last.focus === 'function') last.focus();
  });

  /** The lines box the child typed in last: a cast name goes where they are (C22). */
  let lastLinesBeat = '';
  /** This render's two boxes, per beat, so a button types into the live one. */
  const boxesOf = new Map();
  /** The cast's names, drawn again with each render and kept on the top row. */
  let castRow = null;

  // ------------------------------------- 🎲 Give me an idea (C9) ---
  // The idea and the add button share one row, so the dialog is no taller than
  // it was and both are reached without scrolling on a phone.
  const actions = element('div', 'storyboard-actions');
  const ideaButton = document.createElement('button');
  ideaButton.type = 'button';
  ideaButton.className = 'storyboard-idea';
  ideaButton.textContent = '🎲 Give me an idea';
  ideaButton.title = 'Put a story idea in the next empty panel';
  ideaButton.addEventListener('click', () => { giveIdea(); });
  actions.append(addButton, ideaButton);

  // ------------------------------------------- 📖 4-page adventure ---
  /** The value of the plain-background pick: no picture, the panel's own colour. */
  const PLAIN_PLACE = 'plain';
  /** The hero and the place the kit will use: a character id here, or cast:<id>. */
  let kitHero = '';
  let kitPlace = '';
  /** Pictures picked with "🖼️ Choose a picture" in this opening of the dialog. */
  let kitPicked = [];
  /** Hashes this dialog opening stored that the comic has not kept yet. */
  let kitChosen = new Set();
  /** The comic this opening's chosen pictures belong to. */
  let kitChosenComic = null;
  /** One token per picture request; a newer request or another place pick drops it. */
  let kitPictureRequest = 0;
  /** Chosen pictures being written right now, by their normalized hash. */
  const kitStoring = new Map();
  /** The guarded cleanups still running (releaseChosen): a new picture waits
   *  for them before asking whether its bytes are already stored, so a
   *  cleanup never takes away bytes a newer pick is counting on. */
  let kitReleasing = Promise.resolve();
  /** True from the press until the pages are made: one press is one undo step. */
  let kitBusy = false;
  /**
   * The opening this dialog is, counted up on every open and every close. A
   * press remembers the number it began under, so a run that is closed, or
   * closed and opened again, can never go on to make pages (review S5).
   */
  let kitGen = 0;
  /** My cast's picture characters, read once per dialog. */
  let kitCast = [];
  let kitCastAsked = false;

  const kitPanel = element('div', 'storyboard-list storyboard-kit');
  kitPanel.style.display = 'none';
  const heroRow = element('div', 'storyboard-count storyboard-heroes');
  const placeRow = element('div', 'storyboard-count');
  const placeNote = element('p', 'storyboard-empty', '');
  placeNote.hidden = true;
  const makeKit = document.createElement('button');
  makeKit.type = 'button';
  // The same green as "➕ Add a beat": the dialog's one primary button stays
  // "📄 Make pages", which the storyboard's own tests press.
  makeKit.className = 'storyboard-add';
  makeKit.textContent = '✅ Make my 4 pages';
  makeKit.disabled = true;
  makeKit.addEventListener('click', () => { makeKitPages(); });
  // Under the grey button: why it is grey, in the dialog's own quiet words
  // (Fable: a child must never be left pressing a button that never turns on).
  const kitNote = element('p', 'storyboard-empty', 'Pick a hero and a place first.');
  kitNote.hidden = true;
  // Under "Pick a place": a picture already copied can be pasted in too. Only
  // a laptop with a mouse shows it (the stylesheet hides it elsewhere), and a
  // Mac says Cmd+V where another computer says Ctrl+V.
  const apple = typeof navigator !== 'undefined' && isAppleDevice(navigator.platform, navigator.userAgent);
  const kitPasteHint = element('p', 'storyboard-kit-hint', pasteHintWords(apple));
  // The file chooser behind "🖼️ Choose a picture": only pictures are offered.
  const pictureInput = document.createElement('input');
  pictureInput.type = 'file';
  pictureInput.accept = 'image/*';
  pictureInput.hidden = true;
  pictureInput.tabIndex = -1;
  pictureInput.addEventListener('change', () => {
    const file = pictureInput.files && pictureInput.files[0];
    pictureInput.value = '';
    if (file) choosePlacePicture(file);
  });
  // The chooser is one button, made once so the row can draw it again without
  // losing the file input it opens.
  const choosePicture = document.createElement('button');
  choosePicture.type = 'button';
  choosePicture.className = 'storyboard-toggle storyboard-kit-choose';
  choosePicture.textContent = '🖼️ Choose a picture';
  choosePicture.addEventListener('click', () => {
    if (kitBusy) return;
    message.textContent = '';
    pictureInput.click();
  });
  kitPanel.append(heroRow, placeRow, kitPasteHint, placeNote, pictureInput);
  // A picture pasted while the dialog is open (Ctrl+V) goes to the place pick,
  // as the small hint under the row says; the canvas behind does not get it.
  // While pages are being made the paste does nothing at all.
  dialog.addEventListener('paste', (event) => {
    if (kitPanel.style.display === 'none') return;
    const files = event.clipboardData && event.clipboardData.files;
    const file = files && files[0];
    if (!file || !/^image\//.test(file.type || '')) return;
    event.preventDefault();
    event.stopPropagation();
    if (kitBusy) return;
    choosePlacePicture(file);
  });

  const kitButton = document.createElement('button');
  kitButton.type = 'button';
  // The same green button as "➕ Add a panel", under a name of its own so the
  // tests and the CSS can tell the two apart.
  kitButton.className = 'storyboard-kit-toggle';
  kitButton.textContent = '📖 4-page adventure';
  kitButton.setAttribute('aria-expanded', 'false');
  // In the title's row, at the right: the dialog's height is what the first
  // panel needs, and this button never has to stand on a row of its own.
  headRow.append(kitButton);
  /**
   * Show the adventure instead of the beats. The storyboard's own "📄 Make
   * pages" and its "N beats → N pages" line step aside while it is open: a child
   * making the 4 pages sees one make button, not two (Fable item 7). Closing it
   * brings both back, exactly as they were.
   * @param {boolean} on
   */
  function showKit(on) {
    kitPanel.style.display = on ? '' : 'none';
    // The adventure's make button and its quiet line live in the footer (so
    // the taller picture-card rows all fit 1366x768 without scrolling) and
    // only show while the adventure is open.
    makeKit.style.display = on ? '' : 'none';
    kitNote.style.display = on ? '' : 'none';
    dialog.classList.toggle('storyboard-kit-open', on);
    countRow.style.display = on ? 'none' : '';
    list.style.display = on ? 'none' : '';
    actions.style.display = on ? 'none' : '';
    addButton.style.display = on ? 'none' : '';
    makeButton.style.display = on ? 'none' : '';
    summary.style.display = on ? 'none' : '';
    summary.textContent = summaryLine(board);
    // In the adventure the boxes to type in are hidden: the sentence at the
    // top says what to pick instead, and the toggle back says it goes back to
    // those panels without losing them.
    hint.textContent = on
      ? 'Pick a hero and a place'
      : 'Type what happens in each panel. The app draws the pages, bubbles and people.';
    kitButton.textContent = on ? '◀ Back to my panels' : '📖 4-page adventure';
    kitButton.setAttribute('aria-expanded', String(on));
  }

  kitButton.addEventListener('click', () => {
    const on = kitPanel.style.display === 'none';
    showKit(on);
    if (on) {
      renderKit();
      readCast();
    }
  });

  /**
   * A pick: the same look as the panel-count buttons, pressed when chosen, with
   * a picture of what it will paint and a tick on the chosen one (R9).
   * `key` is the pick itself, so a rebuilt row can find the chip again and keep
   * the focus on it (review C2-6).
   * @param {{ label: string, key: string, hash?: string }} choice
   * @param {boolean} pressed
   * @param {() => void} onPick
   */
  /**
   * The picks' pictures while the dialog is open, by hash: one read each, however
   * often the rows are drawn. Closing the dialog gives their URLs back, also one
   * that arrives afterwards, as My stuff does with its own.
   * @type {Map<string, Promise<string | null>>}
   */
  const kitUrls = new Map();
  const kitPictures = {
    url(hash) {
      if (!kitUrls.has(hash)) kitUrls.set(hash, Promise.resolve(editor.assets ? editor.assets.url(hash) : null));
      return kitUrls.get(hash);
    },
  };
  dialog.addEventListener('close', () => {
    for (const [hash, url] of kitUrls) {
      const free = () => { if (!kitUrls.has(hash) && editor.assets) editor.assets.release(hash); };
      url.then(free, free);
    }
    kitUrls.clear();
    releaseChosen();
  });

  function kitChip(choice, pressed, onPick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'storyboard-toggle storyboard-pick';
    // The name is the chip's own words, so the row's words never change; the
    // picture (alt="") and the tick (aria-hidden) add nothing for a screen
    // reader, and the chosen state is aria-pressed, below.
    dressPick(button, {
      label: choice.label, hash: choice.hash, assets: kitPictures,
      url: choice.url, plain: choice.plain,
    });
    button.setAttribute('aria-pressed', String(Boolean(pressed)));
    // A press reads and cuts the place for a moment; the two picks cannot be
    // moved under it, so the pages that are made are the ones on the screen
    // when the button went down (review S6).
    if (kitBusy) button.disabled = true;
    if (choice.key) button.dataset.key = choice.key;
    button.addEventListener('click', onPick);
    return button;
  }

  /** This comic's picture characters with a picture, then My cast's, then the ready-made ones. */
  function heroChoices() {
    const comic = editor.comic;
    const characters = Array.isArray(comic.characters) ? comic.characters : [];
    const choices = kitHeroes(comic).map((one) => ({ key: one.id, label: one.name, castId: '' }));
    for (const item of kitCast) {
      if (!item || typeof item.castId !== 'string' || !item.castId) continue;
      if (characters.some((one) => one && one.castId === item.castId)) continue;
      // A cast character whose picture cannot be read would paint nothing.
      if (!readableCastHero(item)) continue;
      choices.push({ key: `cast:${item.castId}`, label: cleanLabel(item.name) || 'Hero', castId: item.castId });
    }
    // Always on offer, after the comic's own and My cast heroes: the same
    // ready-made characters the 🧍 Character drawer shows. A drawn character
    // has no picture in the store; its chip shows the art it is drawn with.
    for (const one of readyMadeHeroes()) {
      const own = characters.find((c) => c && c.id === one.id);
      choices.push({
        key: `ready:${one.id}`,
        readyId: one.id,
        label: readyMadeChipLabel(own, one),
        castId: '',
        url: characterArtUrl(own || one.character),
      });
    }
    return choices;
  }

  /**
   * Draw the two pick rows. `focus` is the chip just pressed: the row is built
   * again, so the new button takes the old one's focus, and the child who
   * presses a chip keeps their place on the keyboard.
   * @param {{ row: HTMLElement, key: string } | null} [focus]
   */
  function renderKit(focus = null) {
    const heroes = heroChoices();
    heroRow.textContent = '';
    heroRow.append(element('span', 'storyboard-count-label', '🦸 Pick your hero'));
    for (const hero of heroes) {
      const chip = kitChip({
        label: hero.label,
        key: hero.key,
        // The picture the pages will get: the hero's first pose, here or in My
        // cast (R9), or the drawn ready-made character's own art.
        hash: heroPictureHash(editor.comic, hero.key, hero.castId),
        url: hero.url,
      }, kitHero === hero.key, () => {
        kitHero = hero.key;
        renderKit({ row: heroRow, key: hero.key });
      });
      if (hero.readyId) chip.dataset.ready = hero.readyId;
      heroRow.append(chip);
    }
    const places = kitPlaces(editor.comic);
    placeRow.textContent = '';
    placeRow.append(element('span', 'storyboard-count-label', '🏞️ Pick a place'));
    // Always on offer, before the existing places: the panel's own colour with
    // no picture, and a picture the child chooses.
    placeRow.append(kitChip({
      label: '⬜ Plain background',
      key: PLAIN_PLACE,
      plain: true,
    }, kitPlace === PLAIN_PLACE, () => {
      kitPictureRequest += 1;
      kitPlace = PLAIN_PLACE;
      renderKit({ row: placeRow, key: PLAIN_PLACE });
    }));
    choosePicture.disabled = kitBusy;
    placeRow.append(choosePicture);
    for (const entry of places) {
      placeRow.append(kitChip({
        label: entry.label || '🏞️',
        key: entry.hash,
        // The place's own picture: the kit cuts it to each panel when it makes
        // the pages (R9).
        hash: entry.hash,
      }, kitPlace === entry.hash, () => {
        kitPictureRequest += 1;
        kitPlace = entry.hash;
        renderKit({ row: placeRow, key: entry.hash });
      }));
    }
    // Pictures chosen in this opening with "🖼️ Choose a picture", unless the
    // same picture is already one of the places above.
    for (const pick of kitPicked) {
      if (places.some((one) => one.hash === pick.hash)) continue;
      placeRow.append(kitChip({
        label: pick.label,
        key: pick.hash,
        hash: pick.hash,
      }, kitPlace === pick.hash, () => {
        kitPictureRequest += 1;
        kitPlace = pick.hash;
        renderKit({ row: placeRow, key: pick.hash });
      }));
    }
    // Plain background is always on offer, so this row is never empty: the old
    // "Paste or drop a background picture first." line is no longer shown.
    placeNote.hidden = true;
    placeNote.textContent = '';
    makeKit.disabled = kitBusy || !kitHero || !kitPlace;
    // The quiet line only ever explains a grey button: while a press is running
    // the button is off for another reason, and the line would be wrong.
    kitNote.hidden = !(makeKit.disabled && !kitBusy);
    if (focus) {
      const picked = [...focus.row.querySelectorAll('.storyboard-toggle')]
        .find((button) => button.dataset.key === focus.key);
      if (picked && typeof picked.focus === 'function') picked.focus();
    }
  }

  /** My cast is a bonus: a slow or blocked database never blocks the kit. */
  function readCast() {
    if (kitCastAsked) return;
    kitCastAsked = true;
    CastStore.open(undefined, { assets: editor.assets })
      .then((castStore) => castStore.list({ kind: 'character' }))
      .then((rows) => {
        kitCast = Array.isArray(rows) ? rows : [];
        if (kitPanel.style.display !== 'none') renderKit();
      })
      .catch((error) => console.warn('Could not read My cast for the kit:', error));
  }

  /**
   * The hash of the picture the hero's first pose points at, for both kinds of
   * hero: a picture character of this comic, or a My cast character that will be
   * copied in. '' when there is no such picture.
   * @param {object} comic
   * @param {string} pick
   * @param {string} castId
   * @returns {string}
   */
  function heroPictureHash(comic, pick, castId) {
    if (castId) {
      const item = kitCast.find((one) => one && one.castId === castId);
      const pictures = item && item.assets && typeof item.assets === 'object' ? item.assets : {};
      const poses = item && Array.isArray(item.poses) ? item.poses : [];
      for (const pose of poses) {
        const hash = pose && pose.hash;
        if (typeof hash === 'string' && hash && pictures[hash]) return hash;
      }
      return '';
    }
    if (typeof pick === 'string' && pick.startsWith('ready:')) {
      // A ready-made character is drawn, not a picture; only a comic that
      // already holds it as a picture character has a picture to read.
      const own = (comic.characters || []).find((one) => one && one.id === pick.slice(6));
      if (!own) return '';
      const drawn = kitHeroOf(comic, own.id);
      return drawn && drawn.picture ? drawn.picture.hash : '';
    }
    const hero = kitHeroOf(comic, pick);
    return hero && hero.picture ? hero.picture.hash : '';
  }

  /** Is the picked hero still one the panel offers, with a picture to draw? */
  function heroStillThere(pick = kitHero) {
    if (!pick) return false;
    if (pick.startsWith('cast:')) {
      const castId = pick.slice(5);
      return kitCast.some((one) => one && one.castId === castId && readableCastHero(one));
    }
    if (pick.startsWith('ready:')) {
      const id = pick.slice(6);
      const own = (editor.comic.characters || []).find((one) => one && one.id === id);
      if (own) return Boolean(kitHeroOf(editor.comic, id));
      return readyMadeHeroes().some((one) => one.id === id);
    }
    return Boolean(kitHeroOf(editor.comic, pick));
  }

  /** Is the picked place still one the panel offers: plain, chosen, or a picture this comic holds? */
  function placeStillThere(pick = kitPlace) {
    if (pick === PLAIN_PLACE) return true;
    if (kitPicked.some((one) => one.hash === pick)) return true;
    return kitPlaces(editor.comic).some((one) => one.hash === pick);
  }

  /**
   * Let go of the pictures this dialog stored that the comic never kept.
   * They go through the shared-picture guards in kit.js freeKitCrops: another
   * comic, My cast, a saved comic or the open comic that shows the same bytes
   * keeps them, and only hashes this dialog itself newly stored are offered.
   */
  function releaseChosen() {
    if (!kitChosen.size) return;
    const left = kitChosen;
    const comic = kitChosenComic || editor.comic;
    kitChosen = new Set();
    kitChosenComic = null;
    kitReleasing = kitReleasing.then(() => freeCrops(editor, left, comic)).catch((error) => {
      console.warn('A picture chosen for the 4-page adventure could not be removed:', error);
    });
  }

  /**
   * A picture chosen with "🖼️ Choose a picture" (or pasted with Ctrl+V): checked
   * with the app's own picture checks, put through the app's own picture import
   * (decoded with its orientation, shrunk to 1600 px, re-encoded so EXIF is
   * gone), and made the place pick. It joins the comic only when the pages are
   * made, so closing the dialog or choosing another place offers its bytes to
   * the guarded cleanup and the pages and the picture are one undo step.
   * @param {File | Blob} file
   */
  async function choosePlacePicture(file) {
    // The opening, the comic and this request's own token are captured BEFORE
    // the first await: a closed or reopened dialog, another place picked, or a
    // newer picture request makes this one stale at every later step.
    const gen = kitGen;
    const comic = editor.comic;
    const token = (kitPictureRequest += 1);
    const stillWanted = () => gen === kitGen && token === kitPictureRequest && dialog.open && editor.comic === comic;
    message.textContent = '';
    const checked = checkPictureFile(file);
    if (!checked.ok) {
      message.textContent = checked.message;
      return;
    }
    let bytes;
    try {
      bytes = await checkPictureBytes(file);
    } catch {
      bytes = { ok: false, message: 'That picture could not be read. Please try another one.' };
    }
    if (!stillWanted()) return;
    if (!bytes.ok) {
      message.textContent = bytes.message;
      return;
    }
    if (!editor.assets) {
      message.textContent = 'Pictures cannot be saved yet. Please try again in a moment.';
      return;
    }
    let read;
    let blob;
    try {
      read = await readPixels(file);
      if (!stillWanted()) return;
      blob = await pixelsBlob(read.pixels, bytes.mime);
    } catch (error) {
      console.warn('A picture chosen for the 4-page adventure could not be read:', error);
      if (stillWanted()) message.textContent = 'That picture could not be read. Please try another one.';
      return;
    }
    if (!stillWanted()) return;
    let entry;
    try {
      const blobHash = await hashBlob(blob);
      if (!stillWanted()) return;
      // A cleanup from an earlier opening may still be taking these very bytes
      // away: wait for it, so "already stored" is the truth after it.
      await kitReleasing;
      if (!stillWanted()) return;
      const known = await storedBefore(editor.assets, blob);
      if (!stillWanted()) return;
      if (blobHash) kitStoring.set(blobHash, (kitStoring.get(blobHash) || 0) + 1);
      try {
        entry = await editor.assets.put(blob, { width: read.width, height: read.height });
      } finally {
        if (blobHash) {
          const left = (kitStoring.get(blobHash) || 1) - 1;
          if (left > 0) kitStoring.set(blobHash, left);
          else kitStoring.delete(blobHash);
        }
      }
      if (!stillWanted() || !entry) {
        const stored = entry && typeof entry.hash === 'string' ? entry.hash : '';
        const held = stored && ((kitStoring.get(stored) || 0) > 0
          || kitPicked.some((one) => one.hash === stored) || kitPlace === stored
          || Boolean(comic.assets && comic.assets[stored]));
        if (!known && stored && !held) {
          await freeCrops(editor, new Set([stored]), comic);
        }
        return;
      }
      if (!known && entry.hash && !(comic.assets && comic.assets[entry.hash])) {
        kitChosen.add(entry.hash);
        kitChosenComic = comic;
      }
    } catch (error) {
      console.warn('A picture chosen for the 4-page adventure could not be kept:', error);
      if (stillWanted()) message.textContent = 'That picture could not be kept. Please try another one.';
      return;
    }
    const name = typeof file.name === 'string' ? file.name : '';
    const stem = name.replace(/\.[^.]+$/, '');
    const label = cleanLabel(stem) || 'Your picture';
    if (!kitPicked.some((one) => one.hash === entry.hash)) {
      kitPicked.push({
        hash: entry.hash, mime: entry.mime, width: entry.width, height: entry.height, label,
      });
    }
    kitPlace = entry.hash;
    renderKit({ row: placeRow, key: entry.hash });
  }

  /**
   * A pick that went away under the child's fingers: it is cleared, the row is
   * drawn again without it, and nothing is made. `pick` is the pick the press
   * froze: a different pick the child made since is their own to keep.
   * @param {'hero' | 'place'} which
   * @param {string} [pick]
   */
  function clearPick(which, pick = '') {
    if (which === 'hero') {
      if (!pick || kitHero === pick) kitHero = '';
    } else if (!pick || kitPlace === pick) {
      kitPlace = '';
    }
    renderKit();
    message.textContent = which === 'hero'
      ? 'That hero is gone. Pick your hero again.'
      : 'That place is gone. Pick a place again.';
  }

  /**
   * Is one page's art the thing the child asked for: one hero standing in every
   * panel, and one background per panel? A page that is missing either is a page
   * the kit did not paint, and "Pages made!" must never be said about it.
   * @param {object[]} objects
   * @param {string} heroId
   * @param {string} settingHash
   * @param {number} panels
   * @param {boolean} [withBackground] false for a plain background: no picture, no backgrounds
   * @returns {boolean}
   */
  function artComplete(objects, heroId, settingHash, panels, withBackground = true) {
    const list = Array.isArray(objects) ? objects : [];
    const heroes = list.filter((one) => one.type === 'character' && one.characterId === heroId);
    if (!withBackground) return heroes.length === panels && list.every((one) => one.type !== 'image');
    const backgrounds = list.filter((one) => one.type === 'image' && one.assetHash === settingHash);
    return heroes.length === panels && backgrounds.length === panels;
  }

  /** The 4 pages, after the current one, painted with the two picks — one undo. */
  async function makeKitPages() {
    // The button is off while this runs; this guard keeps a stray press (a
    // double click, a fast key) from starting a second run (review C2-1).
    if (kitBusy) return;
    const comic = editor.comic;
    // The two picks are FROZEN here, at the press, and only these are used
    // below: a chip pressed while the place is being read and cut must not
    // change the pages that are already on their way (review S6, S4).
    const heroPick = kitHero;
    const placePick = kitPlace;
    if (!heroPick || !placePick) return;
    message.textContent = '';
    // Both picks are checked again before anything is read or stored: a picture
    // can be taken away while the panel is open (review C2-2).
    if (!heroStillThere(heroPick)) {
      clearPick('hero', heroPick);
      return;
    }
    if (!placeStillThere(placePick)) {
      clearPick('place', placePick);
      return;
    }
    const castId = heroPick.startsWith('cast:') ? heroPick.slice(5) : '';
    const readyId = heroPick.startsWith('ready:') ? heroPick.slice(6) : '';
    const plainPlace = placePick === PLAIN_PLACE;
    const pickedPlace = kitPicked.find((one) => one.hash === placePick) || null;
    const entry = comic.assets && comic.assets[placePick] ? comic.assets[placePick] : null;
    // The hash is the key it was found under, whatever the entry itself says.
    // A plain background has no picture at all, so there is nothing to read or cut.
    const setting = plainPlace ? null : pickedPlace
      ? { hash: pickedPlace.hash, mime: pickedPlace.mime, width: pickedPlace.width, height: pickedPlace.height }
      : (entry && typeof entry === 'object' ? { ...entry, hash: placePick } : null);
    if (!plainPlace && (!setting || !(Number(setting.width) > 0) || !(Number(setting.height) > 0))) {
      clearPick('place', placePick);
      return;
    }
    const shape = shapeOf(comic.page);
    const board = adventureBoard({ settingHash: plainPlace ? '' : placePick });
    const planned = board.layouts.map((layout, i) => createPage(board.kinds[i] || 'story', layoutFor(layout, shape)));
    const total = comic.pages.length + planned.length;
    if (total > LIMITS.maxPages) {
      message.textContent = `That would make ${total} pages, and a comic can have up to ${LIMITS.maxPages}.`;
      return;
    }
    kitBusy = true;
    makeKit.disabled = true;
    // The two picks are chips on the screen: they go quiet with the button.
    renderKit();
    /**
     * The comic, the dialog and the opening this press began in. Reading and
     * cutting the place takes a moment, and a page turn, another comic, a
     * closed dialog or a dialog closed and opened again must leave the comic
     * exactly as it was (review C2-3, S5).
     */
    const gen = kitGen;
    const stillWanted = () => gen === kitGen && dialog.open && editor.comic === comic;
    /** The hashes THIS press stored itself; cleared once the comic keeps them. */
    const ledger = new Set();
    /** One cut per panel shape; the press owns it, so a throw is still cleaned. */
    const crops = new Map();
    try {
      // The BYTES, not only the records: a picture taken out of the store
      // behind this dialog's back would paint nothing at all (review S4).
      // A drawn hero (a ready-made character) has no picture to read.
      const heroHash = heroPictureHash(comic, heroPick, castId);
      if ((heroHash || !readyId) && !(await storedPicture(editor.assets, heroHash))) {
        if (!stillWanted()) return;
        clearPick('hero', heroPick);
        return;
      }
      if (!stillWanted()) return;
      if (setting && !(await storedPicture(editor.assets, setting.hash))) {
        if (!stillWanted()) return;
        clearPick('place', placePick);
        return;
      }
      if (!stillWanted()) return;
      if (setting) {
        await kitCropEntries(editor, comic, planned, setting, crops, ledger, () => !stillWanted());
        if (!stillWanted()) {
          await freeCrops(editor, ledger, comic);
          return;
        }
      }
      // The picks are asked a second time, now that the slow part is done.
      if (!heroStillThere(heroPick)) {
        await freeCrops(editor, ledger, comic);
        clearPick('hero', heroPick);
        return;
      }
      if (!placeStillThere(placePick)) {
        await freeCrops(editor, ledger, comic);
        clearPick('place', placePick);
        return;
      }
      const current = comic.pages.findIndex((page) => page.id === editor.currentPageId);
      let index = current < 0 ? comic.pages.length : current + 1;
      const created = [];
      let heroId = castId || readyId ? '' : heroPick;
      try {
        editor.stack.transaction('4-page adventure', () => {
          if (castId) {
            const known = (comic.characters || []).find((one) => one && one.castId === castId);
            const item = kitCast.find((one) => one && one.castId === castId);
            if (known) heroId = known.id;
            else if (item) heroId = copyCastCharacter(editor, item);
          }
          if (readyId) {
            // A ready-made character goes into the comic the way the Character
            // drawer puts it there: its own record, its own id; or the comic
            // already has it and that one is used.
            const own = (comic.characters || []).find((one) => one && one.id === readyId);
            if (own) heroId = own.id;
            else {
              const starter = readyMadeHeroes().find((one) => one.id === readyId);
              if (starter) {
                editor.stack.execute(putCharacter(comic, starter.character, `add ${starter.name}`));
                heroId = starter.character.id;
              }
            }
          }
          if (!heroId) throw new Error('That hero is gone. Pick your hero again.');
          // A picture chosen in the dialog joins the comic with its pages, in
          // this same undo step.
          if (pickedPlace && !(comic.assets && comic.assets[pickedPlace.hash])) {
            editor.stack.execute(addAssetCommand(comic, {
              hash: pickedPlace.hash, mime: pickedPlace.mime,
              width: pickedPlace.width, height: pickedPlace.height,
            }));
          }
          for (const page of planned) {
            editor.stack.execute(addPage(comic, page, index));
            index += 1;
            created.push(page.id);
            // applyLayout joins this transaction: the panels get their real ids.
            applyLayout(editor, page.id, page.layout, null);
          }
          const pages = created.map((id) => comic.pages.find((page) => page.id === id));
          const art = kitArt(comic, pages, { heroId, settingHash: setting ? setting.hash : '' });
          pages.forEach((page, i) => {
            const panels = effectivePanels(comic, page).length;
            if (!artComplete(art[i], heroId, setting ? setting.hash : '', panels, Boolean(setting))) {
              throw new Error('The pages could not be painted. Nothing was made.');
            }
            for (const spec of art[i]) {
              const { type, crop, index: at, ...props } = spec;
              // The picture was cut to this panel's shape: use that copy, and
              // keep the shelf picture out of the comic's own pictures.
              const cut = crop ? crops.get(`${Math.round(props.w)}x${Math.round(props.h)}`) : null;
              if (cut && !(comic.assets && comic.assets[cut.hash])) {
                editor.stack.execute(addAssetCommand(comic, {
                  hash: cut.hash, mime: cut.mime, width: cut.width, height: cut.height,
                }));
              }
              const object = createObject(type, cut ? { ...props, assetHash: cut.hash } : props);
              editor.stack.execute(addObject(comic, page.id, object, at));
            }
          });
        });
      } catch (error) {
        // The pages were rolled back, so nothing points at the cuts this press
        // stored: they go before the child is told why (review S3, D2-4).
        await freeCrops(editor, ledger, comic);
        message.textContent = error && error.message ? error.message : 'The pages could not be made.';
        return;
      }
      // The comic keeps the cuts now: they are the comic's pictures, not this
      // press's leftovers, and nothing may free them from here on. A chosen
      // picture the pages took is the comic's too, even when every panel shows
      // a cut copy of it.
      ledger.clear();
      if (pickedPlace) kitChosen.delete(pickedPlace.hash);
      if (created.length > 0) editor.setCurrentPage(created[0]);
      close();
      // The 4 pages are the child's to look at now: one short line that says so,
      // and it fades by itself (Fable item 12, the kit's own words).
      document.dispatchEvent(new CustomEvent('app-message', { detail: '✅ Your 4 pages are ready.' }));
    } finally {
      kitBusy = false;
      // The rows are drawn again from what the two picks really are, so a chip
      // cleared on the way out never stays pressed (review N9).
      if (dialog.open) renderKit();
    }
  }

  const message = element('p', 'storyboard-msg', '');
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');

  const foot = element('div', 'storyboard-foot');
  const summary = element('span', 'storyboard-summary', '');
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'storyboard-secondary';
  closeButton.textContent = 'Close';
  closeButton.addEventListener('click', () => close());
  const makeButton = document.createElement('button');
  makeButton.type = 'button';
  makeButton.className = 'storyboard-primary';
  makeButton.textContent = '📄 Make pages';
  makeButton.addEventListener('click', () => makePages());
  foot.append(summary, makeKit, kitNote, closeButton, makeButton);

  dialog.append(head, countRow, list, actions, kitPanel, message, foot);

  function save() {
    if (boardComicId !== editor.comic.id) return;
    try {
      window.localStorage.setItem(`${DRAFT_PREFIX}${boardComicId}`, JSON.stringify({
        panelsPerPage: board.panelsPerPage,
        beats: board.beats,
      }));
      saved = true;
    } catch (error) {
      saved = false;
      // localStorage can be full or blocked in private windows; the tool still works.
      if (!storageWarned) {
        storageWarned = true;
        console.warn('The storyboard draft could not be saved.', error);
        message.textContent = STORAGE_WARNING;
      }
    }
  }

  function load() {
    try {
      const raw = window.localStorage.getItem(`${DRAFT_PREFIX}${editor.comic.id}`);
      if (!raw) return null;
      return normaliseBoard(JSON.parse(raw));
    } catch (error) {
      console.warn('The storyboard draft could not be read.', error);
      return null;
    }
  }

  function refresh() {
    summary.textContent = summaryLine(board);
    for (const toggle of toggles) {
      const on = Number(toggle.dataset.count) === board.panelsPerPage;
      toggle.setAttribute('aria-pressed', String(on));
    }
    addButton.disabled = board.beats.length >= MAX_BEATS;
    // Nothing to make until one panel has words: the green button says so by
    // going pale, and the line beside it says what to do first.
    makeButton.disabled = pageCount(board) === 0;
  }

  /** Every edit: remember it, and tell the child how big the story is. */
  function commit() {
    save();
    refresh();
  }

  /** Structure changed (a beat added, removed or moved): rebuild the cards. */
  function commitAndRender() {
    save();
    render();
  }

  /**
   * The words typed in one beat's lines box, however this beat was made: the
   * box's own text is the truth when it has one, so a half-written line is
   * counted as well as a finished one.
   * @param {import('./plan.js').Beat} beat
   * @returns {string}
   */
  function typedLines(beat) {
    return typeof beat.text === 'string' ? beat.text : formatLines(beat.lines);
  }

  /** A beat with none of the child's words in it: the only kind an idea may fill. */
  function beatIsEmpty(beat) {
    if (!beat) return false;
    const what = typeof beat.what === 'string' ? beat.what.trim() : '';
    return what === '' && spokenLineCount(typedLines(beat)) === 0;
  }

  /**
   * 🎲 Give me an idea (C9): a story starter goes into the next beat with
   * nothing in it. A beat that already holds any of the child's words is never
   * touched; when every beat has words a new empty one is added instead, so
   * pressing the button never overwrites anything.
   */
  function giveIdea() {
    let beat = board.beats.find((one) => beatIsEmpty(one)) || null;
    if (!beat) {
      if (board.beats.length >= MAX_BEATS) {
        message.textContent = 'Every panel has words. Press 🗑️ on one to make room for an idea.';
        return;
      }
      beat = newBeat();
      board.beats.push(beat);
    }
    const drawn = ideaFrom(readIdeaBag());
    beat.what = drawn.text.slice(0, MAX_WHAT);
    writeIdeaBag(drawn.bag);
    message.textContent = '';
    commitAndRender();
    // The idea is the child's now: the box it landed in has the focus, and the
    // list scrolls to it.
    const box = boxesOf.get(beat.id);
    if (box && box.what && typeof box.what.focus === 'function') box.what.focus();
  }

  /**
   * Tap a cast name (C22): "Name: " is typed on a new line of the lines box the
   * child used last, through that box's own input handler, so the draft and the
   * warning follow exactly as if they had typed it. Nothing already typed is
   * taken away.
   * @param {string} name
   */
  function addName(name) {
    const remembered = lastLinesBeat ? boxesOf.get(lastLinesBeat) : null;
    const firstBeat = board.beats[0];
    let box = (remembered && remembered.lines) || (firstBeat && boxesOf.get(firstBeat.id) ? boxesOf.get(firstBeat.id).lines : null);
    if (!box) {
      if (board.beats.length >= MAX_BEATS) {
        message.textContent = 'There is no room for another panel.';
        return;
      }
      const beat = newBeat();
      board.beats.push(beat);
      commitAndRender();
      const made = boxesOf.get(beat.id);
      box = made && made.lines ? made.lines : null;
      if (!box) return;
    }
    const typed = typeof box.value === 'string' ? box.value : '';
    // Only an empty line at the end is dropped: a half-typed "JJ: " keeps its
    // own words and its space.
    const kept = typed.replace(/[\r\n]+$/, '');
    box.value = kept ? `${kept}\n${name}: ` : `${name}: `;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    if (typeof box.focus === 'function') box.focus();
    try {
      box.setSelectionRange(box.value.length, box.value.length);
    } catch {
      // A field that cannot place the caret still keeps the words.
    }
  }

  /**
   * ✂️ Move extra lines to a new panel (C16): a panel holds four lines, so the
   * fifth and later ones move into a beat of their own, right after this one,
   * with their words exactly as typed. Nothing is thrown away and the draft is
   * saved as it always is.
   * @param {import('./plan.js').Beat} beat
   */
  function moveExtraLines(beat) {
    const index = board.beats.indexOf(beat);
    if (index < 0) return;
    const raw = typedLines(beat).split('\n').map((line) => line.trim()).filter(Boolean);
    if (raw.length <= MAX_LINES_PER_BEAT) return;
    if (board.beats.length >= MAX_BEATS) {
      message.textContent = `This story already has ${MAX_BEATS} panels, and that is the most it can have.`;
      return;
    }
    beat.text = raw.slice(0, MAX_LINES_PER_BEAT).join('\n');
    beat.lines = parseLines(beat.text);
    const next = newBeat();
    next.text = raw.slice(MAX_LINES_PER_BEAT).join('\n');
    next.lines = parseLines(next.text);
    board.beats.splice(index + 1, 0, next);
    message.textContent = '';
    commitAndRender();
    const box = boxesOf.get(next.id);
    if (box && box.lines && typeof box.lines.focus === 'function') box.lines.focus();
  }

  /**
   * The cast's names, one button each (C22), above the beats: a tap types that
   * name in the lines box the child is working in, so a name is never spelled
   * wrong and a character is never lost from the page by a typo.
   * @returns {HTMLElement}
   */
  function castNames() {
    const row = element('div', 'storyboard-cast');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Tap a name to put it in the words');
    const characters = (Array.isArray(editor.comic.characters) ? editor.comic.characters : [])
      .filter((one) => one && typeof one.name === 'string' && one.name.trim() !== '');
    if (!characters.length) {
      row.append(element('p', 'storyboard-empty', 'Make a character with 🧺 My stuff, then tap their name here.'));
      return row;
    }
    row.append(element('span', 'storyboard-cast-label', 'Tap a name:'));
    for (const character of characters) {
      const name = character.name.trim().slice(0, MAX_NAME);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'storyboard-cast-btn';
      button.textContent = name;
      button.title = `Put ${name} in the words`;
      button.setAttribute('aria-label', `Put ${name} in the words`);
      button.addEventListener('click', () => { addName(name); });
      row.append(button);
    }
    return row;
  }

  /** @param {import('./plan.js').Beat} beat @param {number} index */
  function beatCard(beat, index) {
    const card = element('div', 'storyboard-beat');
    card.dataset.beat = beat.id;
    const headRow = element('div', 'storyboard-beat-head');
    headRow.append(element('span', 'storyboard-num', `Panel ${index + 1}`));

    const up = iconButton('⬆️', 'Move this panel up');
    up.disabled = index === 0;
    up.addEventListener('click', () => {
      if (index === 0) return;
      const [moved] = board.beats.splice(index, 1);
      board.beats.splice(index - 1, 0, moved);
      commitAndRender();
    });

    const down = iconButton('⬇️', 'Move this panel down');
    down.disabled = index === board.beats.length - 1;
    down.addEventListener('click', () => {
      if (index >= board.beats.length - 1) return;
      const [moved] = board.beats.splice(index, 1);
      board.beats.splice(index + 1, 0, moved);
      commitAndRender();
    });

    const remove = iconButton('🗑️', 'Remove this panel');
    remove.addEventListener('click', () => {
      board.beats.splice(index, 1);
      commitAndRender();
    });
    headRow.append(up, down, remove);

    const whatId = `storyboard-what-${beat.id}`;
    const whatLabel = element('label', 'storyboard-label', `What happens? (up to ${MAX_WHAT} letters)`);
    whatLabel.htmlFor = whatId;
    const what = document.createElement('textarea');
    what.id = whatId;
    what.className = 'storyboard-field';
    what.rows = 2;
    // A short caption keeps big, readable letters in the panel.
    what.maxLength = MAX_WHAT;
    what.value = beat.what;
    what.setAttribute('placeholder', 'Mikey finds a treasure map');
    what.addEventListener('input', () => {
      beat.what = what.value;
      save();
      // The count line and "📄 Make pages" both follow the words: one panel
      // with words is what turns the green button on.
      refresh();
    });

    const linesId = `storyboard-lines-${beat.id}`;
    const linesLabel = element('label', 'storyboard-label', 'Who says what?');
    linesLabel.htmlFor = linesId;
    const lines = document.createElement('textarea');
    lines.id = linesId;
    lines.className = 'storyboard-field storyboard-lines';
    lines.rows = 3;
    lines.value = typeof beat.text === 'string' ? beat.text : formatLines(beat.lines);
    lines.setAttribute('placeholder', 'JJ: Look, a map!');
    // One panel holds four lines: past that, say so and offer the one press
    // that keeps every line in a panel of their own (C16). A line is never
    // thrown away without the child being told.
    const tooMany = element('p', 'storyboard-warn', `Only ${MAX_LINES_PER_BEAT} lines fit in one panel.`);
    const moveExtra = document.createElement('button');
    moveExtra.type = 'button';
    moveExtra.className = 'storyboard-more-btn';
    moveExtra.textContent = '✂️ Move extra lines to a new panel';
    moveExtra.addEventListener('click', () => { moveExtraLines(beat); });
    const more = element('div', 'storyboard-more');
    more.append(tooMany, moveExtra);
    /** Over the limit: the line, and the button that fixes it, appear together. */
    const showOverflow = () => {
      const over = spokenLineCount(lines.value) > MAX_LINES_PER_BEAT;
      tooMany.hidden = !over;
      moveExtra.hidden = !over;
    };
    showOverflow();
    lines.addEventListener('focus', () => { lastLinesBeat = beat.id; });
    lines.addEventListener('input', () => {
      beat.text = lines.value;
      beat.lines = parseLines(lines.value);
      lastLinesBeat = beat.id;
      showOverflow();
      save();
      refresh();
    });

    boxesOf.set(beat.id, { what, lines });
    card.append(headRow, whatLabel, what, linesLabel, lines, more);
    return card;
  }

  function render() {
    list.textContent = '';
    boxesOf.clear();
    // The cast's names share the "Panels on each page" row, so the first
    // panel's two boxes start higher up the dialog and both are on the screen
    // the moment it opens (a name stays one tap away from the words).
    if (castRow) castRow.remove();
    castRow = castNames();
    countRow.append(castRow);
    board.beats.forEach((beat, index) => list.append(beatCard(beat, index)));
    if (board.beats.length === 0) {
      list.append(element('p', 'storyboard-empty', 'No panels yet. Press “➕ Add a panel” to start.'));
    }
    refresh();
  }

  function makePages() {
    if (pageCount(board) === 0) {
      message.textContent = 'Write what happens in panel 1 first, then press “📄 Make pages”. ✍️';
      return;
    }
    // A panel holds four lines: a fifth one would be dropped without a word.
    // Nothing is made until the child has moved the extra lines, so no line is
    // ever lost (C16). The panel that needs the press is brought into view.
    const overflow = board.beats.find((beat) => spokenLineCount(typedLines(beat)) > MAX_LINES_PER_BEAT);
    if (overflow) {
      message.textContent = 'A panel has more lines than fit. Press “✂️ Move extra lines to a new panel” there first, so nothing is lost.';
      const card = list.querySelector(`.storyboard-beat[data-beat="${overflow.id}"]`);
      const move = card ? card.querySelector('.storyboard-more-btn') : null;
      if (move && typeof move.focus === 'function') move.focus();
      return;
    }
    message.textContent = '';
    let created;
    try {
      created = makeStoryboardPages(editor, board);
    } catch (error) {
      message.textContent = error && error.message ? error.message : 'The pages could not be made.';
      return;
    }
    if (created.length > 0) editor.setCurrentPage(created[0]);
    // The story is on the pages now, so the next storyboard starts fresh.
    try {
      window.localStorage.removeItem(`${DRAFT_PREFIX}${editor.comic.id}`);
    } catch {
      // Nothing to clear when storage is blocked.
    }
    close();
    const made = created.length;
    document.dispatchEvent(new CustomEvent('app-message', { detail: `Pages made! ✔ ${made} new ${made === 1 ? 'page' : 'pages'}. Press ↩️ Undo to take them away.` }));
  }

  function open() {
    // The 4-page kit is drawn in My stuff's own classes (the picks are its
    // toggles, the panels its grid), so its stylesheet goes on the page before
    // the dialog opens — even when 🧺 My stuff was never opened.
    ensureMycharsStyles();
    // This is a new opening: any run that began in an earlier one is done with,
    // closed or not (review S5).
    kitGen += 1;
    // When storage failed, the board still in memory is the newest copy.
    const keep = !saved && boardComicId === editor.comic.id;
    const draft = keep ? board : load();
    boardComicId = editor.comic.id;
    board = draft || { panelsPerPage: DEFAULT_PANELS_PER_PAGE, beats: [newBeat(), newBeat(), newBeat()] };
    // The kit picks belong to the comic they were made in, so they start
    // empty every time the dialog opens (review C2-3). Any chosen picture the
    // last opening left unused goes through the shared guards now.
    kitPictureRequest += 1;
    releaseChosen();
    kitHero = '';
    kitPlace = '';
    kitPicked = [];
    message.textContent = storageWarned ? STORAGE_WARNING : '';
    // The beats are what the dialog is for: a kit left open last time closes,
    // and the storyboard's own button and count line come back with it.
    showKit(false);
    render();
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    const first = list.querySelector('.storyboard-field');
    if (first && typeof first.focus === 'function') first.focus();
  }

  function close() {
    // A press that is still reading or cutting the place stops at its next
    // await, and can never make pages after this (review S5).
    kitGen += 1;
    kitPictureRequest += 1;
    releaseChosen();
    if (dialog.open && typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  document.body.append(dialog);

  // Another comic was opened: this board belongs to the old one, so close
  // the dialog (its draft is already saved under the old comic's name). The
  // kit's picks belong to the old comic too (review C2-3).
  const stopWatching = editor.on('comic', () => {
    if (boardComicId !== null && boardComicId !== editor.comic.id) {
      kitHero = '';
      kitPlace = '';
      kitPicked = [];
      kitPictureRequest += 1;
      close();
    }
  });

  return {
    open,
    close,
    destroy() {
      stopWatching();
      close();
      dialog.remove();
    },
  };
}

registry.register({
  id: 'storyboard',
  label: 'Storyboard',
  icon: '📋',
  group: 'page',
  order: 5,
  oneShot: true,
  activate() {
    if (ui) ui.open();
  },
});

/**
 * Build the dialog once and hand back a clean-up function.
 * @param {import('../../core/editor.js').Editor} editor
 * @returns {() => void}
 */
export function setup(editor) {
  injectStyle();
  ui = createUI(editor);
  return () => {
    if (ui) {
      ui.destroy();
      ui = null;
    }
    removeStyle();
  };
}
