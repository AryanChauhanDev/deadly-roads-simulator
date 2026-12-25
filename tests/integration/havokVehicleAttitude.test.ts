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
import { EventBus } from '../../src/engine/EventBus.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { computeTargetYawRate, HeavyVehiclePhysics, type IWorldEnvironmentQuery } from '../../src/physics/HeavyVehiclePhysics.ts';
import { steeringProfile } from '../../src/physics/SteeringPhysics.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { VehicleSpec } from '../../src/schemas/index.ts';

const DT = 1 / 120;
const RAMP_START_M = 30;
const RAMP_RAD = Math.atan(0.14);
const ORIGIN = { x: 0, y: 0, z: 0 };
const base = createHimalayanRoadGraphSampler().sampleSegment('seg-main-01', 0.05);
const heightAt = (z: number) => Math.max(0, z - RAMP_START_M) * Math.tan(RAMP_RAD);

const env: IWorldEnvironmentQuery = {
  sampleRoad: (wp) => ({ ...base, worldPos: { x: 0, y: heightAt(wp.z), z: wp.z }, tangent: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 } }),
  getWeatherState: () => ({ id: 'clear', weather: 'clear', timeOfDayHours: 12, timeScaleMultiplier: 1, rainIntensity: 0, precipitationIntensity: 0, fogDensity: 0, visibilityM: 10000, surfaceFrictionMultiplier: 1, crosswindMps: 0 }),
  getWaterDepthM: () => 0,
  getOriginOffset: () => ORIGIN,
  sampleTerrainFallback: (wp) => {
    const slope = wp.z > RAMP_START_M ? Math.tan(RAMP_RAD) : 0;
    const len = Math.hypot(1, slope);
    return { elevationY: heightAt(wp.z), normal: { x: 0, y: 1 / len, z: -slope / len } };
  },
};

const HERO_AND_FLEET: [string, VehicleSpec][] = [
  ['Garuda K-650', (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles.find((v) => v.id === 'garuda-k650')!],
  ['Himachal Sherpa 420', (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles.find((v) => v.id === 'himachal-sherpa-420')!],
  ...FLEET_CATALOG.filter((v, i, all) => all.findIndex((o) => o.archetype === v.archetype && o.category === v.category) === i)
    .map((v): [string, VehicleSpec] => [v.id, fleetVehicleToSpec(v)]),
];

async function world(withRamp = true): Promise<Scene> {
  const scene = new Scene(new NullEngine());
  const plugin = new HavokPlugin(true, await HavokPhysics({ wasmBinary: Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer }));
  scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
  plugin.setTimeStep(DT);
  const slab = (centre: Vector3, pitch: number, lengthM: number) => {
    const node = new TransformNode('ground', scene);
    node.position.copyFrom(centre);
    node.rotationQuaternion = Quaternion.RotationAxis(Vector3.Right(), pitch);
    const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene);
    body.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(withRamp ? 20 : 400, 1, withRamp ? lengthM : 400), scene);
  };
  slab(new Vector3(0, -0.5, RAMP_START_M - 50), 0, 100);
  if (!withRamp) return scene;
  // Ramp surface passes through (0, 0, RAMP_START_M).
  slab(new Vector3(0, 50 * Math.sin(RAMP_RAD) - 0.5 * Math.cos(RAMP_RAD), RAMP_START_M + 50 * Math.cos(RAMP_RAD) + 0.5 * Math.sin(RAMP_RAD)), -RAMP_RAD, 100);
  return scene;
}

/** Nose-up angle and lean, in degrees. */
function attitude(physics: HeavyVehiclePhysics): { pitch: number; roll: number } {
  const q = physics.getRotationQuat();
  const rot = new Quaternion(q.x, q.y, q.z, q.w);
  const deg = 180 / Math.PI;
  return {
    pitch: Math.asin(Vector3.Forward().applyRotationQuaternion(rot).y) * deg,
    roll: Math.asin(Vector3.Right().applyRotationQuaternion(rot).y) * deg,
  };
}

