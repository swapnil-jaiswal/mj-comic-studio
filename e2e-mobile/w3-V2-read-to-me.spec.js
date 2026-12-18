/**
 * C12 "🔊 Read to me", in the reader, through its own buttons.
 *
 * The speech engine is replaced before the app starts, for two reasons: a
 * headless browser has no voices at all (so the button would rightly be hidden
 * and there would be nothing to press), and a test on somebody's laptop must
 * not start talking out loud. The stand-in records every word the reader asks it
 * to say, which is what these checks read back.
 *
 * The words themselves come from the sample comic, so a check can name them
 * exactly: page 2's title bar, its two bubbles and its narration.
 *
 * Laptop only: the reader's own checks all are.
 */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

/** The sample's page 1, read whole (a splash page is one stop). */
const PAGE_ONE = 'The Amazing Story of JJ and Mikey. WOW! Two best friends. One giant treasure hunt.';
/** The sample's page 2, read whole. */
const PAGE_TWO = 'Episode 1. Look, a map! Treasure! Let\'s go! JJ and Mikey find an old map inside a stone block.';

/**
 * Put a speech engine in the page that records what it is asked to say.
 * @param {import('@playwright/test').Page} page
 * @param {object} opts
 * @param {object[]} opts.voices  the voices this browser offers
 * @param {boolean} [opts.noSpeech]  a browser with no speech at all
 */
function fakeSpeech(page, { voices, noSpeech = false } = {}) {
  return page.addInitScript(({ voices: list, noSpeech: bare }) => {
    const spoken = [];
    if (bare) {
      delete window.speechSynthesis;
      delete window.SpeechSynthesisUtterance;
      window.__spoken = spoken;
      return;
    }
    const synth = {
      getVoices: () => list,
      speak(utter) {
        spoken.push(utter.text);
        // Every voice finishes; the reader says its pieces one after another.
        setTimeout(() => {
          if (typeof utter.onend === 'function') utter.onend();
        }, 0);
      },
      cancel() {
        spoken.cancelled = (spoken.cancelled || 0) + 1;
      },
      pause() {},
      resume() {},
      addEventListener() {},
      removeEventListener() {},
    };
    class Utterance {
      constructor(text) {
        this.text = text;
      }
    }
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
    window.__spoken = spoken;
  }, { voices: voices || [], noSpeech });
}

/** The one voice a laptop with speech has: on this device, British English. */
const LOCAL_VOICE = { name: 'English (United Kingdom)', lang: 'en-GB', localService: true, default: true };
/** A voice that needs the network. It may never be used. */
const REMOTE_VOICE = { name: 'English (United States) remote', lang: 'en-US', localService: false, default: true };

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* a browser with no storage is not this test's business */ }
  });
});

/** Open the sample comic in the reader. @param {import('@playwright/test').Page} page */
async function openReader(page) {
  await page.goto('/');
  const read = page.getByRole('button', { name: /Read my comic/ });
  await expect(read).toBeVisible({ timeout: 20000 });
  await read.click();
  const reader = page.locator('.export-reader');
  await expect(reader).toBeVisible();
  return reader;
}

/** What the fake engine has been asked to say, in order. @param {import('@playwright/test').Page} page */
function spoken(page) {
  return page.evaluate(() => Array.from(globalThis.__spoken || []));
}

/** The reader's Read to me button: there, since these tests give it a local voice. */
async function readToMe(reader) {
  const pill = reader.getByRole('button', { name: /Read to me/ });
  await expect(pill).toBeVisible();
  return pill;
}

