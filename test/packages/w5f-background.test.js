/**
 * Wave 5 review fix: a picture is a Background the same way the renderer's
 * backgroundFrame reads one, with a 2-unit nudge still counting as the
 * panel's background (so it is never offered Bigger / Smaller), while a
 * turned picture or one saved to another panel is an ordinary object.
 */
import { describe, expect, it } from 'vitest';
import { createObject, PAGE_SIZES } from '../../src/format/comic.js';
import { isBackgroundPicture, canSize, sizePatch } from '../../src/packages/objects/ops.js';

const PANEL = { id: 'pn_top', x: 40, y: 40, w: 1160, h: 822 };
const PAGE = PAGE_SIZES.tall;
const HASH = 'a'.repeat(64);

function picture(props = {}) {
  return createObject('image', {
    assetHash: HASH, x: PANEL.x, y: PANEL.y, w: PANEL.w, h: PANEL.h, ...props,
  });
}

describe('C2 review: Background uses backgroundFrame’s rule', () => {
  it('still recognises a Background nudged by 2 units and offers no sizing', () => {
    const bg = picture({ x: PANEL.x + 2 });
    expect(isBackgroundPicture(bg, [PANEL])).toBe(true);
    expect(canSize(bg, [PANEL])).toBe(false);
    expect(sizePatch(bg, 1, [PANEL], PAGE)).toBeNull();
    expect(sizePatch(bg, -1, [PANEL], PAGE)).toBeNull();
  });

  it('treats a turned picture as an ordinary object, as backgroundFrame does', () => {
    const bg = picture({ rotation: 30 });
    expect(isBackgroundPicture(bg, [PANEL])).toBe(false);
    expect(canSize(bg, [PANEL])).toBe(true);
  });

  it('does not call a picture a Background for a panel it is not saved in', () => {
    const bg = picture({ panelId: 'pn_other' });
    expect(isBackgroundPicture(bg, [PANEL])).toBe(false);
    expect(canSize(bg, [PANEL])).toBe(true);
  });
});
