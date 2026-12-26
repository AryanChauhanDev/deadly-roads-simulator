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
  /** Seconds spent stopped in a head-on standoff (side-pass attempted, no progress). */
  standoffS: number;
  /** Seconds left of having to back away: in the way of a reversing vehicle, or held by the player's body. */
  makeRoomS?: number;
  /** No road behind on its route: it can back up no further than the turnout here. */
  atRouteStart?: boolean;
  /** Road curvature (1/m) here: on a bend long bodies need more room side by side. */
  roadCurvature?: number;
  /** Seconds parked out of the way while a stopped player still has no room to pass. */
  noPassS?: number;
  /** Seconds held still by the player's body. */
  blockedS?: number;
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
  /** Body width for side-pass geometry; defaults to a heavy truck (2.5 m). */
  widthM?: number;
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

export const DEFAULT_CONFLICT_DISTANCE_M = 115;
/** M5 de-cluster: same-direction AI keeps at least this bumper gap (was 18). */
export const DEFAULT_PLATOON_SPACING_M = 30;
export const PLAYER_YIELD_LATERAL_M = 1.45;
export const SINGLE_LANE_WIDTH_THRESHOLD_M = 5.4;

/**
 * M5 side-pass negotiation (Aryan playtest: "AI should NOT reverse every
 * time, should try to pass from the side"). On a head-on the AI FIRST edges
 * over toward its left shoulder / bay mouth and crawls past when the
 * combined width allows; reversing to a bay is the LAST resort, only when
 * side-pass is geometrically impossible AND a stopped standoff persists.
 *
 * Shoulder allowances model Himalayan shelf roads: the mountain-wall side
 * has a usable ditch/shelf margin, the valley (cliff) side almost none, so
 * the lateral target is always capped to the safe road edge — the AI never
 * edges off the cliff lip.
 */
export const SIDE_PASS_CLEARANCE_M = 0.22;
export const WALL_SHOULDER_M = 1.45;
export const VALLEY_SHOULDER_M = 0.35;
export const SIDE_PASS_CRAWL_MS = 2.6;
/** Stopped-standoff seconds before reversing becomes the last resort. */
export const REVERSE_STANDOFF_PLAYER_S = 4.5;
export const REVERSE_STANDOFF_AI_S = 3.0;
/** Stopped seconds an oncoming driver gets to use the room there is before the AI backs out. */
export const ROOM_REFUSED_S = 8;
/** A player stopped this long in front of a parked AI cannot get by there. */
export const NO_PASS_S = 20;
/** Turn in this far before a bay: later leaves the vehicle parked at an angle, nose in the road. */
export const BAY_TURN_IN_M = 22;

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
  sample: Pick<RoadSample, 'cliffSide'>,
  baySide: 'wall' | 'valley',
  bayWidthM: number,
  vehicleWidthM: number,
): number {
  const halfAvailable = Math.max(1.4, (bayWidthM - vehicleWidthM) * 0.44);
  const magnitude = Math.min(3.1, halfAvailable);
  const wallSign = wallSignFor(sample.cliffSide);
  const sideMultiplier = baySide === 'wall' ? wallSign : (-wallSign as 1 | -1);
  return sideMultiplier * magnitude;
}

/**
 * Lateral sign of the mountain-wall side. In RoadSample, `right` points to
 * the right of increasing sNorm, so cliffSide 'right' means the wall is at
 * negative lateral offset.
 */
export function wallSignFor(cliffSide: RoadSample['cliffSide']): 1 | -1 {
  return cliffSide === 'left' ? 1 : -1;
}

/**
 * Distance from the driving line to the road edge on the given side. A passing bay
 * widens the road on one side only, so the two edges are not equally far away.
 */
export function roadEdgeM(road: Pick<RoadSample, 'widthM' | 'shelfOffsetM'>, sideSign: number): number {
  return road.widthM * 0.5 + Math.sign(sideSign) * (road.shelfOffsetM ?? 0);
}

/** Usable shoulder margin beyond the road edge on the given lateral side. */
export function shoulderAllowanceM(
  sideSign: 1 | -1,
  cliffSide: RoadSample['cliffSide'],
): number {
  if (cliffSide === 'both') return 0.3;
  if (cliffSide === 'none') return 0.85;
  return sideSign === wallSignFor(cliffSide) ? WALL_SHOULDER_M : VALLEY_SHOULDER_M;
}

