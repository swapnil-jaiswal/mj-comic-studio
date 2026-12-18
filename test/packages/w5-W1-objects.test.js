// @vitest-environment jsdom
/* global document -- this test runs in the jsdom environment */
/**
 * Wave 5, piece W1: the "This thing" panel (src/packages/objects).
 *
 *  C2: ➕ Bigger and ➖ Smaller also work for a character and for a picture set
 *      as Character or Object (never a Background): a character and a picture
 *      scale about their bottom middle, so the feet stay on the same line; the
 *      sticker's step, panel stop and smallest side are reused; flips and turns
 *      are kept; one press is one Undo; and the pair sits on one row.
 *  F9: the layer buttons read "⬆️ Forward" and "⬇️ Backward" (one step each,
 *      never "To front / to back"), each on one line, while the long spoken
 *      name protected laptop tests press stays as the aria-label.
 *
 * The bar is the real setup() on a real Editor with the real undo stack.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createComic, createObject, createPage } from '../../src/format/comic.js';
import { Editor } from '../../src/core/editor.js';
import { setup } from '../../src/packages/objects/index.js';
import { canSize, isBackgroundPicture, sizePatch } from '../../src/packages/objects/ops.js';

/** @type {(() => void)[]} */
const running = [];

afterEach(() => {
  while (running.length) running.pop()();
  document.body.innerHTML = '';
});

const HASH = 'a'.repeat(64);
const PANEL = { id: 'pn_top', x: 40, y: 40, w: 1160, h: 822 };

/** The objects bar on a page with one saved panel holding `objects`. */
function make(objects, panel = PANEL) {
  const comic = createComic('Test');
  const page = createPage('story', '2');
  page.panels = [{ ...panel }];
  page.objects.push(...objects);
  comic.pages.push(page);
  comic.assets[HASH] = { hash: HASH, mime: 'image/png', width: 240, height: 400 };
  comic.characters.push({ id: 'char_jj', name: 'JJ', style: 'blocky' });
  const editor = new Editor({ comic });
  editor.setCurrentPage(page.id);
  running.push(setup(editor));
  return { editor, page };
}

/** A character on the page, its feet at y + h = 600 and its middle at x = 420. */
function character(props = {}) {
  return {
    id: 'obj_char', type: 'character', characterId: 'char_jj', expression: 'happy',
    x: 300, y: 200, w: 240, h: 400, ...props,
  };
}

/** A picture placed as an Object: inside the panel, resting on y + h = 440. */
function picture(props = {}) {
  return createObject('image', { assetHash: HASH, x: 300, y: 200, w: 240, h: 240, ...props });
}

/** A picture painted over the whole panel: a Background. */
function background() {
  const { x, y, w, h } = PANEL;
  return createObject('image', { assetHash: HASH, x, y, w, h });
}

/** The bar button whose words include `label`. */
function button(label) {
  return [...document.querySelectorAll('.objects-bar > .objects-button')]
    .find((el) => el.textContent.includes(label));
}

function press(label) {
  const el = button(label);
  if (!el) throw new Error(`no bar button "${label}"`);
  el.click();
}

/** The box of the object with this id. */
function boxOf(page, id) {
  const { x, y, w, h } = page.objects.find((o) => o.id === id);
  return { x, y, w, h };
}

describe('F9: Forward and Backward', () => {
  it('reads ⬆️ Forward and ⬇️ Backward, and keeps the old spoken words', () => {
    const obj = character();
    const { editor } = make([obj]);
    editor.select([obj.id]);
    const forward = button('⬆️ Forward');
    const backward = button('⬇️ Backward');
    expect(forward).toBeTruthy();
    expect(backward).toBeTruthy();
    expect(forward.textContent).toBe('⬆️ Forward');
    expect(backward.textContent).toBe('⬇️ Backward');
    expect(forward.getAttribute('aria-label')).toBe('⬆️ Forward: one layer up');
    expect(backward.getAttribute('aria-label')).toBe('⬇️ Backward: one layer down');
    expect(forward.title).toBe('⬆️ Forward: one layer up');
    expect(button('Layer up')).toBeUndefined();
    expect(button('Layer down')).toBeUndefined();
  });

  it('moves exactly one layer a press, and one Undo takes it back', () => {
    const one = createObject('bubble', { text: 'one', x: 100, y: 100, w: 200, h: 100 });
    const two = createObject('bubble', { text: 'two', x: 100, y: 300, w: 200, h: 100 });
    const three = createObject('bubble', { text: 'three', x: 100, y: 500, w: 200, h: 100 });
    const { editor, page } = make([one, two, three]);
    const order = () => page.objects.map((o) => o.id);
    editor.select([one.id]);
    press('⬆️ Forward');
    expect(order()).toEqual([two.id, one.id, three.id]);
    press('⬆️ Forward');
    expect(order()).toEqual([two.id, three.id, one.id]);
    press('⬇️ Backward');
    expect(order()).toEqual([two.id, one.id, three.id]);
    editor.stack.undo();
    expect(order()).toEqual([two.id, three.id, one.id]);
  });
});

