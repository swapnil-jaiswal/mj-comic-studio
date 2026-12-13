// @vitest-environment jsdom
/**
 * Round 4, X3c: one line above the looks, saying which words the looks change.
 *
 * The panel is mounted in a plain window with the real panel.js, so what is
 * checked is the line a child reads: "For: “Meanwhile…”", cut at 24 letters,
 * above the look tiles and never inside one of them.
 */
import { describe, it, expect, vi } from 'vitest';
import { mountFancyPanel, forLine, FOR_MAX } from '../src/packages/captions/fancy/panel.js';

/** The line as it stands at the top of the panel, and the panel's own order. */
function mounted(text) {
  const el = document.createElement('div');
  const onChange = vi.fn();
  const panel = mountFancyPanel(el, { object: { id: 'o1', type: 'caption', text }, onChange });
  const root = el.firstElementChild;
  const line = root.querySelector('.w2-r12-for-line');
  return { el, root, line, panel };
}

describe('the line above the looks (X3c)', () => {
  it('shows the caption’s own words', () => {
    expect(forLine('Meanwhile…')).toBe('For: “Meanwhile…”');
    expect(forLine('  Two   best friends.  ')).toBe('For: “Two best friends.”');
  });

  it('cuts a long line at 24 letters, and says so with a “…”', () => {
    expect(FOR_MAX).toBe(24);
    expect(forLine('x'.repeat(40))).toBe(`For: “${'x'.repeat(24)}…”`);
    const long = 'Two best friends. One giant treasure hunt.';
    expect(forLine(long)).toBe(`For: “${long.slice(0, 24).trimEnd()}…”`);
    // A line of exactly 24 letters is told whole, with no “…”.
    expect(forLine('x'.repeat(24))).toBe(`For: “${'x'.repeat(24)}”`);
  });

  it('says a caption with no words yet has none, and never throws on nothing', () => {
    expect(forLine('')).toBe('For: no words yet');
    expect(forLine(undefined)).toBe('For: no words yet');
    expect(forLine(null)).toBe('For: no words yet');
  });

  it('sits above the looks, inside the looks area and outside every tile', () => {
    const { root, line } = mounted('Meanwhile…');
    expect(line).not.toBeNull();
    expect(line.textContent).toBe('For: “Meanwhile…”');
    // First thing in the panel, then the looks.
    expect(root.firstElementChild.contains(line)).toBe(true);
    const lookLabel = [...root.querySelectorAll('.captions-style-label')]
      .find((label) => label.textContent === 'Look');
    expect(lookLabel).toBeDefined();
    expect(line.compareDocumentPosition(lookLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Not inside a look tile: the tiles keep their own words and picture.
    for (const tile of root.querySelectorAll('.w2-r12-look')) {
      expect(tile.contains(line)).toBe(false);
    }
  });

  it('follows the caption when its words change while the panel is open', () => {
    const { root, line, panel } = mounted('Meanwhile…');
    panel.update({ id: 'o1', type: 'caption', text: 'Treasure! Let us go!' });
    expect(line.textContent).toBe('For: “Treasure! Let us go!”');
    panel.update({ id: 'o1', type: 'caption', text: '' });
    expect(line.textContent).toBe('For: no words yet');
    expect(root.querySelectorAll('.w2-r12-for-line')).toHaveLength(1);
    panel.destroy();
  });
});
