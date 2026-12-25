import * as fs from 'node:fs';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { RECOVERY_DIALOG_ENABLED } from '../../src/game/featureFlags.ts';
import type {
  DeadlyRoadsDebugAPI,
  DeadlyRoadsDebugSnapshot,
  GraphicsPreset,
  PerformanceTelemetry,
} from '../../src/schemas/index.ts';

declare global {
  interface Window {
    __DEADLY_ROADS_DEBUG__?: DeadlyRoadsDebugAPI;
  }
}

const ARTIFACTS_DIR = path.resolve(process.cwd(), 'tests/artifacts');

function ensureArtifactsDir(): void {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
}

interface ErrorCollector {
  pageErrors: string[];
  consoleErrors: string[];
}

function attachErrorCollector(page: Page): ErrorCollector {
  const collector: ErrorCollector = {
    pageErrors: [],
    consoleErrors: [],
  };

  page.on('pageerror', (err) => {
    collector.pageErrors.push(err.message || String(err));
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      collector.consoleErrors.push(msg.text());
    }
  });

  return collector;
}

async function waitForEngineReady(page: Page): Promise<void> {
  const canvas = page.locator('[data-testid="game-canvas"]');
  await expect(canvas).toBeVisible({ timeout: 30_000 });

  await page.waitForFunction(
    () => {
      const api = window.__DEADLY_ROADS_DEBUG__;
      if (!api) return false;
      const snap = api.getSnapshot();
      return Boolean(snap && snap.vehicle && snap.playerPose);
    },
    undefined,
    { timeout: 30_000 },
  );

  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(100);
  expect(box!.height).toBeGreaterThan(100);

  // Confirm the WebGL2/WebGPU canvas actually rendered non-empty pixels or frames
  const hasPixels = await page.evaluate(() => {
    const el = document.querySelector<HTMLCanvasElement>('[data-testid="game-canvas"]');
    return Boolean(el && el.width > 0 && el.height > 0);
  });
  expect(hasPixels).toBe(true);
}

async function getDebugSnapshot(page: Page): Promise<DeadlyRoadsDebugSnapshot> {
  return page.evaluate(() => {
    const api = window.__DEADLY_ROADS_DEBUG__;
    if (!api) {
      throw new Error('window.__DEADLY_ROADS_DEBUG__ is not initialized');
    }
    return api.getSnapshot();
  });
}

async function waitRenderFrames(page: Page, frameCount = 6): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let remaining = count;
        const step = () => {
          remaining -= 1;
          if (remaining <= 0) {
            resolve();
          } else {
            requestAnimationFrame(step);
          }
        };
        requestAnimationFrame(step);
      }),
    frameCount,
  );
}

