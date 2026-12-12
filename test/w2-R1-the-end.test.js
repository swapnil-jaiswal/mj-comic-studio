/**
 * Wave 2, piece R1: the plain data behind The End card, "From the start" and
 * Full screen (plan C1, C27, C10).
 *
 * The card itself is checked through the real reader in
 * e2e-mobile/w2-R1-the-end.spec.js; what is here is what the card says, which
 * buttons it offers on a laptop and on a phone, the pen-name hook (C13) and the
 * one question the full-screen button asks before it exists at all (C10).
 */
import { describe, expect, it } from 'vitest';
import {
  END_HEADING,
  END_WORDS,
  FULLSCREEN_WORDS,
  MAX_PEN_NAME,
  START_WORDS,
  endCardActions,
  fullscreenPossible,
  penNameOf,
  signatureWords,
} from '../src/packages/export/theEnd.js';

describe('The End card', () => {
  it('says The End, and the reader\'s Next says it too', () => {
    expect(END_HEADING).toBe('🎉 The End');
    expect(END_WORDS).toBe('The end ▶');
    expect(START_WORDS).toBe('⏮ From the start');
    expect(FULLSCREEN_WORDS).toBe('⛶ Full screen');
  });

  it('offers the plan\'s four ways on, in order, on a laptop', () => {
    const actions = endCardActions();
    expect(actions.map((a) => a.label)).toEqual([
      '🔁 Read again',
      '🖨️ Print',
      '📄 Save PDF',
      '✨ Make another episode',
    ]);
    // Every one names an action the reader already has.
    expect(actions.map((a) => a.id)).toEqual(['again', 'print', 'pdf', 'episode']);
    // One filled button, the rest small ones: the app's own two button styles.
    expect(actions[0].kind).toBe('big');
    expect(actions.slice(1).every((a) => a.kind === 'pill')).toBe(true);
  });

  it('leaves Print out on a phone, which has no printer to send a comic to', () => {
    const labels = endCardActions({ phone: true }).map((a) => a.label);
    expect(labels).toEqual(['🔁 Read again', '📄 Save PDF', '✨ Make another episode']);
  });
});

describe('the pen name (C13), through one optional hook', () => {
  it('is nothing at all when the comic has none', () => {
    expect(penNameOf({})).toBe('');
    expect(penNameOf(undefined)).toBe('');
    expect(signatureWords(penNameOf({}))).toBe('');
  });

  it('is read from the comic, or from its cover', () => {
    expect(penNameOf({ penName: 'Robin' })).toBe('Robin');
    expect(penNameOf({ cover: { penName: 'Robin' } })).toBe('Robin');
    // The comic's own name wins if both are there.
    expect(penNameOf({ penName: 'Robin', cover: { penName: 'Someone else' } })).toBe('Robin');
  });

  it('is one plain credit line, and nothing when it is empty or only spaces', () => {
    expect(signatureWords('Robin')).toBe('By Robin');
    expect(signatureWords('  Robin   the   Brave ')).toBe('By Robin the Brave');
    expect(signatureWords('')).toBe('');
    expect(signatureWords('   ')).toBe('');
    expect(signatureWords(undefined)).toBe('');
  });

  it('is cut short so the longest name still fits the card', () => {
    const long = 'Bartholomew Featherstonehaugh';
    const line = signatureWords(long);
    expect(line.startsWith('By ')).toBe(true);
    expect(line.endsWith('…')).toBe(true);
    // Never longer than the limit, plus the two letters of "By" and the dot dot.
    expect(line.length).toBeLessThanOrEqual(3 + MAX_PEN_NAME);
  });
});

describe('full screen (C10)', () => {
  it('is offered only where the browser really has it', () => {
    expect(fullscreenPossible({
      fullscreenEnabled: true,
      documentElement: { requestFullscreen: () => {} },
    })).toBe(true);
    // An iPhone's Safari: no full screen for a web page.
    expect(fullscreenPossible({ fullscreenEnabled: false, documentElement: { requestFullscreen: () => {} } })).toBe(false);
    expect(fullscreenPossible(undefined)).toBe(false);
  });

  it('is not offered when the browser has no way to ask for it', () => {
    expect(fullscreenPossible({ fullscreenEnabled: true, documentElement: {} })).toBe(false);
    expect(fullscreenPossible({ fullscreenEnabled: true })).toBe(false);
  });
});
