import himalayanRouteData from '../schemas/data/himalayan_route.json';
import {
  validateRoadGraphSpec,
  vec3Add,
  vec3Cross,
  vec3Distance,
  vec3Lerp,
  vec3Normalize,
  vec3Scale,
  vec3Sub,
  type CliffSide,
  type IRoadGraphQuery,
  type PassingBaySpec,
  type RoadGraphSpec,
  type RoadNode,
  type RoadSample,
  type RoadSegment,
  type SurfaceType,
  type Vec3,
} from '../schemas/index.ts';

const WORLD_UP: Vec3 = { x: 0, y: 1, z: 0 };

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

/**
 * Centripetal Catmull-Rom spline evaluator (alpha = 0.5) using the Barry-Goldman algorithm.
 * Prevents cusps and overshoot on tight Himalayan switchbacks and sharp junctions.
 */
function evalCentripetalCatmullRomSegment(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  u: number,
): Vec3 {
  const alpha = 0.5;
  const dist01 = Math.max(1e-4, Math.pow(vec3Distance(p0, p1), alpha));
  const dist12 = Math.max(1e-4, Math.pow(vec3Distance(p1, p2), alpha));
  const dist23 = Math.max(1e-4, Math.pow(vec3Distance(p2, p3), alpha));

  const t0 = 0;
  const t1 = t0 + dist01;
  const t2 = t1 + dist12;
  const t3 = t2 + dist23;
  const t = t1 + clamp01(u) * (t2 - t1);

  const a1 = vec3Add(
    vec3Scale(p0, (t1 - t) / (t1 - t0)),
    vec3Scale(p1, (t - t0) / (t1 - t0)),
  );
  const a2 = vec3Add(
    vec3Scale(p1, (t2 - t) / (t2 - t1)),
    vec3Scale(p2, (t - t1) / (t2 - t1)),
  );
  const a3 = vec3Add(
    vec3Scale(p2, (t3 - t) / (t3 - t2)),
    vec3Scale(p3, (t - t2) / (t3 - t2)),
  );

  const b1 = vec3Add(
    vec3Scale(a1, (t2 - t) / (t2 - t0)),
    vec3Scale(a2, (t - t0) / (t2 - t0)),
  );
  const b2 = vec3Add(
    vec3Scale(a2, (t3 - t) / (t3 - t1)),
    vec3Scale(a3, (t - t1) / (t3 - t1)),
  );

  return vec3Add(
    vec3Scale(b1, (t2 - t) / (t2 - t1)),
    vec3Scale(b2, (t - t1) / (t2 - t1)),
  );
}

function sampleRawPolylineSpline(controlPoints: readonly Vec3[], rawCount: number): Vec3[] {
  const n = controlPoints.length;
  if (n < 2) {
    return controlPoints.map((p) => ({ ...p }));
  }
  const padded: Vec3[] = [
    vec3Sub(vec3Scale(controlPoints[0], 2), controlPoints[1]),
    ...controlPoints,
    vec3Sub(vec3Scale(controlPoints[n - 1], 2), controlPoints[n - 2]),
  ];
  const segCount = n - 1;
  const out: Vec3[] = [];
  for (let i = 0; i < rawCount; i++) {
    const uGlobal = (i / (rawCount - 1)) * segCount;
    const segIdx = Math.min(segCount - 1, Math.floor(uGlobal));
    const localU = uGlobal - segIdx;
    out.push(
      evalCentripetalCatmullRomSegment(
        padded[segIdx],
        padded[segIdx + 1],
        padded[segIdx + 2],
        padded[segIdx + 3],
        localU,
      ),
    );
  }
  return out;
}

interface InternalSegmentData {
  segment: RoadSegment;
  actualLengthM: number;
  startGlobalDistM: number;
  lut: RoadSample[];
}

export function loadHimalayanRouteGraph(): RoadGraphSpec {
  return himalayanRouteData as RoadGraphSpec;
}

