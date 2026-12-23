import type {
  LevelSpec,
  RoadGraphSpec,
  RoadNode,
  RoadSegment,
  SurfaceType,
  Vec3,
} from '../schemas/index.ts';
import { classifyRoadArchetype, type ExtremeRoadArchetype } from './ExtremeMaps100.ts';
import { loadHimalayanRouteGraph } from './RoadGraphSampler.ts';

/**
 * Procedural road-graph generation per level (M8 Track B).
 *
 * Every level shares the Himalayan topology ids (nodes + seg-main-01..05 +
 * seg-alt-ridge) so missions, AI traffic, rockfall zones, recovery and
 * saves work unchanged — but the geometry is generated from the level's
 * route parameters: spine length, switchback amplitude/frequency
 * (curvature), elevation profile, lane width, surface mix and cliff
 * exposure all differ per level. The Himalayan level itself keeps the
 * original authored route JSON untouched.
 */

const NODE_IDS = [
  'node-baltal-depot',
  'node-junction-east',
  'node-junction-west',
  'node-mid-shelter',
  'node-west-shelf',
  'node-summit-village',
] as const;
const NODE_KINDS: RoadNode['kind'][] = [
  'terminal', 'junction', 'junction', 'village', 'passing_bay', 'summit',
];
/** Spine parameter (0..1) of each node along the route. */
const NODE_T = [0, 0.27, 0.48, 0.62, 0.84, 1] as const;
/** Fraction of total climb reached at each node (Himalayan-shaped profile). */
const NODE_CLIMB = [0, 0.17, 0.34, 0.55, 0.79, 1] as const;
const SPINE_Z_M = 4355;

