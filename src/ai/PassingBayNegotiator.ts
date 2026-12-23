import type {
  AITrafficState,
  PassingBaySpec,
  RoadSample,
  RoadSegment,
} from '../schemas/index.ts';

export interface SplineHistoryPoint {
  segmentId: string;
  sNorm: number;
}

export interface NegotiableAgentState {
  id: string;
  segmentId: string;
  sNorm: number;
  direction: 1 | -1;
  lengthM: number;
  widthM: number;
  speedMs: number;
  maxCruiseMs: number;
  lateralOffsetM: number;
  targetLateralOffsetM: number;
  state: AITrafficState;
  targetBayId: string | null;
  targetBaySNorm: number | null;
  targetBaySegmentId: string | null;
  targetBayWidthM: number;
  targetBaySide: 'wall' | 'valley';
  braking: boolean;
  hazardLights: boolean;
  flashingHeadlights: boolean;
  hornActive: boolean;
  reversing: boolean;
  conflictAgeS: number;
  clearWaitS: number;
  splineHistory: SplineHistoryPoint[];
}

export interface OncomingTarget {
  id: string;
  isPlayer: boolean;
  segmentId: string;
  sNorm: number;
  direction: 1 | -1;
  speedMs: number;
  lateralOffsetM: number;
  inPassingBay: boolean;
  isYieldingOrReversing?: boolean;
  lengthM: number;
}

export interface BayCandidate {
  id: string;
  segmentId: string;
  sNorm: number;
  distanceM: number;
  bayWidthM: number;
  side: 'wall' | 'valley';
  isUpstreamJunctionFallback: boolean;
}

export interface ConflictDecision {
  nextState: AITrafficState;
  targetSpeedMs: number;
  targetLateralOffsetM: number;
  targetBayId: string | null;
  targetBaySNorm: number | null;
  targetBaySegmentId: string | null;
  targetBayWidthM: number;
  targetBaySide: 'wall' | 'valley';
  reversing: boolean;
  braking: boolean;
  hazardLights: boolean;
  flashingHeadlights: boolean;
  hornActive: boolean;
}

export const DEFAULT_CONFLICT_DISTANCE_M = 95;
export const DEFAULT_PLATOON_SPACING_M = 18;
export const PLAYER_YIELD_LATERAL_M = 1.6;
export const SINGLE_LANE_WIDTH_THRESHOLD_M = 5.0;

/**
 * Signed distance along `segment` from `fromSNorm` to `toSNorm` in the travel direction `direction`.
 * Positive means `toSNorm` is ahead of `fromSNorm` in `direction`.
 */
export function signedSegmentDistanceM(
  segmentLengthM: number,
  fromSNorm: number,
  toSNorm: number,
  direction: 1 | -1,
): number {
  return (toSNorm - fromSNorm) * direction * segmentLengthM;
}

/**
 * Computes lateral offset sign away from cliff edge (toward mountain wall) or matching bay side.
 */
export function computeBayLateralOffset(
  sample: Pick<RoadSample, 'cliffSide' | 'shelfOffsetM'>,
  baySide: 'wall' | 'valley',
  bayWidthM: number,
  vehicleWidthM: number,
): number {
  const halfAvailable = Math.max(1.4, (bayWidthM - vehicleWidthM) * 0.44);

  // In RoadSample, `right` points to the right of increasing sNorm.
  // If cliffSide === 'right', mountain wall is to the left (-1).
  let wallSign: 1 | -1 = -1;
  if (sample.cliffSide === 'left') {
    wallSign = 1;
  } else if (sample.cliffSide === 'right') {
    wallSign = -1;
  } else {
    wallSign = -1;
  }
  const sideMultiplier = baySide === 'wall' ? wallSign : (-wallSign as 1 | -1);
  // The turnout widens toward one side. Account for that extra shelf
  // when parking so the opposing 2.5 m truck can pass on the centreline.
  const shelf = Math.max(0, sideMultiplier * (sample.shelfOffsetM ?? 0));
  return sideMultiplier * Math.min(3.1, halfAvailable + shelf);
}

/**
 * Finds nearest passing bay ahead of and behind the agent on the current segment.
 */
