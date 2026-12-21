import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = 4178;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';
const REPORT_PATH = 'docs/graphics-overhaul/v0911-qa-metrics.json';

mkdirSync(SHOT_DIR, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitRenderFrames(page, frames = 6) {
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
  version: 'v0.9.11',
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

async function bootDrive(page, url, modeBtn = 'btn-free-roam') {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(`[data-testid="${modeBtn}"]`, { timeout: 120000 });
  await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, {
    timeout: 60000,
  });
  await wait(450);
  await page.evaluate((id) => {
    const btn = document.querySelector(`[data-testid="${id}"]`);
    if (btn instanceof HTMLElement) btn.click();
  }, modeBtn);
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
    // 1. Truck outward cab view, right cliff-peek lean, and chase exterior
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'v0911-truck');
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);

      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.placeVehicleForTest('seg-main-02', 0.31);
        window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(0.35);
      });
      await wait(450);

      // Cab outward view (Digit2)
      await page.keyboard.press('Digit2');
      await wait(500);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v0911-truck-cab-outward-1280.png`, timeout: 60000 });
      console.log('truck-cab-outward:', await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()?.cameraMode));
      report.captures.truckCabOutward = 'v0911-truck-cab-outward-1280.png';

      // Right pointer-drag cliff peek / window lean
      await page.mouse.move(640, 360);
      await page.mouse.down();
      await page.mouse.move(785, 388, { steps: 8 });
      await page.mouse.up();
      await wait(450);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v0911-truck-cab-cliff-peek-1280.png`, timeout: 60000 });
      console.log('truck-cab-cliff-peek captured');
      report.captures.truckCabCliffPeek = 'v0911-truck-cab-cliff-peek-1280.png';

      // Chase exterior (Digit1) to verify reflective exterior glass, rear snorkel, corner guide poles
      await page.keyboard.press('Digit1');
      await wait(500);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v0911-truck-chase-exterior-1280.png`, timeout: 60000 });
      console.log('truck-chase-exterior:', await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()?.cameraMode));
      report.captures.truckChaseExterior = 'v0911-truck-chase-exterior-1280.png';
      await ctx.close();
    }

    // 2. Bus outward cab view (Himachal Sherpa 420)
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'v0911-bus');
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`, 'btn-mission-passenger');

      // Wait briefly in case the bus vehicle finishes spawning after clicking Bus Career
      await wait(1200);
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.placeVehicleForTest('seg-main-02', 0.31);
        window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(0.35);
      });
      await wait(500);
      await page.keyboard.press('Digit2');
      await wait(600);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v0911-bus-cab-outward-1280.png`, timeout: 60000 });
      const busSnap = await page.evaluate(() => {
        const s = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
        return s ? { cameraMode: s.cameraMode, vehicleId: s.vehicleId } : null;
      });
      console.log('bus-cab-outward:', busSnap);
      report.captures.busCabOutward = busSnap;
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
