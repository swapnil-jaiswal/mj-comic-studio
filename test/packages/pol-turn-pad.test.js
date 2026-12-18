// @vitest-environment jsdom
/* global document -- the jsdom environment, with the pack fetch stubbed below */
/**
 * The Turn pad and the bar's words (polish piece "turnpad", decision 5, 6, 7,
 * 14): one labelled pad with a "Turn" row and a "Tip" row showing their angles
 * and "Flat again"; Tip's arrows are not Forward/Backward's ⬆️ ⬇️; the flips
 * say which way they flip; and a sticker's colour bar is paint (🎨), not a
 * character (🧍).
 *
 * The rows' real layout (one line each, whole) is a browser question and lives
 * in e2e-mobile/mob-sticker-turn.spec.js; here the rule that makes it so is
 * checked on the stylesheet the package injects.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createComic, createObject, createPage } from '../../src/format/comic.js';
import { Editor } from '../../src/core/editor.js';
import { setup } from '../../src/packages/objects/index.js';
import { turnWords } from '../../src/packages/objects/turns.js';
import { setup as setupCharacters } from '../../src/packages/characters/index.js';
import { setupDock } from '../../src/ui/dock.js';
import SHADED from '../../public/packs/shaded-stickers/pack.json';

/** The real shaded sticker pack, so findItem() sees a recolourable item. */

/** @type {(() => void)[]} */
const running = [];

afterEach(() => {
  while (running.length) running.pop()();
  document.body.innerHTML = '';
});

/**
 * The objects bar on a page holding `objects`.
 * @param {object[]} objects
 */
function make(objects) {
  const comic = createComic('Test');
  const page = createPage('story', '2');
  page.objects.push(...objects);
  comic.pages.push(page);
  const editor = new Editor({ comic });
  editor.setCurrentPage(page.id);
  running.push(setup(editor));
  return { editor, page };
}

/** A sticker on the page. */
function sticker(props = {}) {
  return createObject('sticker', { assetRef: 'blocky-basic/star', x: 100, y: 100, w: 200, h: 200, ...props });
}

/** The bar button whose words include `label`. */
function button(label) {
  return [...document.querySelectorAll('.objects-bar > .objects-button')]
    .find((el) => el.textContent.includes(label));
}

/** One button of the Turn pad. */
function turnButton(key, direction) {
  return document.querySelector(`#objects-turn [data-turn="${key}"][data-direction="${direction}"]`);
}

/** The pad's rows, top to bottom. */
function rows() {
  return [...document.querySelectorAll('#objects-turn .objects-turn-row')];
}

/** The angle a row shows: 'turnY' or 'tipX'. */
function angle(key) {
  return document.querySelector(`#objects-turn .objects-turn-angle[data-angle="${key}"]`).textContent;
}

