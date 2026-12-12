// @vitest-environment jsdom
/**
 * The blue line round the panel the next thing goes into (plan C7).
 *
 * Two halves: which panel the line names (the pure part, checked against the
 * same helpers a background picture and a caption use), and the painting (a
 * fake top-layer context, because jsdom has no canvas to paint on).
 *
 * The painting half checks the promise the plan makes: the line is only ever
 * drawn on Fabric's top layer - never on the page's own canvas, which is what a
 * thumbnail, an export and Read my comic are made from - and it is gone while a
 * drawing tool owns the page.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createComic, createObject } from '../src/format/comic.js';
import { targetFrame } from '../src/core/placeInPanel.js';
import { forgetPanels, rememberedPanel } from '../src/packages/images/paste.js';
import { OUTLINE_COLOUR, OUTLINE_WIDTH, PanelOutline, drawingNow, noteTap, outlineFrame, screenBox } from '../src/canvas/panelOutline.js';

/** A comic whose one page has two real panels, side by side. */
function twoPanels() {
  const comic = createComic('Line', 'tall');
  const page = comic.pages[0];
  page.panels = [
    { id: 'panel_a', x: 40, y: 40, w: 500, h: 600 },
    { id: 'panel_b', x: 570, y: 40, w: 500, h: 600 },
  ];
  return { comic, page };
}

/** A page whose panels come from its layout only, so they carry no id. */
function layoutOnly() {
  const comic = createComic('Line', 'tall');
  const page = comic.pages[0];
  page.panels = [];
  page.layout = '1';
  return { comic, page };
}

/** A fake Fabric canvas: one recorder for the page, one for the top layer. */
function fakeCanvas({ zoom = 1 } = {}) {
  const calls = { top: [], page: [] };
  const recorder = (name, list) => ({
    name,
    save() { list.push([name, 'save']); },
    restore() { list.push([name, 'restore']); },
    setTransform(...args) { list.push([name, 'setTransform', ...args]); },
    beginPath() { list.push([name, 'beginPath']); },
    rect(...args) { list.push([name, 'rect', ...args]); },
    stroke() { list.push([name, 'stroke']); },
    clearRect(...args) { list.push([name, 'clearRect', ...args]); },
    fillRect(...args) { list.push([name, 'fillRect', ...args]); },
    strokeStyle: '',
    lineWidth: 0,
    lineJoin: '',
  });
  const canvas = {
    calls,
    viewportTransform: [zoom, 0, 0, zoom, 0, 0],
    contextTop: recorder('top', calls.top),
    contextContainer: recorder('page', calls.page),
    listeners: {},
    on(name, fn) { (this.listeners[name] ||= []).push(fn); },
    off(name, fn) { this.listeners[name] = (this.listeners[name] || []).filter((f) => f !== fn); },
    fire(name, value) { for (const fn of this.listeners[name] || []) fn(value); },
    getZoom() { return this.viewportTransform[0]; },
    getRetinaScaling() { return 1; },
  };
  return canvas;
}

/** Every drawing or erase the top layer has seen, in order. */
function topMarks(canvas) {
  return canvas.calls.top.filter((c) => c[1] === 'rect' || c[1] === 'clearRect' || c[1] === 'stroke');
}