function seededRandom(seed: number): () => number {
  let s = (seed * 2654435761) | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function smoothstep(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

type SurfaceBand = { sStart: number; sEnd: number; surface: SurfaceType };

/**
 * Surface mix per segment index [main01..05, alt] per level surface set.
 * Water crossings stay on main01/main05 (ford system + dip bands), except
 * desert (dry wash = gravel) and border (no ford).
 */
const SURFACE_SETS: Record<LevelSpec['route']['surfaceSet'], SurfaceBand[][]> = {
  himalayan: [], // authored route, unused
  border: [
    [{ sStart: 0, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.4, surface: 'gravel' }, { sStart: 0.4, sEnd: 0.8, surface: 'rock' }, { sStart: 0.8, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.45, surface: 'gravel' }, { sStart: 0.45, sEnd: 0.72, surface: 'mud' }, { sStart: 0.72, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.65, surface: 'rock' }, { sStart: 0.65, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.3, surface: 'gravel' }, { sStart: 0.3, sEnd: 0.75, surface: 'rock' }, { sStart: 0.75, sEnd: 1, surface: 'tarmac' }],
    [{ sStart: 0, sEnd: 0.55, surface: 'rock' }, { sStart: 0.55, sEnd: 1, surface: 'gravel' }],
  ],
  desert: [
    [{ sStart: 0, sEnd: 0.55, surface: 'tarmac' }, { sStart: 0.55, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.5, surface: 'gravel' }, { sStart: 0.5, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.35, surface: 'rock' }, { sStart: 0.35, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.6, surface: 'gravel' }, { sStart: 0.6, sEnd: 1, surface: 'tarmac' }],
    [{ sStart: 0, sEnd: 1, surface: 'gravel' }],
  ],
  snow: [
    [{ sStart: 0, sEnd: 0.6, surface: 'gravel' }, { sStart: 0.6, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.5, surface: 'rock' }, { sStart: 0.5, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.7, surface: 'gravel' }, { sStart: 0.7, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.55, surface: 'rock' }, { sStart: 0.55, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.35, surface: 'gravel' }, { sStart: 0.35, sEnd: 0.8, surface: 'rock' }, { sStart: 0.8, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 1, surface: 'rock' }],
  ],
  monsoon: [
    [{ sStart: 0, sEnd: 0.5, surface: 'tarmac' }, { sStart: 0.5, sEnd: 0.62, surface: 'water_crossing' }, { sStart: 0.62, sEnd: 1, surface: 'mud' }],
    [{ sStart: 0, sEnd: 0.45, surface: 'mud' }, { sStart: 0.45, sEnd: 1, surface: 'tarmac' }],
    [{ sStart: 0, sEnd: 0.6, surface: 'mud' }, { sStart: 0.6, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.3, surface: 'tarmac' }, { sStart: 0.3, sEnd: 0.75, surface: 'mud' }, { sStart: 0.75, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.16, surface: 'mud' }, { sStart: 0.16, sEnd: 0.3, surface: 'water_crossing' }, { sStart: 0.3, sEnd: 1, surface: 'tarmac' }],
    [{ sStart: 0, sEnd: 0.5, surface: 'mud' }, { sStart: 0.5, sEnd: 1, surface: 'gravel' }],
  ],
  autumn: [
    [{ sStart: 0, sEnd: 0.7, surface: 'tarmac' }, { sStart: 0.7, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.55, surface: 'tarmac' }, { sStart: 0.55, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.5, surface: 'gravel' }, { sStart: 0.5, sEnd: 0.62, surface: 'mud' }, { sStart: 0.62, sEnd: 1, surface: 'tarmac' }],
    [{ sStart: 0, sEnd: 0.65, surface: 'gravel' }, { sStart: 0.65, sEnd: 1, surface: 'tarmac' }],
    [{ sStart: 0, sEnd: 1, surface: 'tarmac' }],
    [{ sStart: 0, sEnd: 1, surface: 'gravel' }],
  ],
  night: [
    [{ sStart: 0, sEnd: 0.585, surface: 'gravel' }, { sStart: 0.585, sEnd: 0.65, surface: 'water_crossing' }, { sStart: 0.65, sEnd: 1, surface: 'tarmac' }],
    [{ sStart: 0, sEnd: 0.5, surface: 'tarmac' }, { sStart: 0.5, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.6, surface: 'gravel' }, { sStart: 0.6, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.55, surface: 'rock' }, { sStart: 0.55, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.18, surface: 'gravel' }, { sStart: 0.18, sEnd: 0.28, surface: 'water_crossing' }, { sStart: 0.28, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 1, surface: 'rock' }],
  ],
  glacial: [
    [{ sStart: 0, sEnd: 0.45, surface: 'gravel' }, { sStart: 0.45, sEnd: 0.78, surface: 'rock' }, { sStart: 0.78, sEnd: 1, surface: 'mud' }],
    [{ sStart: 0, sEnd: 0.6, surface: 'rock' }, { sStart: 0.6, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.4, surface: 'rock' }, { sStart: 0.4, sEnd: 0.75, surface: 'mud' }, { sStart: 0.75, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.7, surface: 'rock' }, { sStart: 0.7, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.35, surface: 'rock' }, { sStart: 0.35, sEnd: 0.72, surface: 'mud' }, { sStart: 0.72, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 1, surface: 'rock' }],
  ],
  yungas: [
    [{ sStart: 0, sEnd: 0.38, surface: 'mud' }, { sStart: 0.38, sEnd: 0.52, surface: 'water_crossing' }, { sStart: 0.52, sEnd: 1, surface: 'mud' }],
    [{ sStart: 0, sEnd: 0.55, surface: 'mud' }, { sStart: 0.55, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.65, surface: 'mud' }, { sStart: 0.65, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.48, surface: 'rock' }, { sStart: 0.48, sEnd: 0.85, surface: 'mud' }, { sStart: 0.85, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.2, surface: 'mud' }, { sStart: 0.2, sEnd: 0.34, surface: 'water_crossing' }, { sStart: 0.34, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.6, surface: 'mud' }, { sStart: 0.6, sEnd: 1, surface: 'rock' }],
  ],
  shale: [
    [{ sStart: 0, sEnd: 0.44, surface: 'gravel' }, { sStart: 0.44, sEnd: 0.56, surface: 'water_crossing' }, { sStart: 0.56, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.65, surface: 'rock' }, { sStart: 0.65, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.5, surface: 'gravel' }, { sStart: 0.5, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.58, surface: 'rock' }, { sStart: 0.58, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.22, surface: 'gravel' }, { sStart: 0.22, sEnd: 0.34, surface: 'water_crossing' }, { sStart: 0.34, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.5, surface: 'rock' }, { sStart: 0.5, sEnd: 1, surface: 'gravel' }],
  ],
  karakoram: [
    [{ sStart: 0, sEnd: 0.5, surface: 'rock' }, { sStart: 0.5, sEnd: 0.6, surface: 'water_crossing' }, { sStart: 0.6, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 0.72, surface: 'rock' }, { sStart: 0.72, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.6, surface: 'rock' }, { sStart: 0.6, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.8, surface: 'rock' }, { sStart: 0.8, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.45, surface: 'rock' }, { sStart: 0.45, sEnd: 0.75, surface: 'gravel' }, { sStart: 0.75, sEnd: 1, surface: 'rock' }],
    [{ sStart: 0, sEnd: 1, surface: 'rock' }],
  ],
  taiga: [
    [{ sStart: 0, sEnd: 0.42, surface: 'mud' }, { sStart: 0.42, sEnd: 0.56, surface: 'water_crossing' }, { sStart: 0.56, sEnd: 1, surface: 'mud' }],
    [{ sStart: 0, sEnd: 0.7, surface: 'mud' }, { sStart: 0.7, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.75, surface: 'mud' }, { sStart: 0.75, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.65, surface: 'mud' }, { sStart: 0.65, sEnd: 1, surface: 'gravel' }],
    [{ sStart: 0, sEnd: 0.2, surface: 'mud' }, { sStart: 0.2, sEnd: 0.34, surface: 'water_crossing' }, { sStart: 0.34, sEnd: 1, surface: 'mud' }],
    [{ sStart: 0, sEnd: 0.7, surface: 'mud' }, { sStart: 0.7, sEnd: 1, surface: 'gravel' }],
  ],
};

/**
 * Distinct climb profiles per surface set so each mountain pass has its own
 * pacing (e.g. steep early granite wall, relentless mid-route switchbacks,
 * or dramatic final summit push) while keeping local grades climbable (<23%).
 */
const SURFACE_CLIMB_PROFILES: Readonly<Partial<Record<LevelSpec['route']['surfaceSet'], readonly number[]>>> = {
  glacial: [0, 0.22, 0.42, 0.56, 0.8, 1],
  yungas: [0, 0.22, 0.44, 0.6, 0.82, 1],
  shale: [0, 0.16, 0.38, 0.58, 0.78, 1],
  karakoram: [0, 0.24, 0.44, 0.58, 0.82, 1],
  taiga: [0, 0.14, 0.3, 0.52, 0.76, 1],
};

const EXP_CLIMB_PROFILES: Readonly<Record<ExtremeRoadArchetype, readonly number[]>> = {
  'zigzag-hairpin': [0, 0.16, 0.36, 0.56, 0.78, 1],
  'cliffhanger-shelf': [0, 0.19, 0.31, 0.54, 0.72, 1],
  'window-tunnel-gorge': [0, 0.15, 0.38, 0.52, 0.76, 1],
  'technical-steps': [0, 0.1, 0.34, 0.44, 0.77, 1],
  'waterfall-cloud-cut': [0, 0.21, 0.39, 0.61, 0.81, 1],
  'permafrost-mud-bog': [0, 0.11, 0.24, 0.48, 0.72, 1],
};

interface LateralKink {
  center: number;
  width: number;
  amp: number;
  skew: number;
}

interface VerticalWave {
  center: number;
  width: number;
  amp: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function gauss(t: number, center: number, width: number): number {
  const d = (t - center) / Math.max(1e-4, width);
  return Math.exp(-d * d);
}

/**
 * Computes per-step slope damping factors that flatten sharp hairpin apexes
 * (real Stelvio/Zuluk road engineering), preventing Catmull-Rom tangent
 * collapse in X from spiking vertical grade across tight reversals.
 */
function computeStepSlopeScales(points: Vec3[]): number[] {
  const n = points.length;
  const pointScale = new Array<number>(n).fill(1.0);
  for (let i = 1; i < n - 1; i++) {
    const ax = points[i].x - points[i - 1].x;
    const az = points[i].z - points[i - 1].z;
    const bx = points[i + 1].x - points[i].x;
    const bz = points[i + 1].z - points[i].z;
    const al = Math.max(1e-4, Math.hypot(ax, az));
    const bl = Math.max(1e-4, Math.hypot(bx, bz));
    const dot = clamp((ax * bx + az * bz) / (al * bl), -1, 1);
    const halfTurn = Math.acos(dot) * 0.5;
    // Also factor in dz/run collapse: straight Z speed vs diagonal hairpin speed.
    const avgHoriz = 0.5 * (al + bl);
    const chordZ = 0.5 * Math.abs(points[i + 1].z - points[i - 1].z);
    const zRatio = clamp(chordZ / Math.max(1e-4, avgHoriz), 0.25, 1.0);
    pointScale[i] = clamp(Math.min(Math.cos(halfTurn), zRatio * 1.15), 0.28, 1.0);
  }
  const stepScales = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const edge = i <= 1 || i >= n - 3 ? 0.88 : 1.0;
    stepScales[i] = Math.min(pointScale[i], pointScale[i + 1]) * edge;
  }
  return stepScales;
}

function evalSpanCatmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, u: number): Vec3 {
  const d01 = Math.max(1e-4, Math.sqrt(Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z)));
  const d12 = Math.max(1e-4, Math.sqrt(Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z)));
  const d23 = Math.max(1e-4, Math.sqrt(Math.hypot(p3.x - p2.x, p3.y - p2.y, p3.z - p2.z)));
  const t0 = 0;
  const t1 = t0 + d01;
  const t2 = t1 + d12;
  const t3 = t2 + d23;
  const t = t1 + clamp01(u) * (t2 - t1);
  const mix = (a: Vec3, b: Vec3, ta: number, tb: number): Vec3 => {
    const f = (t - ta) / (tb - ta);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
  };
  const a1 = mix(p0, p1, t0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, p3, t2, t3);
  const b1 = mix(a1, a2, t0, t2);
  const b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}

