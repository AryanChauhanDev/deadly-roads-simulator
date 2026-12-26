import { describe, expect, it } from 'vitest';
import economyJson from '../../src/schemas/data/economy.json' with { type: 'json' };
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import { FLEET_CATALOG } from '../../src/fleet/catalog.ts';
import { estimateTopSpeedKmh, fleetVehicleToSpec } from '../../src/fleet/fleetSpec.ts';
import { computeUpgradeModifiers } from '../../src/physics/HeavyVehiclePhysics.ts';
import { validateVehicleSpec, type VehicleSpec } from '../../src/schemas/index.ts';
import {
  ALL_UPGRADES, AWAITED_EFFECTS, UPGRADE_LIMITS, UPGRADE_SLOTS, UPGRADES_ON_SALE,
  checkInstall, checkRemove, checkVehicle, compareConfigurations, frontAxleShare, getUpgrade, isOnSale,
  massAnchor, resaleCredits, resolveVehicle, vehicleFigures, widestGearStep,
  type UpgradeEffects,
} from '../../src/upgrades/index.ts';

const VEHICLES: VehicleSpec[] = [
  ...(vehiclesJson as { vehicles: VehicleSpec[] }).vehicles,
  ...FLEET_CATALOG.map(fleetVehicleToSpec),
];
const vehicle = (id: string) => VEHICLES.find((v) => v.id === id)!;
const K650 = vehicle('garuda-k650');
const COACH = vehicle('fleet-bus-01-alpine-coach');
const TRACTOR = vehicle('fleet-tractor-01-utility');
const LEGACY = ['tires_allterrain', 'brakes_ceramic', 'suspension_hd', 'turbo_tune'];
const subsets = <T,>(items: readonly T[]) =>
  Array.from({ length: 2 ** items.length }, (_, bits) => items.filter((_i, k) => bits & (1 << k)));
/** Fits parts one after the other, as far as they go. */
const fitAll = (spec: VehicleSpec, ids: readonly string[]) =>
  ids.reduce<string[]>((on, id) => {
    const check = checkInstall(spec, on, id);
    return check.problems.length || check.replaces ? on : [...check.installedAfter];
  }, []);

describe('upgrade catalogue', () => {
  it('has complete, unique and consistent entries', () => {
    expect(new Set(ALL_UPGRADES.map((u) => u.id)).size).toBe(ALL_UPGRADES.length);
    expect(new Set(ALL_UPGRADES.map((u) => u.name)).size).toBe(ALL_UPGRADES.length);
    for (const u of ALL_UPGRADES) {
      expect(UPGRADE_SLOTS, u.id).toContain(u.slot);
      expect(Number.isInteger(u.priceCredits) && u.priceCredits > 0, `${u.id} price`).toBe(true);
      expect(resaleCredits(u), `${u.id} cannot be sold at a profit`).toBeLessThan(u.priceCredits);
      expect(Object.keys(u.effects).length > 0 || u.mass.kg !== 0, `${u.id} does something`).toBe(true);
      for (const id of [...(u.needs ?? []), ...(u.conflicts ?? [])]) expect(getUpgrade(id), `${u.id} -> ${id}`).toBeDefined();
      for (const id of [...(u.fits.vehicleIds ?? []), ...(u.fits.except?.vehicleIds ?? [])]) {
        expect(vehicle(id), `${u.id} names ${id}`).toBeDefined();
      }
    }
  });

  it('has no two parts that do the same', () => {
    const effect = (u: (typeof ALL_UPGRADES)[number]) => JSON.stringify([u.slot, u.mass, u.effects]);
    expect(new Set(ALL_UPGRADES.map(effect)).size).toBe(ALL_UPGRADES.length);
  });

  it('offers only parts whose effect the physics reads', () => {
    const waiting = ALL_UPGRADES.filter((u) => Object.keys(u.effects).some((k) => AWAITED_EFFECTS.has(k as keyof UpgradeEffects)));
    expect(UPGRADES_ON_SALE.length + waiting.length).toBe(ALL_UPGRADES.length);
    for (const u of waiting) {
      expect(isOnSale(u)).toBe(false);
      expect(checkInstall(K650, [], u.id).problems.map((p) => p.code)).toEqual(['not-available']);
    }
  });

  it('gives every vehicle a choice, and every part on sale a vehicle', () => {
    for (const spec of VEHICLES) {
      const fitting = UPGRADES_ON_SALE.filter((u) => checkVehicle(spec, u).length === 0);
      expect(new Set(fitting.map((u) => u.slot)).size, spec.id).toBeGreaterThanOrEqual(6);
    }
    for (const u of UPGRADES_ON_SALE) {
      const direct = VEHICLES.filter((s) => checkInstall(s, [...(u.needs ?? [])], u.id).problems.length === 0);
      expect(direct.length, u.id).toBeGreaterThanOrEqual(5);
    }
  });

  it('charges for the first four parts what the economy file says', () => {
    for (const old of economyJson.upgrades) {
      expect(getUpgrade(old.id)).toMatchObject({ name: old.name, priceCredits: old.costCredits });
    }
  });
});

