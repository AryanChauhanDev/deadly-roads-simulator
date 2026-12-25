import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('dispatch reflects actual physics startup and opens cargo without an extra gate', async ({ page }) => {
  // Holding the actual WASM fetch, not the UI clock, keeps the stage in Physics.
  let release: () => void = () => {};
  const gate = new Promise<void>(done => { release = done; });
  await page.route('**/wasm/HavokPhysics.wasm', async route => { await gate; await route.continue(); });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const cover = page.getByTestId('loading-screen');
    await expect(cover.locator('[aria-current=step]')).toHaveText('Physics');
    await expect(cover.getByRole('status')).toHaveText('Starting vehicle physics…');
    await expect(cover.getByRole('figure')).toHaveAccessibleName('Main route elevation profile');
    await expect(page.getByTestId('btn-mission-cargo')).toHaveCount(0);
  } finally { release(); }
  await page.getByTestId('menu-tab-drive').click();
  await page.getByTestId('btn-mission-cargo').click();
  await expect(page.getByTestId('gameplay-hud')).toBeVisible();
  await expect(page.getByTestId('hud-mission-title')).toHaveText('Baltal Supply Run');
  await expect(page.getByTestId('loading-screen')).toHaveCount(0);
});

test('renderer failure stops loading and offers a working retry', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('boot-test:retry')) return;
    sessionStorage.setItem('boot-test:retry', '1');
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
      if (/webgl/i.test(args[0])) return null;
      return original.apply(this, args);
    } as typeof original;
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const failure = page.getByTestId('init-error-screen');
  await expect(failure.getByRole('alert')).toContainText('Couldn’t start the expedition: renderer');
  await expect(page.getByTestId('loading-screen')).toHaveCount(0);
  await failure.getByRole('button', { name: 'Retry startup' }).click();
  await expect(page.getByTestId('btn-continue')).toBeVisible({ timeout: 30_000 });
});