/**
 * Limits consecutive point-to-point slope to <= maxSlope (rise / horiz run)
 * with turn-aware hairpin apex leveling and Catmull-Rom overshoot tightening,
 * keeping endpoints y[0] and y[n-1] pinned.
 */
function enforceClimbableSlope(points: Vec3[], maxSlope: number): void {
  const n = points.length;
  if (n < 2) return;
  const origStart = points[0].y;
  const origEnd = points[n - 1].y;
  const runs = new Array<number>(n - 1);
  const stepScales = computeStepSlopeScales(points);
  let weightedRun = 0;
  let totalRun = 0;
  for (let i = 0; i < n - 1; i++) {
    const r = Math.max(0.5, Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z));
    runs[i] = r;
    totalRun += r;
    weightedRun += r * stepScales[i];
  }
  const totalRise = Math.abs(origEnd - origStart);
  const relax = totalRise > weightedRun * maxSlope ? clamp((totalRise / Math.max(1, totalRun)) / maxSlope, 0, 1) : 0;
  const effMax = Math.max(maxSlope, (totalRise / Math.max(1, totalRun)) * 1.01);
  const caps = runs.map((r, i) => r * effMax * lerp(stepScales[i], 1.0, relax));

  const projectCaps = (smoothPasses: number): void => {
    for (let pass = 0; pass < smoothPasses; pass++) {
      const nextY = points.map((p) => p.y);
      for (let i = 1; i < n - 1; i++) {
        nextY[i] = points[i - 1].y * 0.16 + points[i].y * 0.68 + points[i + 1].y * 0.16;
      }
      for (let i = 1; i < n - 1; i++) points[i].y = nextY[i];

      points[0].y = origStart;
      for (let i = 1; i < n - 1; i++) {
        points[i].y = clamp(points[i].y, points[i - 1].y - caps[i - 1], points[i - 1].y + caps[i - 1]);
      }
      points[n - 1].y = origEnd;
      for (let i = n - 2; i >= 1; i--) {
        points[i].y = clamp(points[i].y, points[i + 1].y - caps[i], points[i + 1].y + caps[i]);
      }
    }
    points[0].y = origStart;
    points[n - 1].y = origEnd;
    for (let i = 1; i < n - 1; i++) {
      points[i].y = clamp(points[i].y, points[i - 1].y - caps[i - 1], points[i - 1].y + caps[i - 1]);
    }
    for (let i = n - 2; i >= 1; i--) {
      points[i].y = clamp(points[i].y, points[i + 1].y - caps[i], points[i + 1].y + caps[i]);
    }
  };

  projectCaps(10);

  // Tighten any individual Catmull-Rom span whose sub-chord exceeds 20.4% slope
  // (catches mid-span tangent collapse at ultra-tight reversals).
  for (let iter = 0; iter < 12; iter++) {
    let tightened = false;
    const pad0: Vec3 = {
      x: 2 * points[0].x - points[1].x,
      y: 2 * points[0].y - points[1].y,
      z: 2 * points[0].z - points[1].z,
    };
    const padN: Vec3 = {
      x: 2 * points[n - 1].x - points[n - 2].x,
      y: 2 * points[n - 1].y - points[n - 2].y,
      z: 2 * points[n - 1].z - points[n - 2].z,
    };
    const pAt = (idx: number): Vec3 => (idx < 0 ? pad0 : idx >= n ? padN : points[idx]);
    for (let si = 0; si < n - 1; si++) {
      let peak = 0;
      const sub = 12;
      let prev = points[si];
      for (let k = 1; k <= sub; k++) {
        const cur = evalSpanCatmullRom(pAt(si - 1), pAt(si), pAt(si + 1), pAt(si + 2), k / sub);
        const h = Math.hypot(cur.x - prev.x, cur.z - prev.z);
        if (h > 1e-4) peak = Math.max(peak, Math.abs(cur.y - prev.y) / h);
        prev = cur;
      }
      if (peak > 0.204) {
        const curCapSum = caps.reduce((a, b) => a + b, 0);
        if (curCapSum > totalRise * 1.06) {
          const ratio = clamp(0.18 / peak, 0.5, 0.85);
          caps[si] = Math.max(runs[si] * 0.02, caps[si] * ratio);
          if (si > 0) caps[si - 1] = Math.max(runs[si - 1] * 0.03, caps[si - 1] * 0.9);
          if (si < n - 2) caps[si + 1] = Math.max(runs[si + 1] * 0.03, caps[si + 1] * 0.9);
          tightened = true;
        }
      }
    }
    if (!tightened) break;
    projectCaps(0);
  }
}

/**
 * Redistributes main-segment elevation deltas so no single segment exceeds
 * `maxSegGrade * segRunM` while preserving exact `totalClimbM` at the summit.
 */
function balanceNodeElevations(
  rawDeltas: number[],
  segRunsM: number[],
  totalClimbM: number,
  maxSegGrade: number,
): number[] {
  const deltas = [...rawDeltas];
  const caps = segRunsM.map((run) => run * maxSegGrade);
  const sumCaps = caps.reduce((a, b) => a + b, 0);
  if (sumCaps <= totalClimbM) {
    // Fallback proportional split when total route climb approaches the cap.
    return segRunsM.map((run) => (run / Math.max(1, segRunsM.reduce((a, b) => a + b, 0))) * totalClimbM);
  }
  for (let iter = 0; iter < 12; iter++) {
    let excess = 0;
    for (let i = 0; i < deltas.length; i++) {
      if (deltas[i] > caps[i]) {
        excess += deltas[i] - caps[i];
        deltas[i] = caps[i];
      }
    }
    if (excess <= 1e-4) break;
    const headroom = deltas.map((d, i) => Math.max(0, caps[i] - d));
    const totalHeadroom = headroom.reduce((a, b) => a + b, 0);
    if (totalHeadroom <= 1e-4) break;
    for (let i = 0; i < deltas.length; i++) {
      deltas[i] += excess * (headroom[i] / totalHeadroom);
    }
  }
  return deltas;
}

/**
 * Picks 2-3 blind corner zones centered on the sharpest interior horizontal
 * curvature peaks of the actual segment polyline so blind-corner advisories,
 * surface ambushes, and passing bays match the real road geometry.
 */