export function findBaysAheadAndBehind(
  segment: RoadSegment,
  sNorm: number,
  direction: 1 | -1,
): { bayAhead: BayCandidate | null; bayBehind: BayCandidate | null } {
  let bayAhead: BayCandidate | null = null;
  let bayBehind: BayCandidate | null = null;

  for (const bay of segment.passingBays) {
    const dist = signedSegmentDistanceM(segment.lengthM, sNorm, bay.sNorm, direction);
    if (dist >= -4) {
      const clampedDist = Math.max(0, dist);
      if (!bayAhead || clampedDist < bayAhead.distanceM) {
        bayAhead = {
          id: bay.id,
          segmentId: segment.id,
          sNorm: bay.sNorm,
          distanceM: clampedDist,
          bayWidthM: bay.bayWidthM,
          side: bay.side,
          isUpstreamJunctionFallback: false,
        };
      }
    } else {
      const backDist = Math.abs(dist);
      if (!bayBehind || backDist < bayBehind.distanceM) {
        bayBehind = {
          id: bay.id,
          segmentId: segment.id,
          sNorm: bay.sNorm,
          distanceM: backDist,
          bayWidthM: bay.bayWidthM,
          side: bay.side,
          isUpstreamJunctionFallback: false,
        };
      }
    }
  }

  return { bayAhead, bayBehind };
}

/**
 * Pure deterministic single-lane conflict evaluator.
 * Handles:
 *  - Oncoming detection <= 95 m on widthM < 5.0 m
 *  - Player-yields-first (lateralOffset >= 1.6 m or inside bay)
 *  - bayAhead vs bayBehind evaluation
 *  - Reversing smoothly to bayBehind (`reversing_to_bay`) -> `waiting_in_bay`
 *  - Upstream junction fallback when no bay exists behind on current segment
 */
