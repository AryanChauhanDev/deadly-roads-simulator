import type { RoadSample, RoadSegment } from '../../schemas/roadGraph.ts';
import type { RoadGraphSampler } from '../RoadGraphSampler.ts';

export function mainSegments(segments: readonly RoadSegment[]): RoadSegment[] {
  return segments.filter((s) => !s.isAlternateRoute);
}

/** The main road, plus one path through each alternate, so junction bends are measured too. */
export function drivablePaths(segments: readonly RoadSegment[]): string[][] {
  const main = mainSegments(segments);
  const paths = [main.map((s) => s.id)];
  for (const alt of segments.filter((s) => s.isAlternateRoute)) {
    const from = main.findIndex((s) => s.fromNodeId === alt.fromNodeId);
    const to = main.findIndex((s) => s.toNodeId === alt.toNodeId);
    if (from >= 0 && to >= from) paths.push([...paths[0].slice(0, from), alt.id, ...paths[0].slice(to + 1)]);
  }
  return paths;
}

export interface MetreSample {
  sample: RoadSample;
  atM: number;
}

/** One sample every metre of a segment. */
export function everyMetre(sampler: RoadGraphSampler, segmentId: string): MetreSample[] {
  const length = sampler.getSegmentActualLengthM(segmentId);
  return Array.from({ length: Math.floor(length) + 1 }, (_, d) => ({
    sample: sampler.sampleSegment(segmentId, d / length),
    atM: d,
  }));
}

export interface BadSpot {
  segmentId: string;
  atM: number;
  /** Bigger is worse. */
  badness: number;
  note: string;
}

export interface BadStretch {
  where: string;
  worst: BadSpot;
}

/** Joins neighbouring bad metres into one stretch, so a bend is one finding. */
export function stretches(spots: readonly BadSpot[], gapM = 10): BadStretch[] {
  const sorted = [...spots].sort((a, b) => a.segmentId.localeCompare(b.segmentId) || a.atM - b.atM);
  const out: Array<{ from: number; to: number; worst: BadSpot }> = [];
  for (const spot of sorted) {
    const last = out[out.length - 1];
    if (last && last.worst.segmentId === spot.segmentId && spot.atM - last.to <= gapM) {
      last.to = spot.atM;
      if (spot.badness > last.worst.badness) last.worst = spot;
    } else {
      out.push({ from: spot.atM, to: spot.atM, worst: spot });
    }
  }
  return out.map((s) => ({ where: `${s.worst.segmentId} ${s.from}-${s.to} m`, worst: s.worst }));
}
