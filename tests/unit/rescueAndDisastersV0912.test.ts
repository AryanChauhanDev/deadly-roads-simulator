import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/engine/EventBus.ts';
import { RECOVERY_DIALOG_ENABLED } from '../../src/game/featureFlags.ts';
import { HeavyVehiclePhysics } from '../../src/physics/HeavyVehiclePhysics.ts';
import { RecoverySystem } from '../../src/physics/RecoverySystem.ts';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import { vec3Add, vec3Scale, type Vec3, type VehicleSpec } from '../../src/schemas/index.ts';
import { APP_VERSION } from '../../src/version.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import {
  MountainDisasterDirector,
  pickDisasterKindForLevel,
  type MountainDisasterKind,
} from '../../src/world/MountainDisasterDirector.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

const VEHICLES = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;
const truckSpec = VEHICLES.find((v) => v.category === 'truck') ?? VEHICLES[0];

function stepDirector(
  director: MountainDisasterDirector,
  totalS: number,
  playerWorldPos: Vec3,
  playerForward: Vec3,
  speedKmh: number,
  weather: 'clear' | 'fog' | 'rain' | 'storm' = 'clear',
  autoSpawnEnabled = false,
): Array<'warning' | 'strike' | 'cleared'> {
  const events: Array<'warning' | 'strike' | 'cleared'> = [];
  let remaining = totalS;
  while (remaining > 1e-6) {
    const dt = Math.min(0.1, remaining);
    const res = director.update({
      dt,
      playerWorldPos,
      playerForward,
      speedKmh,
      weather,
      autoSpawnEnabled,
    });
    if (res.event) events.push(res.event);
    remaining -= dt;
  }
  return events;
}

