import { describe, expect, it } from 'vitest';
import {
  createHimalayanRoadGraphSampler,
  RoadGraphSampler,
} from '../../src/world/RoadGraphSampler.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';

describe('RoadGraphSampler & MountainHeightField (Himalayan Corridor)', () => {
  const sampler = createHimalayanRoadGraphSampler();
  const heightField = new MountainHeightField(sampler);

  it('defines a continuous Himalayan main corridor exceeding 5,000 m', () => {
    expect(sampler.getTotalMainLengthM()).toBeGreaterThan(5000);

    const graph = sampler.getGraph();
    const mainSegments = graph.segments.filter((s) => !s.isAlternateRoute);
    const actualMainLength = mainSegments.reduce(
      (sum, seg) => sum + sampler.getSegmentActualLengthM(seg.id),
      0,
    );
    expect(actualMainLength).toBeGreaterThan(5000);
    expect(graph.nodes[0].id).toBe('node-baltal-depot');
    expect(graph.nodes[graph.nodes.length - 1].id).toBe('node-summit-village');
  });

  it('keeps single-lane road width strictly within 2.8–4.5 m outside passing bays', () => {
    const graph = sampler.getGraph();
    for (const seg of graph.segments) {
      expect(seg.widthMinM).toBeGreaterThanOrEqual(2.8);
      expect(seg.widthMaxM).toBeLessThanOrEqual(4.5);
      for (const w of seg.widthProfile) {
        expect(w).toBeGreaterThanOrEqual(2.8);
        expect(w).toBeLessThanOrEqual(4.5);
      }

      const actualLen = sampler.getSegmentActualLengthM(seg.id);
      const samples = sampler.getAllSegmentSamples(seg.id);
      for (const sample of samples) {
        const insideBayEnvelope = seg.passingBays.some(
          (bay) => Math.abs(sample.sNorm - bay.sNorm) * actualLen <= bay.lengthM * 0.55,
        );
        if (!insideBayEnvelope) {
          expect(sample.isPassingBay).toBe(false);
          expect(sample.widthM).toBeGreaterThanOrEqual(2.8);
          expect(sample.widthM).toBeLessThanOrEqual(4.5);
        }
      }
    }
  });

  it('widens all passing bays to 6.5–8.0 m at their centers', () => {
    const graph = sampler.getGraph();
    let bayCount = 0;

    for (const seg of graph.segments) {
      for (const bay of seg.passingBays) {
        bayCount++;
        expect(bay.bayWidthM).toBeGreaterThanOrEqual(6.5);
        expect(bay.bayWidthM).toBeLessThanOrEqual(8.0);

        const sample = sampler.sampleSegment(seg.id, bay.sNorm);
        expect(sample.isPassingBay).toBe(true);
        expect(sample.activeBayId).toBe(bay.id);
        expect(sample.widthM).toBeGreaterThanOrEqual(6.5);
        expect(sample.widthM).toBeLessThanOrEqual(8.0);
        expect(sample.widthM).toBeCloseTo(bay.bayWidthM, 1);
      }
    }

    expect(bayCount).toBeGreaterThanOrEqual(8);
  });

  it('routes via seg-alt-ridge when seg-main-02 is blocked and returns null when dead-end seg-main-04 is blocked', () => {
    const normalRoute = sampler.findShortestRoute(
      'seg-main-01',
      'node-summit-village',
      new Set<string>(),
    );
    expect(normalRoute).not.toBeNull();
    expect(normalRoute).toContain('seg-main-02');
    expect(normalRoute).not.toContain('seg-alt-ridge');

    const bypassRoute = sampler.findShortestRoute(
      'seg-main-01',
      'node-summit-village',
      new Set<string>(['seg-main-02']),
    );
    expect(bypassRoute).not.toBeNull();
    expect(bypassRoute).toContain('seg-alt-ridge');
    expect(bypassRoute).not.toContain('seg-main-02');
    expect(bypassRoute).toEqual([
      'seg-main-01',
      'seg-alt-ridge',
      'seg-main-03',
      'seg-main-04',
      'seg-main-05',
    ]);

    const deadEndRoute = sampler.findShortestRoute(
      'seg-main-03',
      'node-summit-village',
      new Set<string>(['seg-main-04']),
    );
    expect(deadEndRoute).toBeNull();
  });

  it('carves sheer valley dropoffs off-road with zero guardrails or invisible barriers', () => {
    // seg-main-02 at sNorm=0.5 has cliffSide='right' and no passing bay
    const sample = sampler.sampleSegment('seg-main-02', 0.5);
    expect(sample.cliffSide).toBe('right');
    expect(sample.isPassingBay).toBe(false);

    const onRoadSurface = heightField.sampleSurfaceInfo(sample.worldPos.x, sample.worldPos.z);
    expect(onRoadSurface.isRoad).toBe(true);
    expect(Math.abs(onRoadSurface.height - sample.worldPos.y)).toBeLessThan(0.5);

    const offCliffPos = (lateralM: number) => ({
      x: sample.worldPos.x + sample.right.x * lateralM,
      y: sample.worldPos.y,
      z: sample.worldPos.z + sample.right.z * lateralM,
    });

    const halfWidth = sample.widthM * 0.5;
    const nearEdgeOut = offCliffPos(halfWidth + 4);
    const midDropOut = offCliffPos(halfWidth + 12);
    const deepValleyOut = offCliffPos(halfWidth + 30);

    const infoNear = heightField.sampleSurfaceInfo(nearEdgeOut.x, nearEdgeOut.z);
    const infoMid = heightField.sampleSurfaceInfo(midDropOut.x, midDropOut.z);
    const infoDeep = heightField.sampleSurfaceInfo(deepValleyOut.x, deepValleyOut.z);

    expect(infoNear.isRoad).toBe(false);
    expect(infoMid.isRoad).toBe(false);
    expect(infoDeep.isRoad).toBe(false);

    // Terrain drops steeply below road elevation with no lip, wall, or barrier
    expect(infoNear.height).toBeLessThan(sample.worldPos.y - 4);
    expect(infoMid.height).toBeLessThan(infoNear.height - 15);
    expect(infoDeep.height).toBeLessThan(sample.worldPos.y - 60);

    // Cliff edge query confirms vehicle past road width is immediately off cliff
    const cliffCheck = sampler.computeCliffEdgeDistance(nearEdgeOut, sample);
    expect(cliffCheck.cliffEdgeDistM).toBeLessThan(0);
    expect(cliffCheck.isOffCliffEdge).toBe(true);

    // Inner mountain wall side (-right) rises above road height
    const innerWallPos = offCliffPos(-(halfWidth + 8));
    const innerInfo = heightField.sampleSurfaceInfo(innerWallPos.x, innerWallPos.z);
    expect(innerInfo.isRoad).toBe(false);
    expect(innerInfo.height).toBeGreaterThan(sample.worldPos.y + 4);
  });

  it('exposes mountain water crossings on seg-main-01 and seg-main-05', () => {
    const crossings = heightField.getWaterCrossings();
    expect(crossings.length).toBe(2);

    for (const ford of crossings) {
      const q = heightField.getWaterCrossingAt(ford.centerWorldPos);
      expect(q.inWater).toBe(true);
      expect(q.depthM).toBeGreaterThanOrEqual(0.35);
      expect(q.depthM).toBeLessThanOrEqual(0.55);
    }

    const drySpot = sampler.sampleSegment('seg-main-02', 0.5).worldPos;
    expect(heightField.getWaterCrossingAt(drySpot).inWater).toBe(false);
  });

  it('validates custom RoadGraphSampler construction rejects invalid specs', () => {
    const valid = sampler.getGraph();
    expect(() => new RoadGraphSampler(valid)).not.toThrow();
    expect(() =>
      new RoadGraphSampler({
        ...valid,
        totalMainLengthM: 1200,
      }),
    ).toThrow(/totalMainLengthM/);
  });
});

