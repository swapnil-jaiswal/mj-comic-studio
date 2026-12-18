// @vitest-environment jsdom
/* global document */
/**
 * C3: the laptop page strip's two halves (src/canvas/pageStrip.js).
 *
 * The pictures scroll; ➕ Page, Copy, the arrows and 🗑️ are pinned at the
 * right-hand end in their own row, so the length of a comic cannot push the
 * buttons off the screen, and the arrows say which way they go.
 *
 * The sizes and the scrolling are measured in a real browser
 * (e2e-mobile/w2-R2-strip.spec.js); what is checked here is the shape of the
 * strip and the words on its buttons, which is what every other piece and the
 * tests reach for.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PageStrip } from '../src/canvas/pageStrip.js';
import { createComic, createPage } from '../src/format/comic.js';

/** A strip on a three-page comic, as a laptop draws it. */
function build() {
  const comic = createComic('Test');
  comic.pages = [createPage('story', '1'), createPage('story', '1'), createPage('story', '1')];
  const editor = {
    comic,
    currentPageId: comic.pages[0].id,
    on: vi.fn(() => () => {}),
    setCurrentPage: vi.fn((id) => { editor.currentPageId = id; }),
    stack: { execute: vi.fn(), undo: vi.fn(), canUndo: true },
    currentPage: comic.pages[0],
  };
  const stage = document.createElement('div');
  const view = { stage, thumbnail: () => '' };
  const el = document.createElement('div');
  el.id = 'pages';
  document.body.append(el);
  return { editor, el, strip: new PageStrip(editor, view, el) };
}

/** The strip's button with this aria-label (or its text, for the page adder). */
function button(box, label) {
  const found = [...box.querySelectorAll('button')]
    .find((b) => b.getAttribute('aria-label') === label || b.textContent.trim() === label);
  if (!found) throw new Error(`no button ${label}`);
  return found;
}

beforeEach(() => {
  document.body.textContent = '';
});

describe('the laptop page strip keeps its buttons out of the scrolling row', () => {
  it('has a row of pictures and its own row of buttons', () => {
    const { el } = build();
    const scroller = el.querySelector('.pages-scroll');
    const pinned = el.querySelector('.pages-pinned');
    expect(scroller, 'the pictures have a row to scroll in').not.toBeNull();
    expect(pinned, 'the buttons have a row that does not scroll').not.toBeNull();

    // Every picture is in the scrolling row; no page button is.
    expect(scroller.querySelectorAll('.page-thumb')).toHaveLength(3);
    expect(pinned.querySelectorAll('.page-thumb')).toHaveLength(0);
    expect(pinned.querySelectorAll('.page-action')).toHaveLength(5);
    expect(scroller.querySelectorAll('.page-action')).toHaveLength(0);

    // The buttons come after the pictures, at the right-hand end, with the
    // stable message slot between them (W7 N1).
    const slot = el.querySelector('.pages-note-slot');
    expect(slot, 'the laptop strip has a note slot').not.toBeNull();
    expect(scroller.nextElementSibling).toBe(slot);
    expect(slot.nextElementSibling).toBe(pinned);
  });

  it('says which way each arrow goes, and keeps the name it always had', () => {
    const { el } = build();
    const left = button(el, 'Move this page left');
    const right = button(el, 'Move this page right');
    expect(left.textContent).toBe('⬅️ Move');
    expect(right.textContent).toBe('Move ➡️');
    // The tooltip is the spoken name: one string for screen readers and tests.
    expect(left.title).toBe('Move this page left');
    expect(right.title).toBe('Move this page right');
  });

  it('has none of the phone tray in it', () => {
    // A phone is a narrow or a short window (PHONE_QUERY). jsdom has no
    // matchMedia here, so the strip is a laptop's -- the shape a phone gets is
    // measured in the browser suite (e2e-mobile/mob-pages.spec.js).
    const { el, strip } = build();
    expect(strip.mobile).toBe(false);
    expect(el.querySelector('.pages-list')).toBeNull();
    expect(el.querySelector('.pages-actions')).toBeNull();
  });
});
