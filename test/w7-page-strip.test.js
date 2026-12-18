// @vitest-environment jsdom
/* global document, window */
/**
 * W7: the laptop page strip's stable message slot (N1), the 56 px buttons (P5)
 * and the readable disabled Move (DeepSeek N1).
 *
 * The sizes and the places are measured in a real browser
 * (e2e-mobile/w7-page-strip.spec.js); what is checked here is that the strip
 * builds the slot for the laptop only (never inside the phone tray), that no
 * page button lives in it, and that the strip tells the stylesheet about it
 * through `--w2-R2-slot`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PageStrip } from '../src/canvas/pageStrip.js';
import { createComic, createPage } from '../src/format/comic.js';

/** Make the page look like a phone (or a laptop) to the strip. */
function phone(matches) {
  window.matchMedia = (query) => ({
    media: query,
    matches,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return false; },
  });
}

/** A strip on a three-page comic, with the app's message line on the page. */
function build(isPhone = false) {
  phone(isPhone);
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
  el.className = 'pages';
  document.body.append(el);
  const strip = new PageStrip(editor, view, el);
  return { editor, el, strip };
}

beforeEach(() => {
  document.body.textContent = '';
  document.documentElement.removeAttribute('style');
  const line = document.createElement('div');
  line.className = 'status';
  line.id = 'status';
  line.hidden = true;
  document.body.append(line);
});

describe('the laptop strip keeps a stable slot for the message line (N1)', () => {
  it('builds the slot between the pictures and the pinned buttons, with no button inside it', () => {
    const { el } = build(false);
    const scroller = el.querySelector('.pages-scroll');
    const slot = el.querySelector('.pages-note-slot');
    const pinned = el.querySelector('.pages-pinned');
    expect(slot, 'the laptop strip has a note slot').not.toBeNull();
    expect(scroller.nextElementSibling).toBe(slot);
    expect(slot.nextElementSibling).toBe(pinned);
    expect(slot.getAttribute('aria-hidden')).toBe('true');
    // The slot is empty space: every page button stays in the pinned row.
    expect(slot.querySelectorAll('button')).toHaveLength(0);
    expect(pinned.querySelectorAll('.page-action')).toHaveLength(5);
  });

  it('sets the slot width variable while the message line is watched', () => {
    const { el } = build(false);
    expect(el.style.getPropertyValue('--w2-R2-slot')).toBe('0px');
  });

  it('opens the slot only while a note shows, and never wider than the strip can spare (Opus MEDIUM 5)', () => {
    const { el, strip } = build(false);
    const line = document.getElementById('status');
    const slot = el.querySelector('.pages-note-slot');
    el.getBoundingClientRect = () => ({ left: 0, top: 656, right: 1366, bottom: 768, width: 1366, height: 112 });
    el.querySelector('.pages-pinned').getBoundingClientRect = () => ({ left: 688, top: 666, right: 1358, bottom: 760, width: 670, height: 94 });
    // No note: the slot takes no room (the pictures have the whole row).
    strip.placeNote();
    expect(slot.hidden, 'no note: slot closed').toBe(true);
    expect(el.style.getPropertyValue('--w2-R2-slot')).toBe('0px');
    expect(line.style.getPropertyValue('--w2-R2-note-max')).toBe('');
    // A note shows: the slot opens at the note's widest size (26rem = 416 px).
    line.hidden = false;
    line.textContent = 'Your comic could not be saved in this browser.';
    strip.placeNote();
    expect(slot.hidden, 'a note shows: slot open').toBe(false);
    expect(el.style.getPropertyValue('--w2-R2-slot')).toBe('416px');
    expect(line.style.getPropertyValue('--w2-R2-note-max')).toBe('416px');
    // A narrower laptop window: the slot takes only what the strip can spare
    // (1280 - 32 - 670 buttons - 190 for two pictures = 388 px).
    el.getBoundingClientRect = () => ({ left: 0, top: 656, right: 1280, bottom: 768, width: 1280, height: 112 });
    strip.placeNote();
    expect(slot.hidden).toBe(false);
    expect(el.style.getPropertyValue('--w2-R2-slot')).toBe('388px');
    expect(line.style.getPropertyValue('--w2-R2-note-max')).toBe('388px');
  });

  it('keeps the slot over a rebuild of the strip, and the buttons keep their words', () => {
    const { el, editor, strip } = build(false);
    editor.setCurrentPage(editor.comic.pages[1].id);
    strip.render();
    expect(el.querySelector('.pages-note-slot')).not.toBeNull();
    const labels = [...el.querySelectorAll('.page-action')].map((b) => b.textContent.trim());
    expect(labels).toEqual(['➕ Page', '📄 Copy page', '⬅️ Move', 'Move ➡️', '🗑️ Delete page 2']);
    // Page 1 is gone from the current spot: the arrow words are still there.
    expect(labels.some((label) => label.includes('⬅️'))).toBe(true);
  });
});

