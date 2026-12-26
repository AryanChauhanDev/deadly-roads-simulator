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
import { EventBus } from '../../src/engine/EventBus.ts';
import type { VehicleSpec } from '../../src/schemas/index.ts';

const DT = 1 / 120;
const ORIGIN = { x: 0, y: 0, z: 0 };
const base = createHimalayanRoadGraphSampler().sampleSegment('seg-main-01', 0.05);
const flat: IWorldEnvironmentQuery = {
  sampleRoad: (wp) => ({ ...base, worldPos: { x: wp.x, y: 0, z: wp.z }, tangent: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 } }),
  getWeatherState: () => ({ id: 'clear', weather: 'clear', timeOfDayHours: 12, timeScaleMultiplier: 1, rainIntensity: 0, precipitationIntensity: 0, fogDensity: 0, visibilityM: 10000, surfaceFrictionMultiplier: 1, crosswindMps: 0 }),
  getWaterDepthM: () => 0,
  getOriginOffset: () => ORIGIN,
  sampleTerrainFallback: () => ({ elevationY: 0, normal: { x: 0, y: 1, z: 0 } }),
};

const HEROES: [string, VehicleSpec, number, number][] = [
  ['Garuda K-650', (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles.find((v) => v.id === 'garuda-k650')!, 12000, 0],
  ['Trishul 217 Alpine Coach', fleetVehicleToSpec(FLEET_CATALOG.find((v) => v.id === 'fleet-bus-01-alpine-coach')!), 1200, 42],
];

interface CrashOptions {
  /** A long wall beside the road, turned by this much towards it. */
  wallYaw?: number;
  /** A wall across the road, turned away from square-on (degrees). */
  obliqueDeg?: number;
  /** A loose rock flying at the standing vehicle instead of a wall. */
  rock?: { massKg: number; speedMs: number };
  /** Keeps the throttle on for this long afterwards. */
  pushS?: number;
  load?: [number, number];
}

/** What one crash costs. */
async function crash(spec: VehicleSpec, kmh: number, opts: CrashOptions = {}) {
  const scene = new Scene(new NullEngine());
  const plugin = new HavokPlugin(true, await HavokPhysics({ wasmBinary: Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer }));
  scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
  plugin.setTimeStep(DT);
  const box = (name: string, centre: Vector3, yaw: number, size: Vector3) => {
    const node = new TransformNode(name, scene);
    node.position.copyFrom(centre);
    node.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), yaw);
    const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene);
    body.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), size, scene);
  };
  box('ground', new Vector3(0, -0.5, 0), 0, new Vector3(400, 1, 400));
  const eventBus = new EventBus();
  let crashMs = 0, slowedMs = 0;
  eventBus.on('vehicle:collision', (ev) => { crashMs = Math.hypot(crashMs, ev.crashMs); slowedMs = Math.max(slowedMs, ev.deltaVMs); });
  const physics = new HeavyVehiclePhysics(spec, { scene, chassisNode: new TransformNode('chassis', scene), eventBus });
  physics.placeAlongRoadSample(flat.sampleRoad({ x: 0, y: 0, z: 0 }), ORIGIN, 0);
  if (opts.load) physics.setPayload(opts.load[0], opts.load[1]);
  const step = (throttle: number, brake = 0) => {
    physics.step(DT, { throttle, brake, steer: 0, horn: false }, flat);
    scene.getPhysicsEngine()!._step(DT);
  };
  for (let i = 0; i < 2 / DT; i++) step(0);
  if (opts.rock) {
    const node = new TransformNode('rock', scene);
    node.position.set(0, 1.4, spec.lengthM / 2 + 2);
    const rock = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, scene);
    rock.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(0.8, 0.8, 0.8), scene);
    rock.setMassProperties({ mass: opts.rock.massKg });
    rock.setLinearVelocity(new Vector3(0, 0, -opts.rock.speedMs));
  } else if (opts.wallYaw) box('wall', new Vector3(6, 3, 40), opts.wallYaw, new Vector3(1, 12, 120));
  else box('wall', new Vector3(0, 3, 40), (opts.obliqueDeg ?? 0) * Math.PI / 180, new Vector3(60, 12, 1));
  let touched = false;
  (physics as unknown as { physicsBody: PhysicsBody }).physicsBody.getCollisionObservable().add(() => { touched = true; });
  for (let i = 0; i < 90 / DT && !touched; i++) {
    const v = physics.getTelemetry().speedKmh;
    step(v < kmh ? 0.6 : 0, v > kmh + 1 ? 0.4 : 0);
  }
  expect(touched, 'reached the wall').toBe(true);
  const approachMs = physics.getTelemetry().speedKmh / 3.6;
  // The speed whose energy in the empty vehicle equals what this one carries.
  const broughtMs = approachMs * Math.sqrt(physics.recomputeMassAndCG().mass / spec.curbWeightKg);
  const lost = () => 100 - physics.damageSystem.getState().overallPct;
  for (let i = 0; i < 1 / DT; i++) step(opts.pushS ? 0.6 : 0);
  const afterHit = lost();
  for (let i = 0; i < (opts.pushS ?? 0) / DT; i++) step(0.6);
  const total = lost();
  scene.dispose();
  if (process.env.DAMAGE_LOG) appendFileSync(process.env.DAMAGE_LOG, `${spec.id} ${kmh} km/h ${JSON.stringify(opts)} lost ${afterHit.toFixed(1)} then ${total.toFixed(1)}, crash ${crashMs.toFixed(2)} m/s, slowed ${slowedMs.toFixed(2)} m/s\n`);
  return { afterHit, total, crashMs, slowedMs, broughtMs };
}

