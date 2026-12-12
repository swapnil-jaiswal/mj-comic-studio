/**
 * "Pick underneath" (plan item C20).
 *
 * A sticker, a picture or a figure dropped on top of another thing hides it,
 * and the thing underneath cannot be picked on the page at all: the one on top
 * takes the click. This module lists what the chosen thing is lying on, top to
 * bottom, as a small picture and a plain name each; picking one chooses it —
 * exactly what a click on it on the page does, with nothing moved, no layer
 * changed and no undo step made, because the comic itself is never touched.
 *
 * Three decisions worth knowing:
 *
 *  - Only a real overlap is listed. The box an object covers is boxOf() from
 *    the motion layer: the page-units rectangle of a thing once it is turned,
 *    a speech bubble's tail included, so a flattened sticker's overlap is
 *    judged by what the child can see rather than by its upright box.
 *
 *  - The button is offered only while ONE thing is chosen, and only for a thing
 *    that can hide another (a sticker, a picture, a figure, a drawing, a
 *    cartoon). A word — a bubble, a caption, a sound word — is never the chosen
 *    thing here: words do not hide a shape, and, more to the point, a caption's
 *    own "This thing" panel is a picture the laptop comparison pins to the pixel
 *    (e2e-mobile/laptop-same.spec.js, the caption-dock state). A word is still
 *    listed UNDER one, since a sticker on top of a bubble hides the bubble too.
 *
 *  - Locked things and whole-panel backgrounds are listed like anything else:
 *    they are exactly the things a child cannot reach with a click, which is
 *    the whole point of the list. A panel colour is not listed: it is not
 *    something the child placed, it cannot be selected anywhere in the app, and
 *    the objects bar leaves it out everywhere else.
 *
 * The little pictures are drawn by the app's own renderer on a see-through
 * canvas (renderObjectImage, the motion layer's one-object picture), one at a
 * time, when the list opens, and they stop the moment it closes. A picture
 * that cannot be made leaves its row as it is: the name is enough to pick by.
 */
import { boxOf, renderObjectImage } from '../export/motion/objectImage.js';
import { isPanelColour } from '../panels/isColour.js';
import '../../ui/w2-R8.css';

/** The longest side of a row's little picture, in pixels. */
const PIC_PIXELS = 72;
/** How many letters of a thing's words fit in a row. */
const NAME_LIMIT = 18;

/** What each kind of thing is called, in the child's words. */
const TYPE_WORDS = Object.freeze({
  bubble: 'Bubble',
  caption: 'Caption',
  character: 'Character',
  drawing: 'Drawing',
  flipbook: 'Cartoon',
  image: 'Picture',
  sfx: 'Sound word',
  sticker: 'Sticker',
});

/**
 * The kinds of thing that can hide another thing, so the kinds offered the
 * button. Two words on top of each other are words, not a hidden prop.
 */
const HIDERS = Object.freeze(['character', 'sticker', 'image', 'drawing', 'flipbook']);

/**
 * A name a row fits: one line, no runs of spaces, and an ellipsis rather than a
 * name that pushes the picture out of the row.
 * @param {string} words
 * @returns {string}
 */
function shortName(words) {
  const text = String(words).replace(/\s+/g, ' ').trim();
  if (text.length <= NAME_LIMIT) return text;
  return `${text.slice(0, NAME_LIMIT - 1).trimEnd()}…`;
}

/**
 * What one thing is called, in plain words: a figure by its cast name, a sound
 * word by its own word, a sticker by the pack item it came from, everything
 * else by its kind.
 * @param {object} object
 * @param {object | null} [comic] this comic, for its cast
 * @returns {string}
 */
export function plainName(object, comic = null) {
  if (!object || typeof object !== 'object') return 'Something';
  if (object.type === 'character') {
    const cast = Array.isArray(comic && comic.characters) ? comic.characters : [];
    const found = cast.find((entry) => entry && entry.id === object.characterId);
    return shortName(found && found.name ? found.name : TYPE_WORDS.character);
  }
  if (object.type === 'sfx' && typeof object.text === 'string' && object.text.trim()) {
    return shortName(object.text);
  }
  if (object.type === 'sticker' && typeof object.assetRef === 'string' && object.assetRef) {
    // "blocky-basic/sword" is a sword: the pack and the folder say nothing to
    // the child, the last word does.
    const tail = object.assetRef.split('/').pop().replace(/-/g, ' ').trim();
    if (tail) return shortName(tail.charAt(0).toUpperCase() + tail.slice(1));
  }
  return TYPE_WORDS[object.type] || 'Something';
}

/**
 * Do two boxes share any of the page at all?
 * @param {{ x: number, y: number, w: number, h: number }} a
 * @param {{ x: number, y: number, w: number, h: number }} b
 * @returns {boolean}
 */
export function boxesOverlap(a, b) {
  if (!a || !b) return false;
  const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const down = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return across > 0 && down > 0;
}

/**
 * The things lying under the chosen one, nearest the top of the page first —
 * the order a child reads a pile in, and the order the list shows them in.
 * @param {object} page
 * @param {string[]} selection
 * @returns {object[]}
 */
export function underThings(page, selection) {
  const ids = Array.isArray(selection) ? selection : [];
  if (ids.length !== 1) return []; // one chosen thing at a time
  const objects = page && Array.isArray(page.objects) ? page.objects : [];
  const at = objects.findIndex((object) => object && object.id === ids[0]);
  if (at < 0) return [];
  const chosen = objects[at];
  if (!HIDERS.includes(chosen.type)) return [];
  const cover = boxOf(chosen);
  const out = [];
  // Backwards through the page: the one just under the chosen thing is the
  // first thing a child would want to reach, so it is listed first.
  for (let index = at - 1; index >= 0; index -= 1) {
    const object = objects[index];
    if (!object || !object.id || isPanelColour(object)) continue;
    if (boxesOverlap(cover, boxOf(object))) out.push(object);
  }
  return out;
}

