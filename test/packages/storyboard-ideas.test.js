/**
 * Wave 2, piece R6: the storyboard's story starters (C9), the pure part.
 *
 * The ideas are the app's own words: kind, one line, and about a child's own
 * everyday world. The bag maths is what the dialog leans on, so it is proved
 * here: no idea comes round twice until every one has been seen, and a store
 * that is missing or broken never stops an idea arriving.
 */
import { describe, expect, it } from 'vitest';
import { IDEAS, IDEA_STORAGE_KEY, ideaFrom, newBag, parseBag } from '../../src/packages/storyboard/ideas.js';
import { MAX_WHAT } from '../../src/packages/storyboard/plan.js';

/** A repeatable "random", so a run of presses can be checked line by line. */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

describe('the story starters', () => {
  it('has about forty of them, all different', () => {
    expect(IDEAS.length).toBeGreaterThanOrEqual(38);
    expect(IDEAS.length).toBeLessThanOrEqual(44);
    expect(new Set(IDEAS).size).toBe(IDEAS.length);
  });

  it('gives one line each, short enough for a panel', () => {
    for (const idea of IDEAS) {
      expect(typeof idea).toBe('string');
      expect(idea).not.toMatch(/\n/);
      expect(idea.trim()).toBe(idea);
      expect(idea).toMatch(/[.!?]$/);
      expect(idea.length).toBeLessThanOrEqual(MAX_WHAT);
    }
  });

  it('names nobody real and nothing trademarked', () => {
    const known = [
      'mickey', 'minnie', 'batman', 'superman', 'spider', 'avengers', 'marvel', 'disney', 'pixar',
      'elsa', 'frozen', 'peppa', 'pokemon', 'pikachu', 'minecraft', 'roblox', 'lego', 'sonic',
      'mario', 'harry potter', 'star wars', 'nintendo', 'barbie', 'hello kitty', 'shrek', 'youtube',
    ];
    for (const idea of IDEAS) {
      const lower = idea.toLowerCase();
      for (const name of known) expect(lower).not.toContain(name);
    }
  });
});

describe('parseBag', () => {
  it('reads back what was stored and keeps every idea once', () => {
    expect(parseBag('[3,1,2]')).toEqual([3, 1, 2]);
    expect(parseBag([3, 3, 1])).toEqual([3, 1]);
  });

  it('drops anything that is not an idea in the list', () => {
    expect(parseBag(`[0, ${IDEAS.length}, -1, "x", 1.5, null]`)).toEqual([0]);
  });

  it('reads a missing or broken store as an empty bag, never a throw', () => {
    expect(parseBag(null)).toEqual([]);
    expect(parseBag('not json')).toEqual([]);
    expect(parseBag('{"bag":[1]}')).toEqual([]);
    expect(parseBag(undefined)).toEqual([]);
  });

  it('is the key the dialog stores under', () => {
    expect(typeof IDEA_STORAGE_KEY).toBe('string');
    expect(IDEA_STORAGE_KEY).toMatch(/^comic-studio:/);
  });
});

describe('newBag', () => {
  it('holds every idea exactly once, in a shuffled order', () => {
    const bag = newBag(seeded(7));
    expect(bag.slice().sort((a, b) => a - b)).toEqual(IDEAS.map((_, index) => index));
    expect(bag).not.toEqual(IDEAS.map((_, index) => index));
  });

  it('still holds every idea when the "random" is a lazy one', () => {
    const bag = newBag(() => 1);
    expect(new Set(bag).size).toBe(IDEAS.length);
  });
});

describe('ideaFrom', () => {
  it('never gives the same idea twice until all of them have been seen', () => {
    let bag = [];
    const seen = [];
    for (let i = 0; i < IDEAS.length; i += 1) {
      const drawn = ideaFrom(bag, seeded(i + 1));
      expect(IDEAS).toContain(drawn.text);
      seen.push(drawn.text);
      bag = drawn.bag;
      expect(bag).not.toContain(IDEAS.indexOf(drawn.text));
    }
    expect(new Set(seen).size).toBe(IDEAS.length);
    expect(seen.slice().sort()).toEqual(IDEAS.slice().sort());
  });

  it('fills the bag again once every idea has been seen', () => {
    const drawn = ideaFrom([], seeded(3));
    expect(IDEAS).toContain(drawn.text);
    expect(drawn.bag.length).toBe(IDEAS.length - 1);
    // An emptied bag is not a dead end: the next press starts a new round.
    const last = ideaFrom([], seeded(4));
    expect(IDEAS).toContain(last.text);
    expect(ideaFrom(null).text).toEqual(expect.any(String));
  });

  it('gives an idea whatever the store holds', () => {
    for (const stored of [undefined, null, '', '[]', 'garbage', [99999], [IDEAS.length]]) {
      expect(IDEAS).toContain(ideaFrom(stored, seeded(5)).text);
    }
  });
});
