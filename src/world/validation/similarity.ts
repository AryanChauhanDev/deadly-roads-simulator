/**
 * The method of docs/MAP_UNIQUENESS_MATRIX.md: mean correlation of elevation
 * steps and heading changes over 64 samples of the main road. It compares road
 * shape only, so it screens for copies and proves nothing about uniqueness.
 */
import type { RoadGraphSampler } from '../RoadGraphSampler.ts';
import { mainSegments } from './roadShape.ts';

const SAMPLES = 64;

export interface RoadShape {
  climbs: number[];
  turns: number[];
}

export function roadShape(sampler: RoadGraphSampler): RoadShape {
  const parts = mainSegments(sampler.getGraph().segments).map((s) => ({ id: s.id, length: sampler.getSegmentActualLengthM(s.id) }));
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const points = Array.from({ length: SAMPLES }, (_, i) => {
    let left = (i / (SAMPLES - 1)) * total;
    const part = parts.find((p, index) => left <= p.length || index === parts.length - 1 || ((left -= p.length), false))!;
    return sampler.sampleSegment(part.id, Math.min(1, left / part.length)).worldPos;
  });
  const climbs: number[] = [];
  const headings: number[] = [];
  for (let i = 1; i < points.length; i++) {
    climbs.push(points[i].y - points[i - 1].y);
    headings.push(Math.atan2(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  }
  const turns = headings.slice(1).map((h, i) => Math.atan2(Math.sin(h - headings[i]), Math.cos(h - headings[i])));
  return { climbs, turns };
}

function correlation(a: readonly number[], b: readonly number[]): number {
  const mean = (v: readonly number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}

export function similarity(a: RoadShape, b: RoadShape): number {
  return (correlation(a.climbs, b.climbs) + correlation(a.turns, b.turns)) / 2;
}

export interface Twin {
  mapId: string;
  twinId: string;
  similarity: number;
}

/** The closest other road for each map. */
export function closestTwins(shapes: ReadonlyArray<{ mapId: string; shape: RoadShape }>): Twin[] {
  if (shapes.length < 2) return [];
  return shapes.map((a) => {
    let best: Twin = { mapId: a.mapId, twinId: '', similarity: -Infinity };
    for (const b of shapes) {
      if (b === a) continue;
      const score = similarity(a.shape, b.shape);
      if (score > best.similarity) best = { mapId: a.mapId, twinId: b.mapId, similarity: score };
    }
    return best;
  });
}
