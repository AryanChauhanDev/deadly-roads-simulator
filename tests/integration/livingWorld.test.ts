import { describe, expect, it } from 'vitest';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { EventBus } from '../../src/engine/EventBus.ts';
import { TrafficAISystem } from '../../src/ai/TrafficAISystem.ts';
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import {
  vec3Distance,
  type RockfallRuntimeState,
  type WeatherCatalogSpec,
  type WeatherId,
  type WeatherState,
} from '../../src/schemas/index.ts';

const WEATHER_CATALOG = weatherPresetsJson as WeatherCatalogSpec;

function makeWeather(id: WeatherId = 'clear', timeOfDayHours = 10): WeatherState {
  const p = WEATHER_CATALOG.presets[id];
  return {
    weather: p.id,
    timeOfDayHours,
    timeScaleMultiplier: 1,
    rainIntensity: p.rainIntensity,
    fogDensity: p.fogDensity,
    visibilityM: p.visibilityM,
    surfaceFrictionMultiplier: p.surfaceFrictionMultiplier,
    crosswindMps: p.crosswindMps,
  };
}

describe('LivingWorldEngine (Headless Integration)', () => {
  const roadGraph = createHimalayanRoadGraphSampler();

  it('updates autonomous AI traffic along the Himalayan corridor without overlapping hulls', () => {
    const eventBus = new EventBus();
    const engine = new LivingWorldEngine({
      scene: null,
      roadGraph,
      eventBus,
      trafficCount: 8,
    });

    const initial = engine.getAIVehicles();
    expect(initial.length).toBe(8);

    const playerFar = roadGraph.sampleSegment('seg-main-01', 0.02);
    const weather = makeWeather('clear');

    for (let i = 0; i < 60; i++) {
      engine.update({
        dt: 0.05,
        playerPose: {
          worldPos: playerFar.worldPos,
          segmentId: 'seg-main-01',
          sNorm: 0.02,
          direction: 1,
          lateralOffsetM: -2.0,
          inPassingBay: true,
        },
        vehicleTelemetry: {
          speedKmh: 0,
          hornActive: false,
          cliffEdgeDistM: 2.0,
          brakeHeatPct: 0,
          airPressurePsi: 115,
          immobilized: false,
        },
        weather,
        rockfalls: [],
      });
    }

    const after = engine.getAIVehicles();
    const movedCount = after.filter(
      (agent, idx) => vec3Distance(agent.worldPos, initial[idx].worldPos) > 1.0,
    ).length;
    expect(movedCount).toBeGreaterThanOrEqual(6);

    // Ensure no two AI collision hulls overlap/clip in world space
    const hulls = engine.getActiveHulls();
    expect(hulls.length).toBe(8);
    for (let i = 0; i < hulls.length; i++) {
      for (let j = i + 1; j < hulls.length; j++) {
        const dist = vec3Distance(hulls[i].worldPos, hulls[j].worldPos);
        const minNonClipDist = Math.min(hulls[i].halfExtents.x, hulls[j].halfExtents.x) * 1.5;
        expect(dist).toBeGreaterThan(minNonClipDist);
      }
    }

    engine.dispose();
  });

  it('negotiates single-lane oncoming conflict into passing bays or turnouts without clipping', () => {
    const eventBus = new EventBus();
    const engine = new LivingWorldEngine({
      scene: null,
      roadGraph,
      eventBus,
      trafficCount: 8,
    });

    // Find an AI agent on a narrow segment with passing bays (seg-main-02 or seg-main-03 or seg-main-04)
    const agents = engine.getAIVehicles();
    const target =
      agents.find((a) => a.segmentId === 'seg-main-03' || a.segmentId === 'seg-main-02') ??
      agents[0];

    // Place player 45 m ahead of the AI agent facing oncoming in the center of the single lane
    const segLen = roadGraph.getSegmentActualLengthM(target.segmentId);
    const aheadOffset = (45 / segLen) * target.direction;
    const playerSNorm = Math.max(0.05, Math.min(0.95, target.sNorm + aheadOffset));
    const playerSample = roadGraph.sampleSegment(target.segmentId, playerSNorm);
    const weather = makeWeather('clear');

    const observedStates = new Set<string>();
    let sawSignalsOrHorn = false;

    for (let i = 0; i < 120; i++) {
      const snaps = engine.update({
        dt: 0.05,
        playerPose: {
          worldPos: playerSample.worldPos,
          segmentId: target.segmentId,
          sNorm: playerSNorm,
          direction: target.direction === 1 ? -1 : 1,
          lateralOffsetM: 0,
          inPassingBay: false,
        },
        vehicleTelemetry: {
          speedKmh: 0,
          hornActive: false,
          cliffEdgeDistM: 0.9,
          brakeHeatPct: 0,
          airPressurePsi: 115,
          immobilized: false,
        },
        weather,
        rockfalls: [],
      });

      const updatedTarget = snaps.aiVehicles.find((a) => a.id === target.id)!;
      observedStates.add(updatedTarget.state);
      if (
        updatedTarget.flashingHeadlights ||
        updatedTarget.hazardLights ||
        updatedTarget.hornActive ||
        updatedTarget.braking
      ) {
        sawSignalsOrHorn = true;
      }

      // Check AI never overlaps player position while stopped in center of lane
      const distToPlayer = vec3Distance(updatedTarget.worldPos, playerSample.worldPos);
      expect(distToPlayer).toBeGreaterThan(2.2);
    }

    const negotiated =
      observedStates.has('signaling_conflict') ||
      observedStates.has('reversing_to_bay') ||
      observedStates.has('yielding_to_bay') ||
      observedStates.has('waiting_in_bay');
    expect(negotiated).toBe(true);
    expect(sawSignalsOrHorn).toBe(true);

    engine.dispose();
  });

  it('reroutes AI traffic from seg-main-02 onto seg-alt-ridge when rockfall-bypass-zone blocks seg-main-02', () => {
    const eventBus = new EventBus();
    const engine = new LivingWorldEngine({
      scene: null,
      roadGraph,
      eventBus,
      trafficCount: 10,
    });

    const bypassSample = roadGraph.sampleSegment('seg-main-02', 0.48);
    const bypassRockfall: RockfallRuntimeState = {
      id: 'rockfall-bypass-zone',
      segmentId: 'seg-main-02',
      status: 'blocking',
      elapsedSinceBlockingS: 5,
      boulderPositions: [bypassSample.worldPos],
    };

    const playerSample = roadGraph.sampleSegment('seg-main-01', 0.05);
    const weather = makeWeather('clear');
    let sawRerouteToAltRidge = false;

    // Advance enough simulated seconds for seg-main-01/seg-main-03 agents to hit junction and divert
    for (let i = 0; i < 400; i++) {
      const snaps = engine.update({
        dt: 0.1,
        playerPose: {
          worldPos: playerSample.worldPos,
          segmentId: 'seg-main-01',
          sNorm: 0.05,
          direction: 1,
          lateralOffsetM: -2.0,
          inPassingBay: true,
        },
        vehicleTelemetry: {
          speedKmh: 0,
          hornActive: false,
          cliffEdgeDistM: 2.0,
          brakeHeatPct: 0,
          airPressurePsi: 115,
          immobilized: false,
        },
        weather,
        rockfalls: [bypassRockfall],
      });

      if (
        snaps.aiVehicles.some(
          (a) => a.segmentId === 'seg-alt-ridge' || a.state === 'rerouting_rockfall',
        )
      ) {
        sawRerouteToAltRidge = true;
      }
    }

    expect(sawRerouteToAltRidge).toBe(true);
    const alerts = engine.getRecentAlerts();
    expect(alerts.some((a) => a.message.includes('seg-alt-ridge'))).toBe(true);

    engine.dispose();
  });

  it('triggers wait/reverse and recovery request when dead-end rockfall blocks seg-main-04', () => {
    const eventBus = new EventBus();
    const recoveryEvents: Array<{ agentId: string; segmentId: string }> = [];
    eventBus.on('ai:recovery_requested', (evt) => {
      recoveryEvents.push({ agentId: evt.agentId, segmentId: evt.segmentId });
    });

    const engine = new LivingWorldEngine({
      scene: null,
      roadGraph,
      eventBus,
      trafficCount: 10,
    });

    const deadEndSample = roadGraph.sampleSegment('seg-main-04', 0.52);
    const deadEndRockfall: RockfallRuntimeState = {
      id: 'rockfall-deadend-zone',
      segmentId: 'seg-main-04',
      status: 'blocking',
      elapsedSinceBlockingS: 4,
      boulderPositions: [deadEndSample.worldPos],
    };

    const playerSample = roadGraph.sampleSegment('seg-main-01', 0.05);
    const weather = makeWeather('clear');

    let sawWaitingBlocked = false;
    let sawRequestingRecovery = false;

    for (let i = 0; i < 320; i++) {
      const snaps = engine.update({
        dt: 0.1,
        playerPose: {
          worldPos: playerSample.worldPos,
          segmentId: 'seg-main-01',
          sNorm: 0.05,
          direction: 1,
          lateralOffsetM: -2.0,
          inPassingBay: true,
        },
        vehicleTelemetry: {
          speedKmh: 0,
          hornActive: false,
          cliffEdgeDistM: 2.0,
          brakeHeatPct: 0,
          airPressurePsi: 115,
          immobilized: false,
        },
        weather,
        rockfalls: [deadEndRockfall],
      });

      for (const a of snaps.aiVehicles) {
        if (a.state === 'waiting_blocked') sawWaitingBlocked = true;
        if (a.state === 'requesting_recovery') sawRequestingRecovery = true;
      }
    }

    expect(sawWaitingBlocked).toBe(true);
    expect(sawRequestingRecovery).toBe(true);
    expect(recoveryEvents.length).toBeGreaterThanOrEqual(1);
    expect(
      engine.getRecentAlerts().some((a) => a.message.includes('requesting recovery')),
    ).toBe(true);

    engine.dispose();
  });

  it('startles pedestrians and wildlife into fleeing when player sounds horn nearby, and fires offline dispatcher alerts', () => {
    const eventBus = new EventBus();
    const emittedAlerts: string[] = [];
    eventBus.on('dispatcher:alert', (a) => emittedAlerts.push(a.message));

    const engine = new LivingWorldEngine({
      scene: null,
      roadGraph,
      eventBus,
      trafficCount: 6,
    });

    const pedsBefore = engine.getPedestrians();
    const wildBefore = engine.getWildlife();
    expect(pedsBefore.length).toBeGreaterThan(0);
    expect(wildBefore.length).toBeGreaterThan(0);

    // Sound horn right near first pedestrian at Baltal Depot
    const nearPedPos = pedsBefore[0].position;
    const pedCheck = engine.update({
      dt: 0.05,
      playerPose: {
        worldPos: { x: nearPedPos.x + 2, y: nearPedPos.y, z: nearPedPos.z + 2 },
        segmentId: 'seg-main-01',
        sNorm: 0.01,
      },
      vehicleTelemetry: {
        speedKmh: 12,
        hornActive: true,
        cliffEdgeDistM: 0.4, // triggers cliff-edge critical alert
        brakeHeatPct: 88, // triggers brake overheat critical alert
        airPressurePsi: 48, // triggers low air PSI critical alert
        immobilized: false,
      },
      weather: makeWeather('clear'),
      rockfalls: [],
    });

    expect(pedCheck.pedestrians[0].state).toBe('fleeing');

    // Sound horn near first wildlife agent and deteriorate weather to storm
    const nearWildPos = wildBefore[0].position;
    const wildCheck = engine.update({
      dt: 0.05,
      playerPose: {
        worldPos: { x: nearWildPos.x + 3, y: nearWildPos.y, z: nearWildPos.z + 3 },
        segmentId: 'seg-main-01',
        sNorm: 0.28, // inside blindCornerZone [0.24, 0.32]
      },
      vehicleTelemetry: {
        speedKmh: 15,
        hornActive: true,
        cliffEdgeDistM: 1.5,
        brakeHeatPct: 20,
        airPressurePsi: 110,
        immobilized: false,
      },
      weather: makeWeather('storm'),
      rockfalls: [],
    });

    expect(wildCheck.wildlife[0].state).toBe('fleeing');

    // Verify offline scripted dispatcher alerts emitted for cliff, brakes, air PSI, blind corner, storm
    expect(emittedAlerts.some((m) => m.includes('Cliff drop'))).toBe(true);
    expect(emittedAlerts.some((m) => m.includes('Brakes overheating'))).toBe(true);
    expect(emittedAlerts.some((m) => m.includes('Low air tank pressure'))).toBe(true);
    expect(emittedAlerts.some((m) => m.includes('Blind hairpin'))).toBe(true);
    expect(emittedAlerts.some((m) => m.includes('STORM'))).toBe(true);

    engine.dispose();
  });
});

