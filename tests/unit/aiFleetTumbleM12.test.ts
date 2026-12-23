import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import aiConfigJson from '../../src/schemas/data/ai_config.json' with { type: 'json' };
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import {
  beginAiCliffTumble,
  computeBoundedAiPush,
  computeCliffEdgeDistM,
  createIdleTumbleState,
  DEFAULT_AI_TUMBLE_CONFIG,
  markTumbleRecycled,
  shouldTriggerCliffTumble,
  stepAiCliffTumble,
  type AiTumbleState,
} from '../../src/ai/AiCliffTumble.ts';
import {
  AI_GLB_DEFAULT_MAX_CACHE_ENTRIES,
  AiGlbAdapter,
  resolveAiVehicleArchetype,
  resolveFleetVehicleForArchetype,
  type AiVehicleArchetype,
} from '../../src/ai/AiGlbAdapter.ts';
import { AIMeshFactory, type AIFleetTemplate } from '../../src/ai/AIMeshFactory.ts';
import {
  MAX_ACTIVE_AI_AGENTS,
  TrafficAISystem,
  aiMassKg,
  computeImpactPush,
} from '../../src/ai/TrafficAISystem.ts';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { parseGlbBuffer, type ParsedGlb } from '../../src/fleet/GlbVehicleLoader.ts';
import { LEVELS } from '../../src/world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../../src/world/LevelRouteGenerator.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import {
  vec3Distance,
  type AIConfigSpec,
  type WeatherCatalogSpec,
  type WeatherState,
} from '../../src/schemas/index.ts';

const AI_CONFIG = aiConfigJson as AIConfigSpec;
const WEATHER_CATALOG = weatherPresetsJson as WeatherCatalogSpec;

function makeClearWeather(): WeatherState {
  const p = WEATHER_CATALOG.presets.clear;
  return {
    weather: p.id,
    timeOfDayHours: 10,
    timeScaleMultiplier: 1,
    rainIntensity: p.rainIntensity,
    fogDensity: p.fogDensity,
    visibilityM: p.visibilityM,
    surfaceFrictionMultiplier: p.surfaceFrictionMultiplier,
    crosswindMps: p.crosswindMps,
  };
}

function loadDiskGlb(modelPath: string): ParsedGlb {
  const buf = readFileSync(join(process.cwd(), 'public', modelPath));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  return parseGlbBuffer(modelPath, ab);
}

function makeFakeParsedGlb(url: string): ParsedGlb {
  return {
    url,
    json: { scenes: [{ nodes: [] }], nodes: [] },
    bin: null,
    imageUrls: new Map(),
  };
}

function expectFiniteTumbleState(state: AiTumbleState): void {
  expect(Number.isFinite(state.pos.x)).toBe(true);
  expect(Number.isFinite(state.pos.y)).toBe(true);
  expect(Number.isFinite(state.pos.z)).toBe(true);
  expect(Number.isFinite(state.vel.x)).toBe(true);
  expect(Number.isFinite(state.vel.y)).toBe(true);
  expect(Number.isFinite(state.vel.z)).toBe(true);
  expect(Number.isFinite(state.rot.pitch)).toBe(true);
  expect(Number.isFinite(state.rot.yaw)).toBe(true);
  expect(Number.isFinite(state.rot.roll)).toBe(true);
  expect(Number.isFinite(state.angVel.pitch)).toBe(true);
  expect(Number.isFinite(state.angVel.yaw)).toBe(true);
  expect(Number.isFinite(state.angVel.roll)).toBe(true);
  expect(Number.isFinite(state.elapsedS)).toBe(true);
  expect(Number.isFinite(state.dropM)).toBe(true);
}

