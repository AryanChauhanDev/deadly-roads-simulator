import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import { FLEET_CATALOG, type FleetVehicle } from '../../src/fleet/catalog.ts';
import { fleetVehicleToSpec } from '../../src/fleet/fleetSpec.ts';
import { instantiateGlb, parseGlbBuffer } from '../../src/fleet/GlbVehicleLoader.ts';
import { buildGarudaTruckBundle } from '../../src/vehicles/OriginalTruckBuilder.ts';
import { buildHimachalBusBundle } from '../../src/vehicles/OriginalBusBuilder.ts';
import type { Vec3, VehicleSpec } from '../../src/schemas/index.ts';
import { collectTriangles, computeSockets, snapSocketsToBody, SOCKET_IDS } from '../../src/upgrades/sockets.ts';

const ORIGINALS = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;

function newScene(): Scene {
  const engine = new NullEngine();
  vi.spyOn(engine, 'createTexture').mockReturnValue(null as never);
  // The dashboards draw on canvases, which jsdom does not have.
  vi.spyOn(engine, 'createCanvas').mockImplementation((width, height) => {
    const ctx = new Proxy({}, {
      get: (_t, prop) => {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => ({ addColorStop: () => {} });
        if (prop === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
        if (prop === 'measureText') return () => ({ width: 10 });
        return () => {};
      },
      set: () => true,
    });
    return { width, height, toDataURL: () => '', getContext: () => ctx } as never;
  });
  return new Scene(engine);
}

/** The body the player sees, without wheels. */
function fleetBody(v: FleetVehicle): Float32Array {
  const scene = newScene();
  const file = readFileSync(resolve(process.cwd(), 'public', v.modelPath));
  const parsed = parseGlbBuffer(v.modelPath, new Uint8Array(file).buffer);
  for (const m of parsed.json.materials ?? []) {
    delete m.normalTexture;
    delete m.pbrMetallicRoughness?.baseColorTexture;
    delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
  }
  const glb = instantiateGlb(scene, parsed, v.id);
  const body = glb.meshes.filter((m) => (m.metadata as { gltfNodeName: string }).gltfNodeName === 'body');
  const triangles = collectTriangles(body, new TransformNode('frame', scene));
  scene.dispose();
  return triangles;
}

function originalBody(spec: VehicleSpec): Float32Array {
  const scene = newScene();
  const build = spec.category === 'bus' ? buildHimachalBusBundle : buildGarudaTruckBundle;
  const bundle = build(scene, spec, 'RHD', spec.primaryColor, spec.accentColor);
  const wheels = new Set<AbstractMesh>(bundle.wheels.flatMap((w) => w.wheelMeshes));
  const triangles = collectTriangles(
    bundle.allMeshes.filter((m) => m.isVisible && !wheels.has(m)), bundle.bodyRoot,
  );
  scene.dispose();
  return triangles;
}

/** Shortest distance from a point to the body surface, checked apart from the code under test. */
function distanceToBody(p: Vec3, t: Float32Array): number {
  let best = Infinity;
  const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const point = [p.x, p.y, p.z];
  for (let i = 0; i < t.length; i += 9) {
    const a = [t[i], t[i + 1], t[i + 2]];
    if (Math.abs(a[0] - p.x) > 12) continue;
    const ab = sub([t[i + 3], t[i + 4], t[i + 5]], a);
    const ac = sub([t[i + 6], t[i + 7], t[i + 8]], a);
    const ap = sub(point, a);
    const d00 = dot(ab, ab), d01 = dot(ab, ac), d11 = dot(ac, ac), d20 = dot(ap, ab), d21 = dot(ap, ac);
    const den = d00 * d11 - d01 * d01;
    if (den < 1e-12) continue;
    const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
    if (v < -1e-3 || w < -1e-3 || v + w > 1.001) continue;
    best = Math.min(best, Math.hypot(...ap.map((c, k) => c - v * ab[k] - w * ac[k])));
  }
  return best;
}

// One of every body style: 30 fleet models of all three categories, and both hand-made vehicles.
const CASES: [string, VehicleSpec, () => Float32Array][] = [
  ...ORIGINALS.map((s): [string, VehicleSpec, () => Float32Array] => [s.id, s, () => originalBody(s)]),
  ...FLEET_CATALOG.filter((v, i) => FLEET_CATALOG.findIndex((o) => o.category === v.category && o.archetype === v.archetype) === i)
    .map((v): [string, VehicleSpec, () => Float32Array] => [v.id, fleetVehicleToSpec(v), () => fleetBody(v)]),
];

describe('attachment sockets', () => {
  it('covers every body style of all three categories', () => {
    expect(CASES.length).toBe(32);
    expect(new Set(CASES.map(([, s]) => s.category))).toEqual(new Set(['truck', 'bus', 'tractor']));
  });

  it.each(CASES)('%s: every socket sits on the drawn body, facing out', (_id, spec, body) => {
    const triangles = body();
    const sockets = snapSocketsToBody(spec, triangles);
    expect(sockets.map((s) => s.id)).toEqual([...SOCKET_IDS]);
    const estimates = computeSockets(spec);
    sockets.forEach((s, i) => {
      expect(s.onBody, `${s.id} found on the body`).toBe(true);
      expect(distanceToBody(s.position, triangles), `${s.id} gap to the body`).toBeLessThan(0.01);
      const e = estimates[i].position;
      const off = Math.hypot(s.position.x - e.x, s.position.y - e.y, s.position.z - e.z);
      // The largest gap is the backhoe of a construction tractor, 1.6 m behind the declared length.
      expect(off, `${s.id} against the estimate from the spec`).toBeLessThan(1.8);
    });
    const at = Object.fromEntries(sockets.map((s) => [s.id, s.position]));
    expect(at.roof.y).toBeGreaterThan(spec.heightM * 0.68);
    expect(at['front-bumper'].z).toBeGreaterThan(spec.axles[0].zOffsetM);
    expect(at['frame-rear'].z).toBeLessThan(spec.axles.at(-1)!.zOffsetM);
    // The flank of a narrow tractor is its bonnet, only 0.3 m wide.
    expect(at['side-left'].x).toBeLessThan(-0.1);
    expect(at['side-right'].x).toBeCloseTo(-at['side-left'].x, 0);
  });

  it('says so when the body has nothing to mount on, instead of leaving a part in the air', () => {
    const sockets = snapSocketsToBody(ORIGINALS[0], new Float32Array(0));
    expect(sockets.every((s) => !s.onBody)).toBe(true);
  });
});
