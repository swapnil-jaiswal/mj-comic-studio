// @vitest-environment jsdom
/**
 * Wave 5, piece W2 (idea C18): a new speech bubble aims at a speaker.
 *
 * The rules, from the approved brief:
 *  - the speaker is the chosen character, else the character in the blue-line
 *    panel with no bubble yet, else the one nearest that panel's middle;
 *  - the bubble sits inside that character's panel (never across the gutter),
 *    above the head or beside it when there is no room above, never over other
 *    words (real turned bounds), and its tail tip lands on the face (the top
 *    fifth of the drawn figure);
 *  - with no character: the old placement, but never over words;
 *  - nothing already on the page moves, and the add is one Undo step.
 *
 * The placement rules are pure (src/packages/bubbles/place.js); the last test
 * drives the real addBubble() through a real Editor and its undo stack.
 */
import { describe, it, expect } from 'vitest';
import { createComic, createObject, createPage } from '../../src/format/comic.js';
import { Editor } from '../../src/core/editor.js';
import { effectivePanels } from '../../src/packages/panels/effective.js';
import { rotatedBounds } from '../../src/packages/shapes/bounds.js';
import { addBubble, NO_ROOM_MESSAGE } from '../../src/packages/bubbles/index.js';
import {
  bubblePlacement, chooseSpeaker, characterFace, characterInk, characterHasBubble,
  pageWordRects, wordRects, overlapArea, FACE_SHARE, DEFAULT_BUBBLE_W, DEFAULT_BUBBLE_H,
} from '../../src/packages/bubbles/place.js';

/**
 * A comic with two named characters, and one story page laid out in two panels
 * (`layout: '2'`), plus whatever objects the test puts on it.
 * @param {object[]} objects
 * @returns {{ comic: object, page: object, frames: object[] }}
 */
function twoPanelPage(objects = []) {
  const comic = createComic('Bubble test');
  comic.characters.push(
    { id: 'char_a', name: 'Ada', style: 'blocky', parts: {}, colors: {} },
    { id: 'char_b', name: 'Bo', style: 'blocky', parts: {}, colors: {} },
    { id: 'char_c', name: 'Cy', style: 'blockworld', parts: {}, colors: {} },
  );
  const page = createPage('story', '2');
  // Saved panels with their own ids, so the blue-line panel can be named.
  page.panels = effectivePanels(comic, page).map((f, i) => ({ ...f, id: `panel_${i + 1}` }));
  page.objects.push(...objects);
  comic.pages.push(page);
  return { comic, page, frames: effectivePanels(comic, page) };
}

/** A blocky character (its ink fills its box) in a panel. */
function blocky(characterId, x, y, w, h, panelId, extra = {}) {
  return createObject('character', { characterId, x, y, w, h, panelId, ...extra });
}

/** A caption somewhere, as a word to keep clear of. */
function caption(x, y, w, h, extra = {}) {
  return createObject('caption', { text: 'Words here', x, y, w, h, ...extra });
}

/** A bubble already on the page, with its tail tip on a point. */
function oldBubble(x, y, w, h, tipX, tipY) {
  return createObject('bubble', { text: 'Old!', x, y, w, h, tail: { x: tipX - x, y: tipY - y } });
}

/** The page point a bubble's tail tip lands on. */
function tipOf(bubble) {
  return { x: bubble.x + bubble.tail.x, y: bubble.y + bubble.tail.y };
}

/** Does a box lie wholly inside a frame? */
function insideFrame(box, frame) {
  return box.x >= frame.x && box.y >= frame.y
    && box.x + box.w <= frame.x + frame.w && box.y + box.h <= frame.y + frame.h;
}

/** How much of any word on the page a box covers. */
function wordOverlap(box, objects) {
  return wordRects(objects).reduce((sum, rect) => sum + overlapArea(box, rect), 0);
}

