/**
 * F2 joined (after B1..B4): the character form opens empty until ⭐; ⭐ then a
 * successful copy makes "last" the next start; chips under "Ones I made before:";
 * Empty the boxes; Forget;
 * never in the saved comic. Laptop only.
 */
/* global indexedDB, localStorage */
import { test, expect } from '@playwright/test';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';
let outside = 0;

test.beforeEach(async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  outside = 0;
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => { outside += 1; return route.abort(); });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
});

/**
 * The newest auto-saved comic, or null. Defensive: a missing 'comics' store or
 * no row is "nothing yet"; the db is always closed. Callers POLL it.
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

async function openCharacterForm(page) {
  await page.getByRole('button', { name: /Make with ChatGPT|✨/ }).first().click();
  await page.getByRole('button', { name: /A character/ }).click();
}
const who = (page) => page.getByRole('textbox', { name: /Who is it/ });

test('empty until ⭐, then the last request of this comic', async ({ page }) => {
  await page.goto('/');
  await openCharacterForm(page);
  await expect(who(page)).toHaveValue('');
  // no ⭐ and no last request: the pickers open as main did (S1)
  await expect(page.getByRole('combobox', { name: /pose/i })).toHaveValue('standing');
  await expect(page.getByRole('combobox', { name: /style/i })).toHaveValue('cartoon');
  await who(page).fill('a robot');
  await page.getByRole('button', { name: '⭐ Remember this character' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('comic-studio:ai-character-star') || ''), { timeout: 5000 }).toContain('a robot');
  await who(page).fill('a dragon');
  await page.getByRole('link', { name: /Copy and open ChatGPT/ }).click();
  await page.keyboard.press('Escape');
  await openCharacterForm(page);
  await expect(who(page)).toHaveValue('a dragon');
  // the who words are selected after a fill: typing replaces them
  await page.getByRole('button', { name: '⭐ Use my remembered one' }).click();
  await page.keyboard.type('a cat');
  await expect(who(page)).toHaveValue('a cat');
  // chips, under their own small heading
  await expect(page.locator('[data-chip]').first()).toHaveText(/a dragon/);
  await expect(page.locator('.aipic-start-recents')).toContainText('Ones I made before:');
  await page.getByRole('button', { name: '🧹 Empty the boxes' }).click();
  await expect(who(page)).toHaveValue('');
  // never in the comic
  await expect.poll(async () => JSON.stringify(await savedComic(page) || {}), { timeout: 10000 }).not.toContain('a dragon');
  await page.getByRole('button', { name: 'Forget my saved character details' }).click();
  // It asks first (plan B4): the star is still there while the question is.
  const ask = page.getByRole('dialog', { name: 'Forget my saved character details' });
  await expect(ask).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('comic-studio:ai-character-star'))).not.toBeNull();
  await ask.getByRole('button', { name: 'Forget them' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('comic-studio:ai-character-star')), { timeout: 5000 }).toBeNull();
  expect(outside).toBe(0);
});
