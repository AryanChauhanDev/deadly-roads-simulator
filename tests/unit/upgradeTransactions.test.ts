import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import {
  createDefaultSaveGame, validateAndMigrateSaveGame, type SaveGameV1, type VehicleSpec,
} from '../../src/schemas/index.ts';
import { IndexedDbStore } from '../../src/storage/IndexedDbStore.ts';
import { SaveManager } from '../../src/storage/SaveManager.ts';
import { ALL_UPGRADES, UpgradeWorkshop, getUpgrade, resaleCredits, type UpgradeActionKind } from '../../src/upgrades/index.ts';

const VEHICLES = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;
const [K650, SHERPA] = VEHICLES;
const specOf = (id: string) => VEHICLES.find((v) => v.id === id) ?? K650;
const price = (id: string) => getUpgrade(id)!.priceCredits;

let save: SaveGameV1;
let failing = false;
let writes = 0;
let workshop: UpgradeWorkshop;
const run = (kind: UpgradeActionKind, upgradeId: string, vehicleId = K650.id, revision = save.workshop.revision) =>
  workshop.run({ kind, upgradeId, vehicleId, revision });
const fitted = (id = K650.id) => save.vehicleCustomizations[id].installedUpgrades;
/** Money plus parts at full price: buying and moving parts must not change it. */
const worth = () => save.credits
  + Object.entries(save.workshop.inventory).reduce((s, [id, n]) => s + price(id) * n, 0)
  + Object.values(save.vehicleCustomizations).flatMap((c) => c.installedUpgrades).reduce((s, id) => s + price(id), 0);

beforeEach(() => {
  save = { ...createDefaultSaveGame(), credits: 10_000 };
  failing = false;
  writes = 0;
  workshop = new UpgradeWorkshop({
    save: () => save,
    specOf,
    persist: async () => { writes++; await Promise.resolve(); if (failing) throw new Error('quota'); },
  });
});

describe('workshop transactions', () => {
  it('buys, fits, removes, reuses on another vehicle and sells', async () => {
    expect(await run('buy-and-fit', 'brakes_ceramic')).toEqual({ ok: true, message: 'High-Altitude Sintered Brake Pads is fitted.' });
    expect(save.credits).toBe(10_000 - 950);
    expect(fitted()).toEqual(['brakes_ceramic']);
    await run('remove', 'brakes_ceramic');
    expect(fitted()).toEqual([]);
    expect(save.workshop.inventory).toEqual({ brakes_ceramic: 1 });
    await run('fit', 'brakes_ceramic', SHERPA.id);
    expect(fitted(SHERPA.id)).toEqual(['brakes_ceramic']);
    expect(save.workshop.inventory).toEqual({});
    expect(worth()).toBe(10_000);
    await run('remove', 'brakes_ceramic', SHERPA.id);
    expect(await run('sell', 'brakes_ceramic')).toMatchObject({ ok: true });
    expect(save.credits).toBe(10_000 - 950 + resaleCredits(getUpgrade('brakes_ceramic')!));
    expect(save.workshop.inventory).toEqual({});
    expect(writes).toBe(5);
  });

  it('keeps the replaced part', async () => {
    await run('buy-and-fit', 'brakes_ceramic');
    await run('buy-and-fit', 'brakes-disc-conversion');
    expect(fitted()).toEqual(['brakes-disc-conversion']);
    expect(save.workshop.inventory).toEqual({ brakes_ceramic: 1 });
    expect(worth()).toBe(10_000);
  });

  it.each(['buy', 'buy-and-fit'] as const)('charges a double click on %s once', async (kind) => {
    const revision = save.workshop.revision;
    const results = await Promise.all([run(kind, 'turbo_tune', K650.id, revision), run(kind, 'turbo_tune', K650.id, revision)]);
    // And a third click that arrives after the first has finished but before the screen has been redrawn.
    results.push(await run(kind, 'turbo_tune', K650.id, revision));
    expect(results.map((r) => r.ok)).toEqual([true, false, false]);
    expect(save.credits).toBe(10_000 - 1350);
    expect(worth()).toBe(10_000);
  });

  it('never lets credits go below zero', async () => {
    save.credits = 1349;
    expect(await run('buy-and-fit', 'turbo_tune')).toEqual({ ok: false, reasons: ['This costs 1350 credits. You have 1349.'] });
    save.credits = Number.NaN;
    expect((await run('buy', 'turbo_tune')).ok).toBe(false);
    save.credits = 1350;
    expect((await run('buy-and-fit', 'turbo_tune')).ok).toBe(true);
    expect(save.credits).toBe(0);
    expect(writes).toBe(1);
  });

  it.each([
    ['a part that does not fit', 'buy-and-fit', 'gearbox-ten-speed'],
    ['buying a part that does not fit for the store', 'buy', 'gearbox-ten-speed'],
    ['a part that is not out yet', 'buy', 'retarder-hydrodynamic'],
    ['an unknown part', 'buy', 'no-such-part'],
    ['fitting a part you do not own', 'fit', 'turbo_tune'],
    ['selling a part you do not own', 'sell', 'turbo_tune'],
    ['removing a part that is not on', 'remove', 'turbo_tune'],
  ] as const)('changes nothing when refusing %s', async (_name, kind, id) => {
    const before = structuredClone(save);
    const result = await run(kind, id);
    expect(result.ok).toBe(false);
    expect(save).toEqual(before);
    expect(writes).toBe(0);
  });

  it('refuses a vehicle it does not know instead of working on another one', async () => {
    expect((await run('buy-and-fit', 'turbo_tune', 'no-such-vehicle')).ok).toBe(false);
    expect(fitted()).toEqual([]);
  });

  it('takes a purchase back when the save fails, and only the purchase', async () => {
    await run('buy-and-fit', 'brakes_ceramic');
    failing = true;
    const pending = run('buy-and-fit', 'brakes-disc-conversion');
    save.credits += 300; // a reward arrives while the save is being written
    const result = await pending;
    expect(result.ok ? '' : result.reasons[0]).toMatch(/could not be saved.*no credits were taken/);
    expect(save.credits).toBe(10_000 - 950 + 300);
    expect(fitted()).toEqual(['brakes_ceramic']);
    expect(save.workshop.inventory).toEqual({});
    failing = false;
    expect((await run('buy-and-fit', 'brakes-disc-conversion')).ok).toBe(true);
  });

  it.each(['remove', 'sell'] as const)('does not lose a part when the save fails during %s', async (kind) => {
    await run('buy', 'turbo_tune');
    if (kind === 'remove') await run('fit', 'turbo_tune');
    const before = structuredClone(save);
    failing = true;
    expect((await run(kind, 'turbo_tune')).ok).toBe(false);
    expect({ ...save, workshop: { ...save.workshop, revision: 0 } }).toEqual({ ...before, workshop: { ...before.workshop, revision: 0 } });
  });
});

