// @vitest-environment jsdom
/**
 * Wave 2 R12, item C28: the "WOW" on every look tile.
 *
 * The picture a tile shows is drawn by the app's own title renderer, from the
 * look alone, and drawn once: opening the panel a second time must not draw it
 * again. No canvas is needed here - the drawing is handed in - so these tests
 * say what is drawn and how often, and the browser test
 * (e2e-mobile/w2-R12-fancy-looks.spec.js) says that the real drawing works.
 */
import { describe, it, expect } from 'vitest';
import { FANCY_LOOKS, defaultFancy } from '../src/packages/captions/fancy/looks.js';
import {
  PREVIEW_H, PREVIEW_TEXT, PREVIEW_W, forgetLookPreviews, lookPreviewPicture,
  lookPreviewObject, lookPreviewUrl,
} from '../src/packages/captions/fancy/lookPreview.js';

/** A stand-in for the Fabric drawing: counts how often it is asked. */
function counter(url = 'data:image/png;base64,AAAA') {
  const calls = [];
  const render = (object) => {
    calls.push(object);
    return url;
  };
  return { calls, render };
}

describe('the look preview', () => {
  it('draws the word WOW in the look, at the tile\'s own box', () => {
    for (const look of FANCY_LOOKS) {
      const object = lookPreviewObject(look.id);
      expect(object.text).toBe(PREVIEW_TEXT);
      expect(PREVIEW_TEXT).toBe('WOW');
      expect(object.type).toBe('caption');
      expect(object.fancy).toEqual(defaultFancy(look.id));
      expect(object.w).toBe(PREVIEW_W);
      expect(object.h).toBe(PREVIEW_H);
      expect(object.id).toContain(look.id);
    }
  });

  it('starts each look at that look\'s own colours, not at Hero\'s', () => {
    expect(lookPreviewObject('hero').fancy.colours).toBe('gold');
    expect(lookPreviewObject('ribbon').fancy).toMatchObject({ look: 'ribbon', colours: 'gold', curve: 0 });
    expect(lookPreviewObject('spooky').fancy).toMatchObject({ look: 'spooky', colours: 'green' });
    expect(lookPreviewObject('cool').fancy).toMatchObject({ look: 'cool', colours: 'blue' });
  });

  it('draws each look once, however often it is asked', async () => {
    forgetLookPreviews();
    const { calls, render } = counter('data:image/png;base64,ONCE');
    expect(await lookPreviewUrl('hero', render)).toBe('data:image/png;base64,ONCE');
    expect(await lookPreviewUrl('hero', render)).toBe('data:image/png;base64,ONCE');
    expect(calls.length).toBe(1);
    // A second look is its own drawing, and the first one is still kept.
    const second = counter('data:image/png;base64,TWICE');
    expect(await lookPreviewUrl('cool', second.render)).toBe('data:image/png;base64,TWICE');
    expect(second.calls.length).toBe(1);
    expect(await lookPreviewUrl('hero', render)).toBe('data:image/png;base64,ONCE');
    expect(calls.length).toBe(1);
    forgetLookPreviews();
  });

  it('asks once while the first drawing is still in flight', async () => {
    forgetLookPreviews();
    const calls = [];
    let finish = null;
    const slow = (object) => {
      calls.push(object);
      return new Promise((resolve) => {
        finish = () => resolve('data:image/png;base64,SLOW');
      });
    };
    const first = lookPreviewUrl('spooky', slow);
    const again = lookPreviewUrl('spooky', slow);
    // The drawing starts on the next turn of the loop, so let it start first.
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish();
    expect(await first).toBe('data:image/png;base64,SLOW');
    expect(await again).toBe('data:image/png;base64,SLOW');
    expect(calls.length).toBe(1);
    forgetLookPreviews();
  });

  it('a drawing that fails leaves the tile standing with no picture', async () => {
    forgetLookPreviews();
    const broken = () => {
      throw new Error('no canvas today');
    };
    expect(await lookPreviewUrl('ribbon', broken)).toBe(null);
    // Nothing was kept, so a later ask tries again rather than staying empty.
    const { calls, render } = counter('data:image/png;base64,LATER');
    expect(await lookPreviewUrl('ribbon', render)).toBe('data:image/png;base64,LATER');
    expect(calls.length).toBe(1);
    forgetLookPreviews();
  });

  it('the picture says nothing to a screen reader: the look\'s name is beside it', () => {
    forgetLookPreviews();
    const img = lookPreviewPicture('hero');
    expect(img.tagName).toBe('IMG');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('aria-hidden')).toBe('true');
    expect(img.className).toContain('w2-r12-look-pic');
    forgetLookPreviews();
  });
});
