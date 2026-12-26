import { describe, expect, it } from 'vitest';
import { loadHimalayanRouteGraph, poseNeedsReseat, RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { RoadSample } from '../../src/schemas/index.ts';

// Kinematic swept path: width needed = body width + (r - sqrt(r^2 - L^2)), L = steer axle to mean rear axle.
const HEROES = [
  { name: 'Garuda K-650', width: 2.5, wheelbase: 4.45, length: 7.9, rearAxle: -2.55 },
  { name: 'Trishul 217 Alpine Coach', width: 2.55, wheelbase: 7.36, length: 11.32, rearAxle: -4.302 },
];

const graph = loadHimalayanRouteGraph();
const sampler = new RoadGraphSampler(graph);

/** Whole drivable paths, so bends at junctions are measured too. */
const PATHS = [
  ['seg-main-01', 'seg-main-02', 'seg-main-03', 'seg-main-04', 'seg-main-05'],
  ['seg-main-01', 'seg-alt-ridge', 'seg-main-03', 'seg-main-04', 'seg-main-05'],
];

function walk(segmentIds: string[]): RoadSample[] {
  return segmentIds.flatMap((id) => {
    const length = sampler.getSegmentActualLengthM(id);
    return Array.from({ length: Math.floor(length) }, (_, d) => sampler.sampleSegment(id, d / length));
  });
}

function radius(a: RoadSample, b: RoadSample, c: RoadSample): number {
  const [p, q, r] = [a.worldPos, b.worldPos, c.worldPos];
  const area2 = Math.abs((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x));
  if (area2 < 1e-6) return Infinity;
  return (Math.hypot(q.x - p.x, q.z - p.z) * Math.hypot(r.x - q.x, r.z - q.z) * Math.hypot(p.x - r.x, p.z - r.z)) / (2 * area2);
}

describe('Himalayan showcase road fits both hero vehicles', () => {
  for (const hero of HEROES) {
    it(`keeps the ${hero.name} swept path inside the road on every bend`, () => {
      const tooTight: string[] = [];
      for (const path of PATHS) {
        const points = walk(path);
        for (let i = 4; i < points.length - 4; i++) {
          const s = points[i];
          const r = radius(points[i - 4], s, points[i + 4]);
          const offTracking = !Number.isFinite(r) ? 0 : r > hero.wheelbase ? r - Math.sqrt(r * r - hero.wheelbase ** 2) : hero.wheelbase;
          if (s.widthM - hero.width - offTracking < 0) tooTight.push(`${s.segmentId} at ${s.sNorm.toFixed(3)} r=${r.toFixed(1)}`);
        }
      }
      expect(tooTight).toEqual([]);
    });

    // A turning body pivots about its rear axle: the outer front corner swings widest, the inner rear side cuts in.
    it(`leaves the ${hero.name} body 0.3 m each side at the front corner's swing on every bend`, () => {
      const tooTight: string[] = [];
      const reach = hero.length / 2 - hero.rearAxle;
      for (const path of PATHS) {
        const points = walk(path);
        for (let i = 4; i < points.length - 4; i++) {
          const s = points[i];
          const r = radius(points[i - 4], s, points[i + 4]);
          if (!Number.isFinite(r)) continue;
          const swept = Math.hypot(r + hero.width / 2, reach) - (r - hero.width / 2);
          if ((s.widthM - swept) / 2 < 0.3) tooTight.push(`${s.segmentId} at ${s.sNorm.toFixed(3)} r=${r.toFixed(1)} spare=${((s.widthM - swept) / 2).toFixed(2)}`);
        }
      }
      expect(tooTight).toEqual([]);
    });
  }
});

describe('fork approaches stay climbable', () => {
  it('keeps the first and last 80 m of both fork arms at 20 % grade or less', () => {
    const steep: string[] = [];
    for (const id of ['seg-main-02', 'seg-alt-ridge']) {
      const length = sampler.getSegmentActualLengthM(id);
      for (let d = 0; d + 8 <= length; d++) {
        if (d > 80 && d < length - 88) continue;
        const a = sampler.sampleSegment(id, d / length).worldPos;
        const b = sampler.sampleSegment(id, (d + 8) / length).worldPos;
        const grade = Math.abs(b.y - a.y) / Math.hypot(b.x - a.x, b.z - a.z);
        if (grade > 0.2) steep.push(`${id} at ${d} m: ${(grade * 100).toFixed(1)} %`);
      }
    }
    expect(steep).toEqual([]);
  });
});

describe('terrain geometry version', () => {
  it('re-seats a position saved on older route geometry', () => {
    expect(graph.geometryVersion).toBe(3);
    expect(poseNeedsReseat({ geometryVersion: undefined }, graph)).toBe(true);
    expect(poseNeedsReseat({ geometryVersion: 2 }, graph)).toBe(true);
    expect(poseNeedsReseat({ geometryVersion: 3 }, graph)).toBe(false);
  });

  it('re-seats a newer save too, so going back to the previous road is safe', () => {
    expect(poseNeedsReseat({ geometryVersion: 3 }, { geometryVersion: 2 })).toBe(true);
  });

  it('leaves positions on unchanged maps alone', () => {
    expect(poseNeedsReseat({ geometryVersion: undefined }, { geometryVersion: undefined })).toBe(false);
  });
});
