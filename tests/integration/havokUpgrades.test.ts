// @vitest-environment node
import { appendFileSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsShapeBox } from '@babylonjs/core/Physics/v2/physicsShape';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import HavokPhysics from '@babylonjs/havok';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { fleetVehicleToSpec } from '../../src/fleet/fleetSpec.ts';
import { HeavyVehiclePhysics, type IWorldEnvironmentQuery, type VehicleControlInput } from '../../src/physics/HeavyVehiclePhysics.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { SurfaceType, VehicleSpec } from '../../src/schemas/index.ts';
import {
  UPGRADES_ON_SALE, checkInstall, resolveVehicle, vehicleFigures,
  type FigureId, type ResolvedVehicle, type UpgradeDefinition,
} from '../../src/upgrades/index.ts';

/*
 * Every part on sale is fitted to a real vehicle and measured on the road, in
 * the physics the game drives with. The measurement has to move by what the
 * resolver says, so a part that stops reaching the physics fails here.
 */
const DT = 1 / 120;
const G = 9.81;
const ORIGIN = { x: 0, y: 0, z: 0 };
const base = createHimalayanRoadGraphSampler().sampleSegment('seg-main-01', 0.05);
const VEHICLES: VehicleSpec[] = [
  ...(vehiclesJson as { vehicles: VehicleSpec[] }).vehicles,
  ...FLEET_CATALOG.map(fleetVehicleToSpec),
];
const log = (line: string) => { if (process.env.UPGRADE_LOG) appendFileSync(process.env.UPGRADE_LOG, `${line}\n`); };
const wasm = Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer;

const scenes: Scene[] = [];
afterEach(() => { for (const s of scenes.splice(0)) s.dispose(); });

interface Track { friction?: number; surface?: SurfaceType; sideSlope?: number; cargoKg?: number }

/** A vehicle with its parts on a straight road, driven by the real physics. */
async function drive(vehicle: ResolvedVehicle, track: Track = {}) {
  const slope = track.sideSlope ?? 0;
  const up = new Vector3(slope, 1, 0).normalize();
  const right = new Vector3(1, -slope, 0).normalize();
  const xyz = (v: Vector3) => ({ x: v.x, y: v.y, z: v.z });
  const road: IWorldEnvironmentQuery = {
    sampleRoad: (wp) => ({ ...base, surface: track.surface ?? 'tarmac', worldPos: { x: wp.x, y: -wp.x * slope, z: wp.z }, tangent: { x: 0, y: 0, z: 1 }, right: xyz(right), normal: xyz(up) }),
    getWeatherState: () => ({ id: 'clear', weather: 'clear', timeOfDayHours: 12, timeScaleMultiplier: 1, rainIntensity: 0, precipitationIntensity: 0, fogDensity: 0, visibilityM: 10000, surfaceFrictionMultiplier: track.friction ?? 1, crosswindMps: 0 }),
    getWaterDepthM: () => 0,
    getOriginOffset: () => ORIGIN,
    sampleTerrainFallback: (wp) => ({ elevationY: -wp.x * slope, normal: xyz(up) }),
  };
  const scene = new Scene(new NullEngine());
  scenes.push(scene);
  const plugin = new HavokPlugin(true, await HavokPhysics({ wasmBinary: wasm.slice(0) }));
  scene.enablePhysics(new Vector3(0, -G, 0), plugin);
  plugin.setTimeStep(DT);
  const node = new TransformNode('ground', scene);
  node.position.copyFrom(up.scale(-0.5));
  node.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(right, up, new Vector3(0, 0, 1));
  new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene).shape =
    new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(400, 1, 4000), scene);

  const chassis = new TransformNode('chassis', scene);
  const physics = new HeavyVehiclePhysics(vehicle.spec, { scene, chassisNode: chassis });
  const inside = physics as unknown as {
    upgradeMods: ResolvedVehicle['modifiers']; physicsBody: PhysicsBody; lowRange: boolean; gear: number;
    handbrake: boolean; retarderActive: boolean; brakeHeatPct: number; fuelPct: number;
  };
  inside.upgradeMods = vehicle.modifiers;
  physics.placeAlongRoadSample(road.sampleRoad(ORIGIN), ORIGIN, 0);
  physics.setPayload(track.cargoKg ?? 0, 0);
  const speedMs = () => inside.physicsBody.getLinearVelocity().z;
  const step = (input: Partial<VehicleControlInput>, seconds: number = DT) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      physics.step(DT, { throttle: 0, brake: 0, steer: 0, horn: false, ...input }, road);
      scene.getPhysicsEngine()!._step(DT);
    }
  };
  inside.handbrake = true;
  step({}, 4); // settle on the springs
  inside.handbrake = false;
  const setSpeed = (v: number) => inside.physicsBody.setLinearVelocity(new Vector3(0, 0, v));
  return { physics, inside, chassis, step, speedMs, setSpeed, massKg: physics.getMassPropertiesSnapshot().mass };
}

