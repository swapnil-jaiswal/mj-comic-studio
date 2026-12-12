/**
 * The reader's two lines of words (src/packages/export/index.js).
 *
 * Next must say what the press really does: uncover one more stop on the page
 * being read ("Next panel ▶"), or turn the page ("Next page ▶"). The counter
 * must not read the same on the title bar as it does after the first press.
 * Both are pure functions here so the words can be pinned without a browser;
 * final3-u1-reader.spec.js proves the same thing through the real reader.
 */
import { describe, it, expect } from 'vitest';
import { counterWords, nextWords } from '../../src/packages/export/index.js';

describe('nextWords: the label matches what Next does', () => {
  it('says "Next panel" while a covered stop is left on this page', () => {
    expect(nextWords(true)).toBe('Next panel ▶');
  });

  it('says "Next page" only when the press turns the page', () => {
    expect(nextWords(false)).toBe('Next page ▶');
  });

  it('never says "Next page" and then stays on the page', () => {
    // The two labels are the two acts, and nothing else.
    expect(nextWords(true)).not.toBe(nextWords(false));
    expect(nextWords(true)).toContain('panel');
    expect(nextWords(false)).toContain('page');
  });
});

describe('counterWords: the page, and the picture once it is on screen', () => {
  it('keeps the protected "Page X / Y" words', () => {
    // e2e/tools.spec.js looks for "2 / 3" in the reader.
    expect(counterWords(2, 3, null)).toBe('Page 2 / 3');
    expect(counterWords(2, 3, null)).toContain('2 / 3');
  });

  it('says no panel part on the title bar, when no picture is shown yet', () => {
    expect(counterWords(2, 3, { shown: 0, total: 3 })).toBe('Page 2 / 3');
  });

  it('the title bar and the first press never read the same', () => {
    const onTitle = counterWords(2, 3, { shown: 0, total: 3 });
    const afterOne = counterWords(2, 3, { shown: 1, total: 3 });
    expect(afterOne).not.toBe(onTitle);
    expect(afterOne).toBe('Page 2 / 3 · Panel 1 of 3');
  });

  it('counts the picture being shown, up to the last one', () => {
    expect(counterWords(2, 3, { shown: 2, total: 3 })).toBe('Page 2 / 3 · Panel 2 of 3');
    expect(counterWords(2, 3, { shown: 3, total: 3 })).toBe('Page 2 / 3 · Panel 3 of 3');
  });

  it('never says a panel number past the last one', () => {
    expect(counterWords(2, 3, { shown: 5, total: 3 })).toBe('Page 2 / 3 · Panel 3 of 3');
  });

  it('leaves the panel part out on a page with no pictures to count', () => {
    expect(counterWords(1, 3, { shown: 0, total: 0 })).toBe('Page 1 / 3');
  });
});