function detectBlindCornerZones(
  points: Vec3[],
  rng: () => number,
): Array<{ sStart: number; sEnd: number }> {
  const n = points.length;
  const scores: Array<{ sNorm: number; score: number }> = [];
  for (let i = 2; i < n - 2; i++) {
    const sNorm = i / (n - 1);
    if (sNorm < 0.14 || sNorm > 0.84) continue;
    const ax = points[i].x - points[i - 2].x;
    const az = points[i].z - points[i - 2].z;
    const bx = points[i + 2].x - points[i].x;
    const bz = points[i + 2].z - points[i].z;
    const al = Math.max(1e-4, Math.hypot(ax, az));
    const bl = Math.max(1e-4, Math.hypot(bx, bz));
    const dot = clamp((ax * bx + az * bz) / (al * bl), -1, 1);
    const turnAngle = Math.acos(dot);
    scores.push({ sNorm, score: turnAngle });
  }
  scores.sort((a, b) => b.score - a.score);

  const desired = rng() < 0.45 ? 3 : 2;
  const picked: number[] = [];
  for (const cand of scores) {
    if (picked.length >= desired) break;
    if (picked.every((p) => Math.abs(p - cand.sNorm) >= 0.22)) {
      picked.push(cand.sNorm);
    }
  }
  if (picked.length === 0) picked.push(0.28, 0.68);
  picked.sort((a, b) => a - b);

  return picked.map((center) => {
    const half = 0.042 + rng() * 0.018;
    const sStart = Math.round(clamp(center - half, 0.1, 0.78) * 1000) / 1000;
    const sEnd = Math.round(clamp(center + half, sStart + 0.075, 0.86) * 1000) / 1000;
    return { sStart, sEnd };
  });
}

function mergeSurfaceBands(raw: SurfaceBand[]): SurfaceBand[] {
  const sorted = raw
    .map((b) => ({
      sStart: clamp01(b.sStart),
      sEnd: clamp01(b.sEnd),
      surface: b.surface,
    }))
    .filter((b) => b.sEnd - b.sStart >= 0.03)
    .sort((a, b) => a.sStart - b.sStart);
  if (sorted.length === 0) return [{ sStart: 0, sEnd: 1, surface: 'gravel' }];
  const out: SurfaceBand[] = [];
  for (const band of sorted) {
    const roundedStart = Math.round(band.sStart * 1000) / 1000;
    const roundedEnd = Math.round(band.sEnd * 1000) / 1000;
    if (roundedEnd <= roundedStart) continue;
    if (out.length > 0 && out[out.length - 1].surface === band.surface) {
      out[out.length - 1].sEnd = Math.max(out[out.length - 1].sEnd, roundedEnd);
    } else {
      out.push({ sStart: roundedStart, sEnd: roundedEnd, surface: band.surface });
    }
  }
  out[0].sStart = 0;
  for (let i = 1; i < out.length; i++) out[i].sStart = out[i - 1].sEnd;
  out[out.length - 1].sEnd = 1;
  return out.filter((b) => b.sEnd > b.sStart + 1e-4);
}

/**
 * Generates unique per-map-seed contiguous surface bands with unexpected
 * ambush patches (mud trenches, exposed rock, or blind-corner water fords)
 * anchored directly after blindCornerZones.
 */
function buildExtremeSurfaceProfile(
  arch: ExtremeRoadArchetype,
  surfaceSet: LevelSpec['route']['surfaceSet'],
  segIdx: number,
  isAlternateRoute: boolean,
  blindZones: ReadonlyArray<{ sStart: number; sEnd: number }>,
  rng: () => number,
): SurfaceBand[] {
  const isSnow = surfaceSet === 'snow' || surfaceSet === 'glacial' || surfaceSet === 'karakoram';
  const isWet = surfaceSet === 'monsoon' || surfaceSet === 'yungas' || surfaceSet === 'taiga';
  const isArid = surfaceSet === 'desert' || surfaceSet === 'shale';

  const baseChoices: SurfaceType[] =
    arch === 'permafrost-mud-bog'
      ? isSnow
        ? ['mud', 'rock', 'mud']
        : ['mud', 'mud', 'gravel']
      : arch === 'waterfall-cloud-cut'
        ? ['mud', 'rock', 'tarmac', 'gravel']
        : arch === 'technical-steps'
          ? ['rock', 'gravel', 'rock']
          : arch === 'window-tunnel-gorge'
            ? ['rock', 'gravel', 'rock']
            : isSnow
              ? ['rock', 'gravel', 'mud']
              : isWet
                ? ['mud', 'gravel', 'rock']
                : isArid
                  ? ['gravel', 'rock', 'tarmac']
                  : ['gravel', 'rock', 'mud'];

  // Start with 2-4 varied biome base bands spanning [0, 1].
  const splits = [0];
  const cutCount = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < cutCount; i++) {
    const target = (i + 1) / (cutCount + 1) + (rng() - 0.5) * 0.14;
    const prev = splits[splits.length - 1];
    splits.push(clamp(Math.round(target * 1000) / 1000, prev + 0.12, 0.88 - (cutCount - i - 1) * 0.1));
  }
  splits.push(1);

  const assignAt = (sNorm: number): SurfaceType => {
    for (let i = 0; i < splits.length - 1; i++) {
      if (sNorm >= splits[i] && sNorm < splits[i + 1]) {
        return baseChoices[(i + segIdx + Math.floor(rng() * 0)) % baseChoices.length];
      }
    }
    return baseChoices[baseChoices.length - 1];
  };

  // Seeded rotation of base bands so every map gets a genuinely distinct sequence.
  const baseBands: SurfaceBand[] = [];
  let prevBase: SurfaceType | null = null;
  for (let i = 0; i < splits.length - 1; i++) {
    let pick = baseChoices[Math.floor(rng() * baseChoices.length)];
    if (pick === prevBase && baseChoices.length > 1) {
      pick = baseChoices[(baseChoices.indexOf(pick) + 1) % baseChoices.length];
    }
    prevBase = pick;
    baseBands.push({ sStart: splits[i], sEnd: splits[i + 1], surface: pick });
  }
  void assignAt;

  // Determine ambush patches right after blind corners (never touching [0, 0.11] or [0.89, 1]).
  const ambushes: SurfaceBand[] = [];
  for (let bi = 0; bi < blindZones.length; bi++) {
    const bz = blindZones[bi];
    const start = Math.round(clamp(bz.sEnd - 0.01, 0.14, 0.78) * 1000) / 1000;
    const len =
      arch === 'permafrost-mud-bog'
        ? 0.085 + rng() * 0.055
        : arch === 'waterfall-cloud-cut'
          ? 0.065 + rng() * 0.045
          : 0.055 + rng() * 0.05;
    const end = Math.round(clamp(start + len, start + 0.05, 0.87) * 1000) / 1000;
    if (end - start < 0.048) continue;

    let surface: SurfaceType;
    if (!isAlternateRoute && arch === 'waterfall-cloud-cut' && bi === 0) {
      // Guaranteed surprise water_crossing ford immediately after a blind cloud bend.
      surface = 'water_crossing';
    } else if (!isAlternateRoute && arch === 'permafrost-mud-bog' && (segIdx === 0 || segIdx === 2 || segIdx === 4) && bi === 0) {
      surface = 'water_crossing';
    } else if (!isAlternateRoute && isWet && (segIdx === 1 || segIdx === 3) && rng() < 0.55) {
      surface = 'water_crossing';
    } else if (!isAlternateRoute && isSnow && segIdx === 0 && bi === 0 && rng() < 0.45) {
      surface = 'water_crossing';
    } else if (arch === 'permafrost-mud-bog') {
      surface = rng() < 0.62 ? 'mud' : 'rock';
    } else if (arch === 'technical-steps') {
      surface = rng() < 0.5 ? 'rock' : rng() < 0.75 ? 'mud' : 'water_crossing';
    } else if (arch === 'waterfall-cloud-cut') {
      surface = rng() < 0.6 ? 'mud' : 'water_crossing';
    } else if (arch === 'window-tunnel-gorge') {
      surface = rng() < 0.55 ? 'rock' : rng() < 0.85 ? 'mud' : 'water_crossing';
    } else if (arch === 'cliffhanger-shelf') {
      surface = rng() < 0.48 ? 'mud' : rng() < 0.82 ? 'rock' : 'water_crossing';
    } else {
      surface = rng() < 0.45 ? 'mud' : rng() < 0.8 ? 'rock' : 'water_crossing';
    }
    // Keep ridge bypass free of deep river fords so alternate route remains a dry high-shelf option (still muddy/rocky).
    if (isAlternateRoute && surface === 'water_crossing') {
      surface = rng() < 0.5 ? 'rock' : 'mud';
    }
    ambushes.push({ sStart: start, sEnd: end, surface });
  }

  // Stamp ambushes cleanly over baseBands.
  let result = [...baseBands];
  for (const amb of ambushes) {
    const next: SurfaceBand[] = [];
    for (const band of result) {
      if (band.sEnd <= amb.sStart || band.sStart >= amb.sEnd) {
        next.push(band);
      } else {
        if (band.sStart < amb.sStart) {
          next.push({ sStart: band.sStart, sEnd: amb.sStart, surface: band.surface });
        }
        next.push({ ...amb });
        if (band.sEnd > amb.sEnd) {
          next.push({ sStart: amb.sEnd, sEnd: band.sEnd, surface: band.surface });
        }
      }
    }
    result = next;
  }

  // Ensure every waterfall-cloud-cut ford is immediately followed by slick clay mud on climbs.
  if (arch === 'waterfall-cloud-cut' && !isAlternateRoute) {
    const expanded: SurfaceBand[] = [];
    for (let i = 0; i < result.length; i++) {
      const b = result[i];
      expanded.push(b);
      if (b.surface === 'water_crossing' && i + 1 < result.length && result[i + 1].surface !== 'mud') {
        const nextBand = result[i + 1];
        const mudLen = Math.min(nextBand.sEnd - nextBand.sStart, 0.09);
        if (mudLen >= 0.04) {
          const split = Math.round((nextBand.sStart + mudLen) * 1000) / 1000;
          expanded.push({ sStart: nextBand.sStart, sEnd: split, surface: 'mud' });
          result[i + 1] = { sStart: split, sEnd: nextBand.sEnd, surface: nextBand.surface };
        }
      }
    }
    result = expanded;
  }

  return mergeSurfaceBands(result);
}

