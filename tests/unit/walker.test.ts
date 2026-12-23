import { it, expect } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { mountainWalker, walkCycle } from '../../src/ai/MountainWalker.ts';

it('swings arms opposite the legs, flexes a single knee and rests without drift', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const body = mountainWalker(scene, 'walker', '#824832');
  expect(body.meshes).toHaveLength(8);
  expect(body.materials).toHaveLength(1);
  walkCycle(body, Math.PI/4, 0.4);
  expect(body.limbs[0].rotation.x * body.limbs[2].rotation.x).toBeLessThan(0);
  expect(body.knees![0].rotation.x).toBeGreaterThan(0);
  expect(body.knees![1].rotation.x).toBe(0);
  walkCycle(body, Math.PI/4, 0);
  for (const joint of [...body.limbs, ...body.knees!]) expect(joint.rotation.length()).toBe(0);
  body.dispose();
  expect(scene.meshes).toHaveLength(0);
  expect(scene.transformNodes).toHaveLength(0);
  scene.dispose();
  engine.dispose();
});