it('clears the second turnout for a waiting player when a follower blocks reverse travel', () => {
  const roadGraph = createHimalayanRoadGraphSampler();
  const traffic = new TrafficAISystem({ scene: null, roadGraph, agentCount: 3 });
  const segment = roadGraph.getGraph().segments[1];
  const bay = segment.passingBays[1];
  const segmentId = segment.id;
  // Reproduce the stalled queue at the start of the test. Only the traffic
  // simulation changes poses after this fixture is initialized.
  const [truck, , car] = traffic['agents'];
  traffic['agents'].splice(0, traffic.getAgentCount(), truck, car);
  Object.assign(truck, { segmentId, direction: -1, speedMs: 0,
    sNorm: bay.sNorm - 21 / segment.lengthM, state: 'reversing_to_bay',
    targetBayId: bay.id, targetBaySNorm: bay.sNorm, targetBaySegmentId: segmentId,
    targetBaySide: bay.side, targetBayWidthM: bay.bayWidthM });
  Object.assign(car, { segmentId, direction: -1, speedMs: 0,
    sNorm: bay.sNorm - 9 / segment.lengthM, state: 'cruising' });
  const sNorm = bay.sNorm - 42 / segment.lengthM;
  const player = { segmentId, sNorm, speedMs: 0, direction: 1 as const,
    worldPos: roadGraph.sampleSegment(segmentId, sNorm).worldPos };
  const weather = makeWeather();
  for (let i = 0; i < 240; i++) {
    traffic.update(0.05, player, weather, []);
    expect((car.sNorm - truck.sNorm) * segment.lengthM).toBeGreaterThan(
      (truck.lengthM + car.lengthM) * 0.5);
  }
  for (const a of [car, truck]) {
    expect(a.state).toBe('waiting_in_bay');
    const sample = roadGraph.sampleSegment(segmentId, a.sNorm);
    const outerEdge = Math.abs(a.lateralOffsetM - (sample.shelfOffsetM ?? 0)) + a.widthM / 2;
    expect(outerEdge).toBeLessThan(sample.widthM / 2);
    expect(Math.abs(a.lateralOffsetM)).toBeGreaterThan((2.5 + a.widthM) / 2 + 0.25);
    expect(a.speedMs).toBe(0);
  }
  // Advance the opposing vehicle through and beyond the turnout.
  for (let i = 0; i < 400; i++) {
    player.sNorm += 0.25 / segment.lengthM;
    player.speedMs = 5;
    player.worldPos = roadGraph.sampleSegment(segmentId, player.sNorm).worldPos;
    traffic.update(0.05, player, weather, []);
    for (const a of [car, truck]) {
      if (Math.abs(a.sNorm - player.sNorm) * segment.lengthM < (8.2 + a.lengthM) / 2) {
        expect(Math.abs(a.lateralOffsetM)).toBeGreaterThan((2.5 + a.widthM) / 2);
      }
    }
  }
  for (const a of [car, truck]) {
    expect(a.state).toBe('cruising');
    expect(a.speedMs).toBeGreaterThan(0);
  }
  traffic.dispose();
});

