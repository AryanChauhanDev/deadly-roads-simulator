import { describe, expect, it } from 'vitest';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { boxOverlapM, type FlatBox } from '../../src/ai/boxOverlap.ts';
import { roadEdgeM } from '../../src/ai/PassingBayNegotiator.ts';
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import { EventBus } from '../../src/engine/EventBus.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { RoadSample, WeatherCatalogSpec } from '../../src/schemas/index.ts';

const clear = (weatherPresetsJson as WeatherCatalogSpec).presets.clear;
const weather = {
  weather: clear.id, timeOfDayHours: 10, timeScaleMultiplier: 1, rainIntensity: 0, fogDensity: clear.fogDensity,
  visibilityM: clear.visibilityM, surfaceFrictionMultiplier: 1, crosswindMps: 0,
};
const DT = 0.05;
const HEROES = [
  { name: 'Garuda K-650', lengthM: 7.9, widthM: 2.5, massKg: 21400 },
  { name: 'Trishul 217 Alpine Coach', lengthM: 11.32, widthM: 2.55, massKg: 18339 },
];
const ROUTES = {
  main: ['seg-main-01', 'seg-main-02', 'seg-main-03', 'seg-main-04', 'seg-main-05'],
  ridge: ['seg-main-01', 'seg-alt-ridge', 'seg-main-03', 'seg-main-04', 'seg-main-05'],
};

/**
 * The real AI against a patient kinematic driver: keeps to the road, stops 20 m
 * short of a blocked lane, and edges past only where two bodies truly fit.
 */