export function createHimalayanRoadGraphSampler(): RoadGraphSampler {
  return new RoadGraphSampler(loadHimalayanRouteGraph());
}

/**
 * Multi-segment Himalayan Road Graph query engine.
 * Builds arc-length-parameterized Catmull-Rom LUTs (~2 m spacing), smooth passing-bay
 * bell widenings, Frenet frames (Babylon left-handed: +Y up, +X right when heading +Z),
 * and Dijkstra shortest-path rerouting across blocked segments.
 */
export class RoadGraphSampler implements IRoadGraphQuery {
  private readonly graph: RoadGraphSpec;
  private readonly nodeById = new Map<string, RoadNode>();
  private readonly segmentDataById = new Map<string, InternalSegmentData>();
  private readonly segmentOrder: InternalSegmentData[] = [];
  private readonly adjByNodeId = new Map<string, RoadSegment[]>();
  private readonly totalMainLengthM: number;

  constructor(graph: RoadGraphSpec = loadHimalayanRouteGraph()) {
    const errors = validateRoadGraphSpec(graph);
    if (errors.length > 0) {
      throw new Error(`Invalid RoadGraphSpec: ${errors.join('; ')}`);
    }

    this.graph = graph;
    for (const node of graph.nodes) {
      this.nodeById.set(node.id, node);
      this.adjByNodeId.set(node.id, []);
    }

    for (const seg of graph.segments) {
      this.adjByNodeId.get(seg.fromNodeId)?.push(seg);
      this.adjByNodeId.get(seg.toNodeId)?.push(seg);
    }

    // Compute cumulative global distance along main spine nodes first
    const nodeGlobalDist = new Map<string, number>();
    const mainSegments = graph.segments.filter((s) => !s.isAlternateRoute);
    let cumulativeMainM = 0;
    if (mainSegments.length > 0) {
      nodeGlobalDist.set(mainSegments[0].fromNodeId, 0);
    }
    for (const seg of mainSegments) {
      const startDist = nodeGlobalDist.get(seg.fromNodeId) ?? cumulativeMainM;
      const len = seg.lengthM;
      cumulativeMainM = startDist + len;
      if (!nodeGlobalDist.has(seg.toNodeId)) {
        nodeGlobalDist.set(seg.toNodeId, cumulativeMainM);
      }
    }
    this.totalMainLengthM = Math.max(graph.totalMainLengthM, cumulativeMainM);

    for (const seg of graph.segments) {
      const startGlobalDistM = nodeGlobalDist.get(seg.fromNodeId) ?? 0;
      const data = this.buildSegmentLut(seg, startGlobalDistM);
      this.segmentDataById.set(seg.id, data);
      this.segmentOrder.push(data);
    }
  }

  public getGraph(): RoadGraphSpec {
    return this.graph;
  }

  public getTotalMainLengthM(): number {
    return this.totalMainLengthM;
  }

  public getNode(nodeId: string): RoadNode | undefined {
    return this.nodeById.get(nodeId);
  }

  public getSegment(segmentId: string): RoadSegment | undefined {
    return this.segmentDataById.get(segmentId)?.segment;
  }

  public getSegmentActualLengthM(segmentId: string): number {
    const data = this.segmentDataById.get(segmentId);
    if (!data) {
      throw new Error(`Unknown RoadSegment id: ${segmentId}`);
    }
    return data.actualLengthM;
  }

  public getAllSegmentSamples(segmentId: string): readonly RoadSample[] {
    const data = this.segmentDataById.get(segmentId);
    if (!data) {
      throw new Error(`Unknown RoadSegment id: ${segmentId}`);
    }
    return data.lut;
  }

  public getConnectedSegments(nodeId: string): RoadSegment[] {
    return [...(this.adjByNodeId.get(nodeId) ?? [])];
  }

  public getPassingBaysOnSegment(segmentId: string): readonly PassingBaySpec[] {
    return this.segmentDataById.get(segmentId)?.segment.passingBays ?? [];
  }

