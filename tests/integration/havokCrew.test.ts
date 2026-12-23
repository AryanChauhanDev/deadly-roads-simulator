// @vitest-environment node
import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { PhysicsEngine } from '@babylonjs/core/Physics/v2/physicsEngine';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import HavokPhysics from '@babylonjs/havok';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { TerrainChunkBuilder } from '../../src/world/TerrainChunkBuilder.ts';
import { WeatherAndDisasterSystem, WEATHER_CATALOG } from '../../src/world/WeatherAndDisasterSystem.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';

it('lifts a saved road obstruction with a live Havok body before reopening', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const dt = 1/120;
  const plugin = new HavokPlugin(true, await HavokPhysics({wasmBinary:Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer}));
  scene.enablePhysics(new Vector3(0,-9.81,0),plugin);
  plugin.setTimeStep(dt);
  const graph = createHimalayanRoadGraphSampler();
  const zone = WEATHER_CATALOG.rockfallZones[1];
  const p = graph.sampleSegment(zone.segmentId,zone.sNorm).worldPos;
  const origin = new FloatingOriginManager({initialOriginOffset:p});
  const field = new MountainHeightField(graph);
  const materials = {terrainMaterial:new StandardMaterial('ground',scene)} as unknown as ProceduralPBRMaterials;
  const terrain = new TerrainChunkBuilder(scene,field,materials,origin);
  const chunk = terrain.buildChunk(Math.floor(p.x/256),Math.floor(p.z/256),0,0);
  const system = new WeatherAndDisasterSystem({scene,roadGraph:graph,originManager:origin,heightField:field});
  system.loadRockfallStates([{id:zone.id,segmentId:zone.segmentId,status:'blocking',
    boulderPositions:[{...p,y:p.y+1}],elapsedSinceBlockingS:0}]);
  let height = 0, cleared = false;
  for (let i=0;i<600/dt;i++) {
    scene.getPhysicsEngine()!._step(dt);
    system.update(dt,p,Vector3.Zero(),false);
    const rf = system.getRockfallStates()[1];
    if (rf.status === 'cleared') { cleared=true; break; }
    height = Math.max(height,rf.boulderPositions[0].y-p.y);
  }
  expect(height).toBeGreaterThan(4.8);
  expect(cleared).toBe(true);
  system.dispose();
  chunk.dispose();
  scene.dispose();
  engine.dispose();
});

it('drops a broken bumper with inherited velocity and releases the body on repair', async () => {
  const { BreakawayParts } = await import('../../src/vehicles/BreakawayParts.ts');
  const { CreateBox } = await import('@babylonjs/core/Meshes/Builders/boxBuilder');
  const { TransformNode } = await import('@babylonjs/core/Meshes/transformNode');
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const plugin = new HavokPlugin(true, await HavokPhysics({
    wasmBinary: Uint8Array.from(readFileSync('public/wasm/HavokPhysics.wasm')).buffer,
  }));
  scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
  const origin = new FloatingOriginManager();
  const parent = new TransformNode('chassis', scene);
  parent.position.set(10, 5, 0);
  const mesh = CreateBox('bumper', {width: 2.38, height: 0.34, depth: 0.24}, scene);
  mesh.parent = parent;
  mesh.position.set(0, 0.84, 3.86);
  const part = { mesh, originalLocalPos: mesh.position.clone(), id: 'front-bumper',
    originalLocalRot: Vector3.Zero(), originalPositions: new Float32Array(),
    associatedComponent: 'chassis' as const, bendSensitivity: 0.45 };
  const system = new BreakawayParts([part], origin, []);
  expect(system.impact(mesh.position, 1000)).toBeUndefined();
  expect(system.impact(Vector3.Zero(), 24000)).toBeUndefined();
  expect(system.impact(mesh.position, 24000)).toBe(part.id);
  expect(system.impact(mesh.position, 24000)).toBeUndefined();
  system.flush({x: 2, y: 0, z: 0});
  const debris = scene.getMeshByName('bumper-loose')!;
  expect(debris.position.x).toBeCloseTo(10);
  expect(mesh.isEnabled()).toBe(false);
  for (let i = 0; i < 60; i++) scene.getPhysicsEngine()!._step(1 / 120);
  expect(debris.position.x).toBeGreaterThan(10.8);
  expect(debris.position.y).toBeLessThan(5);
  system.repair();
  expect(mesh.isEnabled()).toBe(true);
  expect(debris.isDisposed()).toBe(true);
  expect((scene.getPhysicsEngine() as PhysicsEngine).getBodies()).toHaveLength(0);
  const restored = new BreakawayParts([part], origin, [part.id]);
  expect(mesh.isEnabled()).toBe(false);
  expect(scene.getMeshByName('bumper-loose')).toBeNull();
  restored.dispose();
  origin.dispose();
  scene.dispose();
  engine.dispose();
});
