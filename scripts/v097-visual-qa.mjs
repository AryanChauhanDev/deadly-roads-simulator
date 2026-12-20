import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

// Deadly Roads v0.9.7 visual & functional QA sweep.
// Runs headless Chromium + SwiftShader WebGL2 against `vite preview`.
const PORT = 4174;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';
const REPORT_PATH = 'docs/graphics-overhaul/v097-qa-metrics.json';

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
  './node_modules/.bin/vite',
  ['preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort', '--bypass-lock'],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
server.stderr.on('data', (d) => console.error('[vite]', d.toString().trim()));

const report = {
  timestamp: new Date().toISOString(),
  note: 'Headless Chromium + SwiftShader CPU WebGL2. FPS/frame times reflect software rasterization, NOT physical Mac/iPhone GPU.',
  consoleErrors: [],
  pageErrors: [],
  captures: {},
};

function attachErrors(page, tag) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!/favicon\.ico/i.test(text)) {
        report.consoleErrors.push({ tag, text });
      }
    }
  });
  page.on('pageerror', (err) => {
    report.pageErrors.push({ tag, message: err.message });
  });
}

async function bootDrive(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
  await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, {
    timeout: 60000,
  });
  await wait(800);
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

async function setCameraModeViaKey(page, targetMode) {
  const hudCamBtn = page.locator('[data-testid="hud-camera-btn"]');
  for (let i = 0; i < 8; i++) {
    const cur = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()?.cameraMode);
    if (cur === targetMode) return true;
    if (await hudCamBtn.count()) {
      await hudCamBtn.click();
    } else {
      await page.keyboard.press('KeyC');
    }
    await wait(240);
  }
  return false;
}