/** Force along the road, from the change of speed over a short time. */
async function pushN(v: ResolvedVehicle, opts: Track & { gear?: number; lowRange?: boolean; speedMs?: number; retarder?: boolean } = {}) {
  const car = await drive(v, opts);
  car.inside.lowRange = opts.lowRange ?? false;
  const hold = (throttle: number, seconds: number) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      if (opts.gear) car.inside.gear = opts.gear;
      if (opts.speedMs) car.setSpeed(opts.speedMs);
      car.step({ throttle, autoShiftAssist: false });
    }
  };
  const measure = (throttle: number) => {
    hold(throttle, 0.8);
    const v0 = car.speedMs();
    car.step({ throttle, autoShiftAssist: false }, 0.1);
    return ((car.speedMs() - v0) / 0.1) * car.massKg;
  };
  if (opts.retarder) {
    const coasting = measure(0);
    car.inside.retarderActive = true;
    return coasting - measure(0);
  }
  const coasting = opts.speedMs ? measure(0) : 0;
  return measure(1) - coasting;
}

async function restingWheels(v: ResolvedVehicle, cargoKg = 0) {
  const car = await drive(v, { cargoKg });
  car.inside.handbrake = true;
  car.step({}, 4);
  const loads = car.physics.wheelNormalLoadsN;
  return {
    totalKg: loads.reduce((a, b) => a + b, 0) / G,
    frontShare: (loads[0] + loads[1]) / loads.reduce((a, b) => a + b, 0),
    sink: (axle: number) => (car.physics.suspensionOffsets[axle * 2] + car.physics.suspensionOffsets[axle * 2 + 1]) / 2,
    axleN: (axle: number) => loads[axle * 2] + loads[axle * 2 + 1],
  };
}

/** How far the body still swings, as a share of the first dip, after being dropped 10 cm. */
async function swing(v: ResolvedVehicle) {
  const car = await drive(v);
  car.inside.handbrake = true;
  const rest = car.chassis.position.y;
  car.inside.physicsBody.setLinearVelocity(new Vector3(0, -0.6, 0));
  let low = 0, high = 0;
  for (let i = 0; i < 2 / DT; i++) {
    car.step({});
    const y = car.chassis.position.y - rest;
    low = Math.min(low, y);
    if (y > 0) high = Math.max(high, y);
  }
  return high / -low;
}

type Probe = (stock: ResolvedVehicle, fitted: ResolvedVehicle, upgrade: UpgradeDefinition) => Promise<void>;
const figure = (v: ResolvedVehicle, id: FigureId) => vehicleFigures(v).find((f) => f.id === id)!.value;
const expectRatio = (actual: number, expected: number, what: string, tolerance = 0.03) => {
  log(`   ${what}: measured x${actual.toFixed(3)}, resolver x${expected.toFixed(3)}`);
  expect(Math.abs(actual / expected - 1), `${what}: measured x${actual.toFixed(3)}, resolver x${expected.toFixed(3)}`).toBeLessThan(tolerance);
};

