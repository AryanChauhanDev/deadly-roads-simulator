import { describe, expect, it } from 'vitest';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { EventBus } from '../../src/engine/EventBus.ts';
import {
  HeavyVehiclePhysics,
  computeTargetYawRate,
  type IWorldEnvironmentQuery,
} from '../../src/physics/HeavyVehiclePhysics.ts';
import { ComponentDamageSystem } from '../../src/physics/ComponentDamageSystem.ts';
import { RecoverySystem } from '../../src/physics/RecoverySystem.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type {
  RoadSample,
  SurfaceType,
  Vec3,
  VehicleSpec,
  WeatherCatalogSpec,
  WeatherId,
  WeatherState,
} from '../../src/schemas/index.ts';

const VEHICLES = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;
const WEATHER_CATALOG = weatherPresetsJson as WeatherCatalogSpec;

function getVehicleSpec(id: string): VehicleSpec {
  const spec = VEHICLES.find((v) => v.id === id);
  if (!spec) throw new Error(`Missing vehicle spec: ${id}`);
  return spec;
}

function makeWeatherState(id: WeatherId): WeatherState {
  const preset = WEATHER_CATALOG.presets[id];
  return {
    weather: preset.id,
    timeOfDayHours: 10,
    timeScaleMultiplier: 1,
    rainIntensity: preset.rainIntensity,
    fogDensity: preset.fogDensity,
    visibilityM: preset.visibilityM,
    surfaceFrictionMultiplier: preset.surfaceFrictionMultiplier,
    crosswindMps: preset.crosswindMps,
  };
}

function createFlatRoadEnv(
  initialWeather: WeatherId = 'clear',
  surface: SurfaceType = 'gravel',
): {
  env: IWorldEnvironmentQuery;
  setWeather: (id: WeatherId) => void;
} {
  let weather = makeWeatherState(initialWeather);
  const env: IWorldEnvironmentQuery = {
    sampleRoad(worldPos: Vec3): RoadSample {
      return {
        segmentId: 'seg-main-01',
        sNorm: 0.2,
        globalDistanceM: worldPos.z,
        worldPos: { x: 0, y: 2840, z: worldPos.z },
        tangent: { x: 0, y: 0, z: 1 },
        right: { x: 1, y: 0, z: 0 },
        normal: { x: 0, y: 1, z: 0 },
        widthM: 4.0,
        surface,
        cliffSide: 'right',
        isPassingBay: false,
        activeBayId: null,
        slopeRad: 0,
        gradientPct: 0,
      };
    },
    getWeatherState: () => weather,
    getWaterDepthM: () => 0,
    getOriginOffset: () => ({ x: 0, y: 0, z: 0 }),
    sampleTerrainFallback: () => ({
      elevationY: 2840,
      normal: { x: 0, y: 1, z: 0 },
    }),
  };
  return {
    env,
    setWeather: (id: WeatherId) => {
      weather = makeWeatherState(id);
    },
  };
}