  public isBlindCorner(segmentId: string, sNorm: number): boolean {
    const seg = this.segmentDataById.get(segmentId)?.segment;
    if (!seg) return false;
    const s = clamp01(sNorm);
    return seg.blindCornerZones.some((z) => s >= z.sStart && s <= z.sEnd);
  }

  public sampleSegment(segmentId: string, sNorm: number): RoadSample {
    const data = this.segmentDataById.get(segmentId);
    if (!data) {
      throw new Error(`Unknown RoadSegment id: ${segmentId}`);
    }
    const s = clamp01(sNorm);
    const lut = data.lut;
    const exactIdx = s * (lut.length - 1);
    const i0 = Math.floor(exactIdx);
    const i1 = Math.min(lut.length - 1, i0 + 1);
    const alpha = exactIdx - i0;

    const a = lut[i0];
    const b = lut[i1];
    if (i0 === i1 || alpha <= 1e-6) {
      return this.cloneSample(a, s);
    }

    const worldPos = vec3Lerp(a.worldPos, b.worldPos, alpha);
    const tangent = vec3Normalize(vec3Lerp(a.tangent, b.tangent, alpha), a.tangent);
    const right = this.computeRightFromTangent(tangent, a.right);
    const normal = vec3Normalize(vec3Cross(tangent, right), { x: 0, y: 1, z: 0 });
    const widthM = a.widthM + (b.widthM - a.widthM) * alpha;
    const globalDistanceM = a.globalDistanceM + (b.globalDistanceM - a.globalDistanceM) * alpha;
    const slopeRad = Math.asin(clamp(tangent.y, -1, 1));
    const horiz = Math.hypot(tangent.x, tangent.z);
    const gradientPct = horiz > 1e-5 ? (tangent.y / horiz) * 100 : 0;
    const nearest = alpha < 0.5 ? a : b;

    return {
      segmentId: data.segment.id,
      sNorm: s,
      globalDistanceM,
      worldPos,
      tangent,
      right,
      normal,
      widthM,
      shelfOffsetM: (a.shelfOffsetM ?? 0) * (1-alpha) + (b.shelfOffsetM ?? 0) * alpha,
      surface: nearest.surface,
      cliffSide: nearest.cliffSide,
      isPassingBay: a.isPassingBay || b.isPassingBay,
      activeBayId: a.activeBayId ?? b.activeBayId,
      slopeRad,
      gradientPct,
    };
  }

  public findClosestSample(worldPos: Vec3, hintSegmentId?: string): RoadSample {
    let bestSegment: InternalSegmentData | null = null;
    let bestSNorm = 0;
    let bestDistSq = Infinity;

    if (hintSegmentId) {
      const hinted = this.segmentDataById.get(hintSegmentId);
      if (hinted) {
        const res = this.findClosestOnSegment(hinted, worldPos);
        bestSegment = hinted;
        bestSNorm = res.sNorm;
        bestDistSq = res.distSq;
      }
    }

    // Near a fork the hinted branch can still be metres from the actual
    // path. Compare connected roads, retaining the hint on exact ties.
    const radiusM = 25;
    const fullScan = !bestSegment || bestDistSq > radiusM ** 2;
    const start = bestSegment && bestSNorm * bestSegment.actualLengthM <= radiusM
      ? bestSegment.segment.fromNodeId : undefined;
    const end = bestSegment && (1 - bestSNorm) * bestSegment.actualLengthM <= radiusM
      ? bestSegment.segment.toNodeId : undefined;
    if (fullScan || start !== undefined || end !== undefined) {
      for (const segData of this.segmentOrder) {
        const { id, fromNodeId, toNodeId } = segData.segment;
        if (id === hintSegmentId) continue;
        if (!fullScan && fromNodeId !== start && toNodeId !== start &&
            fromNodeId !== end && toNodeId !== end) continue;
        const res = this.findClosestOnSegment(segData, worldPos);
        if (res.distSq < bestDistSq) {
          bestDistSq = res.distSq;
          bestSegment = segData;
          bestSNorm = res.sNorm;
        }
      }
    }

    if (!bestSegment) {
      return this.sampleSegment(this.segmentOrder[0].segment.id, 0);
    }
    return this.sampleSegment(bestSegment.segment.id, bestSNorm);
  }