/** Sticky enough that the engine, not the tyres, sets the limit. */
const STICKY = 1.15;

/** The same engine on part throttle: full throttle would spin the wheels and hide what the parts do. */
const throttled = (v: ResolvedVehicle, share: number): ResolvedVehicle =>
  ({ ...v, modifiers: { ...v.modifiers, powerMultiplier: v.modifiers.powerMultiplier * share } });

const enginePull: Probe = async (stock, fitted) => {
  const gear = Math.ceil(stock.spec.forwardGearRatios.length * 0.6);
  // Both at the same road speed, high enough for the clutch to be closed.
  const ratioAt = (v: ResolvedVehicle) => v.spec.forwardGearRatios[gear - 1] * v.spec.finalDriveRatio;
  const speedMs = (stock.spec.peakTorqueRpm * Math.PI / 30) / ratioAt(stock) * stock.spec.axles[0].wheelRadiusM;
  const curve = (v: ResolvedVehicle) => {
    const rpm = (speedMs / v.spec.axles[0].wheelRadiusM) * ratioAt(v) * (30 / Math.PI);
    const n = Math.min(1, Math.max(0, (rpm - v.spec.idleRpm) / (v.spec.redlineRpm - v.spec.idleRpm)));
    return n < 0.35 ? 0.78 + (n / 0.35) * 0.22 : n < 0.78 ? 1 - ((n - 0.35) / 0.43) * 0.08 : 0.92 - ((n - 0.78) / 0.22) * 0.24;
  };
  const wheelN = (v: ResolvedVehicle) => figure(v, 'torque') * ratioAt(v) * curve(v);
  const run = { gear, speedMs, friction: STICKY };
  expectRatio(await pushN(throttled(fitted, 0.4), run) / await pushN(throttled(stock, 0.4), run), wheelN(fitted) / wheelN(stock), `pull in gear ${gear} at ${(speedMs * 3.6).toFixed(0)} km/h`);
};

/** Slow enough to stay under the governed speed in every gear measured. */
const CRAWL_MS = 0.15;

/** Force at the contact patches of spinning wheels on ice. Held at a speed, pushN already adds back the rolling resistance. */
async function slippingPullN(v: ResolvedVehicle, surface: SurfaceType = 'tarmac') {
  // At a crawl: the deepest low range reaches its governed speed at about 0.4 m/s, above which the
  // engine rightly stops pushing.
  return await pushN(v, { gear: 1, friction: 0.35, lowRange: true, speedMs: CRAWL_MS, surface });
}

/** One gear against the same gear before, at a crawl where every vehicle slips its clutch alike. */
const gearPull = (gear: (v: ResolvedVehicle) => number, lowRange = false): Probe => async (stock, fitted) => {
  const force = (v: ResolvedVehicle) => figure(v, 'torque') * v.spec.forwardGearRatios[gear(v) - 1] * v.spec.finalDriveRatio * (lowRange ? v.spec.lowRangeMultiplier : 1);
  const run = (v: ResolvedVehicle) => pushN(throttled(v, 0.12), { gear: gear(v), lowRange, speedMs: CRAWL_MS, friction: STICKY });
  expectRatio(await run(fitted) / await run(stock), force(fitted) / force(stock), `pull in gear ${gear(fitted)}`);
};

