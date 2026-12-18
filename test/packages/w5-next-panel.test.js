// @vitest-environment jsdom
/**
 * W5 / C24 + N2: at the last panel, "➡️ Go on to page N" when the next page
 * already exists with a free panel; the copy stands in that page's first free
 * panel, one undo step, and nothing there is removed or covered. On the last
 * page (or when the next page has no free panel) the first answer is still
 * "➕ Add a page". The question and both answers are stacked, each one line.
 */
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '../../src/core/editor.js';
import { LIMITS, createComic, createObject, createPage } from '../../src/format/comic.js';
import {
  copyToPageAfter, firstFreeFrame, freeFrames, goOnToPageLabel, pageAfter,
} from '../../src/packages/mychars/nextPanel.js';
import { setup } from '../../src/packages/mychars/index.js';

const H = (c) => c.repeat(64);
const PANELS_1 = [
  { id: 'a1', x: 30, y: 30, w: 1180, h: 500 },
  { id: 'a2', x: 30, y: 560, w: 1180, h: 500 },
];
const PANELS_2 = [
  { id: 'b1', x: 30, y: 30, w: 1180, h: 500 },
  { id: 'b2', x: 30, y: 560, w: 1180, h: 500 },
];
const HERO = { x: 400, y: 610, w: 200, h: 400 };

/** Two story pages: page 1 with the hero in its last panel, page 2 with two panels. */
function twoPages() {
  const comic = createComic('w5 next panel');
  const first = comic.pages[0];
  first.panels = PANELS_1.map((p) => ({ ...p }));
  const second = createPage('story', '2');
  second.id = 'page_two';
  second.panels = PANELS_2.map((p) => ({ ...p }));
  comic.pages.push(second);
  comic.assets[H('a')] = { hash: H('a'), mime: 'image/png', width: 300, height: 600 };
  comic.characters.push({
    id: 'char_robo', name: 'Robo', style: 'picture', parts: {}, colors: {},
    poses: [{ name: 'standing', hash: H('a') }],
  });
  const hero = createObject('character', {
    id: 'obj_hero', characterId: 'char_robo', expression: 'standing',
    ...HERO, panelId: 'a2',
  });
  first.objects = [hero];
  return { comic, first, second, hero };
}

const heroOnSecond = (comic, second, panelId = 'b1') => {
  const other = createObject('character', {
    id: 'obj_other', characterId: 'char_robo', expression: 'standing',
    x: 200, y: panelId === 'b2' ? 660 : 100, w: 200, h: 300, panelId,
  });
  second.objects.push(other);
  return other;
};

afterEach(() => {
  document.body.textContent = '';
});

describe('pageAfter and firstFreeFrame', () => {
  it('names the page after this one, 1 first, and nothing on the last page', () => {
    const { comic, first, second } = twoPages();
    expect(pageAfter(comic, first)).toEqual({ page: second, number: 2 });
    expect(pageAfter(comic, second)).toBeNull();
  });

  it('skips a panel any object lies over and keeps reading order', () => {
    const { comic, second } = twoPages();
    expect(freeFrames(comic, second).map((f) => f.id)).toEqual(['b1', 'b2']);
    heroOnSecond(comic, second, 'b1');
    expect(freeFrames(comic, second).map((f) => f.id)).toEqual(['b2']);
    expect(firstFreeFrame(comic, second).id).toBe('b2');
  });

  it('counts a turned object by the box it really covers', () => {
    const { comic, second } = twoPages();
    // Turned right round with its x/y at the far corner: the box is in b2,
    // even though panelId still says b1 (a stale id from a drag).
    second.objects.push(createObject('image', {
      assetHash: H('a'), x: 1000, y: 1020, w: 200, h: 200, rotation: 180, panelId: 'b1',
    }));
    expect(freeFrames(comic, second).map((f) => f.id)).toEqual(['b1']);
  });

  it('counts a bubble tail that hangs into the next panel as covering it', () => {
    const { comic, second } = twoPages();
    // Hero's bubble has its body in b1 and its tail tip dragged down into b2:
    // the tail is part of the bubble, so b2 is not free to put a copy in.
    second.objects.push(createObject('bubble', {
      id: 'obj_tail', x: 300, y: 100, w: 240, h: 180, panelId: 'b1',
      style: 'speech', text: 'Hi!', tail: { x: 120, y: 600 },
    }));
    expect(freeFrames(comic, second)).toEqual([]);
    expect(firstFreeFrame(comic, second)).toBeNull();
  });

  it('leaves the next panel free when the tail stays inside its own panel', () => {
    const { comic, second } = twoPages();
    second.objects.push(createObject('bubble', {
      id: 'obj_tail', x: 300, y: 100, w: 240, h: 180, panelId: 'b1',
      style: 'speech', text: 'Hi!', tail: { x: 120, y: 160 },
    }));
    expect(freeFrames(comic, second).map((f) => f.id)).toEqual(['b2']);
  });

  it('has no free panel when a full-page background covers them all', () => {
    const { comic, second } = twoPages();
    second.objects.push(createObject('image', {
      assetHash: H('a'), x: 0, y: 0, w: 1240, h: 1754,
    }));
    expect(firstFreeFrame(comic, second)).toBeNull();
  });

  it('uses the layout frames of a page that only has a layout', () => {
    const { comic } = twoPages();
    const fresh = createPage('story', '1');
    expect(firstFreeFrame(comic, fresh)).toMatchObject({ id: null });
  });
});

