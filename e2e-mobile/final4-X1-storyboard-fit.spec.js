/**
 * Final-check round 4, piece X1: the storyboard at 1366x768.
 *
 * (a) The dialog opens with the first panel's "Who says what?" box on the
 *     screen: at least 44 px of it, whole, with nothing to scroll. The height
 *     came from putting controls that had rows of their own onto rows the
 *     dialog already had.
 * (b) One word for one thing: a card is a "panel", never a "beat".
 * (c) "📄 Make pages" looks and is disabled until one panel has words, and the
 *     line that says what to do first stays beside it.
 * (d) The 4-page adventure's headings, their rows and "✅ Make my 4 pages" share
 *     the intro sentence's left edge.
 *
 * The numbers are measured in the real 1366x768 window, because the piece is
 * about what fits on that screen.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
});

/** Open the app with the sample comic on screen and show the storyboard. */
async function openStoryboard(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.locator('#tools button[data-tool="storyboard"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test('(a) the first panel’s “Who says what?” box is whole on the screen', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openStoryboard(page);
  await expect(dialog.locator('.storyboard-beat')).toHaveCount(3);

  const seen = await page.evaluate(() => {
    const box = document.querySelector('dialog.storyboard-dialog');
    const list = box.querySelector('.storyboard-list');
    const card = box.querySelector('.storyboard-beat');
    const lines = card.querySelectorAll('.storyboard-field')[1];
    const label = card.querySelectorAll('.storyboard-label')[1];
    const b = lines.getBoundingClientRect();
    const l = list.getBoundingClientRect();
    const d = box.getBoundingClientRect();
    const under = document.elementFromPoint(b.left + 6, b.top + 6);
    return {
      height: b.height,
      top: b.top,
      bottom: b.bottom,
      listTop: l.top,
      listBottom: l.bottom,
      dialogTop: d.top,
      dialogBottom: d.bottom,
      scrollTop: list.scrollTop,
      scrollHeight: list.scrollHeight,
      labelText: label.textContent,
      under: under ? `${under.tagName}.${under.className}` : '',
    };
  });

  // At least 44 px of the box, and all of it: the child types in it at once.
  expect(seen.height).toBeGreaterThanOrEqual(44);
  expect(seen.labelText).toBe('Who says what?');
  // Inside the list's own window, with nothing to scroll to reach it...
  expect(seen.scrollTop).toBe(0);
  expect(seen.top).toBeGreaterThanOrEqual(seen.listTop - 1);
  expect(seen.bottom).toBeLessThanOrEqual(seen.listBottom + 1);
  // ...and inside the dialog on the screen, not under its lower edge.
  expect(seen.top).toBeGreaterThanOrEqual(seen.dialogTop);
  expect(seen.bottom).toBeLessThanOrEqual(seen.dialogBottom);
  // The box is the thing on top at its own corner: no other part covers it.
  expect(seen.under).toContain('storyboard-field');
  expect(errors).toEqual([]);
});

test('(b) a card is a “panel” everywhere the child reads it', async ({ page }) => {
  const dialog = await openStoryboard(page);
  const words = await dialog.evaluate((box) => ({
    text: [...box.querySelectorAll('button, span, p, label')].map((n) => n.textContent).join(' | '),
    labels: [...box.querySelectorAll('[aria-label], [title]')]
      .map((n) => `${n.getAttribute('aria-label') || ''} ${n.getAttribute('title') || ''}`).join(' | '),
    summary: box.querySelector('.storyboard-summary').textContent,
  }));
  expect(words.text).not.toMatch(/beat/i);
  expect(words.labels).not.toMatch(/beat/i);
  expect(words.text).toContain('➕ Add a panel');
  await expect(dialog.locator('.storyboard-num').first()).toHaveText('Panel 1');
  // One card is one panel on the page, so the count line counts panels.
  await expect(dialog.locator('.storyboard-summary')).toHaveText('Write what happens in panel 1 first.');
  await dialog.locator('.storyboard-beat').first().locator('.storyboard-field').first().fill('Robo finds a map');
  await expect(dialog.locator('.storyboard-summary')).toHaveText('1 panel → 1 page');
  await expect(dialog.getByText(/beats? →/)).toHaveCount(0);
});

