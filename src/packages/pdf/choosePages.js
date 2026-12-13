/**
 * "Choose pages": the PDF box's page picker (plan C19).
 *
 * By default every page goes into the file and the box works exactly as it
 * always has, one press and done. "Choose pages" opens a row of numbered
 * pictures, one per page, with a tick on each, All and None, and how many pages
 * are ticked. The pictures are the app's own page drawing at a small size,
 * made one at a time so an old laptop stays quick: each page's number and tick
 * is there straight away, so a child can pick before the pictures arrive.
 *
 * Nothing here touches the comic. It reads the pages it is given and draws
 * small pictures of them through ../export/pages.js; the full-size pages are
 * drawn again by the box itself, from the same comic.
 *
 * Words a ten-year-old understands, and no colours, borders, shadows or fonts
 * of its own: the buttons are the box's own paper buttons (.pdf-paper), and
 * the few rules in ../../ui/w3-V3.css are layout only.
 */
import '../../ui/w3-V3.css';

/** The words on the door that opens the pictures. */
export const CHOOSE_WORDS = 'Choose pages';

/** The words on the two buttons that tick everything, or nothing. */
export const ALL_WORDS = 'All';
export const NONE_WORDS = 'None';

/** Said beside the main button when no page is ticked. */
export const PICK_HINT = 'Pick a page first.';

/**
 * How big a page picture is on its longest side, in pixels. Small enough for a
 * 15-page comic to sit in the box, sharp enough to tell one page from another.
 */
export const THUMB_SIDE = 176;

/**
 * How many pages are ticked, in words: "4 of 9 pages".
 * @param {number} count @param {number} total
 * @returns {string}
 */
export function countText(count, total) {
  const pages = Number(total) === 1 ? 'page' : 'pages';
  return `${count} of ${total} ${pages}`;
}

/**
 * What the main button says once pages can be chosen: "Make PDF from 4 pages".
 * @param {number} count @returns {string}
 */
export function makeLabel(count) {
  return `Make PDF from ${count} ${Number(count) === 1 ? 'page' : 'pages'}`;
}

/**
 * The scale a page is drawn at for its picture: the longest side of the page
 * becomes `side` pixels. Never more than 1, so a picture is never bigger than
 * the page itself.
 * @param {{ width: number, height: number }} pageSize the comic's page size
 * @param {number} [side]
 * @returns {number}
 */
export function thumbScale(pageSize, side = THUMB_SIDE) {
  const width = Number(pageSize && pageSize.width);
  const height = Number(pageSize && pageSize.height);
  const longest = Math.max(width, height);
  if (!Number.isFinite(longest) || longest <= 0) return 1;
  const want = Number(side) > 0 ? Number(side) : THUMB_SIDE;
  return Math.min(1, want / longest);
}

/** Create an element with an optional class and text. @returns {HTMLElement} */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @returns {HTMLButtonElement} */
function button(label, className) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = label;
  return b;
}

/**
 * Build the page picker.
 *
 * Every page starts ticked, so a child who opens it and changes nothing gets
 * the whole comic. The pictures are made only when startThumbs() is called —
 * when the door is really opened — and one at a time, each one let go of the
 * canvas before the next is drawn (../export/pages.js does that itself).
 *
 * @param {{
 *   pages: object[],
 *   pageSize?: { width: number, height: number },
 *   makeThumb?: (index: number) => Promise<Blob | null | undefined>,
 *   onCount?: (count: number, total: number) => void,
 * }} options `pages` is only counted: the pages themselves are drawn by
 *   `makeThumb`, so this module holds no comic.
 * @returns {{
 *   element: HTMLElement,
 *   count: () => number,
 *   total: () => number,
 *   selected: () => number[],
 *   startThumbs: () => void,
 *   setDisabled: (disabled: boolean) => void,
 *   destroy: () => void,
 * }}
 */