function drive(hero: (typeof HEROES)[number], dir: 1 | -1, route: string[]) {
  const roadGraph = createHimalayanRoadGraphSampler();
  const engine = new LivingWorldEngine({ scene: null, roadGraph, eventBus: new EventBus(), trafficCount: 8 });
  const road: RoadSample[] = route.flatMap((id) => {
    const n = Math.floor(roadGraph.getSegmentActualLengthM(id));
    return Array.from({ length: n }, (_, i) => roadGraph.sampleSegment(id, i / n));
  });
  if (dir === -1) road.reverse();
  const last = road.length - 30;
  let at = 30, lat = 0, speed = 0, deepest = 0, aiContactS = 0, waited = 0, longestWaitS = 0, where = '';
  let t = 0;
  for (; at < last && t < 3600 && waited < 300; t += DT) {
    const here = road[Math.floor(at)];
    const pos = {
      x: here.worldPos.x + here.right.x * lat, y: here.worldPos.y, z: here.worldPos.z + here.right.z * lat,
    };
    const forward = { x: here.tangent.x * dir, y: here.tangent.y * dir, z: here.tangent.z * dir };
    engine.update({
      dt: DT,
      playerPose: {
        worldPos: pos, segmentId: here.segmentId, sNorm: here.sNorm, direction: dir, lateralOffsetM: lat, forward,
        inPassingBay: here.isPassingBay && Math.abs(lat) >= 1.4, lengthM: hero.lengthM, widthM: hero.widthM,
        massKg: hero.massKg, velocityWorld: { x: forward.x * speed, y: 0, z: forward.z * speed },
      },
      vehicleTelemetry: {
        speedKmh: speed * 3.6, hornActive: false, cliffEdgeDistM: 2, brakeHeatPct: 0, airPressurePsi: 115, immobilized: false, gear: 1,
      },
      weather, rockfalls: [],
    } as unknown as Parameters<LivingWorldEngine['update']>[0]);

    const me: FlatBox = { pos, forward, halfLengthM: hero.lengthM / 2, halfWidthM: hero.widthM / 2 };
    let closest = -0.2, closestLat = 0;
    let target = 5, shift = 0, blocker = '';
    for (const hull of engine.trafficAI.getActiveHulls()) {
      const depth = boxOverlapM(me, {
        pos: hull.worldPos, forward: hull.forward, halfLengthM: hull.halfExtents.z, halfWidthM: hull.halfExtents.x,
      });
      deepest = Math.max(deepest, depth);
      // The driver may rub along a parked vehicle; a moving one must never touch them.
      if (depth > 0.02 && engine.getAIVehicles().find((a) => a.id === hull.id)!.speedKmh > 1) aiContactS += DT;
      if (depth > closest) { closest = depth; closestLat = (hull.worldPos.x - pos.x) * here.right.x + (hull.worldPos.z - pos.z) * here.right.z; }
      let j = -1, best = 7;
      for (let k = Math.max(0, Math.floor(at) - 16); k < Math.min(road.length, at + 45); k++) {
        const d = Math.hypot(road[k].worldPos.x - hull.worldPos.x, road[k].worldPos.z - hull.worldPos.z);
        if (d < best) { best = d; j = k; }
      }
      if (j < 0) continue;
      const beside = road[j];
      const aiLat = (hull.worldPos.x - beside.worldPos.x) * beside.right.x + (hull.worldPos.z - beside.worldPos.z) * beside.right.z;
      const bend = Math.acos(Math.min(1, Math.abs(road[Math.max(0, j - 8)].tangent.x * road[Math.min(road.length - 1, j + 8)].tangent.x
        + road[Math.max(0, j - 8)].tangent.z * road[Math.min(road.length - 1, j + 8)].tangent.z))) / 16;
      const need = hull.halfExtents.x + hero.widthM / 2 + 0.2 + (((2 * hull.halfExtents.z) ** 2 + hero.lengthM ** 2) * bend) / 8;
      const gapM = j - at;
      const away = -(Math.sign(aiLat) || 1);
      const edge = Math.min(roadEdgeM(beside, away), roadEdgeM(here, away)) - hero.widthM / 2;
      const want = aiLat + away * need;
      // Give half a metre when the road has it, 0.2 m at least.
      if (gapM > -(hero.lengthM / 2 + hull.halfExtents.z) && Math.abs(aiLat) < need + 0.3 && want * away <= edge) {
        const over = Math.min(edge, want * away + 0.3);
        if (over > Math.abs(shift)) shift = away * over;
      }
      if (gapM > 2 && Math.abs(aiLat - lat) < need - 0.05) {
        target = Math.min(target, Math.max(0, (gapM - 20) * 0.3));
        const snap = engine.getAIVehicles().find((a) => a.id === hull.id)!;
        blocker = `${snap.id} ${snap.state} v${snap.speedKmh} dir${snap.direction} gap${gapM.toFixed(0)} aiLat${aiLat.toFixed(1)} want${want.toFixed(1)} bay=${snap.targetBayId}`;
      }
    }
    // Nearly touching: use whatever road is left on the other side.
    if (closestLat) shift = -Math.sign(closestLat) * Math.max(0, roadEdgeM(here, -closestLat) - hero.widthM / 2);
    if (shift) target = Math.min(target, 2);
    speed += Math.max(-3 * DT, Math.min(1.2 * DT, target - speed));
    speed = Math.max(0, speed);
    // Squeezing past: stop rather than drive in, and never steer into a vehicle alongside.
    const overlapAt = (along: number, side: number) => Math.max(...engine.trafficAI.getActiveHulls().map((hull) => boxOverlapM(
      { ...me, pos: {
        x: pos.x + forward.x * along + here.right.x * side, y: pos.y, z: pos.z + forward.z * along + here.right.z * side,
      } },
      { pos: hull.worldPos, forward: hull.forward, halfLengthM: hull.halfExtents.z, halfWidthM: hull.halfExtents.x },
    )));
    const now = overlapAt(0, 0);
    const next = overlapAt(speed * DT + 0.1, 0);
    if (next > (now > 0 ? 0.1 : 0) && next > now) { speed = 0; }
    at += speed * DT;
    const rate = Math.max(0.1, 0.3 * speed) * DT;
    const side = Math.max(-rate, Math.min(rate, shift - lat));
    if (overlapAt(0, side) <= Math.max(now, -0.05)) lat += side;
    waited = speed < 0.1 ? waited + DT : 0;
    if (waited > longestWaitS) { longestWaitS = waited; where = `${here.segmentId}@${here.sNorm.toFixed(3)} lat${lat.toFixed(1)} ${blocker}`; }
  }
  engine.dispose();
  return { finished: at >= last, minutes: t / 60, deepest, aiContactS, longestWaitS, where };
}

describe('a patient driver gets through live traffic', () => {
  for (const [route, segments] of Object.entries(ROUTES)) {
    for (const hero of HEROES) {
      for (const dir of [1, -1] as const) {
        it(`${hero.name} ${route} ${dir === 1 ? 'start to summit' : 'summit to start'}`, () => {
          const run = drive(hero, dir, segments);
          expect(run.finished, `stuck at ${run.where}`).toBe(true);
          expect(run.longestWaitS, run.where).toBeLessThan(150);
          expect(run.aiContactS, 'seconds a moving vehicle touched the player').toBeLessThan(0.5);
          expect(run.deepest, 'deepest overlap in metres').toBeLessThan(0.2);
        }, 120_000);
      }
    }
  }
});
