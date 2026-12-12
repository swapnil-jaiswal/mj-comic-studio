/**
 * W8 / B5: a NEW Hero fancy title is gold (laptop only).
 *
 * Fable and Astra both approved "Hero title default yellow with a dark outline":
 * a caption's own words are already red, so a red hero title with a red solid
 * edge read as one red blob. The first tap on "💥 Hero title" now starts on the
 * gold swatch the panel already offers, with that set's dark outline - no new
 * colour is added anywhere.
 *
 * Titles in comics saved before this change keep the colours they were saved
 * with, so an old comic must not change a single pixel: the second check loads
 * one (a saved comic whose hero title says red) and reads the colours back out
 * of the comic the app auto-saves.
 */
/* global indexedDB, localStorage */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

// Playwright wants the first argument destructured; this hook reads none of it.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
});

/**
 * The newest auto-saved comic, or null. Defensive; callers POLL it.
 * @param {import('@playwright/test').Page} page
 */
function savedComic(page) {
  return page.evaluate(() => new Promise((resolve) => {
    let open;
    try { open = indexedDB.open('comic-studio'); } catch { resolve(null); return; }
    open.onerror = () => resolve(null);
    open.onupgradeneeded = () => { /* the app has not made the db yet */ };
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('comics')) { db.close(); resolve(null); return; }
      try {
        const all = db.transaction('comics', 'readonly').objectStore('comics').getAll();
        all.onerror = () => { db.close(); resolve(null); };
        all.onsuccess = () => {
          db.close();
          const rows = (all.result || []).filter((r) => r && typeof r.json === 'string')
            .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
          try { resolve(rows.length ? JSON.parse(rows[0].json) : null); } catch { resolve(null); }
        };
      } catch { db.close(); resolve(null); }
    };
  }));
}

/**
 * The hero fancy title in the saved comic (the one this test made), with the
 * comic it lives in.
 * @param {import('@playwright/test').Page} page
 */
async function savedHero(page) {
  const comic = await savedComic(page);
  const captions = comic
    ? comic.pages.flatMap((p) => (p.objects || []).filter((o) => o && o.type === 'caption'))
    : [];
  const hero = captions.filter((o) => o.fancy && o.fancy.look === 'hero').at(-1) || null;
  return { comic, hero };
}

/** Add a caption and pick "💥 Hero title" on it. */
async function makeHeroTitle(page) {
  await page.locator('#tools button[data-tool="caption"]').click();
  await expect(page.locator('.captions-style')).toBeVisible();
  // The Caption tool's caption is on the page and saved before a style is picked.
  await expect.poll(async () => {
    const { comic } = await savedHero(page);
    const captions = comic
      ? comic.pages.flatMap((p) => (p.objects || []).filter((o) => o && o.type === 'caption'))
      : [];
    return captions.some((o) => o.text === 'Meanwhile...');
  }, { timeout: 15000 }).toBe(true);
  const style = page.locator('.captions-style');
  await style.getByRole('button', { name: 'Fancy title' }).click();
  await style.getByRole('button', { name: 'Hero title' }).click();
}

/**
 * Rewrite the newest saved comic the way an older copy of the app saved it: its
 * hero title says red. Written straight to the app's own database, because that
 * is the only way to have "a comic saved before this change" in a browser.
 * @param {import('@playwright/test').Page} page
 */
function paintHeroRed(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('comic-studio');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const t = db.transaction('comics', 'readwrite');
      const store = t.objectStore('comics');
      const all = store.getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => {
        const rows = (all.result || []).filter((r) => r && typeof r.json === 'string')
          .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
        if (!rows.length) return;
        const row = rows[0];
        let comic;
        try { comic = JSON.parse(row.json); } catch { return; }
        for (const p of comic.pages || []) {
          for (const o of p.objects || []) {
            if (o && o.fancy && o.fancy.look === 'hero') o.fancy.colours = 'red';
          }
        }
        store.put({ ...row, json: JSON.stringify(comic) });
      };
      t.oncomplete = () => { db.close(); resolve(true); };
      t.onerror = () => reject(t.error);
    };
  }));
}

test('a new Hero title is gold, and the gold swatch shows as chosen', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
  await page.goto('./');

  await makeHeroTitle(page);

  // Saved on the gold set (the existing one), with its dark outline.
  await expect.poll(async () => (await savedHero(page)).hero?.fancy?.colours, { timeout: 10000 }).toBe('gold');
  const { hero } = await savedHero(page);
  expect(hero.fancy).toEqual({ look: 'hero', colours: 'gold', curve: 1, pop: false });

  // And the panel says so: gold is the chosen swatch, red is not.
  const style = page.locator('.captions-style');
  await expect(style.getByRole('button', { name: 'Gold', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(style.getByRole('button', { name: 'Red', exact: true })).toHaveAttribute('aria-pressed', 'false');

  expect(errors).toEqual([]);
});

test('a comic saved with an old red Hero title keeps its colours', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
  await page.goto('./');

  await makeHeroTitle(page);
  await expect.poll(async () => (await savedHero(page)).hero?.fancy?.colours, { timeout: 10000 }).toBe('gold');
  const before = (await savedHero(page)).hero;

  // The comic is now one an older copy of the app saved: red hero title.
  await page.waitForTimeout(400);
  await paintHeroRed(page);
  await page.reload();

  // The app offers the comic it had open; take it.
  const recover = page.locator('#recover-dialog');
  await recover.waitFor({ state: 'visible', timeout: 20000 }).catch(() => { /* it opens by itself */ });
  if (await recover.isVisible().catch(() => false)) {
    await recover.getByRole('button', { name: 'Yes, open it' }).click();
    await expect(recover).toBeHidden();
  }

  // Loading it does not repaint it: the title still says red, and so does the
  // comic the app saves again after opening it.
  await expect.poll(async () => (await savedHero(page)).hero?.fancy?.colours, { timeout: 20000 }).toBe('red');
  await page.waitForTimeout(800);
  const { hero: after } = await savedHero(page);
  expect(after.id).toBe(before.id);
  expect(after.fancy).toEqual({ look: 'hero', colours: 'red', curve: 1, pop: false });

  expect(errors).toEqual([]);
});
