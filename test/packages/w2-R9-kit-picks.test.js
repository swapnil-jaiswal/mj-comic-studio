// @vitest-environment jsdom
/* global document, window -- this test runs in the jsdom environment */
/**
 * R9 (C21): every hero and place the 4-page adventure offers shows a picture of
 * what the kit will paint, and the chosen one shows a tick.
 *
 * The whole path is the child's own: the storyboard tool is set up and opened
 * through its tool button, the adventure is opened by pressing its own button,
 * and the rows are read as the dialog builds them. The picture store is a stub
 * here (the real one needs a browser's IndexedDB and is exercised in
 * e2e-mobile/w2-R9-kit-picks.spec.js); what this test holds to is the shape the
 * chip must have and the way it says it is chosen.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Editor } from '../../src/core/editor.js';
import { registry } from '../../src/core/registry.js';
import { createComic, createPage } from '../../src/format/comic.js';
import { pictureCharacter } from '../../src/packages/mychars/poses.js';
import { setup } from '../../src/packages/storyboard/index.js';

const H = (c) => c.repeat(64);

/** A comic with two picture heroes and one background on the shelf. */
function kitComic() {
  const comic = createComic('R9');
  comic.assets[H('a')] = { hash: H('a'), mime: 'image/png', width: 300, height: 600 };
  comic.assets[H('b')] = { hash: H('b'), mime: 'image/png', width: 300, height: 600 };
  comic.assets[H('s')] = {
    hash: H('s'), mime: 'image/png', width: 1600, height: 1200,
    shelf: 'background', label: 'Hill', shelvedAt: '2026-12-10T10:00:00.000Z',
  };
  comic.characters.push(
    pictureCharacter({ id: 'char_robo', name: 'Robo', hash: H('a') }),
    pictureCharacter({ id: 'char_bo', name: 'Bo', hash: H('b') }),
  );
  comic.pages = [createPage('cover', '1')];
  return comic;
}

/** A picture store that answers with the hash it was asked for, and nothing more. */
function fakeStore(asked) {
  return {
    url: (hash) => {
      asked.push(hash);
      return Promise.resolve(`blob:test/${hash}`);
    },
  };
}

/** The row whose label starts with `word`. @param {string} word */
function row(word) {
  return [...document.querySelectorAll('.storyboard-count')]
    .find((one) => (one.querySelector('.storyboard-count-label') || {}).textContent?.startsWith(word));
}

describe('the 4-page adventure: a picture and a tick on every pick (R9)', () => {
  /** @type {null | (() => void)} */
  let cleanUp = null;
  /** @type {string[]} */
  let asked = [];

  /** Open the storyboard and then the adventure, as a child does. */
  function openAdventure() {
    const editor = new Editor({ comic: kitComic(), assets: fakeStore(asked) });
    cleanUp = setup(editor);
    registry.get('storyboard').activate(editor);
    const dialog = document.querySelector('dialog.storyboard-dialog');
    const kit = [...dialog.querySelectorAll('button')]
      .find((one) => one.textContent === '📖 4-page adventure');
    expect(kit).toBeTruthy();
    kit.click();
    return dialog;
  }

  beforeEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
    window.localStorage.clear();
    asked = [];
  });

  afterEach(() => {
    if (cleanUp) cleanUp();
    cleanUp = null;
  });

  it('gives each hero and each place its own picture, its name and a tick', async () => {
    openAdventure();
    const heroes = row('🦸').querySelectorAll('.storyboard-pick');
    // The comic's own heroes first, then the ready-made ones (F5 F1).
    expect([...heroes].slice(0, 2).map((one) => one.querySelector('.storyboard-pick-name').textContent))
      .toEqual(['Robo', 'Bo']);
    expect(heroes.length).toBeGreaterThan(2);
    // Every picture hero has its picture: the very hash the kit would paint.
    const wanted = [...heroes].slice(0, 2).map((one) => one.querySelector('.storyboard-pick-picture'));
    expect(wanted.map((img) => img.getAttribute('alt'))).toEqual(['', '']);
    await Promise.resolve();
    expect(wanted.map((img) => img.getAttribute('src')))
      .toEqual([`blob:test/${H('a')}`, `blob:test/${H('b')}`]);
    expect(asked.slice(0, 2)).toEqual([H('a'), H('b')]);

    // Plain background first (no picture), then the comic's own place.
    const places = row('🏞️').querySelectorAll('.storyboard-pick');
    expect(places).toHaveLength(2);
    expect(places[0].querySelector('.storyboard-pick-name').textContent).toBe('⬜ Plain background');
    // No picture at all for a plain background.
    expect(places[0].querySelector('.storyboard-pick-picture')).toBeNull();
    const hill = places[1].querySelector('.storyboard-pick-picture');
    await Promise.resolve();
    expect(hill.getAttribute('src')).toBe(`blob:test/${H('s')}`);
    expect(places[1].querySelector('.storyboard-pick-name').textContent).toBe('Hill');
  });

  it('keeps the row\'s words exactly, and the tick out of a screen reader\'s way', () => {
    openAdventure();
    const [robo] = row('🦸').querySelectorAll('.storyboard-pick');
    // The name is the chip's own words: nothing else is readable in it.
    expect(robo.querySelector('.storyboard-pick-name').textContent).toBe('Robo');
    const tick = robo.querySelector('.storyboard-pick-tick');
    expect(tick.getAttribute('aria-hidden')).toBe('true');
    expect(tick.textContent).toBe('✓');
  });

  it('says which one is chosen in aria-pressed, and moves the tick with it', () => {
    openAdventure();
    const heroes = [...row('🦸').querySelectorAll('.storyboard-pick')].slice(0, 2);
    expect(heroes.map((one) => one.getAttribute('aria-pressed'))).toEqual(['false', 'false']);

    heroes[0].click();
    const after = [...row('🦸').querySelectorAll('.storyboard-pick')].slice(0, 2);
    expect(after.map((one) => one.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    // The rebuilt row keeps the child's place on the keyboard.
    expect(document.activeElement).toBe(after[0]);
    // The tick is on every chip and the sheet shows it on the pressed one only,
    // so the name never moves when a pick is made.
    expect(after[0].querySelector('.storyboard-pick-tick')).toBeTruthy();
    expect(after[1].querySelector('.storyboard-pick-tick')).toBeTruthy();

    after[1].click();
    expect([...row('🦸').querySelectorAll('.storyboard-pick')].slice(0, 2)
      .map((one) => one.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });

  it('still works when the picture store cannot give a picture', async () => {
    const editor = new Editor({ comic: kitComic(), assets: {
      url: () => Promise.reject(new Error('no store today')),
    } });
    cleanUp = setup(editor);
    registry.get('storyboard').activate(editor);
    [...document.querySelectorAll('button')]
      .find((one) => one.textContent === '📖 4-page adventure').click();
    await Promise.resolve();
    const [robo] = row('🦸').querySelectorAll('.storyboard-pick');
    // No picture, but the room is kept and the chip still picks.
    expect(robo.querySelector('.storyboard-pick-picture').hasAttribute('src')).toBe(false);
    robo.click();
    expect([...row('🦸').querySelectorAll('.storyboard-pick')][0].getAttribute('aria-pressed')).toBe('true');
  });
});
