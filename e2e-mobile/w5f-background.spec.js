/**
 * Wave 5 review fix: a Background nudged two units by the arrow keys is still
 * the panel's background (the same reading backgroundFrame gives it), so the
 * object bar offers neither ➕ Bigger nor ➖ Smaller.
 *
 * Real browser, laptop window; the pushed box is read from IndexedDB autosave.
 */
/* global indexedDB, DataTransfer, ClipboardEvent */
import { test, expect } from '@playwright/test';
import { addPage } from './joined.js';

const LAPTOP_PROJECT = 'chromium-laptop-1366x768';

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== LAPTOP_PROJECT, `the laptop window only (${testInfo.project.name})`);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('comic-studio.install-note-seen', '1');
      localStorage.setItem('comic-studio.sample-note-seen', '1');
    } catch { /* harmless */ }
  });
});

/** The newest auto-saved comic, or null. Defensive; callers POLL it. */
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

async function savedObjects(page) {
  const comic = await savedComic(page);
  return comic ? comic.pages.flatMap((p) => p.objects || []) : [];
}

function barButton(page, label) {
  return page.locator('.objects-bar > .objects-button', { hasText: label });
}

/** Paint a busy test picture in the page and hand back its PNG bytes as base64. */
function png(page) {
  return page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = 400;
    const g = c.getContext('2d');
    for (let i = 0; i < 25; i += 1) {
      g.fillStyle = `hsl(${i * 14} 80% 50%)`;
      g.fillRect(0, i * 16, 800, 16);
    }
    return c.toDataURL('image/png').split(',')[1];
  });
}

/** Ctrl+V a picture, as the browser does for a real paste. */
async function pastePicture(page) {
  const bytes = await png(page);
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

async function readyLaptop(page) {
  await page.goto('./');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await addPage(page);
  await page.waitForTimeout(300);
}

async function withPanels(page) {
  await page.locator('#tools button[data-tool="layout"]').click();
  const two = page.locator('.panels-choice', { hasText: '2' }).first();
  await expect(two).toBeVisible();
  await two.click();
  await page.keyboard.press('Escape');
}

test('a Background nudged two units is still a Background and gets no Bigger or Smaller', async ({ page }) => {
  await readyLaptop(page);
  await withPanels(page);
  await pastePicture(page);
  await expect(page.locator('.objects-bar')).toBeVisible();
  await expect(barButton(page, '➕ Bigger')).toBeHidden();
  await expect(barButton(page, '➖ Smaller')).toBeHidden();

  const imageOf = async () => (await savedObjects(page)).filter((o) => o.type === 'image').at(-1) || {};
  await expect.poll(async () => (await imageOf()).type, { timeout: 10000 }).toBe('image');
  const start = await imageOf();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await imageOf()).x, { timeout: 10000 }).toBe(start.x + 2);
  await expect(barButton(page, '➕ Bigger')).toBeHidden();
  await expect(barButton(page, '➖ Smaller')).toBeHidden();
});
