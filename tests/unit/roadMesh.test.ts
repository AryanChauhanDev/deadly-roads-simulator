import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Ray } from '@babylonjs/core/Culling/ray';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { expect, it } from 'vitest';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { TerrainChunkBuilder } from '../../src/world/TerrainChunkBuilder.ts';
import type { ProceduralPBRMaterials } from '../../src/world/ProceduralPBRMaterials.ts';

it('keeps the active collider source mesh under both tire paths at the first bend', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const field = new MountainHeightField(createHimalayanRoadGraphSampler());
  const origin = new FloatingOriginManager();
  const builder = new TerrainChunkBuilder(scene, field, {terrainMaterial: new StandardMaterial("test",scene)} as unknown as ProceduralPBRMaterials, origin);
  const chunk = builder.buildChunk(0,0,0,0);
  let samples = 0;
  for (let z = 25; z < 120; z += 3) {
    for (let x = 0.25; x < 32; x += 0.5) {
      const info = field.sampleSurfaceInfo(x,z);
      if (info.distToRoadEdgeM > -0.35) continue;
      const ray = new Ray(new Vector3(x,100,z),Vector3.Down());
      const hit = ray.intersectsMesh(chunk.mesh).pickedPoint;
      expect(hit, JSON.stringify({x,z,info})).toBeTruthy();
      expect(Math.abs(origin.localToWorld(hit!).y - info.roadY)).toBeLessThan(0.05);
      samples++;
    }
  }
  expect(samples).toBeGreaterThan(120);
  chunk.dispose();
  scene.dispose();
  engine.dispose();
});

it('supports parked tyres and through traffic on the west turnout mesh', () => {
  const graph = createHimalayanRoadGraphSampler();
  const segment = graph.getGraph().segments.find(s => s.id === 'seg-main-02')!;
  const bay = segment.passingBays.find(b => b.id === 'bay-m2-west')!;
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const field = new MountainHeightField(graph);
  const origin = new FloatingOriginManager();
  const material = new StandardMaterial('road', scene);
  const builder = new TerrainChunkBuilder(scene, field,
    { terrainMaterial: material } as unknown as ProceduralPBRMaterials, origin);
  const chunk = builder.buildChunk(0, 8, 0, 0);
  try {
    for (let metre = -7; metre <= 7; metre++) {
      const s = graph.sampleSegment(segment.id, bay.sNorm + metre / graph.getSegmentActualLengthM(segment.id));
      for (const lateral of [-4.1, -2.1, -1, 1]) {
        const x = s.worldPos.x + s.right.x * lateral;
        const z = s.worldPos.z + s.right.z * lateral;
        const info = field.sampleSurfaceInfo(x, z);
        expect(info.distToRoadEdgeM).toBeLessThan(0);
        const top = origin.worldToLocal({ x, y: info.roadY + 10, z });
        const hit = new Ray(new Vector3(top.x, top.y, top.z), Vector3.Down())
          .intersectsMesh(chunk.mesh).pickedPoint;
        expect(hit).toBeTruthy();
        expect(Math.abs(origin.localToWorld(hit!).y - info.roadY)).toBeLessThan(0.05);
      }
    }
  } finally {
    chunk.dispose();
    scene.dispose();
    engine.dispose();
  }
});
