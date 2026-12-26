// @vitest-environment node
import { appendFileSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import HavokPhysics from '@babylonjs/havok';
import weatherPresetsJson from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import { LivingWorldEngine } from '../../src/ai/LivingWorldEngine.ts';
import { EventBus } from '../../src/engine/EventBus.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import type { Vec3, WeatherCatalogSpec } from '../../src/schemas/index.ts';

const clear = (weatherPresetsJson as WeatherCatalogSpec).presets.clear;
const DT = 1 / 120;

/**
 * The bodies traffic hits the player with. Physics runs 120 times a second, traffic 60, and the screen
 * at any rate at all: a body that only catches up when a frame is drawn hits at many times its speed.
 */
it.each([1, 2, 4, 12, 1e9])('traffic bodies move as fast as the traffic, with a frame drawn every %s steps', async (stepsPerFrame) => {
  const scene = new Scene(new NullEngine());
  const plugin = new HavokPlugin(true, await HavokPhysics({ wasmBinary: Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer }));
  scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
  plugin.setTimeStep(DT);
  const roadGraph = createHimalayanRoadGraphSampler();
  const engine = new LivingWorldEngine({ scene, roadGraph, eventBus: new EventBus(), trafficCount: 6 } as ConstructorParameters<typeof LivingWorldEngine>[0]);
  const agents = (engine.trafficAI as unknown as { agents: { id: string; speedMs: number; worldPos: Vec3; rotationQuat: Quaternion; physicsBody: PhysicsBody | null; meshBundle: { root: { computeWorldMatrix(force: boolean): unknown } } }[] }).agents;
  expect(agents.length).toBeGreaterThan(2);
  const here = roadGraph.sampleSegment('seg-main-02', 0.5);
  let fastest = 0, farthest = 0, worst = '';
  const before = new Map<string, Vec3>();
  for (let i = 1; i < 12 / DT; i++) {
    if (i % 2 === 0) {
      engine.update({
        dt: DT * 2,
        playerPose: {
          worldPos: here.worldPos, segmentId: 'seg-main-02', sNorm: 0.5, direction: 1, lateralOffsetM: 0, forward: here.tangent, inPassingBay: false,
          lengthM: 11, widthM: 2.5, massKg: 14000, velocityWorld: { x: 0, y: 0, z: 0 },
        },
        vehicleTelemetry: { speedKmh: 0, hornActive: false, cliffEdgeDistM: 2, brakeHeatPct: 0, airPressurePsi: 115, immobilized: false, gear: 1 },
        weather: { weather: clear.id, timeOfDayHours: 10, timeScaleMultiplier: 1, rainIntensity: 0, fogDensity: clear.fogDensity, visibilityM: clear.visibilityM, surfaceFrictionMultiplier: 1, crosswindMps: 0 },
        rockfalls: [],
      } as unknown as Parameters<LivingWorldEngine['update']>[0]);
    }
    scene.getPhysicsEngine()!._step(DT);
    if (i % stepsPerFrame === 0) for (const a of agents) a.meshBundle.root.computeWorldMatrix(true);
    for (const a of agents) {
      const last = before.get(a.id);
      const jumped = last && Math.hypot(a.worldPos.x - last.x, a.worldPos.z - last.z) > 1;
      before.set(a.id, { ...a.worldPos });
      if (i < 1 / DT || jumped) continue;
      const over = Math.abs(a.physicsBody!.getLinearVelocity().length() - Math.abs(a.speedMs));
      if (over > fastest) { fastest = over; worst = `${a.id} body ${a.physicsBody!.getLinearVelocity().length().toFixed(1)} traffic ${a.speedMs.toFixed(1)} m/s at step ${i}`; }
      const at = a.physicsBody!.transformNode.position;
      farthest = Math.max(farthest, Math.hypot(at.x - a.worldPos.x, at.z - a.worldPos.z));
    }
  }
  if (process.env.DAMAGE_LOG) appendFileSync(process.env.DAMAGE_LOG, `frame every ${stepsPerFrame} steps: speed differs by ${fastest.toFixed(2)} (${worst}), body off by ${farthest.toFixed(2)} m\n`);
  engine.dispose();
  scene.dispose();
  expect(fastest, worst).toBeLessThan(1);
  expect(farthest, 'body away from the vehicle').toBeLessThan(0.3);
}, 60_000);
