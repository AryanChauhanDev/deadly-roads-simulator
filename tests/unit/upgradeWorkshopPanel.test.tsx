// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import economyJson from '../../src/schemas/data/economy.json' with { type: 'json' };
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import { createDefaultSaveGame, type EconomyConfigSpec, type SaveGameV1, type VehicleSpec } from '../../src/schemas/index.ts';
import { GarageModal } from '../../src/ui/GarageModal.tsx';
import { UpgradeWorkshop, resolveVehicle, type UpgradeAction } from '../../src/upgrades/index.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const VEHICLES = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;
const [K650] = VEHICLES;
const noop = () => undefined;
let unmount: () => void = noop;
afterEach(() => { unmount(); document.body.innerHTML = ''; });

/** The garage on its upgrade tab, wired to a real workshop as the game does it. */
function garage(options: { credits?: number; installed?: string[]; wired?: boolean; failing?: boolean; onInstall?: () => void } = {}) {
  const save: SaveGameV1 = { ...createDefaultSaveGame(), credits: options.credits ?? 9000 };
  save.vehicleCustomizations[K650.id].installedUpgrades = options.installed ?? [];
  const workshop = new UpgradeWorkshop({
    save: () => save,
    specOf: (id) => VEHICLES.find((v) => v.id === id) ?? K650,
    persist: () => (options.failing ? Promise.reject(new Error('quota')) : Promise.resolve()),
  });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const actions: UpgradeAction[] = [];
  const render = () => root.render(
    <GarageModal isOpen saveGame={{ ...save }} vehicles={VEHICLES} economy={economyJson as EconomyConfigSpec}
      onSelectVehicle={noop} onUpdateCustomization={noop} onRepairComponent={noop} onRepairAll={noop} onRefuel={noop}
      onInstallUpgrade={options.onInstall ?? noop} onClose={noop}
      onUpgradeAction={options.wired === false ? undefined : async (action) => {
        actions.push(action);
        const outcome = await workshop.run(action);
        render();
        return outcome;
      }} />,
  );
  act(render);
  unmount = () => act(() => root.unmount());
  const find = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = (id: string) => act(async () => find(id)!.click());
  act(() => find('garage-tab-service')!.click());
  return { save, host, find, click, actions, text: (id: string) => find(id)?.textContent ?? '' };
}
const cell = (host: HTMLElement, figure: string) =>
  [...host.querySelectorAll(`[data-figure="${figure}"] td`)].map((td) => td.textContent);

describe('garage upgrade tab', () => {
  it('shows the vehicle as it is and as it would be, and changes nothing by showing it', async () => {
    const g = garage();
    const before = structuredClone(g.save);
    await g.click('garage-compare-ballast-frame-plates');
    const { spec } = resolveVehicle(K650, ['ballast-frame-plates']);
    expect(cell(g.host, 'curb-weight')).toEqual(['9,400 kg', `${spec.curbWeightKg.toLocaleString('en-US')} kg`]);
    expect(cell(g.host, 'payload')).toEqual(['12,000 kg', '11,400 kg (worse)']);
    expect(cell(g.host, 'torque')).toEqual([]);
    await g.click('garage-compare-ballast-frame-plates');
    expect(g.find('workshop-compare')).toBeNull();
    expect(g.save).toEqual(before);
    expect(g.actions).toEqual([]);
  });

  it('buys, takes off and sells', async () => {
    const g = garage();
    await g.click('garage-compare-turbo_tune');
    expect(cell(g.host, 'power')).toEqual(['540 HP', '621 HP (better)']);
    await g.click('garage-install-turbo_tune');
    expect(g.save.credits).toBe(9000 - 1350);
    expect(g.text('workshop-notice')).toContain('is fitted');
    expect(g.text('garage-compare-turbo_tune')).toContain('Fitted');
    expect(g.host.querySelector('.dr-gar-stats')!.textContent).toContain('621 HP');
    await g.click('garage-compare-turbo_tune');
    expect(cell(g.host, 'power')).toEqual(['621 HP', '540 HP (worse)']);
    await g.click('garage-remove-turbo_tune');
    expect(g.text('garage-compare-turbo_tune')).toContain('1 in store');
    await g.click('garage-compare-turbo_tune');
    await g.click('garage-sell-turbo_tune');
    expect(g.save.credits).toBe(9000 - 1350 + 810);
  });

  it('shows the top speed of the vehicle with its parts', async () => {
    const speed = (g: ReturnType<typeof garage>) => Number(/Top speed(\d+) km\/h/.exec(g.host.querySelector('.dr-gar-stats')!.textContent!)![1]);
    const stock = speed(garage());
    unmount();
    const g = garage({ installed: ['final-drive-heavy-haul'] });
    expect(speed(g) / stock).toBeCloseTo(1 / 1.25, 1);
  });

  it('charges a double click once', async () => {
    const g = garage();
    await g.click('garage-compare-turbo_tune');
    const button = g.find('garage-buy-turbo_tune')!;
    await act(async () => { button.click(); button.click(); });
    expect(g.save.credits).toBe(9000 - 1350);
    expect(g.save.workshop.inventory).toEqual({ turbo_tune: 1 });
  });

  it('gives the reason when a part cannot be fitted', async () => {
    const g = garage();
    await g.click('garage-compare-front-drive-heavy');
    expect(g.text('workshop-reasons')).toBe('Needs the Deep-Reduction Transfer Case first.');
    expect(g.find('garage-install-front-drive-heavy')).toHaveProperty('disabled', true);
    expect(g.find('garage-upgrade-gearbox-ten-speed')).toBeNull();
    await g.click('workshop-show-unfit');
    await g.click('garage-compare-gearbox-ten-speed');
    expect(g.text('workshop-reasons')).toBe('The number of gears is 9. This part needs at most 8.');
    expect(g.find('garage-install-gearbox-ten-speed')).toBeNull();
  });

  it('says how much money is missing', async () => {
    const g = garage({ credits: 1000 });
    await g.click('garage-compare-turbo_tune');
    expect(g.text('garage-install-turbo_tune')).toBe('1,350 CR · 350 short');
    expect(g.find('garage-install-turbo_tune')).toHaveProperty('disabled', true);
  });

  it('tells the player that a failed save took nothing', async () => {
    const g = garage({ failing: true });
    await g.click('garage-compare-turbo_tune');
    await g.click('garage-install-turbo_tune');
    expect(g.text('workshop-notice')).toContain('no credits were taken');
    expect(g.find('workshop-notice')!.dataset.ok).toBe('false');
    expect(g.save.credits).toBe(9000);
    expect(g.text('garage-compare-turbo_tune')).toContain('1,350 CR');
  });

  it('never lists a part the physics does not use yet', async () => {
    const g = garage();
    await g.click('workshop-show-unfit');
    expect(g.host.querySelectorAll('[data-testid^="garage-upgrade-"]').length).toBeGreaterThan(30);
    for (const id of ['fuel-tank-long-range', 'retarder-hydrodynamic', 'tyres-mud-terrain']) {
      expect(g.find(`garage-upgrade-${id}`)).toBeNull();
    }
  });

  it('offers only the first four parts to a game that is not connected to the workshop', async () => {
    const onInstall = vi.fn();
    const g = garage({ wired: false, onInstall });
    expect(g.host.querySelectorAll('[data-testid^="garage-upgrade-"]').length).toBe(4);
    await g.click('garage-compare-suspension_hd');
    expect(g.find('garage-buy-suspension_hd')).toBeNull();
    await g.click('garage-install-suspension_hd');
    expect(onInstall).toHaveBeenCalledWith(K650.id, 'suspension_hd');
  });
});
