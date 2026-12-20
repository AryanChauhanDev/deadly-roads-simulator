import { describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Light } from '@babylonjs/core/Lights/light';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import {
  createDefaultVehicleDamageState,
  type VehicleSpec,
  type VehicleTelemetry,
} from '../../src/schemas/index.ts';
import {
  VehicleAnimationController,
  buildGarudaTruckBundle,
  buildHimachalBusBundle,
} from '../../src/vehicles/index.ts';
import {
  computeBoostBar,
  computeCoolantTempC,
  gearShifterAngles,
  getExtendedCockpit,
  getExtendedDashboard,
  telltaleStateKey,
} from '../../src/vehicles/dashboardInstruments.ts';

const VEHICLES = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;
const GARUDA_TRUCK_SPEC = VEHICLES.find((v) => v.id === 'garuda-k650')!;
const HIMACHAL_BUS_SPEC = VEHICLES.find((v) => v.id === 'himachal-sherpa-420')!;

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

function withNullScene(fn: (scene: Scene) => void): void {
  const engine = new NullEngine();
  mockCanvas(engine);
  const scene = new Scene(engine);
  try {
    fn(scene);
  } finally {
    scene.dispose();
    engine.dispose();
  }
}

function makeTelemetry(overrides: Partial<VehicleTelemetry> = {}): VehicleTelemetry {
  return {
    speedKmh: 28,
    rpm: 1750,
    gear: 3,
    steerAngleRad: 0.12,
    steerLeftRad: 0.13,
    steerRightRad: 0.11,
    throttle: 0.72,
    brake: 0,
    handbrake: false,
    retarderActive: false,
    lowRange: false,
    diffLock: false,
    awdEngaged: true,
    airPressurePsi: 112,
    brakeHeatPct: 18,
    fuelPct: 76,
    engineTempC: 88,
    cargoWeightKg: 4200,
    passengers: 0,
    driveHand: 'LHD',
    headlights: true,
    hazardLights: false,
    turnSignal: 'none',
    wipersActive: false,
    doorsOpen: false,
    hornActive: false,
    slipRatio: 0.05,
    altitudeM: 3200,
    gradientPct: 11,
    waterDepthM: 0,
    engineRunning: true,
    immobilized: false,
    surface: 'gravel',
    distanceM: 1200,
    damage: createDefaultVehicleDamageState(120),
    ...overrides,
  } as VehicleTelemetry;
}

