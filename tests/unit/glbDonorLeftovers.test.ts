import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { getVehicleSpecById } from '../../src/game/GameController.ts';
import { buildGlbVehicleBundle } from '../../src/fleet/GlbVehicleBundle.ts';

function mockCanvas(engine: NullEngine): void {
  vi.spyOn(engine, 'createCanvas').mockImplementation((width, height) => {
    const gradient = { addColorStop: () => {} };
    const ctx: Record<string, unknown> = new Proxy({}, {
      get: (_t, prop) => {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradient;
        if (prop === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
        if (prop === 'measureText') return () => ({ width: 10 });
        if (prop === 'canvas') return { width, height };
        return () => {};
      },
      set: () => true,
    });
    return { width, height, toDataURL: () => '', getContext: () => ctx } as unknown as ReturnType<typeof engine.createCanvas>;
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('fleet model over its procedural donor', () => {
  it.each(['fleet-truck-20-flatbed', FLEET_CATALOG.find((v) => v.category === 'bus')!.id])(
    '%s shows none of the donor mud panels',
    async (id) => {
      const fleet = FLEET_CATALOG.find((v) => v.id === id)!;
      const file = readFileSync(resolve(process.cwd(), 'public', fleet.modelPath));
      vi.stubGlobal('fetch', async () => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array(file).buffer,
      }));
      const engine = new NullEngine();
      mockCanvas(engine);
      const scene = new Scene(engine);
      try {
        const bundle = await buildGlbVehicleBundle(scene, getVehicleSpecById(id), fleet, 'RHD', '#374151', '#111827');
        const mud = bundle.chassisRoot.getChildMeshes().filter((m) => m.name.includes('-mud-'));
        expect(mud.length).toBeGreaterThan(0);
        expect(mud.filter((m) => m.isVisible).map((m) => m.name)).toEqual([]);
        // The springs sag under the body's weight; the model is drawn at its
        // authored ride height, so tyres stay where the arches were cut.
        let body = bundle.allMeshes.find((m) => m.name.includes('-body-paint'))! as unknown as TransformNode;
        while (body.parent !== bundle.bodyRoot) body = body.parent as TransformNode;
        const axles = getVehicleSpecById(id).axles;
        const sagM = axles.reduce((s, a) => s + a.suspensionRestLengthM, 0) / axles.length * 0.35;
        expect(body.position.y).toBeCloseTo(sagM, 3);
        bundle.dispose();
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );
});