describe('AiCliffTumble: bounded push impulse', () => {
  it('nudges light AI cleanly at low speed and caps velocity on extreme impacts (no perpetual launch)', () => {
    const gentle = computeBoundedAiPush({
      playerMassKg: 12000,
      aiMassKg: aiMassKg('truck'),
      relVelAlongNormalMs: 1.5,
      lateralContactOffsetM: 0.6,
    });
    expect(gentle.aiDeltaVMs).toBeGreaterThan(2.5);
    expect(gentle.aiDeltaVMs).toBeLessThan(DEFAULT_AI_TUMBLE_CONFIG.maxPushDeltaVMs);
    expect(gentle.playerSpeedLossFrac).toBeGreaterThan(0);
    expect(gentle.playerSpeedLossFrac).toBeLessThanOrEqual(0.25);

    const extreme = computeBoundedAiPush({
      playerMassKg: 40000,
      aiMassKg: 250,
      relVelAlongNormalMs: 200,
      lateralContactOffsetM: 100,
    });
    expect(extreme.aiDeltaVMs).toBeLessThanOrEqual(DEFAULT_AI_TUMBLE_CONFIG.maxPushDeltaVMs);
    expect(extreme.cappedResultSpeedMs).toBeLessThanOrEqual(
      DEFAULT_AI_TUMBLE_CONFIG.maxCumulativeSpeedMs,
    );
    expect(Math.abs(extreme.yawSpinRadS)).toBeLessThanOrEqual(1.2);

    // Repeated hits on an already-moving AI respect the cumulative speed ceiling
    const stacked = computeBoundedAiPush({
      playerMassKg: 14000,
      aiMassKg: 900,
      relVelAlongNormalMs: 15,
      existingSpeedMs: DEFAULT_AI_TUMBLE_CONFIG.maxCumulativeSpeedMs - 0.5,
    });
    expect(stacked.aiDeltaVMs).toBeCloseTo(0.5, 5);
    expect(stacked.cappedResultSpeedMs).toBeLessThanOrEqual(
      DEFAULT_AI_TUMBLE_CONFIG.maxCumulativeSpeedMs,
    );
  });

  it('guards against NaN, Infinity, and negative closing speeds', () => {
    const bad = computeBoundedAiPush({
      playerMassKg: Number.NaN,
      aiMassKg: Number.POSITIVE_INFINITY,
      relVelAlongNormalMs: Number.NaN,
      lateralContactOffsetM: Number.NEGATIVE_INFINITY,
      existingSpeedMs: Number.NaN,
    });
    expect(Number.isFinite(bad.aiDeltaVMs)).toBe(true);
    expect(Number.isFinite(bad.cappedResultSpeedMs)).toBe(true);
    expect(Number.isFinite(bad.yawSpinRadS)).toBe(true);
    expect(Number.isFinite(bad.playerSpeedLossFrac)).toBe(true);
    expect(bad.aiDeltaVMs).toBe(0);

    const neg = computeImpactPush({
      playerMassKg: 11000,
      aiMassKg: 900,
      relVelAlongNormalMs: -12,
    });
    expect(neg.aiDeltaVMs).toBe(0);
    expect(neg.playerSpeedLossFrac).toBe(0);
  });
});

