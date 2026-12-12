/**
 * "🪄 Fix it" is safe to cancel (piece R11, plan item C17).
 *
 * The bug: pressing 🪄 Fix it took the pasted picture out of the page BEFORE My
 * stuff's picture step opened, so closing that step left the panel empty and
 * the child's picture gone.
 *
 * The rules checked here, all through the real buttons of the card and of My
 * stuff:
 *   (1) Fix it opens the picture step with the same picture, and the picture is
 *       still on the page while the step is open;
 *   (2) ✖️ Close, Esc, ↩️ Back and another tab each change nothing — picture,
 *       panel, selection and undo stack are as they were, and the card comes
 *       back;
 *   (3) a reload with the step open loses nothing either;
 *   (4) Save puts the new picture in the same panel, place and layer in place
 *       of the old one, as ONE undo step: one Ctrl+Z is the original paste and
 *       one Ctrl+Y the fixed one;
 *   (5) a plain picture (a 📦 Object paste) is replaced in the same place and
 *       the same layer too;
 *   (6) a picture that changed under the step is NOT overwritten: the new one
 *       is saved the way My stuff saves one, and the words say why.
 *
 * The laptop's own first visit shows two notes; they are marked as seen here,
 * so the stage is clear for a measured click.
 */
/* global document, DataTransfer, ClipboardEvent, indexedDB, localStorage */
import { test, expect } from '@playwright/test';

/** The one project these checks belong to (the 1366x768 laptop window). */
const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.beforeEach(async ({ page }, testInfo) => {
  // A pasted picture is a laptop feature (a keyboard paste). The phone projects
  // read comics and never paste, so the whole file is the laptop's.
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch {
      /* a browser without storage: the notes are harmless */
    }
  });
});

/**
 * Paint one of the test pictures in the page and hand back its PNG bytes.
 *
 * - 'stick': a tall dark figure on a plain white border (a character).
 * - 'block': the protected spec's solid blue 400 x 300 (a plain object).
 * @param {import('@playwright/test').Page} page
 * @param {'stick' | 'block'} which
 * @returns {Promise<string>} base64 PNG
 */
function png(page, which) {
  return page.evaluate((kind) => {
    const c = document.createElement('canvas');
    if (kind === 'stick') {
      c.width = 300;
      c.height = 600;
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 300, 600);
      g.fillStyle = '#22303c';
      g.beginPath();
      g.arc(150, 150, 70, 0, Math.PI * 2);
      g.fill();
      g.fillRect(110, 220, 80, 250);
      g.fillRect(60, 470, 60, 90);
      g.fillRect(180, 470, 60, 90);
    } else {
      c.width = 400;
      c.height = 300;
      const g = c.getContext('2d');
      g.fillStyle = '#3366ff';
      g.fillRect(0, 0, 400, 300);
    }
    return c.toDataURL('image/png').split(',')[1];
  }, which);
}

/**
 * Ctrl+V a picture, as the browser does for a real paste.
 * @param {import('@playwright/test').Page} page
 * @param {'stick' | 'block'} which
 */
async function pastePicture(page, which) {
  const bytes = await png(page, which);
  await page.evaluate((b64) => {
    const data = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([data], 'image.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    }));
  }, bytes);
}

/**
 * The newest comic the app auto-saved, read straight out of IndexedDB.
 *
 * A store with no row in it yet is a plain "not saved yet", never a promise
 * left hanging: every way out of the read answers, and the timer below is only
 * cleared once the answer is known (a throw inside a callback would otherwise
 * leave the page waiting for a comic that is never read).
 * @param {import('@playwright/test').Page} page
 */
function savedComic(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The saved comic could not be read in 3 s.')), 3000);
    const fail = (e) => { clearTimeout(timer); reject(e instanceof Error ? e : new Error('The comic store could not be read.')); };
    const open = indexedDB.open('comic-studio');
    open.onerror = () => fail(open.error);
    open.onblocked = () => fail(new Error('Another tab is holding the comic store.'));
    open.onsuccess = () => {
      const db = open.result;
      const all = db.transaction('comics', 'readonly').objectStore('comics').getAll();
      all.onerror = () => { db.close(); fail(all.error); };
      all.onsuccess = () => {
        db.close();
        try {
          const rows = [...all.result].sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
          if (!rows.length) { fail(new Error('The comic is not saved yet.')); return; }
          clearTimeout(timer);
          resolve(JSON.parse(rows[0].json));
        } catch (e) {
          fail(e);
        }
      };
    };
  }));
}

