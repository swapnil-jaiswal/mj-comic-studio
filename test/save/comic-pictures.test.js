// @vitest-environment jsdom
/**
 * A picture of page 1 and "4 pages" on each row of 📚 My comics (plan C6, wave 2
 * piece R4: src/save/ui.js, src/save/projects.js and src/save/comicThumb.js).
 *
 * What is checked, through the app's own buttons and the real store on
 * fake-indexeddb:
 *
 * 1. Every row says how many pages its comic has, at once, from the count kept
 *    beside the comic — and shows the page-1 picture a moment later.
 * 2. The picture is made on this device and kept beside the comic, never inside
 *    it: the comic JSON that a .comic file, Drive and a backup are made from has
 *    none of it.
 * 3. A save never waits for a picture: the row is written and the save says so,
 *    and the picture is drawn afterwards, one at a time.
 * 4. The picture stays through a rename and a trip through the bin, is carried
 *    forward by the next save, and leaves when the comic is deleted for good.
 * 5. A comic saved before any of this existed has no picture: its row shows the
 *    count at once and keeps the room, and its picture is made while the list is
 *    open — without touching savedAt, updatedAt or the order — and the pass stops
 *    when the list closes.
 * 6. A picture that cannot be drawn is logged, never thrown at a save.
 *
 * The drawing itself is the one thing that cannot be real here: jsdom has no
 * canvas. `renderPageImage` is stood in for and every other step is the app's
 * own (comicThumb's drawPageOne asks it for the picture exactly as a browser
 * would; the browser test e2e-mobile/w2-r4-comic-pictures.spec.js draws the real
 * one).
 */
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ComicStore, renameComic, BIN_DAYS } from '../../src/save/projects.js';
import { createComic, createPage } from '../../src/format/comic.js';
import { THUMB_MAX_PX, createComicPictures } from '../../src/save/comicThumb.js';

/** A tiny JPEG, so a row's picture is a string that looks like the real one. */
const PICTURE = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';

/**
 * Every page the app asked to draw, in order — and, when a test sets `hold`, a
 * promise the drawing waits on, so a slow picture can be tested as a slow one.
 */
const drawing = vi.hoisted(() => /** @type {{ calls: any[], hold: Promise<void> | null }} */ ({
  calls: [],
  hold: null,
}));

vi.mock('../../src/canvas/view.js', () => ({
  /**
   * The stand-in for the real drawing: records the width it was handed, waits
   * when a test is holding it, and answers a JPEG data URL the way
   * renderPageImage does.
   */
  renderPageImage: vi.fn(async (comic, page, options) => {
    drawing.calls.push({ comic, page, options });
    if (drawing.hold) await drawing.hold;
    return PICTURE;
  }),
}));

/** The Drive block as piece del-drive hands it to src/save/ui.js. */
const driveStub = vi.hoisted(() => ({
  refresh() {},
  connected: () => false,
  copyOf: async () => null,
  trashCopy: async () => ({ ok: true, message: '' }),
}));
vi.mock('../../src/save/drive/ui.js', () => ({ setupDrive: () => driveStub }));

