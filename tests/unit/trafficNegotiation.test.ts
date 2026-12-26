import { describe, expect, it } from 'vitest';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { EventBus } from '../../src/engine/EventBus.ts';
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import {
  PassingBayNegotiator,
  computeCurveGradientSpeedMs,
  computeFollowSpeedMs,
  computeSidePassPlan,
  evaluateSingleLaneConflict,
  keepLeftOffsetM,
  maxSafeLateralOffsetM,
  type NegotiableAgentState,
  type OncomingTarget,
} from '../../src/ai/PassingBayNegotiator.ts';
import { MAX_ACTIVE_AI_AGENTS, MIN_AI_SEPARATION_M } from '../../src/ai/TrafficAISystem.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type {
  RoadSample,
  RoadSegment,
  WeatherCatalogSpec,
  WeatherState,
} from '../../src/schemas/index.ts';

const catalog = weatherPresetsJson as WeatherCatalogSpec;
function weather(): WeatherState {
  const p = catalog.presets.clear;
  return {
    weather: p.id, timeOfDayHours: 10, timeScaleMultiplier: 1,
    rainIntensity: p.rainIntensity, fogDensity: p.fogDensity,
    visibilityM: p.visibilityM, surfaceFrictionMultiplier: p.surfaceFrictionMultiplier,
    crosswindMps: p.crosswindMps,
  };
}
const telemetry = {
  speedKmh: 0, hornActive: false, cliffEdgeDistM: 2, brakeHeatPct: 0,
  airPressurePsi: 115, immobilized: false, gear: 1,
};

describe('traffic follow / curve / keep-left (M4)', () => {
  it('follow speed stops at min gap and never exceeds desired', () => {
    expect(computeFollowSpeedMs({ gapM: 6, leadSpeedMs: 0, desiredMs: 9 }).speedMs).toBe(0);
    expect(computeFollowSpeedMs({ gapM: 3, leadSpeedMs: 0, desiredMs: 9 }).speedMs).toBe(0);
    const far = computeFollowSpeedMs({ gapM: 80, leadSpeedMs: 5, desiredMs: 9 });
    expect(far.speedMs).toBeLessThanOrEqual(9);
    const near = computeFollowSpeedMs({ gapM: 12, leadSpeedMs: 0, desiredMs: 9 });
    expect(near.speedMs).toBeGreaterThan(0);
    expect(near.speedMs).toBeLessThan(6);
    expect(near.braking).toBe(true);
  });

  it('curve and gradient caps slow heavy vehicles', () => {
    const straight = computeCurveGradientSpeedMs({ cruiseMs: 9, tangentAngleRad: 0, lookaheadM: 20, gradientPctAlongTravel: 0 });
    expect(straight).toBe(9);
    const hairpin = computeCurveGradientSpeedMs({ cruiseMs: 9, tangentAngleRad: 0.9, lookaheadM: 20, gradientPctAlongTravel: 0 });
    expect(hairpin).toBeLessThan(6);
    const climb = computeCurveGradientSpeedMs({ cruiseMs: 9, tangentAngleRad: 0, lookaheadM: 20, gradientPctAlongTravel: 12 });
    expect(climb).toBeLessThan(7);
    const descent = computeCurveGradientSpeedMs({ cruiseMs: 9, tangentAngleRad: 0, lookaheadM: 20, gradientPctAlongTravel: -10 });
    expect(descent).toBeLessThanOrEqual(9 * 0.72 + 0.01);
  });

  it('keep-left offset flips with travel direction and stays on road', () => {
    expect(keepLeftOffsetM(1, 3.6, 2.35)).toBeLessThan(0);
    expect(keepLeftOffsetM(-1, 3.6, 2.35)).toBeGreaterThan(0);
    expect(Math.abs(keepLeftOffsetM(1, 3.0, 2.4))).toBeLessThanOrEqual(0.3);
  });

  it('AI stops behind a stopped same-direction player instead of ramming/clipping', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const engine = new LivingWorldEngine({ scene: null, roadGraph, eventBus: new EventBus(), trafficCount: 8 });
    const target = engine.getAIVehicles().find((a) => a.segmentId.startsWith('seg-main')) ?? engine.getAIVehicles()[0];
    const segLen = roadGraph.getSegmentActualLengthM(target.segmentId);
    // Player stopped 55 m ahead of the AI, SAME direction (the M4 regression case)
    const playerSNorm = Math.max(0.05, Math.min(0.95, target.sNorm + (55 / segLen) * target.direction));
    const playerSample = roadGraph.sampleSegment(target.segmentId, playerSNorm);
    let minGapM = Infinity;
    for (let i = 0; i < 500; i++) {
      const snaps = engine.update({
        dt: 0.05,
        playerPose: {
          worldPos: playerSample.worldPos, segmentId: target.segmentId, sNorm: playerSNorm,
          direction: target.direction, lateralOffsetM: 0, inPassingBay: false, lengthM: 8.2,
        },
        vehicleTelemetry: telemetry, weather: weather(), rockfalls: [],
      });
      const ai = snaps.aiVehicles.find((a) => a.id === target.id)!;
      if (ai.segmentId === target.segmentId) {
        const dist = (playerSNorm - ai.sNorm) * target.direction * segLen;
        minGapM = Math.min(minGapM, dist);
        // AI must never pass through / beyond the stopped player on this segment
        expect(dist).toBeGreaterThan(4);
      }
    }
    const ai = engine.getAIVehicles().find((a) => a.id === target.id)!;
    // Stopped or crawling behind the player, not reversing away as if oncoming
    expect(ai.speedKmh).toBeLessThan(6);
    expect(ai.state).not.toBe('reversing_to_bay');
    expect(minGapM).toBeGreaterThan(4);
    engine.dispose();
  });
});