/**
 * Furthest safe centreline offset toward `sideSign`: body edge stays within
 * road edge + shoulder allowance (never past the cliff lip on valley side).
 */
export function maxSafeLateralOffsetM(params: {
  roadWidthM: number;
  shelfOffsetM?: number;
  vehicleWidthM: number;
  sideSign: 1 | -1;
  cliffSide: RoadSample['cliffSide'];
}): number {
  const room =
    roadEdgeM({ widthM: params.roadWidthM, shelfOffsetM: params.shelfOffsetM }, params.sideSign) +
    shoulderAllowanceM(params.sideSign, params.cliffSide) -
    params.vehicleWidthM * 0.5 -
    0.1;
  return Math.max(0, Math.min(2.6, room));
}

export interface SidePassPlan {
  /** Combined width allows both vehicles to squeeze past each other. */
  feasible: boolean;
  /** Where the agent edges over to (signed lateral offset). */
  targetLateralOffsetM: number;
  /** Centre-to-centre lateral separation needed to pass without clipping. */
  requiredSeparationM: number;
  /** Separation expected once both sides have edged over. */
  expectedSeparationM: number;
  /** Road width + both shoulder allowances. */
  usableWidthM: number;
}

/**
 * Pure side-pass geometry. The agent edges to its left (India keep-left),
 * or opposite the oncoming vehicle if that vehicle has already edged well
 * over. Feasibility assumes the oncoming vehicle also edges toward its own
 * left (fully for AI, partially for the player); the caller still guards
 * actual separation at close range so the AI never clips through anyone.
 */
