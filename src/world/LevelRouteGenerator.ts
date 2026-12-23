import type {
  LevelSpec,
  RoadGraphSpec,
  RoadNode,
  RoadSegment,
  SurfaceType,
  Vec3,
} from '../schemas/index.ts';
import { classifyRoadArchetype } from './ExtremeMaps100.ts';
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
  const hairpinBoost = isExtraExp
    ? arch === 'zigzag-hairpin'
      ? 1.42
      : arch === 'window-tunnel-gorge'
        ? 0.82
        : 1.0
    : 1.0;
  const extraZigFreq = isExtraExp
    ? arch === 'zigzag-hairpin'
      ? 1.55
      : arch === 'cliffhanger-shelf'
        ? 1.22
        : 1.0
    : 1.0;
  const spineX = (t: number): number => {
    const envelope = smoothstep(0, 0.07, t) * (1 - 0.6 * smoothstep(0.9, 1, t));
    const coreWave =
      Math.sin(t * Math.PI * 2 * r.switchbackCycles * extraZigFreq + phase) *
      r.lateralAmplitudeM * hairpinBoost * envelope;
    const sharpHarmonic =
      isExtraExp && arch === 'zigzag-hairpin'
        ? Math.sin(t * Math.PI * 2 * r.switchbackCycles * extraZigFreq * 3 + phase) * (r.lateralAmplitudeM * 0.22) * envelope
        : 0;
    return (
      coreWave +
      sharpHarmonic +
      Math.sin(t * Math.PI * 2 * r.switchbackCycles * 2.7 + wigglePhase) * r.wiggleAmplitudeM * envelope +
      Math.cos(t * Math.PI * 2 * (r.switchbackCycles * 0.5 + 1.2) + twistPhase) * (r.lateralAmplitudeM * twistScale) * envelope
    );
  };
  const climbProfile =
    isExtraExp && arch === 'technical-steps'
      ? ([0, 0.09, 0.34, 0.44, 0.82, 1] as const)
      : isExtraExp && arch === 'permafrost-mud-bog'
        ? ([0, 0.1, 0.22, 0.46, 0.72, 1] as const)
        : (SURFACE_CLIMB_PROFILES[r.surfaceSet] ?? NODE_CLIMB);
  const climbAt = (t: number): number => {
    for (let i = 0; i < NODE_T.length - 1; i++) {
      if (t <= NODE_T[i + 1]) {
        const u = (t - NODE_T[i]) / (NODE_T[i + 1] - NODE_T[i]);
        // Linear between nodes: constant segment grade. (Smoothstep peaked
        // at 1.5x segment grade — 26% local grades trucks could not climb;
        // the Catmull-Rom sampler smooths node joins on its own.)
        return lerp(climbProfile[i], climbProfile[i + 1], u);
      }
    }
    return 1;
  };
  const spinePoint = (t: number): Vec3 => ({
    x: spineX(t),
    y: r.baseElevationM + climbAt(t) * r.totalClimbM,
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
    const pointCount = 12;
    for (let i = 0; i < pointCount; i++) {
      const u = i / (pointCount - 1);
      if (!isAlternateRoute) {
        const t = lerp(NODE_T[fromIdx], NODE_T[toIdx], u);
        const p = spinePoint(t);
        // Gentle local undulation (never a real descent on the climb).
        p.y += Math.sin(u * Math.PI * 2 + phase) * Math.min(2, r.totalClimbM * 0.003) * Math.sin(u * Math.PI);
        points.push(p);
      } else {
        // Alternate ridge loop swings west of the spine between junctions.
        const t = lerp(NODE_T[fromIdx], NODE_T[toIdx], u);
        const p = spinePoint(t);
        const swing = Math.pow(Math.sin(u * Math.PI), 0.85);
        p.x -= (240 + r.lateralAmplitudeM * 0.35) * swing;
        p.y += swing * 26; // ridge loop rides higher than the main shelf
        points.push(p);
      }
    }
    // Pin exact node endpoints so segments join seamlessly.
    points[0] = { ...nodes[fromIdx].position };
    points[pointCount - 1] = { ...nodes[toIdx].position };

    let polyline = 0;
    for (let i = 1; i < points.length; i++) {
      polyline += Math.hypot(
        points[i].x - points[i - 1].x,
        points[i].y - points[i - 1].y,
        points[i].z - points[i - 1].z,
      );
    }
    const lengthM = Math.round(polyline * 1.03);
    const widthProfile: number[] = [];
    for (let i = 0; i < 10; i++) {
      const pinch = Math.sin((i / 9) * Math.PI); // sharper hairpin pinch at mid-segment apexes
      const w = lerp(r.widthMaxM, r.widthMinM, 0.48 + 0.50 * pinch) + (rng() - 0.5) * 0.16;
      widthProfile.push(Math.round(Math.min(r.widthMaxM, Math.max(r.widthMinM, w)) * 10) / 10);
    }
    const baySNorms = isAlternateRoute || index === 4 ? [0.42 + rng() * 0.1] : [0.3 + rng() * 0.08, 0.7 + rng() * 0.08];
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
      surfaceProfile: surfaces[index].map((b) => ({ ...b })),
      cliffSide: r.cliffSides[index],
      passingBays: baySNorms.map((sNorm, bi) => ({
        id: `bay-${id}-${bi}`,
        segmentId: id,
        sNorm: Math.round(sNorm * 100) / 100,
        side: 'wall' as const,
        bayWidthM: Math.round((7.6 + rng() * 0.7) * 10) / 10,
        lengthM: 30 + Math.round(rng() * 8),
      })),
      blindCornerZones: [
        { sStart: 0.22 + rng() * 0.06, sEnd: 0.32 + rng() * 0.06 },
        { sStart: 0.68 + rng() * 0.06, sEnd: 0.8 + rng() * 0.06 },
      ],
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
