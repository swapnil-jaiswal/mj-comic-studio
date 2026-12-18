/**
 * Wave 5 review fixes for the objects package (piece W1).
 *
 *  - a called-out character scales about its DISPLAYED feet point, and what is
 *    drawn (its turned ink, not the empty part of the box) stays in its panel,
 *    else the page;
 *  - a block-world or modern figure is measured by its ink, so JJ in the sample
 *    cannot grow up into the title bar;
 *  - an upside-down character's visual feet are at the top of its box, so that
 *    is the point that stays put;
 *  - a picture is a Background the same way backgroundFrame reads one, with a
 *    2-unit nudge still counting as the panel's background.
 *
 * Pure numbers: no DOM or canvas.
 */
import { describe, expect, it } from 'vitest';
import { PAGE_SIZES } from '../../src/format/comic.js';
import { sizePatch } from '../../src/packages/objects/ops.js';
import { sampleComic } from '../../src/sample/sample.js';

const PANEL = { id: 'pn_top', x: 40, y: 40, w: 1160, h: 822 };
const PAGE = PAGE_SIZES.tall;
const rad = Math.PI / 180;

/** Clamp a character turn the way the renderer does (±45°). */
function turn(value) {
  const n = Number(value) || 0;
  return Math.max(-45, Math.min(45, n));
}

/** A character object in a test comic with one named style. */
function character(props = {}, style = 'blocky') {
  return {
    id: 'obj_char', type: 'character', characterId: 'char_x', expression: 'happy',
    x: 300, y: 200, w: 240, h: 400, rotation: 0, flipX: false, flipY: false, ...props,
    _style: style,
  };
}

/** The comic passed as the fifth sizePatch argument: the style lives here. */
function comicFor(object) {
  return {
    page: PAGE,
    characters: [{ id: object.characterId, name: 'X', style: object._style || 'blocky' }],
  };
}

/** The drawn ink box before any turn or flip, in the object's own box. */
function inkLocal(object) {
  const w = Number(object.w);
  const h = Number(object.h);
  const style = object._style || 'blocky';
  const s = Math.min(w / 300, h / 900);
  if (style === 'blockworld') {
    const height = Math.min(h, 542 * s);
    return { x: 0, y: Math.max(0, h * 0.98 - height), w, h: height };
  }
  if (style === 'modern') {
    const height = Math.min(h, 695 * s);
    return { x: 0, y: h - height, w, h: height };
  }
  return { x: 0, y: 0, w, h };
}

/** One local box point after the character's tip/turn, flip and rotation. */
function pointOnPage(object, u, v) {
  const w = Number(object.w);
  const h = Number(object.h);
  const sx = Math.cos(rad * turn(object.turnY));
  const sy = Math.cos(rad * turn(object.tipX));
  let x = w / 2 + (u - w / 2) * sx;
  let y = h + (v - h) * sy;
  if (object.flipX) x = w - x;
  if (object.flipY) y = h - y;
  const a = rad * (Number(object.rotation) || 0);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return {
    x: Number(object.x) + x * cos - y * sin,
    y: Number(object.y) + x * sin + y * cos,
  };
}

