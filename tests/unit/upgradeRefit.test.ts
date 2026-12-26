/** Parts bought in the garage reach the physics of the vehicle being driven. */
import { describe, expect, it } from 'vitest';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import { HeavyVehiclePhysics } from '../../src/physics/HeavyVehiclePhysics.ts';
import type { VehicleSpec } from '../../src/schemas/index.ts';
import { resolveVehicle } from '../../src/upgrades/index.ts';

const stock = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles.find((v) => v.id === 'garuda-k650')!;
const fitted = resolveVehicle(stock, ['ballast-rear-tyre-fill', 'turbo_tune']);
const modifiersOf = (p: HeavyVehiclePhysics) => (p as unknown as { upgradeMods: unknown }).upgradeMods;

describe('a vehicle with workshop parts', () => {
  it('can be built with the resolved vehicle and its effects', () => {
    const physics = new HeavyVehiclePhysics(fitted.spec, { upgradeModifiers: fitted.modifiers });
    expect(modifiersOf(physics)).toEqual(fitted.modifiers);
  });

  it('takes new parts while it is in the world, and gives them back', () => {
    const physics = new HeavyVehiclePhysics(stock);
    const before = physics.getMassPropertiesSnapshot().mass;
    expect(fitted.spec.curbWeightKg).toBeGreaterThan(stock.curbWeightKg);

    physics.refit(fitted.spec, fitted.modifiers);
    expect(physics.getMassPropertiesSnapshot().mass - before).toBeCloseTo(fitted.spec.curbWeightKg - stock.curbWeightKg, 6);
    expect(modifiersOf(physics)).toEqual(fitted.modifiers);

    const bare = resolveVehicle(stock, []);
    physics.refit(bare.spec, bare.modifiers);
    expect(physics.getMassPropertiesSnapshot().mass).toBeCloseTo(before, 6);
  });
});