export function computeSidePassPlan(params: {
  roadWidthM: number;
  shelfOffsetM?: number;
  cliffSide: RoadSample['cliffSide'];
  agentDirection: 1 | -1;
  agentWidthM: number;
  oncomingWidthM: number;
  oncomingLateralOffsetM: number;
  oncomingIsPlayer: boolean;
  /** Extra room the two bodies take on a bend. */
  bendSwingM?: number;
}): SidePassPlan {
  const leftSign = (-params.agentDirection) as 1 | -1;
  const sideSign: 1 | -1 =
    Math.abs(params.oncomingLateralOffsetM) >= 0.55
      ? ((params.oncomingLateralOffsetM >= 0 ? -1 : 1) as 1 | -1)
      : leftSign;
  const agentOffset = maxSafeLateralOffsetM({
    roadWidthM: params.roadWidthM,
    shelfOffsetM: params.shelfOffsetM,
    vehicleWidthM: params.agentWidthM,
    sideSign,
    cliffSide: params.cliffSide,
  });
  const targetLateralOffsetM = sideSign * agentOffset;

  // Oncoming travels opposite, so its left is the opposite lateral sign.
  const oncomingLeftSign = params.agentDirection;
  const oncomingMax = maxSafeLateralOffsetM({
    roadWidthM: params.roadWidthM,
    shelfOffsetM: params.shelfOffsetM,
    vehicleWidthM: params.oncomingWidthM,
    sideSign: oncomingLeftSign,
    cliffSide: params.cliffSide,
  });
  const cooperation = params.oncomingIsPlayer ? 0.9 : 0.95;
  let expectedOncomingLat: number;
  if (
    Math.abs(params.oncomingLateralOffsetM) >= 0.35 &&
    Math.sign(params.oncomingLateralOffsetM) !== oncomingLeftSign
  ) {
    // Edged toward the agent's side (e.g. into a bay there): take as final.
    expectedOncomingLat = params.oncomingLateralOffsetM;
  } else {
    // Centred or edging correctly toward its left: credit it with edging
    // (nearly) fully over by the time we meet. The close-range guard in
    // the evaluator still stops the AI if that room never materializes.
    expectedOncomingLat =
      oncomingLeftSign *
      Math.max(Math.abs(params.oncomingLateralOffsetM), oncomingMax * cooperation);
  }

  const requiredSeparationM =
    (params.agentWidthM + params.oncomingWidthM) * 0.5 + SIDE_PASS_CLEARANCE_M + (params.bendSwingM ?? 0);
  const expectedSeparationM = Math.abs(targetLateralOffsetM - expectedOncomingLat);
  const usableWidthM =
    params.roadWidthM +
    shoulderAllowanceM(1, params.cliffSide) +
    shoulderAllowanceM(-1, params.cliffSide);
  return {
    feasible: expectedSeparationM >= requiredSeparationM - 1e-6,
    targetLateralOffsetM,
    requiredSeparationM,
    expectedSeparationM,
    usableWidthM,
  };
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
 * Handles (M5 order):
 *  - Oncoming detection <= 95 m on widthM < 5.0 m
 *  - Player-yields-first (lateralOffset >= 1.6 m or inside bay)
 *  - SIDE-PASS FIRST: edge over to the shoulder/bay mouth and crawl past
 *    whenever combined width allows — never reverse in that case
 *  - Pull forward into a reachable bayAhead when side-pass is impossible
 *  - Edge over and hold, giving the oncoming vehicle room, while a stopped
 *    standoff builds up
 *  - Reversing to bayBehind / upstream junction ONLY as last resort after
 *    the standoff timeout (geometry impossible + nobody can pass)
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


  // Check if oncoming vehicle has already yielded into a passing bay or well off centerline.
  // Use gentle hysteresis (1.60 m enter / 1.25 m exit) so lights & brakes never flicker when
  // the oncoming driver hovers right around the threshold.
  const yieldThresholdM =
    agent.state === 'cruising' ? PLAYER_YIELD_LATERAL_M - 0.35 : PLAYER_YIELD_LATERAL_M;
  const oncomingYielded =
    oncoming.inPassingBay || Math.abs(oncoming.lateralOffsetM) >= yieldThresholdM;

  // Side-pass geometry for the road width at the agent right now.
  const oncomingWidthM = oncoming.widthM ?? 2.5;
  // A straight body on an arc of radius r bulges off the line by L²/8r.
  const bendSwingM = ((agent.lengthM ** 2 + oncoming.lengthM ** 2) * (agent.roadCurvature ?? 0)) / 8;
  const sidePassPlan = computeSidePassPlan({
    bendSwingM,
    roadWidthM: agentSample.widthM,
    shelfOffsetM: agentSample.shelfOffsetM,
    cliffSide: agentSample.cliffSide,
    agentDirection: agent.direction,
    agentWidthM: agent.widthM,
    oncomingWidthM,
    oncomingLateralOffsetM: oncoming.lateralOffsetM,
    oncomingIsPlayer: oncoming.isPlayer,
  });
  const actualSeparationM = Math.abs(agent.lateralOffsetM - oncoming.lateralOffsetM);
  const separationOk = actualSeparationM >= sidePassPlan.requiredSeparationM - 0.12;

  // There is room if the other driver edges over. When they have had time to and
  // did not, waiting longer only locks both in: back out below.
  // Between two AIs the lower ID still holds, so they never both reverse.
  const makeRoom = (agent.makeRoomS ?? 0) > 0;
  const roomRefused =
    makeRoom ||
    (!separationOk &&
      // Round a bend the road distance is longer than the gap; there, only when truly held.
      approachDistM <= (Math.abs(agent.speedMs) < 0.45 || agent.state === 'reversing_to_bay' ? 45 : 30) &&
      agent.standoffS > ROOM_REFUSED_S &&
      (oncoming.isPlayer || agent.id > oncoming.id));

  if (oncomingYielded && !roomRefused && agent.state !== 'reversing_to_bay' && agent.state !== 'waiting_in_bay') {
    const oppositeSign = oncoming.lateralOffsetM >= 0 ? -1 : 1;
    const safeOppositeOffset = maxSafeLateralOffsetM({
      roadWidthM: agentSample.widthM,
      shelfOffsetM: agentSample.shelfOffsetM,
      vehicleWidthM: agent.widthM,
      sideSign: oppositeSign as 1 | -1,
      cliffSide: agentSample.cliffSide,
    });
    const passOffset =
      oppositeSign *
      Math.min(
        safeOppositeOffset,
        Math.max(
          oncoming.inPassingBay ? 0.95 : 0.78,
          // Extra room because bodies swing on a bend; the road-edge limit above still applies.
          sidePassPlan.requiredSeparationM + 0.3 - Math.abs(oncoming.lateralOffsetM),
        ),
      );
    // Smooth approach curve instead of fixed step speed when easing past a yielded vehicle.
    const smoothPassSpeedMs = Math.min(
      agent.maxCruiseMs,
      Math.max(2.6, Math.min(5.2, 2.2 + Math.max(0, approachDistM) * 0.085)),
    );
    return {
      nextState: 'cruising',
      targetSpeedMs: smoothPassSpeedMs,
      targetLateralOffsetM: passOffset,
      targetBayId: null,
      targetBaySNorm: null,
      targetBaySegmentId: null,
      targetBayWidthM: agentSample.widthM,
      targetBaySide: 'wall',
      reversing: false,
      braking: agent.speedMs > smoothPassSpeedMs + 0.6,
      hazardLights: false,
      flashingHeadlights: approachDistM > 8 && approachDistM < 65,
      hornActive: false,
    };
  }

  // If currently waiting in bay, stay put until oncoming clears well past the bay
  if (agent.state === 'waiting_in_bay' && !((agent.makeRoomS ?? 0) > 0)) {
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

  // A wide stretch still needs negotiating when the two would meet body to body. Backing out is
  // carried through to the bay: turning round at the first gap only blocks both again.
  const conflictActive =
    approachDistM >= -4 &&
    approachDistM <= conflictDistanceM &&
    (makeRoom || agent.state === 'reversing_to_bay' || agentSample.widthM < SINGLE_LANE_WIDTH_THRESHOLD_M || (!separationOk && approachDistM <= 45));

  if (!conflictActive) {
    // Wide section / passing-bay width: no negotiation needed, but still
    // edge over while passing so the two bodies never overlap laterally.
    if (
      approachDistM >= -14 &&
      approachDistM <= 70 &&
      agent.state !== 'reversing_to_bay' &&
      agent.state !== 'waiting_in_bay' &&
      // Room made by edging over is lost again by returning to the middle before both are past.
      (!separationOk || Math.abs(oncoming.lateralOffsetM) < sidePassPlan.requiredSeparationM + 0.1)
    ) {
      const alongsideBlocked = approachDistM < 0 && !separationOk;
      return {
        nextState: 'cruising',
        // Past the player's middle, stopping only blocks both; their body itself is guarded elsewhere.
        targetSpeedMs: alongsideBlocked ? (oncoming.isPlayer ? 1.5 : 0) : Math.min(agent.maxCruiseMs, 4.6),
        targetLateralOffsetM: sidePassPlan.targetLateralOffsetM,
        targetBayId: null,
        targetBaySNorm: null,
        targetBaySegmentId: null,
        targetBayWidthM: agentSample.widthM,
        targetBaySide: 'wall',
        reversing: false,
        braking: alongsideBlocked,
        hazardLights: alongsideBlocked,
        flashingHeadlights: approachDistM > 0,
        hornActive: false,
      };
    }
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
      targetLateralOffsetM: remainingBackM <= BAY_TURN_IN_M ? bayLat : 0,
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

  // --- M5 SIDE-PASS FIRST -------------------------------------------------
  // A nearby bay mouth on the side we edge toward widens the usable road.
  let plan = sidePassPlan;
  if (!plan.feasible) {
    const nearbyBay =
      bayAhead && bayAhead.distanceM <= 30
        ? bayAhead
        : bayBehind && bayBehind.distanceM <= 30
          ? bayBehind
          : null;
    if (nearbyBay) {
      const baySideSign =
        nearbyBay.side === 'wall'
          ? wallSignFor(agentSample.cliffSide)
          : (-wallSignFor(agentSample.cliffSide) as 1 | -1);
      if (Math.sign(plan.targetLateralOffsetM) === baySideSign || plan.targetLateralOffsetM === 0) {
        // The extra width is all on the bay's side; the other edge does not move.
        const bayRoadM = Math.max(agentSample.widthM, nearbyBay.bayWidthM * 0.85);
        plan = computeSidePassPlan({
          bendSwingM,
          roadWidthM: bayRoadM,
          shelfOffsetM: (agentSample.shelfOffsetM ?? 0) + (baySideSign * (bayRoadM - agentSample.widthM)) / 2,
          cliffSide: agentSample.cliffSide,
          agentDirection: agent.direction,
          agentWidthM: agent.widthM,
          oncomingWidthM,
          oncomingLateralOffsetM: oncoming.lateralOffsetM,
          oncomingIsPlayer: oncoming.isPlayer,
        });
      }
    }
  }

  // Edge-over crawl shared by feasible side-pass and impossible-geometry
  // standoff hold: smooth continuous deceleration ramp so AI behaves like a
  // real mountain driver easing onto the shoulder instead of jerky step braking.
  const edgeOverDecision = (): ConflictDecision => {
    let speedMs: number;
    if (approachDistM > 42) {
      // Gradually slow from ~65% cruise down toward ~3.4 m/s as we reach 42 m.
      const t = Math.min(1, (approachDistM - 42) / 48);
      speedMs = Math.min(agent.maxCruiseMs * 0.68, 3.2 + t * 2.6);
    } else if (separationOk) {
      // Smoothly crawl past once lateral clearance exists.
      speedMs = approachDistM < 22 ? SIDE_PASS_CRAWL_MS : 1.7 + ((approachDistM - 22) / 20) * 1.4;
    } else if (approachDistM > 17) {
      // Smooth linear ramp down to crawl while both vehicles edge sideways.
      const t = Math.max(0, (approachDistM - 17) / 25);
      speedMs = Math.max(1.2, 1.2 + t * 1.8);
    } else {
      speedMs = 0; // guard stop: never clip through insufficient width
    }
    return {
      nextState: 'signaling_conflict',
      targetSpeedMs: speedMs,
      targetLateralOffsetM: plan.targetLateralOffsetM,
      targetBayId: null,
      targetBaySNorm: null,
      targetBaySegmentId: null,
      targetBayWidthM: agentSample.widthM,
      targetBaySide: 'wall',
      reversing: false,
      braking: speedMs === 0 || agent.speedMs > speedMs + 0.45,
      hazardLights: speedMs === 0,
      flashingHeadlights: approachDistM > 10,
      hornActive,
    };
  };

  if (plan.feasible && !roomRefused) {
    return edgeOverDecision();
  }

  // --- Side-pass geometrically impossible --------------------------------
  // Option A below (forward into bayAhead) is still preferred over any
  // reversing. Reversing is unlocked only after a stopped standoff, so the
  // oncoming vehicle first gets room and a chance to edge over / yield.
  const reverseStandoffLimitS = oncoming.isPlayer
    ? approachDistM < 12
      ? 3.5
      : REVERSE_STANDOFF_PLAYER_S
    : agent.id > oncoming.id
      ? REVERSE_STANDOFF_AI_S
      : 18; // AI-vs-AI: lower ID holds edged-over; ultimate deadlock escape only
  const reverseAllowed = roomRefused || agent.standoffS > reverseStandoffLimitS;

  // Option A: Pull forward into bayAhead
  if (bayAheadReachable && bayAhead && !makeRoom) {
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
      targetLateralOffsetM: bayAhead.distanceM <= BAY_TURN_IN_M ? bayLat : 0,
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

  // Not yet a proven standoff: edge over, slow/stop, give them room.
  // (Also covers AI-vs-AI lower-ID hold, preventing dual-reverse deadlock.)
  if (!reverseAllowed) {
    return edgeOverDecision();
  }

  // Option B (LAST RESORT): Reverse smoothly into bayBehind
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
      targetLateralOffsetM: bayBehind.distanceM <= BAY_TURN_IN_M ? bayLat : 0,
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
  // With the turnout already needed by another vehicle, go on back past the junction.
  const turnoutS = makeRoom && !agent.atRouteStart ? -0.06 : 0.02;
  const upstreamSNorm = agent.direction === 1 ? turnoutS : 1 - turnoutS;
  const upstreamNodeId = agent.direction === 1 ? segment.fromNodeId : segment.toNodeId;
  const fallbackDistM = Math.abs(
    signedSegmentDistanceM(segment.lengthM, agent.sNorm, upstreamSNorm, agent.direction),
  );
  const fallbackBayId = `junction-turnout:${upstreamNodeId}`;
  const fallbackLat = computeBayLateralOffset(agentSample, 'wall', 6.8, agent.widthM);

  const atRoadEnd =
    agent.atRouteStart === true && (agent.direction === 1 ? agent.sNorm <= 0.02 : agent.sNorm >= 0.98);
  if (fallbackDistM <= 4.0 || atRoadEnd) {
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
  // A vehicle backing into this one needs the space now, however far off the player is.
  if (approachDistM <= 75 || makeRoom) {
    return {
      nextState: 'reversing_to_bay',
      targetSpeedMs: Math.min(3.6, Math.max(1.8, fallbackDistM * 0.32)),
      targetLateralOffsetM: fallbackDistM <= BAY_TURN_IN_M ? fallbackLat : 0,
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

  // Still far apart: flash headlights, sound horn, slow down edged-over
  return {
    nextState: 'signaling_conflict',
    targetSpeedMs: Math.min(agent.maxCruiseMs * 0.4, 3.2),
    targetLateralOffsetM: plan.targetLateralOffsetM,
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


/** IDM-lite same-direction following: smooth approach, full stop at min bumper gap, never ram. */
export function computeFollowSpeedMs(params:{gapM:number;leadSpeedMs:number;desiredMs:number;minGapM?:number}):{speedMs:number;braking:boolean}{
  const minGap=params.minGapM??6;
  const gap=params.gapM;
  if(gap<=minGap) return {speedMs:0,braking:true};
  // comfortable braking distance envelope (a=2.2 m/s^2) plus lead speed
  const envelope=Math.max(0,params.leadSpeedMs)+Math.sqrt(2*2.2*Math.max(0,gap-minGap));
  const speedMs=Math.min(params.desiredMs,envelope);
  return {speedMs,braking:speedMs<params.desiredMs-0.6};
}
/** Curve + gradient speed cap. angleRad = tangent turn over lookaheadM. */
export function computeCurveGradientSpeedMs(params:{cruiseMs:number;tangentAngleRad:number;lookaheadM:number;gradientPctAlongTravel:number}):number{
  const curvature=params.lookaheadM>0?Math.abs(params.tangentAngleRad)/params.lookaheadM:0;
  let cap=params.cruiseMs;
  if(curvature>1e-4){ cap=Math.min(cap,Math.sqrt(1.55/curvature)); } // ~0.16g lateral, heavy vehicle
  const g=params.gradientPctAlongTravel;
  if(g>4) cap*=Math.max(0.45,1-(g-4)*0.035);       // climbing: slow
  else if(g<-6) cap=Math.min(cap,params.cruiseMs*0.72); // steep descent: engine-brake pace
  return Math.max(2.2,Math.min(params.cruiseMs,cap));
}
/** India keep-left offset on a single lane (right vector points right of increasing sNorm). */
export function keepLeftOffsetM(direction:1|-1,roadWidthM:number,vehicleWidthM:number,shelfOffsetM=0):number{
  const room=Math.max(0,roadEdgeM({widthM:roadWidthM,shelfOffsetM},-direction)-vehicleWidthM/2);
  return -direction*Math.min(1.15,room*0.75);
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
    this.platoonSpacingM = Math.max(DEFAULT_PLATOON_SPACING_M, platoonSpacingM);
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

    agent.makeRoomS = oncoming ? Math.max(0, (agent.makeRoomS ?? 0) - dt) : 0;

    if (!oncoming) {
      agent.conflictAgeS = 0;
      agent.standoffS = 0;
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
    // Parked, but the player is stuck in front: this place is too tight for them. Go further back.
    const noRoomToPass =
      agent.state === 'waiting_in_bay' &&
      oncoming.isPlayer &&
      approachDistM > 0 &&
      approachDistM <= 45 &&
      Math.abs(oncoming.speedMs) < 0.5 &&
      Math.abs(agent.lateralOffsetM - oncoming.lateralOffsetM) < (agent.widthM + (oncoming.widthM ?? 2.5)) * 0.5;
    agent.noPassS = noRoomToPass ? (agent.noPassS ?? 0) + dt : 0;
    if (agent.noPassS > NO_PASS_S) agent.makeRoomS = 12;
    // Standoff clock: stopped in a close head-on with no progress. This is
    // what eventually unlocks reversing as the last resort (M5); it resets
    // when the oncoming vehicle clears or backs away.
    if (
      approachDistM < 60 &&
      approachDistM > -14 &&
      Math.abs(agent.speedMs) < 0.45 &&
      agent.state !== 'waiting_in_bay' &&
      agent.state !== 'reversing_to_bay'
    ) {
      agent.standoffS += dt;
    } else if (approachDistM >= 60) {
      agent.standoffS = 0;
    }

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
   * Enforces >= 30 m platoon spacing between trailing AI vehicles moving in the same direction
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