test('(c) “📄 Make pages” is pale and dead until one panel has words', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openStoryboard(page);
  const make = dialog.getByRole('button', { name: '📄 Make pages' });
  const hint = dialog.locator('.storyboard-summary');
  const look = () => make.evaluate((el) => {
    const style = getComputedStyle(el);
    return { opacity: style.opacity, color: style.color, background: style.backgroundColor, disabled: el.disabled };
  });

  // Nothing typed: grey, and pressing it makes nothing.
  const pagesBefore = await page.locator('.page-thumb').count();
  await expect(make).toBeDisabled();
  const plain = await look();
  // Wave 5 (approved): not ready = dark, readable words on the light green,
  // not see-through white on pale green.
  expect(plain.opacity).toBe('1');
  expect(plain.color).toBe('rgb(20, 20, 20)');
  expect(plain.background).toBe('rgb(217, 242, 220)');
  // The hint that says what to do first stays.
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('Write what happens in panel 1 first.');
  // A disabled button ignores even a press sent straight at it.
  await make.evaluate((el) => el.click());
  await page.waitForTimeout(200);
  await expect(page.locator('.page-thumb')).toHaveCount(pagesBefore);

  // One word in one panel turns it green and pressable.
  await dialog.locator('.storyboard-beat').first().locator('.storyboard-field').first().fill('Robo finds a map');
  await expect(make).toBeEnabled();
  const ready = await look();
  expect(ready.opacity).toBe('1');
  expect(ready.background).not.toBe(plain.background);
  await expect(hint).toHaveText('1 panel → 1 page');
  expect(errors).toEqual([]);
});

test('(d) the 4-page adventure lines up with the sentence above it', async ({ page }) => {
  const dialog = await openStoryboard(page);
  await dialog.getByRole('button', { name: '📖 4-page adventure' }).click();
  await expect(dialog.getByRole('button', { name: '✅ Make my 4 pages' })).toBeVisible();

  const edges = await page.evaluate(() => {
    const box = document.querySelector('dialog.storyboard-dialog');
    const left = (node) => Math.round(node.getBoundingClientRect().left);
    const kit = box.querySelector('.storyboard-kit');
    const labels = [...kit.querySelectorAll('.storyboard-count-label')];
    // W5 moved the adventure's make button into the dialog's footer so the
    // three rows of hero cards fit the screen; it still lines up on the left.
    const make = [...box.querySelectorAll('button')].find((b) => b.textContent === '✅ Make my 4 pages');
    return {
      sentence: left(box.querySelector('.storyboard-hint')),
      headings: labels.map((n) => ({ text: n.textContent, left: left(n) })),
      rows: labels.map((n) => left(n.parentElement)),
      button: left(make),
    };
  });

  expect(edges.headings.map((h) => h.text)).toEqual(['🦸 Pick your hero', '🏞️ Pick a place']);
  for (const heading of edges.headings) expect(heading.left).toBe(edges.sentence);
  for (const row of edges.rows) expect(row).toBe(edges.sentence);
  expect(edges.button).toBe(edges.sentence);
});

// The sample comic has two short names. With none, the row holds a hint; with
// many long ones, they slide sideways. The boxes must not lose height to either.
for (const [what, names] of [
  ['no characters', []],
  ['eight long names', ['Captain Ink', 'Professor Pencil', 'Sergeant Scribble', 'Madame Marker', 'Doctor Doodle', 'Lady Layout', 'Baron Bubble', 'Sir Speedline']],
]) {
  test(`(e) a comic with ${what} still shows both boxes whole`, async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
    const comic = JSON.parse(readFileSync(new URL('../test/fixtures/wide-3page.json', import.meta.url), 'utf8'));
    comic.characters = names.map((name, i) => ({ id: `char_${i}`, name, style: 'blocky', parts: {}, colors: {} }));
    comic.pages = comic.pages.slice(0, 1).map((one) => ({ ...one, objects: [] }));
    comic.assets = {};
    await page.locator('input[accept*=".comic"]').setInputFiles({
      name: 'cast.comic', mimeType: 'application/zip',
      buffer: Buffer.from(zipSync({ 'comic.json': strToU8(JSON.stringify(comic)) })),
    });
    await expect(page.locator('.page-thumb')).toHaveCount(1, { timeout: 20000 });
    await page.waitForTimeout(500);
    await page.locator('#tools button[data-tool="storyboard"]').click();
    const dialog = page.locator('.storyboard-dialog');
    await expect(dialog.locator('.storyboard-cast-btn')).toHaveCount(names.length);
    const seen = await dialog.evaluate((box) => {
      const list = box.querySelector('.storyboard-list').getBoundingClientRect();
      const lines = box.querySelector('.storyboard-beat').querySelectorAll('.storyboard-field')[1].getBoundingClientRect();
      return { room: list.bottom - lines.bottom, wide: box.scrollWidth - box.clientWidth };
    });
    expect(seen.room).toBeGreaterThanOrEqual(-1);
    expect(seen.wide).toBeLessThanOrEqual(0);
    if (names.length) {
      // The last name is slid to and pressed like any other.
      await dialog.locator('.storyboard-field').first().click();
      await dialog.locator('.storyboard-cast-btn').last().click();
      const typed = await dialog.locator('.storyboard-field').evaluateAll((all) => all.map((one) => one.value).join('|'));
      expect(typed).toContain('Sir Speedline');
    }
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/x4-cast-${names.length}.png` });
  });
}
