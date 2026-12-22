import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Scene } from '@babylonjs/core/scene';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import vehicles from '../../src/schemas/data/vehicles.json';
import type { VehicleSpec } from '../../src/schemas/index.ts';
import { buildGarudaTruckBundle } from '../../src/vehicles/OriginalTruckBuilder.ts';
import { buildHimachalBusBundle } from '../../src/vehicles/OriginalBusBuilder.ts';
import { SkyAndDayNightSystem } from '../../src/world/SkyAndDayNightSystem.ts';
import { APP_VERSION } from '../../src/version.ts';

function mockCanvas(engine: NullEngine): void {
  vi.spyOn(engine, 'createCanvas').mockImplementation((width, height) => {
    const gradient = { addColorStop: () => {} };
    const ctx: Record<string, unknown> = new Proxy({}, {
      get: (_t, prop) => {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradient;
        if (prop === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
          width: w,
          height: h,
        });
        if (prop === 'measureText') return () => ({ width: 10 });
        if (prop === 'canvas') return { width, height };
        return () => {};
      },
      set: () => true,
    });
    return { width, height, toDataURL: () => '', getContext: () => ctx } as unknown as ReturnType<typeof engine.createCanvas>;
  });
}

describe('v0.9.11 driving-seat outward view overhaul', () => {
  it('bumps APP_VERSION to v0.9.11', () => {
    expect(APP_VERSION).toMatch(/^v0\.9\.(1[1-9]|[2-9]\d)$/);
  });

  it('truck cab glass swaps to ultra-clear interiorGlassMat in cab and restores glassMat outside', () => {
    const spec = (vehicles.vehicles as VehicleSpec[]).find((v) => v.category === 'truck')!;
    const engine = new NullEngine();
    mockCanvas(engine);
    const scene = new Scene(engine);
    try {
      const bundle = buildGarudaTruckBundle(scene, spec, 'RHD', spec.primaryColor, spec.accentColor);
      const glassMeshes = bundle.allMeshes.filter((m) => m.name.includes('cab-glass'));
      expect(glassMeshes.length).toBeGreaterThan(0);

      bundle.setCameraMode('cab');
      for (const gm of glassMeshes) {
        const mat = gm.material as PBRMaterial;
        expect(mat.name).toContain('interior-glass');
        expect(mat.alpha).toBeLessThanOrEqual(0.06);
      }

      bundle.setCameraMode('passenger');
      for (const gm of glassMeshes) {
        expect((gm.material as PBRMaterial).alpha).toBeLessThanOrEqual(0.06);
      }

      bundle.setCameraMode('chase');
      for (const gm of glassMeshes) {
        const mat = gm.material as PBRMaterial;
        expect(mat.name).not.toContain('interior-glass');
        expect(mat.alpha).toBeGreaterThanOrEqual(0.35);
      }

      // Snorkel relocated behind front sightline (rear-cab corner z < 1.3)
      const snorkel = bundle.allMeshes.find((m) => m.name.includes('snorkel-pipe'));
      expect(snorkel).toBeTruthy();
      expect(snorkel!.position.z).toBeLessThan(1.3);

      // Front corner bumper width-guide poles added
      const truckSrc = readFileSync(
        resolve(process.cwd(), 'src/vehicles/OriginalTruckBuilder.ts'),
        'utf8',
      );
      expect(truckSrc).toContain('side * 1.13, 1.86, 3.98');
      bundle.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('bus cab glass swaps cleanly and mid-cockpit 4.38 pillar is removed', () => {
    const spec = (vehicles.vehicles as VehicleSpec[]).find((v) => v.category === 'bus')!;
    const engine = new NullEngine();
    mockCanvas(engine);
    const scene = new Scene(engine);
    try {
      const bundle = buildHimachalBusBundle(scene, spec, 'RHD', spec.primaryColor, spec.accentColor);
      const glassMeshes = bundle.allMeshes.filter((m) => m.name.includes('cab-glass'));
      expect(glassMeshes.length).toBeGreaterThan(0);

      bundle.setCameraMode('cab');
      for (const gm of glassMeshes) {
        expect((gm.material as PBRMaterial).alpha).toBeLessThanOrEqual(0.06);
      }

      bundle.setCameraMode('chase');
      for (const gm of glassMeshes) {
        expect((gm.material as PBRMaterial).alpha).toBeGreaterThanOrEqual(0.35);
      }

      const busSrc = readFileSync(
        resolve(process.cwd(), 'src/vehicles/OriginalBusBuilder.ts'),
        'utf8',
      );
      expect(busSrc).not.toMatch(/pillarZs\s*=\s*\[[^\]]*4\.38/);
      bundle.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('SkyAndDayNightSystem populates 3D vertex normals on distant-ridge-0 and distant-ridge-1', () => {
    const engine = new NullEngine();
    mockCanvas(engine);
    // NullEngine omits WebGL context; stub raw cube texture creation for headless test.
    vi.spyOn(engine, 'createRawCubeTexture').mockImplementation(
      () => ({
        isReady: true,
        isCube: true,
        references: 1,
        incrementReferences: () => {},
        decrementReferences: () => {},
        dispose: () => {},
      }) as unknown as ReturnType<NullEngine['createRawCubeTexture']>,
    );
    const scene = new Scene(engine);
    try {
      const sky = new SkyAndDayNightSystem(scene, 'Medium');
      for (const name of ['distant-ridge-0', 'distant-ridge-1']) {
        const mesh = scene.getMeshByName(name);
        expect(mesh, `${name} should exist`).toBeTruthy();
        const normals = mesh!.getVerticesData('normal');
        expect(normals, `${name} should have vertex normals`).toBeTruthy();
        expect(normals!.length).toBeGreaterThan(1000);
        // Check non-zero normal vectors exist
        let nonZero = 0;
        for (let i = 0; i < normals!.length; i += 3) {
          if (Math.hypot(normals![i], normals![i + 1], normals![i + 2]) > 0.5) nonZero++;
        }
        expect(nonZero).toBeGreaterThan(300);
      }
      sky.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
