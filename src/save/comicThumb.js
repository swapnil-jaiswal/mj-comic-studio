/**
 * The small page-1 picture and the page count each row of 📚 My comics shows
 * (plan C6, wave 2 piece R4).
 *
 * The picture is made on this device and kept on this device: it lives in the
 * comic's own row in IndexedDB (see `setPicture` in projects.js), never inside
 * the comic JSON, the .comic file, the Drive copy or a backup. So a comic a
 * child sends to a friend is still just its comic, and nothing a laptop drew
 * for its own list is ever uploaded.
 *
 * Making it must never cost the child a save, so:
 *
 * - it happens AFTER the row has been written (`afterSave`, which the store
 *   calls once its transaction has committed);
 * - one picture is made at a time, however many saves land together;
 * - every failure is swallowed and logged. A comic that saved is saved, with
 *   or without a picture.
 *
 * Nothing here reads or writes the editor: the store is the only thing it
 * holds, and `draw` is the one function that knows how to turn a page into a
 * JPEG (renderPageImage, in src/canvas/view.js).
 */

/** The longest side of a stored picture, in pixels. */
export const THUMB_MAX_PX = 160;

/**
 * How many pages a comic has, or 0 for anything that is not a comic with pages.
 * @param {unknown} comic
 * @returns {number}
 */
export function pageCountOf(comic) {
  const pages = comic && /** @type {{ pages?: unknown }} */ (comic).pages;
  return Array.isArray(pages) ? pages.length : 0;
}

/**
 * How many pages reads out loud, in the words a row shows: "1 page",
 * "4 pages".
 * @param {number} count
 * @returns {string}
 */
export function pageCountText(count) {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return n === 1 ? '1 page' : `${n} pages`;
}

/**
 * The width to hand renderPageImage so the picture's LONG side is `max`, whether
 * the page is tall, wide or square: renderPageImage works out its own scale from
 * the width it is given, so a wide page handed a plain 160 would be 160 wide and
 * more than 160 tall.
 * @param {{ width?: number, height?: number }} page the comic's page shape
 * @param {number} [max]
 * @returns {number}
 */
export function pictureWidth(page, max = THUMB_MAX_PX) {
  const width = Number(page && page.width) > 0 ? Number(page.width) : 1;
  const height = Number(page && page.height) > 0 ? Number(page.height) : 1;
  return Math.max(1, Math.round((width * max) / Math.max(width, height)));
}

/**
 * Draw page 1 off-screen and answer a small JPEG data URL.
 *
 * A stand-in DOM (a node test, or a browser with no canvas at all) has no 2D
 * context class, and asking one for a picture would only throw: it answers ''
 * instead, and the caller keeps the empty box in the row.
 * @param {object} comic
 * @param {object} page
 * @param {{ assets?: object | null, max?: number }} [options]
 * @returns {Promise<string>}
 */
export async function drawPageOne(comic, page, { assets = null, max = THUMB_MAX_PX } = {}) {
  // `typeof` on a global that does not exist is safe, and it is the cheapest
  // honest test there is for "this browser can draw": jsdom, and any test that
  // stands in for the DOM, has the canvas element but not the context.
  if (typeof CanvasRenderingContext2D !== 'function') return '';
  const { renderPageImage } = await import('../canvas/view.js');
  return renderPageImage(comic, page, {
    width: pictureWidth(comic.page, max),
    assets,
    quality: 0.5,
  });
}

/**
 * Everything a page-1 picture can show: the comic without its other pages and
 * without the stamp every save changes.
 * @param {object} comic
 * @returns {string}
 */
function lookOf(comic) {
  return JSON.stringify({ ...comic, updatedAt: '', pages: (comic.pages || []).slice(0, 1) });
}

/**
 * @typedef {{ fill: (entries: { id: string, picture?: string }[],
 *   options?: { keepGoing?: () => boolean,
 *   onPicture?: (id: string, url: string) => void }) => Promise<void>,
 *   afterSave: (comic: object, savedAt: string) => void,
 *   whenIdle: () => Promise<unknown> }} ComicPictures
 */

/**
 * The one place a page-1 picture is made, for both the moment a comic is saved
 * and the lazy pass over comics saved before pictures existed.
 *
 * Both go through ONE queue, so at most one picture is ever being drawn, and a
 * picture for a comic the child has just changed always comes after the save
 * that changed it. Nothing here ever throws at its caller: a save is never
 * slowed down and never failed by a picture.
 *
 * @param {{ store: { load: (id: string) => Promise<object | null>, setPicture: (id: string, picture: string, options?: { at?: string | null, pageCount?: number }) => Promise<boolean> },
 *   assets?: object | null,
 *   draw?: typeof drawPageOne,
 *   max?: number,
 *   log?: (message: string, detail?: unknown) => void }} options
 * @returns {ComicPictures}
 */