export function evaluateSingleLaneConflict(params: {
  agent: NegotiableAgentState;
  agentSample: RoadSample;
  segment: RoadSegment;
  oncoming: OncomingTarget;
  approachDistM: number;
  conflictDistanceM?: number;
  isBlindCorner?: boolean;
}): ConflictDecision {
  const {
    agent,
    agentSample,
    segment,
    oncoming,
    approachDistM,
    conflictDistanceM = DEFAULT_CONFLICT_DISTANCE_M,
    isBlindCorner = false,
  } = params;

  // The widening is the destination of the manoeuvre. Keep negotiating
  // until the reversing vehicle has actually pulled off the driving line.
  const backingIntoBay = agent.state === 'reversing_to_bay' && agent.targetBaySNorm !== null;
  const conflictActive =
    approachDistM >= -4 &&
    approachDistM <= conflictDistanceM &&
    (backingIntoBay || agentSample.widthM < SINGLE_LANE_WIDTH_THRESHOLD_M);

  // Check if oncoming vehicle has already yielded into a passing bay or well off centerline
  const oncomingYielded =
    oncoming.inPassingBay || Math.abs(oncoming.lateralOffsetM) >= PLAYER_YIELD_LATERAL_M;

  if (oncomingYielded && agent.state !== 'reversing_to_bay' && agent.state !== 'waiting_in_bay') {
    const oppositeSign = oncoming.lateralOffsetM >= 0 ? -1 : 1;
    const passOffset = oncoming.inPassingBay ? oppositeSign * 0.95 : oppositeSign * 0.75;
    return {
      nextState: 'cruising',
      targetSpeedMs: Math.min(agent.maxCruiseMs, 4.8),
      targetLateralOffsetM: passOffset,
      targetBayId: null,
      targetBaySNorm: null,
      targetBaySegmentId: null,
      targetBayWidthM: agentSample.widthM,
      targetBaySide: 'wall',
      reversing: false,
      braking: false,
      hazardLights: false,
      flashingHeadlights: true,
      hornActive: false,
    };
  }

  // If currently waiting in bay, stay put until oncoming clears well past the bay
  if (agent.state === 'waiting_in_bay') {
    const clearThresholdM = agent.lengthM * 0.65 + 10;
    if (approachDistM > -clearThresholdM && approachDistM <= conflictDistanceM + 12) {
      return {
        nextState: 'waiting_in_bay',
        targetSpeedMs: 0,
        targetLateralOffsetM: agent.targetLateralOffsetM,
        targetBayId: agent.targetBayId,
        targetBaySNorm: agent.targetBaySNorm,
        targetBaySegmentId: agent.targetBaySegmentId,
        targetBayWidthM: agent.targetBayWidthM,
        targetBaySide: agent.targetBaySide,
        reversing: false,
        braking: true,
        hazardLights: true,
        flashingHeadlights: approachDistM > 18,
        hornActive: false,
      };
    }
  }

  if (!conflictActive) {
    return {
      nextState: 'cruising',
      targetSpeedMs: agent.maxCruiseMs,
      targetLateralOffsetM: 0,
      targetBayId: null,
      targetBaySNorm: null,
      targetBaySegmentId: null,
      targetBayWidthM: agentSample.widthM,
      targetBaySide: 'wall',
      reversing: false,
      braking: false,
      hazardLights: false,
      flashingHeadlights: false,
      hornActive: false,
    };
  }

  // Initial signaling pulse on blind corner or first 1.2s of standoff
  const hornActive =
    agent.conflictAgeS < 0.75 || (isBlindCorner && agent.conflictAgeS < 1.35);

  // For AI vs AI on same segment, deterministic tie-breaker:
  // Lower-ID AI holds/creeps while higher-ID AI yields into bay, preventing dual-reverse oscillations.
  if (!oncoming.isPlayer && agent.id < oncoming.id && (approachDistM > 22 || oncoming.isYieldingOrReversing)) {
    const holdStopped = approachDistM <= 26;
    return {
      nextState: 'signaling_conflict',
      targetSpeedMs: holdStopped ? 0 : Math.min(agent.maxCruiseMs * 0.55, 4.5),
      targetLateralOffsetM: 0,
      targetBayId: null,
      targetBaySNorm: null,
      targetBaySegmentId: null,
      targetBayWidthM: agentSample.widthM,
      targetBaySide: 'wall',
      reversing: false,
      braking: holdStopped,
      hazardLights: false,
      flashingHeadlights: true,
      hornActive,
    };
  }

  // Evaluate bays on current segment
  const { bayAhead, bayBehind } = findBaysAheadAndBehind(
    segment,
    agent.sNorm,
    agent.direction,
  );

  // Check if bayAhead is reachable before meeting the oncoming vehicle
  const safetyMeetingMarginM = agent.lengthM * 0.6 + oncoming.lengthM * 0.6 + 8;
  const bayAheadReachable =
    bayAhead !== null &&
    bayAhead.distanceM <= 55 &&
    bayAhead.distanceM < Math.max(0, approachDistM - safetyMeetingMarginM);

  // If already committed to reversing_to_bay, keep reversing into that bay/turnout unless reached
  if (agent.state === 'reversing_to_bay' && agent.targetBaySNorm !== null) {
    const remainingBackM = Math.abs(
      signedSegmentDistanceM(segment.lengthM, agent.sNorm, agent.targetBaySNorm, agent.direction),
    );
    const bayLat = computeBayLateralOffset(
      agentSample,
      agent.targetBaySide,
      agent.targetBayWidthM,
      agent.widthM,
    );
    if (remainingBackM <= 4.0) {
      return {
        nextState: 'waiting_in_bay',
        targetSpeedMs: 0,
        targetLateralOffsetM: bayLat,
        targetBayId: agent.targetBayId,
        targetBaySNorm: agent.targetBaySNorm,
        targetBaySegmentId: agent.targetBaySegmentId,
        targetBayWidthM: agent.targetBayWidthM,
        targetBaySide: agent.targetBaySide,
        reversing: false,
        braking: true,
        hazardLights: true,
        flashingHeadlights: approachDistM > 18,
        hornActive: false,
      };
    }
    const reverseSpeedMs = Math.min(3.8, Math.max(1.8, remainingBackM * 0.35));
    return {
      nextState: 'reversing_to_bay',
      targetSpeedMs: reverseSpeedMs,
      targetLateralOffsetM: remainingBackM <= 14 ? bayLat : 0,
      targetBayId: agent.targetBayId,
      targetBaySNorm: agent.targetBaySNorm,
      targetBaySegmentId: agent.targetBaySegmentId,
      targetBayWidthM: agent.targetBayWidthM,
      targetBaySide: agent.targetBaySide,
      reversing: true,
      braking: false,
      hazardLights: true,
      flashingHeadlights: true,
      hornActive: false,
    };
  }

  // Option A: Pull forward into bayAhead
  if (bayAheadReachable && bayAhead) {
    const bayLat = computeBayLateralOffset(
      agentSample,
      bayAhead.side,
      bayAhead.bayWidthM,
      agent.widthM,
    );
    if (bayAhead.distanceM <= 4.2 || agentSample.activeBayId === bayAhead.id) {
      return {
        nextState: 'waiting_in_bay',
        targetSpeedMs: 0,
        targetLateralOffsetM: bayLat,
        targetBayId: bayAhead.id,
        targetBaySNorm: bayAhead.segmentId === segment.id ? bayAhead.sNorm : null,
        targetBaySegmentId: bayAhead.segmentId,
        targetBayWidthM: bayAhead.bayWidthM,
        targetBaySide: bayAhead.side,
        reversing: false,
        braking: true,
        hazardLights: true,
        flashingHeadlights: approachDistM > 18,
        hornActive: false,
      };
    }
    const approachBaySpeed = Math.min(
      agent.maxCruiseMs * 0.72,
      Math.max(3.0, bayAhead.distanceM * 0.38),
    );
    return {
      nextState: 'yielding_to_bay',
      targetSpeedMs: approachBaySpeed,
      targetLateralOffsetM: bayAhead.distanceM <= 16 ? bayLat : 0,
      targetBayId: bayAhead.id,
      targetBaySNorm: bayAhead.sNorm,
      targetBaySegmentId: bayAhead.segmentId,
      targetBayWidthM: bayAhead.bayWidthM,
      targetBaySide: bayAhead.side,
      reversing: false,
      braking: agent.speedMs > approachBaySpeed + 0.5,
      hazardLights: false,
      flashingHeadlights: true,
      hornActive,
    };
  }

  // Option B: Reverse smoothly into bayBehind
  if (bayBehind) {
    const bayLat = computeBayLateralOffset(
      agentSample,
      bayBehind.side,
      bayBehind.bayWidthM,
      agent.widthM,
    );
    if (bayBehind.distanceM <= 4.0) {
      return {
        nextState: 'waiting_in_bay',
        targetSpeedMs: 0,
        targetLateralOffsetM: bayLat,
        targetBayId: bayBehind.id,
        targetBaySNorm: bayBehind.sNorm,
        targetBaySegmentId: bayBehind.segmentId,
        targetBayWidthM: bayBehind.bayWidthM,
        targetBaySide: bayBehind.side,
        reversing: false,
        braking: true,
        hazardLights: true,
        flashingHeadlights: approachDistM > 18,
        hornActive: false,
      };
    }
    const reverseSpeedMs = Math.min(3.8, Math.max(1.8, bayBehind.distanceM * 0.35));
    return {
      nextState: 'reversing_to_bay',
      targetSpeedMs: reverseSpeedMs,
      targetLateralOffsetM: bayBehind.distanceM <= 14 ? bayLat : 0,
      targetBayId: bayBehind.id,
      targetBaySNorm: bayBehind.sNorm,
      targetBaySegmentId: bayBehind.segmentId,
      targetBayWidthM: bayBehind.bayWidthM,
      targetBaySide: bayBehind.side,
      reversing: true,
      braking: false,
      hazardLights: true,
      flashingHeadlights: true,
      hornActive,
    };
  }

  // Option C: Upstream-junction fallback when NO passing bay exists behind on the current segment
  const upstreamSNorm = agent.direction === 1 ? 0.02 : 0.98;
  const upstreamNodeId = agent.direction === 1 ? segment.fromNodeId : segment.toNodeId;
  const fallbackDistM = Math.abs(
    signedSegmentDistanceM(segment.lengthM, agent.sNorm, upstreamSNorm, agent.direction),
  );
  const fallbackBayId = `junction-turnout:${upstreamNodeId}`;
  const fallbackLat = computeBayLateralOffset(agentSample, 'wall', 6.8, agent.widthM);

  if (fallbackDistM <= 4.0) {
    return {
      nextState: 'waiting_in_bay',
      targetSpeedMs: 0,
      targetLateralOffsetM: fallbackLat,
      targetBayId: fallbackBayId,
      targetBaySNorm: upstreamSNorm,
      targetBaySegmentId: segment.id,
      targetBayWidthM: 6.8,
      targetBaySide: 'wall',
      reversing: false,
      braking: true,
      hazardLights: true,
      flashingHeadlights: approachDistM > 18,
      hornActive: false,
    };
  }

  // If close to oncoming or oncoming hasn't yielded, begin reversing smoothly to upstream junction turnout
  if (approachDistM <= 75) {
    return {
      nextState: 'reversing_to_bay',
      targetSpeedMs: Math.min(3.6, Math.max(1.8, fallbackDistM * 0.32)),
      targetLateralOffsetM: fallbackDistM <= 14 ? fallbackLat : 0,
      targetBayId: fallbackBayId,
      targetBaySNorm: upstreamSNorm,
      targetBaySegmentId: segment.id,
      targetBayWidthM: 6.8,
      targetBaySide: 'wall',
      reversing: true,
      braking: false,
      hazardLights: true,
      flashingHeadlights: true,
      hornActive,
    };
  }

  // Initial detection >= 75m: flash headlights, sound horn, slow down to signal conflict
  return {
    nextState: 'signaling_conflict',
    targetSpeedMs: Math.min(agent.maxCruiseMs * 0.4, 3.2),
    targetLateralOffsetM: 0,
    targetBayId: fallbackBayId,
    targetBaySNorm: upstreamSNorm,
    targetBaySegmentId: segment.id,
    targetBayWidthM: 6.8,
    targetBaySide: 'wall',
    reversing: false,
    braking: true,
    hazardLights: false,
    flashingHeadlights: true,
    hornActive,
  };
}