  /**
   * Computes signed lateral offset and distance to the nearest open cliff edge.
   * Positive cliffEdgeDistM means inside the road edge; <= 0 means past the dropoff lip.
   */
  public computeCliffEdgeDistance(
    worldPos: Vec3,
    sample?: RoadSample,
  ): { cliffEdgeDistM: number; lateralOffsetM: number; isOffCliffEdge: boolean } {
    const s = sample ?? this.findClosestSample(worldPos);
    const dx = worldPos.x - s.worldPos.x;
    const dz = worldPos.z - s.worldPos.z;
    const lateralOffsetM = dx * s.right.x + dz * s.right.z;
    const halfW = s.widthM * 0.5;

    let cliffEdgeDistM: number;
    if (s.cliffSide === 'right') {
      cliffEdgeDistM = halfW - lateralOffsetM + (s.shelfOffsetM ?? 0);
    } else if (s.cliffSide === 'left') {
      cliffEdgeDistM = halfW + lateralOffsetM - (s.shelfOffsetM ?? 0);
    } else if (s.cliffSide === 'both') {
      cliffEdgeDistM = halfW - Math.abs(lateralOffsetM);
    } else {
      cliffEdgeDistM = Math.max(12, halfW - Math.abs(lateralOffsetM));
    }

    return {
      cliffEdgeDistM,
      lateralOffsetM,
      isOffCliffEdge: s.cliffSide !== 'none' && cliffEdgeDistM <= 0,
    };
  }

  /**
   * Runs Dijkstra shortest-path search over the RoadGraph from `fromSegmentId` to `toNodeId`,
   * avoiding all segments in `blockedSegmentIds`.
   */
  public findShortestRoute(
    fromSegmentId: string,
    toNodeId: string,
    blockedSegmentIds: ReadonlySet<string>,
  ): string[] | null {
    const startSeg = this.segmentDataById.get(fromSegmentId)?.segment;
    if (!startSeg || !this.nodeById.has(toNodeId)) {
      return null;
    }

    // If the starting segment itself is blocked, check if an unblocked alternate route
    // exists from its upstream entry node (`fromNodeId`) without traversing any blocked segment.
    if (blockedSegmentIds.has(fromSegmentId)) {
      const altFromEntry = this.runDijkstra(startSeg.fromNodeId, toNodeId, blockedSegmentIds);
      if (!altFromEntry) return null;
      return altFromEntry.segments;
    }

    // Option A: Continue forward out of `startSeg.toNodeId`
    let bestRoute: string[] | null = null;
    let bestCost = Infinity;

    if (startSeg.toNodeId === toNodeId) {
      bestRoute = [fromSegmentId];
      bestCost = startSeg.lengthM;
    } else {
      const forward = this.runDijkstra(startSeg.toNodeId, toNodeId, blockedSegmentIds);
      if (forward && forward.cost < bestCost) {
        bestCost = forward.cost;
        bestRoute = [fromSegmentId, ...forward.segments];
      }
    }

    // Option B: Reverse/exit via `startSeg.fromNodeId` (for downhill/bidirectional agents)
    if (startSeg.fromNodeId === toNodeId) {
      if (startSeg.lengthM < bestCost) {
        bestRoute = [fromSegmentId];
      }
    } else {
      const backward = this.runDijkstra(startSeg.fromNodeId, toNodeId, blockedSegmentIds);
      if (backward && backward.cost + startSeg.lengthM * 0.25 < bestCost) {
        bestRoute = [fromSegmentId, ...backward.segments];
      }
    }

    return bestRoute;
  }

