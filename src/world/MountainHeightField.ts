import {
  vec3Normalize,
  type CliffSide,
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
  roadCenterDistanceM?: number;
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
export class MountainHeightField {
  private readonly cellSize = 24;
  private readonly grid = new Map<string, number[]>();
  private readonly entries: SpatialRoadEntry[] = [];
  private readonly segmentEntries: SpatialRoadEntry[][] = [];
  private readonly terminalPads: TerminalPad[] = [];
  private readonly waterCrossings: WaterCrossingSpec[] = [];
  private readonly corridorAnchors: Array<{ z: number; x: number; y: number }> = [];
  private readonly seedOffset = 17.43;

  constructor(roadGraph: RoadGraphSampler) {
    const graph = roadGraph.getGraph();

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
    for (const a of rawAnchors) {
      const prev = this.corridorAnchors[this.corridorAnchors.length - 1];
      if (!prev || a.z - prev.z > 15) {
        this.corridorAnchors.push(a);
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
    }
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
    if (anchors.length === 0) return { x: 0, y: 2840 };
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
    const gorgeFloorY = corY - 315 + n1 * 24;

    if (x >= eastGorgeX) {
      // Opposite side of the Himalayan valley rises into huge snow-dusted peaks
      const dx = x - eastGorgeX;
      const climb = Math.pow(dx / 230, 1.32) * 195 + ridges * smoothstep(45, 440, dx) * 320;
      return gorgeFloorY + climb + n1 * 34 + detail;
    }

    // West valley around seg-alt-ridge (z in [1170, 2090], x < -140) drops into a deep secondary chasm
    const inAltBand = smoothstep(1150, 1340, z) * (1 - smoothstep(1900, 2110, z));
    if (inAltBand > 0.01 && x < -125) {
      const westChasmX = -320 + Math.sin(z * 0.0035) * 30;
      const westFloorY = corY - 275 + n1 * 20;
      if (x <= westChasmX) {
        const dx = westChasmX - x;
        const farClimb = Math.pow(dx / 240, 1.28) * 210 + ridges * smoothstep(40, 380, dx) * 290;
        return lerp(corY + 260 + ridges * 220, westFloorY + farClimb, inAltBand) + detail;
      }
      const chasmDropT = smoothstep(-125, westChasmX, x);
      const altDropY = lerp(corY - 25, westFloorY, chasmDropT);
      const massifNormalY = corY + 60 + (-125 - x) * 0.55 + ridges * 180;
      return lerp(massifNormalY, altDropY, inAltBand) + n1 * 22 + detail;
    }

    // Central rocky mountain ridge separating seg-main-02 and seg-alt-ridge
    if (inAltBand > 0.01 && x > -80 && x < 145) {
      const spurProfile = Math.sin(clamp01((x + 80) / 225) * Math.PI);
      return corY + 45 + spurProfile * (85 + ridges * 75) * inAltBand + n1 * 18 + detail;
    }

    // Main west mountain massif rising steeply for x < corX - 100
    const massifDist = Math.max(0, corX - 45 - x);
    const massifBase = corY + 42 + massifDist * 0.58 + ridges * (85 + smoothstep(0, 360, massifDist) * 290);

    // Smoothly drop from massif across corridor into deep east gorge
    const towardGorge = smoothstep(corX - 55, eastGorgeX, x);
    return lerp(massifBase, gorgeFloorY, towardGorge) + n1 * 28 + detail;
  }

  public sampleGroundHeight(x: number, z: number): number {
    return this.sampleSurfaceInfo(x, z).height;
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
        roadCenterDistanceM: refA.dist,
        roadY: refA.y,
        cliffSide: refA.cliffSide,
      };
    }

    // Check secondary cluster (switchback leg or junction merge)
    // The nearest candidate can change as buckets are traversed.
    if (bestBIdx !== -1 && this.entries[bestAIdx].segmentIdx === this.entries[bestBIdx].segmentIdx &&
      Math.abs(this.entries[bestAIdx].sNorm - this.entries[bestBIdx].sNorm) * this.entries[bestAIdx].segmentLengthM < 75) {
      bestBIdx = -1;
    }
    if (bestBIdx !== -1 && bestBDistSq < searchRadius * searchRadius) {
      const refB = this.refineNearestOnSegment(bestBIdx, x, z);
      const shoulderHalfB = refB.halfWidth + 0.45;
      if (refB.dist <= shoulderHalfB) {
        return {
          height: refB.y,
          isRoad: true,
          surface: refB.surface,
          distToRoadEdgeM: refB.dist - refB.halfWidth,
          roadCenterDistanceM: refB.dist,
          roadY: refB.y,
          cliffSide: refB.cliffSide,
        };
      }

      const entryA = this.entries[bestAIdx];
      const entryB = this.entries[bestBIdx];
      const isSwitchbackEmbankment = entryA.segmentIdx === entryB.segmentIdx;
      const isJunctionMerge = Math.abs(refA.y - refB.y) < 5 && refA.dist < 30 && refB.dist < 30;

      if (isSwitchbackEmbankment || isJunctionMerge) {
        const beyondA = Math.max(0.01, refA.dist - shoulderHalfA);
        const beyondB = Math.max(0.01, refB.dist - shoulderHalfB);
        if (beyondA < 52 && beyondB < 52) {
          const t = beyondA / (beyondA + beyondB);
          const smoothT = t * t * (3 - 2 * t);
          const midY = lerp(refA.y, refB.y, smoothT);
          const bankNoise = fbm2D(x * 0.065 + this.seedOffset, z * 0.065, 3) * 2.2 * Math.sin(smoothT * Math.PI);
          const wallDrop = smoothstep(0, 5, Math.min(beyondA, beyondB));
          return {
            height: midY + bankNoise * wallDrop,
            isRoad: false,
            surface: 'rock',
            distToRoadEdgeM: Math.min(distToRoadEdgeA, refB.dist - refB.halfWidth),
            roadY: refA.y,
            cliffSide: refA.cliffSide,
          };
        }
      }
    }

    const beyondEdge = refA.dist - shoulderHalfA;
    const microRock = fbm2D(x * 0.055 + this.seedOffset, z * 0.055, 3);
    const macroY = this.macroMountainHeight(x, z);

    // Terminal / village flat staging pads (Baltal Depot, Chorten Tea-House, Summit Village)
    let padBlend = 0;
    let padY = refA.y;
    for (const pad of this.terminalPads) {
      const pd = Math.hypot(x - pad.x, z - pad.z);
      if (pd < pad.radiusM) {
        const b = 1 - smoothstep(pad.radiusM * 0.45, pad.radiusM, pd);
        if (b > padBlend) {
          padBlend = b;
          padY = pad.y;
        }
      }
    }

    // Determine whether (x, z) lies on the open cliff side or inner mountain rock wall
    const signedLat = (x - refA.cx) * refA.rightX + (z - refA.cz) * refA.rightZ;
    let isDropoffSide = false;
    if (refA.cliffSide === 'both') {
      isDropoffSide = Math.abs(signedLat) > 0.05;
    } else if (refA.cliffSide === 'right') {
      isDropoffSide = signedLat > 0;
    } else if (refA.cliffSide === 'left') {
      isDropoffSide = signedLat < 0;
    }

    let localShelfY: number;
    if (refA.cliffSide === 'none') {
      localShelfY = refA.y + microRock * 1.4;
    } else if (isDropoffSide) {
      // Sheer Himalayan cliff dropoff directly off the road edge (ZERO barriers/ledges)
      localShelfY = refA.y - 0.35 - Math.pow(beyondEdge, 1.38) * 1.45 + microRock * 2.2 * smoothstep(0, 4, beyondEdge);
    } else {
      // Fade relief out at the shoulder. A constant offset here created a
      // step beside the flat road, even where the bank noise was negative.
      const fracture = fbm2D(x * 0.34 + this.seedOffset, z * 0.34, 3);
      const ribs = ridgeNoise2D(x * 0.095, z * 0.095 + this.seedOffset, 3);
      const rise = Math.pow(beyondEdge, 1.18) * 1.12;
      const relief = microRock * 3.4 + fracture * 2.6 + (ribs - 0.35) * 5;
      localShelfY = refA.y + Math.max(rise * 0.36, rise + relief * smoothstep(0, 4, beyondEdge));
    }

    if (padBlend > 0.001) {
      localShelfY = lerp(localShelfY, padY + microRock * 0.25, padBlend);
    }

    const blendMacro = smoothstep(16, searchRadius, beyondEdge);
    const height = lerp(localShelfY, macroY, blendMacro);

    return {
      height,
      isRoad: false,
      surface: beyondEdge < 2.2 ? refA.surface : 'rock',
      distToRoadEdgeM: distToRoadEdgeA,
      roadY: refA.y,
      cliffSide: refA.cliffSide,
    };
  }

  private computeFordBedDip(segmentId: string, sNorm: number): number {
    if (segmentId === 'seg-main-01') {
      const sStart = 0.585;
      const sEnd = 0.65;
      if (sNorm < sStart || sNorm > sEnd) return 0;
      const u = (sNorm - sStart) / (sEnd - sStart);
      return 0.45 * Math.sin(u * Math.PI);
    }
    if (segmentId === 'seg-main-05') {
      const sStart = 0.18;
      const sEnd = 0.28;
      if (sNorm < sStart || sNorm > sEnd) return 0;
      const u = (sNorm - sStart) / (sEnd - sStart);
      return 0.49 * Math.sin(u * Math.PI);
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
    };
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }
}
