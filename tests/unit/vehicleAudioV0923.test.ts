import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ProceduralAudioEngine,
  generateEnvironmentReverbIR,
  resolveVehicleAcousticProfile,
  synthesizeCombustionBuffers,
} from '../../src/audio/index.ts';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { fleetVehicleToSpec } from '../../src/fleet/fleetSpec.ts';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import type { VehicleSpec, VehicleTelemetry } from '../../src/schemas/index.ts';
import { createDefaultVehicleDamageState } from '../../src/schemas/index.ts';
import { APP_VERSION } from '../../src/version.ts';

const ORIGINALS = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;

function computeRms(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / Math.max(1, buf.length));
}

function zeroCrossings(buf: Float32Array): number {
  let count = 0;
  for (let i = 1; i < buf.length; i++) {
    if ((buf[i - 1] < 0 && buf[i] >= 0) || (buf[i - 1] >= 0 && buf[i] < 0)) {
      count++;
    }
  }
  return count;
}

describe('v0.9.23 S++ Audio — All 152 Vehicles', () => {
  it('assigns valid, unique acoustic DNA to every single one of the 150 fleet vehicles + 2 originals', () => {
    expect(FLEET_CATALOG.length).toBe(150);
    expect(ORIGINALS.length).toBe(2);

    const signatures = new Set<string>();
    const allVehicles = [
      ...ORIGINALS.map((spec) => ({ spec, archetype: null as string | null })),
      ...FLEET_CATALOG.map((fv) => ({ spec: fleetVehicleToSpec(fv), archetype: fv.archetype })),
    ];

    for (const { spec, archetype } of allVehicles) {
      const p = resolveVehicleAcousticProfile(spec, archetype);
      expect(p.vehicleId).toBe(spec.id);
      expect(Number.isFinite(p.pitchScale)).toBe(true);
      expect(p.pitchScale).toBeGreaterThanOrEqual(0.76);
      expect(p.pitchScale).toBeLessThanOrEqual(1.24);
      expect(p.exhaustResonanceHz[0]).toBeGreaterThan(50);
      expect(p.exhaustResonanceHz[1]).toBeGreaterThan(p.exhaustResonanceHz[0]);
      expect(p.hornNotesHz.length).toBeGreaterThanOrEqual(1);
      for (const hz of p.hornNotesHz) {
        expect(Number.isFinite(hz)).toBe(true);
        expect(hz).toBeGreaterThan(100);
        expect(hz).toBeLessThan(900);
      }
      if (p.engineType === 'electric_ev') {
        expect(p.cylinders).toBe(0);
        expect(p.firingPerRev).toBe(0);
        expect(p.turboPresent).toBe(false);
        expect(p.hornStyle).toBe('electric_ping');
        expect(p.retarderStyle).toBe('ev_regen');
      } else {
        expect(p.cylinders).toBeGreaterThanOrEqual(1);
        expect(p.firingPerRev).toBe(p.cylinders / 2);
        expect(p.displacementL).toBeGreaterThan(1);
      }

      const sig = [
        p.engineType,
        p.exhaustStyle,
        p.pitchScale.toFixed(4),
        p.exhaustResonanceHz.join('/'),
        p.turboWhistleBaseHz,
        p.hornNotesHz.map((n) => n.toFixed(2)).join(','),
      ].join('|');
      signatures.add(sig);
    }

    // Every single one of the 152 vehicles has its own distinct acoustic signature!
    expect(signatures.size).toBe(152);
  });

  it('maps archetypes accurately (EV buses, vintage tractors, army 6x6, mixers, reefers, pickups, cranes)', () => {
    const byArchetype = (arch: string) =>
      FLEET_CATALOG.filter((v) => v.archetype === arch).map((v) =>
        resolveVehicleAcousticProfile(fleetVehicleToSpec(v), v.archetype),
      );

    expect(byArchetype('electric-city').length).toBe(5);
    for (const p of byArchetype('electric-city')) {
      expect(p.engineType).toBe('electric_ev');
      expect(p.exhaustStyle).toBe('ev_silent');
      expect(p.hasAirBrakes).toBe(true);
      expect(p.doorHissStyle).toBe('bus_pneumatic');
    }

    expect(byArchetype('vintage').length).toBe(5);
    for (const p of byArchetype('vintage')) {
      expect(p.engineType).toBe('diesel_vintage_thumper');
      expect(p.cylinders).toBeLessThanOrEqual(2);
      expect(p.turboPresent).toBe(false);
      expect(p.idleLopeDepth).toBeGreaterThanOrEqual(0.65);
      expect(p.hornStyle).toBe('classic_brass');
    }

    for (const p of byArchetype('army-6x6')) {
      expect(['diesel_v8', 'diesel_v12']).toContain(p.engineType);
      expect(p.exhaustStyle).toBe('straight_pipe');
      expect(p.hornStyle).toBe('military_bellow');
      expect(p.retarderStyle).toBe('jake_brake');
    }

    for (const p of byArchetype('cement-mixer')) expect(p.auxUnit).toBe('mixer_drum');
    for (const p of byArchetype('refrigerated')) expect(p.auxUnit).toBe('reefer_unit');
    for (const p of byArchetype('crane')) expect(p.auxUnit).toBe('hydraulic_pump');
    for (const p of byArchetype('construction')) expect(p.auxUnit).toBe('hydraulic_pump');
    for (const p of byArchetype('front-loader')) expect(p.auxUnit).toBe('hydraulic_pump');
    for (const p of byArchetype('pickup')) {
      expect(p.engineType).toBe('diesel_i4');
      expect(p.hornStyle).toBe('pickup_dual');
      expect(p.hasAirBrakes).toBe(false);
    }

    // Turbo tune garage upgrade noticeably amplifies turbo & forces flutter blowoff
    const sampleTruck = fleetVehicleToSpec(FLEET_CATALOG.find((v) => v.archetype === 'cabover-cargo')!);
    const stock = resolveVehicleAcousticProfile(sampleTruck, 'cabover-cargo', { turboTuned: false });
    const tuned = resolveVehicleAcousticProfile(sampleTruck, 'cabover-cargo', { turboTuned: true });
    expect(tuned.turboGain).toBeGreaterThan(stock.turboGain);
    expect(tuned.turboSpoolTimeS).toBeLessThan(stock.turboSpoolTimeS);
    expect(tuned.bovStyle).toBe('flutter');
  });

  it('synthesizes finite, DC-removed, phase-locked combustion PCM buffers for every engine family', () => {
    const pick = (arch: string) => {
      const fv = FLEET_CATALOG.find((v) => v.archetype === arch)!;
      return resolveVehicleAcousticProfile(fleetVehicleToSpec(fv), fv.archetype);
    };

    const sampleRate = 22050;
    const families = ['vintage', 'compact', 'pickup', 'cabover-cargo', 'logging', 'army-6x6'].map(pick);
    const zcrByArch = new Map<string, number>();

    for (const p of families) {
      const set = synthesizeCombustionBuffers(p, sampleRate);
      expect(set.revolutions).toBe(4);
      expect(set.idleSamples.length).toBeGreaterThan(2048);

      for (const arr of [set.idleSamples, set.loadSamples, set.knockSamples, set.jakeSamples]) {
        let sum = 0;
        for (let i = 0; i < arr.length; i++) {
          expect(Number.isFinite(arr[i])).toBe(true);
          expect(Math.abs(arr[i])).toBeLessThanOrEqual(0.95);
          sum += arr[i];
        }
        // DC offset virtually zero
        expect(Math.abs(sum / arr.length)).toBeLessThan(0.01);
        expect(computeRms(arr)).toBeGreaterThan(0.04);
      }
      zcrByArch.set(p.archetype, zeroCrossings(set.loadSamples) / (set.loadSamples.length / sampleRate));
    }

    // Vintage 1/2-cyl thumper has dramatically lower firing rate than heavy army V8/V12!
    expect(zcrByArch.get('army-6x6')!).toBeGreaterThan(zcrByArch.get('vintage')!);

    // Electric city bus produces zero combustion samples
    const evSet = synthesizeCombustionBuffers(pick('electric-city'), sampleRate);
    expect(computeRms(evSet.idleSamples)).toBe(0);
    expect(computeRms(evSet.loadSamples)).toBe(0);
  });

  it('generates stereo tunnel and canyon reverb impulse responses with finite decaying tails', () => {
    for (const preset of ['tunnel', 'canyon'] as const) {
      const ir = generateEnvironmentReverbIR(22050, preset);
      expect(ir.left.length).toBe(ir.right.length);
      expect(ir.left.length).toBeGreaterThan(10000);
      for (let i = 0; i < ir.left.length; i += 37) {
        expect(Number.isFinite(ir.left[i])).toBe(true);
        expect(Number.isFinite(ir.right[i])).toBe(true);
        expect(Math.abs(ir.left[i])).toBeLessThanOrEqual(0.8);
      }
      const earlyRms = computeRms(ir.left.subarray(0, 4000));
      const tailRms = computeRms(ir.left.subarray(ir.left.length - 4000));
      expect(earlyRms).toBeGreaterThan(tailRms * 2);
    }
  });

  it('runs ProceduralAudioEngine safely in headless Node and wires all hooks in GameController', () => {
    const engine = new ProceduralAudioEngine();
    const fv = FLEET_CATALOG[0];
    const spec = fleetVehicleToSpec(fv);
    const p = engine.setVehicle(spec, fv.archetype, true);
    expect(p.turboTuned).toBe(true);
    expect(engine.getActiveProfile().vehicleId).toBe(spec.id);

    const telemetry: VehicleTelemetry = {
      vehicleId: spec.id,
      category: spec.category,
      driveHand: 'RHD',
      speedKmh: 38,
      rpm: 1550,
      gear: 4,
      lowRange: false,
      diffLock: false,
      awdEngaged: false,
      retarderActive: false,
      handbrake: false,
      headlights: true,
      turnSignal: 'left',
      hazardLights: false,
      wipersActive: false,
      hornActive: false,
      doorsOpen: false,
      throttle: 0.72,
      brake: 0,
      steerAngleRad: 0.1,
      pitchDeg: 6.5,
      rollDeg: 1.2,
      fuelPct: 80,
      brakeHeatPct: 12,
      airPressurePsi: 112,
      cliffEdgeDistM: 2.1,
      currentSurface: 'gravel',
      slipRatio: 0.15,
      immobilized: false,
      damage: createDefaultVehicleDamageState(120),
    };

    expect(() => {
      engine.setPerspective('cab');
      engine.setTunnelFactor(0.85);
      engine.triggerEngineStart();
      engine.triggerGearShift(3, 4);
      engine.triggerDoorSound(true);
      engine.triggerAirGovernorPurge();
      engine.triggerTurnSignalTick(true);
      engine.triggerTurboFlutter(0.8);
      engine.update(telemetry, 'rain', 0.016, { cameraMode: 'cab', tunnelFactor: 0.85 });
      engine.dispose();
    }).not.toThrow();

    const gcSrc = fs.readFileSync(path.resolve('src/game/GameController.ts'), 'utf8');
    expect(gcSrc).toContain('this.audio.setVehicle(');
    expect(gcSrc).toContain('this.audio.triggerEngineStart()');
    expect(gcSrc).toContain('this.audio.setPerspective(');
    expect(gcSrc).toContain('tunnelFactor');
    expect(gcSrc).toContain('this.audio.triggerTurnSignalTick(');
    expect(APP_VERSION).toMatch(/^v0\.9\.([1-9]\d+)$/);
  });
});