test('the pill reads the page the child is on, stop by stop, and stops when it is told', async ({ page }) => {
  await fakeSpeech(page, { voices: [REMOTE_VOICE, LOCAL_VOICE] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const reader = await openReader(page);
  const pill = await readToMe(reader);

  // Beside "Whole page", in the reader's own bar, and off until it is pressed.
  await expect(pill).toBeVisible();
  await expect(pill).toHaveText('🔊 Read to me');
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
  const whole = reader.getByRole('button', { name: /Whole page|Panel by panel/ });
  const pillBox = await pill.boundingBox();
  const wholeBox = await whole.boundingBox();
  expect(pillBox.y).toBeCloseTo(wholeBox.y, 0);
  expect(pillBox.x).toBeGreaterThan(wholeBox.x);
  expect(pillBox.height).toBeGreaterThanOrEqual(44);

  // Pressed: the page on screen is said, in the page's own words.
  await pill.click();
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => spoken(page)).toContain(PAGE_ONE);

  // A page turn says the page that has just arrived.
  await reader.getByRole('button', { name: 'Next page ▶' }).click();
  await expect(reader.locator('.export-reader-count')).toHaveText(/^Page 2 \/ \d+/);
  await expect.poll(() => spoken(page)).toContain(PAGE_TWO);

  // Panel by panel says the stop on screen: the title bar first, then picture 1.
  await reader.getByRole('button', { name: 'Panel by panel' }).click();
  await expect.poll(async () => (await spoken(page)).slice(-1)[0]).toBe('Episode 1');
  await reader.getByRole('button', { name: 'Next panel ▶' }).click();
  await expect.poll(async () => (await spoken(page)).slice(-1)[0]).toBe('Look, a map!');
  await reader.getByRole('button', { name: 'Next panel ▶' }).click();
  await expect.poll(async () => (await spoken(page)).slice(-1)[0]).toBe('Treasure! Let\'s go!');
  // The narration under the last picture is its own stop.
  await reader.getByRole('button', { name: 'Next panel ▶' }).click();
  await expect.poll(async () => (await spoken(page)).slice(-1)[0])
    .toBe('JJ and Mikey find an old map inside a stone block.');

  // Switched off: nothing more is said, and what was being said is dropped.
  // C25: in panel by panel Back covers one stop at a time first, so the page
  // before is a few presses away; none of them may say anything with it off.
  const before = await spoken(page);
  await pill.click();
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
  const back = reader.getByRole('button', { name: '◀ Back' });
  const counter = reader.locator('.export-reader-count');
  for (let press = 0; press < 6; press += 1) {
    if (/^Page 1 \//.test((await counter.textContent()) || '')) break;
    await back.click();
  }
  await expect(counter).toHaveText(/^Page 1 \/ \d+/);
  expect(await spoken(page)).toEqual(before);

  // Switched on again, closing the reader stops the voice.
  await pill.click();
  await expect.poll(async () => (await spoken(page)).length).toBeGreaterThan(before.length);
  await reader.getByRole('button', { name: '✖ Close' }).click();
  await expect(reader).toBeHidden();
  const afterClose = await page.evaluate(() => globalThis.__spoken.cancelled);
  expect(afterClose).toBeGreaterThan(0);
  const said = await spoken(page);
  await page.waitForTimeout(500);
  expect(await spoken(page)).toEqual(said);
  expect(errors).toEqual([]);
});

test('The End card stops the voice, and Back to the page says the page again', async ({ page }) => {
  await fakeSpeech(page, { voices: [LOCAL_VOICE] });
  const reader = await openReader(page);
  const pill = await readToMe(reader);
  const next = reader.getByRole('button', { name: /^(Next page ▶|Next panel ▶|The end ▶)$/ });

  await pill.click();
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  for (let press = 0; press < 40; press += 1) {
    if ((await next.textContent()) === 'The end ▶') break;
    await next.click();
  }
  await expect(next).toHaveText('The end ▶');
  await next.click();
  const card = reader.locator('.export-reader-end');
  await expect(card).toBeVisible();
  // The card is the end of the reading: nothing more is said behind it.
  const said = await spoken(page);
  await page.waitForTimeout(500);
  expect(await spoken(page)).toEqual(said);
  const cancels = await page.evaluate(() => globalThis.__spoken.cancelled || 0);
  expect(cancels).toBeGreaterThan(0);

  // Back on the page, with the reading still switched on, the page is said
  // again: the card silenced the voice, it did not turn the switch off.
  await card.getByRole('button', { name: /Back to page \d+/ }).click();
  await expect(card).toHaveCount(0);
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await spoken(page)).length).toBeGreaterThan(said.length);
});

test('there is no pill where the browser has no voice that stays on the device', async ({ page }) => {
  // Only a voice that would send the child's words to a server: not one we use.
  await fakeSpeech(page, { voices: [REMOTE_VOICE] });
  const reader = await openReader(page);
  await expect(reader.getByRole('button', { name: /Read to me/ })).toHaveCount(0);
  // The reader is otherwise exactly itself.
  await expect(reader.getByRole('button', { name: '✖ Close' })).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Next page ▶' })).toBeVisible();
});

test('there is no pill where the browser has no speech at all', async ({ page }) => {
  await fakeSpeech(page, { noSpeech: true });
  const reader = await openReader(page);
  await expect(reader.getByRole('button', { name: /Read to me/ })).toHaveCount(0);
  await expect(reader.getByRole('button', { name: 'Next page ▶' })).toBeVisible();
});