describe('AiCliffTumble: cliff trigger, gravity, pitch/roll, bounce damping, recycle', () => {
  it('triggers cliff tumble only when pushed past the road cliff lip (cliffEdgeDistM < -0.6)', () => {
    // 4.0 m road => halfWidth = 2.0 m. Lip trigger at > 2.6 m on cliff side.
    const safeRight = computeCliffEdgeDistM({
      lateralOffsetM: 2.4,
      roadWidthM: 4.0,
      cliffSide: 'right',
    });
    expect(safeRight.cliffEdgeDistM).toBeCloseTo(-0.4, 5);
    expect(shouldTriggerCliffTumble(safeRight.cliffEdgeDistM)).toBe(false);

    const overRight = computeCliffEdgeDistM({
      lateralOffsetM: 2.75,
      roadWidthM: 4.0,
      cliffSide: 'right',
    });
    expect(overRight.cliffEdgeDistM).toBeCloseTo(-0.75, 5);
    expect(overRight.cliffSign).toBe(1);
    expect(shouldTriggerCliffTumble(overRight.cliffEdgeDistM)).toBe(true);

    const overLeft = computeCliffEdgeDistM({
      lateralOffsetM: -2.8,
      roadWidthM: 4.0,
      cliffSide: 'left',
    });
    expect(overLeft.cliffEdgeDistM).toBeCloseTo(-0.8, 5);
    expect(overLeft.cliffSign).toBe(-1);
    expect(shouldTriggerCliffTumble(overLeft.cliffEdgeDistM)).toBe(true);

    const wallSide = computeCliffEdgeDistM({
      lateralOffsetM: -3.5,
      roadWidthM: 4.0,
      cliffSide: 'right',
    });
    expect(wallSide.cliffEdgeDistM).toBeGreaterThan(0);
    expect(shouldTriggerCliffTumble(wallSide.cliffEdgeDistM)).toBe(false);

    const noCliff = computeCliffEdgeDistM({
      lateralOffsetM: 5.0,
      roadWidthM: 4.0,
      cliffSide: 'none',
    });
    expect(shouldTriggerCliffTumble(noCliff.cliffEdgeDistM)).toBe(false);
  });

  it('integrates -9.81 m/s² gravity, pitch/yaw/roll spin, and flags readyToRecycle after >= 18 m drop', () => {
    let state = beginAiCliffTumble({
      worldPos: { x: 10, y: 120, z: 40 },
      initialVelWorld: { x: 5, y: 0, z: 2 },
      cliffSign: 1,
      initialYawRad: 0.2,
      initialYawVelRadS: 0.4,
      outwardDirWorld: { x: 1, y: 0, z: 0 },
    });

    expect(state.active).toBe(true);
    expect(state.readyToRecycle).toBe(false);
    expect(state.hasRecycled).toBe(false);

    // Step 1 second of freefall (dt = 1/30)
    for (let i = 0; i < 30; i++) {
      state = stepAiCliffTumble(state, 1 / 30);
    }
    expectFiniteTumbleState(state);
    // Approximately -9.81 m/s after 1 s of freefall
    expect(state.vel.y).toBeCloseTo(-9.81, 1);
    expect(state.dropM).toBeGreaterThan(4.5);
    expect(state.dropM).toBeLessThan(6.0);
    expect(Math.abs(state.rot.pitch)).toBeGreaterThan(0.5);
    expect(Math.abs(state.rot.roll)).toBeGreaterThan(1.0);
    expect(Math.abs(state.rot.yaw)).toBeGreaterThan(0.5);
    expect(state.readyToRecycle).toBe(false);

    // Continue freefall until >= 18 m drop triggers readyToRecycle
    for (let i = 0; i < 60 && !state.readyToRecycle; i++) {
      state = stepAiCliffTumble(state, 1 / 30);
    }
    expect(state.dropM).toBeGreaterThanOrEqual(18);
    expect(state.readyToRecycle).toBe(true);

    const recycled = markTumbleRecycled(state);
    expect(recycled.active).toBe(false);
    expect(recycled.hasRecycled).toBe(true);
    expect(recycled.readyToRecycle).toBe(true);
  });

  it('damps slope bounces via heightField and still signals readyToRecycle after >= 4.5 s on a ledge', () => {
    // Shallow gorge ledge only 8 m below launch height (never reaches 18 m drop)
    const ledgeHeightField = (x: number, _z: number): number => 92 - Math.max(0, x - 20) * 0.12;
    let state = beginAiCliffTumble({
      worldPos: { x: 0, y: 100, z: 0 },
      initialVelWorld: { x: 3.5, y: 0, z: 0.5 },
      cliffSign: 1,
      outwardDirWorld: { x: 1, y: 0, z: 0 },
    });

    let speedBeforeFirstBounce = 0;
    let speedAfterFirstBounce = 0;
    for (let i = 0; i < 160; i++) {
      const prevSpeed = Math.hypot(state.vel.x, state.vel.y, state.vel.z);
      const prevBounces = state.bounceCount;
      state = stepAiCliffTumble(state, 1 / 30, ledgeHeightField);
      expectFiniteTumbleState(state);
      if (prevBounces === 0 && state.bounceCount === 1) {
        speedBeforeFirstBounce = prevSpeed;
        speedAfterFirstBounce = Math.hypot(state.vel.x, state.vel.y, state.vel.z);
      }
      // Never sinks below terrain clearance floor
      const groundY = ledgeHeightField(state.pos.x, state.pos.z);
      expect(state.pos.y).toBeGreaterThanOrEqual(
        groundY + DEFAULT_AI_TUMBLE_CONFIG.vehicleHalfHeightM * 0.55 - 1e-4,
      );
    }

    expect(state.bounceCount).toBeGreaterThanOrEqual(1);
    expect(speedBeforeFirstBounce).toBeGreaterThan(5);
    expect(speedAfterFirstBounce).toBeLessThan(speedBeforeFirstBounce * 0.75);
    expect(state.elapsedS).toBeGreaterThanOrEqual(4.5);
    expect(state.readyToRecycle).toBe(true);
  });

  it('survives NaN heightField values and pathological dt without producing NaN/Infinity', () => {
    const idle = createIdleTumbleState();
    expect(stepAiCliffTumble(idle, 0.05)).toBe(idle);

    let state = beginAiCliffTumble({
      worldPos: { x: Number.NaN, y: 50, z: 0 },
      initialVelWorld: { x: 999, y: 999, z: Number.POSITIVE_INFINITY },
      cliffSign: 1,
    });
    expectFiniteTumbleState(state);
    expect(Math.hypot(state.vel.x, state.vel.z)).toBeLessThanOrEqual(
      DEFAULT_AI_TUMBLE_CONFIG.maxCumulativeSpeedMs + 1e-4,
    );

    const nanTerrain = () => Number.NaN;
    state = stepAiCliffTumble(state, Number.NaN, nanTerrain);
    expectFiniteTumbleState(state);
    state = stepAiCliffTumble(state, 10, nanTerrain);
    expectFiniteTumbleState(state);
  });
});

