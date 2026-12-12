/**
 * C3: the laptop page strip keeps its buttons where a child can find them.
 *
 * The strip used to be one scrolling row: the pictures and then ➕ Page, Copy,
 * the two arrows and 🗑️, all inside the same scroller. From about eleven pages
 * the buttons sat off the right-hand edge, and every page the child added
 * pushed them further away -- so the way to add, copy, move or delete a page
 * disappeared exactly when a comic got long enough to need it.
 *
 * Now the pictures scroll on their own (src/ui/w2-R2.css: `.pages-scroll`) and
 * those five buttons are pinned at the right-hand end (`.pages-pinned`), where
 * no length of comic can move them. The arrows also say which way they go.
 *
 * This file measures the strip at 3, 12 and 30 pages, and checks that the
 * pictures never take the buttons with them, that the page the child moves to
 * is brought into view without a glide when they have asked for less motion,
 * that a rebuild of the strip (an undo, a moved page) leaves the pictures
 * where they were scrolled to, and that the app's message line never sits over
 * the buttons.
 *
 * A laptop-only spec: at 1366x768 the strip is the row along the bottom, and a
 * phone has the Pages tray instead (e2e-mobile/mob-pages.spec.js, unchanged).
 * The phone projects run this file and skip it, so the whole suite still runs.
 */
import { test, expect } from '@playwright/test';

/** The laptop the app is made for. */
const SCREEN = { width: 1366, height: 768 };

test.skip(
  ({ viewport }) => !viewport || viewport.width !== SCREEN.width || viewport.height !== SCREEN.height,
  'the laptop page strip is the 1366x768 row; a phone shows the Pages tray instead (mob-pages.spec.js)',
);

const round = (n) => Math.round(n * 10) / 10;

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
    const scroller = document.querySelector('#pages .pages-scroll');
    const pinned = document.querySelector('#pages .pages-pinned');
    const status = document.querySelector('#status');
    return {
      window: { width: window.innerWidth, height: window.innerHeight },
      strip: box(strip),
      scroller: scroller
        ? { ...box(scroller), scrollLeft: scroller.scrollLeft, scrollWidth: scroller.scrollWidth, clientWidth: scroller.clientWidth }
        : null,
      pinned: pinned ? box(pinned) : null,
      // Every button that changes the pages, and which box it is in.
      actions: [...document.querySelectorAll('.page-action')].map((b) => ({
        text: b.textContent,
        name: b.getAttribute('aria-label') || '',
        title: b.title,
        inScroller: Boolean(b.closest('.pages-scroll')),
        ...box(b),
      })),
      thumbs: [...document.querySelectorAll('.page-thumb')].map((b) => ({
        id: b.dataset.pageId,
        current: b.getAttribute('aria-current') === 'true',
        inScroller: Boolean(b.closest('.pages-scroll')),
        ...box(b),
      })),
      status: status && !status.hidden ? box(status) : null,
    };
  });
}

/** Add pages through ➕ Page, one at a time, as a child does. */
async function addPages(page, count) {
  const before = await page.locator('.page-thumb').count();
  for (let i = 0; i < count; i += 1) {
    await page.locator('.page-add').click();
    await expect(page.locator('.page-thumb')).toHaveCount(before + i + 1);
  }
}

/** The current page's picture is whole inside the scrolling row. */
async function expectCurrentInView(page) {
  await expect
    .poll(async () => {
      const now = await places(page);
      const current = now.thumbs.find((thumb) => thumb.current);
      if (!current || !now.scroller) return 'no current page';
      const inside = current.left >= now.scroller.left - 1 && current.right <= now.scroller.right + 1;
      return inside ? 'in view' : `out: picture ${round(current.left)}-${round(current.right)}, row ${round(now.scroller.left)}-${round(now.scroller.right)}`;
    })
    .toBe('in view');
}

/** Nothing on the strip overlaps anything else that must stay readable. */
function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