/**
 * Generates dynamic width profiles with sudden mid-segment choke-point pinches
 * dipping straight to widthMinM (2.8-3.2 m), aligned with actual blind corners.
 */
function buildExtremeWidthProfile(
  arch: ExtremeRoadArchetype,
  widthMinM: number,
  widthMaxM: number,
  blindZones: ReadonlyArray<{ sStart: number; sEnd: number }>,
  rng: () => number,
): number[] {
  const count = 14;
  const profile: number[] = [];
  const pinchCenters = blindZones.map((z) => (z.sStart + z.sEnd) * 0.5);
  // Add one extra surprise narrow pinch away from the corner.
  pinchCenters.push(clamp(0.45 + (rng() - 0.5) * 0.25, 0.16, 0.84));
  const span = Math.max(0.05, widthMaxM - widthMinM);

  for (let i = 0; i < count; i++) {
    const s = i / (count - 1);
    let pinchStrength = 0;
    for (const c of pinchCenters) {
      const w = arch === 'window-tunnel-gorge' ? 0.075 : arch === 'cliffhanger-shelf' ? 0.11 : 0.085;
      pinchStrength = Math.max(pinchStrength, gauss(s, c, w));
    }
    const baseTight =
      arch === 'cliffhanger-shelf'
        ? 0.28 + rng() * 0.28
        : arch === 'window-tunnel-gorge'
          ? 0.35 + rng() * 0.38
          : arch === 'zigzag-hairpin'
            ? 0.42 + rng() * 0.36
            : 0.4 + rng() * 0.45;
    const raw =
      pinchStrength > 0.7
        ? widthMinM + rng() * Math.min(0.12, span * 0.25)
        : widthMinM + span * clamp(baseTight * (1 - 0.85 * pinchStrength), 0, 1);
    profile.push(Math.round(clamp(raw, widthMinM, widthMaxM) * 100) / 100);
  }
  // Guarantee every exp-* segment contains at least one tight pinch at widthMinM.
  const forcedIdx = Math.round(clamp(pinchCenters[0] ?? 0.5, 0.15, 0.85) * (count - 1));
  profile[forcedIdx] = Math.round(widthMinM * 100) / 100;
  return profile;
}

/**
 * Picks scarce, narrower passing bays (6.8-7.4 m, 22-28 m long) placed
 * unpredictably AWAY from blind corners so oncoming traffic forces cliffside backing.
 */
function buildExtremePassingBays(
  segmentId: string,
  arch: ExtremeRoadArchetype,
  widthMaxM: number,
  isAlternateRoute: boolean,
  segIdx: number,
  blindZones: ReadonlyArray<{ sStart: number; sEnd: number }>,
  rng: () => number,
): RoadSegment['passingBays'] {
  const twoBays =
    !isAlternateRoute &&
    (segIdx === 0 || segIdx === 2) &&
    (arch === 'permafrost-mud-bog' || widthMaxM >= 3.7) &&
    rng() < 0.7;
  const targetCount = twoBays ? 2 : 1;

  const isSafeFromCorners = (sNorm: number): boolean =>
    blindZones.every((z) => sNorm < z.sStart - 0.045 || sNorm > z.sEnd + 0.045);

  const chosen: number[] = [];
  for (let attempt = 0; attempt < 40 && chosen.length < targetCount; attempt++) {
    const cand = Math.round((0.15 + rng() * 0.7) * 100) / 100;
    if (!isSafeFromCorners(cand)) continue;
    if (chosen.some((p) => Math.abs(p - cand) < 0.28)) continue;
    chosen.push(cand);
  }
  // Deterministic safe fallback scanning midpoints between/outside blind corners.
  if (chosen.length === 0) {
    const fallbacks = [0.16, 0.5, 0.84, 0.36, 0.64];
    for (const fb of fallbacks) {
      if (isSafeFromCorners(fb)) {
        chosen.push(fb);
        break;
      }
    }
    if (chosen.length === 0) chosen.push(0.5);
  }
  chosen.sort((a, b) => a - b);

  return chosen.map((sNorm, bi) => ({
    id: `bay-${segmentId}-${bi}`,
    segmentId,
    sNorm,
    side: 'wall' as const,
    bayWidthM: Math.round((6.8 + rng() * 0.6) * 10) / 10,
    lengthM: 22 + Math.round(rng() * 6),
  }));
}