describe('vehicle body follows the road with live Havok physics', () => {
  it.each(HERO_AND_FLEET)('%s tilts with the ramp and stays level across', async (_name, spec) => {
    const scene = await world();
    const physics = new HeavyVehiclePhysics(spec, { scene, chassisNode: new TransformNode('chassis', scene) });
    expect(physics, 'runs on Havok, not the analytic fallback').toHaveProperty('physicsBody', expect.any(PhysicsBody));
    physics.placeAlongRoadSample(env.sampleRoad({ x: 0, y: 0, z: 0 }), ORIGIN, 0);
    const step = (throttle: number) => {
      physics.step(DT, { throttle, brake: 0, steer: 0, horn: false }, env);
      scene.getPhysicsEngine()!._step(DT);
    };
    let worstRoll = 0;
    let onRampS = 0;
    let pitch = 0;
    for (let i = 0; i < 40 / DT && onRampS < 2; i++) {
      step(physics.getTelemetry().speedKmh < 15 ? 1 : 0);
      const now = attitude(physics);
      worstRoll = Math.max(worstRoll, Math.abs(now.roll));
      pitch = now.pitch;
      if (physics.getWorldPosition(ORIGIN).z > RAMP_START_M + spec.lengthM) onRampS += DT;
    }
    if (process.env.ATTITUDE_LOG) appendFileSync(process.env.ATTITUDE_LOG, `${_name}: pitch ${pitch.toFixed(1)} worstRoll ${worstRoll.toFixed(1)} onRamp ${onRampS.toFixed(1)}s\n`);
    expect(onRampS, 'reached the ramp').toBeGreaterThan(1.9);
    expect(Math.abs(pitch - (RAMP_RAD * 180) / Math.PI), `body pitch ${pitch.toFixed(1)}`).toBeLessThan(2.5);
    expect(worstRoll).toBeLessThan(2);
    scene.dispose();
  });

  it.each(HERO_AND_FLEET)('%s corners at full lock without tipping over, then settles level', async (_name, spec) => {
    const scene = await world(false);
    const physics = new HeavyVehiclePhysics(spec, { scene, chassisNode: new TransformNode('chassis', scene) });
    const flat: IWorldEnvironmentQuery = {
      ...env,
      sampleRoad: (wp) => ({ ...env.sampleRoad({ x: 0, y: 0, z: 0 }), worldPos: { x: wp.x, y: 0, z: wp.z } }),
      sampleTerrainFallback: () => ({ elevationY: 0, normal: { x: 0, y: 1, z: 0 } }),
    };
    physics.placeAlongRoadSample(flat.sampleRoad({ x: 0, y: 0, z: 0 }), ORIGIN, 0);
    let worst = 0;
    const run = (seconds: number, input: () => { throttle: number; brake: number; steer: number }) => {
      for (let i = 0; i < seconds / DT; i++) {
        physics.step(DT, { ...input(), horn: false }, flat);
        scene.getPhysicsEngine()!._step(DT);
        const now = attitude(physics);
        worst = Math.max(worst, Math.abs(now.pitch), Math.abs(now.roll));
      }
    };
    // Full lock reaches 0.45 g. Narrow vineyard, orchard and compact tractors tip
    // at 0.46-0.59 g, so swinging lock to lock at 30 km/h really does roll them.
    const tipsAtG = Math.min(...spec.axles.map((a) => a.trackWidthM)) / 2 / spec.centerOfMassOffset.y;
    const speed = tipsAtG > 0.6 ? 30 : 12;
    const cruise = () => (physics.getTelemetry().speedKmh < speed ? 0.7 : 0);
    run(8, () => ({ throttle: cruise(), brake: 0, steer: 0 }));
    run(4, () => ({ throttle: cruise(), brake: 0, steer: 1 }));
    run(3, () => ({ throttle: cruise(), brake: 0, steer: -1 }));
    const kmh = physics.getTelemetry().speedKmh;
    run(6, () => ({ throttle: 0, brake: physics.getTelemetry().speedKmh > 1 ? 1 : 0, steer: 0 }));
    const rest = attitude(physics);
    if (process.env.ATTITUDE_LOG) appendFileSync(process.env.ATTITUDE_LOG, `${_name}: corner ${kmh.toFixed(0)} km/h worst tilt ${worst.toFixed(1)} rest pitch ${rest.pitch.toFixed(1)} roll ${rest.roll.toFixed(1)}\n`);
    expect(worst).toBeLessThan(12);
    expect(Math.abs(rest.roll)).toBeLessThan(1);
    expect(Math.abs(rest.pitch)).toBeLessThan(2);
    scene.dispose();
  });

  it.each(HERO_AND_FLEET)('%s does not feel the floating origin move', async (_name, spec) => {
    const scene = await world(false);
    const eventBus = new EventBus();
    const origin = new FloatingOriginManager({ scene, eventBus, initialOriginOffset: ORIGIN, rebaseThresholdM: 60 });
    // Ground left behind at the old origin. After the shift the vehicle's local
    // position is right on top of it, unless the colliders moved as well.
    const ledge = new TransformNode('ledge', scene);
    ledge.position.set(0, 0, 0);
    ledge.rotationQuaternion = Quaternion.Identity();
    const ledgeBody = new PhysicsBody(ledge, PhysicsMotionType.STATIC, false, scene);
    ledgeBody.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(20, 0.8, 24), scene);
    for (const node of scene.transformNodes) origin.registerStaticChunk(node, node.physicsBody);
    for (const node of scene.transformNodes) if (node.physicsBody) node.physicsBody.disablePreStep = true;

    const physics = new HeavyVehiclePhysics(spec, { scene, eventBus, chassisNode: new TransformNode('chassis', scene) });
    const flat: IWorldEnvironmentQuery = {
      ...env,
      sampleRoad: (wp) => ({ ...env.sampleRoad({ x: 0, y: 0, z: 0 }), worldPos: { x: 0, y: 0, z: wp.z } }),
      sampleTerrainFallback: () => ({ elevationY: 0, normal: { x: 0, y: 1, z: 0 } }),
      getOriginOffset: () => origin.getOriginOffset(),
    };
    physics.placeAlongRoadSample(flat.sampleRoad({ x: 0, y: 0, z: 25 }), ORIGIN, 0);
    let highest = 0;
    let worstTilt = 0;
    for (let i = 0; i < 40 / DT && physics.getWorldPosition(origin.getOriginOffset()).z < 80; i++) {
      physics.step(DT, { throttle: physics.getTelemetry().speedKmh < 25 ? 1 : 0, brake: 0, steer: 0, horn: false }, flat);
      scene.onBeforePhysicsObservable.notifyObservers(scene);
      scene.getPhysicsEngine()!._step(DT);
      scene.onAfterPhysicsObservable.notifyObservers(scene);
      origin.checkAndRebase(physics.getLocalPosition());
      const now = attitude(physics);
      highest = Math.max(highest, physics.getWorldPosition(origin.getOriginOffset()).y);
      worstTilt = Math.max(worstTilt, Math.abs(now.pitch), Math.abs(now.roll));
    }
    if (process.env.ATTITUDE_LOG) appendFileSync(process.env.ATTITUDE_LOG, `${_name}: rebases ${origin.getState().rebaseCount} highest ${highest.toFixed(2)} tilt ${worstTilt.toFixed(1)}\n`);
    expect(origin.getState().rebaseCount, 'the origin moved').toBe(1);
    expect(highest).toBeLessThan(0.15);
    expect(worstTilt).toBeLessThan(5);
    scene.dispose();
  });

  it.each(HERO_AND_FLEET)('%s turns as tightly as its steering angle asks', async (_name, spec) => {
    const scene = await world(false);
    const physics = new HeavyVehiclePhysics(spec, { scene, chassisNode: new TransformNode('chassis', scene) });
    const flat: IWorldEnvironmentQuery = {
      ...env,
      sampleRoad: (wp) => ({ ...env.sampleRoad({ x: 0, y: 0, z: 0 }), worldPos: { x: wp.x, y: 0, z: wp.z } }),
      sampleTerrainFallback: () => ({ elevationY: 0, normal: { x: 0, y: 1, z: 0 } }),
    };
    physics.placeAlongRoadSample(flat.sampleRoad({ x: 0, y: 0, z: 0 }), ORIGIN, 0);
    let ratio = 0;
    let samples = 0;
    for (let i = 0; i < 12 / DT; i++) {
      const t = i * DT;
      physics.step(DT, { throttle: physics.getTelemetry().speedKmh < 25 ? 1 : 0, brake: 0, steer: t > 9 ? 0.4 : 0, horn: false }, flat);
      scene.getPhysicsEngine()!._step(DT);
      if (t > 11) {
        const now = physics.getTelemetry();
        ratio += (now.yawRateRadS ?? 0) / computeTargetYawRate(now.speedKmh / 3.6, spec.wheelbaseM, now.steerAngleRad, 1, steeringProfile(spec.category));
        samples++;
      }
    }
    if (process.env.ATTITUDE_LOG) appendFileSync(process.env.ATTITUDE_LOG, `${_name}: yaw ratio ${(ratio / samples).toFixed(3)}\n`);
    // 0.94 is what the yaw drive settles at; tyre torque fighting it gave 0.67-0.86.
    expect(ratio / samples).toBeGreaterThan(0.92);
    scene.dispose();
  });
});
