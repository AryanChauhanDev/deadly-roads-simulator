import {
  vec3Normalize,
  type CliffSide,
  type LevelTerrainParams,
  type RoadSample,
  type SurfaceType,
  type Vec3,
} from '../schemas/index.ts';
import type { RoadGraphSampler } from './RoadGraphSampler.ts';

export interface WaterCrossingSpec {
  id: string;
  segmentId: string;
  sStart: number;
  sEnd: number;
  centerSNorm: number;
  centerWorldPos: Vec3;
  tangent: Vec3;
  right: Vec3;
  widthM: number;
  lengthM: number;
  maxDepthM: number;
  waterSurfaceY: number;
}

export interface WaterQueryResult {
  inWater: boolean;
  depthM: number;
  waterSurfaceY: number;
  flowDir: Vec3;
}

export interface SurfaceQueryResult {
  height: number;
  isRoad: boolean;
  surface: SurfaceType;
  distToRoadEdgeM: number;
  roadY: number;
  cliffSide: CliffSide;
}

interface SpatialRoadEntry {
  segmentIdx: number;
  segmentId: string;
  segmentLengthM: number;
  sNorm: number;
  x: number;
  y: number;
  z: number;
  rightX: number;
  rightZ: number;
  halfWidth: number;
  offset: number;
  cliffSide: CliffSide;
  surface: SurfaceType;
  leftDropW: number;
  rightDropW: number;
  leftCutW: number;
  rightCutW: number;
}

interface TerminalPad {
  x: number;
  y: number;
  z: number;
  radiusM: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / span);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += (valueNoise2D(x * freq, z * freq) * 2 - 1) * amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return sum;
}

export function ridgeNoise2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, z * freq) * 2 - 1);
    sum += n * n * amp;
    freq *= 2.1;
    amp *= 0.5;
  }
  return sum;
}

/**
 * Continuous Himalayan massif heightfield carving the 2.8-4.5 m road shelf,
 * passing bays, switchback embankments, and alternate ridge loop directly into
 * the mountain slope with sheer 200-450 m cliff dropoffs and ZERO guardrails.
 */
export interface MountainHeightFieldOptions {
  /** Per-level terrain shaping (M8). Defaults reproduce the Himalayan field. */
  terrain?: LevelTerrainParams;
}

const DEFAULT_TERRAIN: LevelTerrainParams = {
  reliefScale: 1, gorgeDepthM: 315, massifRisePerM: 0.58, seedOffset: 17.43,
  snowlineAboveBaseM: 590, grasslineAboveBaseM: 420, cliffDropScale: 1, cutWallScale: 1,
};

export class MountainHeightField {
  private readonly cellSize = 24;
  private readonly grid = new Map<string, number[]>();
  private readonly entries: SpatialRoadEntry[] = [];
  private readonly segmentEntries: SpatialRoadEntry[][] = [];
  private readonly terminalPads: TerminalPad[] = [];
  private readonly waterCrossings: WaterCrossingSpec[] = [];
  private readonly corridorAnchors: Array<{ z: number; x: number; y: number }> = [];
  private readonly routeStart: Readonly<Vec3> | null;
  private readonly seedOffset: number;
  private readonly terrain: LevelTerrainParams;
  /** Alternate-ridge chasm band, derived from the graph (was Himalayan-hardcoded). */
  private readonly altBand: { zMin: number; zMax: number; minX: number } | null;
  private readonly fordBands: Array<{ segmentId: string; sStart: number; sEnd: number; depthM: number }> = [];