describe('C2: Bigger and Smaller for characters and pictures', () => {
  it('shows the pair for a character and for a picture set as Object, not for a Background or a word', () => {
    const char = character();
    const pic = picture();
    const bg = background();
    const bubble = createObject('bubble', { text: 'Hi!', x: 100, y: 100, w: 300, h: 160 });
    const { editor } = make([char, pic, bg, bubble]);

    editor.select([bubble.id]);
    expect(button('➕ Bigger').hidden).toBe(true);
    expect(button('➖ Smaller').hidden).toBe(true);

    editor.select([char.id]);
    expect(button('➕ Bigger').hidden).toBe(false);
    expect(button('➖ Smaller').hidden).toBe(false);
    expect(button('➕ Bigger').getAttribute('aria-label')).toBe('Make the character bigger');
    expect(button('➖ Smaller').getAttribute('aria-label')).toBe('Make the character smaller');

    editor.select([pic.id]);
    expect(button('➕ Bigger').hidden).toBe(false);
    expect(button('➖ Smaller').hidden).toBe(false);
    expect(button('➕ Bigger').getAttribute('aria-label')).toBe('Make the picture bigger');

    editor.select([bg.id]);
    expect(isBackgroundPicture(bg, [PANEL])).toBe(true);
    expect(canSize(bg, [PANEL])).toBe(false);
    expect(button('➕ Bigger').hidden).toBe(true);
    expect(button('➖ Smaller').hidden).toBe(true);
  });

  it('grows a character about its bottom middle, so its feet stay on the same line', () => {
    const obj = character();
    const { editor, page } = make([obj]);
    editor.select([obj.id]);
    press('➕ Bigger');
    // 240x400 at (300, 200): feet at 600, middle at 420.
    expect(boxOf(page, obj.id)).toEqual({ x: 270, y: 100, w: 300, h: 500 });
    expect(boxOf(page, obj.id).y + boxOf(page, obj.id).h).toBe(600);
    expect(boxOf(page, obj.id).x + boxOf(page, obj.id).w / 2).toBe(420);
  });

  it('shrinks a character about its bottom middle too', () => {
    const obj = character();
    const { editor, page } = make([obj]);
    editor.select([obj.id]);
    press('➖ Smaller');
    // 240x400 * 0.8 = 192x320, feet still at 600, middle at 420.
    expect(boxOf(page, obj.id)).toEqual({ x: 324, y: 280, w: 192, h: 320 });
    expect(boxOf(page, obj.id).y + boxOf(page, obj.id).h).toBe(600);
  });

  it('grows and shrinks a picture about its bottom middle', () => {
    const pic = picture();
    const { editor, page } = make([pic]);
    editor.select([pic.id]);
    press('➕ Bigger');
    expect(boxOf(page, pic.id)).toEqual({ x: 270, y: 140, w: 300, h: 300 });
    expect(boxOf(page, pic.id).y + boxOf(page, pic.id).h).toBe(440);
    press('➖ Smaller');
    expect(boxOf(page, pic.id)).toEqual({ x: 300, y: 200, w: 240, h: 240 });
  });

  it('keeps a character’s flips and turns, and changes only the box', () => {
    const obj = character({ flipX: true, flipY: true, turnY: 30, tipX: -15 });
    const { editor, page } = make([obj]);
    editor.select([obj.id]);
    press('➕ Bigger');
    const now = page.objects[0];
    expect(now.flipX).toBe(true);
    expect(now.flipY).toBe(true);
    expect(now.turnY).toBe(30);
    expect(now.tipX).toBe(-15);
    // Upside-down: the visual feet are at the top of the box, so that is the
    // point that stays on the same line while the box grows downward.
    expect([now.x, now.y, now.w, now.h]).toEqual([270, 200, 300, 500]);
  });

  it('is one Undo per press for a character and a picture', () => {
    const obj = character();
    const { editor, page } = make([obj]);
    editor.select([obj.id]);
    press('➕ Bigger');
    press('➕ Bigger');
    // The second step reaches the panel's top edge (40) and stops there.
    expect(boxOf(page, obj.id).w).toBe(336);
    expect(boxOf(page, obj.id).y).toBe(40);
    expect(boxOf(page, obj.id).y + boxOf(page, obj.id).h).toBe(600);
    editor.stack.undo();
    expect(boxOf(page, obj.id).w).toBe(300);
    editor.stack.undo();
    expect(boxOf(page, obj.id)).toEqual({ x: 300, y: 200, w: 240, h: 400 });
    expect(editor.stack.canUndo).toBe(false);
  });

  it('stops a character at its panel’s top edge and keeps its feet where they were', () => {
    // Feet at 500, panel top at 40: room for 1.15 of a step, not 1.25.
    const obj = character({ y: 100, h: 400 });
    const { editor, page } = make([obj]);
    editor.select([obj.id]);
    press('➕ Bigger');
    const now = boxOf(page, obj.id);
    expect(now.y).toBe(40);
    expect(now.y + now.h).toBe(500);
    expect(now.y).toBeGreaterThanOrEqual(PANEL.y);
    expect(now.x).toBeGreaterThanOrEqual(PANEL.x);
    expect(now.x + now.w).toBeLessThanOrEqual(PANEL.x + PANEL.w);
  });

  it('closes Smaller at the smallest side, as a sticker does', () => {
    const obj = character({ x: 400, y: 300, w: 40, h: 300 });
    const { editor } = make([obj]);
    editor.select([obj.id]);
    expect(button('➖ Smaller').disabled).toBe(true);
    expect(button('➕ Bigger').disabled).toBe(false);
  });

  it('leaves a locked character alone and opens no undo step for it', () => {
    const obj = character({ locked: true });
    const { editor, page } = make([obj]);
    editor.select([obj.id]);
    expect(button('➕ Bigger').disabled).toBe(true);
    expect(button('➖ Smaller').disabled).toBe(true);
    press('➕ Bigger');
    expect(boxOf(page, obj.id)).toEqual({ x: 300, y: 200, w: 240, h: 400 });
    expect(editor.stack.canUndo).toBe(false);
  });

  it('puts Bigger and Smaller right beside each other on one row, with Turn on its own line', () => {
    const obj = character();
    const { editor } = make([obj]);
    editor.select([obj.id]);
    const buttons = [...document.querySelectorAll('.objects-bar > .objects-button')];
    const bigger = buttons.indexOf(button('➕ Bigger'));
    const smaller = buttons.indexOf(button('➖ Smaller'));
    expect(smaller).toBe(bigger + 1);
    expect(button('🔄 Turn').classList.contains('objects-full-row')).toBe(true);
    expect(button('↔️ Flip').classList.contains('objects-full-row')).toBe(false);
    // The pair's spoken name is one line too (no wrap needed in the tests).
    expect(button('↕️ Upside-down').textContent).toBe('↕️ Upside-down');
  });

  it('gives Flip the whole line for a picture, which has no Turn, so the pair stays a pair', () => {
    const pic = picture();
    const { editor } = make([pic]);
    editor.select([pic.id]);
    expect(button('↕️ Upside-down').hidden).toBe(true);
    expect(button('🔄 Turn').hidden).toBe(true);
    expect(button('↔️ Flip').hidden).toBe(false);
    expect(button('↔️ Flip').classList.contains('objects-full-row')).toBe(true);
    expect(button('🔄 Turn').classList.contains('objects-full-row')).toBe(false);
    const buttons = [...document.querySelectorAll('.objects-bar > .objects-button')];
    expect(buttons.indexOf(button('➖ Smaller'))).toBe(buttons.indexOf(button('➕ Bigger')) + 1);
  });

  it('is offered for a picture on a page whose panels come from the layout', () => {
    const comic = createComic('Test');
    const page = createPage('story', '2');
    const pic = createObject('image', { assetHash: HASH, x: 300, y: 200, w: 240, h: 240 });
    page.objects.push(pic);
    comic.pages.push(page);
    comic.assets[HASH] = { hash: HASH, mime: 'image/png', width: 240, height: 240 };
    const editor = new Editor({ comic });
    editor.setCurrentPage(page.id);
    running.push(setup(editor));
    editor.select([pic.id]);
    expect(button('➕ Bigger').hidden).toBe(false);
  });
});

describe('C2: the numbers for characters and pictures', () => {
  it('grows a character from its feet, by the sticker step and limits', () => {
    const char = character();
    const patch = sizePatch(char, 1, [PANEL]);
    expect(patch).toEqual({ x: 270, y: 100, w: 300, h: 500 });
    expect(patch.y + patch.h).toBe(char.y + char.h);
  });

  it('never sends a background picture through sizePatch', () => {
    const bg = background();
    expect(sizePatch(bg, 1, [PANEL])).toBeNull();
    expect(sizePatch(bg, -1, [PANEL])).toBeNull();
  });

  it('leaves words and drawings alone', () => {
    for (const type of ['bubble', 'caption', 'sfx', 'drawing', 'flipbook']) {
      const object = { ...character(), type };
      expect(sizePatch(object, 1, [PANEL])).toBeNull();
      expect(sizePatch(object, -1, [PANEL])).toBeNull();
    }
  });
});
