import { describe, expect, it } from 'vitest';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { EventBus } from '../../src/engine/EventBus.ts';
import {
  HeavyVehiclePhysics,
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

  it('keeps the 6x4 truck rear-wheel drive and reports wheel-specific drive slip', () => {
    const { env } = createFlatRoadEnv('clear', 'gravel');
    const physics = new HeavyVehiclePhysics(truckSpec);
    physics.placeAtWorldPose(
      { x: 0, y: 2840.25, z: 0 },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: 0, y: 0, z: 0 },
    );

    let telemetry = physics.getTelemetry();
    for (let i = 0; i < 180; i++) {
      telemetry = physics.step(
        1 / 60,
        { throttle: 1, brake: 0, steer: 0, horn: false },
        env,
      );
    }

    expect(telemetry.awdEngaged).toBe(false);
    expect(telemetry.wheelLongitudinalSlipRatio?.slice(0, 2)).toEqual([0, 0]);
    expect(telemetry.wheelLongitudinalSlipRatio?.slice(2).some((slip) => slip > 0)).toBe(true);
    expect(telemetry.wheelAngularSpeedsRadS).toHaveLength(6);
    expect(telemetry.wheelNormalLoadsN).toHaveLength(6);

    const steeredTelemetry = physics.step(
      1 / 60,
      { throttle: 0, brake: 0, steer: 0.25, horn: false },
      env,
    );
    const frontSteering = steeredTelemetry.wheelSteeringAnglesRad ?? [];
    expect(frontSteering[1]).toBeGreaterThan(frontSteering[0]);
    expect(frontSteering.slice(2)).toEqual([0, 0, 0, 0]);
    physics.dispose();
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

  it('applies persistent component damage that degrades steering, braking, and engine output', () => {
    const bus = new EventBus();
    const events: string[] = [];
    bus.on('vehicle:collision', () => events.push('collision'));

    const damage = new ComponentDamageSystem(truckSpec, bus);
    damage.stepClock(0.2, 0, 120);

    // Front-left impact hitting wheel_fl, suspension_fl, steering, brakes, engine
    const frontLeftImpact = damage.processImpact(
      { x: -1.0, y: 2840.7, z: 10 },
      { x: -0.95, y: 0.7, z: truckSpec.axles[0].zOffsetM },
      { x: 0.4, y: 0, z: -0.9 },
      24000,
      'boulder',
    );
    expect(frontLeftImpact).not.toBeNull();
    expect(events.length).toBe(1);

    damage.stepClock(0.2, 0, 120);
    // Second heavy frontal impact to push engine below 60% for misfire & severe degradation
    damage.processImpact(
      { x: 0, y: 2840.8, z: 12 },
      { x: 0, y: 0.8, z: truckSpec.lengthM * 0.46 },
      { x: 0, y: 0, z: -1 },
      32000,
      'rock-wall',
    );

    const mods = damage.getModifiers();
    const state = damage.getState();

    expect(state.overallPct).toBeLessThan(85);
    expect(state.components.steering).toBeLessThan(0.85);
    expect(state.components.brakes).toBeLessThan(0.85);
    expect(state.components.engine).toBeLessThan(0.6);
    expect(mods.steeringLockMultiplier).toBeLessThan(1);
    expect(Math.abs(mods.steeringPullRad)).toBeGreaterThan(0);
    expect(mods.brakeClampingMultiplier).toBeLessThan(1);
    expect(mods.engineTorqueMultiplier).toBeLessThan(0.8);

    // Misfire triggers intermittently across simTime when engine < 0.6
    let misfireObserved = mods.engineMisfireActive;
    for (let i = 0; i < 60 && !misfireObserved; i++) {
      damage.stepClock(0.05, 0, 120);
      misfireObserved = damage.getModifiers().engineMisfireActive;
    }
    expect(misfireObserved).toBe(true);

    // Persistent serialization / restoration
    const restored = new ComponentDamageSystem(truckSpec);
    restored.loadState(state);
    expect(restored.getState().overallPct).toBe(state.overallPct);
    expect(restored.getState().components.engine).toBe(state.components.engine);
    expect(restored.getState().deformHits.length).toBe(state.deformHits.length);

    // Verify damaged brakes increase stopping distance in HeavyVehiclePhysics
    const { env } = createFlatRoadEnv('clear', 'tarmac');
    const healthyPhys = new HeavyVehiclePhysics(truckSpec);
    healthyPhys.placeAtWorldPose(
      { x: 0, y: 2840.25, z: 0 },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: 0, y: 0, z: 0 },
    );
    const damagedPhys = new HeavyVehiclePhysics(truckSpec, { damageSystem: restored });
    damagedPhys.placeAtWorldPose(
      { x: 0, y: 2840.25, z: 0 },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: 0, y: 0, z: 0 },
    );

    // Accelerate healthy to target speed, copy same braking test using a healthy accel then damaged brakes
    for (let i = 0; i < 240; i++) {
      healthyPhys.step(1 / 60, { throttle: 1, brake: 0, steer: 0, horn: false }, env);
    }
    const healthyStart = healthyPhys.getWorldPosition().z;
    for (let i = 0; i < 400; i++) {
      const t = healthyPhys.step(
        1 / 60,
        { throttle: 0, brake: 1, steer: 0, horn: false, autoShiftAssist: false },
        env,
      );
      if (t.speedKmh < 0.5) break;
    }
    const healthyStopDist = healthyPhys.getWorldPosition().z - healthyStart;

    // Now simulate identical healthy run then inject severe brake damage right before braking
    const brakeDamage = new ComponentDamageSystem(truckSpec);
    for (let hit = 0; hit < 3; hit++) {
      brakeDamage.stepClock(0.2, 0, 120);
      brakeDamage.processImpact(
        { x: 0, y: 2842.0, z: -2 },
        { x: 0, y: truckSpec.heightM * 0.7, z: -truckSpec.lengthM * 0.44 },
        { x: 0, y: 0, z: 1 },
        35000,
        'rear-wall',
      );
    }
    expect(brakeDamage.getModifiers().brakeClampingMultiplier).toBeLessThan(0.35);

    const postImpactPhys = new HeavyVehiclePhysics(truckSpec);
    postImpactPhys.placeAtWorldPose(
      { x: 0, y: 2840.25, z: 0 },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: 0, y: 0, z: 0 },
    );
    for (let i = 0; i < 240; i++) {
      postImpactPhys.step(1 / 60, { throttle: 1, brake: 0, steer: 0, horn: false }, env);
    }
    postImpactPhys.damageSystem.loadState(brakeDamage.getState());
    const dmgStart = postImpactPhys.getWorldPosition().z;
    for (let i = 0; i < 400; i++) {
      const t = postImpactPhys.step(
        1 / 60,
        { throttle: 0, brake: 1, steer: 0, horn: false, autoShiftAssist: false },
        env,
      );
      if (t.speedKmh < 0.5) break;
    }
    const damagedStopDist = postImpactPhys.getWorldPosition().z - dmgStart;

    expect(damagedStopDist).toBeGreaterThan(healthyStopDist * 1.25);

    healthyPhys.dispose();
    damagedPhys.dispose();
    postImpactPhys.dispose();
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

it('retains separated parts independently of the deformation history until full repair', () => {
  const damage = new ComponentDamageSystem(VEHICLES[0]);
  damage.recordDetachedPart('front-bumper');
  damage.recordDetachedPart('front-bumper');
  const restored = new ComponentDamageSystem(VEHICLES[0]);
  restored.loadState(JSON.parse(JSON.stringify(damage.getState())));
  expect(restored.getState().detachedParts).toEqual(['front-bumper']);
  restored.repairAll();
  expect(restored.getState().detachedParts).toEqual([]);
  expect(damage.getState().detachedParts).toEqual(['front-bumper']);
});