  constructor(roadGraph: RoadGraphSampler, options: MountainHeightFieldOptions = {}) {
    this.terrain = options.terrain ?? DEFAULT_TERRAIN;
    this.seedOffset = this.terrain.seedOffset;
    const graph = roadGraph.getGraph();
    const altSeg = graph.segments.find((seg) => seg.isAlternateRoute);
    if (altSeg) {
      const zs = altSeg.controlPoints.map((pt) => pt.z);
      this.altBand = {
        zMin: Math.min(...zs),
        zMax: Math.max(...zs),
        minX: Math.min(...altSeg.controlPoints.map((pt) => pt.x)),
      };
    } else {
      this.altBand = null;
    }
    for (const seg of graph.segments) {
      for (const band of seg.surfaceProfile) {
        if (band.surface === 'water_crossing') {
          this.fordBands.push({
            segmentId: seg.id, sStart: band.sStart, sEnd: band.sEnd,
            depthM: seg.id === 'seg-main-01' ? 0.45 : 0.49,
          });
        }
      }
    }

    for (const node of graph.nodes) {
      if (node.kind === 'terminal' || node.kind === 'village' || node.kind === 'summit') {
        this.terminalPads.push({
          x: node.position.x,
          y: node.position.y,
          z: node.position.z,
          radiusM: node.kind === 'village' ? 16 : 20,
        });
      }
    }

    // Build Z-sorted corridor elevation anchors from main spine segments
    const mainSegs = graph.segments.filter((s) => !s.isAlternateRoute);
    const incoming = new Set(mainSegs.map((segment) => segment.toNodeId));
    const opening = mainSegs.find((segment) => !incoming.has(segment.fromNodeId)) ?? mainSegs[0];
    this.routeStart = opening
      ? graph.nodes.find((node) => node.id === opening.fromNodeId)?.position ?? null
      : null;
    const rawAnchors: Array<{ z: number; x: number; y: number }> = [];
    for (const seg of mainSegs) {
      const samples = roadGraph.getAllSegmentSamples(seg.id);
      for (let i = 0; i < samples.length; i += 25) {
        const s = samples[i];
        rawAnchors.push({ z: s.worldPos.z, x: s.worldPos.x, y: s.worldPos.y });
      }
      const last = samples[samples.length - 1];
      rawAnchors.push({ z: last.worldPos.z, x: last.worldPos.x, y: last.worldPos.y });
    }
    rawAnchors.sort((a, b) => a.z - b.z);
    // Bucket into uniform Z slices (averaging switchback legs at the same Z)
    // and smooth longitudinally so switchbacks never make corridorStateAtZ(z)
    // saw-tooth 80–150 m vertically across 4 m of Z.
    const bucketed: Array<{ z: number; x: number; y: number }> = [];
    if (rawAnchors.length > 0) {
      const zStep = 40;
      const zMin = Math.floor(rawAnchors[0].z / zStep) * zStep;
      const zMax = Math.ceil(rawAnchors[rawAnchors.length - 1].z / zStep) * zStep;
      const bins = new Map<number, { sx: number; sy: number; n: number }>();
      for (const a of rawAnchors) {
        const key = Math.round((a.z - zMin) / zStep);
        const b = bins.get(key) ?? { sx: 0, sy: 0, n: 0 };
        b.sx += a.x;
        b.sy += a.y;
        b.n++;
        bins.set(key, b);
      }
      const numBins = Math.max(1, Math.round((zMax - zMin) / zStep) + 1);
      for (let i = 0; i < numBins; i++) {
        const b = bins.get(i);
        if (b) {
          bucketed.push({ z: zMin + i * zStep, x: b.sx / b.n, y: b.sy / b.n });
        }
      }
      // Smooth X and Y with a ±2-bin (~80 m) Hann kernel to eliminate switchback cliffs.
      for (let i = 0; i < bucketed.length; i++) {
        let wx = 0;
        let wy = 0;
        let ws = 0;
        for (let j = i - 3; j <= i + 3; j++) {
          if (j < 0 || j >= bucketed.length) continue;
          const dz = Math.abs(bucketed[j].z - bucketed[i].z);
          if (dz > 140) continue;
          const w = 0.5 + 0.5 * Math.cos((dz / 140) * Math.PI);
          wx += bucketed[j].x * w;
          wy += bucketed[j].y * w;
          ws += w;
        }
        this.corridorAnchors.push({
          z: bucketed[i].z,
          x: ws > 0 ? wx / ws : bucketed[i].x,
          y: ws > 0 ? wy / ws : bucketed[i].y,
        });
      }
    }

    // Index all segments into spatial hash and detect water crossings
    for (let segIdx = 0; segIdx < graph.segments.length; segIdx++) {
      const seg = graph.segments[segIdx];
      const samples = roadGraph.getAllSegmentSamples(seg.id);
      const segBucket: SpatialRoadEntry[] = [];
      this.segmentEntries.push(segBucket);

      for (const band of seg.surfaceProfile) {
        if (band.surface === 'water_crossing') {
          const centerS = (band.sStart + band.sEnd) * 0.5;
          const centerSample = roadGraph.sampleSegment(seg.id, centerS);
          const maxDepthM = seg.id === 'seg-main-01' ? 0.45 : 0.49;
          this.waterCrossings.push({
            id: `ford-${seg.id}`,
            segmentId: seg.id,
            sStart: band.sStart,
            sEnd: band.sEnd,
            centerSNorm: centerS,
            centerWorldPos: { ...centerSample.worldPos },
            tangent: { ...centerSample.tangent },
            right: { ...centerSample.right },
            widthM: centerSample.widthM + 3.0,
            lengthM: (band.sEnd - band.sStart) * seg.lengthM,
            maxDepthM,
            waterSurfaceY: centerSample.worldPos.y - 0.04,
          });
        }
      }

      for (let i = 0; i < samples.length; i++) {
        const s: RoadSample = samples[i];
        const fordDip = this.computeFordBedDip(seg.id, s.sNorm);
        const entry: SpatialRoadEntry = {
          segmentIdx: segIdx,
          segmentId: seg.id,
          segmentLengthM: seg.lengthM,
          sNorm: s.sNorm,
          x: s.worldPos.x,
          y: s.worldPos.y - fordDip,
          z: s.worldPos.z,
          rightX: s.right.x,
          rightZ: s.right.z,
          halfWidth: s.widthM * 0.5,
          offset: s.shelfOffsetM ?? 0,
          cliffSide: s.cliffSide,
          surface: s.surface,
          leftDropW: s.cliffSide === 'left' || s.cliffSide === 'both' ? 1 : 0,
          rightDropW: s.cliffSide === 'right' || s.cliffSide === 'both' ? 1 : 0,
          leftCutW: s.cliffSide === 'right' ? 1 : 0,
          rightCutW: s.cliffSide === 'left' ? 1 : 0,
        };
        const globalIdx = this.entries.length;
        this.entries.push(entry);
        segBucket.push(entry);

        const key = this.cellKey(
          Math.floor(entry.x / this.cellSize),
          Math.floor(entry.z / this.cellSize),
        );
        let cell = this.grid.get(key);
        if (!cell) {
          cell = [];
          this.grid.set(key, cell);
        }
        cell.push(globalIdx);
      }

      // Smooth longitudinal cliffSide weights over ±38 m along the segment so
      // staging-pad/cliff transitions never teleport 130–180 m vertically in 4 m
      // (while preserving crisp sheer cliff drops on cliff stretches).
      if (segBucket.length > 1) {
        const arc: number[] = [0];
        for (let i = 1; i < segBucket.length; i++) {
          const prev = segBucket[i - 1];
          const cur = segBucket[i];
          arc.push(arc[i - 1] + Math.hypot(cur.x - prev.x, cur.z - prev.z));
        }
        const halfWin = 38;
        const rawLD = segBucket.map((e) => e.leftDropW);
        const rawRD = segBucket.map((e) => e.rightDropW);
        const rawLC = segBucket.map((e) => e.leftCutW);
        const rawRC = segBucket.map((e) => e.rightCutW);
        for (let i = 0; i < segBucket.length; i++) {
          let wSum = 0;
          let ld = 0;
          let rd = 0;
          let lc = 0;
          let rc = 0;
          const ai = arc[i];
          for (let j = i; j >= 0 && ai - arc[j] <= halfWin; j--) {
            const w = 0.5 + 0.5 * Math.cos(((ai - arc[j]) / halfWin) * Math.PI);
            wSum += w;
            ld += rawLD[j] * w;
            rd += rawRD[j] * w;
            lc += rawLC[j] * w;
            rc += rawRC[j] * w;
          }
          for (let j = i + 1; j < segBucket.length && arc[j] - ai <= halfWin; j++) {
            const w = 0.5 + 0.5 * Math.cos(((arc[j] - ai) / halfWin) * Math.PI);
            wSum += w;
            ld += rawLD[j] * w;
            rd += rawRD[j] * w;
            lc += rawLC[j] * w;
            rc += rawRC[j] * w;
          }
          if (wSum > 0) {
            segBucket[i].leftDropW = ld / wSum;
            segBucket[i].rightDropW = rd / wSum;
            segBucket[i].leftCutW = lc / wSum;
            segBucket[i].rightCutW = rc / wSum;
          }
        }
      }
    }
  }