test('3 pages: the buttons are pinned at the right end, beside the pictures', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  await expect(page.locator('.page-thumb')).toHaveCount(3);
  const now = await places(page);

  // The two halves of the strip: pictures on the left, buttons on the right.
  expect(now.scroller, 'the laptop strip has a scrolling row of pictures').not.toBeNull();
  expect(now.pinned, 'the laptop strip has a pinned row of buttons').not.toBeNull();
  expect(now.thumbs.every((thumb) => thumb.inScroller), 'every page picture is in the scrolling row').toBe(true);
  expect(now.actions.every((action) => action.inScroller === false), 'no page button is in the scrolling row').toBe(true);
  expect(now.scroller.right, 'the pictures stop before the buttons start').toBeLessThanOrEqual(now.pinned.left);

  // Pinned at the right-hand end: the last button ends at the strip's own
  // padding, and the row starts far enough right that the pictures are the
  // only thing that could ever be under it.
  expect(round(now.pinned.right)).toBe(round(now.strip.right - 8));
  expect(now.pinned.left).toBeGreaterThan(now.strip.left + now.strip.width / 2);

  // Everything is on screen, inside the strip, and a big enough tap target.
  for (const action of now.actions) {
    expect(action.bottom, `${action.text} ends inside the window`).toBeLessThanOrEqual(now.window.height);
    expect(action.top, `${action.text} starts inside the strip`).toBeGreaterThanOrEqual(now.strip.top);
    expect(action.bottom, `${action.text} ends inside the strip`).toBeLessThanOrEqual(now.strip.bottom);
    expect(action.width, `${action.text} is a 44 px target`).toBeGreaterThanOrEqual(44);
    expect(action.height, `${action.text} is a 44 px target`).toBeGreaterThanOrEqual(44);
  }

  // With three pages there is nothing to scroll: the pictures simply sit there.
  expect(now.scroller.scrollWidth).toBeLessThanOrEqual(now.scroller.clientWidth + 1);
  expect(now.scroller.scrollLeft).toBe(0);
});

test('the two arrows say which way they go, and keep the names they always had', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  const now = await places(page);
  const left = now.actions.find((action) => action.name === 'Move this page left');
  const right = now.actions.find((action) => action.name === 'Move this page right');
  expect(left, 'there is a "Move this page left" button').toBeTruthy();
  expect(right, 'there is a "Move this page right" button').toBeTruthy();
  // The words on the button now say which way it moves...
  expect(left.text).toBe('⬅️ Move');
  expect(right.text).toBe('Move ➡️');
  // ...and the names a screen reader reads, and the tooltip a grown-up sees,
  // are the ones the protected checks and the app already used.
  expect(left.title).toBe('Move this page left');
  expect(right.title).toBe('Move this page right');
  await expect(page.getByRole('button', { name: 'Move this page left' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move this page right' })).toBeVisible();
});

test('12 pages: only the pictures scroll, and the buttons do not move', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  await expect(page.locator('.page-thumb')).toHaveCount(3);
  const three = await places(page);

  await addPages(page, 9);
  await expect(page.locator('.page-thumb')).toHaveCount(12);
  await expectCurrentInView(page);
  const twelve = await places(page);

  // Twelve pictures no longer fit: the scrolling row overflows, and it is the
  // only thing in the strip that does. The last pictures are past its right
  // edge (the strip has not needed to slide yet: the child is on page 10).
  expect(twelve.scroller.scrollWidth, 'the pictures are wider than the row').toBeGreaterThan(twelve.scroller.clientWidth);
  expect(twelve.thumbs.at(-1).right, 'the last picture is past the end of the row')
    .toBeGreaterThan(twelve.scroller.right);

  // The buttons are where they were with three pages: same box, same place.
  expect(round(twelve.pinned.left)).toBe(round(three.pinned.left));
  expect(round(twelve.pinned.right)).toBe(round(three.pinned.right));
  expect(twelve.actions.map((action) => round(action.left)))
    .toEqual(three.actions.map((action) => round(action.left)));

  // Scrolling the pictures to the far end moves the pictures and nothing else.
  const scroller = page.locator('.pages-scroll');
  await scroller.hover();
  await page.mouse.wheel(-5000, 0);
  await expect.poll(async () => (await places(page)).scroller.scrollLeft).toBe(0);
  await page.mouse.wheel(5000, 0);
  await expect.poll(async () => {
    const now = await places(page);
    return now.scroller.scrollLeft > 0 && now.scroller.scrollLeft >= now.scroller.scrollWidth - now.scroller.clientWidth - 1;
  }).toBe(true);
  const scrolled = await places(page);
  expect(scrolled.actions.map((action) => round(action.left)), 'the buttons did not scroll with the pictures')
    .toEqual(three.actions.map((action) => round(action.left)));
});

test('30 pages: a new page brings its own picture into view', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  await addPages(page, 27);
  await expect(page.locator('.page-thumb')).toHaveCount(30);
  await expectCurrentInView(page);

  // Back to the first page, so the pictures are scrolled as far left as they go
  await page.locator('.pages-scroll').hover();
  await page.mouse.wheel(-20000, 0);
  await expect.poll(async () => (await places(page)).scroller.scrollLeft).toBe(0);
  const before = await places(page);

  // ➕ Page puts the new page after the current one and takes the child to it:
  // its picture is at the far end of thirty, so the strip slides along.
  await page.locator('.page-add').click();
  await expect(page.locator('.page-thumb')).toHaveCount(31);
  await expectCurrentInView(page);
  const after = await places(page);
  expect(after.scroller.scrollLeft, 'the strip slid along with the new page').toBeGreaterThan(before.scroller.scrollLeft);
  // Thirty-one pages later the buttons are still exactly where they were.
  expect(after.actions.map((action) => round(action.left)))
    .toEqual(before.actions.map((action) => round(action.left)));
});

