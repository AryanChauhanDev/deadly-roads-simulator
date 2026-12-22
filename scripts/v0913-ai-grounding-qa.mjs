import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = 4181;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';
const REPORT_PATH = 'docs/graphics-overhaul/v0913-qa-metrics.json';

mkdirSync(SHOT_DIR, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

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
  version: 'v0.9.13',
  consoleErrors: [],
  pageErrors: [],
  captures: {},
};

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

async function run() {
  try {
    await waitForServer(BASE_URL);
    const browser = await chromium.launch({
      headless: true,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon\.ico/i.test(m.text())) {
        report.consoleErrors.push(m.text());
      }
    });
    page.on('pageerror', (e) => report.pageErrors.push(e.message));

    await page.goto(`${BASE_URL}?level=himalayan-pass`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="btn-free-roam"]', { timeout: 120000 });
    await page.waitForFunction(() => Boolean(window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.()), null, { timeout: 60000 });
    report.version = (await page.locator('[data-testid="app-version"]').textContent())?.trim() ?? 'unknown';

    await wait(450);
    await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="btn-free-roam"]');
      if (btn instanceof HTMLElement) btn.click();
    });
    await wait(1100);

    // 1. Place player slightly behind an AI vehicle on the same segment and capture ground contact
    const aiTarget = await page.evaluate(() => {
      const snap = window.__DEADLY_ROADS_DEBUG__.getSnapshot();
      const first = snap.aiVehicles.find((a) => a.direction === 1) ?? snap.aiVehicles[0];
      if (!first) return null;
      return {
        id: first.id,
        role: first.role,
        name: first.name,
        segmentId: first.segmentId,
        sNorm: first.sNorm,
        direction: first.direction,
        worldPos: first.worldPos,
      };
    });

    if (aiTarget) {
      await page.evaluate((t) => {
        const api = window.__DEADLY_ROADS_DEBUG__;
        const behindS = Math.max(0.05, Math.min(0.95, t.sNorm - 0.02 * t.direction));
        api.placeVehicleForTest(t.segmentId, behindS, -0.6);
      }, aiTarget);
      await page.keyboard.press('Digit1'); // Chase view looking straight ahead at the AI vehicle
      await wait(1800);
      await waitRenderFrames(page, 6);
    }

    const aiStats = await page.evaluate(() => {
      const snap = window.__DEADLY_ROADS_DEBUG__.getSnapshot();
      return snap.aiVehicles.map((a) => ({
        id: a.id,
        role: a.role,
        speedKmh: a.speedKmh,
        state: a.state,
        y: Number(a.worldPos.y.toFixed(2)),
        segmentId: a.segmentId,
      }));
    });
    await page.screenshot({ path: `${SHOT_DIR}/v0913-ai-traffic-grounded-1280.png` });
    report.captures.aiTraffic = aiStats;

    // 2. Check wildlife & pedestrians grounding while honking horn continuously
    const before = await page.evaluate(() => {
      const snap = window.__DEADLY_ROADS_DEBUG__.getSnapshot();
      return {
        wildlife: snap.wildlife.map((w) => ({ id: w.id, species: w.species, pos: w.position, state: w.state })),
        pedestrians: snap.pedestrians.map((p) => ({ id: p.id, pos: p.position, state: p.state })),
      };
    });

    await page.evaluate(() => {
      const api = window.__DEADLY_ROADS_DEBUG__;
      api.placeVehicleForTest('seg-main-01', 0.22, 0);
      api.setVehicleInputOverride({ throttle: 0, brake: 1, steer: 0, horn: true });
    });
    await page.keyboard.press('Digit4'); // Orbit Scout view showing shoulder & mountainside
    await wait(2400);
    await waitRenderFrames(page, 6);
    await page.evaluate(() => {
      window.__DEADLY_ROADS_DEBUG__.setVehicleInputOverride(null);
    });

    const after = await page.evaluate(() => {
      const snap = window.__DEADLY_ROADS_DEBUG__.getSnapshot();
      return {
        wildlife: snap.wildlife.map((w) => ({ id: w.id, species: w.species, pos: w.position, state: w.state })),
        pedestrians: snap.pedestrians.map((p) => ({ id: p.id, pos: p.position, state: p.state })),
      };
    });
    await page.screenshot({ path: `${SHOT_DIR}/v0913-wildlife-grounded-1280.png` });

    let maxWildDy = 0;
    for (let i = 0; i < Math.min(before.wildlife.length, after.wildlife.length); i++) {
      const dy = Math.abs(after.wildlife[i].pos.y - before.wildlife[i].pos.y);
      if (dy > maxWildDy) maxWildDy = dy;
    }
    let maxPedDy = 0;
    for (let i = 0; i < Math.min(before.pedestrians.length, after.pedestrians.length); i++) {
      const dy = Math.abs(after.pedestrians[i].pos.y - before.pedestrians[i].pos.y);
      if (dy > maxPedDy) maxPedDy = dy;
    }
    report.captures.maxWildlifeYDeltaM = Number(maxWildDy.toFixed(3));
    report.captures.maxPedestrianYDeltaM = Number(maxPedDy.toFixed(3));
    report.captures.wildlifeSample = after.wildlife.slice(0, 4).map((w) => ({
      id: w.id,
      species: w.species,
      y: Number(w.pos.y.toFixed(2)),
      state: w.state,
    }));

    writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    await browser.close();
  } finally {
    server.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