describe('attacks on the workshop', () => {
  it('leaves no debt when a sale cannot be saved and its credits are already spent', async () => {
    await run('buy', 'turbo_tune');
    save.credits = 0;
    failing = true;
    const pending = run('sell', 'turbo_tune');
    save.credits -= 800; // a repair, paid from the 810 of the sale while the save is being written
    const result = await pending;
    expect(save.credits).toBe(10);
    expect(save.workshop.inventory).toEqual({});
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.message).toMatch(/not been saved yet/);
  });

  it('never makes credits or parts, over 4000 random jobs with failing saves and double clicks', async () => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];
    const kinds: UpgradeActionKind[] = ['buy', 'buy-and-fit', 'fit', 'remove', 'sell'];
    save.vehicleCustomizations[K650.id].installedUpgrades = ['part-from-later'];
    const known = (ids: readonly string[]) => ids.filter((id) => id !== 'part-from-later');
    const owned = () => [
      ...Object.entries(save.workshop.inventory).flatMap(([id, n]) => Array<string>(n).fill(id)),
      ...Object.values(save.vehicleCustomizations).flatMap((c) => known(c.installedUpgrades)),
    ].sort();
    const done = { ok: 0, refused: 0 };
    for (let i = 0; i < 4000; i++) {
      if (random() < 0.02) save.credits += 3000; // a mission pays out
      const kind = pick(kinds);
      const id = pick(ALL_UPGRADES).id;
      const [credits, parts] = [save.credits, owned()];
      failing = random() < 0.15;
      const revision = save.workshop.revision;
      const vehicleId = pick([K650, SHERPA]).id;
      const [first, second] = await Promise.all([run(kind, id, vehicleId, revision), run(kind, id, vehicleId, revision)]);
      expect(second.ok).toBe(false);
      done[first.ok ? 'ok' : 'refused']++;
      const bought = first.ok && kind.startsWith('buy');
      const sold = first.ok && kind === 'sell';
      expect(save.credits).toBe(credits - (bought ? price(id) : 0) + (sold ? resaleCredits(getUpgrade(id)!) : 0));
      expect(save.credits).toBeGreaterThanOrEqual(0);
      const want = [...parts, ...(bought ? [id] : [])];
      if (sold) want.splice(want.indexOf(id), 1);
      expect(owned()).toEqual(want.sort());
      for (const spec of [K650, SHERPA]) {
        const slots = known(fitted(spec.id)).map((p) => getUpgrade(p)!.slot);
        expect(new Set(slots).size).toBe(slots.length);
      }
    }
    expect(fitted()).toContain('part-from-later');
    expect(done.ok).toBeGreaterThan(300);
    expect(validateAndMigrateSaveGame(structuredClone(save))).toEqual(save);
  });

  it('asks to clear the place when a damaged save has two parts in it', async () => {
    save.vehicleCustomizations[K650.id].installedUpgrades = ['tires_allterrain', 'tyres-siped-regional'];
    save.workshop.inventory = { tires_allterrain: 1 };
    const third = await run('fit', 'tires_allterrain');
    expect(third.ok).toBe(false);
    await run('remove', 'tyres-siped-regional');
    expect(fitted()).toEqual(['tires_allterrain']);
    save.vehicleCustomizations[K650.id].installedUpgrades = ['brakes_ceramic', 'brakes-vented-drums'];
    const result = await run('buy-and-fit', 'brakes-disc-conversion');
    expect(result.ok ? '' : result.reasons[0]).toBe('Two parts share the place of this one. Take off the High-Altitude Sintered Brake Pads or the Ribbed Brake Drums first.');
  });
});