it('follows a same-heading player and resumes when the player pulls away', () => {
  const roadGraph = createHimalayanRoadGraphSampler();
  const traffic = new TrafficAISystem({ scene: null, roadGraph, agentCount: 1 });
  const truck = traffic['agents'][0];
  traffic['agents'].splice(1);
  const segmentId = 'seg-main-01';
  Object.assign(truck, { segmentId, sNorm: 0.55, direction: -1, speedMs: 5 });
  const weather = makeWeather();
  const player = { segmentId, direction: -1 as const, speedMs: 0, sNorm: 0.53,
    worldPos: roadGraph.sampleSegment(segmentId, 0.53).worldPos };
  for (let i = 0; i < 40; i++) traffic.update(0.05, player, weather, []);
  expect(truck.speedMs).toBe(0);
  expect(truck.state).toBe('cruising');
  expect(truck.targetBayId).toBeNull();
  for (let i = 0; i < 120; i++) {
    player.speedMs = 6;
    player.sNorm -= 0.3 / roadGraph.getSegmentActualLengthM(segmentId);
    player.worldPos = roadGraph.sampleSegment(segmentId, player.sNorm).worldPos;
    traffic.update(0.05, player, weather, []);
  }
  expect(truck.speedMs).toBeGreaterThan(0);
  expect(truck.reversing).toBe(false);
  traffic.dispose();
});