  private runDijkstra(
    startNodeId: string,
    goalNodeId: string,
    blockedSegmentIds: ReadonlySet<string>,
  ): { cost: number; segments: string[] } | null {
    if (startNodeId === goalNodeId) {
      return { cost: 0, segments: [] };
    }

    const dist = new Map<string, number>();
    const prev = new Map<string, { prevNodeId: string; segmentId: string }>();
    const visited = new Set<string>();
    const queue: Array<{ nodeId: string; cost: number }> = [{ nodeId: startNodeId, cost: 0 }];
    dist.set(startNodeId, 0);

    while (queue.length > 0) {
      let minIdx = 0;
      for (let i = 1; i < queue.length; i++) {
        if (queue[i].cost < queue[minIdx].cost) minIdx = i;
      }
      const current = queue.splice(minIdx, 1)[0];
      if (visited.has(current.nodeId)) continue;
      visited.add(current.nodeId);

      if (current.nodeId === goalNodeId) {
        const segments: string[] = [];
        let cursor = goalNodeId;
        while (cursor !== startNodeId) {
          const step = prev.get(cursor);
          if (!step) break;
          segments.push(step.segmentId);
          cursor = step.prevNodeId;
        }
        segments.reverse();
        return { cost: current.cost, segments };
      }

      const edges = this.adjByNodeId.get(current.nodeId) ?? [];
      for (const edge of edges) {
        if (blockedSegmentIds.has(edge.id)) continue;
        const nextNodeId = edge.fromNodeId === current.nodeId ? edge.toNodeId : edge.fromNodeId;
        if (visited.has(nextNodeId)) continue;

        const nextCost = current.cost + edge.lengthM;
        const prevBest = dist.get(nextNodeId) ?? Infinity;
        if (nextCost < prevBest) {
          dist.set(nextNodeId, nextCost);
          prev.set(nextNodeId, { prevNodeId: current.nodeId, segmentId: edge.id });
          queue.push({ nodeId: nextNodeId, cost: nextCost });
        }
      }
    }

    return null;
  }

  private findClosestOnSegment(
    segData: InternalSegmentData,
    worldPos: Vec3,
  ): { sNorm: number; distSq: number } {
    const lut = segData.lut;
    const n = lut.length;
    const coarseStep = Math.max(1, Math.min(8, Math.floor(n / 40)));

    let coarseBest = 0;
    let coarseBestDistSq = Infinity;
    for (let i = 0; i < n; i += coarseStep) {
      const p = lut[i].worldPos;
      const dx = p.x - worldPos.x;
      const dy = p.y - worldPos.y;
      const dz = p.z - worldPos.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < coarseBestDistSq) {
        coarseBestDistSq = dSq;
        coarseBest = i;
      }
    }

    const fineStart = Math.max(0, coarseBest - coarseStep - 2);
    const fineEnd = Math.min(n - 1, coarseBest + coarseStep + 2);
    let bestIdx = coarseBest;
    let bestDistSq = coarseBestDistSq;
    for (let i = fineStart; i <= fineEnd; i++) {
      const p = lut[i].worldPos;
      const dx = p.x - worldPos.x;
      const dy = p.y - worldPos.y;
      const dz = p.z - worldPos.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    let bestSNorm = lut[bestIdx].sNorm;
    let minProjDistSq = bestDistSq;

    for (const offset of [-1, 0]) {
      const i0 = bestIdx + offset;
      const i1 = i0 + 1;
      if (i0 < 0 || i1 >= n) continue;

      const p0 = lut[i0].worldPos;
      const p1 = lut[i1].worldPos;
      const abx = p1.x - p0.x;
      const aby = p1.y - p0.y;
      const abz = p1.z - p0.z;
      const abLenSq = abx * abx + aby * aby + abz * abz;
      if (abLenSq < 1e-8) continue;

      const apx = worldPos.x - p0.x;
      const apy = worldPos.y - p0.y;
      const apz = worldPos.z - p0.z;
      const t = clamp01((apx * abx + apy * aby + apz * abz) / abLenSq);

      const cx = p0.x + abx * t - worldPos.x;
      const cy = p0.y + aby * t - worldPos.y;
      const cz = p0.z + abz * t - worldPos.z;
      const segDistSq = cx * cx + cy * cy + cz * cz;

      if (segDistSq < minProjDistSq) {
        minProjDistSq = segDistSq;
        bestSNorm = lut[i0].sNorm + (lut[i1].sNorm - lut[i0].sNorm) * t;
      }
    }

    return { sNorm: bestSNorm, distSq: minProjDistSq };
  }

