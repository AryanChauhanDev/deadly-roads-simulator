import { appendFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import { EventBus } from '../../src/engine/EventBus.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

const clear = (weatherPresetsJson as { presets: Record<string, { id: string; fogDensity: number; visibilityM: number }> }).presets.clear;
const weather = {
  weather: clear.id, timeOfDayHours: 10, timeScaleMultiplier: 1, rainIntensity: 0,
  fogDensity: clear.fogDensity, visibilityM: clear.visibilityM, surfaceFrictionMultiplier: 1, crosswindMps: 0,
};
const DT = 0.05;
const segments = ['seg-main-01', 'seg-main-02', 'seg-main-03', 'seg-main-04', 'seg-main-05'];

it.each([[1, false], [1, true], [-1, false], [-1, true]] as const)('moving traffic never drives through people or animals (direction %s, horn %s)', (direction, horn) => {
  const graph = createHimalayanRoadGraphSampler();
  const engine = new LivingWorldEngine({ scene: null, roadGraph: graph, eventBus: new EventBus(), trafficCount: 8 });
  const touched = new Map<string, string>();
  let t = 0, met = 0;
  for (const seg of direction === 1 ? segments : [...segments].reverse()) {
    const lengthM = graph.getSegmentActualLengthM(seg);
    for (let atM = 20; atM < lengthM - 20; atM += 3 * DT, t += DT) {
      const here = graph.sampleSegment(seg, direction === 1 ? atM / lengthM : 1 - atM / lengthM);
      const forward = { x: here.tangent.x * direction, y: here.tangent.y * direction, z: here.tangent.z * direction };
      const world = engine.update({
        dt: DT,
        playerPose: {
          worldPos: here.worldPos, segmentId: seg, sNorm: here.sNorm, direction, lateralOffsetM: 0,
          forward, inPassingBay: false, lengthM: 7.9, widthM: 2.5, massKg: 21400,
          velocityWorld: { x: forward.x * 3, y: 0, z: forward.z * 3 },
        },
        vehicleTelemetry: { speedKmh: 11, hornActive: horn && t % 12 < 1, cliffEdgeDistM: 2, brakeHeatPct: 0, airPressurePsi: 115, immobilized: false, gear: 1 },
        weather, rockfalls: [],
      } as never);
      const vehicles = engine.getAIVehicles();
      for (const hull of engine.getActiveHulls()) {
        const speedKmh = vehicles.find((v) => v.id === hull.id)!.speedKmh;
        const flat = Math.hypot(hull.forward.x, hull.forward.z) || 1, fx = hull.forward.x / flat, fz = hull.forward.z / flat;
        for (const c of [...world.pedestrians, ...world.wildlife]) {
          const dx = c.position.x - hull.worldPos.x, dz = c.position.z - hull.worldPos.z;
          if (Math.hypot(dx, dz) > 12 || Math.abs(c.position.y - hull.worldPos.y) > 3) continue;
          met++;
          if (speedKmh < 1) continue;
          if (Math.abs(dx * fx + dz * fz) < hull.halfExtents.z && Math.abs(dx * -fz + dz * fx) < hull.halfExtents.x) {
            const key = `${hull.id}/${c.id}`;
            if (!touched.has(key)) touched.set(key, `${key} ${c.state} t${t.toFixed(0)} ${speedKmh} km/h ${vehicles.find((v) => v.id === hull.id)!.state} ${vehicles.find((v) => v.id === hull.id)!.segmentId}@${vehicles.find((v) => v.id === hull.id)!.sNorm.toFixed(3)} along${(dx * fx + dz * fz).toFixed(1)} side${(dx * -fz + dz * fx).toFixed(1)}`);
          }
        }
      }
    }
  }
  engine.dispose();
  if (process.env.PEOPLE_LOG) appendFileSync(process.env.PEOPLE_LOG, `dir ${direction} horn ${horn}: ${met} close steps, ${touched.size} touched\n  ${[...touched.values()].join('\n  ')}\n`);
  expect(met, 'traffic really met somebody').toBeGreaterThan(0);
  expect([...touched.values()]).toEqual([]);
}, 120_000);
