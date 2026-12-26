import { NullEngine, Quaternion, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { forwardNowToRef } from '../../src/game/simHeading.ts';

it('gives the heading physics has just set, with no frame drawn since', () => {
  const scene = new Scene(new NullEngine());
  const root = new TransformNode('truck', scene);
  root.rotationQuaternion = Quaternion.Identity();
  root.computeWorldMatrix(true);
  for (const [yaw, pitch, roll] of [[2.9, 0, 0], [-1.2, 0.15, 0.1], [0.4, -0.2, -0.3]]) {
    root.rotationQuaternion = Quaternion.RotationYawPitchRoll(yaw, pitch, roll);
    const now = forwardNowToRef(root, new Vector3());
    root.computeWorldMatrix(true);
    const drawn = Vector3.TransformNormal(Vector3.Forward(), root.getWorldMatrix());
    expect(Vector3.Distance(now, drawn)).toBeLessThan(1e-6);
  }
});

it('is what the simulation step uses: traffic must never get a heading from the last drawn frame', () => {
  const source = readFileSync('src/game/GameController.ts', 'utf8');
  const step = source.slice(source.indexOf('private stepSimulation('), source.indexOf('private onFrameRendered('));
  expect(step.length).toBeGreaterThan(10_000);
  expect(step).not.toContain('getWorldMatrix(');
});