describe('HeavyVehiclePhysics, ComponentDamageSystem & RecoverySystem', () => {
  const truckSpec = getVehicleSpec('garuda-k650');
  const busSpec = getVehicleSpec('himachal-sherpa-420');

  it('accelerates and steers both garuda-k650 and himachal-sherpa-420 in headless analytical mode', () => {
    for (const spec of [truckSpec, busSpec]) {
      const { env } = createFlatRoadEnv('clear');
      const physics = new HeavyVehiclePhysics(spec);
      physics.placeAtWorldPose(
        { x: 0, y: 2840.25, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0, y: 0, z: 0 },
      );

      let lastTelemetry = physics.getTelemetry();
      for (let i = 0; i < 180; i++) {
        lastTelemetry = physics.step(
          1 / 60,
          { throttle: 1, brake: 0, steer: 0.25, horn: false },
          env,
        );
      }

      const endPos = physics.getWorldPosition();
      expect(lastTelemetry.speedKmh).toBeGreaterThan(10);
      expect(lastTelemetry.steerAngleRad).toBeGreaterThan(0.05);
      expect(endPos.z).toBeGreaterThan(3);
      expect(endPos.x).toBeGreaterThan(0.2);
      expect(physics.wheelGrounded.some(Boolean)).toBe(true);
      expect(physics.wheelAngles).toHaveLength(spec.axles.length * 2);
      for (const angle of physics.wheelAngles) expect(angle).toBeGreaterThan(1);
      expect(physics.wheelAngles[0]).not.toBeCloseTo(physics.wheelAngles[1]);
      physics.dispose();
    }
  });

  it('actually changes heading when steering (M4b regression: truck went straight)', () => {
    // Pure yaw-rate model: sign, reverse flip, grip cap.
    expect(computeTargetYawRate(8, 4.45, 0.45, 0.72)).toBeGreaterThan(0.3);
    expect(computeTargetYawRate(8, 4.45, -0.45, 0.72)).toBeLessThan(-0.3);
    expect(computeTargetYawRate(-3, 4.45, 0.45, 0.72)).toBeLessThan(0);
    expect(Math.abs(computeTargetYawRate(25, 4.45, 0.6, 0.72))).toBeLessThan(0.25);
    expect(computeTargetYawRate(8, 4.45, 0, 0.72)).toBe(0);

    const yawOf = (p: HeavyVehiclePhysics) => {
      const q = p.getRotationQuat();
      return Math.atan2(
        2 * (q.w * q.y + q.x * q.z),
        1 - 2 * (q.y * q.y + q.z * q.z),
      );
    };
    for (const steer of [1, -1]) {
      const { env } = createFlatRoadEnv('clear');
      const physics = new HeavyVehiclePhysics(truckSpec);
      physics.placeAtWorldPose(
        { x: 0, y: 2840.25, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0, y: 0, z: 0 },
      );
      for (let i = 0; i < 120; i++) {
        physics.step(1 / 60, { throttle: 0.85, brake: 0, steer: 0, horn: false }, env);
      }
      const yawBefore = yawOf(physics);
      for (let i = 0; i < 180; i++) {
        physics.step(1 / 60, { throttle: 0.7, brake: 0, steer, horn: false }, env);
      }
      const yawDelta = yawOf(physics) - yawBefore;
      // Heading must visibly rotate toward the steered side, not stay frozen.
      expect(Math.sign(yawDelta)).toBe(steer);
      expect(Math.abs(yawDelta)).toBeGreaterThan(0.35);
      physics.dispose();
    }
  });

  it('updates total mass, CG height/longitudinal shift, and inertia when cargo or passengers change', () => {
    const truck = new HeavyVehiclePhysics(truckSpec);
    const emptyTruck = truck.getMassPropertiesSnapshot();
    truck.setPayload(7400, 0);
    const loadedTruck = truck.getMassPropertiesSnapshot();

    expect(loadedTruck.mass).toBe(emptyTruck.mass + 7400);
    expect(loadedTruck.centerOfMass.y).toBeGreaterThan(emptyTruck.centerOfMass.y);
    expect(loadedTruck.centerOfMass.z).toBeLessThan(emptyTruck.centerOfMass.z);
    expect(loadedTruck.inertia.y).toBeGreaterThan(emptyTruck.inertia.y);
    truck.dispose();

    const bus = new HeavyVehiclePhysics(busSpec);
    const emptyBus = bus.getMassPropertiesSnapshot();
    bus.setPayload(1200, 30);
    const loadedBus = bus.getMassPropertiesSnapshot();

    expect(loadedBus.mass).toBe(emptyBus.mass + 1200 + 30 * 72);
    expect(loadedBus.centerOfMass.y).toBeGreaterThan(emptyBus.centerOfMass.y);
    expect(loadedBus.centerOfMass.z).toBeLessThan(emptyBus.centerOfMass.z);
    expect(loadedBus.inertia.x).toBeGreaterThan(emptyBus.inertia.x);
    bus.dispose();
  });

  it('increases braking distance in rain and storm compared to clear dry weather', () => {
    const measureStoppingDistance = (weatherId: WeatherId): number => {
      const { env, setWeather } = createFlatRoadEnv('clear');
      const physics = new HeavyVehiclePhysics(truckSpec);
      physics.placeAtWorldPose(
        { x: 0, y: 2840.25, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0, y: 0, z: 0 },
      );

      // Accelerate identically on dry gravel to ~40+ km/h
      for (let i = 0; i < 300; i++) {
        physics.step(1 / 60, { throttle: 1, brake: 0, steer: 0, horn: false }, env);
      }
      const brakeStartZ = physics.getWorldPosition().z;

      // Switch weather right when slamming service brakes
      setWeather(weatherId);
      for (let i = 0; i < 600; i++) {
        const tel = physics.step(
          1 / 60,
          { throttle: 0, brake: 1, steer: 0, horn: false, autoShiftAssist: false },
          env,
        );
        if (tel.speedKmh < 0.5) break;
      }

      const stopZ = physics.getWorldPosition().z;
      physics.dispose();
      return stopZ - brakeStartZ;
    };

    const clearDist = measureStoppingDistance('clear');
    const rainDist = measureStoppingDistance('rain');
    const stormDist = measureStoppingDistance('storm');

    expect(clearDist).toBeGreaterThan(3);
    expect(rainDist).toBeGreaterThan(clearDist * 1.15);
    expect(stormDist).toBeGreaterThan(rainDist * 1.12);
  });

  it('M5 outer-damage-only: impacts dent the body but never reduce speed/power or immobilize', () => {
    const bus = new EventBus();
    const events: string[] = [];
    bus.on('vehicle:collision', () => events.push('collision'));

    const damage = new ComponentDamageSystem(truckSpec, bus);
    damage.stepClock(0.2, 0, 120);

    // Repeated heavy frontal / wheel impacts that previously destroyed
    // engine, steering, brakes and wheels
    for (let hit = 0; hit < 6; hit++) {
      damage.stepClock(0.2, 0, 120);
      const impact = damage.processImpact(
        { x: -1.0, y: 2840.7, z: 10 },
        { x: -0.95, y: 0.7, z: truckSpec.axles[0].zOffsetM },
        { x: 0.4, y: 0, z: -0.9 },
        40000,
        'boulder',
      );
      expect(impact).not.toBeNull();
      // Only outer/visual components are ever affected
      for (const id of impact!.affectedComponents) {
        expect(['chassis', 'windshield', 'headlights']).toContain(id);
      }
    }
    expect(events.length).toBe(6);

    const state = damage.getState();
    // Outer visual damage is real and persistent
    expect(state.overallPct).toBeLessThan(100);
    expect(state.components.chassis).toBeLessThan(1);
    expect(state.deformHits.length).toBe(6);
    // Internal components never degrade
    expect(state.components.engine).toBe(1);
    expect(state.components.steering).toBe(1);
    expect(state.components.brakes).toBe(1);
    expect(state.components.wheel_fl).toBe(1);
    expect(state.components.suspension_fl).toBe(1);

    // Modifiers fully neutral: no torque/steering/brake/traction loss, no misfire
    for (let i = 0; i < 30; i++) {
      damage.stepClock(0.05, 0, 120);
      const mods = damage.getModifiers();
      expect(mods.engineTorqueMultiplier).toBe(1);
      expect(mods.engineMisfireActive).toBe(false);
      expect(mods.steeringLockMultiplier).toBe(1);
      expect(mods.steeringPullRad).toBe(0);
      expect(mods.brakeClampingMultiplier).toBe(1);
      expect(mods.wheelTractionMultipliers.every((m) => m === 1)).toBe(true);
      expect(mods.wheelDragMultipliers.every((m) => m === 1)).toBe(true);
      expect(mods.suspensionStiffnessMultipliers.every((m) => m === 1)).toBe(true);
    }

    // Persistence: outer damage + deform hits survive, internal stays healed
    const restored = new ComponentDamageSystem(truckSpec);
    restored.loadState(state);
    expect(restored.getState().overallPct).toBe(state.overallPct);
    expect(restored.getState().deformHits.length).toBe(state.deformHits.length);
    expect(restored.getState().components.engine).toBe(1);

    // Pre-M5 save with a destroyed engine heals internal damage on load
    const legacy = new ComponentDamageSystem(truckSpec);
    legacy.loadState({
      ...state,
      components: { ...state.components, engine: 0, steering: 0.1, brakes: 0 },
    });
    expect(legacy.getState().components.engine).toBe(1);
    expect(legacy.getModifiers().engineTorqueMultiplier).toBe(1);

    // Driving proof: heavily "damaged" truck accelerates and brakes
    // identically to a healthy one (damage does not affect speed/power)
    const { env } = createFlatRoadEnv('clear', 'tarmac');
    const runDriveCycle = (phys: HeavyVehiclePhysics) => {
      phys.placeAtWorldPose(
        { x: 0, y: 2840.25, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0, y: 0, z: 0 },
      );
      let topSpeedKmh = 0;
      for (let i = 0; i < 240; i++) {
        const t = phys.step(1 / 60, { throttle: 1, brake: 0, steer: 0, horn: false }, env);
        topSpeedKmh = Math.max(topSpeedKmh, t.speedKmh);
      }
      const brakeStartZ = phys.getWorldPosition().z;
      for (let i = 0; i < 400; i++) {
        const t = phys.step(
          1 / 60,
          { throttle: 0, brake: 1, steer: 0, horn: false, autoShiftAssist: false },
          env,
        );
        if (t.speedKmh < 0.5) break;
      }
      return { topSpeedKmh, stopDist: phys.getWorldPosition().z - brakeStartZ };
    };
    const healthyPhys = new HeavyVehiclePhysics(truckSpec);
    const healthy = runDriveCycle(healthyPhys);
    const damagedPhys = new HeavyVehiclePhysics(truckSpec, { damageSystem: restored });
    const damaged = runDriveCycle(damagedPhys);
    expect(damaged.topSpeedKmh).toBeCloseTo(healthy.topSpeedKmh, 5);
    expect(damaged.stopDist).toBeCloseTo(healthy.stopDist, 5);
    expect(damagedPhys.getTelemetry().immobilized).toBe(false);

    // Damage alone never immobilizes via RecoverySystem (engine_destroyed off)
    const recovery = new RecoverySystem(new EventBus());
    const sampler = createHimalayanRoadGraphSampler();
    const sample = sampler.sampleSegment('seg-main-02', 0.5);
    const telemetry = {
      ...damagedPhys.getTelemetry(),
      speedKmh: 0,
      cliffEdgeDistM: 1.2,
      fuelPct: 80,
      rollDeg: 0,
      pitchDeg: 0,
    };
    for (let i = 0; i < 30; i++) {
      recovery.update(0.1, telemetry, sample.worldPos, sample, damagedPhys);
    }
    expect(recovery.getStatus().immobilized).toBe(false);
    expect(recovery.getStatus().reason).toBeNull();

    healthyPhys.dispose();
    damagedPhys.dispose();
  });

  it('immobilizes on cliff-fall or overturn without auto-reset, and recovers via winch or tow preserving damage & fuel', () => {
    const sampler = createHimalayanRoadGraphSampler();
    const bus = new EventBus();
    const immobilizedReasons: string[] = [];
    bus.on('vehicle:immobilized', (e) => immobilizedReasons.push(e.reason));

    const recovery = new RecoverySystem(bus);
    const physics = new HeavyVehiclePhysics(truckSpec, { initialFuelPct: 62 });
    const origin = { x: 0, y: 0, z: 0 };

    const sample = sampler.sampleSegment('seg-main-02', 0.5);
    // Drop truck 18 m below and 6 m off the right cliff edge
    const cliffPos: Vec3 = {
      x: sample.worldPos.x + sample.right.x * 7,
      y: sample.worldPos.y - 18,
      z: sample.worldPos.z + sample.right.z * 7,
    };
    physics.placeAtWorldPose(cliffPos, { x: 0, y: 0, z: 0, w: 1 }, origin);
    physics.damageSystem.processImpact(
      cliffPos,
      { x: 0, y: 0.4, z: 2.5 },
      { x: 0, y: 1, z: 0 },
      18000,
      'cliff-rocks',
    );
    const damageBeforeRecovery = physics.damageSystem.getState().overallPct;
    expect(damageBeforeRecovery).toBeLessThan(100);

    const baseTelemetry = physics.getTelemetry();
    const cliffTelemetry = {
      ...baseTelemetry,
      speedKmh: 0.4,
      cliffEdgeDistM: -5.5,
      fuelPct: 62,
    };

    for (let i = 0; i < 25; i++) {
      recovery.update(0.1, cliffTelemetry, cliffPos, sample, physics);
    }

    expect(recovery.getStatus().immobilized).toBe(true);
    expect(recovery.getStatus().reason).toBe('off_road_cliff');
    expect(immobilizedReasons).toEqual(['off_road_cliff']);

    // Verify NO auto-reset occurs across additional updates
    for (let i = 0; i < 20; i++) {
      recovery.update(0.1, cliffTelemetry, cliffPos, sample, physics);
    }
    expect(recovery.getStatus().immobilized).toBe(true);
    expect(physics.getWorldPosition(origin).y).toBeCloseTo(cliffPos.y, 1);

    // Winch recovery repositions onto nearest road and preserves damage + fuel
    const winchRes = recovery.winchToNearestRoad(physics, sampler, origin, 200, 350);
    expect(winchRes.success).toBe(true);
    expect(winchRes.mode).toBe('winch');
    expect(winchRes.deductedCredits).toBe(200);
    expect(winchRes.unpaidDebtCredits).toBe(150);
    expect(recovery.getStatus().immobilized).toBe(false);
    expect(physics.damageSystem.getState().overallPct).toBe(damageBeforeRecovery);
    expect(physics.getWorldPosition(origin).y).toBeGreaterThan(sample.worldPos.y - 1);

    // Overturn check (> 72 deg roll)
    const overturnedTelemetry = {
      ...physics.getTelemetry(),
      speedKmh: 0.2,
      rollDeg: 86,
      cliffEdgeDistM: 0.4,
    };
    for (let i = 0; i < 20; i++) {
      recovery.update(0.1, overturnedTelemetry, physics.getWorldPosition(origin), sample, physics);
    }
    expect(recovery.getStatus().immobilized).toBe(true);
    expect(recovery.getStatus().reason).toBe('overturned');

    // Tow to Baltal Depot preserves damage & fuel until repaired in garage
    const towRes = recovery.towToGarage(physics, sampler, origin, 1000, 600, 'node-baltal-depot');
    expect(towRes.success).toBe(true);
    expect(towRes.mode).toBe('tow');
    expect(towRes.targetSegmentId).toBe('seg-main-01');
    expect(towRes.deductedCredits).toBe(600);
    expect(towRes.unpaidDebtCredits).toBe(0);
    expect(recovery.getStatus().immobilized).toBe(false);
    expect(physics.damageSystem.getState().overallPct).toBe(damageBeforeRecovery);

    physics.dispose();
  });
});

