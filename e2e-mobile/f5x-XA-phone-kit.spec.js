/**
 * Fix round XA: the adventure's chip-size change and paste hint stay on the
 * laptop. A phone keeps its 54 px chips and does not see a Ctrl+V hint it
 * cannot use.
 */
import { test, expect } from '@playwright/test';

test('a phone keeps its 54 px adventure chips and does not see the paste hint', async ({ page }, testInfo) => {
  test.skip(!/iphone|pixel|412x915/.test(testInfo.project.name), 'phones only');
  await page.goto('/');
  await expect(page.locator('#stage canvas.lower-canvas')).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.locator('button[data-tool="storyboard"]').click();
  const dialog = page.locator('.storyboard-dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '📖 4-page adventure' }).click();
  const chip = dialog.locator('.storyboard-pick').first();
  await expect(chip).toBeVisible();
  // The row is drawn again as the pictures arrive: read the chip once it settles.
  await expect.poll(async () => {
    const box = await chip.boundingBox();
    return box ? box.height : 0;
  }, { timeout: 10000 }).toBeGreaterThanOrEqual(54);
  await expect(dialog.locator('.storyboard-kit-hint')).toBeHidden();
});