const brakeHeat: Probe = async (stock, fitted) => {
  const run = async (v: ResolvedVehicle, heating: boolean) => {
    const car = await drive(v);
    car.inside.brakeHeatPct = heating ? 0 : 60;
    for (let i = 0; i < 2 / DT; i++) { car.setSpeed(12); car.step({ brake: heating ? 0.6 : 0 }); }
    return heating ? car.inside.brakeHeatPct : 60 - car.inside.brakeHeatPct;
  };
  const b = (v: ResolvedVehicle) => v.modifiers.brakeCoolingBonus;
  expectRatio(await run(fitted, false) / await run(stock, false), (1 + b(fitted)) / (1 + b(stock)), 'cooling while rolling');
  expect(await run(fitted, true)).toBeLessThan(await run(stock, true) * (1 - b(fitted)));
};

/** What each effect must change on the road. */
const PROBES: Partial<Record<keyof UpgradeDefinition['effects'] | 'mass', Probe>> = {
  torqueNm: enginePull,
  boostRatio: enginePull,
  finalDriveRatio: enginePull,
  redlineRpm: async (stock, fitted) => {
    const topRpm = async (v: ResolvedVehicle) => {
      const car = await drive(v, { friction: STICKY });
      let top = 0;
      for (let i = 0; i < 25 / DT; i++) { car.step({ throttle: 1 }); top = Math.max(top, car.physics.getTelemetry().rpm); if (car.physics.getTelemetry().gear > 3) break; }
      return top;
    };
    expectRatio(await topRpm(fitted) / await topRpm(stock), fitted.spec.redlineRpm / stock.spec.redlineRpm, 'highest engine speed before shifting up', 0.02);
  },
  firstGearRatio: gearPull(() => 1),
  topGearRatio: gearPull((v) => v.spec.forwardGearRatios.length),
  lowRangeRatio: gearPull(() => 1, true),
  forwardGears: async (stock, fitted) => {
    // Smaller steps: the engine falls back less at each change of gear.
    const drop = async (v: ResolvedVehicle) => {
      const car = await drive(v, { friction: STICKY, cargoKg: v.stock.maxPayloadKg * 0.5 });
      const drops: number[] = [];
      let gear = 1;
      for (let i = 0; i < 40 / DT && drops.length < 3; i++) {
        car.step({ throttle: 1 });
        const now = car.physics.getTelemetry().gear;
        if (now > gear) drops.push(v.spec.forwardGearRatios[gear - 1] / v.spec.forwardGearRatios[now - 1]);
        gear = now;
      }
      expect(drops.length).toBe(3);
      return Math.max(...drops);
    };
    expect(await drop(fitted)).toBeLessThan(await drop(stock) * 0.95);
    expect(fitted.spec.forwardGearRatios.length).toBeGreaterThan(stock.spec.forwardGearRatios.length);
  },
  drivesFrontAxle: async (stock, fitted) => {
    // On ice only the weight on driven wheels pulls.
    const perKg = async (v: ResolvedVehicle) => await slippingPullN(v) / v.spec.curbWeightKg;
    const share = (v: ResolvedVehicle) => ({ '4x2': 0.65, '6x4': 0.84 } as Record<string, number>)[v.spec.drivetrain] ?? 1;
    expectRatio(await perKg(fitted) / await perKg(stock), share(fitted) / share(stock), 'pull per kilogram on ice', 0.04);
  },
  springRatio: springs,
  frontSpringRatio: springs,
  rearSpringRatio: springs,
  dampingRatio: async (stock, fitted) => {
    const [before, after] = [await swing(stock), await swing(fitted)];
    log(`   rebound after a dip: ${(before * 100).toFixed(1)}% -> ${(after * 100).toFixed(1)}%`);
    expect(after).toBeLessThan(before * 0.9);
  },
  grip: async (stock, fitted) => {
    expectRatio(await slippingPullN(fitted) / await slippingPullN(stock), (1 + fitted.modifiers.tractionBonus) / (1 + stock.modifiers.tractionBonus), 'pull with spinning wheels');
  },
  brakeCooling: brakeHeat,
  grossWeightKg: async (stock, fitted) => {
    // The vehicle takes no more than 1.3 times its payload, however much is offered.
    const carried = async (v: ResolvedVehicle) => (await drive(v, { cargoKg: 1e6 })).massKg - v.spec.curbWeightKg;
    expect(await carried(fitted) - await carried(stock)).toBeCloseTo((fitted.spec.maxPayloadKg - stock.spec.maxPayloadKg) * 1.3, 0);
    expect(fitted.spec.maxPayloadKg).toBeGreaterThan(stock.spec.maxPayloadKg);
  },
  mass: async (stock, fitted, upgrade) => {
    // What Havok itself holds, not what the vehicle code thinks it handed over.
    const held = async (v: ResolvedVehicle) => (await drive(v)).inside.physicsBody.getMassProperties();
    const [before, after] = [await held(stock), await held(fitted)];
    expect(after.mass! - before.mass!).toBeCloseTo(upgrade.mass.kg, 1);
    const want = fitted.spec.centerOfMassOffset;
    expect(Vector3.Distance(after.centerOfMass!, new Vector3(want.x, want.y, want.z))).toBeLessThan(1e-4);
    expect(Vector3.Distance(after.centerOfMass!, before.centerOfMass!)).toBeGreaterThan(1e-5);
    if (Math.abs(upgrade.mass.kg) < 100) return;
    // Heavy enough to read off the wheels of a vehicle at rest, which is good to about half a percent.
    const [from, to] = [await restingWheels(stock), await restingWheels(fitted)];
    log(`   on the wheels: ${from.totalKg.toFixed(0)} -> ${to.totalKg.toFixed(0)} kg, front ${(from.frontShare * 100).toFixed(1)} -> ${(to.frontShare * 100).toFixed(1)}%`);
    expect(Math.abs(to.totalKg - from.totalKg - upgrade.mass.kg)).toBeLessThan(stock.spec.curbWeightKg * 0.01);
    if (upgrade.mass.at === 'front-axle') expect(to.frontShare - from.frontShare).toBeGreaterThan(0.005);
    if (upgrade.mass.at === 'rear-axles') expect(to.frontShare - from.frontShare).toBeLessThan(-0.005);
  },
  // The parts below go on sale once the physics reads these effects (AWAITED_EFFECTS).
  fuelCapacityL: async (stock, fitted) => {
    const litres = async (v: ResolvedVehicle) => {
      const car = await drive(v);
      car.physics.setFuelPct(80);
      for (let i = 0; i < 20 / DT; i++) { car.setSpeed(8); car.inside.gear = 3; car.step({ throttle: 0.7, autoShiftAssist: false }); }
      const pct = 80 - car.inside.fuelPct;
      return { pct, l: (pct / 100) * v.spec.fuelCapacityL };
    };
    const [before, after] = [await litres(stock), await litres(fitted)];
    expectRatio(after.l / before.l, 1, 'litres burned on the same drive');
    expect(after.pct).toBeLessThan(before.pct * 0.95);
  },
  radiatorRatio: async (stock, fitted) => {
    const heat = async (v: ResolvedVehicle) => {
      const car = await drive(v, { friction: STICKY });
      for (let i = 0; i < 90 / DT; i++) { car.setSpeed(4); car.inside.gear = 2; car.step({ throttle: 1, autoShiftAssist: false }); }
      return car.physics.getTelemetry().coolantTempC!;
    };
    const [before, after] = [await heat(stock), await heat(fitted)];
    log(`   coolant after 90 s of full load: ${before} -> ${after} C`);
    expect(after).toBeLessThan(before - 1);
  },
  retarderRatio: async (stock, fitted) => {
    const run = { gear: 2, speedMs: 5, retarder: true };
    expectRatio(await pushN(fitted, run) / await pushN(stock, run), fitted.modifiers.retarderMultiplier, 'retarder force');
  },
  antiRollShare: async (stock, fitted) => {
    const lean = async (v: ResolvedVehicle) => {
      const car = await drive(v, { sideSlope: 0.12, cargoKg: v.spec.maxPayloadKg });
      car.inside.handbrake = true;
      car.step({}, 5);
      const o = car.physics.suspensionOffsets;
      return Math.abs(o[1] - o[0]);
    };
    const [before, after] = [await lean(stock), await lean(fitted)];
    log(`   lean on a 12% side slope: ${(before * 1000).toFixed(1)} -> ${(after * 1000).toFixed(1)} mm`);
    expect(after).toBeLessThan(before * 0.95);
  },
  surfaceGrip: async (stock, fitted) => {
    for (const [surface, extra] of Object.entries(fitted.modifiers.surfaceGrip) as [SurfaceType, number][]) {
      if (surface === 'water_crossing') continue; // deep water adds its own drag
      expectRatio(await slippingPullN(fitted, surface) / await slippingPullN(stock, surface), 1 + extra, `pull on ${surface}`, 0.06);
    }
  },
};