describe('which panel the line goes round', () => {
  beforeEach(() => forgetPanels());

  it('is the panel of the chosen thing', () => {
    const { comic, page } = twoPanels();
    const inB = createObject('caption', { x: 600, y: 100, w: 200, h: 100, panelId: 'panel_b' });
    const frame = outlineFrame(comic, page, { selected: [inB] });
    expect(frame).toEqual({ id: 'panel_b', x: 570, y: 40, w: 500, h: 600 });
  });

  it('finds the panel a chosen thing stands in, even with no panelId', () => {
    const { comic, page } = twoPanels();
    const loose = createObject('drawing', { x: 600, y: 200, w: 100, h: 100, panelId: null });
    const frame = outlineFrame(comic, page, { selected: [loose] });
    expect(frame.id).toBe('panel_b');
  });

  it('names the same panel a background or a new caption would go into', () => {
    const { comic, page } = twoPanels();
    const inB = createObject('image', { x: 600, y: 200, w: 200, h: 200, panelId: 'panel_b' });
    // What the picture code asks for a background pasted with that one chosen:
    const placed = targetFrame(comic, page, { selected: [inB], rememberedId: null });
    expect(outlineFrame(comic, page, { selected: [inB] })).toEqual(placed);
  });

  it('is the panel last tapped when nothing is chosen', () => {
    const { comic, page } = twoPanels();
    expect(outlineFrame(comic, page, { point: { x: 600, y: 300 } }).id).toBe('panel_b');
    expect(outlineFrame(comic, page, { point: { x: 100, y: 300 } }).id).toBe('panel_a');
  });

  it('is the panel remembered for this page', () => {
    const { comic, page } = twoPanels();
    // noteTap is what writes the memory; a remembered id alone names a panel.
    expect(outlineFrame(comic, page, { rememberedId: 'panel_a' }).id).toBe('panel_a');
  });

  it('is nothing when nothing is chosen, tapped or remembered', () => {
    const { comic, page } = twoPanels();
    expect(outlineFrame(comic, page, {})).toBeNull();
    expect(outlineFrame(comic, page, { point: null, rememberedId: null })).toBeNull();
  });

  it('uses the frames a page draws from its own layout when it has no saved panels', () => {
    const { comic, page } = layoutOnly();
    const frame = outlineFrame(comic, page, { point: { x: 300, y: 300 } });
    expect(frame).not.toBeNull();
    expect(frame.id).toBeNull();
  });

  it('does not point at a panel for a tap in the margin', () => {
    const { comic, page } = twoPanels();
    expect(outlineFrame(comic, page, { point: { x: 5, y: 5 } })).toBeNull();
  });
});

describe('a tap on a panel', () => {
  beforeEach(() => forgetPanels());

  it('remembers it for the pictures pasted afterwards', () => {
    const { comic, page } = twoPanels();
    const editor = { comic, currentPage: page, currentPageId: page.id };
    expect(noteTap(editor, { x: 600, y: 300 })).toEqual({ x: 600, y: 300 });
    expect(rememberedPanel(page.id)).toBe('panel_b');
  });

  it('remembers nothing for a tap in the margin', () => {
    const { comic, page } = twoPanels();
    const editor = { comic, currentPage: page, currentPageId: page.id };
    expect(noteTap(editor, { x: 2, y: 2 })).toBeNull();
    expect(rememberedPanel(page.id)).toBeNull();
  });

  it('keeps the point of a tap on a frame that comes from the layout', () => {
    const { comic, page } = layoutOnly();
    const editor = { comic, currentPage: page, currentPageId: page.id };
    const tapped = noteTap(editor, { x: 200, y: 300 });
    expect(tapped).toEqual({ x: 200, y: 300 });
    // There is no panel id to remember, and the layout is not changed.
    expect(rememberedPanel(page.id)).toBeNull();
    expect(page.panels).toEqual([]);
  });

  it('says nothing for a point that is not a number', () => {
    const { comic, page } = twoPanels();
    const editor = { comic, currentPage: page, currentPageId: page.id };
    expect(noteTap(editor, null)).toBeNull();
    expect(noteTap(editor, { x: 'left', y: 2 })).toBeNull();
  });
});