/** Open the editor on the sample comic and wait for the page to be drawn. */
async function ready(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.upper-canvas')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(600);
}

/** Show page `n` (1-based), the way a child clicks its thumbnail. */
async function goToPage(page, n) {
  await page.locator('.page-thumb').nth(n - 1).click();
  await expect(page.locator('.page-thumb').nth(n - 1)).toHaveAttribute('aria-current', 'true');
  await page.waitForTimeout(400);
}

/**
 * The page the checks work on: the sample comic's story page (page 2).
 */
const STORY_PAGE = 2;

/**
 * The one picture character an object on the page shows: the character a paste
 * makes has `style: 'picture'` and a pose, where the sample's own characters
 * (JJ, Mikey) are pack characters with neither.
 * @param {object} comic
 * @param {object} pageDoc
 * @param {string | null} characterId the character to look for, or the only one
 * @returns {object | null}
 */
function pictureObjectIn(comic, pageDoc, characterId = null) {
  const isPicture = (o) => {
    if (o.type !== 'character') return false;
    const character = comic.characters.find((c) => c.id === o.characterId);
    return Boolean(character && Array.isArray(character.poses) && character.poses.length);
  };
  return characterId
    ? pageDoc.objects.find((o) => o.characterId === characterId) || null
    : pageDoc.objects.find(isPicture) || null;
}

/**
 * The pasted picture as the app saved it: its object and, for a picture
 * character, the character it shows.
 * @param {import('@playwright/test').Page} page
 * @param {string | null} characterId the character to look for, or the only one
 * @returns {Promise<{ comic: object, pageDoc: object, object: object | null,
 *   character: object | null, index: number }>}
 */
async function saved(page, characterId = null) {
  const comic = await savedComic(page);
  const pageDoc = comic.pages[STORY_PAGE - 1];
  const object = pictureObjectIn(comic, pageDoc, characterId);
  const character = object && object.characterId
    ? comic.characters.find((c) => c.id === object.characterId)
    : null;
  return { comic, pageDoc, object, character, index: object ? pageDoc.objects.indexOf(object) : -1 };
}

/**
 * Wait until `check` (which reads the app) answers something truthy, and give
 * back that answer. A throw is remembered and tried again — a comic in the
 * store that is not written yet is a wait, not a failure — and the last one is
 * named in the error, so a real problem is never hidden behind a timeout.
 * @template T
 * @param {import('@playwright/test').Page} page
 * @param {() => Promise<T>} check
 * @param {string} what what is being waited for, in words
 * @param {number} [timeout]
 * @returns {Promise<T>}
 */
async function until(page, check, what, timeout = 15000) {
  const end = Date.now() + timeout;
  let lastError = '';
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (e) {
      lastError = String(e && e.message ? e.message : e);
    }
    await page.waitForTimeout(200);
  }
  throw new Error(`Timed out waiting for ${what}${lastError ? ` (${lastError})` : ''}`);
}

/** Wait until the comic in the store holds a character object on the story page. */
async function waitForPaste(page, characterId = null) {
  return until(page, async () => {
    const now = await saved(page, characterId);
    return now.object ? now : null;
  }, 'the pasted picture in the saved comic');
}

