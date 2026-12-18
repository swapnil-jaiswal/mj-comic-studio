/**
 * W7: the page strip (src/canvas/pageStrip.js, src/ui/w2-R2.css,
 * src/ui/mobile-pages.css).
 *
 * P5: the laptop strip's five buttons (Page, Copy page, Move, Move, Delete
 * page N) are about 56 px tall and centred in the strip's row, while the page
 * pictures keep their size. Laptop query only.
 *
 * N1: the buttons never move when the app's message line shows or clears: a
 * stable slot waits for the note to the left of the buttons, in the same row,
 * and the note never covers the buttons or the page pictures.
 *
 * DeepSeek N1: a disabled Move (laptop and phone tray) keeps its arrow and
 * word readable in ink: the whole button is dimmed a little, not faded out.
 *
 * The laptop tests run on the 1366x768 project only; the phone tray check runs
 * on the phone projects only.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

const round = (n) => Math.round(n * 10) / 10;

/** Nothing overlaps anything else that must stay readable. */
function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * The strip and everything in it, in window pixels.
 * @param {import('@playwright/test').Page} page
 */
async function places(page) {
  return page.evaluate(() => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const strip = document.querySelector('#pages');
    const stripStyle = getComputedStyle(strip);
    const px = (v) => Number.parseFloat(v) || 0;
    const scroller = document.querySelector('#pages .pages-scroll');
    const slot = document.querySelector('#pages .pages-note-slot');
    const pinned = document.querySelector('#pages .pages-pinned');
    const status = document.querySelector('#status');
    return {
      window: { width: window.innerWidth, height: window.innerHeight },
      strip: {
        ...box(strip),
        innerTop: strip.getBoundingClientRect().top + px(stripStyle.paddingTop) + px(stripStyle.borderTopWidth),
        innerBottom: strip.getBoundingClientRect().bottom - px(stripStyle.paddingBottom) - px(stripStyle.borderBottomWidth),
      },
      scroller: scroller ? box(scroller) : null,
      slot: slot ? { ...box(slot), hidden: slot.hidden } : null,
      pinned: pinned ? box(pinned) : null,
      actions: [...document.querySelectorAll('.page-action')].map((b) => {
        const style = getComputedStyle(b);
        return {
          text: b.textContent.trim(),
          name: b.getAttribute('aria-label') || '',
          disabled: b.disabled,
          inScroller: Boolean(b.closest('.pages-scroll')),
          color: style.color,
          opacity: Number.parseFloat(style.opacity),
          ...box(b),
        };
      }),
      thumbs: [...document.querySelectorAll('.page-thumb')].map((b) => ({ ...box(b) })),
      status: status && !status.hidden && status.getBoundingClientRect().width > 0 ? box(status) : null,
    };
  });
}

/** Contrast ratio of ink colour drawn at `opacity` over white. */
function contrastOnWhite(color, opacity) {
  const parts = color.match(/rgba?\(([^)]+)\)/);
  const [r, g, b] = parts[1].split(',').slice(0, 3).map((v) => Number.parseFloat(v));
  const blend = (c) => c * opacity + 255 * (1 - opacity);
  const lum = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lum(blend(r)) + 0.7152 * lum(blend(g)) + 0.0722 * lum(blend(b));
  return (1.05) / (L + 0.05);
}