  public getRouteStart(): Readonly<Vec3> | null {
    return this.routeStart;
  }

  public getWaterCrossings(): readonly WaterCrossingSpec[] {
    return this.waterCrossings;
  }

  public getWaterCrossingAt(worldPos: Vec3): WaterQueryResult {
    for (const ford of this.waterCrossings) {
      const dx = worldPos.x - ford.centerWorldPos.x;
      const dz = worldPos.z - ford.centerWorldPos.z;
      const alongDist = Math.abs(dx * ford.tangent.x + dz * ford.tangent.z);
      const halfLen = ford.lengthM * 0.5;
      if (alongDist > halfLen) continue;

      const latDist = Math.abs(dx * ford.right.x + dz * ford.right.z);
      if (latDist > ford.widthM * 0.75) continue;

      const tAlong = alongDist / Math.max(1, halfLen);
      const profile = Math.cos(tAlong * Math.PI * 0.5);
      const depthM = ford.maxDepthM * (0.72 + 0.28 * profile * profile);
      const flowDir = vec3Normalize({ x: ford.right.x, y: 0, z: ford.right.z });

      return {
        inWater: depthM > 0.05,
        depthM: clamp(depthM, 0.35, 0.55),
        waterSurfaceY: ford.waterSurfaceY,
        flowDir,
      };
    }

    return {
      inWater: false,
      depthM: 0,
      waterSurfaceY: 0,
      flowDir: { x: 1, y: 0, z: 0 },
    };
  }

