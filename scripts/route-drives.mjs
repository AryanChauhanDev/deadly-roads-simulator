// Drives the Himalayan routes end to end in the real game and keeps every result.
//   node scripts/route-drives.mjs [--only text] [--live] [--jobs 4] [--from seg@n] [--to seg@n] [--tag name] [--url http://qa.localhost:5173]
// Held (default): the game advances only when the driver asks for it, so a run can be repeated exactly:
// repeat it under another --tag and compare the end states.
// --live: the game's own loop runs without a pause, as when somebody plays.
// Needs `npm run dev`. Each finished run is one file, under the hash of the code it ran on. A rerun
// skips the finished runs of the same code and settings, and never mixes runs of different code.
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installDriver } from './route-drives/driver.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const arg = (name, fallback = '') => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const live = process.argv.includes('--live');
const only = arg('only'), from = arg('from'), to = arg('to'), tag = arg('tag'), jobs = Number(arg('jobs', '4'));
const url = arg('url', 'http://qa.localhost:5173/');

const VEHICLES = [
  { id: 'fleet-bus-01-alpine-coach', tab: 'bus', axles: [4.075, -4.302], nose: 5.66, half: 1.1, lock: 0.6, wheelbase: 7.36, cargoKg: 1200, passengers: 42 },
  { id: 'garuda-k650', tab: null, axles: [2.55, -2.55], nose: 3.95, half: 1.05, lock: 0.62, wheelbase: 4.45, cargoKg: 12000, passengers: 0 },
];
const ROUTES = {
  main: ['seg-main-01', 'seg-main-02', 'seg-main-03', 'seg-main-04', 'seg-main-05'],
  ridge: ['seg-main-01', 'seg-alt-ridge', 'seg-main-03', 'seg-main-04', 'seg-main-05'],
};

function codeHash() {
  const hash = createHash('sha256');
  const add = (path) => {
    if (statSync(join(root, path)).isDirectory()) for (const name of readdirSync(join(root, path)).sort()) add(`${path}/${name}`);
    else hash.update(path).update(readFileSync(join(root, path)));
  };
  for (const path of ['src', 'public/models', 'package-lock.json', 'vite.config.ts', 'scripts/route-drives.mjs', 'scripts/route-drives']) add(path);
  return hash.digest('hex').slice(0, 16);
}

const build = codeHash();
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const outDir = join(root, 'tests/artifacts/route-drives', build);
mkdirSync(outDir, { recursive: true });

const runs = VEHICLES.flatMap((v) => Object.keys(ROUTES).flatMap((route) => ['up', 'down'].flatMap((dir) => ['empty', 'full'].map((load) => ({ v, route, dir, load })))))
  .map((run) => ({ ...run, name: [run.v.id, run.route, run.dir, run.load, live ? 'live' : 'held', from, to, tag].filter(Boolean).join('_') }))
  .filter((run) => run.name.includes(only));

