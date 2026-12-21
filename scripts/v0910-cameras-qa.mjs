import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = 4177;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SHOT_DIR = 'docs/graphics-overhaul/screenshots';
const REPORT_PATH = 'docs/graphics-overhaul/v0910-qa-metrics.json';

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
  version: 'v0.9.10',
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

const SHOTS = [
  { key: 'Digit1', expected: 'chase', file: 'v0910-cam1-chase-1280.png' },
  { key: 'Digit2', expected: 'cab', file: 'v0910-cam2-cab-1280.png' },
  { key: 'Digit3', expected: 'hood', file: 'v0910-cam3-hood-1280.png' },
  { key: 'Digit4', expected: 'orbit', file: 'v0910-cam4-orbit-scout-1280.png' },
  { key: 'Digit5', expected: 'wheel', file: 'v0910-cam5-wheel-crawl-1280.png' },
];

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
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    attachErrors(page, 'v0910-cameras');
    await bootDrive(page, `${BASE_URL}?level=himalayan-pass`);

    // Place truck on dramatic cliff-edge shelf on seg-main-02 sNorm=0.31
    await page.evaluate(() => {
      window.__DEADLY_ROADS_DEBUG__.placeVehicleForTest('seg-main-02', 0.31);
      window.__DEADLY_ROADS_DEBUG__.advanceSimulationForTest(0.35);
    });
    await wait(500);

    for (const shot of SHOTS) {
      await page.keyboard.press(shot.key);
      await wait(450);
      await waitRenderFrames(page, 6);
      const snap = await page.evaluate(() => {
        const s = window.__DEADLY_ROADS_DEBUG__?.getSnapshot?.();
        return s ? { cameraMode: s.cameraMode, speedKmh: s.speedKmh, alt: s.altitudeM } : null;
      });
      await page.screenshot({ path: `${SHOT_DIR}/${shot.file}`, timeout: 60000 });
      console.log(shot.key, '->', snap);
      report.captures[shot.expected] = { key: shot.key, file: shot.file, snap };
      if (!snap || snap.cameraMode !== shot.expected) {
        throw new Error(`Expected cameraMode=${shot.expected} after ${shot.key}, got ${JSON.stringify(snap)}`);
      }
    }

    await ctx.close();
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
