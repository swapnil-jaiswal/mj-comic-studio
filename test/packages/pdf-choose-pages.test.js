/**
 * Wave 3, piece V3: "Which pages?" in the 📄 Save PDF box (plan C19).
 *
 * Two promises: with the door shut the box makes the whole comic, byte for
 * byte the file it always made; with it open the file holds just the ticked
 * pages, in page order, on every paper and for every page shape. What is here
 * is the box's own behaviour in a window of its own (the pictures are stubs,
 * so no canvas is needed); the same thing through the real reader and the real
 * page drawing is e2e-mobile/w3-V3-choose-pages.spec.js.
 *
 * The window is brought in by hand rather than by vitest's jsdom pragma, as
 * test/packages/docx-ui.test.js does: the package is imported after the window
 * exists, and jsdom's <dialog> is stood in for because it has no showModal().
 */
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://comic-studio.test/',
});
const win = dom.window;
if (typeof win.HTMLDialogElement.prototype.showModal !== 'function') {
  win.HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  win.HTMLDialogElement.prototype.close = function close() { this.open = false; };
}
for (const name of [
  'window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'HTMLDialogElement',
  'Element', 'Node', 'CustomEvent', 'Event', 'EventTarget',
]) {
  Object.defineProperty(globalThis, name, { value: win[name], configurable: true, writable: true });
}
// jsdom has no object URLs: the picker makes one per little picture and lets it
// go again, and what it hands back only has to be a string here.
Object.defineProperty(globalThis.URL, 'createObjectURL', {
  value: (blob) => `blob:test/${Math.random().toString(36).slice(2)}/${blob.size || 0}`,
  configurable: true,
  writable: true,
});
Object.defineProperty(globalThis.URL, 'revokeObjectURL', {
  value: () => {},
  configurable: true,
  writable: true,
});

/** What the pieces beside this box hand back; each test sets its own. */
const state = {
  renderPageBlob: vi.fn(),
  offerFile: vi.fn(),
};

vi.doMock(new URL('../../src/packages/export/pages.js', import.meta.url).href, () => ({
  renderPageBlob: (...args) => state.renderPageBlob(...args),
}));
vi.doMock(new URL('../../src/core/shareFile.js', import.meta.url).href, async (importOriginal) => ({
  ...(await importOriginal()),
  offerFile: (...args) => state.offerFile(...args),
}));

const { registry } = await import('../../src/core/registry.js');
const { Editor } = await import('../../src/core/editor.js');
const { createComic, createPage } = await import('../../src/format/comic.js');
const { PAGE_SIZES, SHAPES } = await import('../../src/format/shapes.js');
const { PAPER } = await import('../../src/packages/pdf/writer.js');
const {
  ALL_WORDS, NONE_WORDS, PICK_HINT, THUMB_SIDE, countText, createPageChooser,
  makeLabel, thumbScale,
} = await import('../../src/packages/pdf/choosePages.js');
await import('../../src/packages/pdf/index.js');

const PDF_TOOL = 'export-pdf';
const CHOOSE = 'Which pages?';
const MAKE = '📄 Make PDF';
const WORD_DOOR = '📝 Save as Word';

/** The dialog on the page, or null. */
const dialog = () => document.querySelector('dialog.pdf-dialog');

/** A button in the open dialog by its exact words. */
function button(words) {
  return [...dialog().querySelectorAll('button')].find((b) => b.textContent === words) || null;
}
const statusText = () => dialog().querySelector('.pdf-status').textContent;
const countLine = () => dialog().querySelector('.pdf-choose-count');
const hintLine = () => dialog().querySelector('.pdf-choose-hint');
const ticks = () => [...dialog().querySelectorAll('.pdf-choose-tick')];

/** A tiny, valid JPEG: SOI, the frame header and EOI. */
function jpegHeader(width, height) {
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xd9,
  ]);
}

/** A comic of `pages` story pages, each one drawn as a picture of its own. */
function makeEditor({ title = 'Four page comic', pages = 4, shape = 'tall' } = {}) {
  const comic = createComic(title, shape);
  comic.pages = Array.from({ length: pages }, () => createPage('story', '1'));
  return new Editor({ comic });
}

/**
 * The pictures a page of this comic is drawn as: a page's own shape, and a
 * width of its own (200 + its place in the comic), so a test can read which
 * page the file really holds.
 */