describe('v0.9.12 rescue dialog & mountain disasters', () => {
  it('keeps APP_VERSION at >= v0.9.12 and enables RECOVERY_DIALOG_ENABLED', () => {
    expect(APP_VERSION).toMatch(/^v0\.9\.(1[2-9]|[2-9]\d)$/);
    expect(RECOVERY_DIALOG_ENABLED).toBe(true);
  });

  it('triggers off_road_cliff on cliff-fall and winches upright onto nearest road with engine health intact', () => {
    const sampler = createHimalayanRoadGraphSampler();
    const bus = new EventBus();
    const reasons: string[] = [];
    bus.on('vehicle:immobilized', (e) => reasons.push(e.reason));

    const recovery = new RecoverySystem(bus);
    const physics = new HeavyVehiclePhysics(truckSpec, { initialFuelPct: 70 });
    const origin: Vec3 = { x: 0, y: 0, z: 0 };

    const sample = sampler.sampleSegment('seg-main-02', 0.5);
    const cliffPos: Vec3 = {
      x: sample.worldPos.x + sample.right.x * 7,
      y: sample.worldPos.y - 18,
      z: sample.worldPos.z + sample.right.z * 7,
    };
    physics.placeAtWorldPose(cliffPos, { x: 0, y: 0, z: 0, w: 1 }, origin);

    const cliffTelemetry = {
      ...physics.getTelemetry(),
      speedKmh: 0.3,
      cliffEdgeDistM: -5.5,
      fuelPct: 70,
    };

    for (let i = 0; i < 25; i++) {
      recovery.update(0.1, cliffTelemetry, cliffPos, sample, physics);
    }

    expect(recovery.getStatus().immobilized).toBe(true);
    expect(recovery.getStatus().reason).toBe('off_road_cliff');
    expect(reasons).toEqual(['off_road_cliff']);

    const res = recovery.winchToNearestRoad(physics, sampler, origin, 500, 350);
    expect(res.success).toBe(true);
    expect(res.mode).toBe('winch');
    expect(recovery.getStatus().immobilized).toBe(false);
    expect(physics.getWorldPosition(origin).y).toBeGreaterThan(sample.worldPos.y - 1);
    expect(physics.damageSystem.getState().components.engine).toBe(1);
    expect(Math.abs(physics.getTelemetry().rollDeg)).toBeLessThan(10);
  });

  it('picks biome-appropriate disaster kinds and cycles deterministically', () => {
    expect(pickDisasterKindForLevel('snow-summit', 'clear', 0)).toBe('avalanche');
    expect(pickDisasterKindForLevel('sach-pass', 'clear', 1)).toBe('rockslide');
    expect(pickDisasterKindForLevel('karakoram-highway', 'storm', 2)).toBe('tremor');

    expect(pickDisasterKindForLevel('monsoon-valley', 'rain', 0)).toBe('mudslide');
    expect(pickDisasterKindForLevel('yungas-death-road', 'clear', 1)).toBe('rockslide');
    expect(pickDisasterKindForLevel('siberian-ice', 'clear', 2)).toBe('tremor');
    expect(pickDisasterKindForLevel('autumn-forest-switchback', 'clear', 0)).toBe('mudslide');

    expect(pickDisasterKindForLevel('ladakh-pass', 'clear', 0)).toBe('rockslide');
    expect(pickDisasterKindForLevel('ladakh-pass', 'clear', 1)).toBe('tremor');
  });

  it('runs all 4 disaster kinds cleanly under NullEngine with zero meshes created', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const sampler = createHimalayanRoadGraphSampler();
    const origin = new FloatingOriginManager({ initialOriginOffset: { x: 0, y: 2800, z: 0 } });
    const director = new MountainDisasterDirector(scene, 'snow-summit', sampler, origin);

    try {
      expect(director.getDebugMeshCounts().total).toBe(0);
      expect(scene.meshes.length).toBe(0);

      const startSample = sampler.sampleSegment('seg-main-01', 0.2);
      const pPos = startSample.worldPos;
      const pFwd = startSample.tangent;

      const cases: Array<{
        kind: MountainDisasterKind;
        warningS: number;
        activeS: number;
        aftermathS: number;
        friction: number;
        depth: number;
        push: number;
        rumble: number;
        surface: 'rock' | 'mud' | null;
      }> = [
        {
          kind: 'rockslide',
          warningS: 2.4,
          activeS: 3.6,
          aftermathS: 15,
          friction: 0.85,
          depth: 0,
          push: 0,
          rumble: 0.7,
          surface: 'rock',
        },
        {
          kind: 'avalanche',
          warningS: 2.5,
          activeS: 5.0,
          aftermathS: 15,
          friction: 0.62,
          depth: 0.34,
          push: 5.5,
          rumble: 0.8,
          surface: null,
        },
        {
          kind: 'mudslide',
          warningS: 2.4,
          activeS: 4.8,
          aftermathS: 16,
          friction: 0.66,
          depth: 0.38,
          push: 3.5,
          rumble: 0.72,
          surface: 'mud',
        },
        {
          kind: 'tremor',
          warningS: 1.5,
          activeS: 4.2,
          aftermathS: 0,
          friction: 0.8,
          depth: 0,
          push: 0,
          rumble: 0.92,
          surface: null,
        },
      ];

      for (const c of cases) {
        const snap = director.trigger(c.kind, pPos, pFwd);
        expect(snap).not.toBeNull();
        expect(snap!.kind).toBe(c.kind);
        expect(snap!.phase).toBe('warning');
        expect(snap!.distanceAheadM).toBeGreaterThan(25);

        // During warning, physics effect is neutral
        expect(director.queryPhysicsEffectAt(snap!.centerWorldPos).active).toBe(false);

        const warnEvents = stepDirector(director, c.warningS + 0.1, pPos, pFwd, 20);
        expect(warnEvents).toContain('warning');
        expect(warnEvents).toContain('strike');

        const activeSnap = director.getSnapshot(pPos)!;
        expect(activeSnap.phase).toBe('active');

        const eff = director.queryPhysicsEffectAt(activeSnap.centerWorldPos);
        expect(eff.active).toBe(true);
        expect(eff.kind).toBe(c.kind);
        expect(eff.frictionMultiplier).toBeCloseTo(c.friction, 2);
        expect(eff.equivalentFluidDepthM).toBeCloseTo(c.depth, 2);
        expect(eff.lateralPushMps).toBeCloseTo(c.push, 2);
        expect(eff.rumbleAmp).toBeCloseTo(c.rumble, 2);
        expect(eff.surfaceOverride).toBe(c.surface);

        if (c.kind === 'tremor') {
          // Tremor applies within 60 m
          const farPos = vec3Add(activeSnap.centerWorldPos, vec3Scale(pFwd, 50));
          expect(director.queryPhysicsEffectAt(farPos).active).toBe(true);
          const tooFar = vec3Add(activeSnap.centerWorldPos, vec3Scale(pFwd, 65));
          expect(director.queryPhysicsEffectAt(tooFar).active).toBe(false);

          // Moving player receives +180 CR survivor bonus on tremor completion
          let bonus = 0;
          let cleared = false;
          for (let i = 0; i < 60; i++) {
            const r = director.update({
              dt: 0.1,
              playerWorldPos: pPos,
              playerForward: pFwd,
              speedKmh: 24,
              weather: 'clear',
              autoSpawnEnabled: false,
            });
            bonus += r.survivedBonusCr;
            if (r.event === 'cleared') {
              cleared = true;
              break;
            }
          }
          expect(cleared).toBe(true);
          expect(bonus).toBe(180);
          expect(director.getSnapshot(pPos)).toBeNull();
        } else {
          // Non-tremor applies within 20 m
          const tooFar = vec3Add(activeSnap.centerWorldPos, vec3Scale(pFwd, 25));
          expect(director.queryPhysicsEffectAt(tooFar).active).toBe(false);

          const gap = director.getSettledShoulderGapM();
          expect(gap).not.toBeNull();
          expect(gap!).toBeGreaterThanOrEqual(3.1);

          // Advance into aftermath
          stepDirector(director, c.activeS + 0.1, pPos, pFwd, 20);
          expect(director.getSnapshot(pPos)?.phase).toBe('aftermath');
          expect(director.queryPhysicsEffectAt(activeSnap.centerWorldPos).active).toBe(true);

          // Clear after aftermath finishes
          const clearEvents = stepDirector(director, c.aftermathS + 0.2, pPos, pFwd, 20);
          expect(clearEvents).toContain('cleared');
          expect(director.getSnapshot(pPos)).toBeNull();
        }
      }

      expect(scene.meshes.length).toBe(0);
    } finally {
      director.dispose();
      origin.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('applies boulder hit impulse with 1.1 s cooldown, awards +180 CR pass-through bonus, handles rebase, and disposes safely', () => {
    const sampler = createHimalayanRoadGraphSampler();
    const origin = new FloatingOriginManager({ initialOriginOffset: { x: 0, y: 2800, z: 0 } });
    const director = new MountainDisasterDirector(null, 'ladakh-pass', sampler, origin);

    const sample = sampler.sampleSegment('seg-main-01', 0.35);
    const pPos = sample.worldPos;
    const pFwd = sample.tangent;

    const snap = director.trigger('rockslide', pPos, pFwd)!;
    // Advance into aftermath so all 4 shoulder boulders are settled at known positions
    stepDirector(director, 2.4 + 3.6 + 0.2, pPos, pFwd, 0);
    expect(director.getSnapshot(pPos)?.phase).toBe('aftermath');

    const center = snap.centerWorldPos;
    const right = sample.right;

    // Scan shoulder grid around center to hit one of the 4 settled boulders
    let hitPos: Vec3 | null = null;
    let firstImpulse: Vec3 | null = null;
    for (let along = -10; along <= 10 && !hitPos; along += 1) {
      for (const lat of [-3.4, -2.8, -2.2, 2.2, 2.8, 3.4]) {
        const probe: Vec3 = {
          x: center.x + pFwd.x * along + right.x * lat,
          y: center.y + 0.8,
          z: center.z + pFwd.z * along + right.z * lat,
        };
        const eff = director.queryPhysicsEffectAt(probe);
        if (eff.boulderHitImpulse) {
          hitPos = probe;
          firstImpulse = eff.boulderHitImpulse;
          break;
        }
      }
    }
    expect(hitPos).not.toBeNull();
    expect(firstImpulse).not.toBeNull();
    const mag = Math.hypot(firstImpulse!.x, firstImpulse!.z);
    expect(mag).toBeGreaterThanOrEqual(3.19);
    expect(mag).toBeLessThanOrEqual(4.81);

    // Immediate re-query is blocked by 1.1 s cooldown
    expect(director.queryPhysicsEffectAt(hitPos!).boulderHitImpulse).toBeNull();

    // After 1.2 s cooldown expires, impulse fires again
    stepDirector(director, 1.2, pPos, pFwd, 0);
    const secondImpulse = director.queryPhysicsEffectAt(hitPos!).boulderHitImpulse;
    expect(secondImpulse).not.toBeNull();

    // Pass-through survivor bonus (+180 CR once)
    const enterRes = director.update({
      dt: 0.1,
      playerWorldPos: center,
      playerForward: pFwd,
      speedKmh: 28,
      weather: 'clear',
      autoSpawnEnabled: false,
    });
    expect(enterRes.survivedBonusCr).toBe(0);

    const beyondPos = vec3Add(center, vec3Scale(pFwd, 25));
    const exitRes = director.update({
      dt: 0.1,
      playerWorldPos: beyondPos,
      playerForward: pFwd,
      speedKmh: 28,
      weather: 'clear',
      autoSpawnEnabled: false,
    });
    expect(exitRes.survivedBonusCr).toBe(180);

    // Must not double-pay
    const repeatRes = director.update({
      dt: 0.1,
      playerWorldPos: vec3Add(center, vec3Scale(pFwd, 30)),
      playerForward: pFwd,
      speedKmh: 28,
      weather: 'clear',
      autoSpawnEnabled: false,
    });
    expect(repeatRes.survivedBonusCr).toBe(0);

    // Rebase preserves authoritative world center
    const shift: Vec3 = { x: 500, y: 12, z: -300 };
    origin.forceRebase(shift);
    director.rebase(shift);
    const postRebaseSnap = director.getSnapshot(beyondPos)!;
    expect(postRebaseSnap.centerWorldPos.x).toBeCloseTo(center.x, 3);
    expect(postRebaseSnap.centerWorldPos.y).toBeCloseTo(center.y, 3);
    expect(postRebaseSnap.centerWorldPos.z).toBeCloseTo(center.z, 3);

    // Auto-spawn triggers faster in rain/storm (16 s) than clear (22 s)
    director.clearDisaster();
    expect(director.getSnapshot(pPos)).toBeNull();
    const dryEvents = stepDirector(director, 15.5, pPos, pFwd, 15, 'clear', true);
    expect(dryEvents).toEqual([]);
    const wetEvents = stepDirector(director, 1.0, pPos, pFwd, 15, 'storm', true);
    expect(wetEvents).toEqual(['warning']);

    // Safe dispose
    director.dispose();
    director.dispose();
    expect(director.trigger('rockslide', pPos, pFwd)).toBeNull();
    origin.dispose();
  });
});