/**
 * Wire the 🔎 button and its list into the objects bar.
 * @param {{ editor: import('../../core/editor.js').Editor, button: HTMLButtonElement, doc?: Document }} options
 * @returns {{
 *   element: HTMLElement,
 *   refresh: () => void,
 *   setOpen: (open: boolean) => void,
 *   toggle: () => void,
 *   close: () => void,
 *   isOpen: () => boolean,
 *   destroy: () => void,
 * }}
 */
export function mountUnderneath({ editor, button, doc = document }) {
  const list = doc.createElement('div');
  list.className = 'objects-under';
  list.id = 'objects-under';
  list.hidden = true;
  // A popover of the app's own kind (the caption style panel and the characters
  // shelf are marked the same way): while it is on screen the page's keys wait —
  // src/main.js asks for a visible [role="dialog"] before it acts on Escape,
  // Ctrl+Z or a tool's letter — so Escape closes this list first, and a second
  // Escape then drops the selection.
  list.setAttribute('role', 'dialog');
  list.setAttribute('aria-label', 'Things underneath');
  button.classList.add('objects-under-button');
  button.setAttribute('aria-controls', 'objects-under');
  button.setAttribute('aria-expanded', 'false');
  button.after(list);

  /** Is the list on screen? */
  let open = false;
  /** One row per thing listed: `{ object, item, picture }`. */
  let rows = [];
  /** Goes up whenever the pictures must stop being drawn. */
  let pictureToken = 0;

  /** The things under the chosen one right now. */
  function things() {
    return underThings(editor.currentPage, editor.selection);
  }

  /** Put the list away, and the keyboard back on the button that opened it. */
  function close() {
    if (!open) return;
    open = false;
    pictureToken += 1; // no picture is worth drawing for a closed list
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (list.contains(doc.activeElement)) button.focus();
  }

  /**
   * Choose one of them: what a click on it on the page does, no more. The
   * comic is not touched, so there is nothing to undo and nothing to redraw
   * beyond the selection itself.
   * @param {string} id
   */
  function pick(id) {
    close();
    editor.select([id]);
  }

  /**
   * One row: the thing's own picture, then its name in words. The picture is
   * `alt=""` because the name beside it already says what the row is.
   * @param {object} object
   */
  function makeRow(object) {
    const item = doc.createElement('button');
    item.type = 'button';
    // A row is a button of the bar's own kind (same border, background, hover
    // and 44 px height), with the picture and the name laid out inside it.
    item.className = 'objects-button objects-under-row';
    item.dataset.objectId = object.id;
    const picture = doc.createElement('img');
    picture.className = 'objects-under-pic';
    picture.alt = '';
    // The slot the picture is drawn in, in CSS pixels; the picture itself is
    // made twice that wide, so it stays sharp on a phone.
    picture.width = 36;
    picture.height = 36;
    const name = doc.createElement('span');
    name.className = 'objects-under-name';
    name.textContent = plainName(object, editor.comic);
    // A locked thing is listed like any other — it is the child's way back to
    // something the page will not let them click — so the row says it is locked
    // out loud, for a reader that cannot see its Lock button.
    const spoken = object.locked ? `${name.textContent}, locked` : name.textContent;
    item.title = spoken;
    item.setAttribute('aria-label', spoken);
    item.append(picture, name);
    item.addEventListener('click', () => pick(object.id));
    return { object, item, picture };
  }

  /**
   * Draw each row's own picture, one at a time, and stop the moment the list
   * changes or closes. A picture that cannot be made leaves the row as it is.
   */
  async function drawPictures() {
    pictureToken += 1;
    const token = pictureToken;
    for (const row of rows) {
      if (token !== pictureToken) return;
      try {
        const box = boxOf(row.object);
        const longest = Math.max(box.w, box.h);
        if (!(longest > 0)) continue;
        // One scale for a thing of any size: a big picture is drawn small, a
        // little one is never stretched past four times its own size.
        const scale = Math.min(4, Math.max(0.02, PIC_PIXELS / longest));
        const made = await renderObjectImage(editor.comic, row.object, { assets: editor.assets, scale });
        if (token !== pictureToken || !made || !made.url) continue;
        if (row.picture.isConnected) row.picture.src = made.url;
      } catch (e) {
        console.warn('Could not draw a small picture for Pick underneath:', e);
      }
    }
  }

  /** Make the rows for these things, top to bottom. */
  function build(found) {
    rows = found.map(makeRow);
    list.textContent = '';
    for (const row of rows) list.append(row.item);
    drawPictures().catch((e) => console.warn('Pick underneath could not draw its pictures:', e));
  }

  /** Rebuild only when a different set of things is underneath, so rows never jump. */
  function sync(found) {
    const same = found.length === rows.length && found.every((object, index) => object.id === rows[index].object.id);
    if (!same) build(found);
  }

  /** Show or hide the list. */
  function setOpen(next) {
    if (!next) {
      close();
      return;
    }
    if (open) return;
    const found = things();
    if (found.length === 0) return; // nothing to pick
    open = true;
    build(found);
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
  }

  /**
   * Say whether the button is offered at all, and keep an open list honest when
   * the page changes under it (a delete, an undo, a page turn).
   */
  function refresh() {
    const found = things();
    button.hidden = found.length === 0;
    if (found.length === 0) {
      close();
      return;
    }
    if (open) sync(found);
  }

  return {
    element: list,
    refresh,
    setOpen,
    close,
    toggle: () => setOpen(!open),
    isOpen: () => open,
    destroy() {
      pictureToken += 1;
      rows = [];
      list.remove();
    },
  };
}
