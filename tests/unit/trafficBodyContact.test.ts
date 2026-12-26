import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { EventBus } from '../../src/engine/EventBus.ts';
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { Vec3, WeatherCatalogSpec } from '../../src/schemas/index.ts';

const clear = (weatherPresetsJson as WeatherCatalogSpec).presets.clear;
const weather = {
  weather: clear.id, timeOfDayHours: 10, timeScaleMultiplier: 1, rainIntensity: 0, fogDensity: clear.fogDensity,
  visibilityM: clear.visibilityM, surfaceFrictionMultiplier: 1, crosswindMps: 0,
};
const telemetry = {
  speedKmh: 0, hornActive: false, cliffEdgeDistM: 2, brakeHeatPct: 0, airPressurePsi: 115, immobilized: false, gear: 1,
};
const BUS = { lengthM: 11.32, widthM: 2.55 };

interface Box { pos: Vec3; fwd: Vec3; hl: number; hw: number }

/** How deep two flat boxes overlap, in metres (0 = apart). */
function penetration(a: Box, b: Box): number {
  if (Math.abs(a.pos.y - b.pos.y) > 4) return 0;
  const flat = (v: Vec3) => { const l = Math.hypot(v.x, v.z); return [v.x / l, v.z / l]; };
  const [ax, az] = flat(a.fwd);
  const [bx, bz] = flat(b.fwd);
  let least = Infinity;
  for (const [nx, nz] of [[ax, az], [-az, ax], [bx, bz], [-bz, bx]]) {
    const reach = (o: Box, fx: number, fz: number) => o.hl * Math.abs(fx * nx + fz * nz) + o.hw * Math.abs(-fz * nx + fx * nz);
    const gap = Math.abs((b.pos.x - a.pos.x) * nx + (b.pos.z - a.pos.z) * nz) - reach(a, ax, az) - reach(b, bx, bz);
    least = Math.min(least, -gap);
  }
  return Math.max(0, least);
}

describe('AI traffic is solid against the player', () => {
  // A stopped bus, including across both forks and the shelter junction.
  it.each([
    ['seg-main-01', 0.995], ['seg-main-02', 0.004], ['seg-main-02', 0.5], ['seg-main-02', 0.996],
    ['seg-main-03', 0.004], ['seg-main-03', 0.45], ['seg-main-04', 0.004], ['seg-alt-ridge', 0.004],
  ])('never drives into a bus stopped at %s %f', (segmentId, sNorm) => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const sample = roadGraph.sampleSegment(segmentId, sNorm);
    let deepest = 0;
    let closest = Infinity;
    for (const direction of [1, -1] as const) {
      const engine = new LivingWorldEngine({ scene: null, roadGraph, eventBus: new EventBus(), trafficCount: 8 });
      const player: Box = { pos: sample.worldPos, fwd: sample.tangent, hl: BUS.lengthM / 2, hw: BUS.widthM / 2 };
      const startedInside = new Set<string>();
      for (let i = 0; i < 200 / 0.05; i++) {
        engine.update({
          dt: 0.05,
          playerPose: {
            worldPos: sample.worldPos, segmentId, sNorm, direction, lateralOffsetM: 0, inPassingBay: false,
            velocityWorld: { x: 0, y: 0, z: 0 }, massKg: 14000, ...BUS,
          },
          vehicleTelemetry: telemetry, weather, rockfalls: [],
        } as unknown as Parameters<LivingWorldEngine['update']>[0]);
        for (const hull of engine.trafficAI.getActiveHulls()) {
          const depth = penetration(player, { pos: hull.worldPos, fwd: hull.forward, hl: hull.halfExtents.z, hw: hull.halfExtents.x });
          if (i === 0 && depth > 0) startedInside.add(hull.id);
          if (startedInside.has(hull.id)) continue;
          deepest = Math.max(deepest, depth);
          closest = Math.min(closest, Math.hypot(hull.worldPos.x - sample.worldPos.x, hull.worldPos.z - sample.worldPos.z));
        }
      }
      engine.dispose();
    }
    if (process.env.AI_LOG) appendFileSync(process.env.AI_LOG, `${segmentId}@${sNorm}: deepest ${deepest.toFixed(2)} closest ${closest.toFixed(0)}\n`);
    expect(closest, 'traffic reached the bus').toBeLessThan(60);
    expect(deepest).toBeLessThan(0.05);
  });

  // A driver who stops mid-road and will not move must not be locked in forever.
  it.each([
    ['seg-main-01', 0.16], ['seg-main-01', 0.5], ['seg-main-02', 0.45], ['seg-main-03', 0.4], ['seg-main-05', 0.4],
  ])('stops short and then makes way for a bus stopped at %s %f', (segmentId, sNorm) => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const sample = roadGraph.sampleSegment(segmentId, sNorm);
    const engine = new LivingWorldEngine({ scene: null, roadGraph, eventBus: new EventBus(), trafficCount: 8 });
    let met = 0;
    let madeWay = false;
    let fastestClose = 0;
    let leftBayS = 0;
    for (let i = 0; i < 240 / 0.05; i++) {
      const { aiVehicles } = engine.update({
        dt: 0.05,
        playerPose: {
          worldPos: sample.worldPos, segmentId, sNorm, direction: 1, lateralOffsetM: 0, inPassingBay: false,
          velocityWorld: { x: 0, y: 0, z: 0 }, massKg: 14000, ...BUS,
        },
        vehicleTelemetry: telemetry, weather, rockfalls: [],
      } as unknown as Parameters<LivingWorldEngine['update']>[0]);
      for (const ai of aiVehicles) {
        if (ai.direction !== -1 || ai.segmentId !== segmentId || ai.sNorm < sNorm) continue;
        const gapM = Math.hypot(ai.worldPos.x - sample.worldPos.x, ai.worldPos.z - sample.worldPos.z);
        if (gapM < 30) met = 1;
        if (gapM < 14 && ai.state !== 'reversing_to_bay') fastestClose = Math.max(fastestClose, ai.speedKmh);
        if (met && (ai.state === 'reversing_to_bay' || ai.state === 'waiting_in_bay')) madeWay = true;
        if (ai.state === 'waiting_in_bay' && gapM < 40 && ai.speedKmh > 4 && i > 4000) leftBayS += 0.05;
      }
    }
    engine.dispose();
    expect(met, 'an oncoming vehicle met the bus').toBe(1);
    expect(fastestClose).toBeLessThan(6);
    expect(madeWay).toBe(true);
    expect(leftBayS, 'seconds spent creeping out of the bay at the bus').toBeLessThan(1);
  });
});
