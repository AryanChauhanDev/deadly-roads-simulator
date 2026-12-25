import type { CliffSide, SurfaceType, Vec3 } from './world.ts';

export interface RoadNode {
  id: string;
  name: string;
  position: Vec3;
  kind: 'terminal' | 'junction' | 'village' | 'passing_bay' | 'summit';
  elevationM: number;
}

export interface PassingBaySpec {
  id: string;
  segmentId: string;
  sNorm: number;
  side: 'wall' | 'valley';
  bayWidthM: number;
  lengthM: number;
}

export interface RoadSegment {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  name: string;
  isAlternateRoute: boolean;
  controlPoints: Vec3[];
  lengthM: number;
  widthMinM: number;
  widthMaxM: number;
  widthProfile: number[];
  surfaceProfile: Array<{ sStart: number; sEnd: number; surface: SurfaceType }>;
  cliffSide: CliffSide;
  passingBays: PassingBaySpec[];
  blindCornerZones: Array<{ sStart: number; sEnd: number }>;
  rockfallZoneIds: string[];
  allowTraffic: boolean;
}

export interface RoadGraphSpec {
  schemaVersion: 1;
  routeId: string;
  /** Bumped when the route shape changes, so saved positions are re-seated. Missing means 1. */
  geometryVersion?: number;
  name: string;
  region: 'himalayas';
  totalMainLengthM: number;
  nodes: RoadNode[];
  segments: RoadSegment[];
}

export interface RoadSample {
  segmentId: string;
  sNorm: number;
  globalDistanceM: number;
  worldPos: Vec3;
  tangent: Vec3;
  right: Vec3;
  normal: Vec3;
  widthM: number;
  shelfOffsetM?: number;
  surface: SurfaceType;
  cliffSide: CliffSide;
  isPassingBay: boolean;
  activeBayId: string | null;
  slopeRad: number;
  gradientPct: number;
}

export interface IRoadGraphQuery {
  getGraph(): RoadGraphSpec;
  sampleSegment(segmentId: string, sNorm: number): RoadSample;
  findClosestSample(worldPos: Vec3, hintSegmentId?: string): RoadSample;
  findShortestRoute(
    fromSegmentId: string,
    toNodeId: string,
    blockedSegmentIds: ReadonlySet<string>,
  ): string[] | null;
  getConnectedSegments(nodeId: string): RoadSegment[];
}

export function validateRoadGraphSpec(graph: RoadGraphSpec): string[] {
  const errors: string[] = [];
  if (graph.schemaVersion !== 1) {
    errors.push(`Expected schemaVersion 1, got ${String(graph.schemaVersion)}`);
  }
  if (graph.totalMainLengthM < 5000) {
    errors.push(`totalMainLengthM (${graph.totalMainLengthM}) must be >= 5000`);
  }

  // Extreme Expedition maps (exp-013..exp-100) model authentic single-lane
  // cliff shelves down to 2.8 m (Killar-Kishtwar, Fairy Meadows, Yungas).
  const minLaneW = graph.routeId.startsWith('level-exp-') ? 2.8 : 4.2;
  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  for (const seg of graph.segments) {
    if (!nodeIds.has(seg.fromNodeId)) {
      errors.push(`Segment ${seg.id} references unknown fromNodeId ${seg.fromNodeId}`);
    }
    if (!nodeIds.has(seg.toNodeId)) {
      errors.push(`Segment ${seg.id} references unknown toNodeId ${seg.toNodeId}`);
    }
    if (seg.controlPoints.length < 4) {
      errors.push(`Segment ${seg.id} needs >= 4 controlPoints`);
    }
    if (seg.widthMinM < minLaneW || seg.widthMaxM > 6.0 || seg.widthMinM > seg.widthMaxM) {
      errors.push(
        `Segment ${seg.id} width bounds [${seg.widthMinM}, ${seg.widthMaxM}] violate [${minLaneW}, 6.0]`,
      );
    }
    for (let i = 0; i < seg.widthProfile.length; i++) {
      const w = seg.widthProfile[i];
      if (w < minLaneW || w > 6.0) {
        errors.push(`Segment ${seg.id} widthProfile[${i}]=${w} outside [${minLaneW}, 6.0]`);
      }
    }
    for (const bay of seg.passingBays) {
      if (bay.segmentId !== seg.id) {
        errors.push(`PassingBay ${bay.id} segmentId mismatch (${bay.segmentId} vs ${seg.id})`);
      }
      if (bay.bayWidthM < 6.8 || bay.bayWidthM > 8.4) {
        errors.push(`PassingBay ${bay.id} bayWidthM=${bay.bayWidthM} outside [6.8, 8.4]`);
      }
      if (bay.sNorm <= 0 || bay.sNorm >= 1) {
        errors.push(`PassingBay ${bay.id} sNorm=${bay.sNorm} must be inside (0, 1)`);
      }
    }
  }
  return errors;
}
