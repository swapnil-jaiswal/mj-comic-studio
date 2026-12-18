/**
 * R9 (C21): the 4-page adventure's picks show what they will paint.
 *
 * Each hero and place chip gets a small picture of the very thing the kit would
 * draw — the hero's first pose, or the place's own background — beside its
 * name, and the chosen one gets a tick. The picture is read from the picture
 * store the app already uses (`assets.url()`), so nothing is copied, cut or
 * kept: a chip that cannot get its picture (an older browser, a picture taken
 * away while the dialog is open) simply keeps its empty room and still works.
 *
 * The tick is decoration: it is `aria-hidden`, because the state a screen
 * reader announces is the chip's own `aria-pressed`, which the storyboard sets
 * and which the storyboard's own tests read.
 *
 * Layout only: every colour, border and font here is the chip's own, from the
 * storyboard's sheet. The classes are named `storyboard-…` like the rest of
 * the dialog.
 */
import '../../ui/w2-R9.css';
import { cleanLabel } from '../mychars/poses.js';

/** The mark on the chosen chip, the same ✓ the app uses for a thing that is on. */
const TICK = '✓';

/**
 * A ready-made hero's chip says the comic's own record name when the comic
 * already holds that id: the pages use the comic's record, so the chip must
 * say the same name as the pages will get.
 * @param {{ name?: unknown } | null | undefined} own  the comic's own record
 * @param {{ name?: unknown }} starter  the ready-made starter
 * @returns {string}
 */
export function readyMadeChipLabel(own, starter) {
  return cleanLabel(own && own.name) || (starter && starter.name) || 'Hero';
}

/**
 * Is this browser on a Mac (or an iPad asking for desktop sites)? The paste
 * hint says Cmd+V there and Ctrl+V everywhere else.
 * @param {string} [platform] navigator.platform
 * @param {string} [userAgent] navigator.userAgent
 * @returns {boolean}
 */
export function isAppleDevice(platform = '', userAgent = '') {
  return /Mac|iPhone|iPad|iPod/i.test(`${platform || ''} ${userAgent || ''}`);
}

/**
 * The words under "Pick a place" for pasting a picture.
 * @param {boolean} apple true on a Mac
 * @returns {string}
 */
export function pasteHintWords(apple) {
  return apple ? 'or paste one with Cmd+V' : 'or paste one with Ctrl+V';
}

/**
 * Ask the picture store for a picture, without ever letting it fail out loud:
 * a chip whose picture is slow or missing is still a chip that can be pressed.
 * @param {HTMLImageElement} img
 * @param {string} hash
 * @param {{ url?: Function } | null | undefined} assets
 */
function showPicture(img, hash, assets) {
  if (typeof hash !== 'string' || !hash) return;
  if (!assets || typeof assets.url !== 'function') return;
  assets.url(hash).then((url) => {
    if (typeof url === 'string' && url) img.src = url;
  }).catch((error) => console.warn('Could not show a picture in the 4-page adventure:', error));
}

/**
 * Show a picture that is not in the picture store: a drawn character's own
 * art, or the URL of a picture already read. A promise that fails leaves the
 * chip's empty room as it is.
 * @param {HTMLImageElement} img
 * @param {string | Promise<string | null> | null | undefined} url
 */
function showUrl(img, url) {
  if (typeof url === 'string' && url) {
    img.src = url;
    return;
  }
  if (url && typeof url.then === 'function') {
    url.then((ready) => {
      if (typeof ready === 'string' && ready) img.src = ready;
    }).catch((error) => console.warn('Could not show a picture in the 4-page adventure:', error));
  }
}

/**
 * Fill one pick chip with its picture, its name and its tick. The name is the
 * button's accessible name, so it is exactly the label the row was given; the
 * picture is `alt=""` (the name is right next to it).
 *
 * `hash` and `assets` are a picture read from the picture store (a picture
 * character or a place); `url` is a picture that is already a URL or a promise
 * of one (a drawn ready-made hero); `plain` is the plain-background chip,
 * which has no picture at all (its name's ⬜ is its mark).
 * @param {HTMLButtonElement} button  the chip, already made and classed
 * @param {{ label?: string, hash?: string, assets?: { url?: Function } | null,
 *           url?: string | Promise<string | null> | null, plain?: boolean }} choice
 */
export function dressPick(button, choice = {}) {
  const label = typeof choice.label === 'string' ? choice.label : '';
  const name = document.createElement('span');
  name.className = 'storyboard-pick-name';
  name.textContent = label;
  const tick = document.createElement('span');
  tick.className = 'storyboard-pick-tick';
  tick.setAttribute('aria-hidden', 'true');
  tick.textContent = TICK;
  button.textContent = '';
  if (choice.plain) {
    // No picture at all: the ⬜ in its name is its own mark.
    button.append(name, tick);
    return;
  }
  const img = document.createElement('img');
  img.className = 'storyboard-pick-picture';
  img.alt = '';
  button.append(img, name, tick);
  if (choice.url) showUrl(img, choice.url);
  else showPicture(img, choice.hash, choice.assets);
}
