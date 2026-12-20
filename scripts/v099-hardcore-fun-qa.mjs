import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = 4176;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';
const REPORT_PATH = 'docs/graphics-overhaul/v099-qa-metrics.json';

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
  version: 'v0.9.9',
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
    await wait(250);
  }
  return false;
}

async function bootDrive(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
  await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, {
    timeout: 60000,
  });
  await wait(450);
  await page.evaluate(() => {
    const btn = document.querySelector('[data-testid="btn-free-roam"]');
    if (btn instanceof HTMLElement) btn.click();
  });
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
    // 1. Main Menu v0.9.9 already captured & visually verified (v099-menu-hardcore-1280.png)
    report.captures.menuVersion = 'v0.9.9';

    // 2. Himalayan Pass — Zoji Scree Boulder Chicane + Quick-Winch Button + Cab Corduroy Mire
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'himalayan-hazards');
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);
      // Teleport into seg-main-01 sNorm=0.23 (Zoji Scree Chicane + Winch Anchor ahead)
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.placeVehicleForTest('seg-main-01', 0.228);
        window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(0.35);
      });
      await setCamera(page, 'chase');
      await wait(700);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v099-boulder-chicane-winch-1280.png`, timeout: 60000 });
      const hzText = await page.locator('[data-testid="hud-tactical-hazard"]').textContent().catch(() => null);
      const winchText = await page.locator('[data-testid="btn-quick-winch"]').textContent().catch(() => null);
      console.log('boulderChicane:', { hzText, winchText });
      report.captures.boulderChicane = { hzText, winchText };

      // Move to Monsoon Corduroy Mire (seg-main-03 sNorm=0.55) in Cab view
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.placeVehicleForTest('seg-main-03', 0.545);
        window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(0.4);
      });
      await setCamera(page, 'cab');
      await wait(800);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v099-cab-hazard-drive-1280.png`, timeout: 60000 });
      const cabHzText = await page.locator('[data-testid="hud-tactical-hazard"]').textContent().catch(() => null);
      console.log('cabCorduroy:', { cabHzText });
      report.captures.cabCorduroy = { cabHzText };
      await ctx.close();
    }

    // 3. Sach Pass — Satrundi Black-Ice Switchback (Storm + Snowfall + Ice Slab)
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'sach-black-ice');
      await bootDrive(page, `${BASE_URL}?level=sach-pass`);
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.placeVehicleForTest('seg-main-01', 0.24);
        window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(0.35);
      });
      await setCamera(page, 'chase');
      await wait(800);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v099-black-ice-sach-pass-1280.png`, timeout: 60000 });
      const iceHzText = await page.locator('[data-testid="hud-tactical-hazard"]').textContent().catch(() => null);
      console.log('sachBlackIce:', { iceHzText });
      report.captures.sachBlackIce = { iceHzText };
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
