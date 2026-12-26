import { describe, expect, it } from 'vitest';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import { EventBus } from '../../src/engine/EventBus.ts';
import { collisionFeedback } from '../../src/game/collisionFeedback.ts';
import { ComponentDamageSystem } from '../../src/physics/ComponentDamageSystem.ts';
import { VehicleDeformationSystem } from '../../src/vehicles/VehicleDeformationSystem.ts';
import type { VehicleSpec } from '../../src/schemas/index.ts';

const TRUCK = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles.find((v) => v.id === 'garuda-k650')!;
const NOSE = { x: 0, y: 1, z: 3.9 };
const BACK = { x: 0, y: 0, z: -1 };

/** One frontal stop from `kmh`: what the player sees, hears and pays for. */
function crash(kmh: number, massKg: number) {
  const bus = new EventBus();
  const damage = new ComponentDamageSystem(TRUCK, bus);
  damage.setTotalMassKg(massKg);
  let felt = { shake: 0, loudness: 0, cargoImpulse: 0 };
  bus.on('vehicle:collision', (ev) => { felt = collisionFeedback(ev); });

  const scene = new Scene(new NullEngine());
  const panel = MeshBuilder.CreateGround('panel', { width: 2, height: 2, subdivisions: 12, updatable: true }, scene);
  panel.position.set(NOSE.x, NOSE.y, NOSE.z);
  const before = [...panel.getVerticesData(VertexBuffer.PositionKind)!];
  const dents = new VehicleDeformationSystem({
    deformableParts: [{
      id: 'panel', mesh: panel, originalPositions: new Float32Array(before), bendSensitivity: 0.5,
      originalLocalPos: panel.position.clone(), originalLocalRot: panel.rotation.clone(),
    }],
    windshieldOverlay: { lastCrackLevel: 0, texture: { getContext: () => null, update: () => {} } },
  } as never);
  damage.setDeformCallback((pos, normal, impulse) => dents.applyImpact(pos, normal, impulse, 1));
  damage.processImpact(NOSE, NOSE, BACK, massKg * (kmh / 3.6), 'rock');
  const after = panel.getVerticesData(VertexBuffer.PositionKind)!;
  let dentM = 0;
  for (let i = 0; i < before.length; i += 3) dentM = Math.max(dentM, Math.hypot(after[i] - before[i], after[i + 1] - before[i + 1], after[i + 2] - before[i + 2]));
  scene.dispose();
  return { ...felt, dentM };
}

describe('what a crash looks, sounds and costs like', () => {
  it('a walking-pace knock is slight and a 20 km/h crash is violent', () => {
    const [knock, bump, hit] = [2, 6, 20].map((kmh) => crash(kmh, 21400));
    expect(knock.dentM).toBeLessThan(0.05);
    expect(knock.shake).toBeLessThan(0.2);
    expect(knock.loudness).toBeLessThan(0.2);
    for (const key of ['dentM', 'shake', 'loudness', 'cargoImpulse'] as const) {
      expect(bump[key], key).toBeGreaterThan(knock[key] * 1.5);
      expect(hit[key], key).toBeGreaterThan(bump[key] * 1.5);
    }
    expect(hit.shake).toBeGreaterThan(0.9);
    expect(hit.loudness).toBeGreaterThan(0.9);
    expect(hit.dentM).toBeGreaterThan(0.2);
  });

  it('shakes the people and the load by the speed lost, and breaks the body by the energy', () => {
    const empty = crash(6, TRUCK.curbWeightKg);
    const loaded = crash(6, TRUCK.curbWeightKg * 2.25);
    for (const key of ['shake', 'cargoImpulse'] as const) expect(loaded[key], key).toBeCloseTo(empty[key], 3);
    // 2.25 times the weight is 2.25 times the energy: what a hit 1.5 times as fast would do when empty.
    const faster = crash(9, TRUCK.curbWeightKg);
    for (const key of ['dentM', 'loudness'] as const) {
      expect(loaded[key], key).toBeGreaterThan(empty[key] * 1.2);
      expect(loaded[key], key).toBeCloseTo(faster[key], 3);
    }
  });
});
