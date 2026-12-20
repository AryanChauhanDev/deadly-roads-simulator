import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = 4175;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';
const REPORT_PATH = 'docs/graphics-overhaul/v098-cockpit-metrics.json';

mkdirSync(SHOT_DIR, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitRenderFrames(page, frames = 5) {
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

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* retrying */ }
    await wait(250);
  }
  throw new Error(`Server did not start at ${url}`);
}

const server = spawn(
  './node_modules/.bin/vite',
  ['preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort', '--bypass-lock'],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
server.stderr.on('data', (d) => console.error('[vite]', d.toString().trim()));

const report = {
  timestamp: new Date().toISOString(),
  version: 'v0.9.8',
  consoleErrors: [],
  pageErrors: [],
  captures: {},
};

function attachErrors(page, tag) {
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/favicon\.ico/i.test(msg.text())) {
      report.consoleErrors.push({ tag, text: msg.text() });
    }
  });
  page.on('pageerror', (err) => {
    report.pageErrors.push({ tag, message: err.message });
  });
}

async function setCamera(page, target) {
  const btn = page.locator('[data-testid="hud-camera-btn"]');
  for (let i = 0; i < 8; i++) {
    const cur = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()?.cameraMode);
    if (cur === target) return true;
    if (await btn.count()) await btn.click();
    else await page.keyboard.press('KeyC');
    await wait(240);
  }
  return false;
}

async function bootDrive(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
  await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, {
    timeout: 60000,
  });
  await wait(400);
  await page.click('[data-testid="btn-free-roam"]', { noWaitAfter: true });
  await wait(900);
}

async function run() {
  await waitForServer(BASE_URL);
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });

  try {
    // 1. Truck Cab Day + Steered Right
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'truck-cab');
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);
      const ok = await setCamera(page, 'cab');
      await wait(600);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v098-truck-cab-day-1280.png`, timeout: 60000 });
      console.log('truckCabDay:', ok);
      report.captures.truckCabDay = ok;

      // Steer right so the wheel + spokes + 12-o'clock amber band visibly rotate
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.setVehicleInputOverride({ throttle: 0.15, brake: 0, steer: 0.85, horn: false });
      });
      await wait(900);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v098-truck-cab-steered-1280.png`, timeout: 60000 });
      console.log('Captured v098-truck-cab-steered-1280.png');
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.setVehicleInputOverride(null);
      });
      await ctx.close();
    }

    // 2. Bus Cab Day (switch via Garage)
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'bus-cab');
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);
      await page.click('[data-testid="hud-garage-btn"]');
      await page.waitForSelector('[data-testid="garage-modal"]', { timeout: 15000 });
      await wait(250);
      await page.click('[data-testid="fleet-category-bus"]');
      await wait(250);
      await page.click('[data-testid="fleet-item-himachal-sherpa-420"]');
      await wait(500);
      await page.click('[data-testid="fleet-drive"]');
      await wait(1100);
      const ok = await setCamera(page, 'cab');
      await wait(600);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v098-bus-cab-day-1280.png`, timeout: 60000 });
      const busId = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()?.vehicleId ?? null);
      console.log('busCabDay:', ok, 'vehicleId:', busId);
      report.captures.busCabDay = { ok, busId };
      await ctx.close();
    }

    // 3. Night Ridge Cab (Headlights ON + illuminated 6-dial + telltales + road ahead)
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'night-cab');
      await bootDrive(page, `${BASE_URL}?level=night-ridge`);
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.setTimeOfDay(22.5);
      });
      const ok = await setCamera(page, 'cab');
      await wait(700);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v098-night-cab-headlights-1280.png`, timeout: 60000 });
      console.log('nightCab:', ok);
      report.captures.nightCab = ok;
      await ctx.close();
    }

    // 4. Mobile Landscape Cab (844x390)
    {
      const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true });
      const page = await ctx.newPage();
      attachErrors(page, 'mobile-cab');
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);
      const ok = await setCamera(page, 'cab');
      await wait(600);
      await waitRenderFrames(page, 5);
      await page.screenshot({ path: `${SHOT_DIR}/v098-mobile-cab-land-844x390.png`, timeout: 60000 });
      console.log('mobileCab:', ok);
      report.captures.mobileCab = ok;
      await ctx.close();
    }

    writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
    console.log('Saved report:', REPORT_PATH, 'consoleErrors:', report.consoleErrors.length, 'pageErrors:', report.pageErrors.length);
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

run().catch((err) => {
  server.kill('SIGTERM');
  console.error(err);
  process.exit(1);
});
