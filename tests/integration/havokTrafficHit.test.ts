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
import { driveAnimatedBody } from '../../src/physics/animatedBody.ts';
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

/**
 * Traffic is moved by its own driver, so Havok treats it as a body of endless weight. A vehicle
 * stands across its way; the hull comes on at `speedMs`, or is suddenly `insideM` deep in it.
 */
async function hit(spec: VehicleSpec, opts: { speedMs?: number; insideM?: number; walled?: boolean; yaw?: number; frame?: number }) {
  const scene = new Scene(new NullEngine());
  const plugin = new HavokPlugin(true, await HavokPhysics({ wasmBinary: Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer }));
  scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
  plugin.setTimeStep(DT);
  const fixed = (name: string, centre: Vector3, size: Vector3) => {
    const node = new TransformNode(name, scene);
    node.position.copyFrom(centre);
    node.rotationQuaternion = Quaternion.Identity();
    new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene).shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), size, scene);
  };
  fixed('ground', new Vector3(0, -0.5, 0), new Vector3(400, 1, 400));
  if (opts.walled) fixed('wall', new Vector3(-spec.widthM / 2 - 0.7, 3, 0), new Vector3(1, 12, 60));
  const eventBus = new EventBus();
  const hits: string[] = [];
  let claimMs = 0;
  eventBus.on('vehicle:collision', (ev) => { claimMs = Math.max(claimMs, ev.deltaVMs); hits.push(`${ev.otherTag} dv${ev.deltaVMs.toFixed(2)} crash${ev.crashMs.toFixed(2)}`); });
  const physics = new HeavyVehiclePhysics(spec, { scene, chassisNode: new TransformNode('chassis', scene), eventBus });
  physics.placeAlongRoadSample(flat.sampleRoad({ x: 0, y: 0, z: 0 }), ORIGIN, 0);
  const body = (physics as unknown as { physicsBody: PhysicsBody }).physicsBody;
  const size = new Vector3(2.4, 2.8, 8.6);
  const startX = spec.widthM / 2 + size.x / 2 + 1.5;
  const node = new TransformNode('ai-veh', scene);
  node.position.set(startX, 1.6, 0);
  const rot = Quaternion.RotationAxis(Vector3.Up(), opts.yaw ?? 0);
  node.rotationQuaternion = rot.clone();
  const ai = new PhysicsBody(node, PhysicsMotionType.ANIMATED, false, scene);
  ai.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), size, scene);
  let x = startX, topMs = 0, stepMs = 0;
  const v0 = new Vector3(), v1 = new Vector3();
  for (let i = 0; i < 4 / DT; i++) {
    if (i > 2 / DT) {
      // As the game does it: traffic moves on every second physics step.
      if (i % 2 === 0 && opts.speedMs && x > startX - 3) x -= opts.speedMs * DT * 2;
      if (opts.insideM) x = startX - 1.5 - opts.insideM;
    }
    if (i % 2 === 0) driveAnimatedBody(ai, new Vector3(x, 1.6, 0), rot, DT * 2);
    if (i % (opts.frame ?? 2) === 0) node.computeWorldMatrix(true);
    physics.step(DT, { throttle: 0, brake: 0, steer: 0, horn: false }, flat);
    body.getLinearVelocityToRef(v0);
    scene.getPhysicsEngine()!._step(DT);
    body.getLinearVelocityToRef(v1);
    if (i > 2 / DT) { topMs = Math.max(topMs, v1.length()); stepMs = Math.max(stepMs, Vector3.Distance(v0, v1)); }
  }
  const health = physics.damageSystem.getState().overallPct;
  scene.dispose();
  if (process.env.DAMAGE_LOG) appendFileSync(process.env.DAMAGE_LOG, `${spec.id} ${JSON.stringify(opts)} health ${health.toFixed(1)} top speed ${topMs.toFixed(2)} biggest step ${stepMs.toFixed(2)} | ${hits.join(' ; ')}\n`);
  return { health, topMs, claimMs };
}

describe.each(HEROES)('%s standing in the way of traffic', (_name, spec) => {
  it('is hit at the speed of the traffic, however often the screen is drawn', async () => {
    for (const speedMs of [2, 7.5]) {
      const runs = [];
      for (const frame of [1, 2, 4, 12]) runs.push(await hit(spec, { speedMs, frame }));
      for (const r of runs) {
        expect(r.claimMs, `hit at ${speedMs} m/s`).toBeGreaterThan(speedMs * 0.8);
        expect(r.claimMs, `hit at ${speedMs} m/s`).toBeLessThan(speedMs * 1.15);
        expect(r.topMs).toBeLessThan(speedMs * 1.15);
        expect(r.health).toBe(runs[0].health);
      }
    }
  }, 60_000);

  it('is not thrown by traffic that is put down beside or partly in it', async () => {
    const r = await hit(spec, { insideM: 0.5 });
    expect(r.topMs).toBeLessThan(1.5);
    expect(r.health).toBeGreaterThan(97);
  }, 60_000);
});