describe('M5 side-pass negotiation + de-cluster', () => {
  function makeAgent(over: Partial<NegotiableAgentState> = {}): NegotiableAgentState {
    return {
      id: 'ai-01', segmentId: 'seg-test', sNorm: 0.5, direction: 1,
      lengthM: 6.8, widthM: 2.35, speedMs: 4, maxCruiseMs: 9,
      lateralOffsetM: 0, targetLateralOffsetM: 0, state: 'cruising',
      targetBayId: null, targetBaySNorm: null, targetBaySegmentId: null,
      targetBayWidthM: 3.6, targetBaySide: 'wall', braking: false,
      hazardLights: false, flashingHeadlights: false, hornActive: false,
      reversing: false, conflictAgeS: 2, clearWaitS: 0, standoffS: 0,
      splineHistory: [], ...over,
    };
  }
  function makeSample(widthM: number, cliffSide: RoadSample['cliffSide'] = 'right'): RoadSample {
    return {
      segmentId: 'seg-test', sNorm: 0.5, globalDistanceM: 0,
      worldPos: { x: 0, y: 0, z: 0 }, tangent: { x: 0, y: 0, z: 1 },
      right: { x: 1, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 },
      widthM, surface: 'gravel', cliffSide, isPassingBay: false,
      activeBayId: null, slopeRad: 0, gradientPct: 0,
    };
  }
  function makeSegment(bays: RoadSegment['passingBays'] = []): RoadSegment {
    return {
      id: 'seg-test', fromNodeId: 'n1', toNodeId: 'n2', name: 'Test',
      isAlternateRoute: false, controlPoints: [], lengthM: 1000,
      widthMinM: 2.8, widthMaxM: 4.2, widthProfile: [], surfaceProfile: [],
      cliffSide: 'right', passingBays: bays, blindCornerZones: [],
      rockfallZoneIds: [], allowTraffic: true,
    };
  }
  function makePlayer(over: Partial<OncomingTarget> = {}): OncomingTarget {
    return {
      id: 'player', isPlayer: true, segmentId: 'seg-test', sNorm: 0.54,
      direction: -1, speedMs: 3, lateralOffsetM: 0, inPassingBay: false,
      lengthM: 8.2, widthM: 2.5, ...over,
    };
  }
  const bayBehind = [{ id: 'bay-1', segmentId: 'seg-test', sNorm: 0.44, bayWidthM: 7.2, side: 'wall' as const, lengthM: 22 }];

  it('side-pass geometry: feasible on typical width, impossible on narrowest', () => {
    const wide = computeSidePassPlan({
      roadWidthM: 3.6, cliffSide: 'right', agentDirection: 1,
      agentWidthM: 2.35, oncomingWidthM: 2.5,
      oncomingLateralOffsetM: 0, oncomingIsPlayer: true,
    });
    expect(wide.feasible).toBe(true);
    expect(wide.targetLateralOffsetM).toBeLessThan(-1.2); // edges to its left (wall side)
    const narrow = computeSidePassPlan({
      roadWidthM: 3.0, cliffSide: 'right', agentDirection: 1,
      agentWidthM: 2.35, oncomingWidthM: 2.5,
      oncomingLateralOffsetM: 0, oncomingIsPlayer: true,
    });
    expect(narrow.feasible).toBe(false);
    // Valley/cliff side offset is capped tight: body never past the lip
    const valley = maxSafeLateralOffsetM({
      roadWidthM: 3.6, vehicleWidthM: 2.35, sideSign: 1, cliffSide: 'right',
    });
    expect(valley).toBeLessThanOrEqual(3.6 / 2 + 0.35 - 2.35 / 2);
  });

  it('prefers side-pass over reversing when width allows, even with a bay behind', () => {
    const decision = evaluateSingleLaneConflict({
      agent: makeAgent({ standoffS: 30 }), // even after a long standoff
      agentSample: makeSample(3.8),
      segment: makeSegment(bayBehind),
      oncoming: makePlayer(),
      approachDistM: 40,
    });
    expect(decision.reversing).toBe(false);
    expect(decision.nextState).toBe('signaling_conflict');
    expect(decision.targetLateralOffsetM).toBeLessThan(-1.2); // edged over
    expect(decision.targetSpeedMs).toBeGreaterThan(0); // crawling past
  });

  it('crawls past once both sides have edged over (separation sufficient)', () => {
    const decision = evaluateSingleLaneConflict({
      agent: makeAgent({ lateralOffsetM: -1.9, speedMs: 1.5 }),
      agentSample: makeSample(3.8),
      segment: makeSegment(bayBehind),
      oncoming: makePlayer({ lateralOffsetM: 0.85, speedMs: 1.2 }),
      approachDistM: 12,
    });
    expect(decision.reversing).toBe(false);
    expect(decision.targetSpeedMs).toBeGreaterThan(0);
    expect(decision.targetSpeedMs).toBeLessThanOrEqual(2.6);
  });

  it('never clips: stops edged-over when player stays centred at close range', () => {
    const decision = evaluateSingleLaneConflict({
      agent: makeAgent({ lateralOffsetM: -1.9, speedMs: 1.5 }),
      agentSample: makeSample(3.8),
      segment: makeSegment(bayBehind),
      oncoming: makePlayer({ lateralOffsetM: 0, speedMs: 0 }),
      approachDistM: 12,
    });
    expect(decision.targetSpeedMs).toBe(0);
    expect(decision.reversing).toBe(false); // gives room first, no instant reverse
    expect(decision.hazardLights).toBe(true);
  });

  it('reverses only as last resort: impossible width + proven standoff', () => {
    const base = {
      agentSample: makeSample(3.0),
      segment: makeSegment(bayBehind),
      oncoming: makePlayer({ speedMs: 0 }),
      approachDistM: 30,
    };
    // No standoff yet: edge over and hold, do not reverse
    const early = evaluateSingleLaneConflict({ ...base, agent: makeAgent({ standoffS: 0 }) });
    expect(early.reversing).toBe(false);
    expect(early.nextState).toBe('signaling_conflict');
    expect(early.targetLateralOffsetM).toBeLessThan(0);
    // Long stopped standoff on impossible width: reverse to bay behind
    const late = evaluateSingleLaneConflict({
      ...base,
      agent: makeAgent({ standoffS: 10, state: 'signaling_conflict', speedMs: 0 }),
    });
    expect(late.reversing).toBe(true);
    expect(late.nextState).toBe('reversing_to_bay');
    expect(late.targetBayId).toBe('bay-1');
  });

  it('moves over as far as a wide coach that has already yielded still needs', () => {
    const decision = evaluateSingleLaneConflict({
      agent: makeAgent({ widthM: 2.4 }),
      agentSample: makeSample(5.4),
      segment: makeSegment(bayBehind),
      oncoming: makePlayer({ lateralOffsetM: 1.4, widthM: 2.55 }),
      approachDistM: 30,
    });
    const gapM = 1.4 - decision.targetLateralOffsetM - (2.4 + 2.55) / 2;
    expect(gapM).toBeGreaterThan(0.1);
  });

  it('backs out when stopped nose to nose with a driver who yielded too little', () => {
    const decision = evaluateSingleLaneConflict({
      agent: makeAgent({ state: 'cruising', standoffS: 10, speedMs: 0, lateralOffsetM: -0.6 }),
      agentSample: makeSample(5.4),
      segment: makeSegment(bayBehind),
      oncoming: makePlayer({ lateralOffsetM: 1.4, speedMs: 0, widthM: 2.55 }),
      approachDistM: 9,
    });
    expect(decision.reversing).toBe(true);
  });

  it('backs up from further away when a vehicle ahead needs its place to reverse', () => {
    const base = {
      agentSample: makeSample(5), segment: makeSegment(bayBehind),
      oncoming: makePlayer({ speedMs: 0, widthM: 2.55 }), approachDistM: 45,
    };
    expect(evaluateSingleLaneConflict({ ...base, agent: makeAgent({ speedMs: 0 }) }).reversing).toBe(false);
    expect(evaluateSingleLaneConflict({ ...base, agent: makeAgent({ speedMs: 0, makeRoomS: 2 }) }).reversing).toBe(true);
  });

  it('pulls in at the end of its route instead of reversing on the spot', () => {
    const decision = evaluateSingleLaneConflict({
      agent: makeAgent({ sNorm: 0, speedMs: 0, state: 'reversing_to_bay', makeRoomS: 2, atRouteStart: true }),
      agentSample: makeSample(5), segment: makeSegment([]),
      oncoming: makePlayer({ speedMs: 0, widthM: 2.55 }), approachDistM: 30,
    });
    expect(decision.nextState).toBe('waiting_in_bay');
    expect(Math.abs(decision.targetLateralOffsetM)).toBeGreaterThan(1);
  });

  it('backs out of a standoff round a bend, where the road distance is longer than it looks', () => {
    const decision = evaluateSingleLaneConflict({
      agent: makeAgent({ standoffS: 10, speedMs: 0, lateralOffsetM: -0.2 }),
      agentSample: makeSample(5.4), segment: makeSegment(bayBehind),
      oncoming: makePlayer({ lateralOffsetM: 0.8, speedMs: 0, widthM: 2.55 }), approachDistM: 40,
    });
    expect(decision.reversing).toBe(true);
  });

  it('keeps rolling once it is alongside a stopped player', () => {
    const decision = evaluateSingleLaneConflict({
      agent: makeAgent({ state: 'cruising', speedMs: 0, lateralOffsetM: -1.5 }),
      agentSample: makeSample(5.6), segment: makeSegment([]),
      oncoming: makePlayer({ lateralOffsetM: 0.8, speedMs: 0, widthM: 2.55 }), approachDistM: -8,
    });
    expect(decision.targetSpeedMs).toBeGreaterThan(0);
  });

  it('AI-vs-AI impossible width: lower ID holds, higher ID reverses after standoff', () => {
    const oncomingAI = makePlayer({ id: 'ai-02', isPlayer: false, speedMs: 0, widthM: 2.35 });
    const hold = evaluateSingleLaneConflict({
      agent: makeAgent({ id: 'ai-01', standoffS: 10, state: 'signaling_conflict', speedMs: 0 }),
      agentSample: makeSample(3.0),
      segment: makeSegment(bayBehind),
      oncoming: oncomingAI,
      approachDistM: 25,
    });
    expect(hold.reversing).toBe(false);
    const yieldDecision = evaluateSingleLaneConflict({
      agent: makeAgent({ id: 'ai-03', standoffS: 10, state: 'signaling_conflict', speedMs: 0 }),
      agentSample: makeSample(3.0),
      segment: makeSegment(bayBehind),
      oncoming: oncomingAI,
      approachDistM: 25,
    });
    expect(yieldDecision.reversing).toBe(true);
  });

  it('caps active AI at MAX_ACTIVE_AI_AGENTS and spawns them separated, not clustered', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const engine = new LivingWorldEngine({
      scene: null, roadGraph, eventBus: new EventBus(), trafficCount: 12,
    });
    const agents = engine.getAIVehicles();
    expect(agents.length).toBe(MAX_ACTIVE_AI_AGENTS);
    expect(agents.length).toBeLessThanOrEqual(7);
    for (let i = 0; i < agents.length; i++) {
      for (let j = i + 1; j < agents.length; j++) {
        const a = agents[i], b = agents[j];
        if (a.segmentId === b.segmentId) {
          const segLen = roadGraph.getSegmentActualLengthM(a.segmentId);
          expect(Math.abs(a.sNorm - b.sNorm) * segLen).toBeGreaterThanOrEqual(MIN_AI_SEPARATION_M);
        }
        const d = Math.hypot(
          a.worldPos.x - b.worldPos.x,
          a.worldPos.y - b.worldPos.y,
          a.worldPos.z - b.worldPos.z,
        );
        expect(d).toBeGreaterThan(90); // no spawn cluster (switchbacks aside)
      }
    }
    engine.dispose();
  });
});