/** The one picture hash a picture character shows. */
const poseHash = (character) => (character && character.poses && character.poses[0]
  ? character.poses[0].hash
  : '');

test('(1) the picture stays on the page while the step is open, and ✖️ Close changes nothing',
  async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await ready(page);
    await goToPage(page, STORY_PAGE);
    await pastePicture(page, 'stick');
    await expect(page.getByRole('button', { name: '🪄 Fix it' })).toBeVisible();

    const before = await waitForPaste(page);
    expect(before.object.type).toBe('character');
    const heroId = before.object.characterId;
    const hashBefore = poseHash(before.character);
    expect(hashBefore).not.toBe('');

    // 🪄 Fix it opens My stuff on the picture step with the same picture...
    await page.getByRole('button', { name: '🪄 Fix it' }).click();
    const step = page.locator('dialog.mychars-dialog');
    await expect(step).toBeVisible();
    await expect(step.getByRole('heading')).toHaveText('➕ New character from a picture');
    await expect(step.getByRole('button', { name: '✅ Save character' })).toBeEnabled({ timeout: 15000 });
    // ...and the card has gone while it is open.
    await expect(page.getByRole('button', { name: '🪄 Fix it' })).toHaveCount(0);

    // The picture itself is untouched on the page, still the last step done.
    await page.waitForTimeout(1200);
    const during = await saved(page, heroId);
    expect(during.object, 'the pasted picture is still on the page').toBeTruthy();
    expect(during.object.x).toBe(before.object.x);
    expect(during.object.y).toBe(before.object.y);
    expect(poseHash(during.character)).toBe(hashBefore);
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo paste picture');
    await expect(page.locator('#redo')).toBeDisabled();

    // ✖️ Close: nothing at all changed, and the card is back as it was.
    await step.getByRole('button', { name: '✖️ Close' }).click();
    await expect(step).toHaveCount(0);
    await expect(page.getByRole('button', { name: '🪄 Fix it' })).toBeVisible();
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo paste picture');
    await expect(page.locator('#redo')).toBeDisabled();
    const after = await saved(page, heroId);
    expect(after.object).toBeTruthy();
    expect(after.object.x).toBe(before.object.x);
    expect(after.object.y).toBe(before.object.y);
    expect(after.object.w).toBe(before.object.w);
    expect(after.object.h).toBe(before.object.h);
    expect(poseHash(after.character)).toBe(hashBefore);
    expect(after.comic.characters.length).toBe(before.comic.characters.length);
    expect(errors).toEqual([]);
  });

test('(2) Esc, ↩️ Back and another tab each change nothing either', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  await goToPage(page, STORY_PAGE);
  await pastePicture(page, 'stick');
  await expect(page.getByRole('button', { name: '🪄 Fix it' })).toBeVisible();
  const before = await waitForPaste(page);
  const heroId = before.object.characterId;
  const hashBefore = poseHash(before.character);

  /** Press 🪄 Fix it and put the step away in the way named. */
  const cancel = async (way) => {
    await page.getByRole('button', { name: '🪄 Fix it' }).click();
    const step = page.locator('dialog.mychars-dialog');
    await expect(step).toBeVisible();
    const save = step.getByRole('button', { name: '✅ Save character' });
    await expect(save).toBeEnabled({ timeout: 15000 });
    if (way === 'Esc') {
      await page.keyboard.press('Escape');
    } else if (way === 'Back' || way === 'tab') {
      // ↩️ Back goes to the dialog's own list of characters, and another tab
      // goes to that tab: the picture step is left either way, and the dialog
      // itself is then put away as a child puts it away.
      if (way === 'Back') await step.getByRole('button', { name: '↩️ Back' }).click();
      else await step.getByRole('tab', { name: '📦 Objects' }).click();
      await expect(save).toHaveCount(0);
      await step.getByRole('button', { name: '✖️ Close' }).click();
    }
    await expect(step).toHaveCount(0);
    await expect(page.getByRole('button', { name: '🪄 Fix it' })).toBeVisible();
    await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo paste picture');
    await expect(page.locator('#redo')).toBeDisabled();
    await page.waitForTimeout(900);
    const now = await saved(page, heroId);
    expect(now.object, `the picture after ${way}`).toBeTruthy();
    expect(now.character.name).toBe(before.character.name);
    expect(poseHash(now.character)).toBe(hashBefore);
    expect(now.comic.characters.length).toBe(before.comic.characters.length);
  };

  await cancel('Esc');
  await cancel('Back');
  await cancel('tab');
  expect(errors).toEqual([]);
});