  public corridorStateAtZ(z: number): { x: number; y: number } {
    const anchors = this.corridorAnchors;
    if (anchors.length === 0) return { x: 0, y: this.routeStart?.y ?? 2840 };
    if (z <= anchors[0].z) {
      const slope = -Math.max(0, anchors[0].z - z) * 0.04;
      return { x: anchors[0].x, y: anchors[0].y + slope };
    }
    const last = anchors[anchors.length - 1];
    if (z >= last.z) {
      const climb = Math.min(180, (z - last.z) * 0.06);
      return { x: last.x, y: last.y + climb };
    }

    let lo = 0;
    let hi = anchors.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (anchors[mid].z <= z) lo = mid;
      else hi = mid;
    }
    const a = anchors[lo];
    const b = anchors[hi];
    const t = clamp01((z - a.z) / Math.max(1e-4, b.z - a.z));
    return {
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
    };
  }

  /**
   * Macro Himalayan massif & gorge heightfield anchored to the route elevation along Z.
   * Ensures 200-450 m natural valleys beside outer cliff edges and towering peaks on the massif side.
   */
  public macroMountainHeight(x: number, z: number): number {
    const { x: corX, y: corY } = this.corridorStateAtZ(z);
    const n1 = fbm2D(x * 0.0042 + this.seedOffset, z * 0.0042 + this.seedOffset, 4);
    const ridges = ridgeNoise2D(x * 0.0031 + this.seedOffset * 0.6, z * 0.0031, 4);
    const detail = fbm2D(x * 0.014 + 3.1, z * 0.014 + 7.2, 3) * 14;

    // East canyon gorge axis runs ~290 m east of corridor centerline
    const eastGorgeX = corX + 295 + Math.sin(z * 0.0019 + 0.8) * 65;
    const gorgeFloorY = corY - this.terrain.gorgeDepthM + n1 * 24 * this.terrain.reliefScale;

    if (x >= eastGorgeX) {
      // Opposite side of the Himalayan valley rises into huge snow-dusted peaks
      const dx = x - eastGorgeX;
      const climb = (Math.pow(dx / 230, 1.32) * 195 + ridges * smoothstep(45, 440, dx) * 320) * this.terrain.reliefScale;
      return gorgeFloorY + climb + n1 * 34 + detail;
    }

    // Main west mountain massif rising steeply for x < corX - 100
    const massifDist = Math.max(0, corX - 45 - x);
    const massifBase = corY + 42 * this.terrain.reliefScale + massifDist * this.terrain.massifRisePerM + ridges * (85 + smoothstep(0, 360, massifDist) * 290) * this.terrain.reliefScale;

    // Smoothly drop from massif across corridor into deep east gorge
    const towardGorge = smoothstep(corX - 55, eastGorgeX, x);
    const baseTerrainY = lerp(massifBase, gorgeFloorY, towardGorge) + n1 * 28 + detail;

    // West valley around the alternate ridge loop drops into a deep
    // secondary chasm. Band extents derive from the level's own graph
    // (Himalayan: z 1170..2090, alt minX -118 -> thresholds -125/-320).
    // Blend smoothly across BOTH X and Z edges so there are never sheer
    // vertical cliff discontinuities between the alt band and main terrain.
    const alt = this.altBand;
    const inAltBand = alt
      ? smoothstep(alt.zMin - 40, alt.zMin + 170, z) * (1 - smoothstep(alt.zMax - 190, alt.zMax + 40, z))
      : 0;
    let outY = baseTerrainY;
    if (alt && inAltBand > 0.001) {
      const westEdge = alt.minX - 7;
      if (x < westEdge + 45) {
        const westChasmX = alt.minX - 202 + Math.sin(z * 0.0035) * 30;
        const westFloorY = corY - this.terrain.gorgeDepthM * 0.87 + n1 * 20;
        let westY: number;
        if (x <= westChasmX) {
          const dx = westChasmX - x;
          const farClimb = (Math.pow(dx / 240, 1.28) * 210 + ridges * smoothstep(40, 380, dx) * 290) * this.terrain.reliefScale;
          westY = westFloorY + farClimb + detail;
        } else {
          const chasmDropT = smoothstep(westEdge, westChasmX, x);
          westY = lerp(corY - 25, westFloorY, chasmDropT) + n1 * 22 + detail;
        }
        const westMask = (1 - smoothstep(westEdge - 35, westEdge + 45, x)) * inAltBand;
        outY = lerp(outY, westY, westMask);
      }

      // Central rocky mountain ridge separating seg-main-02 and seg-alt-ridge
      const spurStart = alt.minX + 38;
      const spurEnd = alt.minX + 263;
      if (x > spurStart && x < spurEnd) {
        const spurProfile = Math.sin(clamp01((x - spurStart) / 225) * Math.PI);
        const spurBlend =
          smoothstep(spurStart, spurStart + 55, x) *
          (1 - smoothstep(spurEnd - 55, spurEnd, x)) *
          inAltBand;
        const spurY = corY + 45 * this.terrain.reliefScale + spurProfile * (85 + ridges * 75) * this.terrain.reliefScale + n1 * 18 + detail;
        outY = lerp(outY, spurY, spurBlend);
      }
    }

    return outY;
  }

  public sampleGroundHeight(x: number, z: number): number {
    return this.sampleSurfaceInfo(x, z).height;
  }

  /** Index of the nearest road entry on a segment other than the two given, or -1. */
  private nearestOtherSegment(x: number, z: number, skipA: number, skipB: number): number {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    let best = -1;
    let bestSq = Infinity;
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        for (const idx of this.grid.get(this.cellKey(cx + dx, cz + dz)) ?? []) {
          const e = this.entries[idx];
          if (e.segmentIdx === skipA || e.segmentIdx === skipB) continue;
          const dSq = (x - e.x) ** 2 + (z - e.z) ** 2;
          if (dSq < bestSq) {
            bestSq = dSq;
            best = idx;
          }
        }
      }
    }
    return best;
  }

  public sampleSurfaceInfo(x: number, z: number): SurfaceQueryResult {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);

    let bestAIdx = -1;
    let bestADistSq = Infinity;
    let bestBIdx = -1;
    let bestBDistSq = Infinity;

    // 7x7 spatial cell lookup (>= 72 m search radius)
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        const bucket = this.grid.get(this.cellKey(cx + dx, cz + dz));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          const e = this.entries[idx];
          const ddx = x - e.x;
          const ddz = z - e.z;
          const dSq = ddx * ddx + ddz * ddz;
          if (dSq < bestADistSq) {
            if (bestAIdx !== -1) {
              const prevA = this.entries[bestAIdx];
              const sameLeg =
                prevA.segmentIdx === e.segmentIdx &&
                Math.abs(prevA.sNorm - e.sNorm) * prevA.segmentLengthM < 75;
              if (!sameLeg && bestADistSq < bestBDistSq) {
                bestBDistSq = bestADistSq;
                bestBIdx = bestAIdx;
              }
            }
            bestADistSq = dSq;
            bestAIdx = idx;
          } else if (dSq < bestBDistSq && bestAIdx !== -1) {
            const curA = this.entries[bestAIdx];
            const sameLeg =
              curA.segmentIdx === e.segmentIdx &&
              Math.abs(curA.sNorm - e.sNorm) * curA.segmentLengthM < 75;
            if (!sameLeg) {
              bestBDistSq = dSq;
              bestBIdx = idx;
            }
          }
        }
      }
    }

    const searchRadius = 68;
    if (bestAIdx === -1 || bestADistSq > searchRadius * searchRadius) {
      const macroY = this.macroMountainHeight(x, z);
      return {
        height: macroY,
        isRoad: false,
        surface: 'rock',
        distToRoadEdgeM: 999,
        roadY: macroY,
        cliffSide: 'none',
      };
    }

    const refA = this.refineNearestOnSegment(bestAIdx, x, z);
    const shoulderHalfA = refA.halfWidth + 0.45;
    const distToRoadEdgeA = refA.dist - refA.halfWidth;

    if (refA.dist <= shoulderHalfA) {
      return {
        height: refA.y,
        isRoad: true,
        surface: refA.surface,
        distToRoadEdgeM: distToRoadEdgeA,
        roadY: refA.y,
        cliffSide: refA.cliffSide,
      };
    }

    // Check secondary cluster (switchback leg, junction merge, or nearby parallel segment)
    // The nearest candidate can change as buckets are traversed.
    if (bestBIdx !== -1 && this.entries[bestAIdx].segmentIdx === this.entries[bestBIdx].segmentIdx &&
      Math.abs(this.entries[bestAIdx].sNorm - this.entries[bestBIdx].sNorm) * this.entries[bestAIdx].segmentLengthM < 75) {
      bestBIdx = -1;
    }

    const beyondEdge = refA.dist - shoulderHalfA;
    const microRock = fbm2D(x * 0.055 + this.seedOffset, z * 0.055, 3);
    const macroY = this.macroMountainHeight(x, z);

    // Terminal / village flat staging pads (Baltal Depot, Chorten Tea-House, Summit Village)
    let padBlend = 0;
    let padY = refA.y;
    for (const pad of this.terminalPads) {
      const pd = Math.hypot(x - pad.x, z - pad.z);
      const outerR = pad.radiusM * 1.85;
      if (pd < outerR) {
        const b = 1 - smoothstep(pad.radiusM * 0.45, outerR, pd);
        if (b > padBlend) {
          padBlend = b;
          padY = pad.y;
        }
      }
    }

    const evalShelfHeight = (ref: typeof refA, beyond: number): number => {
      const signedLat = (x - ref.cx) * ref.rightX + (z - ref.cz) * ref.rightZ;
      const flatY = ref.y + microRock * 1.4;
      // Sheer Himalayan cliff dropoff directly off the road edge (ZERO barriers/ledges)
      const dropY = ref.y - 0.35 - Math.pow(beyond, 1.38) * 1.45 * this.terrain.cliffDropScale + microRock * 2.2 * smoothstep(0, 4, beyond);
      // Steep cut Himalayan rock wall rising sharply on inner side
      const cutY = ref.y + 0.28 + Math.pow(beyond, 1.18) * 1.12 * this.terrain.cutWallScale + microRock * 3.4;

      const leftFlatW = clamp01(1 - ref.leftDropW - ref.leftCutW);
      const rightFlatW = clamp01(1 - ref.rightDropW - ref.rightCutW);
      const leftY = flatY * leftFlatW + cutY * ref.leftCutW + dropY * ref.leftDropW;
      const rightY = flatY * rightFlatW + cutY * ref.rightCutW + dropY * ref.rightDropW;
      let shelfY = lerp(leftY, rightY, smoothstep(-4, 4, signedLat));

      if (padBlend > 0.001) {
        shelfY = lerp(shelfY, padY + microRock * 0.25, padBlend);
      }
      return lerp(shelfY, macroY, smoothstep(16, searchRadius, beyond));
    };

    const heightA = evalShelfHeight(refA, beyondEdge);

    if (bestBIdx !== -1 && bestBDistSq < searchRadius * searchRadius) {
      const refB = this.refineNearestOnSegment(bestBIdx, x, z);
      const shoulderHalfB = refB.halfWidth + 0.45;
      if (refB.dist <= shoulderHalfB) {
        return {
          height: refB.y,
          isRoad: true,
          surface: refB.surface,
          distToRoadEdgeM: refB.dist - refB.halfWidth,
          roadY: refB.y,
          cliffSide: refB.cliffSide,
        };
      }

      const entryA = this.entries[bestAIdx];
      const entryB = this.entries[bestBIdx];
      const isSwitchbackEmbankment = entryA.segmentIdx === entryB.segmentIdx;
      const isJunctionMerge = Math.abs(refA.y - refB.y) < 5 && refA.dist < 30 && refB.dist < 30;
      const beyondA = Math.max(0.01, beyondEdge);
      const beyondB = Math.max(0.01, refB.dist - shoulderHalfB);

      // Symmetric, C1-continuous blend between two nearby road segments:
      // inverse-distance weights multiplied by radial fade to zero at searchRadius
      // guarantee BOTH exact symmetry on the Voronoi bisector (dA == dB) AND zero
      // jump when bestB enters/leaves searchRadius.
      const heightB = evalShelfHeight(refB, beyondB);
      const fadeA = 1 - smoothstep(searchRadius * 0.55, searchRadius, refA.dist);
      const fadeB = 1 - smoothstep(searchRadius * 0.55, searchRadius, refB.dist);
      const wA = fadeA / Math.pow(beyondA + 0.5, 2);
      const wB = fadeB / Math.pow(beyondB + 0.5, 2);
      let wSum = wA + wB;
      let weighted = (heightA - macroY) * wA + (heightB - macroY) * wB;

      // Forks have three roads. Blending only the nearest two made the ground jump
      // ~100 m where the third road took the second one's place.
      const cIdx = entryA.segmentIdx === entryB.segmentIdx
        ? -1
        : this.nearestOtherSegment(x, z, entryA.segmentIdx, entryB.segmentIdx);
      if (cIdx !== -1) {
        const refC = this.refineNearestOnSegment(cIdx, x, z);
        const shoulderHalfC = refC.halfWidth + 0.45;
        if (refC.dist <= shoulderHalfC) {
          return {
            height: refC.y,
            isRoad: true,
            surface: refC.surface,
            distToRoadEdgeM: refC.dist - refC.halfWidth,
            roadY: refC.y,
            cliffSide: refC.cliffSide,
          };
        }
        const beyondC = Math.max(0.01, refC.dist - shoulderHalfC);
        const wC = (1 - smoothstep(searchRadius * 0.55, searchRadius, refC.dist)) / Math.pow(beyondC + 0.5, 2);
        wSum += wC;
        weighted += (evalShelfHeight(refC, beyondC) - macroY) * wC;
      }
      const blended = wSum > 1e-6 ? macroY + weighted / wSum : macroY;

      if (isSwitchbackEmbankment || isJunctionMerge) {
        if (beyondA < 52 && beyondB < 52) {
          const t = beyondA / (beyondA + beyondB);
          const smoothT = t * t * (3 - 2 * t);
          const midY = lerp(refA.y, refB.y, smoothT);
          const bankNoise = fbm2D(x * 0.065 + this.seedOffset, z * 0.065, 3) * 2.2 * Math.sin(smoothT * Math.PI);
          const wallDrop = smoothstep(0, 5, Math.min(beyondA, beyondB));
          const embY = midY + bankNoise * wallDrop;
          const edgeFade = 1 - smoothstep(32, 52, Math.max(beyondA, beyondB));
          const arcSep = Math.abs(entryA.sNorm - entryB.sNorm) * entryA.segmentLengthM;
          const arcFade = isSwitchbackEmbankment ? smoothstep(75, 110, arcSep) : 1;
          const junctionFade = isJunctionMerge
            ? (1 - smoothstep(6, 14, Math.max(refA.dist, refB.dist))) *
              (1 - smoothstep(3, 5, Math.abs(refA.y - refB.y)))
            : 1;
          const embFade = edgeFade * arcFade * junctionFade * fadeA * fadeB;
          return {
            height: lerp(blended, embY, embFade),
            isRoad: false,
            surface: 'rock',
            distToRoadEdgeM: Math.min(distToRoadEdgeA, refB.dist - refB.halfWidth),
            roadY: refA.y,
            cliffSide: refA.cliffSide,
          };
        }
      }

      return {
        height: blended,
        isRoad: false,
        surface: beyondEdge < 2.2 ? refA.surface : 'rock',
        distToRoadEdgeM: distToRoadEdgeA,
        roadY: refA.y,
        cliffSide: refA.cliffSide,
      };
    }

    return {
      height: heightA,
      isRoad: false,
      surface: beyondEdge < 2.2 ? refA.surface : 'rock',
      distToRoadEdgeM: distToRoadEdgeA,
      roadY: refA.y,
      cliffSide: refA.cliffSide,
    };
  }

  private computeFordBedDip(segmentId: string, sNorm: number): number {
    for (const band of this.fordBands) {
      if (band.segmentId !== segmentId) continue;
      if (sNorm < band.sStart || sNorm > band.sEnd) continue;
      const u = (sNorm - band.sStart) / Math.max(1e-6, band.sEnd - band.sStart);
      return band.depthM * Math.sin(u * Math.PI);
    }
    return 0;
  }

  private refineNearestOnSegment(
    globalIdx: number,
    x: number,
    z: number,
  ): {
    cx: number;
    cz: number;
    y: number;
    dist: number;
    halfWidth: number;
    rightX: number;
    rightZ: number;
    cliffSide: CliffSide;
    surface: SurfaceType;
    leftDropW: number;
    rightDropW: number;
    leftCutW: number;
    rightCutW: number;
  } {
    const center = this.entries[globalIdx];
    const segList = this.segmentEntries[center.segmentIdx];
    // Find local index within segmentEntries
    let localIdx = Math.round(center.sNorm * (segList.length - 1));
    localIdx = clamp(localIdx, 0, segList.length - 1);

    let bestDistSq = Infinity;
    let bestX = center.x;
    let bestZ = center.z;
    let bestY = center.y;
    let bestHalfW = center.halfWidth;
    let bestRightX = center.rightX;
    let bestRightZ = center.rightZ;
    let bestCliff = center.cliffSide;
    let bestSurface = center.surface;
    let bestLD = center.leftDropW;
    let bestRD = center.rightDropW;
    let bestLC = center.leftCutW;
    let bestRC = center.rightCutW;

    const start = Math.max(0, localIdx - 3);
    const end = Math.min(segList.length - 2, localIdx + 2);

    for (let i = start; i <= end; i++) {
      const a = segList[i];
      const b = segList[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      if (lenSq < 1e-6) continue;

      const t = clamp01(((x - a.x) * abx + (z - a.z) * abz) / lenSq);
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const dx = x - px;
      const dz = z - pz;
      const dSq = dx * dx + dz * dz;

      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestX = px;
        bestZ = pz;
        bestY = lerp(a.y, b.y, t);
        bestHalfW = lerp(a.halfWidth, b.halfWidth, t)
          + Math.sign(dx*a.rightX + dz*a.rightZ) * lerp(a.offset, b.offset, t);
        const rx = lerp(a.rightX, b.rightX, t);
        const rz = lerp(a.rightZ, b.rightZ, t);
        const rLen = Math.hypot(rx, rz) || 1;
        bestRightX = rx / rLen;
        bestRightZ = rz / rLen;
        bestCliff = t < 0.5 ? a.cliffSide : b.cliffSide;
        bestSurface = t < 0.5 ? a.surface : b.surface;
        bestLD = lerp(a.leftDropW, b.leftDropW, t);
        bestRD = lerp(a.rightDropW, b.rightDropW, t);
        bestLC = lerp(a.leftCutW, b.leftCutW, t);
        bestRC = lerp(a.rightCutW, b.rightCutW, t);
      }
    }

    return {
      cx: bestX,
      cz: bestZ,
      y: bestY,
      dist: Math.sqrt(bestDistSq),
      halfWidth: bestHalfW,
      rightX: bestRightX,
      rightZ: bestRightZ,
      cliffSide: bestCliff,
      surface: bestSurface,
      leftDropW: bestLD,
      rightDropW: bestRD,
      leftCutW: bestLC,
      rightCutW: bestRC,
    };
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }
}