describe('the Turn pad', () => {
  it('is one labelled row per axis, then the way back to normal', () => {
    const obj = sticker();
    const { editor } = make([obj]);
    editor.select([obj.id]);
    button('🔄 Turn').click();

    const all = rows();
    expect(all).toHaveLength(3);
    expect(all.map((row) => row.dataset.row || row.textContent.trim())).toEqual(['turnY', 'tipX', '↩️ Back to normal']);
    // The words on the pad: a row says which way it moves the sticker.
    expect(all[0].querySelector('.objects-turn-label').textContent).toBe('Turn left / right');
    expect(all[1].querySelector('.objects-turn-label').textContent).toBe('Tip up / down');
    expect(all[2].textContent.trim()).toBe('↩️ Back to normal');
  });

  it('says how far each row is turned in words, and moves it a step at a time', () => {
    const obj = sticker();
    const { editor, page } = make([obj]);
    editor.select([obj.id]);
    button('🔄 Turn').click();
    expect(angle('turnY')).toBe('straight');
    expect(angle('tipX')).toBe('straight');
    // The number of degrees is not lost: the angle keeps it in its title.
    expect(document.querySelector('#objects-turn .objects-turn-angle[data-angle="turnY"]').title).toBe('0°');

    // B1: one press is 30 degrees, so a sticker's stops are 30 then 60.
    turnButton('turnY', 1).click();
    expect(page.objects[0].turnY).toBe(30);
    expect(angle('turnY')).toBe('a bit');
    turnButton('turnY', 1).click();
    expect(page.objects[0].turnY).toBe(60);
    expect(angle('turnY')).toBe('side-on');
    expect(document.querySelector('#objects-turn .objects-turn-angle[data-angle="turnY"]').title).toBe('60°');

    turnButton('tipX', -1).click();
    expect(page.objects[0].tipX).toBe(-30);
    expect(angle('tipX')).toBe('a bit');

    [...document.querySelectorAll('#objects-turn .objects-button')].find((b) => b.textContent === '↩️ Back to normal').click();
    expect(angle('turnY')).toBe('straight');
    expect(angle('tipX')).toBe('straight');
  });

  it('says "–" when the chosen stickers are turned differently', () => {
    const one = sticker({ turnY: 15 });
    const two = sticker({ turnY: 30, x: 400 });
    const { editor } = make([one, two]);
    editor.select([one.id, two.id]);
    button('🔄 Turn').click();
    expect(angle('turnY')).toBe('–');
    expect(angle('tipX')).toBe('straight');
  });

  it('has a word for every step, and a number behind it', () => {
    // The pad's own words, at the stops a sticker and a character can reach:
    // 0, 30, 45 (a character's limit), 60 (a sticker's limit).
    expect([0, 30, 45, 60].map(turnWords)).toEqual(['straight', 'a bit', 'a lot', 'side-on']);
    expect([-30, -45, -60].map(turnWords)).toEqual(['a bit', 'a lot', 'side-on']);
    // A turn saved before this round (a 15° one) still reads as a small turn.
    expect(turnWords(15)).toBe('a bit');
    const obj = sticker();
    const { editor } = make([obj]);
    editor.select([obj.id]);
    button('🔄 Turn').click();
    // The button says the number of degrees a press moves it.
    expect(turnButton('turnY', 1).getAttribute('aria-label')).toBe('Turn it to the right, a 30° step');
  });

  it('is compact: the six everyday buttons pair up, no heading, Move last', () => {
    const obj = sticker();
    const { editor } = make([obj]);
    editor.select([obj.id]);
    const bar = document.querySelector('.objects-bar');
    const kids = [...bar.children];
    // A-decision (a): Copy | Lock, Layer up | Layer down, Snap | Delete, and no
    // "Layers" heading anywhere on the bar (so Lock and Snap read as buttons of
    // their own and the panel keeps the height it had on main).
    const buttons = kids.filter((kid) => kid.classList.contains('objects-button'));
    expect(buttons.slice(0, 6).map((b) => b.textContent)).toEqual([
      '📄 Copy', '🔒 Lock', '⬆️ Layer up', '⬇️ Layer down', '🧲 Snap', '🗑️ Delete sticker',
    ]);
    expect(bar.querySelector('.objects-bar-label')).toBeNull();
    expect(bar.textContent).not.toContain('Layers');
    // A sticker's own buttons come after them, and the pad is the very next
    // thing after the button that opens it.
    const turn = button('🔄 Turn');
    expect(kids[kids.indexOf(turn) + 1]).toBe(document.getElementById('objects-turn'));
    // C20 puts 🔎 Pick underneath after a sticker's own buttons and before the
    // Move block, where it is hidden unless something really is underneath.
    expect(buttons.slice(6).map((b) => b.textContent)).toEqual([
      '↔️ Flip', '↕️ Upside-down', '🔄 Turn', '➕ Bigger', '➖ Smaller', '🔎 Pick underneath',
    ]);
    expect(kids[kids.length - 1].classList.contains('objects-move-block')).toBe(true);
    // The layer buttons keep the words a protected laptop test presses.
    expect(button('⬆️ Layer up').getAttribute('aria-label')).toBe('⬆️ Forward: one layer up');
    expect(button('⬇️ Layer down').getAttribute('aria-label')).toBe('⬇️ Backward: one layer down');
  });

  it('tips with arrows that are not Forward and Backward, and uses the row’s words', () => {
    const obj = sticker();
    const { editor } = make([obj]);
    editor.select([obj.id]);
    button('🔄 Turn').click();

    // ⬆️ and ⬇️ are one layer up and down on this bar: a child who learns
    // them there must not get a tip instead.
    const bar = [...document.querySelectorAll('.objects-bar > .objects-button')].map((b) => b.textContent);
    expect(bar).toContain('⬆️ Layer up');
    expect(bar).toContain('⬇️ Layer down');
    for (const direction of [-1, 1]) {
      const tipped = turnButton('tipX', direction);
      expect(tipped.textContent).not.toBe('⬆️');
      expect(tipped.textContent).not.toBe('⬇️');
    }
    // A11: the row says "Tip up / down" and its buttons say the same thing
    // ("Tip it up" / "Tip it down"), for a sticker and for a character.
    expect(rows()[1].querySelector('.objects-turn-label').textContent).toBe('Tip up / down');
    expect(turnButton('tipX', -1).getAttribute('aria-label')).toBe('Tip it up, a 30° step');
    expect(turnButton('tipX', 1).getAttribute('aria-label')).toBe('Tip it down, a 30° step');
    // Turning keeps the plain left and right arrows.
    expect(turnButton('turnY', -1).textContent).toBe('⬅️');
    expect(turnButton('turnY', 1).textContent).toBe('➡️');
  });

  it('gives each row its own whole line, and the pad a full-width row in the dock grid', () => {
    const obj = sticker();
    const { editor } = make([obj]);
    editor.select([obj.id]);
    const style = document.getElementById('objects-styles').textContent;
    // A row is a flex line of its own at 100% of the pad, so the label, the two
    // buttons and the angle can never be split across two lines.
    expect(style).toContain('.objects-turn-row {\n  display: flex;\n  flex: 1 1 100%;');
    // The dock lays the bar out as a two-column grid: the pad takes the width.
    expect(style).toContain('.dock-panel.objects-bar > .objects-turn { grid-column: 1 / -1; }');
    // Every control is still a finger target.
    expect(style).toContain('.objects-turn .objects-button { min-width: 44px; }');
  });
});