/**
 * Class wrapper managing conflict timers, spline history recording, and platoon spacing.
 */
export class PassingBayNegotiator {
  private readonly conflictDistanceM: number;
  private readonly platoonSpacingM: number;
  private readonly maxHistoryPoints: number;

  constructor(
    conflictDistanceM = DEFAULT_CONFLICT_DISTANCE_M,
    platoonSpacingM = DEFAULT_PLATOON_SPACING_M,
    maxHistoryPoints = 120,
  ) {
    this.conflictDistanceM = conflictDistanceM;
    this.platoonSpacingM = Math.max(18, platoonSpacingM);
    this.maxHistoryPoints = maxHistoryPoints;
  }

  public recordHistory(agent: NegotiableAgentState): void {
    const last = agent.splineHistory[agent.splineHistory.length - 1];
    if (
      !last ||
      last.segmentId !== agent.segmentId ||
      Math.abs(last.sNorm - agent.sNorm) >= 0.0025
    ) {
      agent.splineHistory.push({ segmentId: agent.segmentId, sNorm: agent.sNorm });
      if (agent.splineHistory.length > this.maxHistoryPoints) {
        agent.splineHistory.shift();
      }
    }
  }

  public negotiateAgent(
    agent: NegotiableAgentState,
    agentSample: RoadSample,
    segment: RoadSegment,
    oncoming: OncomingTarget | null,
    approachDistM: number,
    dt: number,
  ): ConflictDecision {
    const inBlindCorner = segment.blindCornerZones.some(
      (z) => agent.sNorm >= z.sStart && agent.sNorm <= z.sEnd,
    );

    if (!oncoming) {
      agent.conflictAgeS = 0;
      if (agent.state === 'waiting_in_bay') {
        agent.clearWaitS += dt;
        if (agent.clearWaitS < 0.8) {
          return {
            nextState: 'waiting_in_bay',
            targetSpeedMs: 0,
            targetLateralOffsetM: agent.targetLateralOffsetM,
            targetBayId: agent.targetBayId,
            targetBaySNorm: agent.targetBaySNorm,
            targetBaySegmentId: agent.targetBaySegmentId,
            targetBayWidthM: agent.targetBayWidthM,
            targetBaySide: agent.targetBaySide,
            reversing: false,
            braking: true,
            hazardLights: true,
            flashingHeadlights: false,
            hornActive: false,
          };
        }
      }
      agent.clearWaitS = 0;
      return {
        nextState: 'cruising',
        targetSpeedMs: agent.maxCruiseMs,
        targetLateralOffsetM: 0,
        targetBayId: null,
        targetBaySNorm: null,
        targetBaySegmentId: null,
        targetBayWidthM: agentSample.widthM,
        targetBaySide: 'wall',
        reversing: false,
        braking: false,
        hazardLights: false,
        flashingHeadlights: false,
        hornActive: false,
      };
    }

    agent.conflictAgeS += dt;
    agent.clearWaitS = 0;

    return evaluateSingleLaneConflict({
      agent,
      agentSample,
      segment,
      oncoming,
      approachDistM,
      conflictDistanceM: this.conflictDistanceM,
      isBlindCorner: inBlindCorner,
    });
  }