export function createComicPictures({
  store,
  assets = null,
  draw = drawPageOne,
  max = THUMB_MAX_PX,
  log = (message, detail) => console.warn(message, detail),
}) {
  /** The end of the queue: every picture waits for the one before it. */
  let chain = Promise.resolve();
  /**
   * The newest save each comic has waiting, so a run of saves in a row (a child
   * adding page after page) is drawn ONCE, from the comic as it is at the end,
   * rather than once per save. The pictures behind in the queue are stale before
   * they start, and every one of them would be thrown away by the newest.
   * @type {Map<string, string>}
   */
  const newest = new Map();
  /**
   * What the last picture drawn after a save was drawn from. The app saves a
   * second after every change, and most changes are not on page 1: when nothing
   * the picture shows is different, the row keeps the picture it already has.
   * @type {{ id: string, look: string } | null}
   */
  let drawn = null;
  /**
   * The comics the lazy pass has already tried. A row that could not be drawn
   * is not tried again on every redraw of the list: the next save of that comic
   * makes a picture through `afterSave` instead.
   * @type {Set<string>}
   */
  const tried = new Set();

  /**
   * Put one job at the end of the queue. A job that throws is logged and the
   * queue carries on with the next picture.
   * @param {() => Promise<void>} job
   * @returns {Promise<void>}
   */
  const run = (job) => {
    chain = chain.then(job).catch((e) => log('A comic picture was not made:', e));
    return chain;
  };

  /**
   * One comic's page 1, drawn and kept on its row.
   * @param {object} comic
   * @param {string | null} at the `savedAt` it was drawn from, or null for the
   *   lazy pass
   * @returns {Promise<string>} the picture, or '' when there is none
   */
  const make = async (comic, at) => {
    const page = Array.isArray(comic && comic.pages) ? comic.pages[0] : null;
    if (!page) return '';
    const picture = await draw(comic, page, { assets, max });
    if (!picture) return '';
    // Only a picture the row really kept is shown in a row: one drawn for a
    // comic the child has changed since is left for the newer save to replace.
    const kept = await store.setPicture(comic.id, picture, { at, pageCount: pageCountOf(comic) });
    return kept ? picture : '';
  };

  return {
    /**
     * The comic has just been saved: make its picture from page 1 now.
     *
     * Called by ComicStore.save AFTER its transaction has committed, and
     * synchronous on purpose — the work joins the queue and the save returns.
     * @param {object} comic
     * @param {string} savedAt the stamp the row was just written with
     */
    afterSave(comic, savedAt) {
      try {
        if (!comic || !comic.id) return;
        newest.set(comic.id, savedAt);
        run(async () => {
          // A later save of the same comic is already waiting: this one's
          // picture would be out of date before it was finished, so it is left
          // to that one (which draws the comic as it is when its turn comes).
          if (newest.get(comic.id) !== savedAt) return;
          const look = lookOf(comic);
          if (drawn && drawn.id === comic.id && drawn.look === look) return;
          drawn = (await make(comic, savedAt)) ? { id: comic.id, look } : null;
        });
      } catch (e) {
        log('A comic picture was not queued:', e);
      }
    },

    /**
     * Fill in the pictures the rows are still missing, one at a time, while the
     * list is open.
     *
     * A comic saved before this existed has no picture, and waiting for its next
     * save would leave its row empty for ever. Nothing here writes `savedAt` or
     * `updatedAt`, so the list keeps its order, the comic does not look newer to
     * Drive, and a rename or a trip through the bin is not affected.
     *
     * @param {{ id: string, picture?: string }[]} entries the rows on screen
     * @param {{ keepGoing?: () => boolean,
     *   onPicture?: (id: string, url: string) => void }} [options]
     *   `keepGoing` is asked before every picture: the pass stops the moment it
     *   answers false (the list closed); `onPicture` is told about each picture
     *   that was really kept, so its row can show it without being rebuilt
     * @returns {Promise<void>}
     */
    fill(entries, { keepGoing = () => true, onPicture = () => {} } = {}) {
      return run(async () => {
        for (const entry of entries || []) {
          if (!keepGoing()) return;
          if (!entry || !entry.id || entry.picture || tried.has(entry.id)) continue;
          /** The comic that row holds, as it is now. */
          let comic;
          try {
            comic = await store.load(entry.id);
          } catch (e) {
            tried.add(entry.id);
            log('A saved comic could not be read for its picture:', e);
            continue;
          }
          // Closed meanwhile: this comic gets its turn when the list opens again.
          if (!keepGoing()) return;
          tried.add(entry.id);
          if (!comic) continue;
          /** The picture, if one could be made. */
          let picture;
          try {
            picture = await make(comic, null);
          } catch (e) {
            log('A comic picture was not made:', e);
            continue;
          }
          if (!picture) continue;
          try {
            onPicture(entry.id, picture);
          } catch (e) {
            log('A comic picture was not shown:', e);
          }
        }
      });
    },

    /**
     * A promise that settles when every picture asked for so far is finished
     * (kept, skipped or logged). For a test: nothing on the page waits on it.
     * @returns {Promise<unknown>}
     */
    whenIdle() {
      return chain;
    },
  };
}