function drawPages(widthAt = (index) => 200 + index) {
  return async (comic, page) => {
    const index = comic.pages.indexOf(page);
    const width = widthAt(index);
    const height = Math.round((width * comic.page.height) / comic.page.width);
    return new Blob([jpegHeader(width, height)], { type: 'image/jpeg' });
  };
}

/** Open the box from the rail, as a press does. */
function openPdf(editor) {
  registry.get(PDF_TOOL).activate(editor);
}

/** Let every pending promise and timeout settle. */
async function settle(times = 6) {
  for (let i = 0; i < times; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** The PDF the box handed to the browser, as text. */
async function madePdf() {
  const [file, name] = state.offerFile.mock.calls.at(-1);
  return { text: await file.text(), name };
}

/** Every MediaBox in a PDF, in page order. */
function mediaBoxes(text) {
  return [...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)]
    .map((match) => ({ w: Number(match[1]), h: Number(match[2]) }));
}

/** Every picture's own size in a PDF, in page order. */
function pictureSizes(text) {
  return [...text.matchAll(/\/Width (\d+) \/Height (\d+)/g)]
    .map((match) => ({ w: Number(match[1]), h: Number(match[2]) }));
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
  state.renderPageBlob = vi.fn(drawPages());
  state.offerFile = vi.fn(() => null);
});

afterEach(() => {
  const shown = dialog();
  if (!shown) return;
  const close = [...shown.querySelectorAll('button')]
    .find((b) => b.textContent === '✖ Close' || b.textContent === '✖ Stop');
  if (close) close.click();
});

describe('the words the picker says', () => {
  it('counts the ticked pages out loud', () => {
    expect(countText(4, 9)).toBe('4 of 9 pages');
    expect(countText(1, 1)).toBe('1 of 1 page');
    expect(countText(0, 4)).toBe('0 of 4 pages');
  });

  it('says how many pages the file will hold', () => {
    expect(makeLabel(4)).toBe('Make PDF from 4 pages');
    expect(makeLabel(1)).toBe('Make PDF from 1 page');
    expect(PICK_HINT).toBe('Pick a page first.');
  });

  it('draws Tall, Wide and Square pages at one small size', () => {
    // The longest side of the page becomes THUMB_SIDE pixels, whatever shape.
    expect(thumbScale(PAGE_SIZES.tall)).toBeCloseTo(THUMB_SIDE / 1754, 10);
    expect(thumbScale(PAGE_SIZES.wide)).toBeCloseTo(THUMB_SIDE / 1760, 10);
    expect(thumbScale(PAGE_SIZES.square)).toBeCloseTo(THUMB_SIDE / 1240, 10);
    // A page already smaller than that is never blown up, and a page with no
    // size at all is drawn as it is rather than as a division by zero.
    expect(thumbScale({ width: 40, height: 40 })).toBe(1);
    expect(thumbScale({ width: 0, height: 0 })).toBe(1);
  });
});