  /**
   * Enforces >= 18 m platoon convoy spacing between trailing AI vehicles moving in the same direction
   * behind another AI (especially when the lead AI is yielding or reversing to a bay).
   */
  public applyPlatoonSpacing(
    agent: NegotiableAgentState,
    sameDirPeers: ReadonlyArray<{ agent: NegotiableAgentState; gapAheadM: number }>,
    currentTargetSpeedMs: number,
  ): { cappedSpeedMs: number; braking: boolean } {
    if (agent.reversing) {
      return { cappedSpeedMs: currentTargetSpeedMs, braking: false };
    }

    let cappedSpeedMs = currentTargetSpeedMs;
    let braking = false;

    for (const peer of sameDirPeers) {
      if (peer.agent.id === agent.id) continue;
      const minGapM =
        (agent.lengthM + peer.agent.lengthM) * 0.5 + this.platoonSpacingM;
      if (peer.gapAheadM > 0 && peer.gapAheadM < minGapM + 8) {
        if (peer.gapAheadM <= minGapM) {
          cappedSpeedMs = 0;
          braking = true;
        } else {
          const factor = (peer.gapAheadM - minGapM) / 8;
          const leadSpeed = peer.agent.reversing ? 0 : Math.max(0, peer.agent.speedMs);
          const safeSpeed = Math.max(0, leadSpeed * 0.85 * factor);
          if (cappedSpeedMs > safeSpeed) {
            cappedSpeedMs = safeSpeed;
            braking = true;
          }
        }
      }
    }

    return { cappedSpeedMs, braking };
  }
}

