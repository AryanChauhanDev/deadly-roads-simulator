import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FLEET_CATALOG, type FleetVehicle } from '../../src/fleet/catalog.ts';
import { instantiateGlb, parseGlbBuffer, type GlbInstance } from '../../src/fleet/GlbVehicleLoader.ts';

type Tri = [Vector3, Vector3, Vector3];

function triangles(mesh: Mesh): Tri[] {
  mesh.computeWorldMatrix(true);
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const idx = mesh.getIndices()!;
  const world = mesh.getWorldMatrix();
  const at = (i: number) =>
    Vector3.TransformCoordinates(new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), world);
  const out: Tri[] = [];
  for (let i = 0; i < idx.length; i += 3) out.push([at(idx[i]), at(idx[i + 1]), at(idx[i + 2])]);
  return out;
}

/** Points spread over a triangle no more than ~8 cm apart. */
function* samples([a, b, c]: Tri): Generator<Vector3> {
  const n = Math.max(1, Math.ceil(Math.max(b.subtract(a).length(), c.subtract(a).length(), c.subtract(b).length()) / 0.08));
  const ab = b.subtract(a);
  const ac = c.subtract(a);
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n - i; j++) yield a.add(ab.scale(i / n)).add(ac.scale(j / n));
  }
}

const parts = (glb: GlbInstance, node: string) =>
  glb.meshes.filter((m) => (m.metadata as { gltfNodeName: string }).gltfNodeName === node);
const materialOf = (m: Mesh) => (m.metadata as { gltfMaterialName: string }).gltfMaterialName;

describe.each(FLEET_CATALOG.map((v) => [v.id, v] as const))('%s model', (_id, v: FleetVehicle) => {
  let engine: NullEngine;
  let scene: Scene;
  let glb: GlbInstance;

  beforeAll(() => {
    engine = new NullEngine();
    vi.spyOn(engine, 'createTexture').mockReturnValue(null as never);
    scene = new Scene(engine);
    const file = readFileSync(resolve(process.cwd(), 'public', v.modelPath));
    const parsed = parseGlbBuffer(v.modelPath, new Uint8Array(file).buffer);
    for (const m of parsed.json.materials ?? []) {
      delete m.normalTexture;
      delete m.pbrMetallicRoughness?.baseColorTexture;
      delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
    }
    glb = instantiateGlb(scene, parsed, v.id);
  });
  afterAll(() => {
    scene.dispose();
    engine.dispose();
  });

  it('keeps bodywork out of the space every wheel turns in', () => {
    const body = parts(glb, 'body').flatMap((m) => triangles(m).map((t) => [materialOf(m), t] as const));
    const hits: string[] = [];
    v.axles.forEach((axle, i) => {
      for (const side of [-1, 1]) {
        const tyre = parts(glb, `wheel_a${i}_${side < 0 ? 'L' : 'R'}`)
          .filter((m) => materialOf(m) === 'tyre')
          .flatMap(triangles)
          .flat();
        const x0 = Math.min(...tyre.map((p) => p.x)) + 0.02;
        const x1 = Math.max(...tyre.map((p) => p.x)) - 0.02;
        const r = axle.wheelRadiusM;
        const inside = new Set<string>();
        for (const [mat, tri] of body) {
          for (const p of samples(tri)) {
            const d = Math.hypot(p.y - r, p.z - axle.zOffsetM);
            // Axles and hubs legitimately pass through the middle.
            if (p.x > x0 && p.x < x1 && d < r * 0.97 && d > r * 0.56) {
              inside.add(mat);
              break;
            }
          }
        }
        if (inside.size) hits.push(`axle ${i} ${side < 0 ? 'L' : 'R'}: ${[...inside].join(', ')}`);
      }
    });
    expect(hits).toEqual([]);
  });

  it('leans the windshield back, not forward', () => {
    let best: Tri | null = null;
    let bestArea = 0;
    for (const mesh of parts(glb, 'body').filter((m) => materialOf(m) === 'glass')) {
      for (const t of triangles(mesh)) {
        const n = Vector3.Cross(t[1].subtract(t[0]), t[2].subtract(t[0]));
        const area = n.length() / 2;
        // the front half only, so a rear window can never stand in for it
        const frontFacing = Math.abs(n.z) > n.length() * 0.6 && t[0].z + t[1].z + t[2].z > 0;
        if (frontFacing && area > bestArea) {
          best = t;
          bestArea = area;
        }
      }
    }
    if (!best && v.category === 'tractor') return; // open stations have none
    expect(best).not.toBeNull();
    const byHeight = [...best!].sort((a, b) => a.y - b.y);
    expect(byHeight[2].z).toBeLessThan(byHeight[0].z - 0.01);
  });

  it('marks each wheel so its rotation can be seen', () => {
    v.axles.forEach((_a, i) => ['L', 'R'].forEach((s) =>
      expect(parts(glb, `wheel_a${i}_${s}`).map(materialOf)).toContain('white')));
  });

  // Curtains are bus interior trim; other categories have none to check.
  if (v.category === 'bus') it('hangs curtains and cloth behind the glass', () => {
    const maxX = (name: string) => Math.max(0, ...parts(glb, 'body').filter((m) => materialOf(m) === name)
      .flatMap(triangles).filter((t) => {
        const y = (t[0].y + t[1].y + t[2].y) / 3; // below the roof rack, above the floor
        return name === 'glass' || (y > 1.5 && y < v.heightM - 0.9);
      }).flat().map((p) => Math.abs(p.x)));
    expect(maxX('tarp')).toBeLessThan(maxX('glass'));
    expect(maxX('interior')).toBeLessThan(maxX('glass'));
  });

  it('keeps tyres inside the declared overall width', () => {
    const xs = v.axles.flatMap((_a, i) => ['L', 'R'].flatMap((s) =>
      parts(glb, `wheel_a${i}_${s}`).filter((m) => materialOf(m) === 'tyre').flatMap(triangles).flat().map((p) => Math.abs(p.x))));
    expect(Math.max(...xs)).toBeLessThanOrEqual(v.widthM / 2 + 0.03);
  });
});
