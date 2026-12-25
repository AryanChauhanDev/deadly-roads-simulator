import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { GarageWorkshop, WORKSHOP_LAYER, DEFAULT_LAYER } from '../../src/world/GarageWorkshop.ts';

function setup() {
  const scene = new Scene(new NullEngine());
  scene.clearColor = new Color4(0.4, 0.5, 0.6, 1);
  const vehicle = new TransformNode('veh', scene);
  vehicle.position.set(100, 2000, -50);
  const body = CreateBox('body', { width: 2.5, height: 3, depth: 8 }, scene);
  body.parent = vehicle;
  body.position.y = 1; // lowest point is 0.5 m below the vehicle origin
  return { scene, vehicle, body, workshop: new GarageWorkshop(scene) };
}

const own = (scene: Scene) => scene.meshes.filter((m) => m.name.startsWith('workshop'));

describe('GarageWorkshop', () => {
  it('puts the floor under the vehicle and renders only on the workshop layer', () => {
    const { scene, vehicle, body, workshop } = setup();
    workshop.show([vehicle]);
    expect(own(scene).length).toBeGreaterThan(5);
    expect(own(scene).every((m) => m.layerMask === WORKSHOP_LAYER && m.isEnabled() && !m.isPickable)).toBe(true);
    const floor = scene.getMeshByName('workshop-floor')!;
    floor.computeWorldMatrix(true);
    expect(floor.getAbsolutePosition().y).toBeCloseTo(1999.5, 2);
    expect(body.layerMask & WORKSHOP_LAYER).toBeTruthy();
    expect(body.layerMask & DEFAULT_LAYER).toBeTruthy();
  });

  it('restores the sky colour and hides itself on leaving', () => {
    const { scene, vehicle, workshop } = setup();
    workshop.show([vehicle]);
    expect(scene.clearColor.b).toBeLessThan(0.1);
    workshop.hide();
    expect(scene.clearColor.b).toBeCloseTo(0.6);
    expect(own(scene).some((m) => m.isEnabled())).toBe(false);
  });

  it('does not rebuild meshes when shown again', () => {
    const { scene, vehicle, workshop } = setup();
    workshop.show([vehicle]);
    const count = scene.meshes.length;
    workshop.show([vehicle]);
    workshop.hide();
    workshop.show([vehicle]);
    expect(scene.meshes.length).toBe(count);
  });
});

describe('GarageWorkshop showroom finish', () => {
  it('washes road dust off the paint inside and puts it back outside', () => {
    const { scene, vehicle, body, workshop } = setup();
    const paint = new PBRMaterial('paint', scene);
    const dust = new Texture(null, scene);
    dust.name = 'truck-paint-dust';
    paint.albedoTexture = dust;
    paint.clearCoat.isEnabled = true;
    paint.clearCoat.intensity = 0.4;
    body.material = paint;
    const mud = new PBRMaterial('truck-mud', scene);
    const splash = CreateBox('splash', { size: 1 }, scene);
    splash.parent = vehicle;
    splash.material = mud;
    workshop.show([vehicle]);
    expect(mud.alpha).toBe(0);
    expect(paint.albedoTexture).toBeNull();
    expect(paint.clearCoat.intensity).toBe(1);
    workshop.hide();
    expect(mud.alpha).toBe(1);
    expect(paint.albedoTexture).toBe(dust);
    expect(paint.clearCoat.intensity).toBeCloseTo(0.4);
  });
});
