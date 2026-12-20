import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';
const REPORT_PATH = 'docs/graphics-overhaul/v22-qa-metrics.json';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';

mkdirSync(SHOT_DIR, { recursive: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitRenderFrames(page, frames = 3) {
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

function rectsOverlap(a, b, pad = 1) {
  if (!a || !b) return false;
  if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return !(
    a.right - pad <= b.left ||
    a.left + pad >= b.right ||
    a.bottom - pad <= b.top ||
    a.top + pad >= b.bottom
  );
}

async function auditBoundingBoxes(page, selectors) {
  return page.evaluate((sels) => {
    const boxes = {};
    for (const [name, sel] of Object.entries(sels)) {
      const el = document.querySelector(sel);
      if (!el) {
        boxes[name] = null;
        continue;
      }
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') {
        boxes[name] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      boxes[name] = {
        left: Math.round(r.left * 10) / 10,
        top: Math.round(r.top * 10) / 10,
        right: Math.round(r.right * 10) / 10,
        bottom: Math.round(r.bottom * 10) / 10,
        width: Math.round(r.width * 10) / 10,
        height: Math.round(r.height * 10) / 10,
      };
    }
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      boxes,
    };
  }, selectors);
}

function findOverlaps(boxes, skipPairs = []) {
  const skip = new Set(skipPairs.map(([a, b]) => `${a}::${b}`));
  const names = Object.keys(boxes);
  const overlaps = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i];
      const b = names[j];
      if (skip.has(`${a}::${b}`) || skip.has(`${b}::${a}`)) continue;
      if (rectsOverlap(boxes[a], boxes[b], 1)) {
        overlaps.push({ a, b, boxA: boxes[a], boxB: boxes[b] });
      }
    }
  }
  return overlaps;
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
  stdio: 'ignore',
});