test('(2b) ↩️ Back while a Save is still running is a cancel too', async ({ page }) => {
  await ready(page);
  await goToPage(page, STORY_PAGE);
  await pastePicture(page, 'stick');
  const before = await waitForPaste(page);
  const heroId = before.object.characterId;
  await page.getByRole('button', { name: '🪄 Fix it' }).click();
  const step = page.locator('dialog.mychars-dialog');
  const save = step.getByRole('button', { name: '✅ Save character' });
  await expect(save).toBeEnabled({ timeout: 15000 });
  await step.getByLabel('🪄 Remove background').uncheck();
  await expect(save).toBeEnabled({ timeout: 15000 });
  // A slow laptop: the save stops at its first read of the picture's bytes.
  await page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    globalThis.__gate = new Promise((open) => { globalThis.__open = open; });
    Blob.prototype.arrayBuffer = async function arrayBuffer() {
      globalThis.__reads = (globalThis.__reads || 0) + 1;
      await globalThis.__gate;
      return read.call(this);
    };
  });
  await save.click();
  await expect.poll(() => page.evaluate(() => globalThis.__reads || 0)).toBeGreaterThan(0);
  await step.getByRole('button', { name: '↩️ Back' }).click();
  await page.evaluate(() => globalThis.__open());
  await page.waitForTimeout(1500);

  // The picture is as it was, and the tab the child went to is still open.
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo paste picture');
  await expect(step).toBeVisible();
  const after = await saved(page, heroId);
  expect(poseHash(after.character)).toBe(poseHash(before.character));
  expect(after.comic.characters.length).toBe(before.comic.characters.length);
});

test('(3) a reload with the step open loses nothing', async ({ page }) => {
  await ready(page);
  await goToPage(page, STORY_PAGE);
  await pastePicture(page, 'stick');
  await expect(page.getByRole('button', { name: '🪄 Fix it' })).toBeVisible();
  const before = await waitForPaste(page);
  const heroId = before.object.characterId;
  const hashBefore = poseHash(before.character);

  await page.getByRole('button', { name: '🪄 Fix it' }).click();
  const step = page.locator('dialog.mychars-dialog');
  await expect(step).toBeVisible();
  await expect(step.getByRole('button', { name: '✅ Save character' })).toBeEnabled({ timeout: 15000 });

  await page.reload();
  // A browser coming back with a comic in it asks which one to open; the box
  // and the stage arrive in either order, so both are waited for.
  const recover = page.locator('#recover-dialog');
  const stage = page.locator('#stage canvas.upper-canvas');
  await until(page, async () => {
    if (await recover.isVisible()) {
      await recover.getByRole('button', { name: 'Yes, open it' }).click();
      return '';
    }
    return (await stage.count()) > 0 ? 'open' : '';
  }, 'the editor after a reload', 40000);
  await expect(stage).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(1200);

  const after = await saved(page, heroId);
  expect(after.object, 'the picture survived the reload').toBeTruthy();
  expect(after.object.x).toBe(before.object.x);
  expect(after.object.y).toBe(before.object.y);
  expect(poseHash(after.character)).toBe(hashBefore);
});

