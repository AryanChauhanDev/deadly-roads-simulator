import { describe, expect, it } from 'vitest';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { HeavyVehiclePhysics, type IWorldEnvironmentQuery } from '../../src/physics/HeavyVehiclePhysics.ts';
import { LEVELS } from '../../src/world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../../src/world/LevelRouteGenerator.ts';
import { RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { computeSidePassPlan } from '../../src/ai/PassingBayNegotiator.ts';
import { TrafficAISystem, computeImpactPush } from '../../src/ai/TrafficAISystem.ts';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { fleetVehicleToSpec } from '../../src/fleet/fleetSpec.ts';
import type { VehicleSpec, WeatherCatalogSpec, WeatherState } from '../../src/schemas/index.ts';

const VEHICLES = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;
const WEATHER = weatherPresetsJson as WeatherCatalogSpec;
function weather(): WeatherState {
  const p = WEATHER.presets.clear;
  return { weather: p.id, timeOfDayHours: 10, timeScaleMultiplier: 1, rainIntensity: 0,
    fogDensity: p.fogDensity, visibilityM: p.visibilityM,
    surfaceFrictionMultiplier: p.surfaceFrictionMultiplier, crosswindMps: 0 };
}

describe('M8 glitch fix: spawn grounding (bus sky-fall)', () => {
  it.each(LEVELS.map((l) => [l.id, l] as const))(
    '%s: truck/bus/tractor spawn grounded and stay grounded',
    (_id, level) => {
      const sampler = new RoadGraphSampler(generateLevelRoadGraph(level));
      const heightField = new MountainHeightField(sampler, { terrain: level.terrain });
      const sample = sampler.sampleSegment('seg-main-01', 0.015);
      const specs = [
        VEHICLES.find((v) => v.id === 'garuda-k650')!,
        VEHICLES.find((v) => v.id === 'himachal-sherpa-420')!,
        fleetVehicleToSpec(FLEET_CATALOG.find((v) => v.category === 'bus')!),
        fleetVehicleToSpec(FLEET_CATALOG.find((v) => v.category === 'tractor')!),
      ];
      for (const spec of specs) {
        const env: IWorldEnvironmentQuery = {
          sampleRoad: (wp, hint) => sampler.findClosestSample(wp, hint),
          getWeatherState: weather,
          getWaterDepthM: () => 0,
          getOriginOffset: () => ({ x: 0, y: 0, z: 0 }),
          sampleTerrainFallback: (wp) => ({
            elevationY: heightField.sampleGroundHeight(wp.x, wp.z),
            normal: { x: 0, y: 1, z: 0 },
          }),
        };
        const physics = new HeavyVehiclePhysics(spec);
        physics.placeAlongRoadSample(sample, { x: 0, y: 0, z: 0 }, 0);
        const spawnDy = physics.getWorldPosition().y - sample.worldPos.y;
        expect(Math.abs(spawnDy)).toBeLessThan(0.1);
        let minDy = Infinity;
        for (let i = 0; i < 240; i++) {
          physics.step(1 / 120, { throttle: 0, brake: 1, steer: 0, horn: false }, env);
          const wp = physics.getWorldPosition();
          const dyNow = wp.y - sampler.findClosestSample(wp).worldPos.y;
          minDy = Math.min(minDy, dyNow);
        }
        const endWp = physics.getWorldPosition();
        const endDy = endWp.y - sampler.findClosestSample(endWp).worldPos.y;
        expect(minDy).toBeGreaterThan(-0.6); // never sinks/falls through
        expect(Math.abs(endDy)).toBeLessThan(0.45); // settled on road
        expect(physics.wheelGrounded.some(Boolean)).toBe(true);
      }
    },
  );
});

describe('M8 glitch fix: wider single-lane road', () => {
  it('bus-vs-bus side-pass feasible at minimum level width', () => {
    for (const level of LEVELS) {
      const plan = computeSidePassPlan({
        roadWidthM: level.route.widthMinM, cliffSide: 'right', agentDirection: 1,
        agentWidthM: 2.48, oncomingWidthM: 2.48,
        oncomingLateralOffsetM: 0, oncomingIsPlayer: true,
      });
      expect(plan.feasible, level.id).toBe(true);
      expect(plan.expectedSeparationM).toBeGreaterThanOrEqual(plan.requiredSeparationM - 1e-6);
    }
  });
});

describe('M8 glitch fix: AI impact push + cliff fall', () => {
  it('impact math: harder/faster hit pushes AI more, player sheds speed', () => {
    const tap = computeImpactPush({ playerMassKg: 11000, aiMassKg: 8500, relVelAlongNormalMs: 1 });
    const hit = computeImpactPush({ playerMassKg: 11000, aiMassKg: 8500, relVelAlongNormalMs: 10 });
    expect(hit.aiDeltaVMs).toBeGreaterThan(tap.aiDeltaVMs * 3);
    expect(hit.playerSpeedLossFrac).toBeGreaterThan(0);
    expect(hit.playerSpeedLossFrac).toBeLessThanOrEqual(0.08);
  });

  it('ramming an AI truck shoves it; pushed off cliff it falls and recycles', () => {
    const level = LEVELS[0];
    const sampler = new RoadGraphSampler(generateLevelRoadGraph(level));
    const impacts: unknown[] = [];
    const traffic = new TrafficAISystem({
      scene: null, roadGraph: sampler, agentCount: 3,
      onPlayerImpact: (ev) => impacts.push(ev),
    });
    const before = traffic.getSnapshots();
    const target = before[0];
    const seg = sampler.getGraph().segments.find((s) => s.id === target.segmentId)!;
    // Player just behind the AI on same segment, driving into it fast,
    // offset toward cliff side so the shove carries it over the lip.
    const playerSNorm = Math.max(0.02, target.sNorm - (target.direction * 6) / seg.lengthM);
    const sample = sampler.sampleSegment(target.segmentId, playerSNorm);
    let fell = false;
    let recycled = false;
    for (let i = 0; i < 600; i++) {
      const snap = traffic.getSnapshots().find((a) => a.id === target.id)!;
      if (snap.worldPos.y < sample.worldPos.y - 5) fell = true;
      if (fell && Math.abs(snap.worldPos.y - sampler.sampleSegment(snap.segmentId, snap.sNorm).worldPos.y) < 1) recycled = true;
      traffic.update(1 / 30, {
        worldPos: snap.worldPos, speedMs: 12, segmentId: snap.segmentId,
        sNorm: snap.sNorm, direction: snap.direction, lateralOffsetM: -1.2,
        lengthM: 8, widthM: 2.5, massKg: 14000,
        velocityWorld: { x: sample.right.x * 7, y: 0, z: sample.right.z * 7 },
      }, weather(), []);
    }
    expect(impacts.length).toBeGreaterThan(0);
    expect(fell || recycled).toBe(true);
    traffic.dispose();
  });
});