async function springs(stock: ResolvedVehicle, fitted: ResolvedVehicle) {
  const cargoKg = stock.spec.maxPayloadKg * 0.5;
  const [before, after] = [await restingWheels(stock, cargoKg), await restingWheels(fitted, cargoKg)];
  const rate = (v: ResolvedVehicle, axle: number) => v.spec.axles[axle].springStiffnessNPerM * v.modifiers.springStiffnessMultiplier;
  stock.spec.axles.forEach((_, i) => {
    expectRatio((after.axleN(i) / after.sink(i)) / (before.axleN(i) / before.sink(i)), rate(fitted, i) / rate(stock, i), `spring rate, axle ${i + 1}`, 0.05);
  });
}

/** Effects that never come alone and are measured together with another one. */
const COVERED_BY: Partial<Record<keyof UpgradeDefinition['effects'], string>> = {
  powerHp: 'the radiator grows with the rating; checked below',
  peakTorqueRpm: 'moves the shift points; checked below',
};

describe('every part on sale, on the road', () => {
  it.each(UPGRADES_ON_SALE.map((u) => [u.id, u] as const))('%s', async (_id, upgrade) => {
    const needs = [...(upgrade.needs ?? [])];
    const spec = VEHICLES.find((v) => checkInstall(v, needs, upgrade.id).problems.length === 0)!;
    const stock = resolveVehicle(spec, needs);
    const fitted = resolveVehicle(spec, [...needs, upgrade.id]);
    log(`${upgrade.id} on ${spec.id}`);
    const effects = Object.keys(upgrade.effects) as (keyof UpgradeDefinition['effects'])[];
    let measured = 0;
    for (const key of [...effects, ...(upgrade.mass.kg !== 0 ? ['mass' as const] : [])]) {
      const probe = PROBES[key];
      if (!probe) { expect(COVERED_BY[key as keyof typeof COVERED_BY], `${key} is not measured`).toBeDefined(); continue; }
      await probe(stock, fitted, upgrade);
      measured++;
    }
    expect(measured).toBeGreaterThan(0);
  }, 60_000);
});