describe('copyToPageAfter', () => {
  it('puts the copy in the first free panel of the next page, one undo step', () => {
    const { comic, first, second, hero } = twoPages();
    const occupied = heroOnSecond(comic, second, 'b1');
    const editor = new Editor({ comic });
    editor.setCurrentPage(first.id);
    editor.select([hero.id]);
    const steps = editor.stack.done.length;

    const result = copyToPageAfter(editor, hero.id);

    expect(result.number).toBe(2);
    expect(result.page.id).toBe(second.id);
    const copy = result.object;
    expect(copy.id).not.toBe(hero.id);
    expect(copy.characterId).toBe(hero.characterId);
    expect(copy.panelId).toBe('b2');
    // Fitted inside the free panel: nothing there is covered or removed.
    expect(copy.x).toBeGreaterThanOrEqual(PANELS_2[1].x);
    expect(copy.y).toBeGreaterThanOrEqual(PANELS_2[1].y);
    expect(copy.x + copy.w).toBeLessThanOrEqual(PANELS_2[1].x + PANELS_2[1].w);
    expect(copy.y + copy.h).toBeLessThanOrEqual(PANELS_2[1].y + PANELS_2[1].h);
    // The thing already on page 2 is still there, untouched.
    expect(second.objects.map((o) => o.id)).toEqual([occupied.id, copy.id]);
    expect(occupied).toMatchObject({ x: 200, y: 100, w: 200, h: 300 });
    // One step, the child is on page 2 with the copy selected.
    expect(editor.stack.done).toHaveLength(steps + 1);
    expect(editor.stack.done[editor.stack.done.length - 1].label).toBe('next panel');
    expect(editor.currentPageId).toBe(second.id);
    expect(editor.selection).toEqual([copy.id]);

    editor.stack.undo();
    expect(second.objects.map((o) => o.id)).toEqual([occupied.id]);
    expect(first.objects.map((o) => o.id)).toEqual([hero.id]);
    // Undo also takes the child back to the page the copy came from, and
    // redo shows page 2 with the copy again.
    expect(editor.currentPageId).toBe(first.id);
    editor.stack.redo();
    expect(editor.currentPageId).toBe(second.id);
    expect(second.objects.map((o) => o.id)).toEqual([occupied.id, copy.id]);
  });

  it('refuses when the next page has no free panel, and when there is no next page', () => {
    const { comic, first, second, hero } = twoPages();
    heroOnSecond(comic, second, 'b1');
    heroOnSecond(comic, second, 'b2');
    const editor = new Editor({ comic });
    editor.setCurrentPage(first.id);
    const steps = editor.stack.done.length;
    expect(() => copyToPageAfter(editor, hero.id)).toThrow(/Page 2 has no empty panel now\. Nothing was added\./);
    expect(editor.stack.done).toHaveLength(steps);

    second.objects = [];
    editor.setCurrentPage(second.id);
    expect(() => copyToPageAfter(editor, hero.id)).toThrow(/not on this page/);
    const last = editor.currentPage;
    const hero2 = heroOnSecond(comic, second, 'b1');
    expect(() => copyToPageAfter(editor, hero2.id)).toThrow(/no next page/);
    expect(last.id).toBe(second.id);
  });
});

