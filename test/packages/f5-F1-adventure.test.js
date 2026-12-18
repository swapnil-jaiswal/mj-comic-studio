/**
 * F5 piece F1: the 4-page adventure is never a dead end.
 *
 * A ready-made character (a drawn figure, not a picture character) can be the
 * hero: it is drawn in every panel, in the Character tool's own size and on the
 * panel's floor, and a plain background paints no backgrounds at all.
 */
import { describe, it, expect } from 'vitest';
import { createComic, createPage } from '../../src/format/comic.js';
import { effectivePanels } from '../../src/packages/panels/effective.js';
import { readingOrder } from '../../src/packages/publish/panelOrder.js';
import {
  kitArt, kitHeroOf, readyMadeHeroes,
} from '../../src/packages/storyboard/kit.js';

const LAYOUTS = ['1', '3', '3', '2'];
const PANEL_COUNTS = [1, 3, 3, 2];
const H = (c) => c.repeat(64);

/** A comic with no picture characters and no background shelf at all. */
function bareComic() {
  const comic = createComic('Empty');
  comic.pages = LAYOUTS.map((layout, i) => createPage(i === 0 ? 'cover' : 'story', layout));
  return comic;
}

// A block-world figure leaves 2 % of its box empty below its feet, so its box
// reaches that far past the panel's floor while the figure stands on it.
const inside = (o, f) => o.x >= f.x - 0.5 && o.y >= f.y - 0.5
  && o.x + o.w <= f.x + f.w + 0.5 && o.y + o.h <= f.y + f.h + o.h * 0.025;

describe('ready-made heroes', () => {
  it('offers the blocky starters and the block-world characters the Character drawer shows', () => {
    const ready = readyMadeHeroes();
    const names = ready.map((one) => one.name);
    expect(names).toContain('Max');
    expect(names).toContain('Leo');
    expect(names).toContain('Tavi');
    for (const one of ready) {
      expect(typeof one.id).toBe('string');
      expect(one.character && one.character.style).toBeTruthy();
      expect(one.character.style).not.toBe('picture');
    }
  });

  it('draws a ready-made hero already in the comic: no picture, its own style', () => {
    const comic = bareComic();
    const jj = readyMadeHeroes().find((one) => one.name === 'Max').character;
    comic.characters.push(JSON.parse(JSON.stringify(jj)));
    const hero = kitHeroOf(comic, jj.id);
    expect(hero).not.toBeNull();
    expect(hero.picture).toBeNull();
    expect(hero.style).toBe('blocky');
  });

  it('is null for a character the comic does not have', () => {
    expect(kitHeroOf(bareComic(), 'char_missing')).toBeNull();
  });
});

describe('kitArt with a drawn hero and a plain background', () => {
  function artWith(name) {
    const comic = bareComic();
    const starter = readyMadeHeroes().find((one) => one.name === name).character;
    comic.characters.push(JSON.parse(JSON.stringify(starter)));
    return { comic, heroId: starter.id, art: kitArt(comic, comic.pages, { heroId: starter.id, settingHash: '' }) };
  }

  for (const name of ['Max', 'Tavi']) {
    it(`puts ${name} in every panel, inside it and on its floor, in the Character tool's box`, () => {
      const { comic, heroId, art } = artWith(name);
      comic.pages.forEach((page, i) => {
        const frames = effectivePanels(comic, page);
        const order = readingOrder(frames).map((at) => frames[at]);
        const heroes = art[i].filter((o) => o.type === 'character' && o.characterId === heroId);
        expect(heroes).toHaveLength(PANEL_COUNTS[i]);
        expect(art[i].some((o) => o.type === 'image')).toBe(false);
        order.forEach((frame, at) => {
          const inIt = heroes.filter((h) => inside(h, frame));
          expect(inIt).toHaveLength(1);
          const hero = inIt[0];
          expect(hero.expression).toBe('happy');
          // Feet near the panel floor (block-world leaves 2 % below its feet).
          const floor = frame.y + frame.h;
          expect(floor - (hero.y + hero.h)).toBeLessThanOrEqual(frame.h * 0.06 + 1);
          // As tall as the Character tool would stand a figure in this panel:
          // 85 % of the panel height, except the grown third hero of a
          // 3-panel page (the kit's own 1.15x nearer-to-camera rule, still
          // inside the panel); never wider than 90 %.
          const cap = order.length >= 3 && at === 2 ? frame.h : frame.h * 0.85 + 1;
          expect(hero.h).toBeLessThanOrEqual(cap + 0.5);
          expect(hero.w).toBeLessThanOrEqual(frame.w * 0.9 + 1);
        });
      });
    });
  }

  it('mirrors the second hero and grows the third, the same rule as a picture hero', () => {
    const { comic, heroId, art } = artWith('Max');
    comic.pages.forEach((page, i) => {
      const frames = effectivePanels(comic, page);
      const order = readingOrder(frames).map((at) => frames[at]);
      const heroes = art[i].filter((o) => o.type === 'character');
      const row = order.map((frame) => heroes.find((h) => inside(h, frame)));
      if (row.length < 2) expect(row[0].flipX).toBe(false);
      else {
        expect(row.map((h) => h.flipX === true)).toEqual(row.length >= 2 ? [false, true, false].slice(0, row.length) : [false]);
        if (row.length === 3) expect(row[2].h).toBeGreaterThanOrEqual(row[0].h * 1.1);
      }
      expect(heroes.every((h) => h.characterId === heroId)).toBe(true);
    });
  });

  it('still paints backgrounds when a picture place is given', () => {
    const comic = bareComic();
    comic.assets[H('s')] = {
      hash: H('s'), mime: 'image/png', width: 1600, height: 1200,
      shelf: 'background', label: 'Hill', shelvedAt: '2026-12-10T10:00:00.000Z',
    };
    const starter = readyMadeHeroes().find((one) => one.name === 'Max').character;
    comic.characters.push(JSON.parse(JSON.stringify(starter)));
    const art = kitArt(comic, comic.pages, { heroId: starter.id, settingHash: H('s') });
    comic.pages.forEach((page, i) => {
      expect(art[i].filter((o) => o.type === 'image' && o.assetHash === H('s'))).toHaveLength(PANEL_COUNTS[i]);
      expect(art[i].filter((o) => o.type === 'character')).toHaveLength(PANEL_COUNTS[i]);
    });
  });
});
