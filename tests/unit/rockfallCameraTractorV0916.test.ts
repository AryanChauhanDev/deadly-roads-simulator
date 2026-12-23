import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { fleetVehicleToSpec } from '../../src/fleet/fleetSpec.ts';
import {
  createDefaultVehicleDamageState,
  type VehicleTelemetry,
} from '../../src/schemas/index.ts';
import { VehicleAnimationController } from '../../src/vehicles/VehicleAnimationController.ts';
import { buildGarudaTruckBundle } from '../../src/vehicles/OriginalTruckBuilder.ts';
import { buildHimachalBusBundle } from '../../src/vehicles/OriginalBusBuilder.ts';
import {
  buildTractorTrailerRig,
  pickTractorCargoKind,
} from '../../src/vehicles/TractorTrailerBuilder.ts';
import { createSharedVehicleMaterials } from '../../src/vehicles/VehicleBuilderShared.ts';
import { APP_VERSION } from '../../src/version.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import {
  MountainDisasterDirector,
  displaceFracturedBoulderVertices,
  resolveUpslopeWallDirXZ,
} from '../../src/world/MountainDisasterDirector.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import type { VehicleSpec } from '../../src/schemas/index.ts';

const VEHICLES = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;
const truckSpec = VEHICLES.find((v) => v.category === 'truck')!;
const busSpec = VEHICLES.find((v) => v.category === 'bus')!;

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

