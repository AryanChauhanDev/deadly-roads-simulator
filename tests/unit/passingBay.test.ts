import { expect, it } from 'vitest';
import { sharedBaySlot, evaluateSingleLaneConflict, type NegotiableAgentState } from '../../src/ai/PassingBayNegotiator.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

it('finishes backing into the turnout even after the lane widens', () => {
  const graph = createHimalayanRoadGraphSampler();
  const segment = graph.getGraph().segments[0];
  const bay = segment.passingBays[1];
  const segmentId = segment.id;
  const agent: NegotiableAgentState = {
    id: 'car', segmentId, sNorm: bay.sNorm - 6 / segment.lengthM, direction: -1,
    lengthM: 4, widthM: 1.9, speedMs: 2, maxCruiseMs: 9, lateralOffsetM: 0,
    targetLateralOffsetM: 0, state: 'reversing_to_bay', targetBayId: bay.id,
    targetBaySNorm: bay.sNorm, targetBaySegmentId: segmentId, targetBayWidthM: 7.2,
    targetBaySide: 'wall', braking: false, hazardLights: true, flashingHeadlights: true,
    hornActive: false, reversing: true, conflictAgeS: 3, clearWaitS: 0, splineHistory: [],
  };
  function decide(approachDistM: number) {
    const agentSample = graph.sampleSegment(segmentId, agent.sNorm);
    expect(agentSample.widthM).toBeGreaterThan(5);
    return evaluateSingleLaneConflict({
      agent, agentSample, segment, approachDistM,
      oncoming: { id: 'truck', isPlayer: true, segmentId, direction: 1,
        sNorm: agent.sNorm - approachDistM / segment.lengthM, speedMs: 5,
        lateralOffsetM: 0, inPassingBay: false, lengthM: 9 },
    });
  }
  expect(decide(18).reversing).toBe(true);
  agent.sNorm = bay.sNorm;
  const stop = decide(12);
  expect(stop.nextState).toBe('waiting_in_bay');
  agent.state = stop.nextState;
  agent.targetLateralOffsetM = stop.targetLateralOffsetM;
  expect(decide(-3).targetSpeedMs).toBe(0);
  expect(decide(-20).nextState).toBe('cruising');
});

it('parks a truck and car in road order with clearance inside the full-width area', () => {
  const graph = createHimalayanRoadGraphSampler();
  const segment = graph.getGraph().segments[1];
  const bay = segment.passingBays[1];
  const car: NegotiableAgentState = {
    id: 'car', segmentId: segment.id, sNorm: bay.sNorm - 0.003, direction: -1,
    lengthM: 4.4, widthM: 1.85, speedMs: 0, maxCruiseMs: 9, lateralOffsetM: -2,
    targetLateralOffsetM: -2, state: 'waiting_in_bay', targetBayId: bay.id,
    targetBaySNorm: bay.sNorm, targetBaySegmentId: segment.id, targetBayWidthM: bay.bayWidthM,
    targetBaySide: bay.side, braking: true, hazardLights: true, flashingHeadlights: false,
    hornActive: false, reversing: false, conflictAgeS: 3, clearWaitS: 0, splineHistory: [],
  };
  const truck: NegotiableAgentState = { ...car, id: 'truck', lengthM: 8.6,
    sNorm: bay.sNorm - 0.02, state: 'reversing_to_bay', reversing: true };
  const near = sharedBaySlot(bay, truck, [car, truck])!;
  const far = sharedBaySlot(bay, car, [truck, car])!;
  expect(far - near - (truck.lengthM + car.lengthM) / 2).toBeCloseTo(2);
  for (const offset of [near - truck.lengthM / 2, far + car.lengthM / 2]) {
    const sample = graph.sampleSegment(segment.id, bay.sNorm + offset / segment.lengthM);
    expect(sample.widthM).toBeCloseTo(bay.bayWidthM, 1);
  }
  expect(sharedBaySlot(bay, car, [truck, { ...truck, id: 'extra' }])).toBeNull();
  expect(sharedBaySlot(bay, car, [{ ...truck, direction: 1 }])).toBeNull();
});