describe('the last-panel question at the bar', () => {
  const bars = () => [...document.querySelectorAll('.mychars-bar')];
  const inBar = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent === text);
  const press = (key) => document.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );

  function setUp() {
    const { comic, first, second, hero } = twoPages();
    const editor = new Editor({ comic });
    editor.setCurrentPage(first.id);
    const off = setup(editor);
    editor.select([hero.id]);
    return { comic, first, second, hero, editor, off };
  }

  it('offers "➡️ Go on to page 2" and puts the copy there in one undo step', () => {
    const { second, editor, off } = setUp();
    press(']');
    expect(document.body.textContent).toContain('That was the last panel on this page.');
    const go = inBar(goOnToPageLabel(2));
    expect(go).toBeTruthy();
    expect(inBar('➕ Add a page')).toBeUndefined();
    expect(inBar('Stay here')).toBeTruthy();
    const buttons = [...document.querySelectorAll('.mychars-ask-answers button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['➡️ Go on to page 2', 'Stay here']);
    // Structure (N2): the question line, then an answers box holding one
    // .mychars-btn per child, so each answer is its own line. The stacked,
    // full-width layout is measured in the browser (e2e-mobile/w5-next-panel.spec.js;
    // jsdom has no boxes to measure).
    const ask = document.querySelector('.mychars-ask');
    expect(ask).not.toBeNull();
    const answers = ask.querySelector('.mychars-ask-answers');
    expect(answers).not.toBeNull();
    expect([...answers.children]).toEqual(buttons);
    expect(buttons.every((btn) => btn.classList.contains('mychars-btn'))).toBe(true);
    expect([...ask.children].map((el) => el.className)).toEqual(['mychars-note', 'mychars-ask-answers']);

    const steps = editor.stack.done.length;
    go.click();
    expect(editor.currentPageId).toBe(second.id);
    expect(second.objects).toHaveLength(1);
    expect(editor.selection).toEqual([second.objects[0].id]);
    expect(editor.stack.done).toHaveLength(steps + 1);
    expect(document.body.textContent).not.toContain('That was the last panel on this page.');
    off();
  });

  it('says so and adds nothing when "Go on to page 2" is pressed after page 2 filled up', () => {
    const { comic, first, second, editor, off } = setUp();
    press(']');
    const go = inBar(goOnToPageLabel(2));
    expect(go).toBeTruthy();
    // Page 2 fills up behind the open question, before the row is drawn again,
    // so the button still says "Go on to page 2" at the moment it is pressed.
    heroOnSecond(comic, second, 'b1');
    heroOnSecond(comic, second, 'b2');
    const steps = editor.stack.done.length;

    go.click();

    expect(comic.pages).toHaveLength(2);
    expect(second.objects).toHaveLength(2);
    expect(editor.currentPageId).toBe(first.id);
    expect(editor.stack.done).toHaveLength(steps);
    expect(document.body.textContent).toContain('Page 2 has no empty panel now. Nothing was added.');
    off();
  });

  it('keeps "➕ Add a page" on the last page and when the next page is full', () => {
    const { comic, first, second, off } = setUp();
    // The page after is full: the first answer falls back to Add a page, and
    // pressing it adds a new page (not into the full one).
    heroOnSecond(comic, second, 'b1');
    heroOnSecond(comic, second, 'b2');
    press(']');
    expect(inBar('➕ Add a page')).toBeTruthy();
    expect(inBar('➡️ Go on to page 2')).toBeUndefined();
    inBar('➕ Add a page').click();
    expect(comic.pages).toHaveLength(3);
    off();

    const alone = createComic('alone');
    alone.pages[0].panels = [{ id: 'only', x: 30, y: 30, w: 1180, h: 500 }];
    alone.assets[H('a')] = { hash: H('a'), mime: 'image/png', width: 300, height: 600 };
    alone.characters.push({
      id: 'char_robo', name: 'Robo', style: 'picture', parts: {}, colors: {},
      poses: [{ name: 'standing', hash: H('a') }],
    });
    const solo = createObject('character', {
      id: 'obj_solo', characterId: 'char_robo', expression: 'standing', ...HERO, panelId: 'only',
    });
    alone.pages[0].objects = [solo];
    const soloEditor = new Editor({ comic: alone });
    const soloOff = setup(soloEditor);
    soloEditor.select([solo.id]);
    press(']');
    expect(inBar('➕ Add a page')).toBeTruthy();
    expect(inBar('➡️ Go on to page 2')).toBeUndefined();
    expect(bars()).toHaveLength(1);
    soloOff();
    expect(first.id).not.toBe(second.id);
  });

  it('says why and adds nothing when the last page is at the page limit', () => {
    const { comic, editor, off } = setUp();
    // Give the last page the hero and fill the comic to its limit after it.
    const last = comic.pages[comic.pages.length - 1];
    last.panels = [{ id: 'z', x: 30, y: 30, w: 1180, h: 500 }];
    const heroLast = createObject('character', {
      id: 'obj_z', characterId: 'char_robo', expression: 'standing', ...HERO, panelId: 'z',
    });
    last.objects = [heroLast];
    while (comic.pages.length < LIMITS.maxPages) comic.pages.unshift(createPage('story', '1'));
    editor.setCurrentPage(last.id);
    editor.select([heroLast.id]);
    press(']');
    inBar('➕ Add a page').click();
    expect(comic.pages).toHaveLength(LIMITS.maxPages);
    expect(document.body.textContent).toContain(`up to ${LIMITS.maxPages} pages`);
    expect(editor.currentPageId).toBe(last.id);
    off();
  });
});
