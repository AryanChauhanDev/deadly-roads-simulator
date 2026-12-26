/** Checks that need only the road: route, width, grade, bends and passing bays. */
import vehiclesJson from '../../schemas/data/vehicles.json' with { type: 'json' };
import type { RoadGraphSpec, RoadSample, Vec3 } from '../../schemas/index.ts';
import { FLEET_CATALOG } from '../../fleet/catalog.ts';
import type { RoadGraphSampler } from '../RoadGraphSampler.ts';
import { drivablePaths, mainSegments, stretches, type BadSpot, type MetreSample } from './roadShape.ts';
import { MAP_LIMITS, type MapDefect } from './types.ts';

type Finding = Omit<MapDefect, 'mapId'>;

export interface HeroVehicle {
  name: string;
  widthM: number;
  lengthM: number;
  /** Steering axle to the middle of the rear axles. */
  wheelbaseM: number;
  rearAxleM: number;
}

function hero(spec: { name: string; widthM: number; lengthM: number; axles: ReadonlyArray<{ zOffsetM: number }> }): HeroVehicle {
  const z = spec.axles.map((a) => a.zOffsetM).sort((a, b) => b - a);
  const rear = z.slice(1);
  return {
    name: spec.name,
    widthM: spec.widthM,
    lengthM: spec.lengthM,
    wheelbaseM: z[0] - rear.reduce((sum, v) => sum + v, 0) / rear.length,
    rearAxleM: z[z.length - 1],
  };
}

/** The two showcase vehicles, read from the game's own data. */
export const HERO_VEHICLES: HeroVehicle[] = [
  hero(vehiclesJson.vehicles.find((v) => v.id === 'garuda-k650')!),
  hero(FLEET_CATALOG.find((v) => v.id === 'fleet-bus-01-alpine-coach')!),
];

const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function checkRoute(graph: RoadGraphSpec, sampler: RoadGraphSampler | null): Finding[] {
  const out: Finding[] = [];
  const fail = (message: string, where?: string) => out.push({ check: 'route', severity: 'error', message, where });
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const main = mainSegments(graph.segments);
  if (main.length === 0) {
    fail('no main road');
    return out;
  }

  const onMain = new Set<string>([main[0].fromNodeId]);
  for (let i = 0; i < main.length; i++) {
    onMain.add(main[i].toNodeId);
    if (i > 0 && main[i - 1].toNodeId !== main[i].fromNodeId) {
      fail(`${main[i - 1].id} and ${main[i].id} do not join at a node`);
    }
  }
  const first = graph.nodes[0];
  const last = graph.nodes[graph.nodes.length - 1];
  if (main[0].fromNodeId !== first.id) fail(`main road does not start at ${first.id}`);
  if (main[main.length - 1].toNodeId !== last.id) fail(`main road does not end at ${last.id}`);
  for (const alt of graph.segments.filter((s) => s.isAlternateRoute)) {
    if (!onMain.has(alt.fromNodeId) || !onMain.has(alt.toNodeId)) fail(`alternate ${alt.id} does not leave and rejoin the main road`);
  }

  for (const seg of graph.segments) {
    const ends = [
      [seg.controlPoints[0], nodes.get(seg.fromNodeId)],
      [seg.controlPoints[seg.controlPoints.length - 1], nodes.get(seg.toNodeId)],
    ] as const;
    for (const [point, node] of ends) {
      if (!node) fail(`${seg.id} ends at a node that does not exist`);
      else if (point && gap(point, node.position) > 0.5) {
        fail(`${seg.id} ends ${gap(point, node.position).toFixed(1)} m from its node ${node.id}`);
      }
    }
  }

  if (!sampler) return out;
  for (const seg of graph.segments) {
    const lut = sampler.getAllSegmentSamples(seg.id);
    for (let i = 1; i < lut.length; i++) {
      const step = gap(lut[i - 1].worldPos, lut[i].worldPos);
      if (step > 5) {
        fail(`${seg.id} has a ${step.toFixed(1)} m hole in the road`, `${seg.id} at sNorm ${lut[i].sNorm.toFixed(3)}`);
        break;
      }
    }
  }
  for (const blocked of [new Set<string>(), ...graph.segments.filter((s) => s.isAlternateRoute).map((s) => new Set([s.id]))]) {
    if (!sampler.findShortestRoute(main[0].id, last.id, blocked)) {
      fail(`no way from the start to ${last.id}${blocked.size ? ` with ${[...blocked].join()} closed` : ''}`);
    }
  }
  return out;
}

