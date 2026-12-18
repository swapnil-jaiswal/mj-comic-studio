/**
 * Wave 5, piece W13: the little map sticker in the blocky-basic pack, and the
 * sample's map leaning on the stone block in the "Look, a map!" panel.
 *
 * The art is checked as art a child can read: it uses only colours the pack's
 * other art or the app's palette already uses (the app's Tan for the paper,
 * the pack's own red for the X), has no words drawn in it, and is drawn in the
 * pack's own frame. The sample is a new sample only: sampleComic() builds it
 * fresh; a saved comic is never touched.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { sampleComic } from '../src/sample/sample.js';
import { validateComic } from '../src/format/comic.js';
import { rotatedBounds } from '../src/packages/shapes/bounds.js';
import { PALETTE } from '../src/packages/drawing/colours.js';

const PACK_ID = 'blocky-basic';
const PACK_DIR = new URL(`../public/packs/${PACK_ID}/`, import.meta.url);
const packOf = () => JSON.parse(readFileSync(new URL('pack.json', PACK_DIR), 'utf8'));
const svgOf = (name) => readFileSync(new URL(name, PACK_DIR), 'utf8');

/** Every colour the pack's OTHER art already paints with (the new map left out). */
function packColours() {
  const colours = new Set();
  const others = readdirSync(PACK_DIR).filter((f) => f.endsWith('.svg') && f !== 'map.svg');
  for (const file of others) {
    for (const match of svgOf(file).matchAll(/#[0-9a-f]{6}\b/gi)) colours.add(match[0].toLowerCase());
  }
  return colours;
}

/** The colours the app's own drawing palette already offers. */
const appColours = new Set(PALETTE.map((swatch) => swatch.color));

/** The overlap of two boxes, in square page units (0 when they do not touch). */
function overlap(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return Math.max(0, w) * Math.max(0, h);
}

/** The sample's story page and the top ("Look, a map!") panel, fresh each call. */
function storyTop() {
  const comic = sampleComic();
  const story = comic.pages.find((p) => p.kind === 'story');
  const top = story.panels[0];
  const inTop = story.objects.filter((o) => o.panelId === top.id);
  return { comic, story, top, inTop };
}

describe('W13: the blocky-basic map sticker', () => {
  it('is a sticker of the pack, with its own file beside the other stickers', () => {
    const pack = packOf();
    const item = pack.items.find((i) => i.id === 'map');
    expect(item).toBeTruthy();
    expect(item).toMatchObject({ kind: 'sticker', file: 'map.svg', width: 256, height: 256, recolourable: false });
    expect(item.tags).toContain('map');
    expect(readdirSync(PACK_DIR)).toContain(item.file);
  });

  it('is drawn in the pack frame like its other stickers, with no words in the art', () => {
    const svg = svgOf('map.svg');
    expect(svg.trim().startsWith('<svg')).toBe(true);
    expect(svg).toMatch(/viewBox="0 0 100 100"/);
    expect(svg).toMatch(/shape-rendering="crispEdges"/);
    // No words drawn in it: no text element, and no letter between tags.
    expect(svg).not.toMatch(/<(text|tspan)\b/i);
    for (const [, body] of svg.matchAll(/>([^<]+)</g)) expect(body.trim()).toBe('');
  });

  it('paints only with colours the pack\'s other art or the app already uses: tan paper, a red X', () => {
    const svg = svgOf('map.svg').toLowerCase();
    const pack = packColours();
    // The map's own file is never part of the comparison, so a brand-new colour
    // in it cannot vouch for itself. Each colour it paints must be painted by
    // another sticker in the pack (blocky-basic red is in acc-headphones.svg,
    // the ink in every outline) or be one of the app's palette (Tan).
    expect(pack.size).toBeGreaterThan(0);
    expect(pack.has('#e53935'), 'the pack already paints red').toBe(true);
    expect(pack.has('#1d1d1d'), 'the pack already paints its ink').toBe(true);
    expect(appColours.has('#d7b899'), 'the app palette already has Tan').toBe(true);
    const allowed = new Set([...pack, ...appColours]);
    for (const match of svg.matchAll(/#[0-9a-f]{6}\b/g)) expect(allowed.has(match[0]), match[0]).toBe(true);
    // The paper is the app's own Tan, and the X the pack's own red (the same
    // red as the headphones).
    expect(svg).toContain('#d7b899');
    expect(svg).toContain('#e53935');
    // The ink outline is the pack's own.
    expect(svg).toContain('#1d1d1d');
  });
});

describe('W13: the sample map leans on the stone block in "Look, a map!"', () => {
  it('is a sticker of the blocky-basic pack in the top panel, and the sample stays valid', () => {
    const { comic, story, top, inTop } = storyTop();
    expect(validateComic(comic)).toEqual({ ok: true, errors: [] });
    const map = inTop.find((o) => o.type === 'sticker' && o.assetRef === `${PACK_ID}/map`);
    expect(map, 'the map sticker is in the top panel').toBeTruthy();
    // Bound to its panel, like the stone block beside it.
    expect(map.panelId).toBe(top.id);
    expect(map.rotation).not.toBe(0); // it leans, rather than standing upright
    // Nothing of the old sample was removed: the stone block, bubble and JJ stay.
    expect(inTop.some((o) => o.type === 'sticker' && o.assetRef === `${PACK_ID}/block-stone`)).toBe(true);
    expect(inTop.some((o) => o.type === 'bubble' && o.text === 'Look, a map!')).toBe(true);
    expect(inTop.some((o) => o.type === 'character' && o.characterId === 'char_bw_jj')).toBe(true);
    expect(story.panels).toHaveLength(2);
  });

  it('fits inside its panel and covers neither the bubble nor JJ', () => {
    const { top, inTop } = storyTop();
    const map = inTop.find((o) => o.assetRef === `${PACK_ID}/map`);
    const box = rotatedBounds(map);
    expect(box.x).toBeGreaterThanOrEqual(top.x);
    expect(box.y).toBeGreaterThanOrEqual(top.y);
    expect(box.x + box.w).toBeLessThanOrEqual(top.x + top.w);
    expect(box.y + box.h).toBeLessThanOrEqual(top.y + top.h);
    const bubble = inTop.find((o) => o.type === 'bubble' && o.text === 'Look, a map!');
    const jj = inTop.find((o) => o.type === 'character' && o.characterId === 'char_bw_jj');
    expect(overlap(box, rotatedBounds(bubble))).toBe(0);
    expect(overlap(box, rotatedBounds(jj))).toBe(0);
  });

  it('touches the stone block like a map leaning on it', () => {
    const { inTop } = storyTop();
    const map = rotatedBounds(inTop.find((o) => o.assetRef === `${PACK_ID}/map`));
    const stone = rotatedBounds(inTop.find((o) => o.assetRef === `${PACK_ID}/block-stone`));
    const apartX = Math.max(0, Math.max(map.x - (stone.x + stone.w), stone.x - (map.x + map.w)));
    const apartY = Math.max(0, Math.max(map.y - (stone.y + stone.h), stone.y - (map.y + map.h)));
    expect(apartX, 'the map is next to the block, not across the panel').toBeLessThanOrEqual(4);
    expect(apartY, 'the map is beside the block, not above or below it').toBe(0);
    // It rests against the block's side, not on top of the whole block.
    expect(overlap(map, stone)).toBeLessThan(stone.w * stone.h * 0.25);
  });
});