describe('resolving a vehicle', () => {
  it('leaves all 152 vehicles exactly as they are without parts', () => {
    expect(VEHICLES.length).toBe(152);
    for (const spec of VEHICLES) {
      const r = resolveVehicle(spec, []);
      expect(r.spec).toEqual(spec);
      expect(r.modifiers).toMatchObject({ ...computeUpgradeModifiers([]), fuelBurnMultiplier: 1, radiatorMultiplier: 1, retarderMultiplier: 1, antiRollShare: 0.28, surfaceGrip: {} });
      expect(r.limits).toEqual([]);
    }
  });

  it('keeps the effects of the first four parts, in every combination, on every vehicle', () => {
    for (const spec of VEHICLES) {
      for (const ids of subsets(LEGACY)) {
        const r = resolveVehicle(spec, ids);
        expect(r.spec, `${spec.id} ${ids}`).toEqual(spec);
        const was = computeUpgradeModifiers(ids);
        for (const key of Object.keys(was) as (keyof typeof was)[]) expect(r.modifiers[key]).toBeCloseTo(was[key], 12);
        expect(r.limits).toEqual([]);
      }
    }
  });

  it('does not depend on the order of installation, on repeats or on unknown ids', () => {
    for (const spec of [K650, COACH, TRACTOR]) {
      const ids = fitAll(spec, UPGRADES_ON_SALE.map((u) => u.id));
      expect(ids.length).toBeGreaterThan(7);
      const once = resolveVehicle(spec, ids);
      expect(resolveVehicle(spec, [...ids].reverse())).toEqual(once);
      expect(resolveVehicle(spec, [...ids.slice(3), ...ids, 'part-from-a-newer-version'])).toEqual(once);
    }
  });

  it('never changes the spec it was given', () => {
    const before = structuredClone(K650);
    resolveVehicle(K650, ALL_UPGRADES.map((u) => u.id));
    expect(K650).toEqual(before);
  });

  it('adds mass where the part sits', () => {
    const plates = getUpgrade('ballast-frame-plates')!;
    const { spec } = resolveVehicle(K650, [plates.id]);
    const at = massAnchor(K650, 'frame');
    expect(spec.curbWeightKg).toBe(K650.curbWeightKg + 600);
    for (const axis of ['y', 'z'] as const) {
      const moment = K650.curbWeightKg * K650.centerOfMassOffset[axis] + 600 * at[axis];
      expect(spec.centerOfMassOffset[axis]).toBeCloseTo(moment / (K650.curbWeightKg + 600), 9);
    }
    expect(spec.centerOfMassOffset.y).toBeLessThan(K650.centerOfMassOffset.y);
    // The permitted total weight stays, so the plates come out of the payload.
    expect(spec.maxPayloadKg).toBe(K650.maxPayloadKg - 600);
  });

  it('puts mass on the axle it is sold for', () => {
    const stock = frontAxleShare(TRACTOR);
    expect(frontAxleShare(resolveVehicle(TRACTOR, ['ballast-front-tyre-fill']).spec)).toBeGreaterThan(stock + 0.01);
    expect(frontAxleShare(resolveVehicle(TRACTOR, ['ballast-rear-tyre-fill']).spec)).toBeLessThan(stock - 0.01);
  });

  it('works out gears, axle ratio and low range from the stock gearbox', () => {
    const crawler = resolveVehicle(K650, ['gearbox-crawler-first', 'final-drive-mountain', 'transfer-deep-low']).spec;
    expect(crawler.forwardGearRatios[0]).toBeCloseTo(K650.forwardGearRatios[0] * 1.35, 1);
    expect(crawler.forwardGearRatios.at(-1)).toBe(K650.forwardGearRatios.at(-1));
    expect(crawler.reverseGearRatio).toBeCloseTo(K650.reverseGearRatio * 1.35, 9);
    expect(crawler.finalDriveRatio).toBeCloseTo(K650.finalDriveRatio * 1.12, 9);
    const small = vehicle('fleet-truck-01-cabover-cargo');
    const ten = resolveVehicle(small, ['gearbox-ten-speed']).spec.forwardGearRatios;
    expect(ten).toHaveLength(10);
    expect([ten[0], ten[9]]).toEqual([small.forwardGearRatios[0], small.forwardGearRatios.at(-1)]);
    expect(widestGearStep(ten)).toBeLessThan(widestGearStep(small.forwardGearRatios));
  });

  it('matches the dampers to the springs that are fitted with them', () => {
    const damping = (ids: string[]) => vehicleFigures(resolveVehicle(K650, ids)).find((f) => f.id === 'damping')!.value;
    expect(damping(['dampers-expedition'])).toBeCloseTo(0.65, 3);
    expect(damping(['dampers-expedition', 'suspension_hd'])).toBeCloseTo(0.65, 3);
    expect(damping(['dampers-expedition', 'springs-rear-helper'])).toBeCloseTo(0.65, 3);
  });

  it('gives a two-wheel-drive vehicle all-wheel drive, and a 6x4 a 6x6', () => {
    expect(resolveVehicle(TRACTOR, ['front-drive-tractor']).spec).toMatchObject({ drivetrain: '4x4', axles: [{ driven: true }, { driven: true }] });
    expect(resolveVehicle(K650, ['front-drive-heavy']).spec.drivetrain).toBe('6x6');
  });

  it('holds any mix of parts, even an impossible one from a damaged save, within the limits', () => {
    for (const spec of VEHICLES) {
      const { spec: s, modifiers: m, limits } = resolveVehicle(spec, ALL_UPGRADES.map((u) => u.id));
      expect(validateVehicleSpec(s), spec.id).toEqual([]);
      expect((s.torqueNm * m.powerMultiplier) / spec.torqueNm).toBeLessThanOrEqual(UPGRADE_LIMITS.torqueRatio + 0.001);
      expect(s.redlineRpm / spec.redlineRpm).toBeLessThanOrEqual(1.1);
      expect(m.tractionBonus).toBeLessThanOrEqual(UPGRADE_LIMITS.grip);
      expect(m.brakeCoolingBonus).toBeLessThanOrEqual(UPGRADE_LIMITS.brakeCooling);
      expect(s.maxPayloadKg).toBeGreaterThanOrEqual(Math.floor(spec.maxPayloadKg * 0.5));
      s.axles.forEach((a, i) => {
        const ratio = (a.springStiffnessNPerM * m.springStiffnessMultiplier) / spec.axles[i].springStiffnessNPerM;
        expect(ratio).toBeLessThanOrEqual(1.6001);
        expect(ratio).toBeGreaterThan(0.69);
      });
      expect(Object.values(s).every((v) => typeof v !== 'number' || Number.isFinite(v))).toBe(true);
      expect(limits.length).toBeGreaterThan(0);
    }
  });

  it('works out the parts that wait for a physics input, so only the physics is missing', () => {
    const m = (id: string) => resolveVehicle(K650, [id]).modifiers;
    expect(resolveVehicle(K650, ['fuel-tank-long-range']).spec.fuelCapacityL).toBe(540);
    expect(m('fuel-tank-long-range').fuelBurnMultiplier).toBeCloseTo(360 / 540, 9);
    expect(m('cooling-highland-radiator').radiatorMultiplier).toBe(1.3);
    expect(m('retarder-hydrodynamic').retarderMultiplier).toBe(1.4);
    expect(m('anti-roll-heavy').antiRollShare).toBe(0.4);
    expect(m('tyres-mud-terrain').surfaceGrip).toEqual({ mud: 0.3, gravel: 0.1, water_crossing: 0.1, tarmac: -0.12 });
  });
});