async function selectBusViaGarage(page) {
  await page.click('[data-testid="hud-garage-btn"]');
  await page.waitForSelector('[data-testid="garage-modal"]', { timeout: 15000 });
  await wait(250);
  await page.click('[data-testid="fleet-category-bus"]');
  await wait(250);
  await page.click('[data-testid="fleet-item-himachal-sherpa-420"]');
  await wait(500);
  await page.click('[data-testid="fleet-drive"]');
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
    // 1. Himalayan Pass: Menu + Chase + Truck SnowRunner Cab + English Tutorial
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'himalayan');
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v097-menu-1280.png`, timeout: 60000 });
      const menuSnap = await page.evaluate(() => ({
        version: document.querySelector('[data-testid="app-version"]')?.textContent?.trim() ?? '',
        levelCount: document.querySelectorAll('[data-testid^="level-card-"]').length,
        hasHindiToggle: Boolean(document.querySelector('[data-testid="settings-lang-hi"]')),
      }));
      report.captures.menu = menuSnap;
      console.log('menu:', JSON.stringify(menuSnap));

      // English Tutorial at 150% scale
      await page.click('[data-testid="btn-open-tutorial"]');
      await page.waitForSelector('[data-testid="tutorial-modal"]', { timeout: 15000 });
      await wait(300);
      const tutInfo = await page.evaluate(() => {
        const text = document.querySelector('[data-testid="tutorial-modal"]')?.textContent ?? '';
        return {
          title: document.querySelector('#tutorial-modal-title')?.textContent?.trim() ?? '',
          hasDevanagari: /[\u0900-\u097F]/.test(text),
          hasHindiBtn: Boolean(document.querySelector('[data-testid="tutorial-lang-hi"]')),
        };
      });
      await page.screenshot({ path: `${SHOT_DIR}/v097-tutorial-en-1280.png`, timeout: 60000 });
      report.captures.tutorialEn = tutInfo;
      console.log('tutorialEn:', JSON.stringify(tutInfo));
      await page.click('[data-testid="tutorial-close"]');
      await wait(200);

      // Start Free Roam -> Chase view (botanical pines + CC0 cliffs + truck)
      await page.click('[data-testid="btn-free-roam"]');
      await wait(1000);
      await waitRenderFrames(page, 6);
      const chaseMetrics = await page.evaluate(() => {
        const s = window.__DEADLY_ROADS_DEBUG__.getSnapshot();
        return {
          cameraMode: s.cameraMode,
          drawCalls: s.perf?.drawCalls ?? s.drawCalls ?? null,
          activeChunks: s.perf?.activeChunks ?? null,
        };
      });
      await page.screenshot({ path: `${SHOT_DIR}/v097-himalayan-chase-1280.png`, timeout: 60000 });
      report.captures.himalayanChase = chaseMetrics;
      console.log('himalayanChase:', JSON.stringify(chaseMetrics));

      // Truck SnowRunner 6-dial cab view
      const truckCabOk = await setCameraModeViaKey(page, 'cab');
      console.log('truckCabOk:', truckCabOk);
      await wait(600);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v097-truck-cab-1280.png`, timeout: 60000 });
      console.log('Captured v097-truck-cab-1280.png');

      await ctx.close();
    }

    // 2. Bus SnowRunner 6-dial Cab
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'bus-cab');
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);
      await page.click('[data-testid="btn-free-roam"]');
      await wait(600);
      await selectBusViaGarage(page);
      await wait(900);
      const busCabOk = await setCameraModeViaKey(page, 'cab');
      console.log('busCabOk:', busCabOk);
      await wait(700);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v097-bus-cab-1280.png`, timeout: 60000 });
      console.log('Captured v097-bus-cab-1280.png');
      await ctx.close();
    }

    // 3. Night Ridge — HEADLIGHTS ON chase & cab
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'night-headlights');
      await bootDrive(page, `${BASE_URL}?level=night-ridge`);
      await page.click('[data-testid="btn-free-roam"]');
      await wait(900);
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.setTimeOfDay(22.5);
      });
      const activeCam = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()?.cameraMode);
    if (activeCam !== 'chase') await setCameraModeViaKey(page, 'chase');
      await wait(600);
      await waitRenderFrames(page, 6);
      const hlOn = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__.getSnapshot()?.telemetry?.headlights);
      if (!hlOn) {
        await page.keyboard.press('KeyL');
        await wait(300);
      }
      const hlFinal = await page.evaluate(() => window.__DEADLY_ROADS_DEBUG__.getSnapshot()?.telemetry?.headlights);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v097-night-headlights-chase-1280.png`, timeout: 60000 });
      console.log('nightChase headlights:', hlFinal);
      report.captures.nightChaseHeadlights = hlFinal;

      const nightCabOk = await setCameraModeViaKey(page, 'cab');
      console.log('nightCabOk:', nightCabOk);
      await wait(600);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v097-night-headlights-cab-1280.png`, timeout: 60000 });
      console.log('Captured v097-night-headlights-cab-1280.png');

      await setCameraModeViaKey(page, 'orbit');
      await wait(500);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/v097-night-headlights-orbit-1280.png`, timeout: 60000 });
      console.log('Captured v097-night-headlights-orbit-1280.png');
      await ctx.close();
    }

    // 4. New Hardcore Maps: Sach Pass & Yungas Death Road
    for (const [lvl, file] of [
      ['sach-pass', 'v097-sach-pass-1280.png'],
      ['yungas-death-road', 'v097-yungas-death-road-1280.png'],
    ]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, lvl);
      await bootDrive(page, `${BASE_URL}?level=${lvl}`);
      await page.click('[data-testid="btn-free-roam"]');
      await wait(900);
      await waitRenderFrames(page, 6);
      await page.screenshot({ path: `${SHOT_DIR}/${file}`, timeout: 60000 });
      console.log(`Captured ${file}`);
      await ctx.close();
    }

    // 5. Mobile Landscape (844x390) & Portrait (390x844)
    for (const [w, h, file] of [
      [844, 390, 'v097-mobile-land-844x390.png'],
      [390, 844, 'v097-mobile-port-390x844.png'],
    ]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
      const page = await ctx.newPage();
      attachErrors(page, `mobile-${w}x${h}`);
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);
      await page.click('[data-testid="btn-free-roam"]');
      await wait(900);
      await waitRenderFrames(page, 5);
      await page.screenshot({ path: `${SHOT_DIR}/${file}`, timeout: 60000 });
      console.log(`Captured ${file}`);
      await ctx.close();
    }

    writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
    console.log('Saved report:', REPORT_PATH);
    console.log('consoleErrors:', report.consoleErrors.length, 'pageErrors:', report.pageErrors.length);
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
