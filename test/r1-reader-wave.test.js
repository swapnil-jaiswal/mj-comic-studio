/**
 * Reader wave R1: the plain rules behind the reader's changes.
 *
 * P3  ✨ Make another episode leaves the reading bar on ordinary pages (it
 *     stays on The End card); 🖨️ Print stays in the bar on a laptop, and a
 *     phone still gets no printer.
 *
 * The browser checks are in e2e-mobile/r1-reader-wave.spec.js.
 */
import { describe, expect, it } from 'vitest';
import { readerBarButtons } from '../src/packages/export/index.js';
import { endCardActions } from '../src/packages/export/theEnd.js';

describe('P3: the reading bar on an ordinary page', () => {
  it('has no "✨ Make another episode" on a laptop or a phone', () => {
    expect(readerBarButtons({ phone: false })).not.toContain('episode');
    expect(readerBarButtons({ phone: true })).not.toContain('episode');
  });

  it('keeps 🖨️ Print in the bar on a laptop, and leaves it off a phone', () => {
    expect(readerBarButtons({ phone: false })).toContain('print');
    expect(readerBarButtons({ phone: true })).not.toContain('print');
  });

  it('leaves Make another episode on The End card', () => {
    expect(endCardActions().map((a) => a.id)).toContain('episode');
    expect(endCardActions({ phone: true }).map((a) => a.id)).toContain('episode');
  });

  it('still offers the reading buttons, in their old order', () => {
    expect(readerBarButtons({ phone: false }).slice(0, 6))
      .toEqual(['back', 'next', 'pause', 'replay', 'whole', 'read']);
  });
});