describe('fitment', () => {
  const reasons = (spec: VehicleSpec, on: string[], id: string) => checkInstall(spec, on, id).problems.map((p) => p.message);

  it('explains every refusal', () => {
    expect(reasons(COACH, [], 'gearbox-ten-speed')).toEqual(['Made for trucks. This is a bus.']);
    expect(reasons(vehicle('fleet-bus-31-electric-city'), [], 'turbo_tune')[0]).toMatch(/electric motor/);
    expect(reasons(COACH, [], 'front-drive-tractor')).toEqual(['Made for tractors. This is a bus.']);
    expect(reasons(K650, [], 'gearbox-ten-speed')).toEqual(['The number of gears is 9. This part needs at most 8.']);
    expect(reasons(K650, [], 'front-drive-heavy')).toEqual(['Needs the Deep-Reduction Transfer Case first.']);
    expect(reasons(TRACTOR, [], 'engine-tractor-long-block')[0]).toMatch(/engine torque is \d+ Nm. This part needs at least 801 Nm/);
    expect(reasons(vehicle('fleet-truck-31-army-6x6'), ['transfer-deep-low'], 'front-drive-heavy')).toEqual(['Made for 4x2 and 6x4 vehicles. This one is 6x6.']);
    expect(reasons(K650, ['turbo_tune'], 'turbo_tune')).toEqual(['This part is already fitted.']);
    expect(reasons(K650, [], 'no-such-part')).toEqual(['This part is not in the catalogue.']);
  });

  it('refuses a mix that no vehicle could stand, with the figure', () => {
    const shafts = checkInstall(K650, ['gearbox-crawler-first', 'final-drive-heavy-haul'], 'transfer-deep-low');
    expect(shafts.problems).toEqual([{ code: 'reduction', message: 'First gear in low range would be 2.3 times as short as stock. The axle shafts stand 2.0 times.' }]);
    const small = VEHICLES.find((s) => s.category === 'tractor' && s.torqueNm < 210 && s.torqueNm >= 190)!;
    expect(checkInstall(small, ['engine-tractor-overbore'], 'turbo_tune').problems.map((p) => p.code)).toEqual(['torque']);
  });

  it('refuses ballast that leaves too little payload', () => {
    const light: VehicleSpec = { ...TRACTOR, maxPayloadKg: 500 };
    expect(checkInstall(light, [], 'ballast-rear-tyre-fill').problems.map((p) => p.code)).toContain('payload');
  });

  it('swaps the part in the same slot', () => {
    const check = checkInstall(K650, ['turbo_tune', 'brakes_ceramic'], 'brakes-disc-conversion');
    expect(check.problems).toEqual([]);
    expect(check.replaces?.id).toBe('brakes_ceramic');
    expect(check.installedAfter).toEqual(['turbo_tune', 'brakes-disc-conversion']);
  });

  it('keeps a part on that another one needs', () => {
    const on = ['transfer-deep-low', 'front-drive-heavy'];
    expect(checkRemove(K650, on, 'transfer-deep-low').problems[0].message).toBe('The Driven Front Axle, Heavy Truck needs this part. Remove that one first.');
    expect(checkRemove(K650, on, 'front-drive-heavy').problems).toEqual([]);
  });

  it('lets no accepted combination run into a limit, whatever the order', () => {
    // Deterministic shuffles over all kinds of vehicle.
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const spec of VEHICLES.filter((_, i) => i % 6 === 0)) {
      const order = UPGRADES_ON_SALE.map((u) => ({ id: u.id, k: random() })).sort((a, b) => a.k - b.k).map((u) => u.id);
      let on: readonly string[] = [];
      for (const id of order) {
        const check = checkInstall(spec, on, id);
        if (check.problems.length === 0) on = check.installedAfter;
        else for (const p of check.problems) expect(p.message, `${spec.id} ${id}`).toMatch(/^[A-Z].{12,}\.$/);
      }
      expect(on.length, spec.id).toBeGreaterThan(4);
      expect(resolveVehicle(spec, on).limits, `${spec.id}: ${on}`).toEqual([]);
      const slots = on.map((id) => getUpgrade(id)!.slot);
      expect(new Set(slots).size).toBe(slots.length);
    }
  });
});

