/**
 * Fix round XA: the 4-page adventure's picture pick and small wording fixes.
 *
 * The picture import itself runs in a real browser in
 * e2e-mobile/f5x-XA-adventure-picture.spec.js; these checks cover the pure
 * chip-name and paste-hint rules.
 */
import { describe, it, expect } from 'vitest';
import {
  isAppleDevice, pasteHintWords, readyMadeChipLabel,
} from '../../src/packages/storyboard/kitPick.js';

describe('ready-made hero chip names', () => {
  it('shows the comic own record name when it already holds the ready-made id', () => {
    expect(readyMadeChipLabel({ name: '  JJ  ' }, { name: 'Max' })).toBe('JJ');
    expect(readyMadeChipLabel({ name: 'Zed' }, { name: 'Max' })).toBe('Zed');
  });

  it('falls back to the starter name when the comic has no record or its name is blank', () => {
    expect(readyMadeChipLabel(null, { name: 'Max' })).toBe('Max');
    expect(readyMadeChipLabel({ name: '   ' }, { name: 'Leo' })).toBe('Leo');
  });
});

describe('the paste hint on the place row', () => {
  it('says Cmd+V on a Mac and Ctrl+V elsewhere', () => {
    expect(pasteHintWords(true)).toBe('or paste one with Cmd+V');
    expect(pasteHintWords(false)).toBe('or paste one with Ctrl+V');
  });

  it('knows an Apple platform or user agent from another computer', () => {
    expect(isAppleDevice('MacIntel', 'Mozilla/5.0')).toBe(true);
    expect(isAppleDevice('Linux x86_64', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(true);
    expect(isAppleDevice('Win32', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);
    expect(isAppleDevice('', '')).toBe(false);
  });
});