it('cuts the Baltal turnout into the wall without extending the cliff lip', () => {
  const graph = createHimalayanRoadGraphSampler();
  const field = new MountainHeightField(graph);
  for (const t of [0.34,0.35]) {
    const s = graph.sampleSegment('seg-main-01',t);
    const surface = (x: number) => field.sampleSurfaceInfo(s.worldPos.x+x*s.right.x,s.worldPos.z+x*s.right.z);
    expect(surface(3.8).height).toBeLessThan(s.worldPos.y-1);
    if (t === 0.34) expect(surface(-4).isRoad).toBe(true);
  }
});

it('joins the uphill bank continuously to the inner shoulder', () => {
  const graph = createHimalayanRoadGraphSampler();
  const field = new MountainHeightField(graph);
  for (const t of [0.16, 0.24, 0.42]) {
    const s = graph.sampleSegment('seg-main-01', t);
    const sample = (d: number) => field.sampleSurfaceInfo(
      s.worldPos.x - d * s.right.x, s.worldPos.z - d * s.right.z,
    );
    let inside = 0, outside = 9;
    expect(sample(inside).isRoad).toBe(true);
    expect(sample(outside).height).toBeGreaterThan(s.worldPos.y);
    for (let i = 0; i < 16; i++) {
      const mid = (inside + outside) / 2;
      if (sample(mid).isRoad) inside = mid;
      else outside = mid;
    }
    expect(sample(outside).isRoad).toBe(false);
    expect(Math.abs(sample(outside).height - sample(inside).height)).toBeLessThan(0.01);
  }
});

it('switches road hints immediately across a junction in either direction', () => {
  const sampler = createHimalayanRoadGraphSampler();
  const main = sampler.getGraph().segments.filter(s => !s.isAlternateRoute);
  for (const [index, next] of main.entries()) {
    if (!index) continue;
    const prev = main[index - 1];
    const after = sampler.sampleSegment(next.id, 8 / sampler.getSegmentActualLengthM(next.id));
    const before = sampler.sampleSegment(prev.id, 1 - 8 / sampler.getSegmentActualLengthM(prev.id));
    expect(sampler.findClosestSample(after.worldPos, prev.id).segmentId).toBe(next.id);
    expect(sampler.findClosestSample(before.worldPos, next.id).segmentId).toBe(prev.id);
  }
});

it('corrects a stale sibling hint after a fork', () => {
  const sampler = createHimalayanRoadGraphSampler();
  for (const [actual, hint] of [['seg-main-02', 'seg-alt-ridge'], ['seg-alt-ridge', 'seg-main-02']]) {
    const position = sampler.sampleSegment(actual, 10 / sampler.getSegmentActualLengthM(actual));
    expect(sampler.findClosestSample(position.worldPos, hint).segmentId).toBe(actual);
  }
});