export function checkWidth(graph: RoadGraphSpec, sampler: RoadGraphSampler | null): Finding[] {
  const out: Finding[] = [];
  const { widthMinM, widthMaxM, bayMaxM } = MAP_LIMITS;
  const limits = `[${widthMinM}, ${widthMaxM}] m`;
  for (const seg of graph.segments) {
    const declared = [seg.widthMinM, seg.widthMaxM, ...seg.widthProfile];
    const lo = Math.min(...declared);
    const hi = Math.max(...declared);
    if (lo < widthMinM) out.push({ check: 'width', severity: 'error', where: seg.id, message: `road declared ${lo} m wide, outside ${limits}` });
    if (hi > widthMaxM) out.push({ check: 'width', severity: 'error', where: seg.id, message: `road declared ${hi} m wide, outside ${limits}` });
    if (!sampler) continue;
    const spots: BadSpot[] = [];
    for (const s of sampler.getAllSegmentSamples(seg.id)) {
      const inBay = seg.passingBays.some(
        (bay) => Math.abs(s.sNorm - bay.sNorm) * sampler.getSegmentActualLengthM(seg.id) <= bay.lengthM / 2,
      );
      const over = Math.max(widthMinM - s.widthM, s.widthM - (inBay ? bayMaxM : widthMaxM));
      if (over > 0.01) {
        spots.push({
          segmentId: seg.id,
          atM: Math.round(s.sNorm * sampler.getSegmentActualLengthM(seg.id)),
          badness: over,
          note: `road is ${s.widthM.toFixed(2)} m wide, outside ${limits}`,
        });
      }
    }
    for (const s of stretches(spots)) out.push({ check: 'width', severity: 'error', where: s.where, message: s.worst.note });
  }
  return out;
}

export function checkGrade(graph: RoadGraphSpec, metres: ReadonlyMap<string, MetreSample[]>): Finding[] {
  const spots: BadSpot[] = [];
  for (const seg of graph.segments) {
    for (const { sample, atM } of metres.get(seg.id)!) {
      const grade = Math.abs(sample.gradientPct);
      if (grade > MAP_LIMITS.maxGradePct) {
        spots.push({ segmentId: seg.id, atM, badness: grade, note: `gradient ${grade.toFixed(1)} % (limit ${MAP_LIMITS.maxGradePct} %)` });
      }
    }
  }
  return stretches(spots).map((s) => ({ check: 'grade', severity: 'error', where: s.where, message: s.worst.note }));
}

/** Radius of the circle through three points seen from above. */
function radius(a: RoadSample, b: RoadSample, c: RoadSample): number {
  const [p, q, r] = [a.worldPos, b.worldPos, c.worldPos];
  const area2 = Math.abs((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x));
  if (area2 < 1e-6) return Infinity;
  return (
    (Math.hypot(q.x - p.x, q.z - p.z) * Math.hypot(r.x - q.x, r.z - q.z) * Math.hypot(p.x - r.x, p.z - r.z)) /
    (2 * area2)
  );
}

/**
 * Room left each side for a vehicle steering round radius `r`, the smaller of
 * the two measures the Himalayan swept-path test uses: off-tracking of the rear
 * axles, and the swing of the front outer corner. Negative: it does not fit.
 */
export function bendSpareM(vehicle: HeroVehicle, widthM: number, r: number): number {
  if (!Number.isFinite(r)) return (widthM - vehicle.widthM) / 2;
  const L = vehicle.wheelbaseM;
  const offTracking = r > L ? r - Math.sqrt(r * r - L * L) : L;
  const reach = vehicle.lengthM / 2 - vehicle.rearAxleM;
  const swept = Math.hypot(r + vehicle.widthM / 2, reach) - (r - vehicle.widthM / 2);
  const bodySpare = (widthM - swept) / 2;
  // Off-tracking has to fit at all; the body also needs its clearance.
  return Math.min(bodySpare, widthM - vehicle.widthM - offTracking + MAP_LIMITS.bodyClearanceM);
}

/** A bend this close to a joint is measured across two segments. */
const JOINT_REACH_M = 8;

/** Degrees the road's heading jumps where segments meet, keyed by segment end. */
function headingBreaks(paths: string[][], metres: ReadonlyMap<string, MetreSample[]>): Map<string, number> {
  const out = new Map<string, number>();
  for (const ids of paths) {
    for (let i = 1; i < ids.length; i++) {
      const a = metres.get(ids[i - 1])!.at(-1)!.sample.tangent;
      const b = metres.get(ids[i])![0].sample.tangent;
      const turn = Math.atan2(a.x, a.z) - Math.atan2(b.x, b.z);
      const degrees = (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 180) / Math.PI;
      for (const key of [`${ids[i - 1]}|end`, `${ids[i]}|start`]) out.set(key, Math.max(degrees, out.get(key) ?? 0));
    }
  }
  return out;
}

