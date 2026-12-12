/**
 * Piece W5 at the laptop's own size (1366x768): the two changes to the ✨ Make
 * with ChatGPT dialog, met the way a child meets them.
 *
 *   B3  "📋 Copy and open ChatGPT" is the first thing in the form's button row
 *       and the only filled button in the dialog — in every ChatGPT form —
 *       drawn in the reader's own yellow ("Next ▶"), so the app has one colour
 *       for "press this next". The ⭐ sticker step still moves on to
 *       "Bring in my sticker" once the words are copied.
 *   B4  "Forget my saved character details" asks first, in the app's own
 *       two-button step: the question, "Keep them" first and focused, then
 *       "Forget them". Esc answers "Keep them" and nothing is wiped.
 *
 * The colours are read from the page, not from the source: the reader's Next
 * button is not on screen here, so the pair it uses (#ffe066 on #2f2a3f) is
 * what the copy link must paint too.
 */
import { test, expect } from '@playwright/test';
import { openTool } from './joined.js';

/** The reader's own "Next ▶" pair, and the one thing this suite knows by heart. */
const NEXT_YELLOW = 'rgb(255, 224, 102)';
const NEXT_INK = 'rgb(47, 42, 63)';

const STAR_KEY = 'comic-studio:ai-character-star';

async function ready(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(400);
}

/** ✨ Make with ChatGPT, open on its pick step. */
async function openAiDialog(page) {
  await ready(page);
  await openTool(page, 'ai-picture');
  const dialog = page.getByRole('dialog', { name: 'Make with ChatGPT' });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Walk to one of the dialog's forms from its pick step. */
async function openForm(dialog, which) {
  if (which === 'place' || which === 'panel') {
    await dialog.locator('.aipic-card', { hasText: 'A scene' }).click();
    await dialog.getByRole('button', { name: which === 'place' ? '🏞️ A place' : '🎬 A whole panel' }).click();
  } else {
    const words = { character: 'A character', object: 'An object', sticker: 'A sticker' }[which];
    await dialog.locator('.aipic-card', { hasText: words }).click();
  }
  await expect(dialog.getByRole('link', { name: /Copy and open ChatGPT/ })).toBeVisible();
}

/**
 * Everything the footer of the dialog paints: each control's own background and
 * whether it is filled at all (a plain button is transparent or white).
 * @param {import('@playwright/test').Page} page
 */
function footerPaints(page) {
  return page.evaluate(() => {
    const foot = document.querySelector('dialog.aipic-dialog .aipic-foot');
    return [...foot.querySelectorAll('a, button')].map((node) => {
      const style = window.getComputedStyle(node);
      return {
        words: (node.textContent || '').trim().slice(0, 40),
        background: style.backgroundColor,
        colour: style.color,
      };
    });
  });
}

const FORMS = ['place', 'panel', 'character', 'object', 'sticker'];

test.describe('B3: one filled copy button, in every ChatGPT form', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('the copy is first, yellow, and the only filled button in each form', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.context().route('https://chatgpt.com/**', (route) => route.fulfill({
      status: 200, contentType: 'text/html', body: '<p>stub</p>',
    }));
    const dialog = await openAiDialog(page);

    for (const form of FORMS) {
      await openForm(dialog, form);
      const copy = dialog.getByRole('link', { name: /Copy and open ChatGPT/ });
      const paints = await footerPaints(page);
      // First: it is the first control a child can press in the footer.
      expect(paints[0].words, `${form}: something comes before the copy`).toContain('Copy and open ChatGPT');
      // Filled in the reader's own yellow pair — no new colour.
      const copyPaint = paints[0];
      expect(copyPaint.background, `${form}: the copy is not the reader's yellow`).toBe(NEXT_YELLOW);
      expect(copyPaint.colour, `${form}: the copy's words are not the reader's ink`).toBe(NEXT_INK);
      // ...and it is the only filled control there.
      const filled = paints.filter((p) => p.background !== 'rgb(255, 255, 255)' && p.background !== 'rgba(0, 0, 0, 0)');
      expect(filled, `${form}: more than one button is filled`).toHaveLength(1);
      await expect(copy).toHaveCount(1);
      // The billboard of it: the dialog holds exactly one such fill.
      await expect(dialog.locator('.aipic-copy')).toHaveCount(1);
      // Back to the pick step for the next form.
      await dialog.getByRole('button', { name: '⬅️ Back' }).click();
      await expect(dialog.locator('.aipic-cards')).toBeVisible();
    }

    expect(errors).toEqual([]);
  });

  test('⭐ the sticker step still moves on to "Bring in my sticker", with one fill', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.context().route('https://chatgpt.com/**', (route) => route.fulfill({
      status: 200, contentType: 'text/html', body: '<p>stub</p>',
    }));
    const dialog = await openAiDialog(page);
    await openForm(dialog, 'sticker');

    const copy = dialog.getByRole('link', { name: /Copy and open ChatGPT/ });
    const bring = dialog.getByRole('button', { name: '⭐ Bring in my sticker' });
    // Step 1 is the one the child is on, and the button to press is the copy.
    await expect(dialog.locator('.aipic-sticker-steps li').nth(0)).toHaveAttribute('aria-current', 'step');
    await expect(bring).not.toHaveAttribute('aria-current', 'step');
    // The filled one is the emphasised one: the reader's Next is bold too.
    const copyWeight = await copy.evaluate((b) => window.getComputedStyle(b).fontWeight);
    const bringWeight = await bring.evaluate((b) => window.getComputedStyle(b).fontWeight);
    expect(Number(copyWeight), 'the filled button is not heavier than its neighbours').toBeGreaterThan(Number(bringWeight));

    // Copy the words: the step moves on and the dialog waits for the picture.
    const popup = page.waitForEvent('popup');
    await copy.click();
    await (await popup).close();
    await expect(dialog.locator('.aipic-sticker-steps li').nth(2)).toHaveAttribute('aria-current', 'step');
    await expect(bring).toHaveAttribute('aria-current', 'step');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.aipic-status')).toContainText('⭐ Bring in my sticker');
    // Still one fill, and still the copy's.
    const paints = await footerPaints(page);
    const filled = paints.filter((p) => p.background !== 'rgb(255, 255, 255)' && p.background !== 'rgba(0, 0, 0, 0)');
    expect(filled, 'the done state fills a second button').toHaveLength(1);
    expect(filled[0].words).toContain('Copy and open ChatGPT');

    expect(errors).toEqual([]);
  });
});

