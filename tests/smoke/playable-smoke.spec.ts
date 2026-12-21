import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __DEADLY_ROADS_DEBUG__?: import('../../src/schemas/telemetry.ts').DeadlyRoadsDebugAPI;
  }
}

test('boots the truck, renders the road and advances under driver input', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const canvas = page.locator('[data-testid="game-canvas"]');
  await expect(canvas).toBeVisible();
  await page.waitForFunction(() => {
    const api = window.__DEADLY_ROADS_DEBUG__;
    return !!api?.getSnapshot().vehicle;
  });
  const menu = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot());
  expect(menu.vehicle.vehicleId).toBe('garuda-k650');
  await page.getByTestId('btn-mission-cargo').click();
  const before = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot());
  await page.evaluate(() => {
    window.__DEADLY_ROADS_DEBUG__!.setVehicleInputOverride({ throttle: 0.75, brake: 0, steer: 0 });
    window.__DEADLY_ROADS_DEBUG__!.advanceSimulationForTest(1.5);
  });
  const after = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__!.getSnapshot());
  expect(after.vehicle.speedKmh).toBeGreaterThan(1);
  expect(after.playerPose.worldPos.z).toBeGreaterThan(before.playerPose.worldPos.z + 0.5);
  expect(errors).toEqual([]);
});
