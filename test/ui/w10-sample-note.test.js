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
    panel.className = 'dock';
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
    panel.className = 'panels-colour-popover';
    panel.style.position = 'fixed';
    panel.getBoundingClientRect = () => box(1000, 70, 320, 500);
    document.body.append(panel);

    hint.refresh();
    expect(note.classList.contains('is-away')).toBe(false);
  });

  it('does not step aside for the message line (#status) or a tiny floating thing', () => {
    const { hint, element } = build();
    const note = element.querySelector('[data-shell-note]');
    note.getBoundingClientRect = () => box(181, 72, 352, 139);

    // The app's own message line, fixed over the note's corner.
    const status = document.getElementById('status') || document.createElement('div');
    status.id = 'status';
    status.className = 'status';
    status.style.position = 'fixed';
    status.getBoundingClientRect = () => box(170, 60, 380, 60);
    if (!status.isConnected) document.body.append(status);
    hint.refresh();
    expect(note.classList.contains('is-away'), 'the message line is not a tool panel').toBe(false);

    // A tiny floating badge, even with a known panel class.
    const tiny = document.createElement('div');
    tiny.className = 'dock';
    tiny.style.position = 'fixed';
    tiny.getBoundingClientRect = () => box(180, 70, 30, 30);
    document.body.append(tiny);
    hint.refresh();
    expect(note.classList.contains('is-away'), 'a tiny floating thing is not a panel').toBe(false);

    // An unlisted floating layer is not a tool panel either.
    const other = document.createElement('div');
    other.style.position = 'fixed';
    other.getBoundingClientRect = () => box(170, 60, 380, 600);
    document.body.append(other);
    hint.refresh();
    expect(note.classList.contains('is-away'), 'only the known tool panels count').toBe(false);
  });

  it('moves focus off the hidden note button: to the tool panel that opened, or the stage', () => {
    const stage = document.createElement('main');
    stage.id = 'stage';
    document.body.append(stage);

    const { hint, element } = build();
    const note = element.querySelector('[data-shell-note]');
    note.getBoundingClientRect = () => box(181, 72, 352, 139);

    // A tool panel with a button of its own.
    const panel = document.createElement('div');
    panel.className = 'panels-colour-popover';
    panel.style.position = 'fixed';
    panel.getBoundingClientRect = () => box(170, 60, 380, 600);
    const inPanel = document.createElement('button');
    inPanel.type = 'button';
    inPanel.textContent = 'Sky and ground';
    panel.append(inPanel);
    document.body.append(panel);

    const start = note.querySelector('[data-shell-note-start]');
    start.focus();
    expect(document.activeElement).toBe(start);
    hint.refresh();
    expect(note.classList.contains('is-away')).toBe(true);
    expect(document.activeElement, 'focus lands on the tool that opened').toBe(inPanel);

    // A panel with nothing to focus: focus goes to the stage instead.
    panel.remove();
    const bare = document.createElement('div');
    bare.className = 'dock';
    bare.style.position = 'fixed';
    bare.getBoundingClientRect = () => box(170, 60, 380, 600);
    document.body.append(bare);
    // Focus the note's button again (its class is already is-away here).
    note.classList.remove('is-away');
    start.focus();
    hint.refresh();
    expect(note.classList.contains('is-away')).toBe(true);
    expect(document.activeElement, 'no control in the panel: focus goes to the stage').toBe(stage);
  });

  it('checks at most once per frame when the page mutates (DeepSeek LOW)', async () => {
    const frames = [];
    const saved = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => { frames.push(cb); return frames.length; };
    try {
      const { hint, element } = build();
      const note = element.querySelector('[data-shell-note]');
      note.getBoundingClientRect = () => box(181, 72, 352, 139);

      // A burst of mutations: a panel added, its class and style changed.
      const panel = document.createElement('div');
      panel.className = 'dock';
      panel.style.position = 'fixed';
      panel.getBoundingClientRect = () => box(170, 60, 380, 600);
      document.body.append(panel);
      panel.classList.add('is-open');
      panel.style.left = '20px';
      await Promise.resolve();
      await Promise.resolve();
      expect(frames.length, 'one check is queued for the frame').toBe(1);
      expect(note.classList.contains('is-away'), 'not checked until the frame runs').toBe(false);
      frames[0]();
      expect(note.classList.contains('is-away'), 'the frame check hides the note').toBe(true);
      hint.refresh();
    } finally {
      if (saved) globalThis.requestAnimationFrame = saved;
      else delete globalThis.requestAnimationFrame;
    }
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

  it('gives the page its row back while the note steps aside behind a tool panel', () => {
    const { hint, element } = build();
    const note = element.querySelector('[data-shell-note]');
    element.getBoundingClientRect = () => box(0, 48, 390, 740);
    note.getBoundingClientRect = () => box(13, 61, 352, 113);

    const panel = document.createElement('div');
    panel.className = 'dock';
    panel.style.position = 'fixed';
    panel.getBoundingClientRect = () => box(0, 50, 390, 300);
    document.body.append(panel);

    hint.refresh();
    expect(note.classList.contains('is-away')).toBe(true);
    // While the note is away the page has its row back: a phone held sideways
    // needs every pixel of height for the page (e2e-mobile mob-shell 844x390).
    expect(document.body.classList.contains('shell-note-above')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--shell-note-space')).toBe('');

    panel.remove();
    hint.refresh();
    expect(note.classList.contains('is-away')).toBe(false);
    expect(document.body.classList.contains('shell-note-above')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--shell-note-space')).toBe('134px');
  });
});
