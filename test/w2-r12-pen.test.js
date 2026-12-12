// @vitest-environment jsdom
/**
 * Wave 2 R12, item C13 (the pen name) and the byline it draws.
 *
 * The name is saved in the comic and nowhere else: it is the words of one
 * caption on page 1, a gold ribbon banner reading "By Ada", marked with
 * `byline: true` so it can be found again. Every way of changing it - typing,
 * retyping, clearing - is one Undo step, and a name that is cleared takes the
 * caption away, which is why an empty name shows nothing at all.
 */
import { describe, it, expect } from 'vitest';
import { Editor } from '../src/core/editor.js';
import {
  FANCY_LOOK_IDS, createComic, createObject, createPage, validateComic,
} from '../src/format/comic.js';
import {
  BYLINE_PREFIX, PEN_HINT, PEN_MAX, bylineObject, bylineTextOf, cleanPen,
  coverFrame, findByline, penHook, penNameOf, setPenName,
} from '../src/packages/captions/fancy/pen.js';
import { duplicatePage } from '../src/core/pageCopy.js';
import { duplicateObject, pasteObjects } from '../src/packages/objects/ops.js';
import { coverTitleObjects } from '../src/packages/captions/fancy/cover.js';

/** An editor on a comic, with nothing to draw on. */
function editorOn(comic) {
  const editor = new Editor({ comic });
  editor.view = {
    canvas: null,
    pageToScreen: (p) => p,
    screenToPage: (p) => p,
    requestRender() {},
  };
  return editor;
}

/** A plain page 1 with no saved panels (its layout's own panels are used). */
function comicOnPageOne() {
  const comic = createComic('Space Cats');
  return { comic, page: comic.pages[0] };
}

describe('the name itself', () => {
  it('is one trimmed line, without a "By" the byline writes itself', () => {
    expect(cleanPen('  Ada  ')).toBe('Ada');
    expect(cleanPen('Ada\r\nLovelace')).toBe('Ada Lovelace');
    expect(cleanPen('By Ada')).toBe('Ada');
    expect(cleanPen('by: Ada')).toBe('Ada');
    expect(cleanPen(42)).toBe('');
    expect(cleanPen(null)).toBe('');
    expect(cleanPen('   ')).toBe('');
  });

  it('never gets longer than the limit', () => {
    expect(cleanPen('x'.repeat(PEN_MAX + 30)).length).toBe(PEN_MAX);
    expect(bylineTextOf('x'.repeat(PEN_MAX + 30))).toBe(`${BYLINE_PREFIX}${'x'.repeat(PEN_MAX)}`);
  });

  it('an empty name draws nothing', () => {
    expect(bylineTextOf('')).toBe('');
    expect(bylineTextOf('   ')).toBe('');
  });

  it('the hint says what a pen name is for, in the child\'s own words', () => {
    expect(PEN_HINT).toBe('Use a pen name, not your real name.');
  });
});

describe('the byline caption', () => {
  it('is a gold ribbon title across the bottom of the cover panel', () => {
    const frame = { x: 20, y: 40, w: 1000, h: 700 };
    const byline = bylineObject('Ada', frame);
    expect(byline.type).toBe('caption');
    expect(byline.text).toBe('By Ada');
    expect(byline.byline).toBe(true);
    expect(byline.fancy.look).toBe('ribbon');
    expect(FANCY_LOOK_IDS).toContain(byline.fancy.look);
    // Inside the panel, on the bottom edge, and centred.
    expect(byline.x).toBeGreaterThanOrEqual(frame.x);
    expect(byline.x + byline.w).toBeLessThanOrEqual(frame.x + frame.w);
    expect(byline.y + byline.h).toBeLessThanOrEqual(frame.y + frame.h);
    expect(byline.y).toBeGreaterThan(frame.y + frame.h / 2);
    expect(byline.x + byline.w / 2).toBeCloseTo(frame.x + frame.w / 2, 0);
  });

  it('sits above words already at the bottom of the cover, never on them', () => {
    const frame = { x: 20, y: 40, w: 1000, h: 1500 };
    const low = { type: 'caption', x: 100, y: 1350, w: 800, h: 160 };
    const byline = bylineObject('Ada', frame, [low]);
    expect(byline.y + byline.h).toBeLessThanOrEqual(low.y);
    expect(byline.y).toBeGreaterThan(frame.y + frame.h / 2);
    // Words filling the whole bottom half: the banner stays at the bottom.
    const tall = { type: 'caption', x: 100, y: 700, w: 800, h: 800 };
    expect(bylineObject('Ada', frame, [tall]).y).toBe(bylineObject('Ada', frame).y);
  });

  it('never covers the hero title the cover puts at the top', () => {
    const frame = { x: 20, y: 40, w: 1000, h: 700 };
    const [hero, ribbon] = coverTitleObjects({ title: 'Space Cats' }, {}, frame);
    const byline = bylineObject('Ada', frame);
    const lowestTitle = Math.max(hero.y + hero.h, ribbon.y + ribbon.h);
    expect(byline.y).toBeGreaterThan(lowestTitle);
  });

  it('the comic it makes passes the format check', () => {
    const { comic, page } = comicOnPageOne();
    const editor = editorOn(comic);
    setPenName(editor, 'Ada');
    const check = validateComic(comic);
    expect(check.errors).toEqual([]);
    expect(check.ok).toBe(true);
    expect(findByline(page)).not.toBe(null);
  });
});

