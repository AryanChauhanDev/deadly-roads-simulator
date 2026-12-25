import { expect, test } from '@playwright/test';

// Runs on desktop and mobile; the long passenger-bus scenario covers persistence on desktop only.
test('a saved setting survives a reload', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  const open = async () => {
    await page.getByTestId('btn-open-settings').click({ timeout: 120_000 });
  };
  await open();
  await page.getByTestId('settings-preset-High').click();
  await page.getByTestId('settings-tab-data').click();
  await page.getByTestId('settings-save-now').click();
  await expect(page.getByTestId('settings-modal')).toContainText('Saved to IndexedDB');
  await page.reload();
  await open();
  await expect(page.getByTestId('settings-preset-High')).toHaveClass(/dr-btn-primary/);
});