export function getPassingBayById(
  segment: RoadSegment,
  bayId: string | null,
): PassingBaySpec | null {
  if (!bayId) return null;
  return segment.passingBays.find((b) => b.id === bayId) ?? null;
}

// Pack a reversing queue in its existing road order. Reserve both tapered ends
// and leave a bumper gap. Positions are metres along the road, never pose writes.
export function sharedBaySlot(
  bay: PassingBaySpec,
  agent: NegotiableAgentState,
  peers: readonly NegotiableAgentState[],
): number | null {
  const queue = peers.filter(p => p !== agent && p.segmentId === agent.segmentId &&
    p.targetBayId === bay.id && (p.state === 'reversing_to_bay' || p.state === 'waiting_in_bay'));
  if (!queue.length || queue.some(p => p.direction !== agent.direction)) return null;
  queue.push(agent);
  queue.sort((a, b) => a.sNorm - b.sNorm || a.id.localeCompare(b.id));
  const gap = 2;
  const span = queue.reduce((m, p) => m + p.lengthM, 0) + gap * (queue.length - 1);
  if (span > bay.lengthM * 0.6) return null;
  let edge = -span / 2;
  for (const p of queue) {
    if (p === agent) return edge + p.lengthM / 2;
    edge += p.lengthM + gap;
  }
  return null;
}
