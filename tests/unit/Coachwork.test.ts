import { expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { coachPanel } from '../../src/vehicles/Coachwork';
import { hexToColor3 } from '../../src/vehicles/VehicleBuilderShared';

it('converts garage sRGB swatches to linear albedo', () => {
  expect(hexToColor3('#808080').r).toBeCloseTo(0.22, 2);
});

it('keeps thin bodywork within its mount and facing outwards', () => {
  const engine = new NullEngine();
  try {
    const panel = coachPanel('trim', { width: 2, height: 1, depth: 0.04 }, new Scene(engine));
    const box = panel.getBoundingInfo().boundingBox;
    expect(box.maximum.asArray()).toEqual([1, 0.5, Math.fround(0.02)]);
    const points = panel.getVerticesData('position')!;
    const normals = panel.getVerticesData('normal')!;
    const indices = panel.getIndices()!;
    for (let i = 0; i < indices.length; i += 3) {
      const point = (j: number) => Vector3.FromArray(points, indices[i+j]*3);
      const a = point(0);
      const normal = Vector3.FromArray(normals, indices[i]*3);
      expect(normal.length()).toBeCloseTo(1);
      expect(Vector3.Dot(normal, a)).toBeGreaterThan(0);
      expect(Vector3.Dot(normal, Vector3.Cross(point(2).subtract(a), point(1).subtract(a)))).toBeGreaterThan(0);
    }
  } finally {
    engine.dispose();
  }
});
