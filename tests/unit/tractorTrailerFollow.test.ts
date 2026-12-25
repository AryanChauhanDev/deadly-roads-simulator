import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { fleetVehicleToSpec } from '../../src/fleet/fleetSpec.ts';
import { buildTractorTrailerRig } from '../../src/vehicles/TractorTrailerBuilder.ts';
import { createSharedVehicleMaterials } from '../../src/vehicles/VehicleBuilderShared.ts';

function setup() {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const fleet = FLEET_CATALOG.find((v) => v.category === 'tractor' && v.archetype === 'utility')!;
  const spec = fleetVehicleToSpec(fleet);
  const tractor = new TransformNode('tractor', scene);
  const rig = buildTractorTrailerRig(scene, tractor, 't', spec, 'utility', createSharedVehicleMaterials(scene, 't', '#b91c1c', '#1e293b'));
  /** Drive 0.1 m steps, turning `turnPerStep` radians each. */
  const drive = (steps: number, turnPerStep: number, step = 0.1) => {
    for (let i = 0; i < steps; i++) {
      tractor.rotation.y += turnPerStep;
      tractor.position.x += Math.sin(tractor.rotation.y) * step;
      tractor.position.z += Math.cos(tractor.rotation.y) * step;
      rig.follow();
    }
  };
  return { rig, spec, tractor, drive, end: () => { rig.dispose(); scene.dispose(); engine.dispose(); } };
}

describe('tractor trailer follows its hitch', () => {
  it('is bigger than the tractor is long', () => {
    const t = setup();
    expect(t.rig.rearExtentM - t.spec.lengthM * 0.5).toBeGreaterThan(4.5);
    t.end();
  });

  it('cuts inside a turn and lines up again on the straight', () => {
    const t = setup();
    t.drive(1, 0);
    t.drive(80, 0.02); // right-hand bend
    expect(t.rig.root.rotation.y).toBeLessThan(-0.2); // trails to the left of the tractor's heading
    t.drive(400, 0);
    expect(Math.abs(t.rig.root.rotation.y)).toBeLessThan(0.02);
    t.end();
  });

  it('never folds through the tractor when reversing', () => {
    const t = setup();
    t.drive(40, 0.02);
    t.drive(300, 0.01, -0.1);
    expect(Math.abs(t.rig.root.rotation.y)).toBeLessThanOrEqual(1.21);
    t.end();
  });

  it('straightens after the vehicle is moved elsewhere', () => {
    const t = setup();
    t.drive(80, 0.02);
    t.tractor.position.set(500, 20, -300);
    t.rig.follow();
    expect(t.rig.root.rotation.y).toBeCloseTo(0, 5);
    t.end();
  });
});