describe('parts together', () => {
  const spec = VEHICLES.find((v) => v.id === 'garuda-k650')!;

  it('runs hotter with more boost, and not with a bigger engine and its radiator', async () => {
    const coolant = async (ids: string[]) => {
      const v = resolveVehicle(spec, ids);
      const car = await drive(v, { friction: STICKY });
      for (let i = 0; i < 60 / DT; i++) { car.setSpeed(4); car.inside.gear = 2; car.step({ throttle: 1, autoShiftAssist: false }); }
      return car.physics.getTelemetry().coolantTempC!;
    };
    const [stock, boost, bigbore] = [await coolant([]), await coolant(['turbo_tune']), await coolant(['engine-bigbore-block'])];
    log(`coolant after 60 s at full load: stock ${stock}, boost ${boost}, big bore ${bigbore}`);
    expect(boost).toBeGreaterThan(stock + 1);
    expect(bigbore - stock).toBeLessThan((boost - stock) * 0.5);
  }, 60_000);

  it('shifts down earlier with a crankshaft that pulls from lower speed', async () => {
    // The box shifts down when the engine falls to a share of its peak-torque speed.
    const downshiftRpm = async (ids: string[]) => {
      const v = resolveVehicle(spec, ids);
      const car = await drive(v);
      car.inside.gear = 5;
      const ratio = v.spec.forwardGearRatios[4] * v.spec.finalDriveRatio;
      for (let kmh = 45; kmh > 5; kmh -= 0.05) {
        car.setSpeed(kmh / 3.6);
        car.step({ throttle: 0.1 });
        if (car.inside.gear < 5) return (kmh / 3.6 / v.spec.axles[0].wheelRadiusM) * ratio * (30 / Math.PI);
      }
      return 0;
    };
    const [stock, long] = [await downshiftRpm([]), await downshiftRpm(['engine-longstroke-crank'])];
    log(`shifts down at ${stock.toFixed(0)} rpm, with the long stroke ${long.toFixed(0)}`);
    expect(stock - long).toBeGreaterThan(100 * 0.68 * 0.7);
    expect(stock - long).toBeLessThan(100 * 0.68 * 1.3);
  }, 60_000);

  it('stays steady on its springs with everything fitted at once', async () => {
    let on: readonly string[] = [];
    for (const u of UPGRADES_ON_SALE) {
      const check = checkInstall(spec, on, u.id);
      if (check.problems.length === 0 && !check.replaces) on = check.installedAfter;
    }
    expect(on.length).toBeGreaterThan(10);
    const v = resolveVehicle(spec, on);
    const car = await drive(v, { cargoKg: v.spec.maxPayloadKg });
    car.inside.handbrake = true;
    car.step({}, 4);
    const from = car.chassis.position.y;
    car.step({}, 4);
    expect(Math.abs(car.chassis.position.y - from)).toBeLessThan(0.002);
    car.inside.handbrake = false;
    car.step({ throttle: 1 }, 15);
    expect(car.speedMs()).toBeGreaterThan(5);
  }, 60_000);

  it('burns less at road speed with a taller top gear or axle, and more with a shorter axle', async () => {
    const burned = async (id: string | null) => {
      const v = resolveVehicle(spec, id ? [id] : []);
      const car = await drive(v);
      car.physics.setFuelPct(80);
      for (let i = 0; i < 20 / DT; i++) {
        car.setSpeed(60 / 3.6);
        car.inside.gear = v.spec.forwardGearRatios.length;
        car.step({ throttle: 0.4, autoShiftAssist: false });
      }
      return 80 - car.inside.fuelPct;
    };
    const stock = await burned(null);
    for (const [id, sign] of [['gearbox-overdrive-top', -1], ['final-drive-highway', -1], ['final-drive-heavy-haul', 1]] as const) {
      const change = await burned(id) / stock - 1;
      log(`fuel at 60 km/h in top gear with ${id}: ${(change * 100).toFixed(1)}%`);
      expect(change * sign, id).toBeGreaterThan(0.02);
    }
  }, 60_000);
});

