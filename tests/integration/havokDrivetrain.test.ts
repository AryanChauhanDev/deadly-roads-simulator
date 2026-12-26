// @vitest-environment node
import { appendFileSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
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
import { HeavyVehiclePhysics, type IWorldEnvironmentQuery } from '../../src/physics/HeavyVehiclePhysics.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { VehicleSpec } from '../../src/schemas/index.ts';

const DT = 1 / 120;
const G = 9.81;
const ORIGIN = { x: 0, y: 0, z: 0 };
const base = createHimalayanRoadGraphSampler().sampleSegment('seg-main-01', 0.05);

const HEROES: [string, VehicleSpec, number, number][] = [
  ['Garuda K-650', (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles.find((v) => v.id === 'garuda-k650')!, 12000, 0],
  ['Trishul 217 Alpine Coach', fleetVehicleToSpec(FLEET_CATALOG.find((v) => v.id === 'fleet-bus-01-alpine-coach')!), 1200, 42],
];

/** One vehicle on an endless tarmac slope, parked. `camber` tips the road sideways, down to the right. */
async function rig(spec: VehicleSpec, grade: number, opts: { load?: [number, number]; camber?: number; friction?: number } = {}) {
  const up = new Vector3(opts.camber ?? 0, 1, -grade).normalize();
  const height = (x: number, z: number) => z * grade - x * (opts.camber ?? 0);
  const right = new Vector3(1, -(opts.camber ?? 0), 0).normalize();
  const ahead = Vector3.Cross(right, up).normalize();
  const xyz = (v: Vector3) => ({ x: v.x, y: v.y, z: v.z });
  const road: IWorldEnvironmentQuery = {
    sampleRoad: (wp) => ({ ...base, surface: 'tarmac', worldPos: { x: wp.x, y: height(wp.x, wp.z), z: wp.z }, right: xyz(right), normal: xyz(up), tangent: xyz(ahead) }),
    getWeatherState: () => ({ id: 'clear', weather: 'clear', timeOfDayHours: 12, timeScaleMultiplier: 1, rainIntensity: 0, precipitationIntensity: 0, fogDensity: 0, visibilityM: 10000, surfaceFrictionMultiplier: opts.friction ?? 1, crosswindMps: 0 }),
    getWaterDepthM: () => 0,
    getOriginOffset: () => ORIGIN,
    sampleTerrainFallback: (wp) => ({ elevationY: height(wp.x, wp.z), normal: xyz(up) }),
  };
  const scene = new Scene(new NullEngine());
  const plugin = new HavokPlugin(true, await HavokPhysics({ wasmBinary: Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer }));
  scene.enablePhysics(new Vector3(0, -G, 0), plugin);
  plugin.setTimeStep(DT);
  const node = new TransformNode('ground', scene);
  node.position.copyFrom(up.scale(-0.5));
  node.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(right, up, ahead);
  const ground = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene);
  ground.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(400, 1, 4000), scene);
  const chassis = new TransformNode('chassis', scene);
  const physics = new HeavyVehiclePhysics(spec, { scene, chassisNode: chassis });
  physics.placeAlongRoadSample(road.sampleRoad(ORIGIN), ORIGIN, 0);
  if (opts.load) physics.setPayload(opts.load[0], opts.load[1]);
  const inside = physics as unknown as { physicsBody: PhysicsBody; wheelNormalLoadsN: number[]; angularSpeeds: number[]; handbrake: boolean };
  inside.handbrake = true;
  return {
    scene, physics, chassis, inside,
    massKg: physics.recomputeMassAndCG().mass,
    forwardMs: () => Vector3.Dot(inside.physicsBody.getLinearVelocity(), ahead),
    step: (throttle: number, seconds = DT, extra: { brake?: number; autoShiftAssist?: boolean } = {}) => {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        physics.step(DT, { throttle, brake: 0, steer: 0, horn: false, ...extra }, road);
        scene.getPhysicsEngine()!._step(DT);
      }
    },
  };
}
const log = (line: string) => { if (process.env.DRIVE_LOG) appendFileSync(process.env.DRIVE_LOG, `${line}\n`); };