it('clears the west junction queue using a physical turnout', () => {
  const roadGraph = createHimalayanRoadGraphSampler();
  const traffic = new TrafficAISystem({ scene: null, roadGraph });
  const segmentId = 'seg-main-02';
  const [bus, car, truck] = [traffic['agents'][1], traffic['agents'][2], traffic['agents'][4]];
  traffic['agents'].splice(0, traffic.getAgentCount(), bus, car, truck);
  for (const agent of [bus, car, truck]) {
    Object.assign(agent, { segmentId, speedMs: 0, state: 'cruising',
      direction: agent === bus ? 1 : -1,
      sNorm: agent === bus ? 0.93926 : agent === car ? 0.97627 : 0.96352 });
    agent.routeIndex = agent.routeSegmentIds.indexOf(segmentId);
  }
  const player = { segmentId, direction: 1 as const, speedMs: 0, sNorm: 0.88,
    worldPos: roadGraph.sampleSegment(segmentId, 0.88).worldPos };
  const weather = makeWeather();
  const parked = new Set<string>();
  for (let frame = 0; frame < 800 && bus.segmentId === segmentId; frame++) {
    traffic.update(0.05, player, weather, []);
    for (const a of [car, truck]) {
      if (a.state === 'waiting_in_bay' && Math.abs(a.lateralOffsetM) > 2.5) {
        const sample = roadGraph.sampleSegment(segmentId, a.sNorm);
        expect(sample.activeBayId).toBe(a.targetBayId);
        expect(Math.abs(a.lateralOffsetM - (sample.shelfOffsetM ?? 0)) + a.widthM / 2)
          .toBeLessThan(sample.widthM / 2);
        parked.add(a.id);
      }
    }
  }
  expect(parked.size).toBe(2);
  expect(bus.segmentId).toBe('seg-main-03');
  traffic.dispose();
});

