import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

// Independent v0.9.6 (M10-M14) visual & functional QA sweep.
// Captures 7 genuine 1280x720 screenshots under headless Chromium + SwiftShader WebGL2
// against `vite preview` and asserts 0 console errors & 0 page errors.

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';
const REPORT_PATH = 'docs/graphics-overhaul/v23-qa-metrics.json';

mkdirSync(SHOT_DIR, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitRenderFrames(page, frames = 4) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let left = count;
        const step = () => {
          left -= 1;
          if (left <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    frames,
  );
}

const server = spawn(
  'npx',
  ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'],
  { stdio: 'ignore' },
);

const report = {
  timestamp: new Date().toISOString(),
  note: 'Headless Chromium + SwiftShader CPU WebGL2. FPS reflects software rasterization, NOT real Mac/iPhone GPU performance.',
  consoleErrors: [],
  pageErrors: [],
  captures: {},
};

try {
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(BASE_URL);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      /* waiting */
    }
    await wait(500);
  }
  if (!ready) throw new Error('vite preview server did not start in time');

  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });

  const attachErrorListeners = (page, tag) => {
    page.on('pageerror', (e) => report.pageErrors.push({ tag, message: String(e) }));
    page.on('console', (m) => {
      if (m.type() === 'error') report.consoleErrors.push({ tag, text: m.text() });
    });
  };

  // =========================================================================
  // 1-4. MENU HERO CAMERA, WORLD MAP, TOUCH EDITOR, HINDI + 150% TUTORIAL
  // =========================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'menu-and-modals');

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-mission-cargo"]', { timeout: 120000 });
    await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, {
      timeout: 60000,
    });
    await wait(1500);
    await waitRenderFrames(page, 4);

    // 1. v23-menu-hero-1280.png (3/4 Hero Main Menu camera)
    const menuHeroInfo = await page.evaluate(() => {
      const version = document.querySelector('[data-testid="app-version"]')?.textContent?.trim() ?? null;
      const snap = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return {
        version,
        cameraMode: snap?.cameraMode ?? null,
        vehicleId: snap?.vehicle?.vehicleId ?? null,
        altitudeM: snap?.playerPose?.worldPos ? Math.round(snap.playerPose.worldPos.y) : null,
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v23-menu-hero-1280.png`, timeout: 60000 });
    report.captures.menuHero = menuHeroInfo;
    console.log('Captured v23-menu-hero-1280.png', JSON.stringify(menuHeroInfo));

    // 2. v23-world-map-1280.png (World Map modal with real road graph, elevation strip & custom waypoint)
    await page.click('[data-testid="btn-open-world-map"]');
    await page.waitForSelector('[data-testid="world-map-modal"]', { timeout: 30000 });
    await wait(350);
    const svgBox = await page.locator('[data-testid="world-map-svg"]').boundingBox();
    if (!svgBox) throw new Error('world-map-svg bounding box missing');
    // Click near upper-center of road graph to place a custom waypoint
    await page.mouse.click(svgBox.x + svgBox.width * 0.54, svgBox.y + svgBox.height * 0.36);
    await page.waitForSelector('[data-testid="world-map-clear-waypoint"]', { timeout: 10000 });
    await wait(250);
    const worldMapInfo = await page.evaluate(() => {
      const segments = document.querySelectorAll('[data-testid^="world-map-segment-"]').length;
      const hasClearWaypoint = Boolean(document.querySelector('[data-testid="world-map-clear-waypoint"]'));
      const modal = document.querySelector('[data-testid="world-map-modal"] .dr-m13-modal');
      const r = modal?.getBoundingClientRect();
      return {
        segments,
        hasClearWaypoint,
        modalFitsViewport: Boolean(r && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1),
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v23-world-map-1280.png`, timeout: 60000 });
    report.captures.worldMap = worldMapInfo;
    console.log('Captured v23-world-map-1280.png', JSON.stringify(worldMapInfo));
    await page.click('[data-testid="world-map-close"]');
    await wait(250);

    // 3. v23-touch-editor-1280.png (Touch Layout Editor opened from Settings -> Controls & Remap)
    await page.click('[data-testid="btn-open-settings"]');
    await page.waitForSelector('[data-testid="settings-modal"]', { timeout: 30000 });
    await page.click('[data-testid="settings-tab-controls"]');
    await wait(250);
    await page.locator('[data-testid="settings-open-touch-editor"]').scrollIntoViewIfNeeded();
    await page.click('[data-testid="settings-open-touch-editor"]');
    await page.waitForSelector('[data-testid="touch-layout-editor-modal"]', { timeout: 15000 });
    await wait(350);
    const touchEditorInfo = await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="touch-layout-editor-modal"] .dr-m13-modal');
      const r = modal?.getBoundingClientRect();
      return {
        open: Boolean(modal),
        modalFitsViewport: Boolean(r && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1),
        horizontalOverflowPx: modal ? Math.max(0, Math.round(modal.scrollWidth - modal.clientWidth)) : -1,
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v23-touch-editor-1280.png`, timeout: 60000 });
    report.captures.touchEditor = touchEditorInfo;
    console.log('Captured v23-touch-editor-1280.png', JSON.stringify(touchEditorInfo));
    await page.keyboard.press('Escape');
    await wait(250);

    // 4. v23-tutorial-hindi-1280.png (Quick-Start Guide in Hindi + 150% UI text scale)
    // Settings may still be open or closed; ensure Settings is open
    const settingsStillOpen = await page.locator('[data-testid="settings-modal"]').isVisible();
    if (!settingsStillOpen) {
      await page.click('[data-testid="btn-open-settings"]');
      await page.waitForSelector('[data-testid="settings-modal"]', { timeout: 30000 });
    }
    await page.click('[data-testid="settings-tab-graphics"]');
    await wait(200);
    // Click the 150% text scale preset button
    const scale150Btn = page.locator('[data-testid="settings-modal"] button', { hasText: '150%' });
    await scale150Btn.scrollIntoViewIfNeeded();
    await scale150Btn.click();
    await wait(200);

    await page.click('[data-testid="settings-tab-accessibility"]');
    await wait(200);
    await page.click('[data-testid="settings-lang-hi"]');
    await wait(200);
    await page.click('[data-testid="settings-open-tutorial"]');
    await page.waitForSelector('[data-testid="tutorial-modal"]', { timeout: 15000 });
    await wait(350);

    const tutorialHindiInfo = await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="tutorial-modal"] .dr-m13-modal');
      const title = document.querySelector('#tutorial-modal-title')?.textContent?.trim() ?? '';
      const closeBtn = document.querySelector('[data-testid="tutorial-close"]')?.getBoundingClientRect();
      const r = modal?.getBoundingClientRect();
      const uiScaleVar = modal
        ? getComputedStyle(modal).getPropertyValue('--dr-ui-scale').trim()
        : getComputedStyle(document.documentElement).getPropertyValue('--dr-ui-scale').trim();
      const listEl = document.querySelector('.dr-tut-list');
      const listFontPx = listEl ? Math.round(parseFloat(getComputedStyle(listEl).fontSize) * 10) / 10 : 0;
      const hasDevanagari = /[\u0900-\u097F]/.test(title);
      return {
        title,
        hasDevanagari,
        uiScaleVar,
        listFontPx,
        modalFitsViewport: Boolean(r && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1),
        closeBtnVisible: Boolean(closeBtn && closeBtn.right <= window.innerWidth + 1 && closeBtn.top >= 0),
        horizontalOverflowPx: modal ? Math.max(0, Math.round(modal.scrollWidth - modal.clientWidth)) : -1,
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v23-tutorial-hindi-1280.png`, timeout: 60000 });
    report.captures.tutorialHindi = tutorialHindiInfo;
    console.log('Captured v23-tutorial-hindi-1280.png', JSON.stringify(tutorialHindiInfo));

    await ctx.close();
  }

  // =========================================================================
  // 5. v23-monsoon-waterfall-1280.png (monsoon-valley rain + cliff waterfall)
  // =========================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'monsoon-waterfall');

    await page.goto(`${BASE_URL}?level=monsoon-valley`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
    await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, {
      timeout: 60000,
    });
    await waitRenderFrames(page, 3);
    await page.click('[data-testid="btn-free-roam"]');
    await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 120000 });
    await waitRenderFrames(page, 3);

    // Position on seg-main-02 just ahead of Twin Monsoon Falls (sNorm: 0.28, 22m tall) & Waterfall Washout (0.30)
    await page.evaluate(() => {
      const d = window.__DEADLY_ROADS_DEBUG__;
      if (!d) return;
      d.placeVehicleForTest('seg-main-02', 0.245, 0.2);
      d.advanceSimulationForTest(0.25);
      d.setVehicleInputOverride({ throttle: 0.45, brake: 0, steer: 0 });
      d.advanceSimulationForTest(1.1);
      d.setVehicleInputOverride(null);
    });
    await wait(6000);
    await waitRenderFrames(page, 5);

    const monsoonInfo = await page.evaluate(() => {
      const snap = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return {
        weather: snap?.weather?.id ?? null,
        segmentId: snap?.playerPose?.segmentId ?? null,
        speedKmh: snap ? Math.round(snap.vehicle.speedKmh * 10) / 10 : null,
        altitudeM: snap ? Math.round(snap.playerPose.worldPos.y) : null,
        drawCalls: snap?.performance?.drawCalls ?? null,
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v23-monsoon-waterfall-1280.png`, timeout: 120000 });
    report.captures.monsoonWaterfall = monsoonInfo;
    console.log('Captured v23-monsoon-waterfall-1280.png', JSON.stringify(monsoonInfo));
    await ctx.close();
  }

  // =========================================================================
  // 6. v23-night-headlights-1280.png (night-ridge on-road chase with headlights ON)
  // =========================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'night-headlights');

    await page.goto(`${BASE_URL}?level=night-ridge`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
    await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, {
      timeout: 60000,
    });
    await waitRenderFrames(page, 3);
    await page.click('[data-testid="btn-free-roam"]');
    await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 120000 });
    await waitRenderFrames(page, 3);

    await page.evaluate(() => {
      const d = window.__DEADLY_ROADS_DEBUG__;
      if (!d) return;
      d.placeVehicleForTest('seg-main-01', 0.36, 0);
      d.advanceSimulationForTest(0.25);
    });

    // Ensure headlights are ON (snapshot field is `vehicle.headlights`, already ON at spawn on night-ridge)
    const lightsInitiallyOn = await page.evaluate(
      () => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()?.vehicle?.headlights),
    );
    if (!lightsInitiallyOn) {
      await page.keyboard.press('KeyF');
      await wait(300);
    }

    await page.evaluate(() => {
      const d = window.__DEADLY_ROADS_DEBUG__;
      if (!d) return;
      d.setVehicleInputOverride({ throttle: 0.5, brake: 0, steer: 0 });
      d.advanceSimulationForTest(1.2);
      d.setVehicleInputOverride(null);
    });
    await wait(6000);
    await waitRenderFrames(page, 5);

    const nightInfo = await page.evaluate(() => {
      const snap = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return {
        headlightsOn: Boolean(snap?.vehicle?.headlights),
        timeOfDayHours: snap ? Math.round(snap.weather.timeOfDayHours * 100) / 100 : null,
        weather: snap?.weather?.id ?? null,
        speedKmh: snap ? Math.round(snap.vehicle.speedKmh * 10) / 10 : null,
        drawCalls: snap?.performance?.drawCalls ?? null,
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v23-night-headlights-1280.png`, timeout: 120000 });
    report.captures.nightHeadlights = nightInfo;
    console.log('Captured v23-night-headlights-1280.png', JSON.stringify(nightInfo));
    await ctx.close();
  }

  // =========================================================================
  // 7. v23-bridge-tunnel-1280.png (himalayan-pass near Zoji Rock-Cut Gallery)
  // =========================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'bridge-tunnel');

    await page.goto(`${BASE_URL}?level=himalayan-pass`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
    await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, {
      timeout: 60000,
    });
    await waitRenderFrames(page, 3);
    await page.click('[data-testid="btn-free-roam"]');
    await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 120000 });
    await waitRenderFrames(page, 3);

    // Zoji Rock-Cut Gallery is on seg-main-02 centered at sNorm: 0.48 (42m long).
    // Place just ahead of the mouth at 0.445 and roll forward so the overhanging rock ribs frame the truck.
    await page.evaluate(() => {
      const d = window.__DEADLY_ROADS_DEBUG__;
      if (!d) return;
      d.placeVehicleForTest('seg-main-02', 0.445, 0);
      d.advanceSimulationForTest(0.25);
      d.setVehicleInputOverride({ throttle: 0.45, brake: 0, steer: 0 });
      d.advanceSimulationForTest(1.1);
      d.setVehicleInputOverride(null);
    });
    await wait(6000);
    await waitRenderFrames(page, 5);

    const bridgeTunnelInfo = await page.evaluate(() => {
      const snap = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return {
        segmentId: snap?.playerPose?.segmentId ?? null,
        altitudeM: snap ? Math.round(snap.playerPose.worldPos.y) : null,
        speedKmh: snap ? Math.round(snap.vehicle.speedKmh * 10) / 10 : null,
        drawCalls: snap?.performance?.drawCalls ?? null,
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v23-bridge-tunnel-1280.png`, timeout: 120000 });
    report.captures.bridgeTunnel = bridgeTunnelInfo;
    console.log('Captured v23-bridge-tunnel-1280.png', JSON.stringify(bridgeTunnelInfo));
    await ctx.close();
  }

  await browser.close();
  writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  const failures = [];
  if (report.consoleErrors.length > 0) failures.push(`consoleErrors: ${report.consoleErrors.length}`);
  if (report.pageErrors.length > 0) failures.push(`pageErrors: ${report.pageErrors.length}`);
  if (report.captures.menuHero?.version !== 'v0.9.6') {
    failures.push(`menuHero.version expected v0.9.6, got ${report.captures.menuHero?.version}`);
  }
  if (!report.captures.worldMap?.hasClearWaypoint || (report.captures.worldMap?.segments ?? 0) === 0) {
    failures.push(`worldMap check failed: ${JSON.stringify(report.captures.worldMap)}`);
  }
  if (!report.captures.touchEditor?.open || !report.captures.touchEditor?.modalFitsViewport) {
    failures.push(`touchEditor check failed: ${JSON.stringify(report.captures.touchEditor)}`);
  }
  if (!report.captures.tutorialHindi?.hasDevanagari || !report.captures.tutorialHindi?.modalFitsViewport) {
    failures.push(`tutorialHindi check failed: ${JSON.stringify(report.captures.tutorialHindi)}`);
  }
  if (report.captures.tutorialHindi?.uiScaleVar !== '1.5' || (report.captures.tutorialHindi?.listFontPx ?? 0) < 18) {
    failures.push(`tutorialHindi 150% scale did not apply: ${JSON.stringify(report.captures.tutorialHindi)}`);
  }
  if ((report.captures.tutorialHindi?.horizontalOverflowPx ?? 1) > 2) {
    failures.push(`tutorialHindi horizontalOverflowPx=${report.captures.tutorialHindi?.horizontalOverflowPx}`);
  }
  if (!report.captures.nightHeadlights?.headlightsOn) {
    failures.push(`nightHeadlights.headlightsOn is false`);
  }

  if (failures.length > 0) {
    throw new Error(`v23-full-qa assertions failed:\n- ${failures.join('\n- ')}`);
  }
  console.log('ALL 7 v23-full-qa CAPTURES & ASSERTIONS PASSED');
} finally {
  server.kill('SIGTERM');
}