describe.each(HEROES)('%s drivetrain and suspension', (_name, spec, cargoKg, passengers) => {
  const load: [number, number] = [cargoKg, passengers];

  for (const grade of [0, 0.08, 0.14]) {
    it(`shifts up one gear at a time, without hunting or over-revving, on ${grade * 100} %`, async () => {
      const car = await rig(spec, grade, { load });
      car.step(0, 1);
      car.inside.handbrake = false;
      const shifts: { t: number; from: number; to: number }[] = [];
      let gear = 1, maxRpm = 0, strongest = 0;
      for (let i = 0; i < 60 / DT; i++) {
        const before = car.forwardMs();
        car.step(1);
        const t = car.physics.getTelemetry();
        if (t.gear !== gear) { shifts.push({ t: i * DT, from: gear, to: t.gear }); gear = t.gear; }
        maxRpm = Math.max(maxRpm, t.rpm);
        // The push through the wheels, against what the engine can give in this gear.
        const push = ((car.forwardMs() - before) / DT + G * Math.sin(Math.atan(grade))) * car.massKg;
        const limit = spec.torqueNm * spec.forwardGearRatios[t.gear - 1] * spec.finalDriveRatio / spec.axles[0].wheelRadiusM;
        if (i > 1 / DT) strongest = Math.max(strongest, push / limit);
      }
      const endMs = car.forwardMs();
      log(`${spec.id} ${grade} ${(endMs * 3.6).toFixed(1)} km/h gear ${gear} maxRpm ${maxRpm} strongest ${strongest.toFixed(2)} shifts ${shifts.map((s) => `${s.t.toFixed(1)}:${s.from}>${s.to}`).join(' ')}`);
      car.scene.dispose();
      expect(shifts.length).toBeGreaterThan(1);
      for (const s of shifts) expect(s.to - s.from, `at ${s.t.toFixed(1)} s`).toBe(1);
      expect(maxRpm).toBeLessThan(spec.redlineRpm * 1.05);
      expect(strongest).toBeGreaterThan(0.6);
      expect(strongest).toBeLessThan(1);
      // It cannot climb faster than its power allows.
      expect(car.massKg * G * Math.sin(Math.atan(grade)) * endMs).toBeLessThan(spec.powerHp * 746);
    }, 60_000);
  }

  // A diesel's governor cuts the fuel at its top speed: each gear has a road speed it cannot drive past.
  it.each([
    ['first gear held by hand', 1, 0, { autoShiftAssist: false }],
    ['reverse, backing on the brake pedal', 0, spec.reverseGearRatio, { brake: 1 }],
  ] as const)('stops pushing at the governed speed in %s', async (_how, throttle, reverseRatio, extra) => {
    const car = await rig(spec, 0, { load });
    car.step(0, 1);
    car.inside.handbrake = false;
    car.step(throttle, 40, extra);
    const ratio = (reverseRatio || spec.forwardGearRatios[0]) * spec.finalDriveRatio;
    const governedMs = ((spec.redlineRpm * 1.1 * 2 * Math.PI) / 60 / ratio) * spec.axles[0].wheelRadiusM;
    const speedMs = Math.abs(car.forwardMs());
    log(`${spec.id} ${_how} ${(speedMs * 3.6).toFixed(1)} km/h, governed ${(governedMs * 3.6).toFixed(1)}`);
    car.scene.dispose();
    expect(speedMs).toBeGreaterThan(governedMs * 0.5);
    expect(speedMs).toBeLessThan(governedMs);
  }, 60_000);

  it('turns its wheels by the distance it covers', async () => {
    const car = await rig(spec, 0, { load });
    car.inside.handbrake = false;
    car.step(0.5, 12);
    let turned = 0, covered = 0;
    for (let i = 0; i < 8 / DT; i++) {
      car.step(0);
      turned += car.inside.angularSpeeds[0] * spec.axles[0].wheelRadiusM * DT;
      covered += car.forwardMs() * DT;
    }
    car.scene.dispose();
    expect(covered).toBeGreaterThan(30);
    expect(Math.abs(turned / covered - 1)).toBeLessThan(0.01);
  }, 60_000);

  it('stands on its springs with its whole weight, lower when loaded', async () => {
    const heights: number[] = [];
    for (const l of [undefined, load]) {
      const car = await rig(spec, 0, { load: l });
      car.step(0, 8);
      const carried = car.inside.wheelNormalLoadsN.reduce((a, b) => a + b, 0);
      log(`${spec.id} carries ${(carried / car.massKg / G).toFixed(3)} of its weight, height ${car.chassis.position.y.toFixed(3)}, vy ${car.inside.physicsBody.getLinearVelocity().y.toFixed(4)}`);
      heights.push(car.chassis.position.y);
      expect(Math.abs(carried / (car.massKg * G) - 1)).toBeLessThan(0.02);
      car.step(0, 5);
      expect(Math.abs(car.chassis.position.y - heights.at(-1)!), 'has settled').toBeLessThan(0.002);
      car.scene.dispose();
    }
    expect(heights[1]).toBeLessThan(heights[0] - 0.02);
  }, 60_000);

  it.each([['a 14 % climb', 0.14, 0], ['a 14 % descent', -0.14, 0], ['a road tipped 6 % sideways', 0, 0.06]])('stays parked on %s', async (_where, grade, camber) => {
    const car = await rig(spec, grade, { load, camber });
    car.step(0, 3);
    const from = car.chassis.position.clone();
    car.step(0, 60);
    const crept = Vector3.Distance(from, car.chassis.position);
    log(`${spec.id} parked on ${grade}/${camber} crept ${crept.toFixed(4)} m in 60 s`);
    car.scene.dispose();
    expect(crept).toBeLessThan(0.02);
  }, 60_000);

  it('still slides away when parked on ice too steep to hold', async () => {
    const car = await rig(spec, 0.4, { load, friction: 0.1 });
    car.step(0, 6);
    const slidMs = car.forwardMs();
    car.scene.dispose();
    expect(slidMs).toBeLessThan(-0.5);
  }, 60_000);
});
