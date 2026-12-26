import { appendFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import { EventBus } from '../../src/engine/EventBus.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { WeatherCatalogSpec } from '../../src/schemas/index.ts';

const clear = (weatherPresetsJson as WeatherCatalogSpec).presets.clear;
const DT = 0.05;

/** A bus stands in the lane; one vehicle comes the other way. What does that vehicle do? */
function meet(segmentId: string, playerS: number, playerLat: number, aiS: number, aiLat: number, lengthM: number) {
  const roadGraph = createHimalayanRoadGraphSampler();
  const engine = new LivingWorldEngine({ scene: null, roadGraph, eventBus: new EventBus(), trafficCount: 8 });
  const agents = (engine.trafficAI as unknown as { agents: { id: string; segmentId: string; routeSegmentIds?: string[]; routeIndex: number; direction: 1 | -1; sNorm: number; lateralOffsetM: number; state: string; speedMs: number }[] }).agents;
  const ai = agents.find((a) => a.segmentId === segmentId && a.direction === -1) ?? agents.find((a) => a.direction === -1)!;
  agents.splice(0, agents.length, ai);
  const here = roadGraph.sampleSegment(segmentId, playerS);
  const worldPos = { x: here.worldPos.x + here.right.x * playerLat, y: here.worldPos.y, z: here.worldPos.z + here.right.z * playerLat };
  let turns = 0, last = '', minutes = 0;
  const log: string[] = [];
  for (let t = 0; t < 120; t += DT) {
    if (t === 0) Object.assign(ai, { segmentId, sNorm: aiS, lateralOffsetM: aiLat, state: 'cruising', speedMs: 1 });
    engine.update({
      dt: DT,
      playerPose: {
        worldPos, segmentId, sNorm: playerS, direction: 1, lateralOffsetM: playerLat, forward: here.tangent, inPassingBay: false,
        lengthM, widthM: 2.55, massKg: 18000, velocityWorld: { x: 0, y: 0, z: 0 },
      },
      vehicleTelemetry: { speedKmh: 0, hornActive: false, cliffEdgeDistM: 2, brakeHeatPct: 0, airPressurePsi: 115, immobilized: false, gear: 1 },
      weather: { weather: clear.id, timeOfDayHours: 10, timeScaleMultiplier: 1, rainIntensity: 0, fogDensity: clear.fogDensity, visibilityM: clear.visibilityM, surfaceFrictionMultiplier: 1, crosswindMps: 0 },
      rockfalls: [],
    } as unknown as Parameters<LivingWorldEngine['update']>[0]);
    const going = ai.state === 'reversing_to_bay' ? 'back' : ai.state === 'waiting_in_bay' ? 'bay' : 'on';
    if (last && going !== last && going !== 'bay' && last !== 'bay') turns++;
    last = going; minutes = t / 60;
    if (Math.round(t / DT) % 40 === 0) log.push(`t${t.toFixed(0)} ${ai.segmentId}@${ai.sNorm.toFixed(3)} ${ai.state} v${ai.speedMs.toFixed(1)} lat${ai.lateralOffsetM.toFixed(2)} want${(ai as unknown as { targetLateralOffsetM: number }).targetLateralOffsetM.toFixed(2)}`);
  }
  engine.dispose();
  if (process.env.DITHER_LOG) appendFileSync(process.env.DITHER_LOG, `${segmentId} ${playerS} ${playerLat} turns ${turns}\n  ${log.join('\n  ')}\n`);
  return { turns, minutes, last };
}

it.each([
  ['seg-main-03', 0.189, 0.4, 0.2045, -2.4],
  ['seg-main-03', 0.189, 0.7, 0.2045, -2.0],
  ['seg-main-01', 0.95, 1.0, 0.961, -1.5],
  ['seg-main-01', 0.907, 0.6, 0.92, -1.5],
] as const)('makes up its mind on %s@%s with the bus at %s m', (segment, playerS, playerLat, aiS, aiLat) => {
  // Forward, back and through is a decision; forward and back over and over is not.
  expect(meet(segment, playerS, playerLat, aiS, aiLat, 11.32).turns).toBeLessThanOrEqual(3);
});