/** The displayed ink box (axis-aligned, after every turn). */
function inkBounds(object) {
  const ink = inkLocal(object);
  const corners = [
    pointOnPage(object, ink.x, ink.y),
    pointOnPage(object, ink.x + ink.w, ink.y),
    pointOnPage(object, ink.x + ink.w, ink.y + ink.h),
    pointOnPage(object, ink.x, ink.y + ink.h),
  ];
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The middle of the character's displayed feet (bottom of its ink). */
function feet(object) {
  const ink = inkLocal(object);
  return pointOnPage(object, ink.x + ink.w / 2, ink.y + ink.h);
}

/** Everything in `inner` is inside `outer`, with half a unit for rounding. */
function inside(inner, outer) {
  const slack = 0.51;
  return inner.x >= outer.x - slack && inner.y >= outer.y - slack
    && inner.x + inner.w <= outer.x + outer.w + slack
    && inner.y + inner.h <= outer.y + outer.h + slack;
}

describe('C2 review: turned character keeps its displayed feet and stays in bounds', () => {
  it('keeps the displayed feet fixed and the turned ink inside its panel at 30°', () => {
    const obj = character({ x: 350, y: 350, w: 240, h: 400, rotation: 30 });
    const before = feet(obj);
    const patch = sizePatch(obj, 1, [PANEL], PAGE, comicFor(obj));
    expect(patch).not.toBeNull();
    const after = { ...obj, ...patch };
    const now = feet(after);
    expect(now.x).toBeCloseTo(before.x, 0);
    expect(now.y).toBeCloseTo(before.y, 0);
    expect(inside(inkBounds(after), PANEL)).toBe(true);
  });

  it('keeps the displayed feet fixed when a character lies down (90°)', () => {
    const obj = character({ x: 520, y: 300, w: 240, h: 400, rotation: 90 });
    const before = feet(obj);
    const patch = sizePatch(obj, 1, [PANEL], PAGE, comicFor(obj));
    expect(patch).not.toBeNull();
    const after = { ...obj, ...patch };
    const now = feet(after);
    expect(now.x).toBeCloseTo(before.x, 0);
    expect(now.y).toBeCloseTo(before.y, 0);
    expect(inside(inkBounds(after), PANEL)).toBe(true);
  });

  it('keeps a turned character inside the page when it is near the left edge', () => {
    const obj = character({ x: 250, y: 300, w: 240, h: 400, rotation: 30 });
    const patch = sizePatch(obj, 1, [], PAGE, comicFor(obj));
    expect(patch).not.toBeNull();
    const after = { ...obj, ...patch };
    const page = { x: 0, y: 0, w: PAGE.width, h: PAGE.height };
    expect(inside(inkBounds(after), page)).toBe(true);
    const before = feet(obj);
    const now = feet(after);
    expect(now.x).toBeCloseTo(before.x, 0);
    expect(now.y).toBeCloseTo(before.y, 0);
  });

  it('stops a turned character at its panel edge instead of growing past it', () => {
    const obj = character({ x: 500, y: 300, w: 240, h: 400, rotation: 30 });
    let now = obj;
    for (let i = 0; i < 8; i += 1) {
      const patch = sizePatch(now, 1, [PANEL], PAGE, comicFor(obj));
      if (!patch) break;
      now = { ...now, ...patch };
      expect(inside(inkBounds(now), PANEL)).toBe(true);
    }
    expect(now.w).toBeGreaterThan(obj.w);
    expect(inside(inkBounds(now), PANEL)).toBe(true);
  });
});

describe('C2 review: block-world and modern ink bounds are the panel limit', () => {
  it('stops sample JJ at his panel top after five Bigger presses', () => {
    const comic = sampleComic();
    const story = comic.pages.find((p) => p.kind === 'story');
    const top = story.panels[0];
    const jj = story.objects.find((o) => o.type === 'character' && o.characterId === 'char_bw_jj');
    expect(jj).toBeTruthy();
    const def = comic.characters.find((c) => c.id === jj.characterId);
    const measure = (object) => inkBounds({ ...object, _style: def.style });
    // His empty box already reaches above the panel; only the ink matters.
    expect(jj.y).toBeLessThan(top.y);
    let now = { ...jj };
    let presses = 0;
    for (let i = 0; i < 5; i += 1) {
      const patch = sizePatch(now, 1, story.panels, comic.page, comic);
      if (!patch) break;
      now = { ...now, ...patch };
      presses += 1;
      expect(inside(measure(now), top)).toBe(true);
      expect(measure(now).y).toBeGreaterThanOrEqual(top.y - 0.51);
    }
    expect(presses).toBeGreaterThan(0);
    expect(now.w).toBeGreaterThan(jj.w);
  });

  it('stops a modern character at the panel top, not at its empty box top', () => {
    const obj = character({ x: 400, y: 100, w: 250, h: 750 }, 'modern');
    const panel = { id: 'pn_2', x: 40, y: 180, w: 1160, h: 680 };
    const before = inkBounds(obj);
    expect(inside(before, panel)).toBe(true);
    expect(obj.y).toBeLessThan(panel.y); // the raw box starts above the panel
    const patch = sizePatch(obj, 1, [panel], PAGE, comicFor(obj));
    expect(patch).not.toBeNull();
    const after = { ...obj, ...patch };
    expect(inside(inkBounds(after), panel)).toBe(true);
    expect(inkBounds(after).y).toBeGreaterThanOrEqual(panel.y - 0.51);
  });
});

describe('C2 review: upside-down character keeps its displayed feet line', () => {
  it('grows an upside-down character about the top of its box', () => {
    const obj = character({ x: 300, y: 200, w: 240, h: 400, flipY: true });
    const before = feet(obj);
    expect(before).toEqual({ x: 420, y: 200 });
    const patch = sizePatch(obj, 1, [PANEL], PAGE, comicFor(obj));
    expect(patch).not.toBeNull();
    expect(patch.y).toBe(200);
    expect(patch.x + patch.w / 2).toBeCloseTo(420, 0);
    expect(patch.w).toBe(300);
    expect(patch.h).toBe(500);
    expect(inside(inkBounds({ ...obj, ...patch }), PANEL)).toBe(true);
  });

  it('shrinks an upside-down character about the same top feet line', () => {
    const obj = character({ x: 300, y: 200, w: 240, h: 400, flipY: true });
    const patch = sizePatch(obj, -1, [PANEL], PAGE, comicFor(obj));
    expect(patch).not.toBeNull();
    expect(patch).toEqual({ x: 324, y: 200, w: 192, h: 320 });
  });
});

