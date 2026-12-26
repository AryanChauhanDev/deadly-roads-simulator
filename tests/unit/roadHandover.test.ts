import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

/**
 * The game keeps asking "which road am I on", passing its last answer as a hint.
 * Driving down the middle of any road into any road joined to it, the answer must
 * never put the vehicle over a cliff: that cuts the engine and rolls it backwards.
 */
describe('the road a vehicle is on, through every junction', () => {
  const g = createHimalayanRoadGraphSampler();
  const segments = g.getGraph().segments;
  for (const from of segments) for (const to of segments) {
    if (from.id === to.id) continue;
    for (const node of [from.fromNodeId, from.toNodeId]) {
      if (node !== to.fromNodeId && node !== to.toNodeId) continue;
      it(`${from.id} to ${to.id} by ${node}`, () => {
        const route: [string, number][] = [];
        const n = 400;
        for (let i = 0; i <= n; i++) route.push([from.id, from.toNodeId === node ? i / n : 1 - i / n]);
        for (let i = 0; i <= n; i++) route.push([to.id, to.fromNodeId === node ? i / n : 1 - i / n]);
        let hint: string | undefined = from.id;
        let worst = Infinity, where = '';
        for (const [id, s] of route) {
          const here = g.sampleSegment(id, s);
          const sample = g.findClosestSample(here.worldPos, hint);
          hint = sample.segmentId;
          const edge = g.computeCliffEdgeDistance(here.worldPos, sample).cliffEdgeDistM;
          if (edge < worst) { worst = edge; where = `${id}@${s.toFixed(3)} taken for ${sample.segmentId}@${sample.sNorm.toFixed(3)}`; }
          if (process.env.AI_LOG && edge < -2) appendFileSync(process.env.AI_LOG, `${from.id}>${to.id} ${id}@${s.toFixed(3)} taken for ${sample.segmentId}@${sample.sNorm.toFixed(3)} edge ${edge.toFixed(1)}\n`);
        }
        expect(worst, where).toBeGreaterThan(1.5);
      });
    }
  }
});
