import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import { EventBus } from '../../src/engine/EventBus.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

/**
 * A passing bay widens the road towards the wall only, so the cliff edge stays
 * where it was. Traffic must keep to that real edge, not to half the new width.
 */
const clear = (weatherPresetsJson as { presets: Record<string, { id: string; fogDensity: number; visibilityM: number }> }).presets.clear;
const weather = {
  weather: clear.id, timeOfDayHours: 10, timeScaleMultiplier: 1, rainIntensity: 0,
  fogDensity: clear.fogDensity, visibilityM: clear.visibilityM, surfaceFrictionMultiplier: 1, crosswindMps: 0,
};
const DT = 0.05;

type Agent = { id: string; segmentId: string; sNorm: number; state: string; lateralOffsetM: number; widthM: number };

describe('traffic at the cliff edge', () => {
  for (const seg of ['seg-main-01', 'seg-alt-ridge', 'seg-main-02', 'seg-main-03', 'seg-main-04', 'seg-main-05']) {
    it(`keeps its wheels on ${seg}`, () => {
      const graph = createHimalayanRoadGraphSampler();
      const engine = new LivingWorldEngine({ scene: null, roadGraph: graph, eventBus: new EventBus(), trafficCount: 8 });
      const lengthM = graph.getSegmentActualLengthM(seg);
      let worst = -Infinity, where = '';
      for (let atM = 20; atM < lengthM - 20; atM += 3 * DT) {
        const here = graph.sampleSegment(seg, atM / lengthM);
        engine.update({
          dt: DT,
          playerPose: {
            worldPos: here.worldPos, segmentId: seg, sNorm: here.sNorm, direction: 1, lateralOffsetM: 0,
            forward: here.tangent, inPassingBay: false, lengthM: 7.9, widthM: 2.5, massKg: 21400,
            velocityWorld: { x: here.tangent.x * 3, y: 0, z: here.tangent.z * 3 },
          },
          vehicleTelemetry: { speedKmh: 11, hornActive: false, cliffEdgeDistM: 2, brakeHeatPct: 0, airPressurePsi: 115, immobilized: false, gear: 1 },
          weather, rockfalls: [],
        } as never);
        for (const a of (engine.trafficAI as unknown as { agents: Agent[] }).agents) {
          const road = graph.sampleSegment(a.segmentId, a.sNorm);
          if (road.cliffSide !== 'left' && road.cliffSide !== 'right') continue;
          const cliff = road.cliffSide === 'right' ? 1 : -1;
          const edgeM = road.widthM / 2 + cliff * (road.shelfOffsetM ?? 0);
          const pastM = a.lateralOffsetM * cliff + a.widthM / 2 - edgeM;
          if (pastM > worst) { worst = pastM; where = `${a.id} ${a.state} ${a.segmentId}@${a.sNorm.toFixed(3)} width ${road.widthM.toFixed(1)}`; }
        }
      }
      engine.dispose();
      if (process.env.EDGE_LOG) appendFileSync(process.env.EDGE_LOG, `${seg}: ${worst.toFixed(2)} m, ${where}\n`);
      // The road surface runs 0.45 m past the edge line, so 0.15 m is still on firm ground.
      expect(worst, where).toBeLessThan(0.15);
    }, 120_000);
  }
});