test.describe('W7 on the laptop strip (1366x768)', () => {
  test.use({ viewport: { width: 1366, height: 768 }, hasTouch: false, isMobile: false });

  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop strip only (${testInfo.project.name})`);
    await page.addInitScript(() => {
      try {
        localStorage.setItem('comic-studio.install-note-seen', '1');
        localStorage.setItem('comic-studio.sample-note-seen', '1');
      } catch { /* harmless */ }
    });
  });

  async function ready(page) {
    await page.goto('./');
    await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.page-thumb')).toHaveCount(3);
  }

  test('P5: the five strip buttons are 56 px tall and centred; the pictures keep their size', async ({ page }) => {
    await ready(page);
    const now = await places(page);
    expect(now.actions).toHaveLength(5);

    for (const action of now.actions) {
      expect(action.height, `${action.text} is about 56 px tall`).toBeGreaterThanOrEqual(54.5);
      expect(action.height, `${action.text} is about 56 px tall`).toBeLessThanOrEqual(57.5);
      // Centred in the strip's own row.
      const stripMid = (now.strip.innerTop + now.strip.innerBottom) / 2;
      const buttonMid = (action.top + action.bottom) / 2;
      expect(Math.abs(buttonMid - stripMid), `${action.text} is centred in the strip`).toBeLessThanOrEqual(1);
      expect(action.top, `${action.text} starts inside the strip`).toBeGreaterThanOrEqual(now.strip.top);
      expect(action.bottom, `${action.text} ends inside the strip`).toBeLessThanOrEqual(now.strip.bottom);
      expect(action.width, `${action.text} is still a 44 px target`).toBeGreaterThanOrEqual(44);
    }

    // The page pictures keep their full size: 4.6rem wide and the strip's
    // whole inner height (the old buttons were nearly as tall as the pictures).
    for (const thumb of now.thumbs) {
      expect(thumb.width, 'the picture keeps its 4.6rem width').toBeGreaterThanOrEqual(72);
      expect(thumb.width).toBeLessThanOrEqual(75);
      expect(thumb.height, 'the picture keeps its height').toBeGreaterThanOrEqual(90);
      expect(thumb.height, 'the picture is still much taller than a button').toBeGreaterThan(now.actions[0].height + 20);
      expect(thumb.top, 'the picture still starts at the strip').toBeGreaterThanOrEqual(now.strip.top);
      expect(thumb.bottom, 'the picture still ends inside the strip').toBeLessThanOrEqual(now.strip.bottom);
    }
  });

  test('N1: the buttons never move when the message line shows and clears; the slot opens only while a note shows', async ({ page }) => {
    await ready(page);
    const before = await places(page);
    // Opus MEDIUM 5: with no note on screen the slot takes no room at all, so
    // the pictures have the whole strip; the buttons are pinned at the right.
    expect(before.slot, 'the laptop strip has a note slot element').not.toBeNull();
    expect(before.slot.hidden, 'no note: the slot does not take room').toBe(true);
    expect(before.slot.width).toBe(0);
    expect(before.scroller.right).toBeLessThanOrEqual(before.pinned.left + 0.5);

    // A long sticky note, like a refused save.
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('app-message', {
      detail: { message: 'Your comic could not be saved in this browser. Please use "Save file" now.', sticky: true },
    })));
    await expect(page.locator('#status')).toBeVisible();
    await expect.poll(async () => (await places(page)).status !== null).toBe(true);
    // Give the strip a beat to settle (MutationObserver / ResizeObserver).
    await page.waitForTimeout(100);
    const after = await places(page);

    // The slot opens in the row, up to the note's widest size (26rem = 416 px)
    // and never wider than the strip can spare beside the buttons.
    expect(after.slot.hidden, 'a note is showing: the slot opens').toBe(false);
    expect(after.slot.width, 'the slot fits the note').toBeGreaterThanOrEqual(400);
    expect(after.slot.width).toBeLessThanOrEqual(416.5);
    expect(after.scroller.right).toBeLessThanOrEqual(after.slot.left + 0.5);
    expect(after.slot.right).toBeLessThanOrEqual(after.pinned.left + 0.5);
    // The pictures still keep their room beside the note (two pictures' worth).
    expect(after.scroller.width, 'two page pictures still fit beside the note').toBeGreaterThanOrEqual(180);
    // The note taking room shrinks the scrolling row, not the buttons.
    expect(before.scroller.width, 'with no note the pictures have more room').toBeGreaterThan(after.scroller.width + 100);

    // Every button is exactly where it was before the note appeared.
    expect(after.actions.map((a) => [round(a.left), round(a.top), round(a.width), round(a.height)]))
      .toEqual(before.actions.map((a) => [round(a.left), round(a.top), round(a.width), round(a.height)]));
    expect(round(after.pinned.left)).toBe(round(before.pinned.left));
    expect(round(after.pinned.right)).toBe(round(before.pinned.right));

    // The note sits in the slot, in the strip's own row...
    const note = after.status;
    expect(note, 'the note is on screen').not.toBeNull();
    expect(note.top, 'the note is in the strip row').toBeGreaterThanOrEqual(after.strip.top - 0.5);
    expect(note.bottom, 'the note is on screen, inside the strip').toBeLessThanOrEqual(after.strip.bottom + 0.5);
    expect(note.left, 'the note stays inside its slot (not over the pictures)').toBeGreaterThanOrEqual(after.slot.left - 0.5);
    expect(note.right, 'the note stays inside its slot (not over the buttons)').toBeLessThanOrEqual(after.slot.right + 0.5);
    // ...never covering a button or a page picture.
    for (const action of after.actions) {
      expect(overlaps(action, note), `${action.text} is not covered by the note`).toBe(false);
    }
    expect(overlaps(after.scroller, note), 'the note is not over the scrolling pictures').toBe(false);
    for (const thumb of after.thumbs) {
      expect(overlaps(thumb, note), 'no page picture is covered by the note').toBe(false);
    }

    // Clearing the note leaves the buttons exactly where they were too, and
    // closes the slot again so the pictures get their room back.
    await page.locator('#status').getByRole('button', { name: 'Hide this message' }).click();
    await expect(page.locator('#status')).toBeHidden();
    await page.waitForTimeout(100);
    const cleared = await places(page);
    expect(cleared.status).toBeNull();
    expect(cleared.slot.hidden, 'no note: the slot closes again').toBe(true);
    expect(cleared.slot.width).toBe(0);
    expect(round(cleared.scroller.width)).toBe(round(before.scroller.width));
    expect(cleared.actions.map((a) => [round(a.left), round(a.top), round(a.width), round(a.height)]))
      .toEqual(before.actions.map((a) => [round(a.left), round(a.top), round(a.width), round(a.height)]));
  });

  test('tablet (1024x768): the slot closes, the lone 🗑️ stays, and the note sits just above the strip', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await ready(page);
    const now = await places(page);
    expect(now.slot.hidden, 'no room for the slot on a tablet').toBe(true);
    expect(now.slot.width).toBe(0);

    // The tablet keeps its lone trash can (the words are hidden, not dropped).
    const del = await page.locator('#pages [data-page-action="delete"]').evaluate((b) => ({
      words: getComputedStyle(b.querySelector('.page-delete-words')).display,
      text: b.innerText.trim(),
      right: b.getBoundingClientRect().right,
    }));
    expect(del.words).toBe('none');
    expect(del.text).toBe('🗑️');
    expect(del.right).toBeLessThanOrEqual(now.strip.right + 0.5);

    // Every button stays inside the strip, on screen.
    for (const action of now.actions) {
      expect(action.left, `${action.text} stays on screen`).toBeGreaterThanOrEqual(now.strip.left);
      expect(action.right, `${action.text} stays inside the strip`).toBeLessThanOrEqual(now.strip.right + 0.5);
    }

    // The buttons do not move when a note shows either.
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('app-message', {
      detail: { message: 'Your comic could not be saved in this browser. Please use "Save file" now.', sticky: true },
    })));
    await expect(page.locator('#status')).toBeVisible();
    await expect.poll(async () => (await places(page)).status !== null).toBe(true);
    await page.waitForTimeout(100);
    const after = await places(page);
    expect(after.actions.map((a) => [round(a.left), round(a.top)]))
      .toEqual(now.actions.map((a) => [round(a.left), round(a.top)]));

    // Sol M6: with no slot in the row the note sits just above the strip (same
    // look), so it covers neither the pinned buttons nor the page pictures.
    const note = after.status;
    expect(note, 'the note is on screen').not.toBeNull();
    expect(note.bottom, 'the note ends above the strip').toBeLessThanOrEqual(after.strip.top - 0.5);
    expect(note.top, 'the whole note is on screen').toBeGreaterThanOrEqual(0);
    expect(note.left, 'the whole note is inside the window').toBeGreaterThanOrEqual(0);
    expect(note.right).toBeLessThanOrEqual(after.window.width + 0.5);
    for (const action of after.actions) {
      expect(overlaps(action, note), `${action.text} is not covered by the note`).toBe(false);
    }
    expect(overlaps(after.pinned, note), 'the pinned buttons are not covered by the note').toBe(false);
    expect(overlaps(after.scroller, note), 'the scrolling pictures are not covered by the note').toBe(false);
    for (const thumb of after.thumbs) {
      expect(overlaps(thumb, note), 'no page picture is covered by the note').toBe(false);
    }
  });

  test('tablet held upright (768x1024): the note sits just above the strip, clear of buttons and pictures', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await ready(page);
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('app-message', {
      detail: { message: 'Your comic could not be saved in this browser. Please use "Save file" now.', sticky: true },
    })));
    await expect(page.locator('#status')).toBeVisible();
    await expect.poll(async () => (await places(page)).status !== null).toBe(true);
    await page.waitForTimeout(100);
    const now = await places(page);
    expect(now.slot.hidden, 'no room for the slot at 768 px').toBe(true);
    const note = now.status;
    expect(note, 'the note is on screen').not.toBeNull();
    expect(note.bottom, 'the note ends above the strip').toBeLessThanOrEqual(now.strip.top - 0.5);
    expect(note.top, 'the whole note is on screen').toBeGreaterThanOrEqual(0);
    expect(note.left, 'the whole note is inside the window').toBeGreaterThanOrEqual(0);
    expect(note.right).toBeLessThanOrEqual(now.window.width + 0.5);
    for (const action of now.actions) {
      expect(overlaps(action, note), `${action.text} is not covered by the note`).toBe(false);
    }
    expect(overlaps(now.pinned, note), 'the pinned buttons are not covered by the note').toBe(false);
    expect(overlaps(now.scroller, note), 'the scrolling pictures are not covered by the note').toBe(false);
    for (const thumb of now.thumbs) {
      expect(overlaps(thumb, note), 'no page picture is covered by the note').toBe(false);
    }
  });

  test('DeepSeek LOW: a phone window turned into the laptop window places the note in its slot at once', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto('./');
    await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.page-thumb')).toHaveCount(3);
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('app-message', {
      detail: { message: 'Your comic could not be saved in this browser. Please use "Save file" now.', sticky: true },
    })));
    await expect(page.locator('#status')).toBeVisible();
    // Back to the laptop window: the strip, its slot and the note's place are
    // made straight away, not on the next message.
    await page.setViewportSize({ width: 1366, height: 768 });
    await expect.poll(async () => (await places(page)).slot.hidden).toBe(false);
    await page.waitForTimeout(100);
    const now = await places(page);
    expect(now.status, 'the note is still on screen').not.toBeNull();
    expect(now.slot.width, 'the slot is open').toBeGreaterThanOrEqual(400);
    expect(now.slot.width).toBeLessThanOrEqual(416.5);
    expect(now.status.left).toBeGreaterThanOrEqual(now.slot.left - 0.5);
    expect(now.status.right).toBeLessThanOrEqual(now.slot.right + 0.5);
    expect(now.status.top).toBeGreaterThanOrEqual(now.strip.top - 0.5);
    expect(now.status.bottom).toBeLessThanOrEqual(now.strip.bottom + 0.5);
    for (const action of now.actions) {
      expect(overlaps(action, now.status), `${action.text} is not covered`).toBe(false);
    }
  });

  test('DeepSeek N1: a disabled Move keeps its arrow and word readable in ink on the laptop', async ({ page }) => {
    await ready(page);
    const now = await places(page);
    const left = now.actions.find((a) => a.name === 'Move this page left');
    const right = now.actions.find((a) => a.name === 'Move this page right');
    expect(left.disabled, 'Move left is disabled on page 1').toBe(true);
    expect(left.text).toBe('⬅️ Move');
    expect(right.disabled).toBe(false);

    // Ink colour, whole button dimmed a little, still clearly readable.
    expect(left.color).toBe('rgb(29, 29, 29)');
    expect(left.opacity, 'the disabled button is dimmed').toBeGreaterThanOrEqual(0.55);
    expect(left.opacity, 'the disabled button is not faded away').toBeLessThanOrEqual(0.8);
    expect(contrastOnWhite(left.color, left.opacity), 'the arrow and word read clearly').toBeGreaterThanOrEqual(4.5);
    expect(right.opacity, 'the enabled Move keeps full ink').toBe(1);
    // Still a 56 px tall target.
    expect(left.height).toBeGreaterThanOrEqual(54.5);
    expect(left.height).toBeLessThanOrEqual(57.5);
  });
});

test.describe('W7 on the phone tray', () => {
  test('DeepSeek N1: the disabled Move keeps its arrow and word readable in ink; the tray keeps its own size', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === LAPTOP_PROJECT, 'a phone\'s tray only (the laptop strip is checked above)');
    const size = page.viewportSize();
    test.skip(!size || !(size.width <= 700 || size.height <= 500), `a phone window only (${testInfo.project.name})`);

    await page.goto('./');
    await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('comic:open-pages')));
    await expect(page.locator('#pages')).toHaveAttribute('data-open', 'true');
    await page.waitForTimeout(300); // the tray slide (0.18 s)

    const info = await page.evaluate(() => {
      const b = document.querySelector('#pages [data-page-action="left"]');
      const style = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      return {
        disabled: b.disabled,
        text: b.textContent.trim(),
        color: style.color,
        opacity: Number.parseFloat(style.opacity),
        height: r.height,
        width: r.width,
      };
    });
    expect(info.disabled, 'Move left is disabled on page 1').toBe(true);
    expect(info.text).toBe('⬅️ Move left');
    expect(info.color).toBe('rgb(29, 29, 29)');
    expect(info.opacity, 'the disabled button is dimmed').toBeGreaterThanOrEqual(0.55);
    expect(info.opacity, 'the disabled button is not faded away').toBeLessThanOrEqual(0.8);
    expect(contrastOnWhite(info.color, info.opacity), 'the arrow and word read clearly').toBeGreaterThanOrEqual(4.5);
    // The phone tray is unchanged apart from the disabled look: its own 44 px
    // button, not the laptop's 56 px one.
    expect(info.height).toBeGreaterThanOrEqual(44);
    expect(info.height).toBeLessThanOrEqual(54);
  });
});