/** jsdom has no <dialog> methods: stand in for the browser's own. */
function stubDialogs() {
  const proto = document.createElement('dialog').constructor.prototype;
  if (!proto.showModal) {
    /** @this {HTMLElement} */
    proto.showModal = function showModal() { this.open = true; };
    /** @this {HTMLElement} */
    proto.close = function close(value) {
      if (value !== undefined) this.returnValue = value;
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
  }
}

/** The page's real body from index.html, without its script. */
function buildPage() {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script').forEach((s) => s.remove());
  document.body.innerHTML = doc.body.innerHTML;
}

let dbCount = 0;
async function openStore() {
  dbCount += 1;
  const db = await new Promise((done, reject) => {
    const req = indexedDB.open(`comic-pictures-test-${dbCount}`, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('comics', { keyPath: 'id' });
    req.onsuccess = () => done(req.result);
    req.onerror = () => reject(req.error);
  });
  return new ComicStore(/** @type {IDBDatabase} */ (db), { requests: null });
}

/**
 * The same rows, written by a store with no pictures service: exactly what a
 * comic saved before any of this existed looks like.
 * @param {ComicStore} store
 */
function olderStore(store) {
  return new ComicStore(store.db, { requests: null });
}

/** Save a comic the way the app does, and answer the comic (save answers its stamp). */
async function saveNew(store, title, pages = 1) {
  const comic = comicWithPages(title, pages);
  await store.save(comic);
  return comic;
}

/** The raw row a comic is stored in — where the picture and the count live. */
function rowOf(store, id) {
  return store.tx('readonly', (s) => s.get(id));
}

/** An editor that remembers the comic it was given. */
function fakeEditor(comic) {
  const editor = {
    comic,
    assets: {},
    stack: { canUndo: false },
    on: () => () => {},
    /** @param {object} next */
    loadComic(next) { editor.comic = next; },
  };
  return editor;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const comicsDialog = () => /** @type {HTMLDialogElement} */ (document.getElementById('comics-dialog'));
const recoverDialog = () => /** @type {HTMLDialogElement} */ (document.getElementById('recover-dialog'));

/** A comic with `count` pages. */
function comicWithPages(title, count) {
  const comic = createComic(title);
  while (comic.pages.length < count) comic.pages.push(createPage('story'));
  return comic;
}

/** Answer the welcome box the way a press on one of its buttons does. */
function answer(value) {
  const dialog = recoverDialog();
  dialog.returnValue = value;
  dialog.dispatchEvent(new Event('close'));
}

/**
 * Start the app's save code on a fresh store, answering the welcome box when
 * there is one (it only appears when comics are already saved).
 */
async function boot({ reply = 'open' } = {}) {
  const store = await openStore();
  const editor = fakeEditor(createComic('Not yet opened'));
  const say = vi.fn(() => true);
  const { setupSaving } = await import('../../src/save/ui.js');
  const saved = await store.list();
  const starting = setupSaving(editor, store, { say });
  if (saved.length) {
    await vi.waitFor(() => expect(recoverDialog().open).toBe(true));
    answer(reply);
  }
  await starting;
  return { store, editor, say };
}

async function openMyComics() {
  /** @type {HTMLButtonElement} */ (document.getElementById('my-comics')).click();
  await vi.waitFor(() => expect(comicsDialog().open).toBe(true));
}

/** The row whose name contains `title`. */
function rowOfTitle(title) {
  return [...comicsDialog().querySelectorAll('.comic-row')].find((r) => r.textContent.includes(title)) || null;
}

/** Wait for a row's picture, and answer it. */
async function pictureIn(title) {
  let img = null;
  await vi.waitFor(() => {
    img = rowOfTitle(title)?.querySelector('.comic-pic img') || null;
    expect(img).not.toBeNull();
  });
  return img;
}

/** Wait for a comic's stored picture. */
async function storedPicture(store, id) {
  let picture = '';
  await vi.waitFor(async () => {
    picture = (await rowOf(store, id)).picture || '';
    expect(picture).toBe(PICTURE);
  });
  return picture;
}

beforeEach(() => {
  vi.resetModules();
  drawing.calls.length = 0;
  drawing.hold = null;
  stubDialogs();
  document.body.textContent = '';
  localStorage.clear();
  buildPage();
  driveStub.connected = vi.fn(() => false);
  // A browser that can draw: jsdom has the canvas element but no 2D context, and
  // a picture is only ever asked for when there is one (comicThumb's drawPageOne).
  /** @type {any} */ (globalThis).CanvasRenderingContext2D = class CanvasRenderingContext2D {};
});

afterEach(() => {
  delete /** @type {any} */ (globalThis).CanvasRenderingContext2D;
});

describe('how many pages each row says', () => {
  it('says it at once, for a comic of four pages and for the comic that is open', async () => {
    const { store, editor } = await boot();
    await saveNew(store, 'Four pager', 4);
    await store.save(editor.comic);
    await openMyComics();
    const four = rowOfTitle('Four pager');
    expect(four.querySelector('.comic-pages').textContent).toBe('4 pages');
    const openRow = rowOfTitle('open now');
    expect(openRow.querySelector('.comic-pages').textContent).toBe('1 page');
    // The count is in its own element: the words the row already had are
    // exactly what they were (e2e/comics.spec.js reads them).
    expect(four.querySelector('.comic-open').textContent).toBe('📖 Four pager');
    expect(openRow.querySelector('.comic-now').textContent).toBe('📖 Not yet opened · open now');
  });
});

describe('the page-1 picture on a row', () => {
  it('is drawn from page 1 at most 160 px on the long side, and put in the row', async () => {
    const { store } = await boot();
    const comic = await saveNew(store, 'Space Cats', 2);
    await openMyComics();
    const img = await pictureIn('Space Cats');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('src')).toBe(PICTURE);
    // Page one of the comic, not the page being edited.
    expect(drawing.calls.length).toBe(1);
    expect(drawing.calls[0].page.id).toBe(comic.pages[0].id);
    // The width handed to the drawing is the one that makes the LONG side 160,
    // so a tall page is 113 px wide and a wide one 160.
    const { width } = drawing.calls[0].options;
    const page = drawing.calls[0].comic.page;
    expect(width).toBe(Math.round((page.width * THUMB_MAX_PX) / Math.max(page.width, page.height)));
    expect(Math.round((page.height * width) / page.width)).toBe(THUMB_MAX_PX);
  });

  it('is kept beside the comic and never inside it', async () => {
    const { store } = await boot();
    const comic = await saveNew(store, 'Space Cats', 2);
    await storedPicture(store, comic.id);
    const row = await rowOf(store, comic.id);
    // The comic JSON — what a .comic file, a Drive copy and a backup are made
    // from — holds none of the picture.
    expect(row.json).not.toContain('data:image');
    const loaded = await store.load(comic.id);
    expect(JSON.stringify(loaded)).not.toContain('data:image');
    expect(loaded.picture).toBeUndefined();
    // ...and the list hands the picture to the row that shows it.
    expect((await store.list()).find((entry) => entry.id === comic.id).picture).toBe(PICTURE);
  });

  it('is drawn AFTER the save has said it is done, never on the way', async () => {
    const { store } = await boot();
    // The drawing is held, the way a slow laptop would hold it.
    /** @type {() => void} */
    let release = () => {};
    drawing.hold = new Promise((done) => { release = () => done(); });
    const comic = comicWithPages('Moon Cats', 3);
    const stamp = await store.save(comic);
    expect(comic.id).toBeTruthy();
    // The save has committed and answered, and the picture is still not there.
    expect(typeof stamp).toBe('string');
    await sleep(20);
    const row = await rowOf(store, comic.id);
    expect(row.json).toContain('Moon Cats');
    expect(row.picture).toBeUndefined();
    // Released, the picture arrives and is kept on the row.
    release();
    await storedPicture(store, comic.id);
  });

  it('stays through a rename and a trip through the bin, and leaves with the comic', async () => {
    const { store, editor } = await boot();
    const comic = await saveNew(store, 'Space Cats', 2);
    await storedPicture(store, comic.id);
    const loaded = await store.load(comic.id);
    await renameComic(store, loaded, 'Moon Cats');
    expect((await rowOf(store, comic.id)).picture).toBe(PICTURE);
    await store.bin(comic.id, { openId: editor.comic.id });
    expect((await rowOf(store, comic.id)).picture).toBe(PICTURE);
    await store.restore(comic.id);
    expect((await rowOf(store, comic.id)).picture).toBe(PICTURE);
    await store.delete(comic.id);
    expect(await rowOf(store, comic.id)).toBeUndefined();
  });

  it('is drawn again only when page 1 looks different, not after every save', async () => {
    const { store } = await boot();
    const comic = await saveNew(store, 'Space Cats', 2);
    await store.pictures.whenIdle();
    expect(drawing.calls.length).toBe(1);
    // A change on page 2 is saved, and page 1's picture is left as it is.
    comic.pages[1].background = '#ff0000';
    comic.updatedAt = new Date(Date.now() + 1000).toISOString();
    await store.save(comic);
    await store.pictures.whenIdle();
    expect(drawing.calls.length).toBe(1);
    expect((await rowOf(store, comic.id)).picture).toBe(PICTURE);
    // A change on page 1 is drawn.
    comic.pages[0].background = '#00ff00';
    await store.save(comic);
    await store.pictures.whenIdle();
    expect(drawing.calls.length).toBe(2);
  });

  it('is carried forward by the next save of the same comic, with the new page count', async () => {
    const { store } = await boot();
    const comic = await saveNew(store, 'Space Cats', 1);
    await storedPicture(store, comic.id);
    const loaded = await store.load(comic.id);
    loaded.pages.push(createPage('story'));
    await store.save(loaded);
    const row = await rowOf(store, comic.id);
    // The whole row was written again, with the newer count and the picture the
    // row already had.
    expect(row.pageCount).toBe(2);
    expect(row.picture).toBe(PICTURE);
  });
});

describe('a comic saved before pictures existed', () => {
  it('gets its picture the next time the list opens when it was closed while the comic was read', async () => {
    const comic = comicWithPages('Old one', 2);
    let open = true;
    const pictures = createComicPictures({
      // The list closes while the first comic is being read.
      store: { load: async () => { open = false; return comic; }, setPicture: async () => true },
      draw: async () => PICTURE,
    });
    const shown = [];
    const onPicture = (id) => shown.push(id);
    await pictures.fill([{ id: comic.id }], { keepGoing: () => open, onPicture });
    expect(shown).toEqual([]);
    await pictures.fill([{ id: comic.id }], { onPicture });
    expect(shown).toEqual([comic.id]);
  });

  it('keeps the room for its picture with an empty box, so the rows do not jump', async () => {
    const { store } = await boot();
    // A browser that cannot draw: nothing will ever fill the box in.
    delete /** @type {any} */ (globalThis).CanvasRenderingContext2D;
    await olderStore(store).save(comicWithPages('Old one', 2));
    await openMyComics();
    await sleep(30);
    const row = rowOfTitle('Old one');
    expect(row.querySelector('.comic-pages').textContent).toBe('2 pages');
    expect(row.querySelector('.comic-thumb-none')).not.toBeNull();
    expect(row.querySelector('.comic-pic img')).toBeNull();
    // Nothing was asked to draw, and nothing was written.
    expect(drawing.calls.length).toBe(0);
  });

  it('gets its picture one at a time while the list is open, without moving the list', async () => {
    const { store } = await boot();
    const older = olderStore(store);
    const comics = [];
    for (const title of ['Old one', 'Older one', 'Oldest one']) {
      const comic = comicWithPages(title, 2);
      await older.save(comic);
      comics.push(comic);
      await sleep(3);
    }
    const before = await store.list();
    await openMyComics();
    await pictureIn('Old one');
    await pictureIn('Oldest one');
    const after = await store.list();
    // Nothing about the comics themselves moved: the order, and every stamp. A
    // picture is not an edit.
    expect(after.map((entry) => entry.id)).toEqual(before.map((entry) => entry.id));
    expect(after.map((entry) => entry.savedAt)).toEqual(before.map((entry) => entry.savedAt));
    expect(after.map((entry) => entry.updatedAt)).toEqual(before.map((entry) => entry.updatedAt));
    // One at a time: three pictures, drawn one after another, never together.
    expect(drawing.calls.map((call) => call.comic.id)).toEqual([comics[2].id, comics[1].id, comics[0].id]);
  });

  it('stops making pictures the moment the list closes', async () => {
    const { store } = await boot();
    const older = olderStore(store);
    for (const title of ['One', 'Two', 'Three', 'Four']) {
      await older.save(comicWithPages(title, 2));
      await sleep(3);
    }
    /** @type {() => void} */
    let release = () => {};
    drawing.hold = new Promise((done) => { release = () => done(); });
    await openMyComics();
    await vi.waitFor(() => expect(drawing.calls.length).toBe(1));
    // The child closes the list while the first picture is still being drawn.
    comicsDialog().close('close');
    release();
    await sleep(80);
    // That one picture finished; the three behind it were never started.
    expect(drawing.calls.length).toBe(1);
  });
});

describe('a picture that cannot be made', () => {
  it('is only logged, and the save still says it is done', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const view = await import('../../src/canvas/view.js');
    const render = vi.mocked(view.renderPageImage);
    render.mockRejectedValueOnce(new Error('no room in this browser'));
    const { store } = await boot();
    const comic = await saveNew(store, 'Space Cats', 1);
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect((await rowOf(store, comic.id)).picture).toBeUndefined();
    // The comic is saved, whole, and still in the list.
    expect((await store.load(comic.id)).title).toBe('Space Cats');
    expect((await store.list()).map((entry) => entry.title)).toContain('Space Cats');
    warn.mockRestore();
  });
});

describe('the count of a row written before counts existed', () => {
  it('is read from the comic once, and written beside it with the picture', async () => {
    const { store } = await boot();
    const comic = comicWithPages('Space Cats', 3);
    // A row written the way the version before this one wrote rows.
    await store.tx('readwrite', (s) => s.put({
      id: comic.id,
      title: comic.title,
      updatedAt: comic.updatedAt,
      savedAt: new Date().toISOString(),
      json: JSON.stringify(comic),
    }));
    const [entry] = await store.list();
    expect(entry.pageCount).toBe(3);
    expect(entry.picture).toBe('');
    await store.setPicture(comic.id, PICTURE, { at: null, pageCount: 3 });
    const row = await rowOf(store, comic.id);
    expect(row.pageCount).toBe(3);
    expect(row.picture).toBe(PICTURE);
  });

  it('is "1 page", and the bin leaves every count and picture alone', async () => {
    const { store } = await boot();
    const comic = await saveNew(store, 'Space Cats', 1);
    await storedPicture(store, comic.id);
    await store.bin(comic.id, { openId: null });
    const row = await rowOf(store, comic.id);
    expect(row.pageCount).toBe(1);
    expect(row.picture).toBe(PICTURE);
    expect(row.binnedAt).toBeTruthy();
    await store.restore(comic.id);
    expect((await rowOf(store, comic.id)).pageCount).toBe(1);
    expect(BIN_DAYS).toBe(30);
  });
});
