// @vitest-environment jsdom
/**
 * "Pick underneath" (plan item C20): what is listed, what it is called, and
 * what picking one does.
 *
 * The list is the only way back to a thing the page will not let a child click
 * — the sticker under the sticker, the prop under the big picture, a locked
 * thing — so the three rules that matter are pinned here: only a real overlap
 * counts, the order is the pile's own (nearest the top first), and picking one
 * chooses it and touches nothing else: no move, no layer change, no undo step.
 *
 * Nothing here draws a canvas: a test page has none, so the little pictures are
 * simply absent, which is the case these rules are independent of.
 */
import { describe, expect, it } from 'vitest';
import { boxesOverlap, mountUnderneath, plainName, underThings } from '../../src/packages/objects/underneath.js';

/** A page object, with the box a test wants it to have. */
function thing(id, type, patch = {}) {
  return { id, type, x: 0, y: 0, w: 100, h: 100, rotation: 0, ...patch };
}

/** The objects of one page, back to front (the comic's own order). */
function page(objects) {
  return { id: 'p1', objects };
}

/** The bar's button and the list, wired exactly as the objects package does it. */
function mount(objects, selection, { characters = [] } = {}) {
  const editor = {
    currentPage: page(objects),
    comic: { characters },
    assets: null,
    selection: [...selection],
    select(ids) {
      this.selection = [...ids];
    },
  };
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '🔎 Pick underneath';
  document.body.append(button);
  const underneath = mountUnderneath({ editor, button });
  // The objects package's own wiring (src/packages/objects/index.js): pressing
  // the button opens and closes the list.
  button.addEventListener('click', () => underneath.toggle());
  return { editor, button, underneath };
}

describe('what counts as underneath', () => {
  it('lists the things a chosen thing really covers, nearest the top first', () => {
    const bottom = thing('a', 'sticker');
    const middle = thing('b', 'caption', { y: 20 });
    const top = thing('c', 'sticker', { y: 40 });
    expect(underThings(page([bottom, middle, top]), ['c']).map((o) => o.id)).toEqual(['b', 'a']);
  });

  it('leaves out what it does not touch, and what is above it', () => {
    const bottom = thing('a', 'sticker');
    const away = thing('b', 'sticker', { x: 400 });
    const chosen = thing('c', 'sticker', { y: 10 });
    const over = thing('d', 'sticker', { y: 10 });
    expect(underThings(page([bottom, away, chosen, over]), ['c']).map((o) => o.id)).toEqual(['a']);
  });

  it('counts the box a turned thing covers, not its upright one', () => {
    // A bar 100 wide and 10 tall, turned a quarter: it reaches down 100 units
    // and no longer lies over a thing 50 units to the right.
    const bar = thing('a', 'sticker', { x: 0, y: 0, w: 10, h: 100, rotation: 90 });
    const beside = thing('b', 'sticker', { x: 50, y: 0, w: 20, h: 20 });
    const below = thing('c', 'sticker', { x: 0, y: 50, w: 20, h: 20 });
    expect(underThings(page([beside, below, bar]), ['a']).map((o) => o.id)).toEqual([]);
    expect(boxesOverlap({ x: 0, y: 0, w: 10, h: 100 }, { x: 5, y: 30, w: 20, h: 20 })).toBe(true);
  });

  it('is offered for one chosen thing at a time, and never for a word', () => {
    const a = thing('a', 'sticker');
    const b = thing('b', 'sticker', { y: 10 });
    expect(underThings(page([a, b]), ['a', 'b'])).toEqual([]);
    const word = thing('w', 'caption', { y: 10 });
    expect(underThings(page([a, word]), ['w'])).toEqual([]);
    // ...but a word under a sticker is exactly what the list is for.
    expect(underThings(page([word, a]), ['a']).map((o) => o.id)).toEqual(['w']);
  });

  it('leaves out a panel colour, which is not a thing the child placed', () => {
    const colour = {
      id: 'pc1', type: 'drawing', locked: true, panelId: 'pn1', x: 0, y: 0, w: 100, h: 100,
      strokes: [{ fill: '#ffffff', color: '#ffffff', width: 4, points: [0, 0, 1000, 0, 1000, 1000, 0, 1000, 0, 0] }],
    };
    const chosen = thing('s', 'sticker', { y: 10 });
    expect(underThings(page([colour, chosen]), ['s'])).toEqual([]);
  });
});