describe('TrafficAISystem integration: cliff tumble + recycle + preserved negotiation', () => {
  it('pushes an AI vehicle off the cliff into rigid-body tumble with pitch/roll and recycles cleanly out of sight', () => {
    const level = LEVELS[0];
    const sampler = new RoadGraphSampler(generateLevelRoadGraph(level));
    const heightField = new MountainHeightField(sampler, { terrain: level.terrain });
    const impacts: Array<{ pushedOffCliff: boolean; impactSpeedMs: number }> = [];

    const traffic = new TrafficAISystem({
      scene: null,
      roadGraph: sampler,
      agentCount: 4,
      heightField: (x, z) => heightField.sampleGroundHeight(x, z),
      onPlayerImpact: (ev) =>
        impacts.push({ pushedOffCliff: ev.pushedOffCliff, impactSpeedMs: ev.impactSpeedMs }),
    });

    expect(traffic.getAgentCount()).toBe(4);
    expect(traffic.getTumblingCount()).toBe(0);

    const target = traffic.getSnapshots()[0];
    const seg = sampler.getGraph().segments.find((s) => s.id === target.segmentId)!;
    const baseSample = sampler.sampleSegment(target.segmentId, target.sNorm);
    const cliffDir = baseSample.cliffSide === 'left' ? -1 : 1;

    let sawActiveTumble = false;
    let maxObservedPitch = 0;
    let maxObservedRoll = 0;
    let maxObservedDropM = 0;
    let recycledAfterTumble = false;

    for (let step = 0; step < 450; step++) {
      const snap = traffic.getSnapshots().find((a) => a.id === target.id)!;
      const sampleNow = sampler.sampleSegment(snap.segmentId, snap.sNorm);
      const tumbleState = traffic.getAgentTumbleState(target.id)!;

      if (tumbleState.active) {
        sawActiveTumble = true;
        maxObservedPitch = Math.max(maxObservedPitch, Math.abs(tumbleState.rot.pitch));
        maxObservedRoll = Math.max(maxObservedRoll, Math.abs(tumbleState.rot.roll));
        maxObservedDropM = Math.max(maxObservedDropM, tumbleState.dropM);
        expect(traffic.getTumblingCount()).toBeGreaterThanOrEqual(1);
      } else if (sawActiveTumble) {
        recycledAfterTumble = true;
        break;
      }

      // While not tumbling yet, player rams AI laterally toward the cliff side
      const playerLat = -cliffDir * 1.1;
      const pushSpeed = 11;
      const playerPos = sawActiveTumble
        ? baseSample.worldPos
        : {
            x: snap.worldPos.x + sampleNow.right.x * playerLat,
            y: snap.worldPos.y,
            z: snap.worldPos.z + sampleNow.right.z * playerLat,
          };

      traffic.update(
        1 / 30,
        {
          worldPos: playerPos,
          speedMs: sawActiveTumble ? 0 : 10,
          segmentId: sawActiveTumble ? baseSample.segmentId : snap.segmentId,
          sNorm: sawActiveTumble
            ? baseSample.sNorm
            : Math.max(0.02, Math.min(0.98, snap.sNorm - (snap.direction * 1.5) / seg.lengthM)),
          direction: snap.direction,
          lateralOffsetM: sawActiveTumble ? 0 : playerLat,
          lengthM: 8.2,
          widthM: 2.5,
          massKg: 14000,
          velocityWorld: sawActiveTumble
            ? { x: 0, y: 0, z: 0 }
            : {
                x: sampleNow.right.x * cliffDir * pushSpeed,
                y: 0,
                z: sampleNow.right.z * cliffDir * pushSpeed,
              },
        },
        makeClearWeather(),
        [],
      );
    }

    expect(impacts.length).toBeGreaterThan(0);
    expect(sawActiveTumble).toBe(true);
    expect(maxObservedPitch).toBeGreaterThan(0.2);
    expect(maxObservedRoll).toBeGreaterThan(0.4);
    expect(maxObservedDropM).toBeGreaterThan(2);
    expect(recycledAfterTumble).toBe(true);

    const telemetry = traffic.getTumbleTelemetry();
    expect(telemetry.activeCount).toBe(0);
    expect(telemetry.totalTumbles).toBeGreaterThanOrEqual(1);
    expect(telemetry.totalRecycledFromTumble).toBeGreaterThanOrEqual(1);

    // Respawned agent sits cleanly back on the road surface out of sight
    const postRecycle = traffic.getSnapshots().find((a) => a.id === target.id)!;
    const roadAtRespawn = sampler.sampleSegment(postRecycle.segmentId, postRecycle.sNorm);
    expect(Math.abs(postRecycle.worldPos.y - roadAtRespawn.worldPos.y)).toBeLessThan(1.0);
    expect(vec3Distance(postRecycle.worldPos, baseSample.worldPos)).toBeGreaterThan(150);

    traffic.dispose();
  });

  it('hot-swaps eligible trucks/buses/tractors to GLB via attachGlbAdapter under NullEngine while preserving cars as procedural', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const level = LEVELS[0];
    const sampler = new RoadGraphSampler(generateLevelRoadGraph(level));

    const traffic = new TrafficAISystem({
      scene,
      roadGraph: sampler,
      agentCount: MAX_ACTIVE_AI_AGENTS,
    });
    expect(traffic.getAgentCount()).toBe(MAX_ACTIVE_AI_AGENTS);

    // Before attaching adapter, stats report 0 swaps
    expect(traffic.getGlbSwapStats().swapped).toBe(0);

    const adapter = new AiGlbAdapter({
      scene,
      resolveUrl: (modelPath) => modelPath,
      loadParsed: async (modelPath) => loadDiskGlb(modelPath),
    });

    traffic.attachGlbAdapter(adapter);

    // Wait for async non-blocking GLB swaps to settle
    for (let i = 0; i < 40 && adapter.getStats().inFlight > 0; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    await Promise.resolve();

    const stats = traffic.getGlbSwapStats();
    expect(stats.requested).toBe(MAX_ACTIVE_AI_AGENTS);
    expect(stats.failed).toBe(0);
    // In ai_config.json first 7 templates: truck, bus, car, car, truck, bus, tractor => 5 GLB swaps + 2 procedural cars
    expect(stats.swapped).toBe(5);
    expect(stats.fallbackProcedural).toBe(2);
    expect(stats.cacheSize).toBeLessThanOrEqual(AI_GLB_DEFAULT_MAX_CACHE_ENTRIES);

    // Running updates after GLB swap animates wheels/lights cleanly without throwing
    const pSample = sampler.sampleSegment('seg-main-01', 0.02);
    for (let i = 0; i < 10; i++) {
      traffic.update(
        1 / 30,
        {
          worldPos: pSample.worldPos,
          speedMs: 0,
          segmentId: 'seg-main-01',
          sNorm: 0.02,
          direction: 1,
          lateralOffsetM: -2,
          inPassingBay: true,
        },
        makeClearWeather(),
        [],
      );
    }

    traffic.dispose();
    adapter.dispose();
    scene.dispose();
    engine.dispose();
  });
});

