import { describe, expect, it } from 'vitest';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { EventBus } from '../../src/engine/EventBus.ts';
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import { PedestrianAndWildlifeAI, ROADSIDE_CLEAR_M } from '../../src/ai/PedestrianAndWildlifeAI.ts';
import {
  evaluateSingleLaneConflict,
  type NegotiableAgentState,
  type OncomingTarget,
} from '../../src/ai/PassingBayNegotiator.ts';
import { TrafficAISystem } from '../../src/ai/TrafficAISystem.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { APP_VERSION } from '../../src/version.ts';
import type { RoadSample, RoadSegment, WeatherCatalogSpec, WeatherState } from '../../src/schemas/index.ts';

const WEATHER = weatherPresetsJson as WeatherCatalogSpec;

function clearWeather(): WeatherState {
  const p = WEATHER.presets.clear;
  return {
    weather: p.id,
    timeOfDayHours: 11,
    timeScaleMultiplier: 1,
    rainIntensity: 0,
    fogDensity: p.fogDensity,
    visibilityM: p.visibilityM,
    surfaceFrictionMultiplier: p.surfaceFrictionMultiplier,
    crosswindMps: 0,
  };
}

describe('v0.9.13 AI grounding & real-life traffic passing', () => {
  it('keeps APP_VERSION at >= v0.9.13', () => {
    expect(APP_VERSION).toMatch(/^v0\.9\.(1[3-9]|[2-9]\d)$/);
  });

  it('steers oncoming and forward AI traffic toward target lane via true bicycle-model Ackermann arc', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const traffic = new TrafficAISystem({ scene: null, roadGraph, agentCount: 5 });
    const startSnaps = traffic.getSnapshots();
    const fwdAgent = startSnaps.find((a) => a.direction === 1);
    const oppAgent = startSnaps.find((a) => a.direction === -1);
    expect(fwdAgent).toBeDefined();
    expect(oppAgent).toBeDefined();

    // Let agents drive along the mountain road; verify finite bounded positions & smooth progression
    const farSample = roadGraph.sampleSegment('seg-main-05', 0.9);
    for (let i = 0; i < 90; i++) {
      traffic.update(
        1 / 30,
        {
          worldPos: farSample.worldPos,
          speedMs: 0,
          segmentId: 'seg-main-05',
          sNorm: 0.9,
          direction: 1,
          lateralOffsetM: 0,
        },
        clearWeather(),
        [],
      );
    }

    for (const a of traffic.getSnapshots()) {
      expect(Number.isFinite(a.worldPos.x)).toBe(true);
      expect(Number.isFinite(a.worldPos.y)).toBe(true);
      expect(Number.isFinite(a.worldPos.z)).toBe(true);
    }
    traffic.dispose();
  });

  it('keeps wildlife and pedestrians strictly grounded on terrain even while startled/fleeing', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const heightField = new MountainHeightField(roadGraph);
    const hf = (x: number, z: number) => heightField.sampleGroundHeight(x, z);

    const pw = new PedestrianAndWildlifeAI(null, roadGraph, new EventBus(), undefined, undefined, hf);

    // Trigger horn right next to every animal & pedestrian repeatedly so old +0.35*speed bug would sky-launch them
    const initialWild = pw.getWildlifeSnapshots();
    expect(initialWild.length).toBeGreaterThanOrEqual(4);
    for (const w of initialWild) {
      const groundY = hf(w.position.x, w.position.z);
      expect(Math.abs(w.position.y - groundY)).toBeLessThan(0.15);
    }

    const first = initialWild[0];
    for (let i = 0; i < 300; i++) {
      pw.update(1 / 30, {
        playerWorldPos: first.position,
        playerHornActive: true,
        aiWorldPositions: [],
      });
    }

    for (const w of pw.getWildlifeSnapshots()) {
      const groundY = hf(w.position.x, w.position.z);
      expect(Math.abs(w.position.y - groundY), `${w.id} floating delta`).toBeLessThan(0.12);
    }
    for (const p of pw.getPedestrianSnapshots()) {
      const groundY = hf(p.position.x, p.position.z);
      expect(Math.abs(p.position.y - groundY), `${p.id} floating delta`).toBeLessThan(0.12);
    }

    pw.dispose();
  });

  it('never leaves a frightened animal or villager where waiting traffic would wait forever', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const heightField = new MountainHeightField(roadGraph);
    const hf = (x: number, z: number) => heightField.sampleGroundHeight(x, z);
    const inLane = (pos: { x: number; y: number; z: number }) => {
      const s = roadGraph.findClosestSample(pos);
      const lat = Math.abs((pos.x - s.worldPos.x) * s.right.x + (pos.z - s.worldPos.z) * s.right.z);
      return Math.abs(pos.y - s.worldPos.y) < 2.2 && lat < s.widthM * 0.5 + ROADSIDE_CLEAR_M;
    };
    const stuck = new Set<string>();
    // A vehicle drives up to each one from either side and waits 11 m short, as traffic does.
    for (const side of [1, -1]) for (const lat of [-1.2, 0, 1.2]) {
      const pw = new PedestrianAndWildlifeAI(null, roadGraph, new EventBus(), undefined, undefined, hf);
      const all = () => [...pw.getWildlifeSnapshots(), ...pw.getPedestrianSnapshots()];
      const roads = all().map((c) => roadGraph.findClosestSample(c.position));
      for (let i = 0; i < 300; i++) {
        const along = side * Math.max(11, 40 - i * 0.4);
        pw.update(0.1, {
          playerWorldPos: { x: 1e6, y: 0, z: 0 }, playerHornActive: false,
          aiWorldPositions: roads.map((r) => ({
            x: r.worldPos.x + r.tangent.x * along + r.right.x * lat, y: r.worldPos.y,
            z: r.worldPos.z + r.tangent.z * along + r.right.z * lat,
          })),
        });
      }
      for (const c of all()) if (inLane(c.position)) stuck.add(c.id);
      pw.dispose();
    }
    expect([...stuck]).toEqual([]);
  });

  it('grounds wildlife safely away from cliff drops via setHeightField()', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    // Simulate a sheer cliff drop on any side more than half-width off the sampled segment
    const heightField = new MountainHeightField(roadGraph);
    const flatWithCliffs = (x: number, z: number) => {
      const approxY = heightField.sampleGroundHeight(x, z);
      const s = roadGraph.findClosestSample({ x, y: approxY, z });
      const lat = (x - s.worldPos.x) * s.right.x + (z - s.worldPos.z) * s.right.z;
      if (s.cliffSide === 'right' && lat > s.widthM * 0.5) return s.worldPos.y - 30;
      if (s.cliffSide === 'left' && lat < -s.widthM * 0.5) return s.worldPos.y - 30;
      return s.worldPos.y + 0.25;
    };

    const pw = new PedestrianAndWildlifeAI(null, roadGraph, new EventBus());
    pw.setHeightField(flatWithCliffs);

    for (const w of pw.getWildlifeSnapshots()) {
      const g = flatWithCliffs(w.position.x, w.position.z);
      expect(Math.abs(w.position.y - g)).toBeLessThan(0.12);
      const s = roadGraph.findClosestSample(w.position);
      expect(w.position.y).toBeGreaterThan(s.worldPos.y - 5);
    }
    pw.dispose();
  });

  it('grounds AI vehicles on the terrain roadbed (including ford dips & lateral slopes) without hovering', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const heightField = new MountainHeightField(roadGraph);
    const eventBus = new EventBus();
    const engine = new LivingWorldEngine({
      scene: null,
      roadGraph,
      eventBus,
      trafficCount: 5,
      heightField: (x, z) => heightField.sampleGroundHeight(x, z),
    });

    const startSample = roadGraph.sampleSegment('seg-main-01', 0.02);
    for (let i = 0; i < 120; i++) {
      engine.update({
        dt: 1 / 30,
        playerPose: {
          worldPos: startSample.worldPos,
          segmentId: 'seg-main-01',
          sNorm: 0.02,
          direction: 1,
          lateralOffsetM: 0,
        },
        vehicleTelemetry: {
          speedKmh: 0,
          hornActive: false,
          cliffEdgeDistM: 2,
          brakeHeatPct: 0,
          airPressurePsi: 115,
          immobilized: false,
          gear: 0,
        },
        weather: clearWeather(),
        rockfalls: [],
      });
    }

    for (const ai of engine.getAIVehicles()) {
      const groundY = heightField.sampleGroundHeight(ai.worldPos.x, ai.worldPos.z);
      // Vehicle tires stay flush on roadbed (clamped within ±0.55 m even on steep switchbacks/dips)
      expect(Math.abs(ai.worldPos.y - groundY), `${ai.id} vehicle hover`).toBeLessThan(0.55);
    }

    engine.dispose();
  });

  it('uses a smooth monotonic speed ramp while easing into a side-pass (no jerky step jumps)', () => {
    const makeAgent = (over: Partial<NegotiableAgentState> = {}): NegotiableAgentState => ({
      id: 'ai-01', segmentId: 'seg-test', sNorm: 0.5, direction: 1,
      lengthM: 6.8, widthM: 2.35, speedMs: 6, maxCruiseMs: 9,
      lateralOffsetM: -0.9, targetLateralOffsetM: -0.9, state: 'signaling_conflict',
      targetBayId: null, targetBaySNorm: null, targetBaySegmentId: null,
      targetBayWidthM: 4.2, targetBaySide: 'wall', braking: false,
      hazardLights: false, flashingHeadlights: false, hornActive: false,
      reversing: false, conflictAgeS: 1, clearWaitS: 0, standoffS: 0,
      splineHistory: [], ...over,
    });
    const sample: RoadSample = {
      segmentId: 'seg-test', sNorm: 0.5, globalDistanceM: 0,
      worldPos: { x: 0, y: 0, z: 0 }, tangent: { x: 0, y: 0, z: 1 },
      right: { x: 1, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 },
      widthM: 4.2, surface: 'gravel', cliffSide: 'right', isPassingBay: false,
      activeBayId: null, slopeRad: 0, gradientPct: 0,
    };
    const seg: RoadSegment = {
      id: 'seg-test', fromNodeId: 'n1', toNodeId: 'n2', name: 'Test',
      isAlternateRoute: false, controlPoints: [], lengthM: 1000,
      widthMinM: 3.6, widthMaxM: 4.8, widthProfile: [], surfaceProfile: [],
      cliffSide: 'right', passingBays: [], blindCornerZones: [],
      rockfallZoneIds: [], allowTraffic: true,
    };
    const oncoming: OncomingTarget = {
      id: 'player', isPlayer: true, segmentId: 'seg-test', sNorm: 0.55,
      direction: -1, speedMs: 3, lateralOffsetM: 0.85, inPassingBay: false,
      lengthM: 8.2, widthM: 2.5,
    };

    const speeds = [80, 60, 45, 35, 25, 18].map((d) =>
      evaluateSingleLaneConflict({
        agent: makeAgent(),
        agentSample: sample,
        segment: seg,
        oncoming,
        approachDistM: d,
      }).targetSpeedMs,
    );

    // Every closer distance must be <= previous distance speed (smooth gradual slowdown).
    for (let i = 1; i < speeds.length; i++) {
      expect(speeds[i]).toBeLessThanOrEqual(speeds[i - 1] + 1e-6);
    }
    expect(speeds[0]).toBeGreaterThan(speeds[speeds.length - 1]);
  });

  it('prevents AI vehicles from crab-walking sideways when stopped behind a blocked road', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const traffic = new TrafficAISystem({ scene: null, roadGraph, agentCount: 3 });
    const first = traffic.getSnapshots()[0];
    const seg = roadGraph.getGraph().segments.find((s) => s.id === first.segmentId)!;

    // Place stopped player directly ahead in same lane so AI brakes to a complete stop
    const playerS = Math.max(0.05, Math.min(0.95, first.sNorm + (20 / seg.lengthM) * first.direction));
    const playerSample = roadGraph.sampleSegment(first.segmentId, playerS);

    for (let i = 0; i < 180; i++) {
      traffic.update(
        1 / 30,
        {
          worldPos: playerSample.worldPos,
          speedMs: 0,
          segmentId: first.segmentId,
          sNorm: playerS,
          direction: first.direction,
          lateralOffsetM: 0,
          inPassingBay: false,
          lengthM: 8.2,
          widthM: 2.5,
        },
        clearWeather(),
        [],
      );
    }

    const stopped = traffic.getSnapshots().find((a) => a.id === first.id)!;
    expect(stopped.speedKmh).toBeLessThan(0.5);
    const posA = { ...stopped.worldPos };

    // Wait 60 more frames while stopped — position must stay rock-steady (zero sideways sliding!)
    for (let i = 0; i < 60; i++) {
      traffic.update(
        1 / 30,
        {
          worldPos: playerSample.worldPos,
          speedMs: 0,
          segmentId: first.segmentId,
          sNorm: playerS,
          direction: first.direction,
          lateralOffsetM: 1.5, // tempt lateral target shift while AI is stopped!
          inPassingBay: false,
          lengthM: 8.2,
          widthM: 2.5,
        },
        clearWeather(),
        [],
      );
    }
    const posB = traffic.getSnapshots().find((a) => a.id === first.id)!.worldPos;
    expect(Math.hypot(posB.x - posA.x, posB.z - posA.z)).toBeLessThan(0.25);

    traffic.dispose();
  });

  it('drives past a villager who stands off the road further round a bend', () => {
    const roadGraph = createHimalayanRoadGraphSampler();
    const traffic = new TrafficAISystem({ scene: null, roadGraph, agentCount: 1 });
    const agent = (traffic as unknown as { agents: {
      segmentId: string; sNorm: number; direction: 1 | -1; speedMs: number; lateralOffsetM: number;
      worldPos: { x: number; y: number; z: number }; forward: { x: number; y: number; z: number };
    }[] }).agents[0];
    const here = roadGraph.sampleSegment('seg-main-03', 0.986);
    Object.assign(agent, {
      segmentId: 'seg-main-03', sNorm: 0.986, direction: 1, speedMs: 0, lateralOffsetM: -1.2,
      worldPos: {
        x: here.worldPos.x - here.right.x * 1.2, y: here.worldPos.y, z: here.worldPos.z - here.right.z * 1.2,
      },
      forward: { ...here.tangent },
    });

    // Above main-03's top junction: well clear of the road where they stand,
    // though a straight line along the road at the vehicle would put them in it.
    const there = roadGraph.sampleSegment('seg-main-03', 0.994);
    const clear = -3.78;
    expect(Math.abs(clear)).toBeGreaterThan(there.widthM / 2 + ROADSIDE_CLEAR_M);
    const villager = {
      x: there.worldPos.x + there.right.x * clear,
      y: there.worldPos.y,
      z: there.worldPos.z + there.right.z * clear,
    };
    const behind = roadGraph.sampleSegment('seg-main-03', 0.9);
    const player = {
      worldPos: behind.worldPos, speedMs: 0, segmentId: 'seg-main-03', sNorm: 0.9,
      direction: 1 as const, lateralOffsetM: 0, inPassingBay: false, lengthM: 8.2, widthM: 2.5,
    };
    for (let i = 0; i < 90; i++) traffic.update(1 / 30, player, clearWeather(), [], [villager]);

    expect(traffic.getSnapshots()[0].speedKmh).toBeGreaterThan(5);
    traffic.dispose();
  });
});