  private buildSegmentLut(seg: RoadSegment, startGlobalDistM: number): InternalSegmentData {
    const rawCount = Math.max(400, Math.round(seg.lengthM * 1.5));
    const rawPts = sampleRawPolylineSpline(seg.controlPoints, rawCount);

    const cumDist = new Float64Array(rawPts.length);
    cumDist[0] = 0;
    for (let i = 1; i < rawPts.length; i++) {
      cumDist[i] = cumDist[i - 1] + vec3Distance(rawPts[i - 1], rawPts[i]);
    }
    const actualLengthM = Math.max(1, cumDist[rawPts.length - 1]);

    // ~2 m LUT spacing
    const lutCount = Math.max(64, Math.round(actualLengthM / 2) + 1);
    const spacedPositions: Vec3[] = [];
    let rawCursor = 0;
    for (let i = 0; i < lutCount; i++) {
      const targetDist = (i / (lutCount - 1)) * actualLengthM;
      while (rawCursor < rawPts.length - 2 && cumDist[rawCursor + 1] < targetDist) {
        rawCursor++;
      }
      const d0 = cumDist[rawCursor];
      const d1 = cumDist[rawCursor + 1];
      const span = Math.max(1e-6, d1 - d0);
      const t = clamp01((targetDist - d0) / span);
      spacedPositions.push(vec3Lerp(rawPts[rawCursor], rawPts[rawCursor + 1], t));
    }

    const lut: RoadSample[] = [];
    let prevRight: Vec3 = { x: 1, y: 0, z: 0 };

    for (let i = 0; i < lutCount; i++) {
      const sNorm = i / (lutCount - 1);
      const pos = spacedPositions[i];
      const prevPos = spacedPositions[Math.max(0, i - 1)];
      const nextPos = spacedPositions[Math.min(lutCount - 1, i + 1)];
      const tangent = vec3Normalize(vec3Sub(nextPos, prevPos), { x: 0, y: 0, z: 1 });
      const right = this.computeRightFromTangent(tangent, prevRight);
      prevRight = right;
      const normal = vec3Normalize(vec3Cross(tangent, right), { x: 0, y: 1, z: 0 });
      const slopeRad = Math.asin(clamp(tangent.y, -1, 1));
      const horiz = Math.hypot(tangent.x, tangent.z);
      const gradientPct = horiz > 1e-5 ? (tangent.y / horiz) * 100 : 0;

      const baseWidth = this.evalWidthProfile(seg, sNorm);
      let widthM = baseWidth;
      let shelfOffsetM = 0;
      let isPassingBay = false;
      let activeBayId: string | null = null;

      for (const bay of seg.passingBays) {
        const halfSpanNorm = (bay.lengthM * 0.5) / actualLengthM;
        const dist = Math.abs(sNorm - bay.sNorm);
        if (dist <= halfSpanNorm) {
          // A level standing area for long vehicles with smooth entry/exit tapers.
          const taper = Math.max(0, (dist / halfSpanNorm - 0.6) / 0.4);
          const factor = Math.cos(taper * Math.PI * 0.5);
          const bell = factor * factor;
          const bayWidth = baseWidth + Math.max(0, bay.bayWidthM - baseWidth) * bell;
          if (bayWidth > widthM) {
            widthM = bayWidth;
            const wallSide = seg.cliffSide === 'right' ? -1 : seg.cliffSide === 'left' ? 1 : 0;
            shelfOffsetM = wallSide * (bay.side === 'wall' ? 1 : -1) * (widthM-baseWidth)/2;
          }
          if (bell > 0.35) {
            isPassingBay = true;
            activeBayId = bay.id;
          }
        }
      }

      const surface = this.evalSurfaceProfile(seg, sNorm);
      const cliffSide = this.resolveCliffSide(seg, sNorm);

      lut.push({
        segmentId: seg.id,
        sNorm,
        globalDistanceM: startGlobalDistM + sNorm * seg.lengthM,
        worldPos: pos,
        tangent,
        right,
        normal,
        widthM,
        shelfOffsetM,
        surface,
        cliffSide,
        isPassingBay,
        activeBayId,
        slopeRad,
        gradientPct,
      });
    }

    return {
      segment: seg,
      actualLengthM,
      startGlobalDistM,
      lut,
    };
  }

