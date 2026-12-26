import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { instantiateGlb, parseGlbBuffer } from '../../src/fleet/GlbVehicleLoader.ts';
import { glbDeformableParts } from '../../src/fleet/GlbVehicleBundle.ts';
import { VehicleDeformationSystem } from '../../src/vehicles/VehicleDeformationSystem.ts';

const scene = new Scene(new NullEngine());
afterAll(() => scene.dispose());

function body(vehicle: (typeof FLEET_CATALOG)[number]) {
  const file = readFileSync(join(process.cwd(), 'public', vehicle.modelPath));
  const data = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  const glb = instantiateGlb(scene, parseGlbBuffer(vehicle.modelPath, data), vehicle.id);
  const bodyRoot = new TransformNode('body', scene);
  glb.root.parent = bodyRoot;
  // As on the road: turned, away from the origin.
  bodyRoot.position.set(40, 3, -20);
  bodyRoot.rotation.y = 1.1;
  const meshes = glb.meshes.filter((m) => !/wheel_a/.test(m.name));
  const bundle = { deformableParts: glbDeformableParts(meshes, bodyRoot), windshieldOverlay: { lastCrackLevel: 0, texture: { getContext: () => new Proxy({}, { get: () => () => ({}), set: () => true }), update: () => {} } } };
  const made = meshes.map((m) => m.getTotalVertices());
  /** All points, or only those the model came with. */
  const points = (authored = false) => {
    const toBody = bodyRoot.computeWorldMatrix(true).clone().invert();
    return meshes.flatMap((m: Mesh, mesh) => {
      const world = m.computeWorldMatrix(true).multiply(toBody), p = m.getVerticesData('position')!, out: Vector3[] = [];
      for (let i = 0; i < (authored ? made[mesh] * 3 : p.length); i += 3) out.push(Vector3.TransformCoordinatesFromFloatsToRef(p[i], p[i + 1], p[i + 2], world, new Vector3()));
      return out;
    });
  };
  return { meshes, points, dents: new VehicleDeformationSystem(bundle as never), dispose: () => { glb.dispose(); bodyRoot.dispose(); } };
}
/** How far forward the metal reaches at (x, y): what somebody in front of the vehicle sees. */
function front(car: ReturnType<typeof body>, x: number, y: number): number {
  const points = car.points();
  let offset = 0, best = -Infinity;
  for (const m of car.meshes) {
    const index = m.getIndices()!;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [points[offset + index[i]], points[offset + index[i + 1]], points[offset + index[i + 2]]];
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (Math.abs(area) < 1e-9) continue;
      const v = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / area, w = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / area;
      if (v >= 0 && w >= 0 && v + w <= 1) best = Math.max(best, a.z + v * (b.z - a.z) + w * (c.z - a.z));
    }
    offset += m.getTotalVertices();
  }
  return best;
}

const samples = ['truck', 'bus', 'tractor'].flatMap((category) => FLEET_CATALOG.filter((v) => v.category === category).filter((_, i) => i % 12 === 0));

describe('dents on the fleet models', () => {
  it.each(samples.map((v) => [v.id, v] as const))('%s is pushed in where it was hit, and is whole again after a repair', (_id, vehicle) => {
    const car = body(vehicle);
    const before = car.points();
    const nose = new Vector3(0.07, 1.1, 0);
    nose.z = front(car, nose.x, nose.y);
    const foremost = Math.max(...before.map((p) => p.z));
    // The contact direction arrives either way round; a dent always goes in.
    for (const facing of [-1, 1]) {
      car.dents.applyImpact(nose, { x: 0, y: 0, z: facing }, 120 + 2800 * 0.7);
      const after = car.points();
      const depth = nose.z - front(car, nose.x, nose.y);
      expect(Math.max(...after.map((p) => p.z)), 'nothing sticks out further').toBeLessThanOrEqual(foremost + 1e-3);
      expect(depth, 'depth').toBeGreaterThan(0.05);
      expect(depth, 'depth').toBeLessThan(0.35);
      expect(after.filter((p) => Vector3.Distance(p, nose) < 0.6).length, 'enough points to show a dent').toBeGreaterThan(20);
      car.points(true).forEach((p, i) => {
        if (Vector3.Distance(before[i], nose) > 1.9) expect(Vector3.Distance(p, before[i]), 'far from the hit').toBeLessThan(1e-3);
      });
      for (const m of car.meshes) {
        const p = m.getVerticesData('position')!, n = m.getVerticesData('normal')!, uv = m.getVerticesData('uv');
        expect(n.length).toBe(p.length);
        if (uv) expect(uv.length / 2).toBe(p.length / 3);
        expect(Math.max(...m.getIndices()!)).toBeLessThan(p.length / 3);
        expect([...p, ...n].every(Number.isFinite)).toBe(true);
      }
      car.dents.resetDeformation();
      const whole = car.points();
      expect(whole.length).toBe(before.length);
      expect(Math.max(...whole.map((p, i) => Vector3.Distance(p, before[i])))).toBeLessThan(1e-3);
    }
    car.dispose();
  });

  it('keeps its size when it is spawned without damage, dented and repaired', () => {
    // The garage draws its floor from these bounds; broken ones hung the page.
    const car = body(FLEET_CATALOG.find((v) => v.id === 'fleet-bus-01-alpine-coach')!);
    const longest = () => Math.max(...car.meshes.map((m) => { m.computeWorldMatrix(true); return m.getBoundingInfo().boundingBox.extendSizeWorld.length(); }));
    const size = longest();
    car.dents.replayHits([], 1);
    expect(longest()).toBeCloseTo(size, 3);
    car.dents.applyImpact({ x: 0, y: 1.2, z: 5.6 }, { x: 0, y: 0, z: -1 }, 2000);
    expect(Math.abs(longest() - size)).toBeLessThan(0.4);
    car.dents.resetDeformation();
    expect(longest()).toBeCloseTo(size, 2);
    car.dispose();
  });

  it('shows the same dents after loading a save', () => {
    const vehicle = FLEET_CATALOG.find((v) => v.id === 'fleet-bus-01-alpine-coach')!;
    const hits = [{ x: 0.8, y: 1.2, z: 5.6 }, { x: 1.2, y: 1.4, z: 2 }].map((localPos, i) => ({ localPos, localNormal: i ? { x: -1, y: 0, z: 0 } : { x: 0, y: 0, z: -1 }, impulse: 2000 }));
    const driven = body(vehicle), loaded = body(vehicle);
    for (const h of hits) driven.dents.applyImpact(h.localPos, h.localNormal, h.impulse);
    loaded.dents.replayHits(hits as never, 1);
    const a = driven.points(), b = loaded.points();
    expect(b.length).toBe(a.length);
    expect(Math.max(...a.map((p, i) => Vector3.Distance(p, b[i])))).toBeLessThan(1e-3);
    driven.dispose(); loaded.dispose();
  });
});