describe.each(HEROES)('%s against a wall', (_name, spec, cargoKg, passengers) => {
  it('loses more health the faster it hits, a little at walking pace and a lot at 25 km/h', async () => {
    const lost: number[] = [];
    for (const kmh of [3, 5, 11, 25]) lost.push((await crash(spec, kmh)).afterHit);
    expect(lost[0]).toBeLessThan(3);
    expect(lost[1]).toBeLessThan(8);
    expect([...lost].sort((a, b) => a - b), `losses ${lost}`).toEqual(lost);
    expect(lost[2]).toBeGreaterThan(8);
    expect(lost[3]).toBeGreaterThan(30);
  }, 60_000);

  it('is hurt more when loaded: the same body has to stop more weight', async () => {
    const massOf = (load?: [number, number]) => {
      const physics = new HeavyVehiclePhysics(spec, {});
      if (load) physics.setPayload(load[0], load[1]);
      return physics.recomputeMassAndCG().mass;
    };
    for (const kmh of [5, 11]) {
      const empty = await crash(spec, kmh);
      const loaded = await crash(spec, kmh, { load: [cargoKg, passengers] });
      // Compared by energy: which parts are touched, and so the health total, shifts with ride height.
      // Energy to absorb grows with the mass, so the head-on speed it equals grows with its root.
      const expected = Math.sqrt(massOf([cargoKg, passengers]) / massOf());
      expect(Math.abs(loaded.crashMs / empty.crashMs - expected), `${kmh} km/h: ${loaded.crashMs} / ${empty.crashMs}, expected ${expected}`).toBeLessThan(0.15);
    }
  }, 60_000);

  it('absorbs no more energy than it brought, and less the more the wall is turned away', async () => {
    const load: [number, number] = [cargoKg, passengers];
    const crashes: Awaited<ReturnType<typeof crash>>[] = [];
    for (const obliqueDeg of [0, 30, 55, 75]) crashes.push(await crash(spec, 20, { obliqueDeg, load }));
    for (const c of crashes) expect(c.crashMs, `${c.crashMs} of ${c.broughtMs}`).toBeLessThan(c.broughtMs * 1.05);
    // Up to about 30 degrees the wall still stops it dead, so those two may be level.
    const [square, , oblique, glancing] = crashes.map((c) => c.crashMs);
    expect(oblique).toBeLessThan(square * 0.85);
    expect(glancing).toBeLessThan(oblique * 0.7);
  }, 60_000);

  it('is dented by a heavy falling rock that hardly moves it, not by a stone', async () => {
    const stone = await crash(spec, 0, { rock: { massKg: 5, speedMs: 10 } });
    const boulder = await crash(spec, 0, { rock: { massKg: 1500, speedMs: 10 }, load: [cargoKg, passengers] });
    expect(stone.afterHit).toBeLessThan(1);
    expect(boulder.slowedMs).toBeLessThan(2);
    expect(boulder.afterHit).toBeGreaterThan(10);
  }, 60_000);

  it('does not wear away while resting or pushing against the wall', async () => {
    const run = await crash(spec, 5, { pushS: 20, load: [cargoKg, passengers] });
    expect(run.total - run.afterHit).toBeLessThan(0.5);
  }, 60_000);

  it('takes scratches, not a wreck, from sliding along the wall', async () => {
    const run = await crash(spec, 20, { wallYaw: 0.26, load: [cargoKg, passengers] });
    expect(run.afterHit).toBeGreaterThan(0);
    expect(run.afterHit).toBeLessThan(15);
  }, 60_000);
});
