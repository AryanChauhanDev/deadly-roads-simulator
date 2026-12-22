import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';
const REPORT_PATH = 'docs/graphics-overhaul/v0912-qa-metrics.json';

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
  version: 'v0.9.12',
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
    // 1. Cliff-fall rescue modal + Winch recovery + Live Rockslide on Himalayan Pass
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'v0912-himalayan');
      await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);

      // Place vehicle outside unguarded cliff lip on seg-main-01 (cliffSide = right)
      await page.evaluate(() => {
        const api = window.__DEADLY_ROADS_DEBUG__;
        api.placeVehicleForTest('seg-main-01', 0.35, 3.8);
        api.setVehicleInputOverride({ throttle: 0.45, brake: 0, steer: 0.3 });
      });

      let immobilized = false;
      let snap = null;
      for (let i = 0; i < 8; i++) {
        await page.evaluate(() => {
          window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(1.8);
        });
        await waitRenderFrames(page, 2);
        snap = await page.evaluate(() => {
          const s = window.__DEADLY_ROADS_DEBUG__.getSnapshot();
          return {
            immobilized: s.vehicle.immobilized,
            cliffEdgeDistM: s.vehicle.cliffEdgeDistM,
            y: s.playerPose.worldPos.y,
          };
        });
        if (snap.immobilized) {
          immobilized = true;
          break;
        }
      }
      console.log('cliff-fall snap:', snap);
      if (!immobilized) throw new Error(`Expected immobilized cliff-fall state, got ${JSON.stringify(snap)}`);

      await page.waitForSelector('[data-testid="recovery-modal"]', { timeout: 10000 });
      await waitRenderFrames(page, 4);
      await page.screenshot({ path: `${SHOT_DIR}/v0912-cliff-fall-rescue-modal-1280.png`, timeout: 60000 });
      report.captures.cliffFallModal = snap;

      // Clear override and press Enter to trigger Heavy Crane Winch back onto road
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.setVehicleInputOverride(null);
      });
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-testid="recovery-modal"]', { state: 'hidden', timeout: 10000 });
      await page.evaluate(() => {
        window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(0.3);
      });
      await waitRenderFrames(page, 5);
      const recovered = await page.evaluate(() => {
        const s = window.__DEADLY_ROADS_DEBUG__.getSnapshot();
        return {
          immobilized: s.vehicle.immobilized,
          cliffEdgeDistM: s.vehicle.cliffEdgeDistM,
          segmentId: s.playerPose.segmentId,
        };
      });
      console.log('recovered snap:', recovered);
      if (recovered.immobilized || !(recovered.cliffEdgeDistM > 0)) {
        throw new Error(`Expected upright on-road recovery, got ${JSON.stringify(recovered)}`);
      }
      await page.screenshot({ path: `${SHOT_DIR}/v0912-recovered-on-road-1280.png`, timeout: 60000 });
      report.captures.recoveredOnRoad = recovered;

      // Live rockslide strike on seg-main-02 (wait until boulders bounce right across the shelf)
      await page.evaluate(() => {
        const api = window.__DEADLY_ROADS_DEBUG__;
        api.placeVehicleForTest('seg-main-02', 0.31, 0);
        api.triggerDisasterForTest('rockslide');
        api.advanceSimulationForTest(3.9);
      });
      await page.keyboard.press('Digit1');
      await wait(450);
      await waitRenderFrames(page, 6);
      const rockAlert = await page.locator('[data-testid="hud-disaster-alert"]').textContent().catch(() => null);
      console.log('rockslide alert:', rockAlert);
      await page.screenshot({ path: `${SHOT_DIR}/v0912-live-rockslide-strike-1280.png`, timeout: 60000 });
      report.captures.liveRockslide = { alert: rockAlert };
      await ctx.close();
    }

    // 2. Sach Pass live avalanche surge
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      attachErrors(page, 'v0912-sach-avalanche');
      await bootDrive(page, `${BASE_URL}?level=sach-pass`);
      await page.evaluate(() => {
        const api = window.__DEADLY_ROADS_DEBUG__;
        api.placeVehicleForTest('seg-main-02', 0.31, 0);
        api.triggerDisasterForTest('avalanche');
        api.advanceSimulationForTest(4.2);
      });
      await page.keyboard.press('Digit1');
      await wait(450);
      await waitRenderFrames(page, 6);
      const avAlert = await page.locator('[data-testid="hud-disaster-alert"]').textContent().catch(() => null);
      console.log('avalanche alert:', avAlert);
      await page.screenshot({ path: `${SHOT_DIR}/v0912-sach-avalanche-surge-1280.png`, timeout: 60000 });
      report.captures.sachAvalanche = { alert: avAlert };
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