test('(4) Save puts the fixed picture in the same place, as ONE step: undo and redo', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  await goToPage(page, STORY_PAGE);
  await pastePicture(page, 'stick');
  await expect(page.getByRole('button', { name: '🪄 Fix it' })).toBeVisible();
  const before = await waitForPaste(page);
  const heroId = before.object.characterId;
  const hashBefore = poseHash(before.character);
  const objectBefore = {
    id: before.object.id,
    x: before.object.x,
    y: before.object.y,
    w: before.object.w,
    h: before.object.h,
    panelId: before.object.panelId || null,
    index: before.index,
  };
  const objectsBefore = before.pageDoc.objects.length;
  const charactersBefore = before.comic.characters.length;

  await page.getByRole('button', { name: '🪄 Fix it' }).click();
  const step = page.locator('dialog.mychars-dialog');
  await expect(step).toBeVisible();
  const save = step.getByRole('button', { name: '✅ Save character' });
  await expect(save).toBeEnabled({ timeout: 15000 });
  // What the child came to fix: the wand took too much of the picture away, so
  // the background stays this time. The picture really is a different one now.
  await step.getByLabel('🪄 Remove background').uncheck();
  await expect(save).toBeEnabled({ timeout: 15000 });
  await save.click();
  await expect(step).toHaveCount(0);
  // ONE step, and it is the fix.
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo fix picture');
  await expect(page.locator('#redo')).toBeDisabled();

  // The step starts from the name the character already has, so the picture is
  // what tells the fixed character from the one that was there before it.
  const fixed = await until(page, async () => {
    const now = await saved(page, heroId);
    return now.character && poseHash(now.character) !== hashBefore ? now : null;
  }, 'the fixed character in the saved comic');
  expect(fixed.character.name, 'fixing a picture does not rename it').toBe(before.character.name);
  expect(fixed.object.id, 'the same object, in the same place').toBe(objectBefore.id);
  expect(fixed.object.x).toBe(objectBefore.x);
  expect(fixed.object.y).toBe(objectBefore.y);
  expect(fixed.object.w).toBe(objectBefore.w);
  expect(fixed.object.h).toBe(objectBefore.h);
  expect(fixed.object.panelId || null).toBe(objectBefore.panelId);
  expect(fixed.index, 'the same layer').toBe(objectBefore.index);
  expect(fixed.pageDoc.objects.length, 'no second picture').toBe(objectsBefore);
  expect(fixed.comic.characters.length, 'no orphan character').toBe(charactersBefore);
  const hashAfter = poseHash(fixed.character);
  expect(hashAfter, 'the picture really is the fixed one').not.toBe(hashBefore);
  expect(fixed.character.id).toBe(heroId);

  // One Ctrl+Z: the original paste is back, exactly as it was.
  await page.locator('#undo').click();
  const back = await until(page, async () => {
    const now = await saved(page, heroId);
    return now.character && poseHash(now.character) === hashBefore ? now : null;
  }, 'the original paste back after one undo');
  expect(poseHash(back.character)).toBe(hashBefore);
  expect(back.character.name).toBe(before.character.name);
  await expect(page.locator('#redo')).toHaveAttribute('title', 'Redo fix picture');

  // One Ctrl+Y: the fixed one again.
  await page.locator('#redo').click();
  const again = await until(page, async () => {
    const now = await saved(page, heroId);
    return now.character && poseHash(now.character) !== hashBefore ? now : null;
  }, 'the fixed picture back after one redo');
  expect(poseHash(again.character)).toBe(hashAfter);
  expect(errors).toEqual([]);
});