describe('a narrow laptop-style strip with no room for the slot (Sol M6)', () => {
  /** Give the strip and its pinned buttons a real size in jsdom. */
  function sized(width, buttons) {
    const built = build(false);
    const line = document.getElementById('status');
    line.hidden = false;
    line.textContent = 'Your comic could not be saved in this browser.';
    built.el.getBoundingClientRect = () => ({ left: 0, top: 656, right: width, bottom: 768, width, height: 112 });
    const pinned = built.el.querySelector('.pages-pinned');
    pinned.getBoundingClientRect = () => ({ left: width - 8 - buttons, top: 666, right: width - 8, bottom: 760, width: buttons, height: 94 });
    built.strip.placeNote();
    return { ...built, line };
  }

  it('closes the slot and puts the note just above the strip, not over the buttons', () => {
    const { el, line } = sized(1024, 529);
    expect(el.style.getPropertyValue('--w2-R2-slot')).toBe('0px');
    expect(el.querySelector('.pages-note-slot').hidden).toBe(true);
    // 768 - 656 = 112 px of strip, plus the 8 px gap: the note's bottom edge.
    expect(line.style.getPropertyValue('--w2-R2-note-bottom')).toBe('120px');
    expect(line.style.getPropertyValue('--w2-R2-note-right')).toBe('0.5rem');
  });

  it('also fits at 768 px wide', () => {
    const { el, line } = sized(768, 529);
    expect(el.style.getPropertyValue('--w2-R2-slot')).toBe('0px');
    expect(el.querySelector('.pages-note-slot').hidden).toBe(true);
    expect(line.style.getPropertyValue('--w2-R2-note-bottom')).toBe('120px');
  });
});

describe('a phone turned into a laptop window (DeepSeek LOW)', () => {
  it('builds the note slot and places the note at once, before any message arrives', () => {
    const { el, strip } = build(true);
    document.getElementById('status').hidden = false;
    document.getElementById('status').textContent = 'Your comic could not be saved in this browser.';
    el.getBoundingClientRect = () => ({ left: 0, top: 656, right: 1366, bottom: 768, width: 1366, height: 112 });
    strip.setPhone(false);
    const slot = el.querySelector('.pages-note-slot');
    expect(slot, 'the laptop strip and its slot are built on the resize').not.toBeNull();
    expect(slot.hidden, 'the slot is placed at once, with the note showing').toBe(false);
    expect(el.style.getPropertyValue('--w2-R2-slot')).toBe('416px');
    strip.setPhone(true);
    expect(el.querySelector('.pages-note-slot')).toBeNull();
  });
});

describe('the phone tray gets none of the laptop slot (P5, N1)', () => {
  it('has no note slot in the phone tray', () => {
    const { el } = build(true);
    expect(el.querySelector('.pages-note-slot')).toBeNull();
    expect(el.querySelector('.pages-actions')).not.toBeNull();
  });

  it('still dims only the disabled Move through the strip class, keeping its words', () => {
    const { el } = build(true);
    const left = el.querySelector('[data-page-action="left"]');
    expect(left.disabled).toBe(true);
    expect(left.textContent.trim()).toBe('⬅️ Move left');
  });
});