  private evalWidthProfile(seg: RoadSegment, sNorm: number): number {
    const profile = seg.widthProfile;
    if (profile.length === 0) {
      return clamp((seg.widthMinM + seg.widthMaxM) * 0.5, 2.8, 4.5);
    }
    if (profile.length === 1) {
      return clamp(profile[0], seg.widthMinM, seg.widthMaxM);
    }
    const idxFloat = clamp01(sNorm) * (profile.length - 1);
    const i0 = Math.floor(idxFloat);
    const i1 = Math.min(profile.length - 1, i0 + 1);
    const t = idxFloat - i0;
    const val = profile[i0] + (profile[i1] - profile[i0]) * t;
    return clamp(val, seg.widthMinM, seg.widthMaxM);
  }

  private evalSurfaceProfile(seg: RoadSegment, sNorm: number): SurfaceType {
    const s = clamp01(sNorm);
    for (const band of seg.surfaceProfile) {
      if (s >= band.sStart && s <= band.sEnd) {
        return band.surface;
      }
    }
    return seg.surfaceProfile[0]?.surface ?? 'gravel';
  }

  private resolveCliffSide(seg: RoadSegment, sNorm: number): CliffSide {
    const fromNode = this.nodeById.get(seg.fromNodeId);
    const toNode = this.nodeById.get(seg.toNodeId);
    if (
      fromNode &&
      (fromNode.kind === 'terminal' || fromNode.kind === 'village') &&
      sNorm * seg.lengthM < 18
    ) {
      return 'none';
    }
    if (
      toNode &&
      (toNode.kind === 'terminal' || toNode.kind === 'village') &&
      (1 - sNorm) * seg.lengthM < 18
    ) {
      return 'none';
    }
    return seg.cliffSide;
  }

  private computeRightFromTangent(tangent: Vec3, fallbackRight: Vec3): Vec3 {
    const raw = vec3Cross(WORLD_UP, tangent);
    const lenSq = raw.x * raw.x + raw.y * raw.y + raw.z * raw.z;
    if (lenSq < 1e-6) {
      return { ...fallbackRight };
    }
    const inv = 1 / Math.sqrt(lenSq);
    return { x: raw.x * inv, y: raw.y * inv, z: raw.z * inv };
  }

  private cloneSample(s: RoadSample, overrideSNorm: number): RoadSample {
    return {
      segmentId: s.segmentId,
      sNorm: overrideSNorm,
      globalDistanceM: s.globalDistanceM,
      worldPos: { ...s.worldPos },
      tangent: { ...s.tangent },
      right: { ...s.right },
      normal: { ...s.normal },
      widthM: s.widthM,
      shelfOffsetM: s.shelfOffsetM ?? 0,
      surface: s.surface,
      cliffSide: s.cliffSide,
      isPassingBay: s.isPassingBay,
      activeBayId: s.activeBayId,
      slopeRad: s.slopeRad,
      gradientPct: s.gradientPct,
    };
  }
}