describe('a parked AI that still blocks the player', () => {
  const wait = (playerLat: number, seconds: number) => {
    const negotiator = new PassingBayNegotiator();
    const segment = { id: 'seg', lengthM: 1000, fromNodeId: 'a', toNodeId: 'b', passingBays: [], blindCornerZones: [] } as unknown as RoadSegment;
    const sample = { widthM: 5.4, cliffSide: 'right', isPassingBay: false, activeBayId: null } as unknown as RoadSample;
    const agent = {
      id: 'ai', segmentId: 'seg', sNorm: 0.4, direction: 1, speedMs: 0, lateralOffsetM: -1.9, targetLateralOffsetM: -1.9, lengthM: 8,
      widthM: 2.4, maxCruiseMs: 7, state: 'waiting_in_bay', targetBayId: 'junction-turnout:a', targetBaySNorm: 0.4,
      conflictAgeS: 0, clearWaitS: 0, standoffS: 0,
    } as unknown as Parameters<PassingBayNegotiator['negotiateAgent']>[0];
    const player = {
      id: 'player', isPlayer: true, segmentId: 'seg', sNorm: 0.42, direction: -1, speedMs: 0, lateralOffsetM: playerLat,
      inPassingBay: false, lengthM: 11.3, widthM: 2.55,
    } as Parameters<PassingBayNegotiator['negotiateAgent']>[3];
    let decision = negotiator.negotiateAgent(agent, sample, segment, player, 20, 0.1);
    for (let t = 0; t < seconds; t += 0.1) decision = negotiator.negotiateAgent(agent, sample, segment, player, 20, 0.1);
    return decision;
  };
  it('goes further back when the player still has not been able to pass', () => {
    expect(wait(-0.4, 10).reversing).toBe(false);
    expect(wait(-0.4, 25).reversing).toBe(true);
  });
  it('stays put when the player has room and is only waiting', () => {
    expect(wait(1.2, 60).reversing).toBe(false);
  });
});