describe('saves', () => {
  let seq = 0;
  const manager = (store: IndexedDbStore) => new SaveManager(store, 'slot');

  it('stores the payment and the part together', async () => {
    const store = new IndexedDbStore(`upgrades-${++seq}`);
    const saves = manager(store);
    const real = new UpgradeWorkshop({ save: () => save, specOf, persist: () => saves.save(save) });
    await real.run({ kind: 'buy-and-fit', upgradeId: 'springs-rear-helper', vehicleId: K650.id, revision: 0 });
    await real.run({ kind: 'buy', upgradeId: 'turbo_tune', vehicleId: K650.id, revision: 1 });
    const loaded = await manager(store).load();
    expect(loaded.credits).toBe(10_000 - 900 - 1350);
    expect(loaded.vehicleCustomizations[K650.id].installedUpgrades).toEqual(['springs-rear-helper']);
    expect(loaded.workshop).toEqual({ revision: 2, inventory: { turbo_tune: 1 } });
    await store.close();
  });

  it('loads a save from before the workshop with its upgrades and credits unchanged', () => {
    const { workshop: _none, ...old } = createDefaultSaveGame();
    old.credits = 4321;
    old.vehicleCustomizations['garuda-k650'].installedUpgrades = ['turbo_tune', 'tires_allterrain'];
    const loaded = validateAndMigrateSaveGame(structuredClone(old))!;
    expect(loaded).toEqual({ ...old, workshop: { revision: 0, inventory: {} } });
  });

  it('keeps parts it does not know, from a newer version of the game', () => {
    const newer = { ...createDefaultSaveGame(), workshop: { revision: 3, inventory: { 'part-from-later': 2 } } };
    expect(validateAndMigrateSaveGame(newer)!.workshop).toEqual(newer.workshop);
  });

  it('gives a vehicle without a list of parts an empty one', () => {
    const old = createDefaultSaveGame();
    delete (old.vehicleCustomizations[K650.id] as { installedUpgrades?: string[] }).installedUpgrades;
    const loaded = validateAndMigrateSaveGame(old)!;
    expect(loaded.vehicleCustomizations[K650.id]).toEqual({ paintHex: '#d97706', accentHex: '#1f2937', driveHand: 'RHD', installedUpgrades: [] });
  });

  it.each([null, 'red', { installedUpgrades: 'turbo_tune' }, { installedUpgrades: null }, { installedUpgrades: [{ id: 'turbo_tune' }] }])(
    'treats damaged vehicle parts (%j) as a damaged save, so the backup is used', (broken) => {
      const save = { ...createDefaultSaveGame(), vehicleCustomizations: { [K650.id]: broken } };
      expect(validateAndMigrateSaveGame(save)).toBeNull();
    },
  );

  it.each([null, { revision: 1 }, { revision: 1, inventory: { turbo_tune: -1 } }, { revision: 1, inventory: { turbo_tune: 0.5 } }, { revision: NaN, inventory: {} }])(
    'treats a damaged store (%j) as a damaged save, so the backup is used', (broken) => {
      expect(validateAndMigrateSaveGame({ ...createDefaultSaveGame(), workshop: broken })).toBeNull();
    },
  );
});