async function drive(run) {
  const { v, route, dir, load } = run;
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let hooked = false;
    await page.route('**/game/GameController.ts*', async (request) => {
      const response = await request.fetch();
      const body = await response.text();
      const out = body
        .replace('this.fixedLoop.start(', '(globalThis.__CTL__ = this).fixedLoop.start(')
        .replace(/\(dt\) => this\.stepSimulation\(dt\)/, '(dt) => { if (!globalThis.__HOLD__) this.stepSimulation(dt); }');
      hooked = out.includes('__CTL__') && out.includes('__HOLD__');
      await request.fulfill({ response, body: out });
    });
    await page.goto(url);
    await page.getByTestId('btn-open-garage').click({ timeout: 120_000 });
    if (!hooked) throw new Error('The game loop could not be hooked');
    if (v.tab) { await page.getByTestId(`fleet-category-${v.tab}`).click(); await page.getByTestId(`fleet-item-${v.id}`).click(); }
    await page.evaluate(() => { globalThis.__HOLD__ = true; });
    await page.getByTestId('fleet-drive').click({ timeout: 60_000 });
    await page.waitForFunction((id) => window.__DEADLY_ROADS_DEBUG__?.getSnapshot().vehicle.vehicleId === id, v.id, { timeout: 120_000 });
    await page.evaluate(installDriver, { v, ids: ROUTES[route], dir, load, from, to, live });
    // A run that starts at the far end of the region is offered the next one. Stay, as a player would.
    const stay = page.getByTestId('region-stay');
    await stay.waitFor({ timeout: 3000 }).catch(() => {});
    let r;
    const started = Date.now();
    do {
      if (await stay.isVisible()) await stay.click();
      r = await page.evaluate((seconds) => window.__STEP__(seconds), live ? 0 : 3);
      await page.waitForTimeout(live ? 1000 : 20);
    } while (!r.done && r.t < 3600 && Date.now() - started < 2 * 3600_000);
    const result = {
      config: { vehicle: v.id, route, direction: dir, load, massKg: Math.round(r.mass) || null, traffic: true, lowRange: r.lowRange, diffLock: r.diffLock, mode: live ? 'live' : 'held', from, to },
      build, commit, finishedAt: new Date().toISOString(), status: 'completed',
      passed: r.done && !r.off && !r.stuck && r.health === 100 && r.lowRange && r.diffLock && errors.length === 0,
      pct: r.pct, health: r.health, off: r.off, stuck: r.stuck, errors,
      simMin: +(r.t / 60).toFixed(1), wallMin: +((Date.now() - started) / 60_000).toFixed(1),
      closestTrafficM: +r.aiMin.toFixed(1), waitedForTrafficS: Math.round(r.aiWait), backedUp: r.backs ?? 0,
      wheelBeyondEdgeM: +r.worst.toFixed(2), wheelAt: r.worstAt, wheelWhy: r.worstWhy,
      maxTiltVsRoadDeg: +r.maxTilt.toFixed(1), tiltAt: r.tiltAt, maxRpm: Math.round(r.maxRpm), gears: r.gears.slice(0, 80), hits: r.hits,
      endState: createHash('sha256').update(r.digest).digest('hex').slice(0, 16),
      ...(r.off || r.stuck || r.health < 100 ? { trace: r.ring, log: r.log, nearby: r.dump, creatures: r.crt } : {}),
    };
    if (!r.done) throw new Error('Not finished in time');
    return result;
  } finally {
    await browser.close();
  }
}

const fileOf = (run) => join(outDir, `${run.name.replace(/[^\w.@-]/g, '')}.json`);
const todo = runs.filter((run) => !existsSync(fileOf(run)));
console.log(`code ${build} (on commit ${commit}): ${runs.length} runs, ${runs.length - todo.length} already finished`);
let interrupted = 0;
await Promise.all(Array.from({ length: jobs }, async () => {
  for (let run = todo.shift(); run; run = todo.shift()) {
    try {
      const result = await drive(run);
      if (codeHash() !== build) throw new Error('The code changed during the run');
      writeFileSync(`${fileOf(run)}.part`, JSON.stringify(result, null, 1));
      renameSync(`${fileOf(run)}.part`, fileOf(run));
    } catch (e) {
      interrupted++;
      console.log(`${run.name}: NOT COMPLETED, will run again next time: ${String(e.message).split('\n')[0]}`);
    }
  }
}));
let failed = 0;
for (const run of runs.filter((r) => existsSync(fileOf(r)))) {
  const r = JSON.parse(readFileSync(fileOf(run), 'utf8'));
  if (!r.passed) failed++;
  console.log(`${r.passed ? 'PASS' : 'FAIL'} ${run.name} ${r.pct}% health ${r.health} off ${r.off} stuck ${r.stuck} edge ${r.wheelBeyondEdgeM} m, ${r.simMin} min, hits ${r.hits.length}, end ${r.endState}`);
}
process.exitCode = failed || interrupted ? 1 : 0;