describe('automatic gearbox after an abrupt stop', () => {
  it('shifts back down to first when stopped in a high gear with the throttle held', () => {
    const base = createHimalayanRoadGraphSampler().sampleSegment('seg-main-01', 0.05);
    const flat: RoadSample = { ...base, worldPos: { x: 0, y: 0, z: 0 }, tangent: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 } };
    const env: IWorldEnvironmentQuery = {
      sampleRoad: (wp) => ({ ...flat, worldPos: { x: 0, y: 0, z: wp.z } }),
      getWeatherState: () => ({ id: 'clear', weather: 'clear', timeOfDayHours: 12, timeScaleMultiplier: 1, rainIntensity: 0, precipitationIntensity: 0, fogDensity: 0, visibilityM: 10000, surfaceFrictionMultiplier: 1, crosswindMps: 0 }),
      getWaterDepthM: () => 0,
      getOriginOffset: () => ({ x: 0, y: 0, z: 0 }),
      sampleTerrainFallback: () => ({ elevationY: 0, normal: { x: 0, y: 1, z: 0 } }),
    };
    const physics = new HeavyVehiclePhysics(getVehicleSpec('garuda-k650'));
    physics.placeAlongRoadSample(flat, { x: 0, y: 0, z: 0 }, 0);
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 120; i++) {
        physics.step(1 / 120, { throttle: 1, brake: 0, steer: 0, horn: false }, env);
      }
    };
    run(6);
    expect(physics.getTelemetry().gear).toBeGreaterThanOrEqual(3);
    // Held stationary with the throttle down, as when the wheels cannot move the truck.
    for (let i = 0; i < 3 * 120; i++) {
      for (let k = 0; k < 8; k++) physics.applyImpactSpeedLoss(0.6);
      run(1 / 120);
    }
    expect(physics.getTelemetry().gear).toBe(1);
  });
});
