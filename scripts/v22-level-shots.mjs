import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

// Captures fresh 1280x720 v0.9.5 gameplay screenshots for multi-level README showcase.
// Uses headless Chromium + SwiftShader CPU WebGL2 — FPS numbers reflect CPU rasterization,
// NOT real Mac/iPhone GPU performance.

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';

const DEFAULT_LEVELS = [
  { id: 'border-checkpoint', seg: 'seg-main-03', sNorm: 0.44, lat: -0.6 },
  { id: 'desert-canyon', seg: 'seg-main-02', sNorm: 0.3, lat: 0 },
  { id: 'snow-summit', seg: 'seg-main-02', sNorm: 0.3, lat: -0.8 },
];

const only = process.argv.slice(2);
const levels = only.length ? DEFAULT_LEVELS.filter((l) => only.includes(l.id)) : DEFAULT_LEVELS;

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

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
  stdio: 'ignore',
});

const summary = [];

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

  for (const level of levels) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const consoleErrors = [];
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });

    await page.goto(`${BASE_URL}?level=${level.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
    await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, {
      timeout: 60000,
    });
    await waitRenderFrames(page, 3);

    await page.click('[data-testid="btn-free-roam"]');
    await page.waitForSelector('[data-testid="gameplay-hud"]', { timeout: 120000, state: 'attached' });
    await waitRenderFrames(page, 3);

    await page.evaluate(
      ({ seg, sNorm, lat }) => {
        const d = window.__DEADLY_ROADS_DEBUG__;
        if (!d) return;
        d.placeVehicleForTest(seg, sNorm, lat);
        d.advanceSimulationForTest(0.25);
        d.setVehicleInputOverride({ throttle: 0.55, brake: 0, steer: 0 });
        d.advanceSimulationForTest(1.4);
        d.setVehicleInputOverride(null);
      },
      level,
    );

    // Give chunk streamer time to mount terrain around the signature spot
    await wait(6000);
    await waitRenderFrames(page, 5);

    const info = await page.evaluate(() => {
      const snap = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
      const routeEl = document.querySelector('.dr-hud-metric-route .dr-hud-metric-value');
      const warnBanner = document.querySelector('[data-testid="hud-cliff-fall-warning"]');
      const cliffBox = document.querySelector('.dr-cliff-box');
      const versionEl = document.querySelector('.dr-hud-metric-telemetry .dr-hud-metric-label');
      return {
        version: versionEl?.textContent?.trim() ?? null,
        routeTitle: routeEl?.textContent?.trim() ?? null,
        hasWarningBanner: Boolean(warnBanner),
        cliffClass: cliffBox?.className ?? null,
        speedKmh: snap ? Math.round(snap.vehicle.speedKmh * 10) / 10 : null,
        gear: snap?.vehicle.gear ?? null,
        cliffEdgeDistM: snap ? Math.round(snap.playerPose.cliffEdgeDistM * 100) / 100 : null,
        altitudeM: snap ? Math.round(snap.playerPose.worldPos.y) : null,
        segmentId: snap?.playerPose.segmentId ?? null,
        weather: snap?.weather.id ?? null,
        timeOfDayHours: snap ? Math.round(snap.weather.timeOfDayHours * 100) / 100 : null,
        swiftShaderFps: snap ? Math.round(snap.performance.fps * 10) / 10 : null,
        drawCalls: snap?.performance.drawCalls ?? null,
      };
    });

    const outPath = `${SHOT_DIR}/v22-level-${level.id}.png`;
    await page.screenshot({ path: outPath, timeout: 120000 });
    const entry = {
      levelId: level.id,
      outPath,
      ...info,
      consoleErrors,
      pageErrors,
    };
    summary.push(entry);
    console.log(JSON.stringify(entry));
    await page.close();
  }

  await browser.close();
} finally {
  server.kill('SIGTERM');
}

const totalErrors = summary.reduce((acc, s) => acc + s.consoleErrors.length + s.pageErrors.length, 0);
if (totalErrors > 0) {
  console.error(`FAIL: ${totalErrors} console/page errors captured`);
  process.exit(1);
}
console.log(`DONE: captured ${summary.length} level screenshots with 0 errors`);