/** The tail's three points as shape.js draws a speech tail, worked out here. */
function tailPoints(bubble) {
  const cx = bubble.x + bubble.w / 2;
  const cy = bubble.y + bubble.h / 2;
  const rx = Math.max(1, bubble.w / 2 - 4);
  const ry = Math.max(1, bubble.h / 2 - 4);
  const tip = { x: bubble.x + bubble.tail.x, y: bubble.y + bubble.tail.y };
  const t0 = Math.atan2((tip.y - cy) / ry, (tip.x - cx) / rx);
  const at = (a) => ({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  return [tip, at(t0 + 0.16), at(t0 - 0.16)];
}

/** Is a point inside a triangle? */
function inTriangle(p, [a, b, c]) {
  const d1 = (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y);
  const d2 = (p.x - c.x) * (b.y - c.y) - (b.x - c.x) * (p.y - c.y);
  const d3 = (p.x - a.x) * (c.y - a.y) - (c.x - a.x) * (p.y - a.y);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/** Does a bubble's drawn body or its tail cover any part of a word's box? */
function drawnCovers(bubble, rect) {
  if (overlapArea({ x: bubble.x, y: bubble.y, w: bubble.w, h: bubble.h }, rect) > 0) return true;
  const tri = tailPoints(bubble);
  for (let i = 1; i < 24; i += 1) {
    for (let j = 1; j < 10; j += 1) {
      const p = { x: rect.x + (rect.w * i) / 24, y: rect.y + (rect.h * j) / 10 };
      if (inTriangle(p, tri)) return true;
    }
  }
  return false;
}

describe('choosing the speaker', () => {
  it('picks the chosen character first, above every other character', () => {
    const { comic, page, frames } = twoPanelPage();
    const a = blocky('char_a', 100, 300, 200, 400, frames[0].id);
    const b = blocky('char_b', 500, 300, 200, 400, frames[0].id);
    page.objects.push(a, b);
    const speaker = chooseSpeaker(comic, page, { selected: [b], rememberedId: frames[1].id });
    expect(speaker).toBe(b);
  });

  it('else takes the character in the blue-line panel with no bubble yet', () => {
    const { comic, page, frames } = twoPanelPage();
    // Panel 1: one character whose bubble already talks for her, and one not yet.
    const withBubble = blocky('char_a', 100, 300, 200, 400, frames[0].id);
    const fresh = blocky('char_b', 500, 300, 200, 400, frames[0].id);
    // Panel 2: another character, too far away to be the blue-line panel's.
    const elsewhere = blocky('char_a', 100, frames[1].y + 100, 200, 300, frames[1].id);
    page.objects.push(withBubble, fresh, elsewhere);
    expect(characterHasBubble(withBubble, page.objects, comic)).toBe(false);
    page.objects.push(oldBubble(100, 100, 200, 100, 200, 400)); // tip on withBubble's face
    expect(characterHasBubble(withBubble, page.objects, comic)).toBe(true);
    expect(characterHasBubble(fresh, page.objects, comic)).toBe(false);

    const speaker = chooseSpeaker(comic, page, { selected: [], rememberedId: frames[0].id });
    expect(speaker).toBe(fresh);
    // Remembered panel is panel 2: the character there is the one nearest its middle.
    expect(chooseSpeaker(comic, page, { selected: [], rememberedId: frames[1].id })).toBe(elsewhere);
  });

  it('else takes the character nearest the panel middle, when all have a bubble', () => {
    const { comic, page, frames } = twoPanelPage();
    const edge = blocky('char_a', 60, 300, 160, 400, frames[0].id);
    const middle = blocky('char_b', 460, 300, 160, 400, frames[0].id);
    page.objects.push(edge, middle);
    page.objects.push(oldBubble(0, 0, 100, 80, 140, 320)); // tip on `edge`
    page.objects.push(oldBubble(0, 120, 100, 80, 540, 320)); // tip on `middle`
    expect(characterHasBubble(edge, page.objects, comic)).toBe(true);
    expect(characterHasBubble(middle, page.objects, comic)).toBe(true);
    expect(chooseSpeaker(comic, page, { selected: [], rememberedId: frames[0].id })).toBe(middle);
  });

  it('nobody, on a page with no character at all', () => {
    const { comic, page } = twoPanelPage([caption(100, 100, 300, 100)]);
    expect(chooseSpeaker(comic, page, { selected: [] })).toBeNull();
  });
});

describe('the face of a character', () => {
  it('is a point in the top fifth of the drawn figure, not of its empty box', () => {
    const { comic } = twoPanelPage();
    // A block-world figure's box has empty rows above the head: its ink starts
    // about 38 % down the box.
    const figure = createObject('character', {
      characterId: 'char_c', x: 100, y: 100, w: 326, h: 978,
    });
    const ink = characterInk(figure, comic);
    expect(ink.y).toBeGreaterThan(figure.y + figure.h * 0.35);
    expect(ink.h).toBeLessThan(figure.h * 0.7);
    const face = characterFace(figure, comic);
    expect(face.x).toBe(figure.x + figure.w / 2);
    expect(face.y).toBeGreaterThanOrEqual(ink.y);
    expect(face.y).toBeLessThanOrEqual(ink.y + ink.h * 0.2 + 0.01);
    expect(face.y).toBeCloseTo(ink.y + ink.h * FACE_SHARE, 1);
  });

  it('turns with a turned character, about the box corner', () => {
    const { comic } = twoPanelPage();
    const figure = blocky('char_a', 200, 200, 100, 300, null, { rotation: 90 });
    const face = characterFace(figure, comic);
    // Independently: the face is (w/2, 0.15 h) in the box, turned 90 degrees
    // about the object's own (x, y): (x - 45, y + 50).
    expect(face.x).toBeCloseTo(200 - 300 * FACE_SHARE, 5);
    expect(face.y).toBeCloseTo(200 + 100 / 2, 5);
  });
});

/**
 * Where a point of the box is drawn, worked out here from the drawing rules
 * (characters/turn.js and src/canvas/page.js) and not by calling place.js.
 */
function displayed(object, lx, ly) {
  const { x, y, w, h } = object;
  const scaleX = Math.cos(((Number(object.turnY) || 0) * Math.PI) / 180);
  const scaleY = Math.cos(((Number(object.tipX) || 0) * Math.PI) / 180);
  let px = w / 2 + (lx - w / 2) * scaleX;
  let py = h + (ly - h) * scaleY;
  if (object.flipX) px = w - px;
  if (object.flipY) py = h - py;
  const rad = ((Number(object.rotation) || 0) * Math.PI) / 180;
  return {
    x: x + px * Math.cos(rad) - py * Math.sin(rad),
    y: y + px * Math.sin(rad) + py * Math.cos(rad),
  };
}

describe('the face and the figure bounds follow the drawn transforms', () => {
  it('mirrors the face when a character is upside-down', () => {
    const { comic } = twoPanelPage();
    const kid = blocky('char_a', 100, 200, 200, 400, null, { flipY: true });
    const face = characterFace(kid, comic);
    // A blocky kid's ink is its box: the face (w/2, 0.15 h) is drawn at
    // (100 + 100, 200 + 400 - 60) = (200, 540) upside-down.
    expect(face.x).toBeCloseTo(200, 5);
    expect(face.y).toBeCloseTo(540, 5);
  });

  it('turns a block-world face and figure bounds about the object\'s own x, y', () => {
    const { comic } = twoPanelPage();
    const figure = createObject('character', {
      characterId: 'char_c', x: 100, y: 100, w: 326, h: 978, rotation: 30,
    });
    const s = Math.min(326 / 300, 978 / 900);
    const inkH = Math.min(978, 542 * s);
    const inkY = Math.max(0, 978 * 0.98 - inkH);
    // The face is (163, inkY + 0.15 inkH) in the box, turned about (100, 100).
    const face = characterFace(figure, comic);
    const want = displayed(figure, 163, inkY + inkH * FACE_SHARE);
    expect(face.x).toBeCloseTo(want.x, 1);
    expect(face.y).toBeCloseTo(want.y, 1);
    // The ink's four corners, each turned about (100, 100).
    const corners = [
      displayed(figure, 0, inkY),
      displayed(figure, 326, inkY),
      displayed(figure, 326, inkY + inkH),
      displayed(figure, 0, inkY + inkH),
    ];
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const ink = characterInk(figure, comic);
    expect(ink.x).toBeCloseTo(Math.min(...xs), 5);
    expect(ink.y).toBeCloseTo(Math.min(...ys), 5);
    expect(ink.w).toBeCloseTo(Math.max(...xs) - Math.min(...xs), 5);
    expect(ink.h).toBeCloseTo(Math.max(...ys) - Math.min(...ys), 5);
  });

  it('squeezes the face from the feet when a character tips forward or back (tipX)', () => {
    const { comic } = twoPanelPage();
    const kid = blocky('char_a', 100, 200, 200, 400, null, { tipX: 30 });
    const face = characterFace(kid, comic);
    const k = Math.cos((30 * Math.PI) / 180);
    // The feet stay on the box's floor: y = 200 + 400 + (60 - 400) * cos 30.
    expect(face.x).toBeCloseTo(200, 5);
    expect(face.y).toBeCloseTo(200 + 400 + (60 - 400) * k, 1);
    const ink = characterInk(kid, comic);
    expect(ink.y).toBeCloseTo(200 + 400 + (0 - 400) * k, 5);
    expect(ink.h).toBeCloseTo(400 * k, 5);
  });

  it('narrows the figure about the middle across when a character turns (turnY)', () => {
    const { comic } = twoPanelPage();
    const kid = blocky('char_a', 100, 200, 200, 400, null, { turnY: 45 });
    const ink = characterInk(kid, comic);
    const half = 100 * Math.cos((45 * Math.PI) / 180);
    expect(ink.x).toBeCloseTo(200 - half, 5);
    expect(ink.w).toBeCloseTo(half * 2, 5);
  });

  it('reads an upside-down block-world figure from its head where it is drawn', () => {
    const { comic } = twoPanelPage();
    const upsideDown = createObject('character', {
      characterId: 'char_c', x: 100, y: 100, w: 326, h: 978, flipY: true,
    });
    const s = Math.min(326 / 300, 978 / 900);
    const inkH = Math.min(978, 542 * s);
    const inkY = Math.max(0, 978 * 0.98 - inkH);
    const face = characterFace(upsideDown, comic);
    // The face point is mirrored inside the box: y = 100 + 978 - (inkY + 0.15 inkH).
    expect(face.y).toBeCloseTo(100 + 978 - (inkY + inkH * FACE_SHARE), 1);
    const ink = characterInk(upsideDown, comic);
    expect(ink.y).toBeCloseTo(100 + 978 - (inkY + inkH), 5);
    expect(ink.h).toBeCloseTo(inkH, 5);
  });

  it('reads an existing bubble\'s tail with the bubble\'s own flip and rotation', () => {
    const { comic } = twoPanelPage();
    // A blocky kid at (100, 200), 200 x 400: any tail tip inside it talks for him.
    const kid = blocky('char_a', 100, 200, 200, 400);
    // A bubble turned 90 degrees about its own (300, 150): its tail at (150, 100)
    // is drawn at (300 - 100, 150 + 150) = (200, 300), on the kid.
    const turned = createObject('bubble', { text: 'Me!', x: 300, y: 150, w: 200, h: 100, rotation: 90, tail: { x: 150, y: 100 } });
    expect(characterHasBubble(kid, [turned], comic)).toBe(true);
    // The same bubble upside-down puts the tail at (300 + 150, 150 + (100 - 100)) = far right.
    const flipped = createObject('bubble', { text: 'Me!', x: 300, y: 150, w: 200, h: 100, flipY: true, tail: { x: 150, y: 100 } });
    expect(characterHasBubble(kid, [flipped], comic)).toBe(false);
  });
});

describe('the words the page itself draws', () => {
  it('lists the title bar and the story text box, and nothing for a blank page', () => {
    const { comic, page } = twoPanelPage();
    expect(pageWordRects(page, comic.page)).toEqual([]);
    page.titleBar = { text: 'Episode 1', color: '#7fd3ff' };
    page.narration = 'JJ finds a map.';
    const size = comic.page;
    expect(pageWordRects(page, size)).toEqual([
      { x: 0, y: 0, w: size.width, h: 110 },
      { x: 40, y: size.height - 40 - 420, w: size.width - 80, h: 420 },
    ]);
    // A dialogue line alone fills the story box too; a splash page has none.
    page.narration = '';
    page.dialogue = [{ speaker: 'JJ', text: 'Run!' }];
    expect(pageWordRects(page, size).filter((r) => r.h === 420)).toHaveLength(1);
    page.layout = 'splash';
    expect(pageWordRects(page, size).filter((r) => r.h === 420)).toHaveLength(0);
  });

  it('keeps a bubble off the title bar and the story text', () => {
    const { comic, page } = twoPanelPage();
    page.titleBar = { text: 'Episode 1', color: '#7fd3ff' };
    page.narration = 'JJ finds a map.';
    const size = comic.page;
    const captionBox = caption(40, 300, 1160, 900);
    page.objects.push(captionBox);
    const spot = bubblePlacement(comic, page, { selected: [], rememberedId: null });
    expect(spot).not.toBeNull();
    const titleBar = { x: 0, y: 0, w: size.width, h: 110 };
    const story = { x: 40, y: size.height - 40 - 420, w: size.width - 80, h: 420 };
    const drawn = { x: spot.x, y: spot.y, w: spot.w, h: spot.h, tail: spot.tail };
    expect(drawnCovers(drawn, titleBar)).toBe(false);
    expect(drawnCovers(drawn, story)).toBe(false);
    expect(drawnCovers(drawn, captionBox)).toBe(false);
    expect(wordOverlap({ x: spot.x, y: spot.y, w: spot.w, h: spot.h }, page.objects)).toBe(0);
    // Sanity: a full-size bubble at the top-left clear spot would sit on the title bar.
    expect(drawnCovers({ x: 410, y: 10, w: 420, h: 260, tail: { x: 80, y: 330 } }, titleBar)).toBe(true);
  });
});

describe('placing the bubble for a character', () => {
  it('puts it above the head, inside the character\'s panel, tail tip on the face', () => {
    const { comic, page, frames } = twoPanelPage();
    const frame = frames[0];
    const hero = blocky('char_a', 500, frame.y + frame.h - 300, 200, 280, frame.id);
    page.objects.push(hero, caption(80, frame.y + frame.h - 90, 260, 70));

    const spot = bubblePlacement(comic, page, { selected: [hero], rememberedId: null });
    const box = { x: spot.x, y: spot.y, w: spot.w, h: spot.h };
    expect(insideFrame(box, frame)).toBe(true);
    // Above the head: the bubble's bottom is above the top of the figure.
    const head = rotatedBounds(hero);
    expect(spot.y + spot.h).toBeLessThanOrEqual(head.y);
    // Tail tip exactly on the face.
    const tip = { x: spot.x + spot.tail.x, y: spot.y + spot.tail.y };
    const face = characterFace(hero, comic);
    expect(tip.x).toBeCloseTo(face.x, 1);
    expect(tip.y).toBeCloseTo(face.y, 1);
    // The face is in the top fifth of the character.
    expect(tip.y).toBeGreaterThanOrEqual(hero.y);
    expect(tip.y).toBeLessThanOrEqual(hero.y + hero.h * 0.2 + 0.01);
    expect(wordOverlap(box, page.objects)).toBe(0);
  });

  it('puts it beside the head when there is no room above', () => {
    const { comic, page, frames } = twoPanelPage();
    const frame = frames[0];
    // Standing at the very top of the panel: nothing fits above.
    const hero = blocky('char_a', 500, frame.y + 10, 180, 360, frame.id);
    page.objects.push(hero);
    const spot = bubblePlacement(comic, page, { selected: [hero], rememberedId: null });
    const box = { x: spot.x, y: spot.y, w: spot.w, h: spot.h };
    const body = rotatedBounds(hero);
    expect(insideFrame(box, frame)).toBe(true);
    expect(spot.y + spot.h).toBeGreaterThan(body.y + 20); // not above the head
    const onTheLeft = box.x + box.w <= body.x;
    const onTheRight = box.x >= body.x + body.w;
    expect(onTheLeft || onTheRight).toBe(true);
    const tip = { x: spot.x + spot.tail.x, y: spot.y + spot.tail.y };
    const face = characterFace(hero, comic);
    expect(tip.x).toBeCloseTo(face.x, 1);
    expect(tip.y).toBeCloseTo(face.y, 1);
  });

  it('never crosses the gutter and never covers other words, even turned ones', () => {
    const { comic, page, frames } = twoPanelPage();
    const frame = frames[0];
    const hero = blocky('char_a', 140, frame.y + 160, 180, 320, frame.id);
    // A big caption just above the head, and a turned sound word beside it.
    page.objects.push(
      hero,
      caption(120, frame.y + 10, 480, 120),
      createObject('sfx', { text: 'BANG!', x: 760, y: frame.y + 160, w: 180, h: 260, rotation: 70 }),
    );
    const spot = bubblePlacement(comic, page, { selected: [hero], rememberedId: null });
    const box = { x: spot.x, y: spot.y, w: spot.w, h: spot.h };
    expect(insideFrame(box, frame)).toBe(true);
    expect(wordOverlap(box, page.objects)).toBe(0);
    // The turned sound word really is what was kept clear of: its turned box
    // reaches further left than its plain box.
    const turned = rotatedBounds(page.objects[2]);
    expect(overlapArea(box, turned)).toBe(0);
    // Wholly inside this panel, never touching the second one.
    expect(box.y + box.h).toBeLessThanOrEqual(frames[1].y);
  });

  it('shrinks a crowded panel rather than cover a word', () => {
    const { comic, page, frames } = twoPanelPage();
    const frame = frames[0];
    const hero = blocky('char_a', frame.x + frame.w / 2 - 90, frame.y + frame.h - 320, 180, 300, frame.id);
    // Captions fill the band above the head and both sides of the panel.
    page.objects.push(
      hero,
      caption(frame.x + 20, frame.y + 20, frame.w - 40, 150),
      caption(frame.x + 20, frame.y + 200, 330, frame.h - 220),
      caption(frame.x + frame.w - 350, frame.y + 200, 330, frame.h - 220),
    );
    const spot = bubblePlacement(comic, page, { selected: [hero], rememberedId: null });
    const box = { x: spot.x, y: spot.y, w: spot.w, h: spot.h };
    expect(insideFrame(box, frame)).toBe(true);
    expect(wordOverlap(box, page.objects)).toBe(0);
    expect(spot.w).toBeLessThanOrEqual(DEFAULT_BUBBLE_W);
  });

  it('keeps its tail off a caption that sits between the free space and the face', () => {
    const { comic, page, frames } = twoPanelPage();
    const frame = frames[0];
    // The hero stands low in the panel. The caption lies across the top of the
    // head: under where an above-the-head bubble ends (y 420) and above the
    // face (y 468). A full-size bubble above the head has a clear body, but
    // the tail that reaches down to the face would run through the caption.
    const hero = blocky('char_a', 430, frame.y + frame.h - 260, 180, 240, frame.id);
    const captionBox = caption(450, frame.y + frame.h - 270, 160, 40);
    page.objects.push(hero, captionBox);
    const spot = bubblePlacement(comic, page, { selected: [hero], rememberedId: null });
    const box = { x: spot.x, y: spot.y, w: spot.w, h: spot.h };
    expect(insideFrame(box, frame)).toBe(true);
    expect(wordOverlap(box, page.objects)).toBe(0);
    // Nothing the bubble draws (body or tail) lands on the caption.
    expect(drawnCovers(spot, captionBox)).toBe(false);
    // Sanity: the full-size spot above the head would have crossed it, so the
    // tail really is what decided the new spot.
    const oldSpot = { x: 310, y: 160, w: 420, h: 260, tail: { x: 210, y: 308 } };
    expect(drawnCovers(oldSpot, captionBox)).toBe(true);
  });

  it('keeps existing bubbles and characters exactly where they were', () => {
    const { comic, page, frames } = twoPanelPage();
    const hero = blocky('char_a', 200, frames[0].y + 120, 180, 320, frames[0].id);
    const old = oldBubble(600, frames[0].y + 60, 200, 120, 700, frames[0].y + 200);
    page.objects.push(hero, old);
    const before = JSON.stringify(page.objects);
    bubblePlacement(comic, page, { selected: [hero], rememberedId: null });
    expect(JSON.stringify(page.objects)).toBe(before);
  });
});

describe('a page with no character', () => {
  it('keeps today\'s middle-of-the-page bubble when the page is blank', () => {
    const { comic, page } = twoPanelPage();
    const spot = bubblePlacement(comic, page, { selected: [], rememberedId: null });
    expect(spot).toEqual({
      x: Math.round((comic.page.width - Math.min(DEFAULT_BUBBLE_W, comic.page.width - 20)) / 2),
      y: Math.round((comic.page.height - Math.min(DEFAULT_BUBBLE_H, comic.page.height - 20)) / 2),
      w: Math.min(DEFAULT_BUBBLE_W, comic.page.width - 20),
      h: Math.min(DEFAULT_BUBBLE_H, comic.page.height - 20),
      tail: { x: 80, y: Math.min(DEFAULT_BUBBLE_H, comic.page.height - 20) + 70 },
    });
  });

  it('moves off a word that sits where the bubble always went', () => {
    const { comic, page } = twoPanelPage();
    // A caption right where the middle-of-page bubble lands.
    const spot0 = bubblePlacement(comic, page, { selected: [], rememberedId: null });
    const blocker = caption(spot0.x, spot0.y, spot0.w, spot0.h);
    page.objects.push(blocker);
    const spot = bubblePlacement(comic, page, { selected: [], rememberedId: null });
    const box = { x: spot.x, y: spot.y, w: spot.w, h: spot.h };
    expect(wordOverlap(box, page.objects)).toBe(0);
    expect(spot.x !== spot0.x || spot.y !== spot0.y || spot.w < spot0.w || spot.h < spot0.h).toBe(true);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeLessThanOrEqual(comic.page.width);
    expect(box.y + box.h).toBeLessThanOrEqual(comic.page.height);
  });
});

describe('when every spot already has words in it', () => {
  it('has no placement to offer, for a speaker or with nobody speaking', () => {
    const { comic, page, frames } = twoPanelPage();
    const frame = frames[0];
    const hero = blocky('char_a', frame.x + frame.w / 2 - 90, frame.y + frame.h - 300, 180, 300, frame.id);
    const full = caption(frame.x, frame.y, frame.w, frame.h);
    page.objects.push(hero, full);
    expect(bubblePlacement(comic, page, { selected: [hero], rememberedId: null })).toBeNull();
    // With no character at all, a page covered in words has no room either.
    const other = twoPanelPage([caption(0, 0, comic.page.width, comic.page.height)]);
    expect(bubblePlacement(other.comic, other.page, { selected: [], rememberedId: null })).toBeNull();
  });

  it('adds nothing, opens no undo step, and tells the child in the status line', () => {
    const { comic, page, frames } = twoPanelPage();
    const frame = frames[0];
    const hero = blocky('char_a', frame.x + frame.w / 2 - 90, frame.y + frame.h - 300, 180, 300, frame.id);
    const full = caption(frame.x, frame.y, frame.w, frame.h);
    page.objects.push(hero, full);
    const editor = new Editor({ comic });
    editor.setCurrentPage(page.id);
    editor.select([hero.id]);
    const before = JSON.stringify(page.objects);
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    document.addEventListener('app-message', listen);
    try {
      expect(addBubble(editor)).toBeNull();
    } finally {
      document.removeEventListener('app-message', listen);
    }
    expect(JSON.stringify(page.objects)).toBe(before);
    expect(editor.selection).toEqual([hero.id]);
    expect(editor.stack.undoLabel).toBeNull();
    expect(heard).toEqual([NO_ROOM_MESSAGE]);
    expect(NO_ROOM_MESSAGE).toBe('No room for a bubble here. Make the words smaller or pick another panel.');
  });
});

describe('the Bubble tool adds it as one Undo step', () => {
  it('adds the aimed bubble, selects it, and one Undo takes it off again', () => {
    const { comic, page, frames } = twoPanelPage();
    const hero = blocky('char_a', 500, frames[0].y + frames[0].h - 420, 200, 400, frames[0].id);
    const old = oldBubble(100, frames[0].y + 60, 200, 120, 200, frames[0].y + 200);
    page.objects.push(hero, old);
    const editor = new Editor({ comic });
    editor.setCurrentPage(page.id);
    editor.select([hero.id]);

    const bubble = addBubble(editor);
    expect(page.objects).toHaveLength(3);
    expect(editor.selection).toEqual([bubble.id]);
    expect(editor.stack.undoLabel).toBe('add bubble');
    const box = { x: bubble.x, y: bubble.y, w: bubble.w, h: bubble.h };
    expect(wordOverlap(box, page.objects.filter((o) => o.id !== bubble.id))).toBe(0);
    const tip = tipOf(bubble);
    expect(tip.x).toBeCloseTo(characterFace(hero, comic).x, 1);
    expect(tip.y).toBeCloseTo(characterFace(hero, comic).y, 1);
    // The old bubble is untouched.
    expect(page.objects[1]).toEqual(old);

    expect(editor.stack.undo()).toBe(true);
    expect(page.objects).toHaveLength(2);
    expect(page.objects.map((o) => o.id)).toEqual([hero.id, old.id]);
    expect(editor.stack.undoLabel).toBeNull();
  });
});
