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
const ORIGIN = { x: 0, y: 0, z: 0 };
const GRADE = 0.14;
const angle = Math.atan(GRADE);
const base = createHimalayanRoadGraphSampler().sampleSegment('seg-main-01', 0.05);
const normal = { x: 0, y: Math.cos(angle), z: -Math.sin(angle) };
const hill: IWorldEnvironmentQuery = {
  sampleRoad: (wp) => ({
    ...base, worldPos: { x: wp.x, y: wp.z * GRADE, z: wp.z }, right: { x: 1, y: 0, z: 0 }, normal,
    tangent: { x: 0, y: Math.sin(angle), z: Math.cos(angle) },
  }),
  getWeatherState: () => ({ id: 'clear', weather: 'clear', timeOfDayHours: 12, timeScaleMultiplier: 1, rainIntensity: 0, precipitationIntensity: 0, fogDensity: 0, visibilityM: 10000, surfaceFrictionMultiplier: 1, crosswindMps: 0 }),
  getWaterDepthM: () => 0,
  getOriginOffset: () => ORIGIN,
  sampleTerrainFallback: (wp) => ({ elevationY: wp.z * GRADE, normal }),
};

const HEROES: [string, VehicleSpec, number, number][] = [
  ['Garuda K-650', (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles.find((v) => v.id === 'garuda-k650')!, 12000, 0],
  ['Trishul 217 Alpine Coach', fleetVehicleToSpec(FLEET_CATALOG.find((v) => v.id === 'fleet-bus-01-alpine-coach')!), 1200, 42],
];

/** Lets a loaded vehicle roll back down a 14 % climb, then holds full throttle. */
async function recover(spec: VehicleSpec, cargoKg: number, passengers: number, lowRange: boolean, rollBackMs: number) {
  const scene = new Scene(new NullEngine());
  const plugin = new HavokPlugin(true, await HavokPhysics({ wasmBinary: Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer }));
  scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
  plugin.setTimeStep(DT);
  const node = new TransformNode('ground', scene);
  node.position.set(0, -0.5 * Math.cos(angle), 0.5 * Math.sin(angle));
  node.rotationQuaternion = Quaternion.RotationAxis(Vector3.Right(), -angle);
  const ground = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene);
  ground.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(400, 1, 2000), scene);
  const physics = new HeavyVehiclePhysics(spec, { scene, chassisNode: new TransformNode('chassis', scene) });
  physics.placeAlongRoadSample(hill.sampleRoad({ x: 0, y: 0, z: 0 }), ORIGIN, 0);
  physics.setPayload(cargoKg, passengers);
  if (lowRange) (physics as unknown as { lowRange: boolean }).lowRange = true;
  const body = (physics as unknown as { physicsBody: PhysicsBody }).physicsBody;
  const forwardMs = () => {
    const v = body.getLinearVelocity();
    return v.z * Math.cos(angle) + v.y * Math.sin(angle);
  };
  const step = (throttle: number) => {
    physics.step(DT, { throttle, brake: 0, steer: 0, horn: false }, hill);
    scene.getPhysicsEngine()!._step(DT);
  };
  for (let i = 0; i < 20 / DT && forwardMs() > -rollBackMs; i++) step(0);
  expect(forwardMs(), 'rolled back').toBeLessThan(-rollBackMs + 0.05);
  let topGear = 0, fastestBack = 0;
  for (let i = 0; i < 12 / DT; i++) {
    step(1);
    fastestBack = Math.min(fastestBack, forwardMs());
    if (forwardMs() < 0) topGear = Math.max(topGear, physics.getTelemetry().gear);
  }
  const end = forwardMs();
  scene.dispose();
  if (process.env.HILL_LOG) appendFileSync(process.env.HILL_LOG, `${spec.id} low=${lowRange} rolled ${rollBackMs}: top gear ${topGear}, fastest back ${fastestBack.toFixed(1)}, after 12 s ${end.toFixed(1)} m/s\n`);
  return { topGear, fastestBack, end };
}

describe('pulling away after rolling back on a climb', () => {
  for (const [name, spec, cargo, passengers] of HEROES) {
    for (const lowRange of [true, false]) {
      it(`${name} ${lowRange ? 'low' : 'high'} range stays in first and climbs again`, async () => {
        const run = await recover(spec, cargo, passengers, lowRange, 1.5);
        expect(run.topGear, 'gear while still rolling back').toBe(1);
        expect(run.fastestBack, 'backward speed under full throttle').toBeGreaterThan(-2.5);
        expect(run.end, 'forward speed after 12 s').toBeGreaterThan(0.5);
      }, 60_000);
    }
  }
});