describe('the line on the top layer', () => {
  it('is drawn in the selection blue, round the panel, in screen pixels', () => {
    const canvas = fakeCanvas({ zoom: 2 });
    const outline = new PanelOutline(canvas, () => ({ id: 'panel_a', x: 40, y: 40, w: 500, h: 600 }));
    outline.paint();
    const rect = canvas.calls.top.find((c) => c[1] === 'rect');
    expect(rect).toEqual(['top', 'rect', 80, 80, 1000, 1200]);
    const stroke = canvas.calls.top.find((c) => c[1] === 'stroke');
    expect(stroke).toEqual(['top', 'stroke']);
    expect(outline.drawn).toEqual({ x: 80, y: 80, w: 1000, h: 1200 });
    // The colour and thickness are the app's own, and nothing new was invented.
    expect(OUTLINE_COLOUR).toBe('#2f6fdf');
    expect(OUTLINE_WIDTH).toBeGreaterThan(0);
    // Not one mark on the page's own canvas: that is what a thumbnail, an
    // export and Read my comic are made from.
    expect(canvas.calls.page).toEqual([]);
  });

  it('settles setTransform back, so Fabric is left as it was', () => {
    const canvas = fakeCanvas();
    const outline = new PanelOutline(canvas, () => ({ id: null, x: 0, y: 0, w: 100, h: 100 }));
    outline.paint();
    expect(canvas.calls.top[0]).toEqual(['top', 'save']);
    expect(canvas.calls.top.at(-1)).toEqual(['top', 'restore']);
  });

  it('paints itself after the page is painted, whatever the context handed in', () => {
    const canvas = fakeCanvas();
    const outline = new PanelOutline(canvas, () => ({ id: null, x: 10, y: 10, w: 100, h: 100 }));
    // The page itself was painted (a lower canvas render, or a thumbnail's own
    // throwaway canvas): the line goes on the top layer, never on that one.
    canvas.fire('after:render', { ctx: canvas.contextContainer });
    expect(canvas.calls.page).toEqual([]);
    expect(canvas.calls.top.some((c) => c[1] === 'rect')).toBe(true);
    expect(outline.drawn).not.toBeNull();
  });

  it('takes its old line away before drawing the new one', () => {
    const canvas = fakeCanvas();
    let frame = { id: 'panel_a', x: 40, y: 40, w: 100, h: 100 };
    const outline = new PanelOutline(canvas, () => frame);
    outline.paint();
    expect(outline.drawn).toEqual({ x: 40, y: 40, w: 100, h: 100 });
    frame = { id: 'panel_b', x: 300, y: 40, w: 100, h: 100 };
    outline.refresh();
    const cleared = canvas.calls.top.filter((c) => c[1] === 'clearRect');
    expect(cleared).toHaveLength(1);
    expect(cleared[0][2]).toBeLessThanOrEqual(40);
    expect(outline.drawn).toEqual({ x: 300, y: 40, w: 100, h: 100 });
  });

  it('knows Fabric wiped the top layer for a marquee, and paints again', () => {
    const canvas = fakeCanvas();
    const outline = new PanelOutline(canvas, () => ({ id: null, x: 10, y: 10, w: 100, h: 100 }));
    outline.paint();
    expect(outline.drawn).not.toBeNull();
    const before = canvas.calls.top.length;
    // Fabric cleared the top layer itself and drew a marquee on it.
    canvas.fire('after:render', { ctx: canvas.contextTop });
    expect(outline.drawn).not.toBeNull();
    // Nothing was rubbed out: the layer was already empty, so only the line
    // was painted again.
    const since = canvas.calls.top.slice(before);
    expect(since.some((c) => c[1] === 'clearRect')).toBe(false);
    expect(since.some((c) => c[1] === 'rect')).toBe(true);
  });

  it('is gone while a drawing tool owns the page, and comes back after', () => {
    const canvas = fakeCanvas();
    let drawing = false;
    const outline = new PanelOutline(canvas, () => ({ id: null, x: 10, y: 10, w: 100, h: 100 }), () => drawing);
    outline.paint();
    expect(outline.drawn).not.toBeNull();
    drawing = true;
    outline.refresh();
    expect(outline.drawn).toBeNull();
    // One mark: the erase. Nothing is painted over the paper while drawing.
    expect(topMarks(canvas).at(-1)).toEqual(['top', 'clearRect', 10 - OUTLINE_WIDTH, 10 - OUTLINE_WIDTH, 100 + OUTLINE_WIDTH * 2, 100 + OUTLINE_WIDTH * 2]);
    drawing = false;
    canvas.fire('after:render', { ctx: canvas.contextTop });
    expect(outline.drawn).not.toBeNull();
  });

  it('draws nothing when it names no panel', () => {
    const canvas = fakeCanvas();
    const outline = new PanelOutline(canvas, () => null);
    canvas.fire('after:render', { ctx: canvas.contextTop });
    expect(topMarks(canvas)).toEqual([]);
    expect(outline.drawn).toBeNull();
  });

  it('reads the drawing flag the drawing package sets', () => {
    document.body.className = '';
    expect(drawingNow()).toBe(false);
    document.body.classList.add('drawing-on');
    expect(drawingNow()).toBe(true);
    document.body.classList.remove('drawing-on');
    expect(drawingNow()).toBe(false);
  });
});

describe('the box on screen', () => {
  it('follows the zoom', () => {
    const canvas = { viewportTransform: [1.5, 0, 0, 1.5, -20, 30] };
    expect(screenBox({ x: 100, y: 200, w: 40, h: 60 }, canvas)).toEqual({ x: 130, y: 330, w: 60, h: 90 });
  });

  it('is nothing when the panel has no area', () => {
    expect(screenBox({ x: 0, y: 0, w: 0, h: 10 }, { viewportTransform: [1, 0, 0, 1, 0, 0] })).toBeNull();
  });
});