export function createPageChooser({
  pages, pageSize = null, makeThumb = null, onCount = null,
} = {}) {
  const total = Array.isArray(pages) ? pages.length : 0;
  /** Zero-based indexes of the pages that go into the file, in page order. */
  const chosen = new Set();
  for (let i = 0; i < total; i += 1) chosen.add(i);

  const element = el('div', 'pdf-choose');
  element.hidden = true;

  const tools = el('div', 'pdf-choose-tools');
  const allBtn = button(ALL_WORDS, 'pdf-paper pdf-choose-all');
  const noneBtn = button(NONE_WORDS, 'pdf-paper pdf-choose-none');
  const countLine = el('p', 'pdf-choose-count', '');
  // The count is read out as it changes, so the screen reader and the child
  // hear the same thing.
  countLine.setAttribute('aria-live', 'polite');
  const hint = el('p', 'pdf-choose-hint', PICK_HINT);
  hint.hidden = true;
  tools.append(allBtn, noneBtn, countLine);

  const grid = el('ul', 'pdf-choose-grid');
  element.append(tools, grid, hint);
  // A Wide page's picture is wide, a Tall page's is tall: the tiles keep the
  // page's own shape so the pictures arrive without the grid jumping about.
  if (pageSize && Number(pageSize.width) > 0 && Number(pageSize.height) > 0) {
    element.style.setProperty('--pdf-thumb-aspect', `${pageSize.width} / ${pageSize.height}`);
  }

  /** @type {HTMLInputElement[]} */
  const ticks = [];
  /** @type {HTMLImageElement[]} */
  const pictures = [];

  for (let index = 0; index < total; index += 1) {
    const tile = el('li', 'pdf-choose-tile');
    // A real checkbox, with its own name, so the keyboard and a screen reader
    // both work: Space ticks a page like a click does.
    const label = el('label', 'pdf-choose-item');
    const tick = document.createElement('input');
    tick.type = 'checkbox';
    tick.className = 'pdf-choose-tick';
    tick.checked = true;
    tick.setAttribute('aria-label', `Page ${index + 1}`);
    tick.dataset.page = String(index);
    const number = el('span', 'pdf-choose-num', String(index + 1));
    const frame = el('span', 'pdf-choose-pic');
    const picture = document.createElement('img');
    picture.className = 'pdf-choose-img';
    picture.alt = '';
    picture.decoding = 'async';
    frame.append(picture);
    // The tick sits under the picture, beside the page's number, so it never
    // covers the page a child is choosing by. The whole tile is still the one
    // label, so a thumb on the picture, the tick or the number ticks the page.
    const foot = el('span', 'pdf-choose-foot');
    foot.append(tick, number);
    label.append(frame, foot);
    tile.append(label);
    grid.append(tile);
    ticks.push(tick);
    pictures.push(picture);
    tick.addEventListener('change', () => {
      if (tick.checked) chosen.add(index);
      else chosen.delete(index);
      refresh();
    });
  }

  /** @param {number} count */
  const tell = (count) => {
    if (typeof onCount === 'function') onCount(count, total);
  };

  function refresh() {
    countLine.textContent = countText(chosen.size, total);
    // With nothing ticked the box says what to do, right under the count.
    hint.hidden = chosen.size > 0;
    tell(chosen.size);
  }

  allBtn.addEventListener('click', () => {
    for (let i = 0; i < total; i += 1) {
      chosen.add(i);
      ticks[i].checked = true;
    }
    refresh();
  });
  noneBtn.addEventListener('click', () => {
    chosen.clear();
    for (let i = 0; i < total; i += 1) ticks[i].checked = false;
    refresh();
  });

  refresh();

  /** @type {string[]} */
  const urls = [];
  let started = false;
  let destroyed = false;

  /** Let the browser paint, so the next picture is not drawn over this one. */
  const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

  /**
   * Draw the page pictures, one at a time. Called when the pictures are really
   * on screen, never before: a child who never opens them never pays for them.
   */
  async function startThumbs() {
    if (started || destroyed) return;
    started = true;
    if (typeof makeThumb !== 'function') return;
    for (let index = 0; index < total; index += 1) {
      if (destroyed) return;
      /** @type {Blob | null | undefined} */
      let blob;
      try {
        blob = await makeThumb(index);
      } catch (e) {
        // One page that will not draw is not worth stopping the others: its
        // number and tick are still there to choose it by.
        console.error(e);
        continue;
      }
      if (destroyed) return;
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const picture = pictures[index];
      const forget = () => URL.revokeObjectURL(url);
      picture.addEventListener('load', forget, { once: true });
      picture.addEventListener('error', forget, { once: true });
      picture.src = url;
      await breathe();
    }
  }

  return {
    element,
    count: () => chosen.size,
    total: () => total,
    /** The ticked pages, in page order, as zero-based indexes. */
    selected: () => [...chosen].sort((a, b) => a - b),
    startThumbs,
    /** Shut the ticks and All/None while a file is being made. */
    setDisabled: (disabled) => {
      for (const tick of ticks) tick.disabled = disabled;
      allBtn.disabled = disabled;
      noneBtn.disabled = disabled;
    },
    /** Take the pictures away: the box has closed. */
    destroy: () => {
      destroyed = true;
      for (const url of urls) URL.revokeObjectURL(url);
      urls.length = 0;
      for (const picture of pictures) {
        picture.removeAttribute('src');
      }
      element.remove();
    },
  };
}