export function generateLevelRoadGraph(level: LevelSpec): RoadGraphSpec {
  if (level.route.useAuthoredRoute) return loadHimalayanRouteGraph();
  const r = level.route;
  const rng = seededRandom(r.seed);
  const phase = rng() * Math.PI * 2;
  const wigglePhase = rng() * Math.PI * 2;
  const spineZ = SPINE_Z_M * r.lengthScale;

  // Lateral spine: switchback sine with a depot/summit envelope so the
  // route starts and ends near x=0 (pads, origin, minimap stay sane).
  // Hardcore passes with higher switchbackCycles also add a third-harmonic
  // gorge twist so hairpins bite sharper without clipping the corridor.
  const twistScale = r.switchbackCycles >= 5 ? 0.18 : 0.0;
  const twistPhase = rng() * Math.PI * 2;
  const isExtraExp = level.id.startsWith('exp-');
  const arch = classifyRoadArchetype(level.id);

  // Separate decorrelated PRNG stream strictly for exp-* real-world geometry.
  const geoRng = isExtraExp ? seededRandom(r.seed ^ 0x5bd1e995) : rng;
  const warpFreq1 = 1.6 + geoRng() * 1.4;
  const warpAmp1 = 0.032 + geoRng() * 0.036;
  const warpPhase1 = geoRng() * Math.PI * 2;
  const skewPhase = geoRng() * Math.PI * 2;
  const sharpHarmonicPhase = geoRng() * Math.PI * 2;
  const kinkCount =
    arch === 'cliffhanger-shelf'
      ? 5 + Math.floor(geoRng() * 2)
      : arch === 'window-tunnel-gorge'
        ? 5 + Math.floor(geoRng() * 2)
        : 4 + Math.floor(geoRng() * 2);
  const kinks: LateralKink[] = isExtraExp
    ? Array.from({ length: kinkCount }, (_, ki) => ({
        center: 0.1 + ((ki + 0.25 + geoRng() * 0.5) / kinkCount) * 0.8,
        width: arch === 'window-tunnel-gorge' ? 0.032 + geoRng() * 0.022 : arch === 'cliffhanger-shelf' ? 0.055 + geoRng() * 0.035 : 0.042 + geoRng() * 0.032,
        amp:
          (geoRng() < 0.5 ? -1 : 1) *
          (arch === 'cliffhanger-shelf'
            ? 32 + geoRng() * 34
            : arch === 'window-tunnel-gorge'
              ? 38 + geoRng() * 36
              : arch === 'zigzag-hairpin'
                ? 28 + geoRng() * 34
                : 26 + geoRng() * 34),
        skew: (geoRng() - 0.5) * 0.75,
      }))
    : [];
  const gradeWaveCount = arch === 'technical-steps' ? 8 : arch === 'cliffhanger-shelf' ? 7 : 6;
  const gradeWaves: VerticalWave[] = isExtraExp
    ? Array.from({ length: gradeWaveCount }, (_, gi) => ({
        center: 0.08 + ((gi + 0.2 + geoRng() * 0.6) / gradeWaveCount) * 0.84,
        width: arch === 'technical-steps' ? 0.032 + geoRng() * 0.022 : 0.045 + geoRng() * 0.035,
        amp:
          arch === 'technical-steps'
            ? (gi % 2 === 0 ? 1 : -1) * (20 + geoRng() * 14)
            : arch === 'cliffhanger-shelf'
              ? (gi % 2 === 0 ? -1 : 1) * (18 + geoRng() * 16)
              : arch === 'waterfall-cloud-cut'
                ? (gi % 2 === 0 ? -1 : 1) * (14 + geoRng() * 14)
                : arch === 'permafrost-mud-bog'
                  ? (gi % 2 === 0 ? -1 : 1) * (12 + geoRng() * 12)
                  : (geoRng() < 0.45 ? -1 : 1) * (12 + geoRng() * 12),
      }))
    : [];

  const spineX = (t: number): number => {
    if (!isExtraExp) {
      const envelope = smoothstep(0, 0.07, t) * (1 - 0.6 * smoothstep(0.9, 1, t));
      const coreWave =
        Math.sin(t * Math.PI * 2 * r.switchbackCycles + phase) * r.lateralAmplitudeM * envelope;
      return (
        coreWave +
        Math.sin(t * Math.PI * 2 * r.switchbackCycles * 2.7 + wigglePhase) * r.wiggleAmplitudeM * envelope +
        Math.cos(t * Math.PI * 2 * (r.switchbackCycles * 0.5 + 1.2) + twistPhase) * (r.lateralAmplitudeM * twistScale) * envelope
      );
    }

    const envelope = smoothstep(0, 0.055, t) * (1 - 0.62 * smoothstep(0.91, 1, t));
    // Warped phase clusters hairpins tightly in ambush sectors instead of uniform sine spacing.
    const tWarp = clamp01(t + Math.sin(t * Math.PI * 2 * warpFreq1 + warpPhase1) * warpAmp1);
    const freqScale =
      arch === 'zigzag-hairpin'
        ? 1.42
        : arch === 'window-tunnel-gorge'
          ? 1.22
          : arch === 'cliffhanger-shelf'
            ? 0.92
            : arch === 'waterfall-cloud-cut'
              ? 1.12
              : arch === 'technical-steps'
                ? 1.08
                : 0.85;
    const theta = tWarp * Math.PI * 2 * r.switchbackCycles * freqScale + phase;
    let x = 0;

    if (arch === 'zigzag-hairpin') {
      // Sharpened asymmetric serpentine switchbacks (Zuluk 32 / Stelvio 48 / Nujiang 72 style).
      // Kept safely below control-point Nyquist frequency so curves stay sweeping & drivable without cusp spikes.
      const saw = Math.tanh(1.25 * Math.sin(theta)) / Math.tanh(1.25);
      const asym = -0.22 * Math.sin(theta * 2 + skewPhase);
      x = (saw * 0.92 + asym) * r.lateralAmplitudeM * 1.02;
      x += Math.sin(tWarp * Math.PI * 2 * r.switchbackCycles * 1.45 + wigglePhase) * (r.wiggleAmplitudeM * 0.65);
    } else if (arch === 'cliffhanger-shelf') {
      // Sweeping exposed ledge contour broken by sudden unpredictable overhang bulges & S-jogs.
      x =
        Math.sin(theta * 0.85) * r.lateralAmplitudeM * 0.88 +
        Math.sin(theta * 1.9 + skewPhase) * (r.lateralAmplitudeM * 0.24) +
        Math.cos(theta * 3.1 + sharpHarmonicPhase) * (r.wiggleAmplitudeM * 0.72);
    } else if (arch === 'window-tunnel-gorge') {
      // Tighter canyon wall-hugging zigzags punctuated by sharp slot-cut corners.
      const boxed = Math.tanh(1.5 * Math.sin(theta)) * 0.78;
      x =
        boxed * r.lateralAmplitudeM * 0.8 +
        Math.sin(theta * 2.2 + skewPhase) * (r.lateralAmplitudeM * 0.22) +
        Math.sin(tWarp * Math.PI * 2 * 5.6 + wigglePhase) * (r.wiggleAmplitudeM * 0.68);
    } else if (arch === 'technical-steps') {
      // Angular shelf traverse with abrupt corner kicks between rock ramp pitches.
      x =
        (Math.sin(theta) * 0.74 - 0.24 * Math.cos(theta * 2 + skewPhase)) *
        r.lateralAmplitudeM * 0.94;
      x += Math.sin(tWarp * Math.PI * 2 * 4.8 + wigglePhase) * (r.wiggleAmplitudeM * 0.85);
    } else if (arch === 'waterfall-cloud-cut') {
      // Long blind cloud arcs snapping into tight reversal exits toward fords.
      x =
        (Math.sin(theta) * 0.82 - 0.3 * Math.sin(theta * 2 + skewPhase)) * r.lateralAmplitudeM * 0.96 +
        Math.cos(tWarp * Math.PI * 2 * r.switchbackCycles * 1.7 + wigglePhase) * (r.wiggleAmplitudeM * 0.82);
    } else {
      // Permafrost mud bog: wide meandering valley bends interrupted by rocky doglegs.
      x =
        Math.sin(theta) * r.lateralAmplitudeM * 0.86 +
        Math.cos(theta * 1.6 + skewPhase) * (r.lateralAmplitudeM * 0.28) +
        Math.sin(tWarp * Math.PI * 2 * 4.5 + wigglePhase) * (r.wiggleAmplitudeM * 0.75);
    }

    for (const k of kinks) {
      const g = gauss(t, k.center, k.width);
      // Skewed asymmetric kink so entry and exit turn radii differ sharply.
      const asymFactor = 1 + k.skew * Math.tanh((t - k.center) / Math.max(0.01, k.width));
      x += g * asymFactor * k.amp;
    }
    return x * envelope;
  };

  const climbProfile = isExtraExp
    ? EXP_CLIMB_PROFILES[arch]
    : (SURFACE_CLIMB_PROFILES[r.surfaceSet] ?? NODE_CLIMB);
  const nodeElevM: number[] = climbProfile.map((c) => r.baseElevationM + c * r.totalClimbM);
  if (isExtraExp) {
    // Measure each main segment's true horizontal arc length (x, z) and balance
    // node elevations so every segment stays strictly climbable (<= 16.5% avg).
    const segRunsM: number[] = [];
    for (let si = 0; si < NODE_T.length - 1; si++) {
      let run = 0;
      const samples = 25;
      let prevX = NODE_T[si] === 0 ? 0 : spineX(NODE_T[si]);
      let prevZ = NODE_T[si] * spineZ;
      for (let i = 1; i <= samples; i++) {
        const t = lerp(NODE_T[si], NODE_T[si + 1], i / samples);
        const cx = spineX(t);
        const cz = t * spineZ;
        run += Math.hypot(cx - prevX, cz - prevZ);
        prevX = cx;
        prevZ = cz;
      }
      segRunsM.push(run);
    }
    const rawDeltas = segRunsM.map((_, si) => (climbProfile[si + 1] - climbProfile[si]) * r.totalClimbM);
    const balanced = balanceNodeElevations(rawDeltas, segRunsM, r.totalClimbM, 0.165);
    nodeElevM[0] = r.baseElevationM;
    for (let si = 0; si < balanced.length; si++) {
      nodeElevM[si + 1] = nodeElevM[si] + balanced[si];
    }
  }
  const climbAt = (t: number): number => {
    for (let i = 0; i < NODE_T.length - 1; i++) {
      if (t <= NODE_T[i + 1]) {
        const u = (t - NODE_T[i]) / (NODE_T[i + 1] - NODE_T[i]);
        // Linear between nodes: constant segment grade. (Smoothstep peaked
        // at 1.5x segment grade — 26% local grades trucks could not climb;
        // the Catmull-Rom sampler smooths node joins on its own.)
        return lerp(nodeElevM[i], nodeElevM[i + 1], u);
      }
    }
    return nodeElevM[nodeElevM.length - 1];
  };
  const spinePoint = (t: number): Vec3 => ({
    x: spineX(t),
    y: climbAt(t),
    z: t * spineZ,
  });

  const nodes: RoadNode[] = NODE_IDS.map((id, i) => {
    const pos = i === 0 ? { x: 0, y: r.baseElevationM, z: 0 } : spinePoint(NODE_T[i]);
    return {
      id,
      name: r.nodeNames[i],
      position: pos,
      kind: NODE_KINDS[i],
      elevationM: Math.round(pos.y),
    };
  });

  const surfaces = SURFACE_SETS[r.surfaceSet];
  const makeSegment = (
    index: number,
    id: string,
    fromIdx: number,
    toIdx: number,
    isAlternateRoute: boolean,
  ): RoadSegment => {
    const points: Vec3[] = [];
    const pointCount = isExtraExp ? 34 : 12;
    const altSwingBase = 240 + r.lateralAmplitudeM * 0.35 + (isExtraExp ? geoRng() * 90 : 0);
    const altHump = isExtraExp ? 20 + geoRng() * 18 : 26;
    const segStepAmp = isExtraExp
      ? arch === 'technical-steps'
        ? 22 + geoRng() * 14
        : arch === 'cliffhanger-shelf'
          ? 18 + geoRng() * 12
          : arch === 'waterfall-cloud-cut'
            ? 14 + geoRng() * 10
            : arch === 'permafrost-mud-bog'
              ? 11 + geoRng() * 8
              : 10 + geoRng() * 7
      : 0;
    const segWavePhase = isExtraExp ? geoRng() * Math.PI * 2 : phase;

    for (let i = 0; i < pointCount; i++) {
      const u = i / (pointCount - 1);
      const t = lerp(NODE_T[fromIdx], NODE_T[toIdx], u);
      const p = spinePoint(t);
      if (!isAlternateRoute) {
        if (!isExtraExp) {
          // Gentle local undulation (never a real descent on the climb).
          p.y += Math.sin(u * Math.PI * 2 + phase) * Math.min(2, r.totalClimbM * 0.003) * Math.sin(u * Math.PI);
        } else {
          // Real-world erratic vertical pacing: steep rock ramps, blind flats, and short unexpected dips.
          const edgeFade = smoothstep(0, 0.14, u) * (1 - smoothstep(0.86, 1, u));
          let yDelta = 0;
          if (arch === 'technical-steps') {
            // Staircase rock-ramp profile (Black Bear Pass "The Steps"): steep push -> flat shelf -> brief drop.
            const stair = Math.sin(u * Math.PI * 4) * 0.72 + Math.sin(u * Math.PI * 2 + segWavePhase) * 0.45;
            yDelta += stair * segStepAmp;
          } else if (arch === 'cliffhanger-shelf') {
            // Unpredictable blind humps & false-crest dips.
            yDelta +=
              (Math.sin(u * Math.PI * 3 + segWavePhase) * 0.75 +
                Math.cos(u * Math.PI * 5 + skewPhase) * 0.35) *
              segStepAmp;
          } else if (arch === 'zigzag-hairpin') {
            // Steep straights leveling slightly through hairpin turns.
            yDelta += Math.sin(u * Math.PI * 6 + phase) * segStepAmp * 0.65;
          } else if (arch === 'waterfall-cloud-cut') {
            // Blind crests pitching down slightly toward wet ambush dips.
            yDelta += Math.sin(u * Math.PI * 3 + segWavePhase) * segStepAmp * 0.85;
          } else if (arch === 'permafrost-mud-bog') {
            // Low flat mire basins separated by sudden steep rocky rises.
            yDelta += -Math.sin(u * Math.PI * 2) * segStepAmp * 0.75 + Math.cos(u * Math.PI * 4 + segWavePhase) * segStepAmp * 0.45;
          } else {
            // Window-tunnel gorge: flat blasted gallery benches + sharp ramps.
            yDelta += Math.sin(u * Math.PI * 4 + segWavePhase) * segStepAmp * 0.7;
          }
          for (const gw of gradeWaves) {
            yDelta += gauss(t, gw.center, gw.width) * gw.amp;
          }
          p.y += yDelta * edgeFade;
        }
      } else {
        // Alternate ridge loop swings west of the spine between junctions.
        const swing = Math.pow(Math.sin(u * Math.PI), 0.85);
        const jagged = isExtraExp
          ? (Math.sin(u * Math.PI * 3 + segWavePhase) * 42 + Math.cos(u * Math.PI * 5 + skewPhase) * 18) * swing
          : 0;
        p.x -= altSwingBase * swing + jagged;
        p.y += swing * altHump + (isExtraExp ? Math.sin(u * Math.PI * 4 + segWavePhase) * 6 * swing : 0);
      }
      points.push(p);
    }
    // Pin exact node endpoints so segments join seamlessly.
    points[0] = { ...nodes[fromIdx].position };
    points[pointCount - 1] = { ...nodes[toIdx].position };

    let blindCornerZones: RoadSegment['blindCornerZones'];
    let surfaceProfile: RoadSegment['surfaceProfile'];
    let widthProfile: number[];
    let passingBays: RoadSegment['passingBays'];

    if (!isExtraExp) {
      widthProfile = [];
      for (let i = 0; i < 10; i++) {
        const pinch = Math.sin((i / 9) * Math.PI); // sharper hairpin pinch at mid-segment apexes
        const w = lerp(r.widthMaxM, r.widthMinM, 0.48 + 0.50 * pinch) + (rng() - 0.5) * 0.16;
        widthProfile.push(Math.round(Math.min(r.widthMaxM, Math.max(r.widthMinM, w)) * 10) / 10);
      }
      const baySNorms = isAlternateRoute || index === 4 ? [0.42 + rng() * 0.1] : [0.3 + rng() * 0.08, 0.7 + rng() * 0.08];
      passingBays = baySNorms.map((sNorm, bi) => ({
        id: `bay-${id}-${bi}`,
        segmentId: id,
        sNorm: Math.round(sNorm * 100) / 100,
        side: 'wall' as const,
        bayWidthM: Math.round((7.6 + rng() * 0.7) * 10) / 10,
        lengthM: 30 + Math.round(rng() * 8),
      }));
      blindCornerZones = [
        { sStart: 0.22 + rng() * 0.06, sEnd: 0.32 + rng() * 0.06 },
        { sStart: 0.68 + rng() * 0.06, sEnd: 0.8 + rng() * 0.06 },
      ];
      surfaceProfile = surfaces[index].map((b) => ({ ...b }));
    } else {
      const segRng = seededRandom(r.seed ^ Math.imul(index + 17, 2246822519));
      blindCornerZones = detectBlindCornerZones(points, segRng);
      surfaceProfile = buildExtremeSurfaceProfile(arch, r.surfaceSet, index, isAlternateRoute, blindCornerZones, segRng);
      // Carve a subtle dip right into surprise water_crossing fords for realistic blind entry.
      for (const band of surfaceProfile) {
        if (band.surface === 'water_crossing') {
          const mid = (band.sStart + band.sEnd) * 0.5;
          const half = Math.max(0.03, (band.sEnd - band.sStart) * 0.6);
          for (let i = 1; i < pointCount - 1; i++) {
            const u = i / (pointCount - 1);
            points[i].y -= gauss(u, mid, half) * 1.4;
          }
        }
      }
      // Guarantee strictly climbable local grades (<= 19.0% on control polyline -> <= 22.8% after Catmull-Rom!).
      enforceClimbableSlope(points, 0.19);
      widthProfile = buildExtremeWidthProfile(arch, r.widthMinM, r.widthMaxM, blindCornerZones, segRng);
      passingBays = buildExtremePassingBays(id, arch, r.widthMaxM, isAlternateRoute, index, blindCornerZones, segRng);
    }

    let polyline = 0;
    for (let i = 1; i < points.length; i++) {
      polyline += Math.hypot(
        points[i].x - points[i - 1].x,
        points[i].y - points[i - 1].y,
        points[i].z - points[i - 1].z,
      );
    }
    const lengthM = Math.round(polyline * 1.03);
    return {
      id,
      fromNodeId: NODE_IDS[fromIdx],
      toNodeId: NODE_IDS[toIdx],
      name: r.segmentNames[index],
      isAlternateRoute,
      controlPoints: points,
      lengthM,
      widthMinM: r.widthMinM,
      widthMaxM: r.widthMaxM,
      widthProfile,
      surfaceProfile,
      cliffSide: r.cliffSides[index],
      passingBays,
      blindCornerZones,
      rockfallZoneIds:
        id === 'seg-main-02' ? ['rockfall-bypass-zone'] : id === 'seg-main-04' ? ['rockfall-deadend-zone'] : [],
      allowTraffic: true,
    };
  };

  const segments: RoadSegment[] = [
    makeSegment(0, 'seg-main-01', 0, 1, false),
    makeSegment(1, 'seg-main-02', 1, 2, false),
    makeSegment(2, 'seg-main-03', 2, 3, false),
    makeSegment(3, 'seg-main-04', 3, 4, false),
    makeSegment(4, 'seg-main-05', 4, 5, false),
    makeSegment(5, 'seg-alt-ridge', 1, 2, true),
  ];
  const totalMainLengthM = segments
    .filter((s) => !s.isAlternateRoute)
    .reduce((sum, s) => sum + s.lengthM, 0);

  return {
    schemaVersion: 1,
    routeId: `level-${level.id}`,
    name: `${level.name} — ${r.nodeNames[0]} to ${r.nodeNames[5]}`,
    region: 'himalayas',
    totalMainLengthM,
    nodes,
    segments,
  };
}