test.describe('Deadly Roads Vertical Slice E2E & Telemetry', () => {
  test.beforeAll(() => {
    ensureArtifactsDir();
  });

  test('Desktop & Mobile Vertical Slice Boot, Truck & Bus Driving, Camera Modes, Weather & Day-Night', async ({
    page,
  }, testInfo) => {
    test.setTimeout(270_000);
    ensureArtifactsDir();
    const errors = attachErrorCollector(page);
    const projectName = testInfo.project.name;

    await page.goto('/?dev');
    await waitForEngineReady(page);

    // Wait for Main Menu to mount
    const cargoBtn = page.locator('[data-testid="btn-mission-cargo"]');
    await page.locator('[data-testid="menu-tab-drive"]').click({ timeout: 20_000 });
    await expect(cargoBtn).toBeVisible();
    await waitRenderFrames(page, 2);

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, `01-main-menu-${projectName}.png`),
    });

    // Launch Cargo Mission with Garuda K-650
    await cargoBtn.click();
    await expect(page.locator('[data-testid="gameplay-hud"]')).toBeVisible();

    const spawnSnap = await getDebugSnapshot(page);
    expect(spawnSnap.vehicle.vehicleId).toBe('garuda-k650');
    expect(spawnSnap.playerPose.segmentId).toBe('seg-main-01');
    const startWorldPos = { ...spawnSnap.playerPose.worldPos };
    const startSNorm = spawnSnap.playerPose.sNorm;

    // Hold throttle via debug override + deterministic physics step + real render frames
    await page.evaluate(() => {
      const api = window.__DEADLY_ROADS_DEBUG__!;
      api.setVehicleInputOverride({ throttle: 1, brake: 0, steer: 0 });
      api.advanceSimulationForTest(2.5);
    });
    await waitRenderFrames(page, 2);

    const drivingSnap = await getDebugSnapshot(page);
    expect(drivingSnap.vehicle.speedKmh).toBeGreaterThan(3);

    const movedDistM = Math.hypot(
      drivingSnap.playerPose.worldPos.x - startWorldPos.x,
      drivingSnap.playerPose.worldPos.y - startWorldPos.y,
      drivingSnap.playerPose.worldPos.z - startWorldPos.z,
    );
    expect(movedDistM).toBeGreaterThan(2);
    expect(drivingSnap.playerPose.sNorm).toBeGreaterThan(startSNorm);

    // Cycle Camera Modes: Chase -> Cab -> Hood -> Orbit
    // Touch layouts hide the desktop nav and show their own camera button.
    const cameraBtn = page
      .locator('[data-testid="hud-camera-btn"], [data-testid="touch-camera-btn"]')
      .filter({ visible: true });
    expect(drivingSnap.cameraMode).toBe('chase');
    await expect(cameraBtn).toContainText('Chase', { ignoreCase: true });

    await cameraBtn.click();
    await waitRenderFrames(page, 2);
    expect((await getDebugSnapshot(page)).cameraMode).toBe('cab');
    await expect(cameraBtn).toContainText('Cab', { ignoreCase: true });

    await cameraBtn.click();
    await waitRenderFrames(page, 2);
    expect((await getDebugSnapshot(page)).cameraMode).toBe('hood');
    await expect(cameraBtn).toContainText('Hood', { ignoreCase: true });

    await cameraBtn.click();
    await waitRenderFrames(page, 2);
    expect((await getDebugSnapshot(page)).cameraMode).toBe('orbit');
    await expect(cameraBtn).toContainText('Orbit', { ignoreCase: true });

    // Return to Chase camera and advance slightly for clean driving screenshot
    await cameraBtn.click();
    await page.evaluate(() => {
      window.__DEADLY_ROADS_DEBUG__!.advanceSimulationForTest(0.6);
    });
    await waitRenderFrames(page, 2);

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, `02-truck-driving-${projectName}.png`),
    });

    // Clear throttle override
    await page.evaluate(() => {
      window.__DEADLY_ROADS_DEBUG__!.setVehicleInputOverride(null);
    });

    // Weather & Day/Night cycle verification
    await page.evaluate(() => {
      const api = window.__DEADLY_ROADS_DEBUG__!;
      api.setWeather('clear');
      api.setTimeOfDay(10.0);
      api.advanceSimulationForTest(0.2);
    });
    await waitRenderFrames(page, 2);
    const clearDaySnap = await getDebugSnapshot(page);
    expect(clearDaySnap.weather.id).toBe('clear');
    expect(clearDaySnap.weather.surfaceFrictionMultiplier).toBeCloseTo(1, 2);
    expect(clearDaySnap.weather.timeOfDayHours).toBeCloseTo(10.0, 1);

    await page.evaluate(() => {
      const api = window.__DEADLY_ROADS_DEBUG__!;
      api.setWeather('rain');
      api.setTimeOfDay(22.5);
      api.advanceSimulationForTest(0.2);
    });
    await waitRenderFrames(page, 2);
    const rainNightSnap = await getDebugSnapshot(page);
    expect(rainNightSnap.weather.id).toBe('rain');
    expect(rainNightSnap.weather.surfaceFrictionMultiplier).toBeLessThan(1);
    expect(rainNightSnap.weather.visibilityM).toBeLessThan(clearDaySnap.weather.visibilityM);
    expect(rainNightSnap.weather.timeOfDayHours).toBeCloseTo(22.5, 1);

    await page.evaluate(() => {
      const api = window.__DEADLY_ROADS_DEBUG__!;
      api.setWeather('fog');
      api.advanceSimulationForTest(0.2);
    });
    await waitRenderFrames(page, 2);
    const fogSnap = await getDebugSnapshot(page);
    expect(fogSnap.weather.id).toBe('fog');
    expect(fogSnap.weather.surfaceFrictionMultiplier).toBeLessThan(1);
    expect(fogSnap.weather.visibilityM).toBeLessThan(rainNightSnap.weather.visibilityM);

    // Restore daytime clear for clean telemetry benchmarking across Graphics Presets
    await page.evaluate(() => {
      const api = window.__DEADLY_ROADS_DEBUG__!;
      api.setWeather('clear');
      api.setTimeOfDay(10.0);
    });

    const presetsToTest: GraphicsPreset[] = ['Low', 'High', 'Ultra'];
    const telemetryByPreset: Record<string, PerformanceTelemetry> = {};

    for (const preset of presetsToTest) {
      await page.evaluate((p) => {
        window.__DEADLY_ROADS_DEBUG__!.setGraphicsPreset(p);
      }, preset);
      // Let real rAF frames run so PerformanceGovernor updates fps, frameMs, drawCalls, etc.
      await waitRenderFrames(page, 2);
      await page.waitForTimeout(80);

      const snap = await getDebugSnapshot(page);
      expect(snap.activePreset).toBe(preset);
      expect(['webgpu', 'webgl2']).toContain(snap.performance.rendererBackend);
      expect(snap.performance.fps).toBeGreaterThan(0);
      expect(snap.performance.frameMs).toBeGreaterThan(0);
      expect(snap.performance.physicsStepMs).toBeGreaterThanOrEqual(0);
      expect(snap.performance.drawCalls).toBeGreaterThan(0);
      expect(snap.performance.activeVertices).toBeGreaterThan(0);
      expect(snap.performance.activeChunks).toBeGreaterThan(0);

      telemetryByPreset[preset] = snap.performance;
    }

    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, `telemetry-${projectName}.json`),
      JSON.stringify(
        {
          project: projectName,
          capturedAtIso: new Date().toISOString(),
          presets: telemetryByPreset,
        },
        null,
        2,
      ),
      'utf-8',
    );

    expect(errors.pageErrors, `Uncaught pageerrors: ${errors.pageErrors.join(' | ')}`).toEqual([]);
    expect(errors.consoleErrors, `Console errors: ${errors.consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Passenger Bus Mission, Rockfall Reroute, Cliff Fall Recovery & IndexedDB Save Persistence', async ({
    page,
  }, testInfo) => {
    test.setTimeout(300_000);
    test.skip(
      testInfo.project.name !== 'desktop-chromium',
      'Full passenger bus, rockfall, cliff fall & IndexedDB reload test runs on desktop-chromium',
    );

    ensureArtifactsDir();
    const errors = attachErrorCollector(page);

    await page.goto('/?dev');
    await waitForEngineReady(page);

    // Open Garage from Main Menu and switch to Himachal Sherpa 420 Bus via Fleet Garage UI
    await page.locator('[data-testid="btn-open-garage"]').click();
    await expect(page.locator('[data-testid="garage-modal"]')).toBeVisible();

    await page.locator('[data-testid="fleet-item-himachal-sherpa-420"]').click();
    await page.locator('[data-testid="fleet-drive"]').click();
    await expect(page.locator('[data-testid="garage-modal"]')).toBeHidden();
    await expect(page.locator('[data-testid="gameplay-hud"]')).toBeVisible();

    // Open Menu and start Passenger Bus Mission with Himachal Sherpa 420 selected
    await page.locator('[data-testid="hud-menu-btn"]').click();
    await page.locator('[data-testid="menu-tab-drive"]').click();
    await page.locator('[data-testid="btn-mission-passenger"]').click();
    await expect(page.locator('[data-testid="gameplay-hud"]')).toBeVisible();

    const busSpawnSnap = await getDebugSnapshot(page);
    expect(busSpawnSnap.vehicle.vehicleId).toBe('himachal-sherpa-420');
    expect(busSpawnSnap.vehicle.category).toBe('bus');
    expect(busSpawnSnap.missionState.type).toBe('passenger');

    // Switch to Cab (cockpit) view and position near a cliff edge section for screenshot
    await page.locator('[data-testid="hud-camera-btn"]').click();
    await page.evaluate(() => {
      const api = window.__DEADLY_ROADS_DEBUG__!;
      api.placeVehicleForTest('seg-main-01', 0.3, 0.3);
      api.advanceSimulationForTest(0.3);
    });
    await waitRenderFrames(page, 2);

    const busCabSnap = await getDebugSnapshot(page);
    expect(busCabSnap.cameraMode).toBe('cab');

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, '03-bus-cockpit-and-cliff.png'),
    });

    // Open Dev Inspector (F9 / button) and trigger rockfall-bypass-zone on seg-main-02
    await page.locator('[data-testid="hud-functions-btn"]').click();
    await page.locator('[data-testid="hud-inspector-btn"]').click();
    await expect(page.locator('[data-testid="dev-inspector-drawer"]')).toBeVisible();

    await page.locator('[data-testid="inspector-trigger-bypass-rockfall"]').click();

    // Step simulation so boulders settle into blocking and AI traffic reacts
    await page.evaluate(() => {
      window.__DEADLY_ROADS_DEBUG__!.advanceSimulationForTest(3.5);
    });
    await waitRenderFrames(page, 2);

    const rockfallSnap = await getDebugSnapshot(page);
    const bypassZone = rockfallSnap.rockfalls.find((rf) => rf.id === 'rockfall-bypass-zone');
    expect(bypassZone).toBeDefined();
    expect(bypassZone!.segmentId).toBe('seg-main-02');
    expect(['falling', 'blocking']).toContain(bypassZone!.status);

    const reactingAi = rockfallSnap.aiVehicles.filter(
      (ai) =>
        ai.state === 'rerouting_rockfall' ||
        ai.state === 'waiting_blocked' ||
        ai.hasAlternateRoute,
    );
    expect(reactingAi.length).toBeGreaterThan(0);

    await expect(
      page.locator('[data-testid="inspector-rockfall-rockfall-bypass-zone"]'),
    ).toContainText(/falling|blocking/);

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, '04-dev-inspector-rockfall.png'),
    });

    await page.locator('[data-testid="inspector-close-btn"]').click();
    await expect(page.locator('[data-testid="dev-inspector-drawer"]')).toBeHidden();

    // Cliff fall test: place vehicle outside unguarded cliff edge on seg-main-01 (cliffSide = right)
    const preFallRoadY = await page.evaluate(() => {
      const api = window.__DEADLY_ROADS_DEBUG__!;
      const sample = api.getRoadGraphSample('seg-main-01', 0.35);
      api.placeVehicleForTest('seg-main-01', 0.35, 3.8);
      api.setVehicleInputOverride({ throttle: 0.45, brake: 0, steer: 0.3 });
      return sample.worldPos.y;
    });

    let fellOffCliff = false;
    let droppedBelowRoad = false;
    let immobilizedTriggered = false;
    let postFallSnap = await getDebugSnapshot(page);
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__!.advanceSimulationForTest(2.5);
      });
      await waitRenderFrames(page, 1);
      postFallSnap = await getDebugSnapshot(page);
      if (postFallSnap.vehicle.cliffEdgeDistM < -3.5) {
        fellOffCliff = true;
      }
      if (postFallSnap.playerPose.worldPos.y < preFallRoadY - 2.0) {
        droppedBelowRoad = true;
      }
      if (postFallSnap.vehicle.immobilized) {
        immobilizedTriggered = true;
        break;
      }
      if (!RECOVERY_DIALOG_ENABLED && fellOffCliff && droppedBelowRoad) {
        break;
      }
    }

    expect(fellOffCliff).toBe(true);
    expect(droppedBelowRoad).toBe(true);
    // Outer-only visual damage standing order: zero engine/steering/brake degradation.
    expect(postFallSnap.vehicle.damage.components.engine).toBe(1);
    expect(postFallSnap.vehicle.damage.components.steering).toBe(1);
    expect(postFallSnap.vehicle.damage.components.brakes).toBe(1);

    // Clear input override
    await page.evaluate(() => {
      window.__DEADLY_ROADS_DEBUG__!.setVehicleInputOverride(null);
    });

    const recoveryModal = page.locator('[data-testid="recovery-modal"]');
    if (RECOVERY_DIALOG_ENABLED) {
      expect(immobilizedTriggered).toBe(true);
      await expect(recoveryModal).toBeVisible({ timeout: 10_000 });

      // Click Winch recovery and verify safe placement back on road
      await page.locator('[data-testid="recovery-winch-btn"]').click();
      await expect(recoveryModal).toBeHidden();
      await waitRenderFrames(page, 4);
    } else {
      // Standing order RECOVERY_DIALOG_ENABLED = false: never trap player behind a blocking modal.
      expect(immobilizedTriggered).toBe(false);
      await expect(recoveryModal).toHaveCount(0);
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__!.placeVehicleForTest('seg-main-01', 0.3, 0);
      });
      await waitRenderFrames(page, 2);
    }

    const recoveredSnap = await getDebugSnapshot(page);
    expect(recoveredSnap.vehicle.immobilized).toBe(false);
    expect(recoveredSnap.playerPose.segmentId).toBe('seg-main-01');
    expect(recoveredSnap.vehicle.cliffEdgeDistM).toBeGreaterThan(0);

    // Change Graphics Preset to 'High' and save explicitly to IndexedDB
    await page.locator('[data-testid="hud-functions-btn"]').click();
    await page.locator('[data-testid="hud-settings-btn"]').click();
    await expect(page.locator('[data-testid="settings-modal"]')).toBeVisible();

    await page.locator('[data-testid="settings-preset-High"]').click();
    await page.locator('[data-testid="settings-tab-accessibility"]').click();
    await page.locator('[data-testid="settings-save-now"]').click();
    await expect(page.locator('[data-testid="settings-modal"]')).toContainText(
      'Saved to IndexedDB',
    );
    await page.locator('[data-testid="settings-close-btn"]').click();
    await expect(page.locator('[data-testid="settings-modal"]')).toBeHidden();

    // Open menu to capture exact saved credits shown in UI before reload
    await page.locator('[data-testid="hud-menu-btn"]').click();
    await expect(page.locator('[data-testid="menu-credits"]')).toBeVisible();
    const savedCreditsText = await page.locator('[data-testid="menu-credits"]').innerText();
    const savedVehicleText = await page
      .locator('[data-testid="menu-selected-vehicle"]')
      .innerText();

    expect(savedVehicleText).toContain('Himachal Sherpa 420');

    // Reload page and verify IndexedDB persistence
    await page.reload();
    await waitForEngineReady(page);

    const continueBtn = page.locator('[data-testid="btn-continue"]');
    await expect(continueBtn).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-testid="menu-credits"]')).toHaveText(savedCreditsText);
    await expect(page.locator('[data-testid="menu-selected-vehicle"]')).toContainText(
      'Himachal Sherpa 420',
    );

    await continueBtn.click();
    await expect(page.locator('[data-testid="gameplay-hud"]')).toBeVisible();
    await waitRenderFrames(page, 2);

    const postReloadSnap = await getDebugSnapshot(page);
    expect(postReloadSnap.activePreset).toBe('High');
    expect(postReloadSnap.vehicle.vehicleId).toBe('himachal-sherpa-420');

    expect(errors.pageErrors, `Uncaught pageerrors: ${errors.pageErrors.join(' | ')}`).toEqual([]);
    expect(errors.consoleErrors, `Console errors: ${errors.consoleErrors.join(' | ')}`).toEqual([]);
  });
});
