import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import vehicles from '../../src/schemas/data/vehicles.json';
import type { VehicleSpec } from '../../src/schemas/index.ts';
import { buildGarudaTruckBundle } from '../../src/vehicles/OriginalTruckBuilder.ts';
import { buildHimachalBusBundle } from '../../src/vehicles/OriginalBusBuilder.ts';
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

describe('v0.9.10 pro camera rig anchors', () => {
  it('tracks APP_VERSION at v0.9.10+', () => {
    expect(APP_VERSION).toMatch(/^v0\.9\.([1-9]\d+)$/);
  });

  it('truck anchors: centered elevated chase, proud hood, forward wheel crawl', () => {
    const spec = (vehicles.vehicles as VehicleSpec[]).find((v) => v.category === 'truck');
    expect(spec).toBeTruthy();
    const engine = new NullEngine();
    mockCanvas(engine);
    const scene = new Scene(engine);
    try {
      const bundle = buildGarudaTruckBundle(scene, spec!, 'RHD', spec!.primaryColor, spec!.accentColor);
      const { cameraAnchors: a, cameraLookTargets: l } = bundle;
      // Centered chase clearing the roof (no crooked +0.55/+1.25 offset).
      expect(a.chase.position.x).toBe(0);
      expect(a.chase.position.y).toBeGreaterThan(3.5);
      expect(a.chase.position.z).toBeLessThan(-8.5);
      expect(l.chase.position.z).toBeGreaterThan(5.0);
      // Hood clears wipers and looks cleanly down the mountain shelf.
      expect(a.hood.position.x).toBe(0);
      expect(a.hood.position.z).toBeGreaterThanOrEqual(2.7);
      expect(l.hood.position.z).toBeGreaterThan(15);
      // Wheel crawl hugs front fender and aims forward down the road edge.
      expect(l.wheel.position.z).toBeGreaterThan(a.wheel.position.z + 6);
      // Orbit sits elevated behind-right rather than clipping low.
      expect(a.orbit.position.y).toBeGreaterThan(4.0);
      bundle.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('bus anchors: centered chase, clear flat-nose hood, aisle passenger view, forward wheel crawl', () => {
    const spec = (vehicles.vehicles as VehicleSpec[]).find((v) => v.category === 'bus');
    expect(spec).toBeTruthy();
    const engine = new NullEngine();
    mockCanvas(engine);
    const scene = new Scene(engine);
    try {
      const bundle = buildHimachalBusBundle(scene, spec!, 'RHD', spec!.primaryColor, spec!.accentColor);
      const { cameraAnchors: a, cameraLookTargets: l } = bundle;
      expect(a.chase.position.x).toBe(0);
      expect(a.chase.position.y).toBeGreaterThan(4.0);
      expect(a.chase.position.z).toBeLessThan(-11.0);
      expect(l.chase.position.z).toBeGreaterThan(6.0);
      // Flat-nose bus hood sits proud of windshield/front plane.
      expect(a.hood.position.z).toBeGreaterThanOrEqual(5.18);
      expect(a.hood.position.y).toBeLessThan(1.7);
      expect(l.hood.position.z).toBeGreaterThan(18);
      // Passenger camera sits inside the aisle looking forward through windshield.
      expect(a.passenger.position.y).toBeLessThan(2.0);
      expect(l.passenger.position.z).toBeGreaterThan(8.0);
      // Wheel crawl aims forward down the road edge.
      expect(l.wheel.position.z).toBeGreaterThan(a.wheel.position.z + 6);
      bundle.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('GLB fleet bundle puts hood outside front face, centers chase, aims wheel forward', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/fleet/GlbVehicleBundle.ts'),
      'utf8',
    );
    expect(src).toContain('spec.lengthM / 2 + 0.16');
    expect(src).toContain('frontWheelZ + 7.5');
    expect(src).toContain('driver.baseZ + 11.5');
    expect(src).toMatch(/donor\.cameraAnchors\.chase\.position\.set\(\s*0,\s*spec\.heightM \+ 0\.85,\s*-spec\.lengthM \* 1\.22/);
  });

  it('GameController removes world auto-spin in orbit and exposes setCameraMode with pointer drag', () => {
    const gc = readFileSync(
      resolve(process.cwd(), 'src/game/GameController.ts'),
      'utf8',
    );
    expect(gc).toContain('public setCameraMode(mode: CameraMode): void');
    expect(gc).toContain('private attachCameraPointerControls(): void');
    expect(gc).toContain('private clampAboveTerrain(');
    expect(gc).not.toContain('this.orbitYaw += safeDt * 0.24');
  });
});