describe('SnowRunner 6-dial cockpit & headlight beam fix', () => {
  it('computes distinct H-pattern gearstick angles, coolant temp, boost, and telltale bitkeys', () => {
    const rev = gearShifterAngles(-1);
    const neutral = gearShifterAngles(0);
    const first = gearShifterAngles(1);
    const sixth = gearShifterAngles(6);

    expect(neutral.pitchX).toBe(0);
    expect(neutral.rollZ).toBe(0);
    expect(rev).not.toEqual(first);
    expect(sixth).not.toEqual(first);

    expect(computeCoolantTempC(800, 2400, 0, 1)).toBeGreaterThanOrEqual(70);
    expect(computeCoolantTempC(2200, 2400, 80, 0.7)).toBeGreaterThan(computeCoolantTempC(800, 2400, 0, 1));
    expect(computeBoostBar(1.0, 2000, 2400)).toBeGreaterThan(computeBoostBar(0, 800, 2400));

    const kOff = telltaleStateKey({
      lowRange: false,
      diffLock: false,
      awdEngaged: false,
      handbrake: false,
      headlights: false,
      leftSignal: false,
      rightSignal: false,
      airWarn: false,
    });
    const kOn = telltaleStateKey({
      lowRange: true,
      diffLock: true,
      awdEngaged: true,
      handbrake: false,
      headlights: true,
      leftSignal: false,
      rightSignal: false,
      airWarn: false,
    });
    expect(kOff).toBe(0);
    expect(kOn).not.toBe(kOff);
  });

  it.each([
    ['truck', GARUDA_TRUCK_SPEC, buildGarudaTruckBundle] as const,
    ['bus', HIMACHAL_BUS_SPEC, buildHimachalBusBundle] as const,
  ])('builds 6-dial binnacle, extended cockpit rig, and working FALLOFF_STANDARD headlights for %s', (_label, spec, builder) => {
    withNullScene((scene) => {
      const bundle = builder(scene, spec, spec.defaultDriveHand, spec.primaryColor, spec.accentColor);
      const extDash = getExtendedDashboard(bundle.gauges);
      const extCockpit = getExtendedCockpit(bundle.driverRig);

      expect(extDash).toBeDefined();
      expect(extDash!.dialCount).toBe(6);
      expect(extDash!.coolantNeedle).toBeDefined();
      expect(extDash!.boostNeedle).toBeDefined();

      expect(extCockpit).toBeDefined();
      expect(extCockpit!.shifterPivot).not.toBeNull();
      expect(extCockpit!.hasCbRadio).toBe(true);
      expect(extCockpit!.hasGrabHandles).toBe(true);
      expect(extCockpit!.hasAirBrakeKnobs).toBe(true);

      // Steering wheel must be pitched BACK toward driver (-X rotation) and elevated visibly
      expect(bundle.driverRig.steeringColumnPivot.rotation.x).toBeLessThan(-0.8);
      expect(bundle.driverRig.steeringColumnPivot.position.y).toBeGreaterThan(bundle.driverRig.baseY + 0.55);
      expect(bundle.driverRig.dashClusterPivot.position.z).toBeGreaterThan(bundle.driverRig.steeringColumnPivot.position.z);
      // Telltale strip must sit proud in front of its bezel (more negative Z than face plane - 0.014)
      const telltaleMesh = bundle.driverRig.dashClusterPivot.getChildMeshes().find((m: AbstractMesh) => m.name.includes('dash-telltales'));
      expect(telltaleMesh).toBeDefined();
      expect(telltaleMesh!.position.z).toBeLessThan(-0.10);

      // Headlights must use standard linear/range falloff so they illuminate the road ahead
      expect(bundle.lights.headlightSpots.length).toBeGreaterThanOrEqual(2);
      for (const spot of bundle.lights.headlightSpots) {
        expect(spot.falloffType).toBe(Light.FALLOFF_STANDARD);
        expect(spot.range).toBeGreaterThanOrEqual(100);
      }

      const anim = new VehicleAnimationController(scene, bundle, spec);
      // Headlights ON -> bright illumination >= 5.0 and visible beam cones
      anim.update(
        0.016,
        makeTelemetry({ headlights: true, gear: 4, lowRange: true, diffLock: true }),
        [0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0],
        'clear',
        'cab',
        'High',
      );
      for (const spot of bundle.lights.headlightSpots) {
        expect(spot.intensity).toBeGreaterThanOrEqual(5.0);
        const beamCone = spot.getChildMeshes().find((m: AbstractMesh) => m.name.includes('beam-cone'));
        expect(beamCone?.isVisible).toBe(true);
      }
      // Shifter moved toward 4th gear angle
      expect(Math.abs(extCockpit!.shifterPivot!.rotation.x) + Math.abs(extCockpit!.shifterPivot!.rotation.z)).toBeGreaterThan(0.01);

      // Headlights OFF -> zero illumination and hidden beam cones
      anim.update(
        0.016,
        makeTelemetry({ headlights: false, gear: 0 }),
        [0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0],
        'clear',
        'cab',
        'High',
      );
      for (const spot of bundle.lights.headlightSpots) {
        expect(spot.intensity).toBe(0);
        const beamCone = spot.getChildMeshes().find((m: AbstractMesh) => m.name.includes('beam-cone'));
        expect(beamCone?.isVisible).toBe(false);
      }

      anim.dispose();
      bundle.dispose();
    });
  });
});