it('backs the third vehicle into the long turnout without blocking the first two', () => {
  const roadGraph = createHimalayanRoadGraphSampler();
  const traffic = new TrafficAISystem({ scene: null, roadGraph });
  const segment = roadGraph.getGraph().segments[1];
  const segmentId = segment.id;
  const bay = segment.passingBays[1];
  const [rear, , middle, , front] = traffic['agents'];
  traffic['agents'].splice(0, traffic.getAgentCount(), rear, middle, front);
  for (const agent of [rear, middle, front]) {
    Object.assign(agent, { segmentId, speedMs: 0, direction: -1,
      sNorm: agent === rear ? 0.72338 : agent === middle ? 0.71088 : 0.70466,
      state: agent === rear ? 'cruising' : 'reversing_to_bay' });
    if (agent !== rear) Object.assign(agent, { targetBayId: bay.id,
      targetBaySNorm: bay.sNorm, targetBaySegmentId: segmentId,
      targetBayWidthM: bay.bayWidthM, targetBaySide: bay.side });
  }
  const weather = makeWeather();
  const player = { segmentId, direction: 1 as const, speedMs: 0, sNorm: 0.67,
    worldPos: roadGraph.sampleSegment(segmentId, 0.67).worldPos };
  for (let i = 0; i < 280; i++) {
    traffic.update(0.05, player, weather, []);
    for (const [a, b] of [[rear, middle], [middle, front]]) {
      expect((a.sNorm - b.sNorm) * segment.lengthM).toBeGreaterThan((a.lengthM + b.lengthM) / 2);
    }
  }
  for (const agent of [rear, middle, front]) {
    expect(agent.state).toBe('waiting_in_bay');
    expect(Math.abs(agent.lateralOffsetM)).toBeGreaterThan((agent.widthM + 2.5) / 2);
    expect(agent.speedMs).toBe(0);
  }
  for (let i = 0; i < 560; i++) {
    player.speedMs = 5;
    player.sNorm += 0.25 / segment.lengthM;
    player.worldPos = roadGraph.sampleSegment(segmentId, player.sNorm).worldPos;
    traffic.update(0.05, player, weather, []);
    for (const a of [rear, middle, front]) {
      if (Math.abs(a.sNorm - player.sNorm) * segment.lengthM < (8.2 + a.lengthM) / 2) {
        expect(Math.abs(a.lateralOffsetM)).toBeGreaterThan((a.widthM + 2.5) / 2);
      }
    }
  }
  for (const agent of [rear, middle, front]) {
    expect(agent.state).toBe('cruising');
    expect(agent.speedMs).toBeGreaterThan(0);
  }
  traffic.dispose();
});