describe('setting the pen name', () => {
  it('starts empty and is never guessed', () => {
    const { comic } = comicOnPageOne();
    expect(penNameOf(comic)).toBe('');
    expect(findByline(comic.pages[0])).toBe(null);
  });

  it('adds the byline to page 1 in one Undo step', () => {
    const { comic, page } = comicOnPageOne();
    const editor = editorOn(comic);
    expect(setPenName(editor, 'Ada')).toBe(true);
    expect(penNameOf(comic)).toBe('Ada');
    const byline = findByline(page);
    expect(byline.text).toBe('By Ada');

    editor.stack.undo();
    expect(findByline(page)).toBe(null);
    expect(penNameOf(comic)).toBe('');

    editor.stack.redo();
    expect(penNameOf(comic)).toBe('Ada');
  });

  it('retypes the same byline rather than adding a second one', () => {
    const { comic, page } = comicOnPageOne();
    const editor = editorOn(comic);
    setPenName(editor, 'Ada');
    const id = findByline(page).id;
    setPenName(editor, 'Ada L');
    const bylines = page.objects.filter((o) => o.byline === true);
    expect(bylines.length).toBe(1);
    expect(bylines[0].id).toBe(id);
    expect(bylines[0].text).toBe('By Ada L');

    // The retype is its own step, so one Ctrl+Z gives the first name back.
    editor.stack.undo();
    expect(penNameOf(comic)).toBe('Ada');
    editor.stack.redo();
    expect(penNameOf(comic)).toBe('Ada L');
  });

  it('a cleared name takes the byline away: nothing is shown', () => {
    const { comic, page } = comicOnPageOne();
    const editor = editorOn(comic);
    setPenName(editor, 'Ada');
    expect(setPenName(editor, '')).toBe(true);
    expect(findByline(page)).toBe(null);
    expect(penNameOf(comic)).toBe('');
    // And it comes back with one Ctrl+Z.
    editor.stack.undo();
    expect(penNameOf(comic)).toBe('Ada');
  });

  it('writing the same name again writes nothing at all', () => {
    const { comic } = comicOnPageOne();
    const editor = editorOn(comic);
    setPenName(editor, 'Ada');
    const steps = editor.stack.done.length;
    expect(setPenName(editor, '  Ada ')).toBe(false);
    expect(editor.stack.done.length).toBe(steps);
  });

  it('keeps the page\'s own things where they are', () => {
    const { comic, page } = comicOnPageOne();
    const caption = createObject('caption', { x: 100, y: 200, w: 300, h: 80, text: 'Later…' });
    page.objects.push(caption);
    const before = JSON.stringify(page.objects[0]);
    const editor = editorOn(comic);
    setPenName(editor, 'Ada');
    expect(JSON.stringify(page.objects[0])).toBe(before);
    expect(page.objects[0]).toBe(caption);
  });

  it('the hook the panel uses reads and writes the same name', () => {
    const { comic } = comicOnPageOne();
    const editor = editorOn(comic);
    const pen = penHook(editor);
    expect(pen.name()).toBe('');
    pen.change('Ada');
    expect(pen.name()).toBe('Ada');
    pen.change('');
    expect(pen.name()).toBe('');
  });

  it('the hook never signs another comic that was opened meanwhile', () => {
    const { comic } = comicOnPageOne();
    const editor = editorOn(comic);
    const pen = penHook(editor);
    const other = createComic('Other');
    editor.loadComic(other);
    expect(pen.change('Ada')).toBe(false);
    expect(penNameOf(other)).toBe('');
    expect(penNameOf(comic)).toBe('');
  });

  it('a page with saved panels signs on its first panel in reading order', () => {
    const comic = createComic('Space Cats');
    const page = createPage('story', '2');
    page.panels = [
      { id: 'p2', x: 600, y: 500, w: 600, h: 900 },
      { id: 'p1', x: 40, y: 40, w: 600, h: 400 },
    ];
    comic.pages.push(page);
    const frame = coverFrame(comic, page);
    expect(frame).toEqual({ x: 40, y: 40, w: 600, h: 400 });
  });
});

describe('the cover title with a pen name', () => {
  it('makes the byline too, in the same set of objects', () => {
    const { comic, page } = comicOnPageOne();
    const editor = editorOn(comic);
    setPenName(editor, 'Ada');
    const frame = { x: 20, y: 40, w: 1000, h: 700 };
    // A page 1 that has the name in the comic but no byline yet (a comic whose
    // cover is made after the name was typed on another page).
    const bare = createPage('cover', 'splash');
    const made = coverTitleObjects(comic, bare, frame);
    expect(made.length).toBe(3);
    expect(made[2].byline).toBe(true);
    expect(made[2].text).toBe('By Ada');
    // ... and the page that already carries one gets no second.
    expect(coverTitleObjects(comic, page, frame).length).toBe(2);
  });

  it('never makes a second byline for a page that has one', () => {
    const { comic, page } = comicOnPageOne();
    const editor = editorOn(comic);
    setPenName(editor, 'Ada');
    const made = coverTitleObjects(comic, page, { x: 20, y: 40, w: 1000, h: 700 });
    expect(made.length).toBe(2);
  });

  it('makes no byline at all for a comic with no pen name', () => {
    const { comic, page } = comicOnPageOne();
    expect(coverTitleObjects(comic, page, { x: 20, y: 40, w: 1000, h: 700 }).length).toBe(2);
  });
});

describe('a copy of the byline', () => {
  it('is plain words: a copied banner or page is not signed', () => {
    const { comic, page } = comicOnPageOne();
    setPenName(editorOn(comic), 'Ada');
    const byline = findByline(page);
    expect(byline).not.toBeNull();
    const copies = [duplicateObject(byline), ...pasteObjects([byline], page.id)];
    for (const copy of copies) {
      expect(copy.text).toBe('By Ada');
      expect(copy.byline).toBeUndefined();
    }
    expect(findByline(duplicatePage(page))).toBeNull();
    expect(penNameOf(comic)).toBe('Ada');
  });
});