describe('the picker on its own', () => {
  /** Three pages, ticked, with a stub for their pictures. */
  function picker({ pages = 3, makeThumb = null, onCount = null } = {}) {
    const chooser = createPageChooser({
      pages: Array.from({ length: pages }, (unused, index) => ({ id: `page_${index}` })),
      pageSize: PAGE_SIZES.tall,
      makeThumb: makeThumb || (async () => new Blob(['page'])),
      onCount,
    });
    // On the page, as the box puts it: a checkbox only really toggles (and
    // only says so) once it is in the document.
    document.body.append(chooser.element);
    return chooser;
  }

  it('starts with every page in, and a real checkbox named for each', () => {
    const chooser = picker();
    const boxes = [...chooser.element.querySelectorAll('input[type="checkbox"]')];
    expect(boxes).toHaveLength(3);
    expect(boxes.every((box) => box.checked)).toBe(true);
    // A real checkbox, named "Page 3": a keyboard and a screen reader both work.
    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual(['Page 1', 'Page 2', 'Page 3']);
    expect(boxes.every((box) => box.tagName === 'INPUT' && box.type === 'checkbox')).toBe(true);
    expect(chooser.selected()).toEqual([0, 1, 2]);
    expect(chooser.element.hidden).toBe(true);
  });

  it('puts the tick under the picture, beside the page number, never on it', () => {
    const chooser = picker();
    const tiles = [...chooser.element.querySelectorAll('.pdf-choose-item')];
    expect(tiles).toHaveLength(3);
    for (const [index, tile] of tiles.entries()) {
      // The picture first, then one row holding the tick and the number: the
      // tick is never drawn over the page a child is choosing by (round 4, X3a).
      const pic = tile.querySelector('.pdf-choose-pic');
      const foot = tile.querySelector('.pdf-choose-foot');
      const tick = tile.querySelector('input[type="checkbox"]');
      const num = tile.querySelector('.pdf-choose-num');
      expect(pic).not.toBeNull();
      expect(foot).not.toBeNull();
      expect([...tile.children]).toEqual([pic, foot]);
      expect(pic.contains(tick)).toBe(false);
      expect([...foot.children]).toEqual([tick, num]);
      expect(num.textContent).toBe(String(index + 1));
      expect(tick.getAttribute('aria-label')).toBe(`Page ${index + 1}`);
    }
  });

  it('keeps the whole tile one label, still big enough for a finger', () => {
    const chooser = picker();
    const tile = chooser.element.querySelector('.pdf-choose-item');
    // One label holds everything, so a thumb anywhere on the tile ticks it.
    expect(tile.tagName).toBe('LABEL');
    expect(tile.querySelectorAll('label')).toHaveLength(0);
    expect(tile.getAttribute('for')).toBeNull();
  });

  it('keeps the ticked pages in page order, whatever order they were ticked in', () => {
    const chooser = picker({ pages: 5 });
    chooser.element.querySelector('.pdf-choose-none').click();
    const boxes = [...chooser.element.querySelectorAll('input[type="checkbox"]')];
    // Ticked last page first, then an earlier one: the file still reads in
    // page order.
    boxes[4].click();
    boxes[1].click();
    expect(chooser.selected()).toEqual([1, 4]);
  });

  it('says how many are ticked, and what to do when none is', () => {
    const seen = [];
    const chooser = picker({ pages: 4, onCount: (count) => seen.push(count) });
    const boxes = [...chooser.element.querySelectorAll('input[type="checkbox"]')];
    const count = chooser.element.querySelector('.pdf-choose-count');
    const hint = chooser.element.querySelector('.pdf-choose-hint');
    expect(count.textContent).toBe('4 of 4 pages');
    expect(hint.hidden).toBe(true);

    chooser.element.querySelector('.pdf-choose-none').click();
    expect(count.textContent).toBe('0 of 4 pages');
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toBe(PICK_HINT);

    chooser.element.querySelector('.pdf-choose-all').click();
    expect(count.textContent).toBe('4 of 4 pages');
    expect(hint.hidden).toBe(true);
    expect(boxes.every((box) => box.checked)).toBe(true);
    expect(seen.at(-1)).toBe(4);
  });

  it('draws its pictures one at a time, and only when it is opened', async () => {
    /** @type {(() => void)[]} */
    const gates = [];
    const makeThumb = vi.fn(() => new Promise((resolve) => {
      gates.push(() => resolve(new Blob(['page'])));
    }));
    const chooser = picker({ pages: 3, makeThumb });

    expect(makeThumb).not.toHaveBeenCalled();
    chooser.startThumbs();
    await settle(1);
    // The first page only: the next is drawn once this one is done.
    expect(makeThumb).toHaveBeenCalledTimes(1);
    gates.shift()();
    await settle(2);
    expect(makeThumb).toHaveBeenCalledTimes(2);
    gates.shift()();
    await settle(2);
    expect(makeThumb).toHaveBeenCalledTimes(3);
    gates.shift()();
    await settle(2);
    const pictures = [...chooser.element.querySelectorAll('img')];
    expect(pictures.every((img) => img.getAttribute('src'))).toBe(true);
    // Opened twice is still drawn once.
    chooser.startThumbs();
    expect(makeThumb).toHaveBeenCalledTimes(3);
  });

  it('stops drawing when the box closes', async () => {
    const makeThumb = vi.fn(async () => new Blob(['page']));
    const chooser = picker({ pages: 6, makeThumb });
    chooser.startThumbs();
    await settle(1);
    chooser.destroy();
    await settle(4);
    expect(makeThumb.mock.calls.length).toBeLessThan(6);
  });

  it('carries on past a page that will not draw', async () => {
    const makeThumb = vi.fn(async (index) => {
      if (index === 1) throw new Error('page 2 will not draw');
      return new Blob(['page']);
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const chooser = picker({ pages: 3, makeThumb });
    chooser.startThumbs();
    await settle(6);
    expect(makeThumb).toHaveBeenCalledTimes(3);
    const pictures = [...chooser.element.querySelectorAll('img')];
    expect(pictures[0].getAttribute('src')).toBeTruthy();
    expect(pictures[1].getAttribute('src')).toBeFalsy();
    expect(pictures[2].getAttribute('src')).toBeTruthy();
    error.mockRestore();
  });

  it('shuts every tick while a file is being made', () => {
    const chooser = picker();
    chooser.setDisabled(true);
    const boxes = [...chooser.element.querySelectorAll('input[type="checkbox"]')];
    expect(boxes.every((box) => box.disabled)).toBe(true);
    expect(chooser.element.querySelector('.pdf-choose-all').disabled).toBe(true);
    expect(chooser.element.querySelector('.pdf-choose-none').disabled).toBe(true);
  });
});

describe('the Save PDF box', () => {
  it('makes the whole comic, as it always did, when nobody chooses', async () => {
    const editor = makeEditor();
    openPdf(editor);
    // The box is the box it was: same words, no pictures, no count.
    expect(button(MAKE)).toBeTruthy();
    expect(dialog().querySelector('.pdf-choose').hidden).toBe(true);
    // Nothing has been drawn: the little pictures wait for the door.
    expect(state.renderPageBlob).not.toHaveBeenCalled();
    expect(button('A4').getAttribute('aria-pressed')).toBe('true');

    button(MAKE).click();
    await settle();
    const { text, name } = await madePdf();
    expect(name).toBe('four-page-comic.pdf');
    expect(mediaBoxes(text)).toHaveLength(4);
    expect(pictureSizes(text).map((size) => size.w)).toEqual([200, 201, 202, 203]);
    expect(statusText()).toBe('Saved ✓ 4 pages are in your downloads.');
  });

  it('makes a PDF of just the ticked pages, in page order', async () => {
    const editor = makeEditor();
    openPdf(editor);
    button(CHOOSE).click();
    await settle();

    // Every page is in, and the box says how many: nothing is lost by opening it.
    const boxes = ticks();
    expect(boxes).toHaveLength(4);
    expect(boxes.every((box) => box.checked)).toBe(true);
    expect(countLine().textContent).toBe('4 of 4 pages');
    expect(button(makeLabel(4))).toBeTruthy();

    // Untick pages 1 and 3: a real click on the real checkbox.
    boxes[0].click();
    boxes[2].click();
    expect(countLine().textContent).toBe('2 of 4 pages');
    expect(button(makeLabel(2))).toBeTruthy();
    expect(button(MAKE)).toBeNull();

    button(makeLabel(2)).click();
    await settle();
    const { text, name } = await madePdf();
    // The same name as always: it is the same comic.
    expect(name).toBe('four-page-comic.pdf');
    expect(mediaBoxes(text)).toHaveLength(2);
    // Pages 2 and 4, in that order, and no other page at all.
    expect(pictureSizes(text).map((size) => size.w)).toEqual([201, 203]);
    // The words the box uses count the pages it really made.
    expect(statusText()).toBe('Saved ✓ 2 pages are in your downloads.');
  });

  it('waits, and says what for, when no page is ticked', async () => {
    const editor = makeEditor();
    openPdf(editor);
    button(CHOOSE).click();
    await settle();
    button(NONE_WORDS).click();

    expect(countLine().textContent).toBe('0 of 4 pages');
    expect(hintLine().hidden).toBe(false);
    expect(hintLine().textContent).toBe(PICK_HINT);
    expect(button(makeLabel(0)).disabled).toBe(true);

    // All brings them back, and the button can be pressed again.
    button(ALL_WORDS).click();
    expect(countLine().textContent).toBe('4 of 4 pages');
    expect(button(makeLabel(4)).disabled).toBe(false);
  });

  it('tucks the pictures away without losing the ticks', async () => {
    const editor = makeEditor();
    openPdf(editor);
    button(CHOOSE).click();
    await settle();
    ticks()[1].click();
    const door = button(CHOOSE);
    door.click();
    // Shut: the box is small again, and the button still says what it will make.
    expect(dialog().querySelector('.pdf-choose').hidden).toBe(true);
    expect(door.getAttribute('aria-expanded')).toBe('false');
    expect(button(makeLabel(3))).toBeTruthy();
    button(CHOOSE).click();
    expect(ticks()[1].checked).toBe(false);
    expect(button(CHOOSE).getAttribute('aria-expanded')).toBe('true');
  });

  it('shuts the ticks while the pages are being drawn', async () => {
    const editor = makeEditor();
    openPdf(editor);
    button(CHOOSE).click();
    await settle();
    ticks()[3].click();
    button(makeLabel(3)).click();
    // Straight away, before the first page is drawn: nothing can be ticked or
    // unticked under a file that is already being made.
    expect(ticks().every((box) => box.disabled)).toBe(true);
    await settle();
    expect(ticks().every((box) => box.disabled)).toBe(false);
  });

  it('saves the whole comic as Word, whatever is ticked', async () => {
    const editor = makeEditor();
    openPdf(editor);
    button(CHOOSE).click();
    await settle();
    ticks()[0].click();
    const door = button(WORD_DOOR);
    expect(door).toBeTruthy();
    // The Word door is its own package, opened with the comic, never a list.
    expect(button(WORD_DOOR).disabled).toBe(false);
    expect(countLine().textContent).toBe('3 of 4 pages');
  });

  it('puts the ticked pages on every paper, for every page shape', async () => {
    for (const shape of SHAPES) {
      for (const paper of ['a4', 'letter']) {
        const editor = makeEditor({ shape });
        openPdf(editor);
        button(paper === 'a4' ? 'A4' : 'Letter').click();
        button(CHOOSE).click();
        await settle();
        const boxes = ticks();
        boxes[2].click();
        boxes[3].click();
        button(makeLabel(2)).click();
        await settle();
        const { text } = await madePdf();
        const made = mediaBoxes(text);
        expect(made).toHaveLength(2);
        // A Wide page gets the paper sideways; Tall and Square keep it upright.
        const sideways = shape === 'wide';
        for (const box of made) {
          const long = Math.max(box.w, box.h);
          const short = Math.min(box.w, box.h);
          expect(long).toBeCloseTo(Math.max(PAPER[paper].w, PAPER[paper].h), 1);
          expect(short).toBeCloseTo(Math.min(PAPER[paper].w, PAPER[paper].h), 1);
          expect(box.w > box.h).toBe(sideways);
        }
        expect(pictureSizes(text).map((size) => size.w)).toEqual([200, 201]);
        // The next shape's own box starts clean.
        registry.get(PDF_TOOL).activate(editor);
        await settle(1);
      }
    }
  });

  it('never touches the comic', async () => {
    const editor = makeEditor();
    const before = JSON.stringify(editor.comic);
    openPdf(editor);
    button(CHOOSE).click();
    await settle();
    ticks()[0].click();
    button(makeLabel(3)).click();
    await settle();
    expect(JSON.stringify(editor.comic)).toBe(before);
    expect(editor.undoStack ? editor.undoStack.length : 0).toBe(0);
  });
});

describe('the words a child reads (C5)', () => {
  it('says "📄 A book (PDF)" and calls its page door "Which pages?"', async () => {
    openPdf(makeEditor());
    expect(dialog().querySelector('.pdf-dialog-title').textContent).toBe('📄 A book (PDF)');
    const door = button('Which pages?');
    expect(door).toBeTruthy();
    expect(door.getAttribute('aria-expanded')).toBe('false');
    // The old words are gone from the screen.
    expect(button('Choose pages')).toBeNull();
    // The door still opens the same picker, every page ticked.
    door.click();
    await settle();
    expect(dialog().querySelector('.pdf-choose').hidden).toBe(false);
    expect(button('Which pages?').getAttribute('aria-expanded')).toBe('true');
    expect(ticks()).toHaveLength(4);
  });

  it('has a plain "✖ Close" button that keeps "Close" as its name', async () => {
    openPdf(makeEditor());
    const close = button('✖ Close');
    expect(close).toBeTruthy();
    expect(close.className).toBe('pdf-close');
    // The old word stays as the name a screen reader reads.
    expect(close.getAttribute('aria-label')).toBe('Close');
    expect(close.disabled).toBe(false);
    // A plain "Close" button with no ✖ is gone from the screen.
    expect(button('Close')).toBeNull();
    // It still shuts the box.
    close.click();
    await settle();
    expect(dialog()).toBeNull();
  });
});
