// @vitest-environment jsdom
/**
 * W10 (Astra N2): the sample note steps out of the way while a tool's panel
 * would cover it (and is never marked as dismissed), and on a phone it takes
 * a row of its own above the page instead of sitting over the page's top edge.
 *
 * The editor and localStorage are stubs; rectangles are stubbed on the few
 * elements involved, because jsdom has no layout of its own.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setupShellHint } from '../../src/ui/shellHint.js';

const SAMPLE = 'sample-1';

function stubEditor() {
  const page = { id: 'page-1', objects: [] };
  return {
    comic: { id: SAMPLE },
    currentPage: page,
    page,
    on: () => () => {},
  };
}

function fakeStorage(value = null) {
  return { getItem: vi.fn(() => value), setItem: vi.fn() };
}

function box(x, y, width, height) {
  return { left: x, top: y, right: x + width, bottom: y + height, width, height, x, y };
}

function build() {
  const editor = stubEditor();
  const storage = fakeStorage();
  const hint = setupShellHint(editor, {
    openTool: vi.fn(),
    isDrawing: () => false,
    sampleId: SAMPLE,
    storage,
  });
  return { editor, storage, hint, element: hint.element };
}

const savedMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');

beforeEach(() => {
  document.body.innerHTML = '';
  document.body.classList.remove('shell-note-above');
  document.documentElement.style.removeProperty('--shell-note-space');
});

afterEach(() => {
  if (savedMatchMedia) Object.defineProperty(window, 'matchMedia', savedMatchMedia);
  else delete window.matchMedia;
});

describe('a tool panel over the sample note', () => {
  it('hides the note while the panel covers it, and brings it back when the panel goes', () => {
    const { hint, element, storage } = build();
    const note = element.querySelector('[data-shell-note]');
    note.getBoundingClientRect = () => box(181, 72, 352, 139);

    // A floating panel like the "This thing" dock, sitting over the note's corner.
    const panel = document.createElement('aside');
    panel.style.position = 'fixed';
    panel.getBoundingClientRect = () => box(170, 60, 380, 600);
    document.body.append(panel);

    hint.refresh();
    expect(note.classList.contains('is-away')).toBe(true);
    // Still there, and NOT put away for good.
    expect(note.hidden).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();

    panel.remove();
    hint.refresh();
    expect(note.classList.contains('is-away')).toBe(false);
  });

  it('leaves the note alone when a panel does not reach it', () => {
    const { hint, element } = build();
    const note = element.querySelector('[data-shell-note]');
    note.getBoundingClientRect = () => box(181, 72, 352, 139);

    const panel = document.createElement('aside');
    panel.style.position = 'fixed';
    panel.getBoundingClientRect = () => box(1000, 70, 320, 500);
    document.body.append(panel);

    hint.refresh();
    expect(note.classList.contains('is-away')).toBe(false);
  });
});

describe('the note on a phone', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query) => ({ matches: query.includes('max-width: 700px'), media: query }),
    });
  });

  it('reserves a row above the page for the note, and gives the room back when it goes', () => {
    const { hint, element } = build();
    const note = element.querySelector('[data-shell-note]');
    element.getBoundingClientRect = () => box(0, 48, 390, 740);
    note.getBoundingClientRect = () => box(13, 61, 352, 113); // bottom at 174

    hint.refresh();
    expect(document.body.classList.contains('shell-note-above')).toBe(true);
    // The note's bottom edge (174) is 126 px below the stage top (48), plus an 8 px gap.
    expect(document.documentElement.style.getPropertyValue('--shell-note-space')).toBe('134px');

    // A dialog sends the note away, so the page gets its room back.
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    hint.refresh();
    expect(note.hidden).toBe(true);
    expect(document.body.classList.contains('shell-note-above')).toBe(false);
    dialog.remove();
    hint.refresh();
    expect(document.body.classList.contains('shell-note-above')).toBe(true);
  });
});