describe('the lightest and the heaviest vehicle of each kind, with as many parts as they take', () => {
  const extremes = (['truck', 'bus', 'tractor'] as const).flatMap((category) => {
    const byMass = VEHICLES.filter((v) => v.category === category).sort((a, b) => a.curbWeightKg - b.curbWeightKg);
    return [byMass[0], byMass[byMass.length - 1]];
  });
  /** Every place filled, giving way to the last part that fits, or to the first. */
  const fill = (spec: VehicleSpec, parts: readonly UpgradeDefinition[]) => {
    let on: readonly string[] = [];
    for (const u of [...parts, ...parts]) {
      const check = checkInstall(spec, on, u.id);
      if (check.problems.length === 0 && !check.replaces) on = check.installedAfter;
    }
    return on;
  };

  it.each(extremes.flatMap((spec) => [
    [spec.id, 'first choices', spec, UPGRADES_ON_SALE] as const,
    [spec.id, 'last choices', spec, [...UPGRADES_ON_SALE].reverse()] as const,
  ]))('%s, %s', async (_id, _name, spec, parts) => {
    const on = fill(spec, parts);
    expect(on.length).toBeGreaterThanOrEqual(5);
    const v = resolveVehicle(spec, on);
    expect(v.limits).toEqual([]);
    for (const cargoKg of [0, v.spec.maxPayloadKg]) {
      const car = await drive(v, { cargoKg });
      const tilt = () => Vector3.TransformNormal(Vector3.Up(), car.chassis.computeWorldMatrix(true)).y;
      const upright = (when: string) => expect(tilt(), when).toBeGreaterThan(0.97);
      car.inside.handbrake = true;
      const rest = car.chassis.position.y;
      car.step({}, 3);
      expect(Math.abs(car.chassis.position.y - rest), 'steady at rest').toBeLessThan(0.005);
      expect(car.physics.wheelGrounded.every(Boolean), 'all wheels on the ground').toBe(true);

      // The hardest pull there is: first gear, low range, full throttle from a standstill.
      car.inside.handbrake = false;
      car.inside.lowRange = true;
      car.step({ throttle: 1 }, 3);
      if (spec.category === 'tractor') {
        // DR-172: a stock tractor already rears up here, so this cannot be asked of its parts.
        // It must still come back down once the pedal is released.
        car.step({}, 5);
        upright('after releasing the pedal');
      } else {
        upright('pulling away in low range');
        expect(car.speedMs()).toBeGreaterThan(0.5);
      }
      car.inside.lowRange = false;
      let top = 0;
      for (let i = 0; i < 20 / DT; i++) { car.step({ throttle: 1 }); top = Math.max(top, car.speedMs()); }
      // Under power a tractor may sit on its tail (DR-172); it must still not tip sideways.
      if (spec.category === 'tractor') {
        const sideways = Vector3.TransformNormal(Vector3.Right(), car.chassis.computeWorldMatrix(true)).y;
        expect(Math.abs(sideways), 'level from side to side at speed').toBeLessThan(0.1);
      } else upright('at speed');
      const allowed = figure(v, 'top-speed') / 3.6;
      log(`${spec.id} ${on.length} parts, ${cargoKg} kg: ${(top * 3.6).toFixed(0)} km/h after 23 s, gearing allows ${(allowed * 3.6).toFixed(0)}`);
      // A reared tractor comes down when the pedal is released; braking first would hold it there.
      if (spec.category === 'tractor') car.step({}, 5);
      car.step({ brake: 1, autoShiftAssist: false }, 12);
      upright('braking');
      expect(Math.abs(car.speedMs()), 'stopped').toBeLessThan(0.5);
      expect(Object.values(car.chassis.position).every((n) => typeof n !== 'number' || Number.isFinite(n))).toBe(true);
    }
  }, 120_000);
});

describe('DR-172, open: a tractor payload is carried on its back', () => {
  // Expected to fail until tractor cargo is modelled as towed or hitched. Remove `.fails` with the fix.
  it.fails('a stock compact tractor with its full payload drives off with its front wheels down', async () => {
    const spec = VEHICLES.find((v) => v.id === 'fleet-tractor-33-compact')!;
    const car = await drive(resolveVehicle(spec, []), { cargoKg: spec.maxPayloadKg });
    car.step({ throttle: 0.4 }, 10);
    expect(Vector3.TransformNormal(Vector3.Up(), car.chassis.computeWorldMatrix(true)).y).toBeGreaterThan(0.97);
    expect(car.speedMs()).toBeGreaterThan(0.5);
  }, 60_000);
});