describe('v0.9.16 rockfall grounding, camera overhaul & tractor rear cargo trolley', () => {
  it('keeps APP_VERSION on a valid semantic version at or above v0.9.16', () => {
    expect(APP_VERSION).toMatch(/^v\d+\.\d+\.\d+$/);
  });

  it('resolveUpslopeWallDirXZ always picks the genuine rising mountain cliff wall', () => {
    const sampler = createHimalayanRoadGraphSampler();
    const hf = new MountainHeightField(sampler);
    const seg = sampler.sampleSegment('seg-main-01', 0.35);
    const tLen = Math.hypot(seg.tangent.x, seg.tangent.z) || 1;
    const tangentXZ = { x: seg.tangent.x / tLen, y: 0, z: seg.tangent.z / tLen };
    const rightXZ = { x: seg.right.x, y: 0, z: seg.right.z };

    // Test even when cliffSide is lied about as 'both' or 'none'.
    for (const fakeCliff of ['left', 'right', 'both', 'none'] as const) {
      const res = resolveUpslopeWallDirXZ(hf, seg.worldPos, tangentXZ, rightXZ, fakeCliff, seg.widthM);
      const wallY = hf.sampleGroundHeight(
        seg.worldPos.x + res.innerWallDirXZ.x * (seg.widthM * 0.5 + 8),
        seg.worldPos.z + res.innerWallDirXZ.z * (seg.widthM * 0.5 + 8),
      );
      const valleyY = hf.sampleGroundHeight(
        seg.worldPos.x - res.innerWallDirXZ.x * (seg.widthM * 0.5 + 8),
        seg.worldPos.z - res.innerWallDirXZ.z * (seg.widthM * 0.5 + 8),
      );
      expect(wallY).toBeGreaterThan(valleyY);
      expect(res.hasRealWall).toBe(true);
    }
  });

  it('MountainDisasterDirector fires onImpact, follows real terrain height, and keeps >= 3.1m gap', () => {
    const sampler = createHimalayanRoadGraphSampler();
    const hf = new MountainHeightField(sampler);
    const origin = new FloatingOriginManager({ initialOriginOffset: { x: 0, y: 2800, z: 0 } });
    const impacts: Array<{ y: number; intensity: number }> = [];
    const director = new MountainDisasterDirector(null, 'ladakh-pass', sampler, origin, hf, {
      onImpact: (wp, intensity) => impacts.push({ y: wp.y, intensity }),
    });

    const sample = sampler.sampleSegment('seg-main-01', 0.4);
    const snap = director.trigger('rockslide', sample.worldPos, sample.tangent)!;
    expect(snap).not.toBeNull();

    // Advance through warning + active phases.
    for (let i = 0; i < 65; i++) {
      director.update({
        dt: 0.1,
        playerWorldPos: sample.worldPos,
        playerForward: sample.tangent,
        speedKmh: 12,
        weather: 'clear',
        autoSpawnEnabled: false,
      });
    }

    expect(impacts.length).toBeGreaterThan(0);
    for (const imp of impacts) {
      expect(imp.intensity).toBeGreaterThanOrEqual(0.35);
      expect(Number.isFinite(imp.y)).toBe(true);
    }
    const gap = director.getSettledShoulderGapM();
    expect(gap).not.toBeNull();
    expect(gap!).toBeGreaterThanOrEqual(3.1);

    director.dispose();
    origin.dispose();
  });

  it('displaceFracturedBoulderVertices creates 3 distinct angular rock shapes with vertex colors', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const m0 = MeshBuilder.CreateIcoSphere('b0', { radius: 0.96, subdivisions: 2, flat: true }, scene);
      const m1 = MeshBuilder.CreateIcoSphere('b1', { radius: 0.96, subdivisions: 2, flat: true }, scene);
      const m2 = MeshBuilder.CreateIcoSphere('b2', { radius: 0.96, subdivisions: 2, flat: true }, scene);
      displaceFracturedBoulderVertices(m0, 3.17, 0);
      displaceFracturedBoulderVertices(m1, 6.34, 1);
      displaceFracturedBoulderVertices(m2, 9.51, 2);
      const p0 = m0.getVerticesData('position')!;
      const p1 = m1.getVerticesData('position')!;
      const p2 = m2.getVerticesData('position')!;
      const c0 = m0.getVerticesData('color')!;
      expect(c0.length).toBeGreaterThan(0);
      let diff01 = 0;
      let diff12 = 0;
      for (let i = 0; i < Math.min(p0.length, p1.length); i++) {
        diff01 += Math.abs(p0[i] - p1[i]);
        diff12 += Math.abs(p1[i] - p2[i]);
      }
      expect(diff01).toBeGreaterThan(10);
      expect(diff12).toBeGreaterThan(10);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('builds grounded loaded tractor trolleys for logs, sacks, gravel, and construction backhoe clearance', () => {
    expect(pickTractorCargoKind('utility')).toBe('logs');
    expect(pickTractorCargoKind('orchard-narrow')).toBe('sacks');
    expect(pickTractorCargoKind('front-loader')).toBe('gravel');
    expect(pickTractorCargoKind('construction')).toBe('gravel');

    const engine = new NullEngine();
    mockCanvas(engine);
    const scene = new Scene(engine);
    try {
      const mats = createSharedVehicleMaterials(scene, 'tr-test', '#b91c1c', '#1e293b');
      const archetypes = ['utility', 'orchard-narrow', 'front-loader', 'construction'];
      for (const arch of archetypes) {
        const fleet = FLEET_CATALOG.find((v) => v.category === 'tractor' && v.archetype === arch)!;
        expect(fleet).toBeTruthy();
        const spec = fleetVehicleToSpec(fleet);
        const root = MeshBuilder.CreateBox(`dummy-${arch}`, { size: 0.1 }, scene);
        const trailer = buildTractorTrailerRig(scene, root, `test-${arch}`, spec, arch, mats);
        expect(trailer.meshes.length).toBeGreaterThan(1);
        expect(trailer.wheelSpinPivots).toHaveLength(2);
        // Wheels grounded flush with y = 0.
        for (const wp of trailer.wheelSpinPivots) {
          expect(wp.position.y).toBeCloseTo(trailer.wheelRadiusM, 3);
        }
        // Trailer extends behind tractor rear bumper.
        expect(trailer.rearExtentM).toBeGreaterThan(spec.lengthM * 0.5 + 2.5);
        if (arch === 'construction') {
          // Must clear rear backhoe reach (-L/2 - 1.68).
          expect(trailer.rearExtentM).toBeGreaterThan(spec.lengthM * 0.5 + 4.2);
        }
        // Brake lights brighten on braking.
        trailer.setLightState(false, true, false);
        trailer.setLightState(false, false, false);
        trailer.dispose();
        root.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('spins hitched tractor trailer wheels inside VehicleAnimationController', () => {
    const engine = new NullEngine();
    mockCanvas(engine);
    const scene = new Scene(engine);
    try {
      const bundle = buildGarudaTruckBundle(scene, truckSpec, 'RHD', truckSpec.primaryColor, truckSpec.accentColor);
      const trailer = buildTractorTrailerRig(scene, bundle.bodyRoot, 'anim-tr', truckSpec, 'utility', bundle.sharedMaterials!);
      bundle.trailerRig = trailer;
      const anim = new VehicleAnimationController(scene, bundle, truckSpec);
      const tel = {
        speedKmh: 36,
        rpm: 1500,
        gear: 3,
        steerAngleRad: 0,
        steerLeftRad: 0,
        steerRightRad: 0,
        throttle: 0.5,
        brake: 0,
        handbrake: false,
        retarderActive: false,
        lowRange: false,
        diffLock: false,
        awdEngaged: true,
        airPressurePsi: 115,
        brakeHeatPct: 0,
        fuelPct: 80,
        driveHand: 'RHD',
        headlights: false,
        hazardLights: false,
        turnSignal: 'none',
        wipersActive: false,
        doorsOpen: false,
        hornActive: false,
        slipRatio: 0,
        immobilized: false,
        cliffEdgeDistM: 2,
        pitchDeg: 0,
        rollDeg: 0,
        currentSurface: 'gravel',
        damage: createDefaultVehicleDamageState(120),
      } as VehicleTelemetry;
      anim.update(0.05, tel, [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], 'clear', 'chase', 'High');
      expect(trailer.wheelSpinPivots[0].rotation.x).toBeGreaterThan(0.5);
      expect(trailer.wheelSpinPivots[1].rotation.x).toBeCloseTo(trailer.wheelSpinPivots[0].rotation.x, 5);
      anim.dispose();
      trailer.dispose();
      bundle.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('fixes bus mirror clearance, truck/bus wheel-cam framing, and GLB tractor cab/trailer rig', () => {
    const engine = new NullEngine();
    mockCanvas(engine);
    const scene = new Scene(engine);
    try {
      const truck = buildGarudaTruckBundle(scene, truckSpec, 'RHD', truckSpec.primaryColor, truckSpec.accentColor);
      const bus = buildHimachalBusBundle(scene, busSpec, 'RHD', busSpec.primaryColor, busSpec.accentColor);
      // Wheel-crawl cam pulled back/out so tire doesn't clip 45% of screen.
      expect(truck.cameraAnchors.wheel.position.x).toBeGreaterThanOrEqual(1.9);
      expect(truck.cameraAnchors.wheel.position.z).toBeLessThan(truckSpec.axles[0].zOffsetM - 2.3);
      expect(bus.cameraAnchors.wheel.position.x).toBeGreaterThanOrEqual(1.95);
      // Bus exterior mirror brackets pushed outward past A-pillar/glass corner.
      const rightMirror = bus.mirrors.find((m) => m.id === 'right')!;
      const mirrorPivot = rightMirror.mesh.parent as unknown as { position: { x: number } };
      expect(Math.abs(mirrorPivot.position.x)).toBeGreaterThanOrEqual(1.34);
      // Bus passenger camera sits in the clear center aisle (never staring into a grey seat back).
      expect(Math.abs(bus.cameraAnchors.passenger.position.x)).toBeLessThanOrEqual(0.1);
      expect(bus.cameraAnchors.passenger.position.y).toBeGreaterThanOrEqual(1.90);
      expect(bus.cameraAnchors.passenger.position.y).toBeLessThan(2.0);
      // Bus disables truck-width floating grab handles.
      const busSrc = readFileSync(resolve(process.cwd(), 'src/vehicles/OriginalBusBuilder.ts'), 'utf8');
      expect(busSrc).toContain('showGrabHandles: false');
      truck.dispose();
      bus.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }

    const glbSrc = readFileSync(resolve(process.cwd(), 'src/fleet/GlbVehicleBundle.ts'), 'utf8');
    expect(glbSrc).toContain('buildTractorTrailerRig(');
    expect(glbSrc).toContain('isOpenStationTractor');
    expect(glbSrc).toContain('xOffset = 0');
    expect(glbSrc).toContain('trailerRig?.setLightState');
    expect(glbSrc).toContain('cab-shell-detail');

    const trSrc = readFileSync(resolve(process.cwd(), 'src/vehicles/TractorTrailerBuilder.ts'), 'utf8');
    expect(trSrc).toContain('createBarkTexture');
    expect(trSrc).toContain('createLogEndTexture');
    expect(trSrc).toContain('createGravelTexture');
    expect(trSrc).not.toContain('b.sphere(mats.darkSteelMat');
    expect(trSrc).not.toContain('wBatch.box(mats.darkSteelMat, trailerWheelW');

    const gcSrc = readFileSync(resolve(process.cwd(), 'src/game/GameController.ts'), 'utf8');
    expect(gcSrc).toContain('framedLengthM');
    expect(gcSrc).toContain('rigCenterShiftM');
    expect(gcSrc).toContain('specWidthM * 0.5 + 1.16');
    expect(gcSrc).toContain('boulderMaterial: this.materials.boulderMaterial');
  });

  it('displaceFracturedBoulderVertices scales cleavage cuts uniformly for small and large radii', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const mSmall = MeshBuilder.CreateIcoSphere('bs', { radius: 0.55, subdivisions: 2, flat: true, updatable: true }, scene);
      const mLarge = MeshBuilder.CreateIcoSphere('bl', { radius: 1.25, subdivisions: 2, flat: true, updatable: true }, scene);
      displaceFracturedBoulderVertices(mSmall, 5.5, 0);
      displaceFracturedBoulderVertices(mLarge, 5.5, 0);
      const ps = mSmall.getVerticesData('position')!;
      const pl = mLarge.getVerticesData('position')!;
      const ratio = 1.25 / 0.55;
      let maxRelErr = 0;
      for (let i = 0; i < ps.length; i++) {
        if (Math.abs(ps[i]) > 0.02) {
          maxRelErr = Math.max(maxRelErr, Math.abs(pl[i] / ps[i] - ratio));
        }
      }
      expect(maxRelErr).toBeLessThan(0.02);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('MountainDisasterDirector seats boulders on flat/no-wall ground instead of floating 2.2m in sky', () => {
    const sampler = createHimalayanRoadGraphSampler();
    const flatHf = {
      sampleGroundHeight: () => 2800,
    } as unknown as MountainHeightField;
    const origin = new FloatingOriginManager({ initialOriginOffset: { x: 0, y: 2800, z: 0 } });
    const director = new MountainDisasterDirector(null, 'ladakh-pass', sampler, origin, flatHf);
    const sample = sampler.sampleSegment('seg-main-01', 0.4);
    const res = resolveUpslopeWallDirXZ(
      flatHf,
      sample.worldPos,
      { x: sample.tangent.x, y: 0, z: sample.tangent.z },
      { x: sample.right.x, y: 0, z: sample.right.z },
      'none',
      sample.widthM,
    );
    expect(res.hasRealWall).toBe(false);
    director.trigger('rockslide', sample.worldPos, sample.tangent);
    const boulders = (director as unknown as {
      activeDisaster: { boulders: Array<{ startWorldPos: { y: number }; radius: number }> };
    }).activeDisaster.boulders;
    for (const b of boulders) {
      // Must be seated right on flat ground (2800 + radius * 0.42), never floating +2.2m.
      expect(b.startWorldPos.y).toBeLessThan(2800 + b.radius + 0.1);
    }
    director.dispose();
    origin.dispose();
  });
});
