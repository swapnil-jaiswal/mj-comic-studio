/**
 * E1: The End card — the words it shows and the bar it leaves behind.
 *
 * The card itself is checked through the real reader in
 * e2e-mobile/end-E1-the-end-card.spec.js; here are the plain rules behind it:
 * one set of choices while the card is up (the bar hides its copies, hidden
 * and not greyed), the card's heading and credit line (a pen name or none),
 * the way back naming its page, and the stylesheet's heading and credit sizes.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  END_HEADING,
  backToPageWords,
  endCardActions,
  endCardLines,
  readingBarShown,
} from '../src/packages/export/theEnd.js';

describe('one set of choices while the card is up', () => {
  it('hides the bar\'s copies of the card\'s own choices', () => {
    // Laptop or phone: the card holds Read again, Print and Make another
    // episode, so the bar shows none of them twice, and no "From the start"
    // (the card's "Read again" does that job).
    const bar = readingBarShown({ cardOpen: true, onFirstPage: false, hasMotion: true });
    expect(bar).toEqual({
      next: false,
      start: false,
      print: false,
      episode: false,
      pause: false,
      replay: false,
    });
  });

  it('puts every one of them back when the card shuts', () => {
    const bar = readingBarShown({ cardOpen: false, onFirstPage: false, hasMotion: true });
    expect(bar).toEqual({
      next: true,
      start: true,
      print: true,
      episode: true,
      pause: true,
      replay: true,
    });
  });

  it('keeps the bar\'s own rules when the card is shut', () => {
    // Page 1 has nothing to go back to (C27), and Pause/Replay need something
    // moving to press them for.
    const page1 = readingBarShown({ cardOpen: false, onFirstPage: true, hasMotion: false });
    expect(page1.start).toBe(false);
    expect(page1.next).toBe(true);
    expect(page1.pause).toBe(false);
    expect(page1.replay).toBe(false);
    // The card only ever opens on the last page, where "From the start" was
    // showing before it.
    const last = readingBarShown({ cardOpen: true, onFirstPage: false, hasMotion: false });
    expect(last.start).toBe(false);
  });

  it('leaves the card its own buttons, unchanged', () => {
    // The four ways on stay the card's: hide-in-bar never touches this list.
    expect(endCardActions().map((a) => a.label)).toEqual([
      '🔁 Read again',
      '🖨️ Print',
      '📄 Save PDF',
      '✨ Make another episode',
    ]);
  });
});

describe('the card\'s words', () => {
  it('says 🎉 The End, and signs the comic only when it has a pen name', () => {
    expect(END_HEADING).toBe('🎉 The End');
    expect(endCardLines('Captain Ink')).toEqual({ heading: '🎉 The End', by: 'By Captain Ink' });
    // No pen name: no credit line at all (never a bare "By").
    expect(endCardLines('')).toEqual({ heading: '🎉 The End', by: '' });
    expect(endCardLines(undefined)).toEqual({ heading: '🎉 The End', by: '' });
  });

  it('names the page it goes back to', () => {
    expect(backToPageWords(3)).toBe('◀ Back to page 3');
    expect(backToPageWords(1)).toBe('◀ Back to page 1');
    // A normal button's words, not the old underlined link's "to the page".
    expect(backToPageWords(3)).not.toMatch(/to the page/);
  });
});

describe('the card\'s look (src/ui/w2-R1.css)', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/ui/w2-R1.css'), 'utf8');
  const rule = (selector) => {
    const at = css.indexOf(selector);
    expect(at, `${selector} is in the stylesheet`).toBeGreaterThanOrEqual(0);
    return css.slice(at, css.indexOf('}', at));
  };

  it('draws the heading at 56 px in the comic font the app already uses for titles', () => {
    const heading = rule('.export-reader .export-reader-end .export-dialog-text {');
    expect(heading).toMatch(/font-size:\s*56px/);
    // Bangers: FANCY_FONT_FAMILY in captions/fancy/render.js, no new font.
    expect(heading).toContain('"Bangers"');
    expect(heading).toMatch(/font-size:\s*min\(56px/);
  });

  it('draws the pen name at 20 px under it', () => {
    const by = rule('.export-reader .export-end-by {');
    expect(by).toMatch(/font-size:\s*20px/);
    expect(by).toMatch(/font-size:\s*min\(20px/);
  });

  it('covers the page: the card is placed on the page\'s own box, nothing of the page shows behind it', () => {
    const card = rule('.export-reader .export-reader-end {');
    expect(card).toMatch(/position:\s*absolute/);
    expect(card).not.toMatch(/translate\(-50%, -50%\)/);
    expect(css).toMatch(/\.export-reader\.export-card-open \.export-reader-stage > :not\(\.export-reader-end\):not\(\.export-reader-note\)\s*{\s*visibility:\s*hidden;/);
    // A hidden bar button takes no room: The end ▶ (export-big) included.
    expect(css).toMatch(/\.export-reader \.export-big\[hidden\]\s*{\s*display:\s*none;/);
  });
});

describe('the card\'s wiring (src/packages/export/index.js)', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/packages/export/index.js'), 'utf8');

  it('places the card on the page box, loads the comic font, and hides the page behind it', () => {
    expect(src).toMatch(/stage\.append\(buildCard\(\)\);\s*placeCard\(\);/);
    expect(src).toContain("overlay.classList.add('export-card-open')");
    expect(src).toContain('fancyFontReady()');
    expect(src).toMatch(/function placeCard\(\)/);
  });

  it('keeps "Back to the page" as the way-back\'s spoken name for the protected specs', () => {
    expect(src).toContain("cardBack.setAttribute('aria-label', '◀ Back to the page')");
    expect(src).toContain('backToPageWords(editor.comic.pages.length)');
  });

  it('hides the bar\'s extra choices while the card is open, through one rule', () => {
    expect(src).toContain('readingBarShown({ cardOpen, onFirstPage: index === 0, hasMotion: motions.length > 0 })');
    expect(src).toContain('nextBtn.hidden = !bar.next');
    expect(src).toContain('episodeBtn.hidden = !bar.episode');
  });
});