describe('comparison', () => {
  it('shows the numbers of the resolver, and nothing for an unchanged vehicle', () => {
    expect(compareConfigurations(K650, ['turbo_tune'], ['turbo_tune']).some((r) => r.changed)).toBe(false);
    const rows = compareConfigurations(K650, [], ['ballast-frame-plates']).filter((r) => r.changed);
    const row = (id: string) => rows.find((r) => r.id === id);
    const { spec } = resolveVehicle(K650, ['ballast-frame-plates']);
    expect(row('curb-weight')).toMatchObject({ before: '9,400 kg', after: `${spec.curbWeightKg.toLocaleString('en-US')} kg`, effect: 'neutral' });
    expect(row('payload')).toMatchObject({ before: '12,000 kg', after: '11,400 kg', effect: 'worse' });
    expect(row('tilt-angle')).toMatchObject({ effect: 'better', source: 'calculated' });
    expect(row('torque')).toBeUndefined();
  });

  it('says what a shorter or taller axle ratio does to the top speed', () => {
    const top = (id: string) => compareConfigurations(K650, [], [id]).find((r) => r.id === 'top-speed')!;
    expect(top('final-drive-heavy-haul')).toMatchObject({ before: `${estimateTopSpeedKmh(K650)} km/h`, effect: 'worse', source: 'calculated' });
    expect(parseInt(top('final-drive-heavy-haul').after, 10) / estimateTopSpeedKmh(K650)).toBeCloseTo(1 / 1.25, 1);
    expect(top('final-drive-highway').effect).toBe('better');
    expect(top('turbo_tune').changed).toBe(false);
  });

  it('shows a change for every part on sale', () => {
    for (const u of UPGRADES_ON_SALE) {
      const needs = [...(u.needs ?? [])];
      const spec = VEHICLES.find((s) => checkInstall(s, needs, u.id).problems.length === 0)!;
      expect(compareConfigurations(spec, needs, [...needs, u.id]).filter((r) => r.changed).length, u.id).toBeGreaterThan(0);
    }
  });
});