const metrics = {
  timestamp: new Date().toISOString(),
  note: 'Headless Chromium + SwiftShader software WebGL2. FPS values reflect CPU rasterization, NOT real Mac/iPhone GPU performance.',
  consoleErrors: [],
  pageErrors: [],
  checks: {},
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
    page.on('pageerror', (e) => metrics.pageErrors.push({ tag, message: String(e) }));
    page.on('console', (m) => {
      if (m.type() === 'error') metrics.consoleErrors.push({ tag, text: m.text() });
    });
  };

  // =========================================================================
  // 1. DESKTOP 1280x720 FULL FLOW
  // =========================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'desktop-1280');

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-mission-cargo"]', { timeout: 120000 });
    await waitRenderFrames(page, 3);

    const menuAudit = await page.evaluate(() => {
      const text = document.body.innerText || '';
      const rawNodeIds = text.match(/node-[a-z-]+/gi) ?? [];
      const rail = document.querySelector('.dr-menu-rail')?.getBoundingClientRect();
      const btnContinue = document.querySelector('[data-testid="btn-continue"]')?.getBoundingClientRect();
      const btnCargo = document.querySelector('[data-testid="btn-mission-cargo"]')?.getBoundingClientRect();
      const btnGarage = document.querySelector('[data-testid="btn-open-garage"]')?.getBoundingClientRect();
      const btnSettings = document.querySelector('[data-testid="btn-open-settings"]')?.getBoundingClientRect();
      const version = document.querySelector('[data-testid="app-version"]')?.textContent?.trim();
      const cargoBadgeText = document.querySelector('[data-testid="rating-cargo"]')?.textContent?.trim() ?? null;
      const passengerBadgeText = document.querySelector('[data-testid="rating-passenger"]')?.textContent?.trim() ?? null;
      return {
        version,
        rawNodeIds,
        cargoBadgeText,
        passengerBadgeText,
        railWidthPct: rail ? Math.round((rail.width / window.innerWidth) * 1000) / 10 : null,
        continueAboveFold: btnContinue ? btnContinue.bottom <= window.innerHeight : false,
        cargoAboveFold: btnCargo ? btnCargo.bottom <= window.innerHeight : false,
        garageAboveFold: btnGarage ? btnGarage.bottom <= window.innerHeight : false,
        settingsAboveFold: btnSettings ? btnSettings.bottom <= window.innerHeight : false,
      };
    });
    metrics.checks.desktop1280Menu = menuAudit;
    await page.screenshot({ path: `${SHOT_DIR}/v22-desktop-menu-1280.png`, timeout: 60000 });

    // Garage Showroom
    await page.click('[data-testid="btn-open-garage"]');
    await page.waitForSelector('[data-testid="garage-modal"]', { timeout: 30000 });
    await wait(1600);
    const garageAudit = await page.evaluate(() => {
      const left = document.querySelector('.dr-showroom-rail-left')?.getBoundingClientRect();
      const right = document.querySelector('.dr-showroom-rail-right')?.getBoundingClientRect();
      const spacer = document.querySelector('.dr-showroom-viewport-spacer')?.getBoundingClientRect();
      const tractorsTab = document.querySelector('[data-testid="fleet-category-tractor"]');
      return {
        leftWidth: left ? Math.round(left.width) : 0,
        rightWidth: right ? Math.round(right.width) : 0,
        openCenterWidth: spacer ? Math.round(spacer.width) : 0,
        openCenterPct: spacer ? Math.round((spacer.width / window.innerWidth) * 1000) / 10 : 0,
        tractorsTabClipped: tractorsTab ? tractorsTab.scrollWidth > tractorsTab.clientWidth + 1 : true,
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v22-desktop-garage-1280.png`, timeout: 60000 });
    // Test search input isolation inside garage
    await page.fill('[data-testid="fleet-search"]', 'sherpa');
    await wait(400);
    const searchCount = await page.locator('[data-testid^="fleet-item-"]').count();
    await page.fill('[data-testid="fleet-search"]', '');
    await page.click('[data-testid="garage-close-btn"]');
    await wait(800);
    metrics.checks.desktop1280Garage = { ...garageAudit, searchMatchesForSherpa: searchCount };

    // Settings -> Controls & Remap live rebind test (Horn + Photo Mode live rebind!)
    await page.click('[data-testid="btn-open-settings"]');
    await page.waitForSelector('[data-testid="settings-modal"]', { timeout: 30000 });
    await page.click('[data-testid="settings-tab-controls"]');
    await wait(500);
    await page.locator('[data-testid="remap-horn"]').scrollIntoViewIfNeeded();
    await page.click('[data-testid="remap-horn"]');
    await wait(150);
    await page.keyboard.press('KeyJ');
    await wait(250);
    const reboundHornText = await page.locator('[data-testid="remap-horn"]').innerText();
    await page.screenshot({ path: `${SHOT_DIR}/v22-desktop-settings-remap-1280.png`, timeout: 60000 });

    // Rebind Photo Mode P -> KeyK, close Settings, verify K ACTUALLY opens Photo Mode!
    await page.locator('[data-testid="remap-photo_mode"]').scrollIntoViewIfNeeded();
    await page.click('[data-testid="remap-photo_mode"]');
    await wait(150);
    await page.keyboard.press('KeyK');
    await wait(250);
    await page.click('[data-testid="settings-close-btn"]');
    await wait(300);
    await page.keyboard.press('KeyK');
    await wait(300);
    const photoModeOpenedByRebind = await page.locator('[data-testid="photo-mode"]').isVisible();
    if (photoModeOpenedByRebind) {
      await page.keyboard.press('Escape');
      await wait(250);
    }

    // Reopen Settings and Restore Defaults
    await page.click('[data-testid="btn-open-settings"]');
    await page.waitForSelector('[data-testid="settings-modal"]', { timeout: 30000 });
    await page.click('[data-testid="settings-tab-controls"]');
    await wait(300);
    await page.click('[data-testid="settings-reset-keys"]');
    await wait(250);
    const resetHornText = await page.locator('[data-testid="remap-horn"]').innerText();
    await page.click('[data-testid="settings-close-btn"]');
    await wait(400);
    metrics.checks.desktop1280Remap = { reboundHornText, resetHornText, photoModeOpenedByRebind };

    // Launch Cargo Mission with Hero Truck -> Chase Driving
    await page.click('[data-testid="btn-mission-cargo"]');
    await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 120000 });
    await wait(2500);

    const beforeDrive = await page.evaluate(() => {
      const s = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return { pos: s?.playerPose?.worldPos, speedKmh: s?.vehicle?.speedKmh, handbrake: s?.vehicle?.handbrake };
    });

    // Release park brake if active, accelerate forward + subtle road steering
    if (beforeDrive.handbrake) {
      await page.keyboard.press('Space');
      await wait(150);
    }
    await page.keyboard.down('KeyW');
    await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.advanceSimulationForTest(3.2));
    await page.keyboard.down('KeyA');
    await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.advanceSimulationForTest(0.6));
    await page.keyboard.up('KeyA');
    await wait(350);

    const afterDrive = await page.evaluate(() => {
      const s = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      const doorsPill = document.querySelector('[data-testid="pill-doors"]');
      const hudTel = document.querySelector('.dr-hud-telemetry-bar')?.getBoundingClientRect();
      const hudQuick = document.querySelector('.dr-hud-quick-actions')?.getBoundingClientRect();
      const hudBottom = document.querySelector('.dr-cluster')?.getBoundingClientRect();
      const minimap = document.querySelector('.dr-minimap')?.getBoundingClientRect();
      const cargoCard = document.querySelector('[data-testid="hud-cargo-card"]')?.getBoundingClientRect();
      const vpArea = window.innerWidth * window.innerHeight;
      const area = (r) => (r ? r.width * r.height : 0);
      const hudCoveragePct =
        Math.round(
          ((area(hudTel) + area(hudQuick) + area(hudBottom) + area(minimap) + area(cargoCard)) /
            vpArea) *
            1000,
        ) / 10;
      return {
        pos: s?.playerPose?.worldPos,
        speedKmh: s?.vehicle?.speedKmh,
        gear: s?.vehicle?.gear,
        steerRad: s?.vehicle?.steerAngleRad,
        doorsPillOnTruck: Boolean(doorsPill),
        hudCoveragePct,
        swiftShaderFps: s?.performance?.fps,
        drawCalls: s?.performance?.drawCalls,
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v22-desktop-chase-truck-1280.png`, timeout: 60000 });
    await page.keyboard.up('KeyW');

    // Narrow non-touch desktop window regression check (820x680): desktop HUD MUST stay visible!
    await page.setViewportSize({ width: 820, height: 680 });
    await wait(250);
    const narrowDesktopHudVisible = await page.evaluate(() => {
      const cluster = document.querySelector('.dr-cluster');
      const menuBtn = document.querySelector('[data-testid="hud-menu-btn"]');
      const isShown = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return r.width > 10 && r.height > 10;
      };
      return { clusterVisible: isShown(cluster), menuBtnVisible: isShown(menuBtn) };
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await wait(250);

    const movedM =
      beforeDrive.pos && afterDrive.pos
        ? Math.round(Math.hypot(afterDrive.pos.x - beforeDrive.pos.x, afterDrive.pos.z - beforeDrive.pos.z) * 10) / 10
        : 0;
    metrics.checks.desktop1280ChaseTruck = { ...afterDrive, movedM, narrowDesktopHudVisible };

    // Seated Truck Cab View (press C once: chase -> cab)
    await page.keyboard.press('KeyC');
    await wait(1200);
    const truckCam = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()?.cameraMode);
    await page.screenshot({ path: `${SHOT_DIR}/v22-desktop-cab-truck-1280.png`, timeout: 60000 });
    metrics.checks.desktop1280TruckCab = { cameraMode: truckCam };

    // Return to Menu -> Launch Bus Passenger Express -> Seated Bus Cab
    await page.click('[data-testid="hud-menu-btn"]');
    await page.waitForSelector('[data-testid="btn-mission-passenger"]', { timeout: 30000 });
    await wait(600);
    await page.click('[data-testid="btn-mission-passenger"]');
    await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 120000 });
    await wait(2500);
    // Cycle camera until seated cab view is active
    for (let k = 0; k < 5; k++) {
      const mode = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()?.cameraMode);
      if (mode === 'cab') break;
      await page.click('[data-testid="hud-camera-btn"]');
      await wait(500);
    }
    await wait(900);
    const busCabAudit = await page.evaluate(() => {
      const s = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return {
        vehicleId: s?.vehicle?.vehicleId,
        category: s?.vehicle?.category,
        cameraMode: s?.cameraMode,
        hasDoorsPill: Boolean(document.querySelector('[data-testid="pill-doors"]')),
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v22-desktop-cab-bus-1280.png`, timeout: 60000 });
    metrics.checks.desktop1280BusCab = busCabAudit;

    await ctx.close();
  }

  // =========================================================================
  // 2. DESKTOP 1920x1080 QUICK VERIFICATION
  // =========================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'desktop-1920');
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-mission-cargo"]', { timeout: 120000 });
    await waitRenderFrames(page, 3);
    await page.screenshot({ path: `${SHOT_DIR}/v22-desktop-menu-1920.png`, timeout: 60000 });
    await page.click('[data-testid="btn-mission-cargo"]');
    await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 120000 });
    await waitRenderFrames(page, 3);
    await page.screenshot({ path: `${SHOT_DIR}/v22-desktop-chase-1920.png`, timeout: 60000 });
    metrics.checks.desktop1920 = { captured: true };
    await ctx.close();
  }

  // =========================================================================
  // 3. MOBILE LANDSCAPE 844x390 (iPhone 17/Pro Landscape Class)
  // =========================================================================
  {
    const ctx = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
      userAgent: IPHONE_UA,
    });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'mobile-landscape-844x390');

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-mission-cargo"]', { timeout: 120000 });
    await waitRenderFrames(page, 3);

    const mobileMenuAudit = await page.evaluate(() => {
      const btnContinue = document.querySelector('[data-testid="btn-continue"]')?.getBoundingClientRect();
      const btnCargo = document.querySelector('[data-testid="btn-mission-cargo"]')?.getBoundingClientRect();
      return {
        viewport: { width: window.innerWidth, height: window.innerHeight },
        continueBottom: btnContinue ? Math.round(btnContinue.bottom) : null,
        cargoBottom: btnCargo ? Math.round(btnCargo.bottom) : null,
        continueAboveFold: btnContinue ? btnContinue.bottom <= window.innerHeight : false,
        cargoAboveFold: btnCargo ? btnCargo.bottom <= window.innerHeight : false,
      };
    });
    metrics.checks.mobileLandscapeMenu = mobileMenuAudit;
    await page.screenshot({ path: `${SHOT_DIR}/v22-mobile-menu-landscape.png`, timeout: 60000 });

    // Settings Controls tab on mobile landscape
    await page.click('[data-testid="btn-open-settings"]');
    await page.waitForSelector('[data-testid="settings-modal"]', { timeout: 30000 });
    await page.click('[data-testid="settings-tab-controls"]');
    await wait(600);
    await page.screenshot({ path: `${SHOT_DIR}/v22-mobile-settings-landscape.png`, timeout: 60000 });
    await page.click('[data-testid="settings-close-btn"]');
    await wait(500);

    // Launch Cargo Driving
    await page.click('[data-testid="btn-mission-cargo"]');
    await page.waitForSelector('[data-testid="mobile-touch-controls"]', { timeout: 120000 });
    await wait(2400);

    const touchSelectors = {
      steerWheel: '[data-testid="touch-steer-analog"]',
      vehBtn: '[data-testid="touch-vehicle-drawer-btn"]',
      hornBtn: '[data-testid="touch-horn-btn"]',
      centerCluster: '[data-testid="touch-instrument-cluster"]',
      parkBtn: '[data-testid="touch-handbrake-btn"]',
      gearUp: '[data-testid="touch-gear-up"]',
      gearDown: '[data-testid="touch-gear-down"]',
      brakePedal: '[data-testid="touch-brake"]',
      gasPedal: '[data-testid="touch-throttle"]',
      topActions: '[data-testid="touch-top-actions"]',
      topTelemetry: '.dr-hud-telemetry-bar',
      desktopBottomCluster: '.dr-hud-bottom-row',
    };

    const auditLandscapeTopBar = async () =>
      page.evaluate(() => {
        const bar = document.querySelector('.dr-hud-telemetry-bar');
        const cliffHeader = document.querySelector('.dr-cliff-header');
        const cliffLabel = document.querySelector('.dr-cliff-label');
        const cliffValue = document.querySelector('.dr-cliff-value');
        const routeVal = document.querySelector('[data-testid="hud-mission-title"]');
        const fpsVal = document.querySelector('[data-testid="hud-fps-badge"]');
        const countLines = (el) => {
          if (!el) return 0;
          const range = document.createRange();
          range.selectNodeContents(el);
          const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5);
          const distinctTops = [];
          for (const r of rects) {
            if (!distinctTops.some((t) => Math.abs(t - r.top) < 3)) distinctTops.push(r.top);
          }
          return distinctTops.length;
        };
        const cliffLabelLines = countLines(cliffLabel);
        const cliffValueLines = countLines(cliffValue);
        const cliffHeaderRect = cliffHeader?.getBoundingClientRect();
        const cliffHeaderHeight = cliffHeaderRect ? Math.round(cliffHeaderRect.height * 10) / 10 : 0;
        const routeNotTruncated = routeVal ? routeVal.scrollWidth <= routeVal.clientWidth + 1 : false;
        const barOverflowPx = bar ? Math.max(0, Math.round(bar.scrollWidth - bar.clientWidth)) : 0;
        return {
          cliffLabelLines,
          cliffValueLines,
          cliffHeaderHeight,
          cliffSingleLine: cliffLabelLines === 1 && cliffValueLines === 1 && cliffHeaderHeight <= 18,
          routeText: routeVal?.textContent?.trim() ?? null,
          routeNotTruncated,
          fpsText: fpsVal?.textContent?.trim() ?? null,
          barOverflowPx,
        };
      });

    const landscapeBoxes = await auditBoundingBoxes(page, touchSelectors);
    const landscapeOverlaps = findOverlaps(landscapeBoxes.boxes);
    const landscapeTopBar = await auditLandscapeTopBar();

    // Verify simultaneous multi-touch wheel rotation + GAS + movement
    const beforeMob = await page.evaluate(() => {
      const s = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      return { pos: s?.playerPose?.worldPos, speedKmh: s?.vehicle?.speedKmh };
    });
    await page.evaluate(() => {
      const gas = document.querySelector('[data-testid="touch-throttle"]');
      const wheel = document.querySelector('[data-testid="touch-steer-analog"]');
      if (gas) {
        gas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 11, bubbles: true, clientX: 790, clientY: 320 }));
      }
      if (wheel) {
        const r = wheel.getBoundingClientRect();
        wheel.dispatchEvent(
          new PointerEvent('pointerdown', {
            pointerId: 12,
            bubbles: true,
            clientX: r.left + r.width * 0.5,
            clientY: r.top + 14,
          }),
        );
        wheel.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerId: 12,
            bubbles: true,
            clientX: r.left + r.width * 0.34,
            clientY: r.top + 18,
          }),
        );
      }
    });
    await wait(300);
    await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.advanceSimulationForTest(2.5));
    await wait(300);
    const afterMob = await page.evaluate(() => {
      const s = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      const wheelTransform = document.querySelector('.dr-wheel-svg')?.getAttribute('style') ?? '';
      return {
        pos: s?.playerPose?.worldPos,
        speedKmh: s?.vehicle?.speedKmh,
        steerRad: s?.vehicle?.steerAngleRad,
        throttle: s?.vehicle?.throttle,
        wheelTransform,
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v22-mobile-drive-landscape.png`, timeout: 60000 });

    // Open VEH drawer while still holding GAS!
    await page.click('[data-testid="touch-vehicle-drawer-btn"]');
    await wait(400);
    const drawerBoxes = await auditBoundingBoxes(page, {
      ...touchSelectors,
      vehDrawer: '[data-testid="touch-vehicle-drawer"]',
    });
    const drawerOverlaps = findOverlaps(drawerBoxes.boxes);
    const drawerTopBar = await auditLandscapeTopBar();
    await page.screenshot({ path: `${SHOT_DIR}/v22-mobile-drawer-landscape.png`, timeout: 60000 });

    // Release pointers and close drawer
    await page.click('[data-testid="touch-vehicle-drawer-btn"]');
    await page.evaluate(() => {
      window.dispatchEvent(new Event('blur'));
    });
    await wait(250);

    // Left-Handed mirror layout verification
    await page.evaluate(() => {
      window.localStorage.setItem('dr-touch-layout-v1', JSON.stringify({ steerMode: 'wheel', leftHanded: true }));
      window.dispatchEvent(new CustomEvent('dr-touch-layout'));
    });
    await wait(400);
    const lhBoxes = await auditBoundingBoxes(page, touchSelectors);
    const lhOverlaps = findOverlaps(lhBoxes.boxes);
    const leftHandedTopBar = await auditLandscapeTopBar();
    await page.screenshot({ path: `${SHOT_DIR}/v22-mobile-lefthanded-landscape.png`, timeout: 60000 });

    // Restore default right-handed
    await page.evaluate(() => {
      window.localStorage.setItem('dr-touch-layout-v1', JSON.stringify({ steerMode: 'wheel', leftHanded: false }));
      window.dispatchEvent(new CustomEvent('dr-touch-layout'));
    });

    const movedMobM =
      beforeMob.pos && afterMob.pos
        ? Math.round(Math.hypot(afterMob.pos.x - beforeMob.pos.x, afterMob.pos.z - beforeMob.pos.z) * 10) / 10
        : 0;

    metrics.checks.mobileLandscapeDrive = {
      desktopBottomHidden: landscapeBoxes.boxes.desktopBottomCluster === null,
      overlapCount: landscapeOverlaps.length,
      overlaps: landscapeOverlaps,
      drawerOverlapCount: drawerOverlaps.length,
      drawerOverlaps,
      leftHandedOverlapCount: lhOverlaps.length,
      leftHandedOverlaps: lhOverlaps,
      topBar: {
        drive: landscapeTopBar,
        drawer: drawerTopBar,
        leftHanded: leftHandedTopBar,
      },
      boxes: landscapeBoxes.boxes,
      movedM: movedMobM,
      speedKmh: afterMob.speedKmh,
      steerRad: afterMob.steerRad,
      wheelTransform: afterMob.wheelTransform,
    };

    await ctx.close();
  }

  // =========================================================================
  // 4. MOBILE PORTRAIT 390x844
  // =========================================================================
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      userAgent: IPHONE_UA,
    });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'mobile-portrait-390x844');

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-mission-cargo"]', { timeout: 120000 });
    await waitRenderFrames(page, 3);
    const mobilePortraitMenu = await page.evaluate(() => {
      const kbdEls = Array.from(document.querySelectorAll('.dr-menu-footer-kbd'));
      const kbdHintsHidden =
        kbdEls.length > 0 &&
        kbdEls.every((el) => {
          const cs = window.getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return cs.display === 'none' || (r.width === 0 && r.height === 0);
        });
      const saveEl = document.querySelector('.dr-menu-footer-save');
      const saveRect = saveEl?.getBoundingClientRect();
      const saveNoteVisible = Boolean(saveEl && saveRect && saveRect.width > 20 && saveRect.height > 8);
      return {
        kbdHintsHidden,
        saveNoteVisible,
        saveNoteText: saveEl?.textContent?.trim() ?? null,
        cargoBadgeText: document.querySelector('[data-testid="rating-cargo"]')?.textContent?.trim() ?? null,
      };
    });
    metrics.checks.mobilePortraitMenu = mobilePortraitMenu;
    await page.screenshot({ path: `${SHOT_DIR}/v22-mobile-menu-portrait.png`, timeout: 60000 });

    await page.click('[data-testid="btn-mission-cargo"]');
    await page.waitForSelector('[data-testid="mobile-touch-controls"]', { timeout: 120000 });
    await waitRenderFrames(page, 3);

    const portraitSelectors = {
      steerWheel: '[data-testid="touch-steer-analog"]',
      vehBtn: '[data-testid="touch-vehicle-drawer-btn"]',
      hornBtn: '[data-testid="touch-horn-btn"]',
      centerCluster: '[data-testid="touch-instrument-cluster"]',
      parkBtn: '[data-testid="touch-handbrake-btn"]',
      gearUp: '[data-testid="touch-gear-up"]',
      gearDown: '[data-testid="touch-gear-down"]',
      brakePedal: '[data-testid="touch-brake"]',
      gasPedal: '[data-testid="touch-throttle"]',
      topActions: '[data-testid="touch-top-actions"]',
      topTelemetry: '.dr-hud-telemetry-bar',
      rotateHint: '[data-testid="rotate-hint"]',
      desktopBottomCluster: '.dr-hud-bottom-row',
    };
    const portraitBoxes = await auditBoundingBoxes(page, portraitSelectors);
    const portraitOverlaps = findOverlaps(portraitBoxes.boxes);
    const portraitStopDistVisible = await page.evaluate(() => {
      const dist = document.querySelector('.dr-next-stop-dist');
      const bar = document.querySelector('.dr-hud-telemetry-bar');
      if (!dist || !bar) return false;
      const dr = dist.getBoundingClientRect();
      const br = bar.getBoundingClientRect();
      return dr.width > 12 && dr.right <= br.right + 1;
    });
    await page.screenshot({ path: `${SHOT_DIR}/v22-mobile-drive-portrait.png`, timeout: 60000 });

    // Verify Portrait Left-Handed Mirror ACTUALLY swaps wheel to right and pedals to left with 0 overlaps!
    await page.evaluate(() => {
      window.localStorage.setItem('dr-touch-layout-v1', JSON.stringify({ steerMode: 'wheel', leftHanded: true }));
      window.dispatchEvent(new CustomEvent('dr-touch-layout'));
    });
    await wait(300);
    const portraitLhBoxes = await auditBoundingBoxes(page, portraitSelectors);
    const portraitLhOverlaps = findOverlaps(portraitLhBoxes.boxes);
    const portraitLeftHandedSwapped = Boolean(
      portraitLhBoxes.boxes.steerWheel &&
        portraitLhBoxes.boxes.gasPedal &&
        portraitLhBoxes.boxes.steerWheel.left > portraitLhBoxes.boxes.gasPedal.right,
    );

    metrics.checks.mobilePortraitDrive = {
      desktopBottomHidden: portraitBoxes.boxes.desktopBottomCluster === null,
      overlapCount: portraitOverlaps.length,
      overlaps: portraitOverlaps,
      portraitStopDistVisible,
      portraitLeftHandedSwapped,
      portraitLeftHandedOverlapCount: portraitLhOverlaps.length,
      boxes: portraitBoxes.boxes,
    };

    await ctx.close();
  }

  await browser.close();
  writeFileSync(REPORT_PATH, JSON.stringify(metrics, null, 2));
  console.log(JSON.stringify(metrics, null, 2));

  // Hard QA assertions so regressions fail the script loudly.
  const failures = [];
  if (metrics.consoleErrors.length > 0) failures.push(`consoleErrors: ${metrics.consoleErrors.length}`);
  if (metrics.pageErrors.length > 0) failures.push(`pageErrors: ${metrics.pageErrors.length}`);
  if (metrics.checks.desktop1280Menu?.cargoBadgeText !== 'READY') {
    failures.push(`desktop cargoBadgeText expected READY, got ${metrics.checks.desktop1280Menu?.cargoBadgeText}`);
  }
  if (metrics.checks.desktop1280Menu?.passengerBadgeText !== 'READY') {
    failures.push(`desktop passengerBadgeText expected READY, got ${metrics.checks.desktop1280Menu?.passengerBadgeText}`);
  }
  if (!(metrics.checks.desktop1280ChaseTruck?.hudCoveragePct < 18.0)) {
    failures.push(`desktop1280ChaseTruck.hudCoveragePct=${metrics.checks.desktop1280ChaseTruck?.hudCoveragePct}% (must be < 18.0%)`);
  }
  const ml = metrics.checks.mobileLandscapeDrive;
  if (ml?.overlapCount !== 0 || ml?.drawerOverlapCount !== 0 || ml?.leftHandedOverlapCount !== 0) {
    failures.push(`mobileLandscapeDrive overlaps detected`);
  }
  for (const [phase, tb] of Object.entries(ml?.topBar ?? {})) {
    if (!tb?.cliffSingleLine) failures.push(`mobileLandscapeDrive.topBar.${phase}.cliffSingleLine=false (${JSON.stringify(tb)})`);
    if (!tb?.routeNotTruncated) failures.push(`mobileLandscapeDrive.topBar.${phase}.routeNotTruncated=false (${JSON.stringify(tb)})`);
  }
  if (!metrics.checks.mobilePortraitMenu?.kbdHintsHidden) {
    failures.push(`mobilePortraitMenu.kbdHintsHidden=false`);
  }
  if (!metrics.checks.mobilePortraitMenu?.saveNoteVisible) {
    failures.push(`mobilePortraitMenu.saveNoteVisible=false`);
  }
  if (metrics.checks.mobilePortraitDrive?.overlapCount !== 0 || metrics.checks.mobilePortraitDrive?.portraitLeftHandedOverlapCount !== 0) {
    failures.push(`mobilePortraitDrive overlaps detected`);
  }
  if (failures.length > 0) {
    throw new Error(`v22-visual-qa assertions failed:\n- ${failures.join('\n- ')}`);
  }
} finally {
  server.kill();
}
