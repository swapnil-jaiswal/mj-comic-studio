/**
 * E1: The End card — the words it shows and the bar it leaves behind.
 *
 * The card itself is checked through the real reader in
 * e2e-mobile/end-E1-the-end-card.spec.js (covers the page, 56 px heading,
 * hidden bar buttons, the note on top of the card, Back restoring the bar,
 * focus, pen name line, sideways phone). Here are the plain rules behind it:
 * one set of choices while the card is up (the bar hides its copies, hidden
 * and not greyed), the card's heading and credit line (a pen name or none),
 * the buttons it offers, and the way back naming its own page.
 */
import { describe, expect, it } from 'vitest';
import {
  END_HEADING,
  END_WORDS,
  START_WORDS,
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
    // A phone has no printer, as the reader's own bar has none: no Print on
    // the card there, the other three stay.
    expect(endCardActions({ phone: true }).map((a) => a.label)).toEqual([
      '🔁 Read again',
      '📄 Save PDF',
      '✨ Make another episode',
    ]);
    // Every way on is a button style the app already had.
    expect(endCardActions().every((a) => a.kind === 'big' || a.kind === 'pill')).toBe(true);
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

  it('names the page it goes back to, in its own visible words', () => {
    expect(backToPageWords(3)).toBe('◀ Back to page 3');
    expect(backToPageWords(1)).toBe('◀ Back to page 1');
    // A normal button's words, not the old underlined link's "to the page".
    expect(backToPageWords(3)).not.toMatch(/to the page/);
    // Every page number reads back as what is on the button: the spoken name
    // is the visible label, never a fixed phrase.
    for (const page of [1, 2, 12, 120]) {
      expect(backToPageWords(page)).toMatch(new RegExp(`Back to page ${page}$`));
    }
  });

  it('keeps the reader\'s own end words for the bar', () => {
    // While the card is up the bar hides these; once it shuts they are back.
    expect(END_WORDS).toBe('The end ▶');
    expect(START_WORDS).toBe('⏮ From the start');
  });
});