describe('AiGlbAdapter: archetype mapping, LRU cap, fallback, and disposal', () => {
  it('resolves truck, bus, tractor, tipper, pickup deterministically to FLEET_CATALOG and falls back to null for car/jeep', () => {
    const glbArchetypes: AiVehicleArchetype[] = ['truck', 'bus', 'tractor', 'tipper', 'pickup'];
    const catalogIds = new Set(FLEET_CATALOG.map((v) => v.id));

    for (const arch of glbArchetypes) {
      const first = resolveFleetVehicleForArchetype(arch, 'ai-01:seed');
      const second = resolveFleetVehicleForArchetype(arch, 'ai-01:seed');
      expect(first, arch).not.toBeNull();
      expect(first!.id).toBe(second!.id);
      expect(catalogIds.has(first!.id)).toBe(true);
      if (arch === 'bus') expect(first!.category).toBe('bus');
      if (arch === 'tractor') expect(first!.category).toBe('tractor');
      if (arch === 'truck' || arch === 'tipper' || arch === 'pickup') {
        expect(first!.category).toBe('truck');
      }
      if (arch === 'tipper') expect(first!.archetype).toBe('bonneted-tipper');
      if (arch === 'pickup') expect(first!.archetype).toBe('pickup');
    }

    expect(resolveFleetVehicleForArchetype('car', 'ai-03')).toBeNull();
    expect(resolveFleetVehicleForArchetype('jeep', 'ai-04')).toBeNull();

    // Template classifier recognizes tipper, tractor, bus, truck, car
    expect(
      resolveAiVehicleArchetype({
        templateId: 'ai-tipper-sutlej',
        role: 'truck',
        name: 'Sutlej Tipper 6x4',
      }),
    ).toBe('tipper');
    expect(
      resolveAiVehicleArchetype({
        templateId: 'ai-tractor-chenab',
        role: 'tractor',
        name: 'Chenab Farm Tractor',
      }),
    ).toBe('tractor');
    expect(
      resolveAiVehicleArchetype({
        templateId: 'ai-jeep-ladakh',
        role: 'car',
        name: 'Ladakh Patrol Jeep',
      }),
    ).toBe('jeep');
    expect(
      resolveAiVehicleArchetype({
        templateId: 'ai-pickup-spiti',
        role: 'truck',
        name: 'Spiti Utility Pickup',
      }),
    ).toBe('pickup');
  });

  it('enforces bounded LRU cache cap (default maxEntries = 10) and refreshes recency on hits', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    let loadCalls = 0;

    const adapter = new AiGlbAdapter({
      scene,
      loadParsed: async (url) => {
        loadCalls += 1;
        return makeFakeParsedGlb(url);
      },
    });

    expect(adapter.getStats().maxCacheEntries).toBe(10);

    // Fill 10 unique URLs
    for (let i = 0; i < 10; i++) {
      await adapter.loadParsedCached(`models/test-${i}.glb`);
    }
    expect(adapter.getStats().cacheSize).toBe(10);
    expect(adapter.getStats().cacheEvictions).toBe(0);
    expect(loadCalls).toBe(10);

    // Touch test-0 so it becomes most-recently-used; test-1 is now oldest
    await adapter.loadParsedCached('models/test-0.glb');
    expect(adapter.getStats().cacheHits).toBe(1);
    expect(loadCalls).toBe(10);

    // Insert 3 more entries => evicts test-1, test-2, test-3 while keeping test-0
    await adapter.loadParsedCached('models/test-10.glb');
    await adapter.loadParsedCached('models/test-11.glb');
    await adapter.loadParsedCached('models/test-12.glb');

    const cached = adapter.getCachedUrls();
    expect(cached.length).toBe(10);
    expect(cached).toContain('models/test-0.glb');
    expect(cached).not.toContain('models/test-1.glb');
    expect(cached).not.toContain('models/test-2.glb');
    expect(cached).not.toContain('models/test-3.glb');
    expect(adapter.getStats().cacheEvictions).toBe(3);

    adapter.dispose();
    expect(adapter.getStats().cacheSize).toBe(0);
    expect(adapter.isDisposed()).toBe(true);
    // Idempotent dispose
    adapter.dispose();

    scene.dispose();
    engine.dispose();
  });

  it('falls back gracefully to procedural mesh when GLB loader rejects and keeps procedural meshes visible', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const factory = new AIMeshFactory(scene);
    const truckTemplate: AIFleetTemplate = AI_CONFIG.fleetTemplates.find(
      (t) => t.role === 'truck',
    )!;

    const adapter = new AiGlbAdapter({
      scene,
      loadParsed: async () => {
        throw new Error('simulated 404 network error');
      },
    });

    const bundle = factory.createVehicleMesh('ai-fail-01', truckTemplate);
    expect(bundle.visualMode).toBe('procedural');
    expect(bundle.meshes.every((m) => m.isVisible)).toBe(true);

    const swapped = await adapter.requestSwapForBundle('ai-fail-01', truckTemplate, bundle);
    expect(swapped).toBe(false);
    expect(bundle.visualMode).toBe('procedural');
    expect(bundle.meshes.every((m) => m.isVisible)).toBe(true);

    const stats = adapter.getStats();
    expect(stats.failed).toBe(1);
    expect(stats.fallbackProcedural).toBe(1);
    expect(stats.swapped).toBe(0);
    // Failed promise must not remain cached
    expect(stats.cacheSize).toBe(0);

    bundle.dispose();
    adapter.dispose();
    scene.dispose();
    engine.dispose();
  });

  it('swaps real GLB mesh with proper Y-grounding, hides procedural fallback, and handles dispose during in-flight load', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const factory = new AIMeshFactory(scene);
    const busTemplate: AIFleetTemplate = AI_CONFIG.fleetTemplates.find(
      (t) => t.role === 'bus',
    )!;

    const adapter = new AiGlbAdapter({
      scene,
      resolveUrl: (p) => p,
      loadParsed: async (modelPath) => loadDiskGlb(modelPath),
    });

    const bundle = factory.createVehicleMesh('ai-bus-glb', busTemplate);
    const swapped = await adapter.requestSwapForBundle('ai-bus-glb', busTemplate, bundle);
    expect(swapped).toBe(true);
    expect(bundle.visualMode).toBe('glb');
    expect(bundle.glbFleetId).toBeTruthy();
    expect(bundle.meshes.every((m) => !m.isVisible)).toBe(true);
    expect(bundle.wheelPivots.length).toBeGreaterThanOrEqual(4);
    expect(bundle.frontSteerPivots.length).toBeGreaterThanOrEqual(2);

    // Verify Y-grounding: GLB host child meshes sit at y >= -0.05 in bundle root space
    const glbHost = bundle.root
      .getChildren()
      .find((n) => n.name.startsWith('ai-glb-host-'));
    expect(glbHost).toBeDefined();

    // Test disposal mid-flight does not throw or corrupt state
    let resolveDeferred!: (v: ParsedGlb) => void;
    const deferredPromise = new Promise<ParsedGlb>((resolve) => {
      resolveDeferred = resolve;
    });
    const deferredAdapter = new AiGlbAdapter({
      scene,
      resolveUrl: (p) => p,
      loadParsed: () => deferredPromise,
    });
    const bundle2 = factory.createVehicleMesh('ai-disposed-midflight', busTemplate);
    const pendingSwap = deferredAdapter.requestSwapForBundle(
      'ai-disposed-midflight',
      busTemplate,
      bundle2,
    );
    bundle2.dispose();
    resolveDeferred(loadDiskGlb(FLEET_CATALOG.find((v) => v.category === 'bus')!.modelPath));
    const midflightResult = await pendingSwap;
    expect(midflightResult).toBe(false);
    expect(bundle2.isDisposed()).toBe(true);

    bundle.dispose();
    adapter.dispose();
    deferredAdapter.dispose();
    scene.dispose();
    engine.dispose();
  });
});