test.describe('a child who has asked for less movement', () => {
  test.use({ reducedMotion: 'reduce' });

  test('30 pages: the strip jumps to the new page instead of gliding', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
    await addPages(page, 27);
    await expect(page.locator('.page-thumb')).toHaveCount(30);
    await page.locator('.pages-scroll').hover();
    await page.mouse.wheel(-20000, 0);
    await expect.poll(async () => (await places(page)).scroller.scrollLeft).toBe(0);

    await page.locator('.page-add').click();
    await expect(page.locator('.page-thumb')).toHaveCount(31);
    // No glide: the strip is already there, on the very next frame.
    const now = await places(page);
    expect(now.scroller.scrollLeft, 'the strip is already at the new page').toBeGreaterThan(0);
    const current = now.thumbs.find((thumb) => thumb.current);
    expect(current.left, 'the new page is on screen straight away').toBeGreaterThanOrEqual(now.scroller.left - 1);
    expect(current.right).toBeLessThanOrEqual(now.scroller.right + 1);
  });
});

test('30 pages: a rebuilt strip leaves the pictures where the child scrolled them', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  await addPages(page, 27);
  await expect(page.locator('.page-thumb')).toHaveCount(30);

  // Back to the first page (the picture the child is on), then scroll the
  // pictures away from it, the way a trackpad does.
  await page.locator('.pages-scroll').hover();
  await page.mouse.wheel(-20000, 0);
  await expect.poll(async () => (await places(page)).scroller.scrollLeft).toBe(0);
  await page.locator('.page-thumb').first().click();
  await expect(page.locator('.page-thumb[aria-current="true"] span')).toHaveText('1');
  await page.locator('.pages-scroll').hover();
  await page.mouse.wheel(900, 0);
  await expect.poll(async () => (await places(page)).scroller.scrollLeft).toBeGreaterThan(300);

  const before = await places(page);
  // A page somewhere in the middle: moving page 1 one place along does not
  // move it, so its picture is the measure of the strip's own position.
  const witness = before.thumbs[14];
  expect(witness.current, 'the measured picture is not the one being moved').toBe(false);

  // ➕/➖ the page order through the strip's own "Move this page right": the
  // list of pages changes, so the strip is rebuilt from scratch. The picture
  // the child is on is now the second one; the rest stay in their places.
  await page.getByRole('button', { name: 'Move this page right' }).click();
  await expect(page.locator('.page-thumb').nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.page-thumb').nth(0)).toHaveAttribute('aria-current', 'false');

  const after = await places(page);
  expect(round(after.scroller.scrollLeft), 'the pictures did not jump back to the start')
    .toBe(round(before.scroller.scrollLeft));
  const moved = after.thumbs.find((thumb) => thumb.id === witness.id);
  expect(moved, 'the same picture is still in the strip').toBeTruthy();
  expect(round(moved.left), 'the strip did not move under the child').toBe(round(witness.left));
  // And the page the child is on is still the one they were on.
  expect(after.thumbs.find((thumb) => thumb.current).id).toBe(before.thumbs.find((thumb) => thumb.current).id);
});

test('a message over the strip never covers the page buttons', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible();
  await expect(page.locator('.page-thumb')).toHaveCount(3);

  // The app's own message channel (src/main.js listens for `app-message`): a
  // sticky line, the kind a refused save or a full comic puts on screen, long
  // enough to reach across the strip's right-hand end.
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('app-message', {
    detail: { message: 'Your comic could not be saved in this browser. Please use "Save file" now.', sticky: true },
  })));
  const status = page.locator('#status');
  await expect(status).toBeVisible();
  await expect.poll(async () => (await places(page)).status !== null).toBe(true);
  const after = await places(page);

  // The line sits down in the strip's own row, as it always did.
  expect(after.status.bottom).toBeLessThanOrEqual(after.window.height);
  expect(after.status.top).toBeGreaterThanOrEqual(after.strip.top);

  // Every button that changes the pages is beside it, not under it...
  for (const action of after.actions) {
    expect(overlaps(action, after.status), `${action.text} is not covered by the message`).toBe(false);
    expect(action.right, `${action.text} is still inside the strip`).toBeLessThanOrEqual(after.strip.right);
    expect(action.left, `${action.text} is still on screen`).toBeGreaterThanOrEqual(after.strip.left);
  }
  // ...and the buttons still work while the line is up.
  await page.getByRole('button', { name: 'Copy this page' }).click();
  await expect(page.locator('.page-thumb')).toHaveCount(4);
  const grown = await places(page);
  expect(grown.actions.map((action) => round(action.left)), 'the buttons stayed put as the comic grew')
    .toEqual(after.actions.map((action) => round(action.left)));
  expect(round(grown.pinned.right), 'still clear of the message').toBe(round(after.pinned.right));
});