export function checkBends(graph: RoadGraphSpec, metres: ReadonlyMap<string, MetreSample[]>): Finding[] {
  const out: Finding[] = [];
  const pathIds = drivablePaths(graph.segments);
  const breaks = headingBreaks(pathIds, metres);
  const paths = pathIds.map((ids) => ids.flatMap((id) => metres.get(id)!));
  const junction = (segmentId: string, atM: number): string => {
    const length = metres.get(segmentId)!.length - 1;
    const end = atM <= JOINT_REACH_M ? 'start' : atM >= length - JOINT_REACH_M ? 'end' : null;
    const degrees = end ? (breaks.get(`${segmentId}|${end}`) ?? 0) : 0;
    return degrees >= 5 ? `; junction where the road's heading breaks ${degrees.toFixed(0)}°` : '';
  };
  for (const vehicle of HERO_VEHICLES) {
    const spots = new Map<string, BadSpot>();
    for (const points of paths) {
      for (let i = 4; i < points.length - 4; i++) {
        const { sample, atM } = points[i];
        const r = radius(points[i - 4].sample, sample, points[i + 4].sample);
        if (!Number.isFinite(r)) continue;
        const spare = bendSpareM(vehicle, sample.widthM, r);
        if (spare >= MAP_LIMITS.bodyClearanceM) continue;
        const badness = MAP_LIMITS.bodyClearanceM - spare;
        const key = `${sample.segmentId}|${atM}`;
        if (badness <= (spots.get(key)?.badness ?? 0)) continue;
        spots.set(key, {
          segmentId: sample.segmentId,
          atM,
          badness,
          note:
            (spare < 0 ? `${vehicle.name} does not fit` : `${vehicle.name} has only ${spare.toFixed(2)} m a side (needs ${MAP_LIMITS.bodyClearanceM})`) +
            `: ${r.toFixed(1)} m radius on ${sample.widthM.toFixed(1)} m of road` +
            junction(sample.segmentId, atM),
        });
      }
    }
    for (const s of stretches([...spots.values()])) out.push({ check: 'bend', severity: 'error', where: s.where, message: s.worst.note });
  }
  return out;
}

export function checkPassingBays(graph: RoadGraphSpec, sampler: RoadGraphSampler | null): Finding[] {
  const out: Finding[] = [];
  const { bayMinM, bayMaxM, bayMaxGapM } = MAP_LIMITS;
  const bayAtM: number[] = [];
  let roadM = 0;
  for (const seg of graph.segments) {
    for (const bay of seg.passingBays) {
      if (bay.bayWidthM < bayMinM || bay.bayWidthM > bayMaxM) {
        out.push({ check: 'passing-bay', severity: 'error', where: seg.id, message: `${bay.id} is ${bay.bayWidthM} m wide, outside [${bayMinM}, ${bayMaxM}] m` });
      }
    }
  }
  if (!sampler) return out;
  for (const seg of graph.segments) {
    const length = sampler.getSegmentActualLengthM(seg.id);
    for (const bay of seg.passingBays) {
      const where = `${seg.id} at ${Math.round(bay.sNorm * length)} m`;
      if (bay.bayWidthM >= bayMinM && bay.bayWidthM <= bayMaxM) {
        const actual = sampler.sampleSegment(seg.id, bay.sNorm).widthM;
        if (actual < bayMinM - 0.05) {
          out.push({ check: 'passing-bay', severity: 'error', where, message: `${bay.id} only widens the road to ${actual.toFixed(2)} m` });
        }
      }
      if (bay.sNorm * length - bay.lengthM / 2 < 0 || bay.sNorm * length + bay.lengthM / 2 > length) {
        out.push({ check: 'passing-bay', severity: 'warning', where, message: `${bay.id} is cut off by the end of its segment` });
      }
    }
    if (!seg.isAlternateRoute) {
      bayAtM.push(...seg.passingBays.map((bay) => roadM + bay.sNorm * length));
      roadM += length;
    }
  }
  const stops = [0, ...bayAtM.sort((a, b) => a - b), roadM];
  for (let i = 1; i < stops.length; i++) {
    const gapM = stops[i] - stops[i - 1];
    if (gapM > bayMaxGapM) {
      out.push({
        check: 'passing-bay',
        severity: 'warning',
        where: `main road ${Math.round(stops[i - 1])}-${Math.round(stops[i])} m`,
        message: `${Math.round(gapM)} m without a passing bay (design limit ${bayMaxGapM} m)`,
      });
    }
  }
  return out;
}