describe('the bar’s flip buttons', () => {
  it('are short enough for their button, and keep the old opening words', () => {
    const obj = sticker();
    const { editor } = make([obj]);
    editor.select([obj.id]);
    // U4: the words on the button are short; the long ones are still spoken.
    expect(button('↔️ Flip').textContent).toBe('↔️ Flip');
    expect(button('↔️ Flip').getAttribute('aria-label')).toBe('↔️ Flip sideways');
    expect(button('↕️ Upside-down').textContent).toBe('↕️ Upside-down');
    expect(button('↕️ Upside-down').getAttribute('aria-label')).toBe('↕️ Flip upside-down');
    expect(button('📄 Copy').getAttribute('aria-label')).toBe('📄 Make a copy');
  });
});

describe('B1: one press of Turn or Tip is 30 degrees', () => {
  /** The object bar on a page holding one placed character, with its cast entry. */
  function makeCharacter() {
    const comic = createComic('Test');
    const page = createPage('story', '2');
    const object = {
      id: 'obj_char', type: 'character', characterId: 'char_jj',
      x: 100, y: 100, w: 300, h: 600, expression: 'happy',
    };
    page.objects.push(object);
    comic.pages.push(page);
    comic.characters.push({ id: 'char_jj', name: 'JJ', style: 'blocky' });
    const editor = new Editor({ comic });
    editor.setCurrentPage(page.id);
    running.push(setup(editor));
    return { editor, page, object };
  }

  it('walks a character 0 → 30 → 45 and back the same way', () => {
    const { editor, page, object } = makeCharacter();
    editor.select([object.id]);
    button('🔄 Turn').click();
    const turnY = () => page.objects[0].turnY;
    // Flat: absent, so an untouched character saves exactly as before.
    expect(turnY()).toBeUndefined();
    expect(angle('turnY')).toBe('straight');

    turnButton('turnY', 1).click();
    expect(turnY()).toBe(30);
    expect(angle('turnY')).toBe('a bit');
    turnButton('turnY', 1).click();
    // 30 + 30 clamps to the character's own 45 degree limit.
    expect(turnY()).toBe(45);
    expect(angle('turnY')).toBe('a lot');
    // At the limit the arrow closes, so no press can push a character past 45.
    expect(turnButton('turnY', 1).disabled).toBe(true);

    // Back the same way: 45 → 30 → flat.
    turnButton('turnY', -1).click();
    expect(turnY()).toBe(30);
    expect(angle('turnY')).toBe('a bit');
    turnButton('turnY', -1).click();
    expect(turnY()).toBeUndefined();
    expect(angle('turnY')).toBe('straight');
  });

  it('tips a character in the same 30 degree steps', () => {
    const { editor, page, object } = makeCharacter();
    editor.select([object.id]);
    button('🔄 Turn').click();
    turnButton('tipX', 1).click();
    expect(page.objects[0].tipX).toBe(30);
    expect(angle('tipX')).toBe('a bit');
    turnButton('tipX', 1).click();
    expect(page.objects[0].tipX).toBe(45);
    expect(angle('tipX')).toBe('a lot');
  });
});

describe('the colour bar’s heading', () => {
  /** Answer the pack fetch from the real pack on disk. */
  function stubPacks() {
    /** @type {typeof fetch} */
    const stub = async (url) => {
      if (String(url).endsWith('shaded-stickers/pack.json')) {
        return { ok: true, json: async () => SHADED };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    };
    const before = globalThis.fetch;
    globalThis.fetch = stub;
    return () => { globalThis.fetch = before; };
  }

  it('is paint for a recolourable sticker, and stays a character for expressions', async () => {
    const stopFetch = stubPacks();
    running.push(stopFetch);
    const comic = createComic('Test', 'tall');
    const page = comic.pages[0];
    page.layout = '4';
    const art = createObject('sticker', { assetRef: 'shaded-stickers/shaded-cat', x: 100, y: 100, w: 200, h: 200 });
    page.objects.push(art);
    page.objects.push({
      id: 'char-1', type: 'character', characterId: 'char_jj', x: 400, y: 300, w: 300, h: 600, expression: 'happy',
    });
    comic.characters.push({ id: 'char_jj', name: 'JJ', style: 'blocky' });
    const editor = new Editor({ comic });
    const dock = setupDock(editor);
    running.push(dock.destroy);
    running.push(setupCharacters(editor));

    editor.select([art.id]);
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    const head = () => dock.element.querySelector('.dock-section[data-section="character"] .dock-section-head');
    expect(head().textContent).toContain('🎨 Sticker colour');
    expect(head().textContent).not.toContain('🧍');
    // Its swatches are still there, one per colour, 44 px each.
    expect(document.querySelectorAll('.characters-pop .characters-tint')).toHaveLength(8);

    editor.select(['char-1']);
    expect(head().textContent).toContain('🧍 Expression');
  });
});