test.describe('B4: Forget asks first, in the app\'s own two-button step', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('Keep them keeps the star; Esc keeps it; only Forget them forgets', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const dialog = await openAiDialog(page);
    await openForm(dialog, 'character');

    // A ⭐ character, kept the way a child keeps one.
    const who = dialog.getByLabel('Who is it?');
    await who.fill('a robot');
    await dialog.getByRole('button', { name: '⭐ Remember this character' }).click();
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), STAR_KEY), { timeout: 5000 }).not.toBe(null);

    const forget = dialog.getByRole('button', { name: 'Forget my saved character details' });
    await forget.click();

    // The app's own question, in the app's own words-dialog.
    const ask = page.getByRole('dialog', { name: 'Forget my saved character details' });
    await expect(ask).toBeVisible();
    await expect(ask).toHaveClass(/words-dialog/);
    await expect(ask).toContainText('Forget your ⭐ character and past character requests on this device? Your comics, pictures and cast stay.');
    const keep = ask.getByRole('button', { name: 'Keep them' });
    const really = ask.getByRole('button', { name: 'Forget them' });
    await expect(keep).toBeVisible();
    await expect(really).toBeVisible();
    // The safe answer comes first and has the focus.
    await expect(keep).toBeFocused();
    const keepBox = await keep.boundingBox();
    const reallyBox = await really.boundingBox();
    expect(Math.round(keepBox.x), '"Keep them" is first, on the left').toBeLessThan(Math.round(reallyBox.x));
    // Nothing has gone yet: the question comes before the wipe.
    expect(await page.evaluate((key) => localStorage.getItem(key), STAR_KEY)).not.toBe(null);

    // "Keep them" keeps the star and closes the question.
    await keep.click();
    await expect(ask).toHaveCount(0);
    await expect(dialog).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), STAR_KEY)).not.toBe(null);

    // Esc answers "Keep them" too.
    await forget.click();
    await expect(ask).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ask).toHaveCount(0);
    await expect(dialog).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), STAR_KEY)).not.toBe(null);

    // Only "Forget them" forgets.
    await forget.click();
    await expect(ask).toBeVisible();
    await really.click();
    await expect(ask).toHaveCount(0);
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), STAR_KEY), { timeout: 5000 }).toBe(null);
    await expect(dialog.getByRole('button', { name: '⭐ Use my remembered one' })).toBeHidden();

    expect(errors).toEqual([]);
  });
});