test('(5) a plain picture (📦 Object) is replaced in the same place and layer', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  await goToPage(page, STORY_PAGE);
  // A plain block comes in as a picture object, not a character.
  await pastePicture(page, 'block');
  await expect(page.getByRole('button', { name: '🪄 Fix it' })).toBeVisible();
  await expect(page.getByRole('button', { name: '📦 Object' })).toHaveAttribute('aria-pressed', 'true');
  const before = await until(page, async () => {
    const comic = await savedComic(page);
    const pageDoc = comic.pages[STORY_PAGE - 1];
    const object = pageDoc.objects.find((o) => o.type === 'image');
    return object ? { comic, pageDoc, object } : null;
  }, 'the pasted picture in the saved comic');
  const boxBefore = {
    x: before.object.x, y: before.object.y, w: before.object.w, h: before.object.h,
    panelId: before.object.panelId || null,
    index: before.pageDoc.objects.indexOf(before.object),
  };
  const objectsBefore = before.pageDoc.objects.length;
  const charactersBefore = before.comic.characters.length;

  await page.getByRole('button', { name: '🪄 Fix it' }).click();
  const step = page.locator('dialog.mychars-dialog');
  await expect(step).toBeVisible();
  const save = step.getByRole('button', { name: '✅ Save character' });
  await expect(save).toBeEnabled({ timeout: 15000 });
  await save.click();
  await expect(step).toHaveCount(0);
  await expect(page.locator('#undo')).toHaveAttribute('title', 'Undo fix picture');

  const after = await waitForPaste(page);
  expect(after.object.x).toBe(boxBefore.x);
  expect(after.object.y).toBe(boxBefore.y);
  expect(after.object.w).toBe(boxBefore.w);
  expect(after.object.h).toBe(boxBefore.h);
  expect(after.object.panelId || null).toBe(boxBefore.panelId);
  expect(after.index, 'the same layer').toBe(boxBefore.index);
  expect(after.pageDoc.objects.length, 'one picture, not two').toBe(objectsBefore);
  expect(after.pageDoc.objects.some((o) => o.type === 'image'), 'the old picture is gone').toBe(false);
  expect(after.comic.characters.length, 'exactly one new character').toBe(charactersBefore + 1);

  // One Ctrl+Z brings the plain picture back, in its place and layer.
  await page.locator('#undo').click();
  await until(page, async () => {
    const comic = await savedComic(page);
    return comic.pages[STORY_PAGE - 1].objects.some((o) => o.type === 'image');
  }, 'the plain picture back after one undo');
  expect(errors).toEqual([]);
});

test('(6) a picture changed under the step is not overwritten, and the words say why', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ready(page);
  await goToPage(page, STORY_PAGE);
  await pastePicture(page, 'stick');
  await expect(page.getByRole('button', { name: '🪄 Fix it' })).toBeVisible();
  const before = await waitForPaste(page);
  const heroId = before.object.characterId;
  const charactersBefore = before.comic.characters.length;

  await page.getByRole('button', { name: '🪄 Fix it' }).click();
  const step = page.locator('dialog.mychars-dialog');
  await expect(step).toBeVisible();
  const save = step.getByRole('button', { name: '✅ Save character' });
  await expect(save).toBeEnabled({ timeout: 15000 });

  // The picture changes while the step is open. A dialog is modal, so a person
  // cannot press ↩️ Undo beside it; the tab next door can, and the app's own
  // undo button is what that press runs.
  await page.evaluate(() => /** @type {HTMLButtonElement} */ (document.getElementById('undo')).click());
  await page.waitForTimeout(400);

  await save.click();
  await expect(step).toHaveCount(0);
  // The new picture was saved the way My stuff saves one: as its own character,
  // never written over the picture that had gone.
  const after = await until(page, async () => {
    const now = await saved(page);
    return now.object && now.object.characterId !== heroId ? now : null;
  }, 'the new character saved beside the old one');
  expect(after.object.characterId).not.toBe(heroId);
  expect(after.comic.characters.some((c) => c.id === heroId), 'the old character stays gone').toBe(false);
  expect(after.comic.characters.length, 'one new character, not two').toBe(charactersBefore);
  // ...and in plain words.
  await expect(page.locator('#status')).toContainText('changed while you were fixing it');
  expect(errors).toEqual([]);
});