describe('what a thing is called', () => {
  it('names a figure by its cast name, a sound word by its word', () => {
    const comic = { characters: [{ id: 'ch1', name: 'Mia' }] };
    expect(plainName(thing('a', 'character', { characterId: 'ch1' }), comic)).toBe('Mia');
    expect(plainName(thing('b', 'character', { characterId: 'gone' }), comic)).toBe('Character');
    expect(plainName(thing('c', 'sfx', { text: 'BANG!' }))).toBe('BANG!');
  });

  it('names a sticker after the pack item, and everything else by its kind', () => {
    expect(plainName(thing('a', 'sticker', { assetRef: 'blockworld-stickers/block-grass' }))).toBe('Block grass');
    expect(plainName(thing('b', 'sticker', { assetHash: 'abc' }))).toBe('Sticker');
    expect(plainName(thing('c', 'image'))).toBe('Picture');
    expect(plainName(thing('d', 'bubble'))).toBe('Bubble');
    expect(plainName(null)).toBe('Something');
  });

  it('keeps a long name to one short line', () => {
    const words = plainName(thing('a', 'sfx', { text: 'A very long sound word indeed' }));
    expect(words.length).toBeLessThanOrEqual(18);
    expect(words.endsWith('…')).toBe(true);
  });
});

describe('picking one', () => {
  it('is offered only while something is really underneath', () => {
    const { button, underneath } = mount([thing('a', 'sticker'), thing('b', 'image', { x: 500 })], ['a']);
    underneath.refresh();
    expect(button.hidden).toBe(true);
    underneath.setOpen(true);
    expect(underneath.isOpen()).toBe(false);
  });

  it('lists a picture slot and a name per thing, top to bottom', () => {
    const objects = [thing('a', 'image'), thing('b', 'sticker', { y: 5 }), thing('c', 'sticker', { y: 10 })];
    const { button, underneath } = mount(objects, ['c']);
    underneath.refresh();
    expect(button.hidden).toBe(false);
    button.click(); // the real path: the child presses the button
    expect(underneath.isOpen()).toBe(true);
    const rows = [...underneath.element.querySelectorAll('.objects-under-row')];
    expect(rows.map((row) => row.dataset.objectId)).toEqual(['b', 'a']);
    expect(rows.map((row) => row.textContent.trim())).toEqual(['Sticker', 'Picture']);
    // A picture slot each, decorative (the name beside it says what it is).
    for (const row of rows) {
      const picture = row.querySelector('img');
      expect(picture.alt).toBe('');
      expect(picture.classList.contains('objects-under-pic')).toBe(true);
    }
    expect(underneath.element.hidden).toBe(false);
  });

  it('chooses the thing picked, and nothing else', () => {
    const objects = [thing('a', 'sticker'), thing('b', 'image', { y: 5, locked: true })];
    const { editor, button, underneath } = mount(objects, ['b']);
    underneath.refresh();
    button.click();
    const row = underneath.element.querySelector('.objects-under-row');
    expect(row.getAttribute('aria-label')).toBe('Sticker'); // the one under is not locked
    row.click();
    expect(editor.selection).toEqual(['a']);
    expect(underneath.isOpen()).toBe(false);
    expect(underneath.element.hidden).toBe(true);
    // Nothing about the comic changed: nothing to undo, no layer touched.
    expect(objects.map((o) => [o.id, o.x, o.y])).toEqual([['a', 0, 0], ['b', 0, 5]]);
  });

  it('says out loud when the thing underneath is locked', () => {
    const objects = [thing('a', 'sticker', { locked: true }), thing('b', 'image', { y: 5 })];
    const { underneath } = mount(objects, ['b']);
    underneath.refresh();
    underneath.setOpen(true);
    expect(underneath.element.querySelector('.objects-under-row').getAttribute('aria-label')).toBe('Sticker, locked');
  });

  it('closes when the thing on top is no longer chosen', () => {
    const { editor, underneath } = mount([thing('a', 'sticker'), thing('b', 'image', { y: 5 })], ['b']);
    underneath.refresh();
    underneath.setOpen(true);
    expect(underneath.isOpen()).toBe(true);
    editor.selection = [];
    underneath.refresh();
    expect(underneath.isOpen()).toBe(false);
    expect(underneath.element.hidden).toBe(true);
  });
});
