import { describe, expect, it } from 'vitest';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import { winchDeltaV } from '../../src/game/DrivingFunDirector.ts';
import { getBlockedDrivingNotice } from '../../src/ui/hudPreferences.ts';
import { RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { RecoverySystem } from '../../src/physics/RecoverySystem.ts';
import { computeCameraShakeM } from '../../src/game/cameraShake.ts';
import { computeRepairCosts } from '../../src/game/repairCosts.ts';
import { ComponentDamageSystem } from '../../src/physics/ComponentDamageSystem.ts';
import { EngineThermalModel } from '../../src/physics/EngineThermalModel.ts';
import { HeavyVehiclePhysics, type IWorldEnvironmentQuery } from '../../src/physics/HeavyVehiclePhysics.ts';
import { TyreSystem, type TyreStepInput } from '../../src/physics/TyreSystem.ts';
import type { SurfaceType, Vec3, VehicleSpec } from '../../src/schemas/index.ts';

const TRUCK = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles.find((v) => v.id === 'garuda-k650')!;
const DT = 1 / 120;
const WHEELS = TRUCK.axles.length * 2;

const wheelInput = (patch: Partial<TyreStepInput> = {}): TyreStepInput => ({
  loadN: (TRUCK.curbWeightKg * 9.81) / WHEELS,
  slipSpeedMs: 0,
  ...patch,
});
/** Coarse steps are fine here: the model is integrated for minutes at a time. */
function drive(
  tyres: TyreSystem,
  seconds: number,
  opts: { speedMs?: number; surface?: SurfaceType; ambientC?: number; failures?: boolean; wheel?: Partial<TyreStepInput> } = {},
): void {
  const input = Array.from({ length: WHEELS }, () => wheelInput(opts.wheel));
  for (let t = 0; t < seconds; t += 0.1) {
    tyres.step(0.1, input, {
      speedMs: opts.speedMs ?? 14,
      surface: opts.surface ?? 'gravel',
      ambientC: opts.ambientC ?? 15,
      failures: opts.failures ?? true,
    });
  }
}

describe('TyreSystem', () => {
  it('starts at ambient temperature and nominal cold pressure', () => {
    const tyres = new TyreSystem(TRUCK);
    drive(tyres, 0.1, { speedMs: 0 });
    const [first] = tyres.getReadout();
    expect(tyres.getReadout()).toHaveLength(WHEELS);
    expect(first.tempC).toBeCloseTo(15, 0);
    expect(first.pressureBar).toBeGreaterThan(7.5);
    expect(first.pressureBar).toBeLessThan(8.3);
  });

  it('warms up and gains pressure at road speed, then cools when parked', () => {
    const tyres = new TyreSystem(TRUCK);
    drive(tyres, 0.1);
    const cold = tyres.getReadout()[0];
    drive(tyres, 1800);
    const hot = tyres.getReadout()[0];
    expect(hot.tempC).toBeGreaterThan(cold.tempC + 15);
    expect(hot.tempC).toBeLessThan(90);
    expect(hot.pressureBar).toBeGreaterThan(cold.pressureBar + 0.4);
    drive(tyres, 1800, { speedMs: 0 });
    expect(tyres.getReadout()[0].tempC).toBeLessThan(hot.tempC - 5);
  });

  it('wears faster when spinning on rock than when rolling', () => {
    const rolling = new TyreSystem(TRUCK);
    const spinning = new TyreSystem(TRUCK);
    drive(rolling, 60, { surface: 'rock' });
    drive(spinning, 60, { surface: 'rock', wheel: { slipSpeedMs: 3 } });
    expect(rolling.getReadout()[0].wear).toBe(0);
    expect(spinning.getReadout()[0].wear).toBeGreaterThan(0);
  });

  it('punctures after hard rock strikes, goes flat over time, and loses grip', () => {
    const tyres = new TyreSystem(TRUCK);
    tyres.strike(0, 0.9);
    expect(tyres.getReadout()[0].leaking).toBe(false);
    tyres.strike(0, 0.9);
    expect(tyres.getReadout()[0].leaking).toBe(true);
    drive(tyres, 5);
    const early = tyres.getReadout()[0].pressureBar;
    drive(tyres, 240);
    expect(early).toBeGreaterThan(tyres.getReadout()[0].pressureBar);
    expect(tyres.getReadout()[0].flat).toBe(true);
    expect(tyres.getReadout()[1].flat).toBe(false);
    expect(tyres.gripMultiplier(0)).toBeLessThan(0.7);
    expect(tyres.dragMultiplier(0)).toBeGreaterThan(2);
    expect(tyres.gripMultiplier(1)).toBeGreaterThan(0.95);
  });

  it('blows out when an under-inflated tyre is driven hot', () => {
    const tyres = new TyreSystem(TRUCK);
    tyres.load([{ gas: 0.35, wear: 0, carcass: 0, leaking: false }]);
    drive(tyres, 3600, { speedMs: 22, ambientC: 42 });
    expect(tyres.getReadout()[0].flat).toBe(true);
    expect(tyres.getReadout()[1].flat).toBe(false);
  });

  it('never wears or fails while failures are off', () => {
    const tyres = new TyreSystem(TRUCK);
    drive(tyres, 600, {
      surface: 'rock',
      ambientC: 45,
      failures: false,
      wheel: { loadN: 200_000, slipSpeedMs: 10 },
    });
    expect(tyres.getState().every((s) => s.wear === 0 && s.carcass === 0 && !s.leaking && s.gas === 1)).toBe(true);
  });

  it('ignores damaged saved values', () => {
    const tyres = new TyreSystem(TRUCK);
    tyres.load([{ gas: Number.NaN, wear: 9, carcass: -1, leaking: 'x' }, null] as never);
    expect(tyres.getState()[0]).toEqual({ gas: 1, wear: 1, carcass: 0, leaking: false });
    expect(tyres.getState()).toHaveLength(WHEELS);
  });
});

describe('EngineThermalModel', () => {
  const ratedW = TRUCK.powerHp * 745.7;
  const settle = (load: number, speedMs: number, ambientC: number, altitudeM: number, health = 1) => {
    const engine = new EngineThermalModel(ratedW);
    for (let t = 0; t < 3600; t += 0.1) {
      engine.step(0.1, { brakePowerW: ratedW * load, running: true, speedMs, ambientC, altitudeM, engineHealth: health });
    }
    return engine;
  };

  it('holds a normal working temperature on an ordinary mountain climb', () => {
    const c = settle(0.55, 8, 12, 3200).coolantC;
    expect(c).toBeGreaterThan(80);
    expect(c).toBeLessThan(100);
  });

  it('does not overheat a healthy engine at full load on the high pass', () => {
    expect(settle(0.85, 5, 15, 3500).torqueMultiplier).toBe(1);
  });

  it('overheats in desert heat at full load and walking pace, and cuts torque', () => {
    const engine = settle(1, 1.5, 45, 600);
    expect(engine.coolantC).toBeGreaterThan(105);
    expect(engine.torqueMultiplier).toBeLessThan(1);
    expect(engine.torqueMultiplier).toBeGreaterThanOrEqual(0.5);
  });

  it('overheats a badly damaged engine on a climb that a healthy one manages', () => {
    expect(settle(0.85, 5, 15, 3500, 0.2).torqueMultiplier).toBeLessThan(1);
    // On a light load the fan still copes, but the engine runs hotter.
    expect(settle(0.4, 5, 15, 3500, 0.2).torqueMultiplier).toBe(1);
    expect(settle(0.4, 5, 15, 3500, 0.2).coolantC).toBeGreaterThan(settle(0.4, 5, 15, 3500).coolantC + 3);
  });

  it('cools to ambient when stopped', () => {
    const engine = settle(0.6, 6, 25, 3000);
    for (let t = 0; t < 6 * 3600; t += 0.5) {
      engine.step(0.5, { brakePowerW: 0, running: false, speedMs: 0, ambientC: 5, altitudeM: 3000, engineHealth: 1 });
    }
    expect(engine.coolantC).toBeLessThan(15);
  });
});

describe('mechanical damage mode', () => {
  const frontLeftHit = (system: ComponentDamageSystem, impulse = 60_000) =>
    system.processImpact(
      { x: 0, y: 0, z: 0 },
      { x: -1.1, y: 0.6, z: TRUCK.axles[0].zOffsetM },
      { x: 1, y: 0, z: 0 },
      impulse,
    );

  it('stays outer-only by default', () => {
    const system = new ComponentDamageSystem(TRUCK);
    frontLeftHit(system);
    expect(system.getState().components.wheel_fl).toBe(1);
    expect(system.getState().tyres?.[0].carcass).toBe(0);
    expect(system.getModifiers().wheelTractionMultipliers).toEqual(new Array(WHEELS).fill(1));
  });

  it('realistic mode damages parts, tyres and handling, but never kills the engine', () => {
    const system = new ComponentDamageSystem(TRUCK);
    system.setInternalDamage(true);
    for (let i = 0; i < 12; i++) {
      system.stepClock(0.5, 0, 100);
      frontLeftHit(system);
    }
    const state = system.getState();
    expect(state.components.wheel_fl).toBeLessThan(0.5);
    expect(state.tyres?.[0].leaking).toBe(true);
    expect(state.components.engine).toBeGreaterThanOrEqual(0.05);
    expect(system.getModifiers().steeringPullRad).toBeLessThan(0);
    expect(system.getModifiers().engineTorqueMultiplier).toBeLessThan(1);
  });

  it('keeps tyre condition through save, load and repair', () => {
    const first = new ComponentDamageSystem(TRUCK);
    first.setInternalDamage(true);
    first.tyres.load([{ gas: 0.2, wear: 0.4, carcass: 1, leaking: true }]);
    const second = new ComponentDamageSystem(TRUCK);
    second.setInternalDamage(true);
    second.loadState(JSON.parse(JSON.stringify(first.getState())));
    expect(second.getState().tyres?.[0]).toEqual({ gas: 0.2, wear: 0.4, carcass: 1, leaking: true });
    second.repairAll();
    expect(second.getState().tyres?.[0]).toEqual({ gas: 1, wear: 0, carcass: 0, leaking: false });
  });
});

describe('HeavyVehiclePhysics with vehicle condition', () => {
  const env: IWorldEnvironmentQuery = {
    sampleRoad: (p: Vec3) => ({
      segmentId: 'seg-main-01', sNorm: 0.2, globalDistanceM: p.z,
      worldPos: { x: 0, y: 2840, z: p.z }, tangent: { x: 0, y: 0, z: 1 },
      right: { x: 1, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 },
      widthM: 40, surface: 'gravel', cliffSide: 'none', isPassingBay: false,
      activeBayId: null, slopeRad: 0, gradientPct: 0,
    }),
    getWeatherState: () => ({
      weather: 'clear', timeOfDayHours: 10, timeScaleMultiplier: 1, rainIntensity: 0,
      fogDensity: 0, visibilityM: 1000, surfaceFrictionMultiplier: 1, crosswindMps: 0, temperatureC: 10,
    }),
    getWaterDepthM: () => 0,
    getOriginOffset: () => ({ x: 0, y: 0, z: 0 }),
    sampleTerrainFallback: () => ({ elevationY: 2840, normal: { x: 0, y: 1, z: 0 } }),
  };
  const run = (prepare?: (p: HeavyVehiclePhysics) => void, seconds = 20) => {
    const p = new HeavyVehiclePhysics(TRUCK);
    p.placeAtWorldPose({ x: 0, y: 2840.25, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 });
    prepare?.(p);
    for (let t = 0; t < seconds; t += DT) p.step(DT, { throttle: 1, brake: 0, steer: 0, horn: false }, env);
    return p;
  };

  it('reports real coolant and tyre readings', () => {
    const start = run(undefined, 0.1).getTelemetry();
    const later = run(undefined, 40).getTelemetry();
    expect(later.coolantTempC!).toBeGreaterThan(start.coolantTempC!);
    expect(later.tyres).toHaveLength(WHEELS);
    expect(later.tyres![0].tempC).toBeGreaterThan(start.tyres![0].tempC);
  });

  it('stays parked after a spawn until the driver touches a pedal', () => {
    const p = new HeavyVehiclePhysics(TRUCK);
    p.placeAtWorldPose({ x: 0, y: 2840.25, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 });
    p.park();
    const idle = { throttle: 0, brake: 0, steer: 0.4, horn: false };
    for (let i = 0; i < 60; i++) p.step(DT, idle, env);
    expect(p.getTelemetry().handbrake).toBe(true);
    expect(getBlockedDrivingNotice(p.getTelemetry())?.message).toBe('Parked — accelerate to set off');
    p.step(DT, { ...idle, throttle: 0.5 }, env);
    expect(p.getTelemetry().handbrake).toBe(false);
    // A brake the driver sets is only released by the driver.
    p.step(DT, { ...idle, actions: ['toggle_handbrake'] }, env);
    p.step(DT, { ...idle, throttle: 0.5 }, env);
    expect(p.getTelemetry().handbrake).toBe(true);
  });

  it('is parked after a tow or a winch recovery', () => {
    const roads = new RoadGraphSampler();
    const recovery = new RecoverySystem();
    for (const recover of ['towToGarage', 'winchToNearestRoad'] as const) {
      const p = new HeavyVehiclePhysics(TRUCK);
      recovery[recover](p, roads, { x: 0, y: 0, z: 0 }, 1000, 100);
      p.step(DT, { throttle: 0, brake: 0, steer: 0, horn: false }, env);
      expect(p.getTelemetry().handbrake, recover).toBe(true);
    }
  });

  it('flat tyres slow the truck only in realistic mode', () => {
    const flat = Array.from({ length: WHEELS }, () => ({ gas: 0, wear: 0, carcass: 1, leaking: true }));
    const healthy = run().getTelemetry().speedKmh;
    const standard = run((p) => p.damageSystem.tyres.load(flat)).getTelemetry().speedKmh;
    const realistic = run((p) => {
      p.damageSystem.setInternalDamage(true);
      p.damageSystem.tyres.load(flat);
    }).getTelemetry().speedKmh;
    expect(standard).toBeCloseTo(healthy, 1);
    expect(realistic).toBeLessThan(healthy * 0.9);
  });

  it('a healthy tyre set survives an ordinary drive in realistic mode', () => {
    const p = run((v) => v.damageSystem.setInternalDamage(true), 60);
    expect(p.getTelemetry().tyres!.every((t) => !t.leaking && !t.flat)).toBe(true);
  });
});

describe('repair costs', () => {
  it('charges for the visible parts only in standard mode, and adds tyres in realistic mode', () => {
    const health = new ComponentDamageSystem(TRUCK).getState();
    health.components.chassis = 0.5;
    health.components.engine = 0.5;
    health.tyres![0] = { gas: 0, wear: 0, carcass: 1, leaking: true };
    const standard = computeRepairCosts(TRUCK, health, false, 12);
    expect(standard.total).toBe(600);
    const realistic = computeRepairCosts(TRUCK, health, true, 12);
    expect(realistic.tyres).toBeGreaterThan(0);
    expect(realistic.total).toBe(1200 + realistic.tyres);
  });
});

describe('camera shake', () => {
  const base = { surface: 'rock' as const, hazardRumble: 0, speedKmh: 45, impact: 1, modeScale: 1 };

  it('honours the reduced camera shake setting', () => {
    const normal = computeCameraShakeM({ ...base, reduced: false });
    expect(normal).toBeCloseTo(0.8 * 0.05 + 0.09, 6);
    expect(computeCameraShakeM({ ...base, reduced: true })).toBeLessThan(normal * 0.3);
  });
});

describe('winch pull', () => {
  it('is limited by winch force, so a heavier vehicle is pulled more slowly', () => {
    expect(winchDeltaV(0, 40_000, DT)).toBeCloseTo((90_000 / 40_000) * DT, 8);
    expect(winchDeltaV(0, 9_400, DT)).toBeGreaterThan(winchDeltaV(0, 40_000, DT));
    expect(winchDeltaV(5, 9_400, DT)).toBe(0);
  });
});
