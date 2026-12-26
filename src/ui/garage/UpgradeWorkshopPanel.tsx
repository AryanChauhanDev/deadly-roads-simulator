import React, { useMemo, useState } from 'react';
import type { GarageUpgradeId, SaveGameV1, VehicleSpec } from '../../schemas/index.ts';
import {
  UPGRADES_ON_SALE, checkInstall, checkRemove, checkVehicle, compareConfigurations, getUpgrade, resaleCredits,
  type UpgradeAction, type UpgradeActionKind, type UpgradeDefinition, type UpgradeOutcome, type UpgradeSlot,
} from '../../upgrades/index.ts';
import './upgradeWorkshop.css';

export interface UpgradeWorkshopPanelProps {
  /** The vehicle as it left the factory; its parts are in the save. */
  vehicle: VehicleSpec;
  saveGame: SaveGameV1;
  onAction: (action: UpgradeAction) => Promise<UpgradeOutcome>;
  /** Defaults to everything on sale. */
  offered?: readonly UpgradeDefinition[];
  /** What the player may do with a part. */
  actions?: readonly UpgradeActionKind[];
}

type Group = 'engine' | 'driveline' | 'suspension' | 'tyres-brakes' | 'chassis';
const GROUPS: ReadonlyArray<{ id: Group; label: string; slots: readonly UpgradeSlot[] }> = [
  { id: 'engine', label: 'Engine', slots: ['engine', 'engine-tune', 'cooling', 'fuel-tank'] },
  { id: 'driveline', label: 'Gearbox and axles', slots: ['gearbox', 'transfer-case', 'final-drive', 'front-drive', 'retarder'] },
  { id: 'suspension', label: 'Suspension', slots: ['springs', 'dampers', 'anti-roll'] },
  { id: 'tyres-brakes', label: 'Tyres and brakes', slots: ['tyres', 'brakes', 'brake-cooling'] },
  { id: 'chassis', label: 'Frame and ballast', slots: ['frame', 'ballast-front', 'ballast-rear'] },
];
const ALL_ACTIONS: readonly UpgradeActionKind[] = ['buy-and-fit', 'buy', 'fit', 'remove', 'sell'];
const credits = (n: number) => `${n.toLocaleString('en-US')} CR`;

const Comparison: React.FC<{ vehicle: VehicleSpec; now: readonly GarageUpgradeId[]; then: readonly GarageUpgradeId[]; removing: boolean }> = ({
  vehicle, now, then, removing,
}) => {
  const rows = compareConfigurations(vehicle, now, then).filter((row) => row.changed);
  if (rows.length === 0) return <p>No figure changes.</p>;
  return (
    <table className="dr-ws-compare" data-testid="workshop-compare">
      <thead>
        <tr><th scope="col">Figure</th><th scope="col">Now</th><th scope="col">{removing ? 'Without' : 'With it'}</th></tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} data-figure={row.id}>
            <th scope="row">{row.label}{row.source === 'calculated' && <abbr title="Calculated from the vehicle's numbers, not measured on the road"> calc.</abbr>}</th>
            <td>{row.before}</td>
            <td className={`is-${row.effect}`}>
              {row.after}
              {row.effect !== 'neutral' && <span className="dr-ws-sr"> ({row.effect})</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

export const UpgradeWorkshopPanel: React.FC<UpgradeWorkshopPanelProps> = ({
  vehicle, saveGame, onAction, offered = UPGRADES_ON_SALE, actions = ALL_ACTIONS,
}) => {
  const [showUnfit, setShowUnfit] = useState(false);
  /** The part being looked at. Nothing is bought or changed by opening it. */
  const [open, setOpen] = useState<{ vehicleId: string; upgradeId: GarageUpgradeId } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const installed = saveGame.vehicleCustomizations[vehicle.id]?.installedUpgrades;
  const { inventory } = saveGame.workshop;
  // Taken when the screen is drawn: a second click carries the old number and is turned away.
  const { revision } = saveGame.workshop;

  const entries = useMemo(() => {
    const on = installed ?? [];
    const ids = new Set(on);
    // Owned parts stay in the list even when they are no longer sold.
    const owned = [...on, ...Object.keys(inventory)].map(getUpgrade).filter((u) => u !== undefined);
    return [...new Set([...offered, ...owned])].map((upgrade) => {
      const fitted = ids.has(upgrade.id);
      return {
        upgrade,
        fitted,
        stored: inventory[upgrade.id] ?? 0,
        made: checkVehicle(vehicle, upgrade).length === 0,
        check: fitted ? checkRemove(vehicle, on, upgrade.id) : checkInstall(vehicle, on, upgrade.id),
      };
    });
  }, [vehicle, installed, inventory, offered]);

  const act = async (kind: UpgradeActionKind, upgradeId: GarageUpgradeId) => {
    setBusy(true);
    try {
      const outcome = await onAction({ kind, vehicleId: vehicle.id, upgradeId, revision });
      setNotice({ ok: outcome.ok, text: outcome.ok ? outcome.message : outcome.reasons.join(' ') });
      if (outcome.ok) setOpen(null);
    } catch {
      setNotice({ ok: false, text: 'The workshop could not do that. Nothing was changed.' });
    } finally {
      setBusy(false);
    }
  };

  const visible = entries.filter((e) => e.made || e.fitted || e.stored > 0 || showUnfit);
  const hiddenCount = entries.filter((e) => !(e.made || e.fitted || e.stored > 0)).length;

  return (
    <div className="dr-ws" data-testid="upgrade-workshop">
      <p className="dr-ws-notice" role="status" data-testid="workshop-notice" data-ok={notice?.ok}>{notice?.text}</p>
      {GROUPS.map((group) => {
        const parts = visible.filter((e) => group.slots.includes(e.upgrade.slot));
        if (parts.length === 0) return null;
        return (
          <section key={group.id} aria-label={group.label}>
            <h4>{group.label}</h4>
            {parts.map(({ upgrade, fitted, stored, made, check }) => {
              const isOpen = open?.vehicleId === vehicle.id && open.upgradeId === upgrade.id;
              const blocked = check.problems.length > 0;
              const short = upgrade.priceCredits - saveGame.credits;
              const button = (kind: UpgradeActionKind, label: string, testId: string, disabled = false) =>
                actions.includes(kind) && (
                  <button type="button" className={`dr-btn dr-btn-sm${kind === 'buy-and-fit' || kind === 'fit' ? ' dr-btn-primary' : ''}`}
                    data-testid={`${testId}-${upgrade.id}`} disabled={busy || disabled} onClick={() => void act(kind, upgrade.id)}>
                    {label}
                  </button>
                );
              return (
                <article key={upgrade.id} className={`dr-gar-upgrade${fitted ? ' is-fitted' : ''}`} data-testid={`garage-upgrade-${upgrade.id}`}>
                  <button type="button" className="dr-ws-head" aria-expanded={isOpen} data-testid={`garage-compare-${upgrade.id}`}
                    onClick={() => setOpen(isOpen ? null : { vehicleId: vehicle.id, upgradeId: upgrade.id })}>
                    <strong>{upgrade.name}</strong>
                    <span className="dr-mono">
                      {fitted ? 'Fitted' : stored > 0 ? `${stored} in store` : !made ? 'Does not fit' : credits(upgrade.priceCredits)}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="dr-ws-body">
                      <p>{upgrade.description}</p>
                      {blocked
                        ? <ul className="dr-ws-reasons" data-testid="workshop-reasons">{check.problems.map((p) => <li key={p.message}>{p.message}</li>)}</ul>
                        : <Comparison vehicle={vehicle} now={installed ?? []} then={check.installedAfter} removing={fitted} />}
                      {check.replaces && !blocked && <p>Takes the place of the {check.replaces.name}, which goes into your store.</p>}
                      <div className="dr-gar-row">
                        {fitted && button('remove', 'Take off, keep in store', 'garage-remove', blocked)}
                        {!fitted && stored > 0 && button('fit', 'Fit from store', 'garage-fit', blocked)}
                        {!fitted && stored === 0 && made && button('buy-and-fit',
                          short > 0 ? `${credits(upgrade.priceCredits)} · ${short.toLocaleString('en-US')} short` : `Fit for ${credits(upgrade.priceCredits)}`,
                          'garage-install', blocked || short > 0)}
                        {!fitted && stored === 0 && made && button('buy', 'Buy for the store', 'garage-buy', short > 0)}
                        {stored > 0 && button('sell', `Sell for ${credits(resaleCredits(upgrade))}`, 'garage-sell')}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        );
      })}
      {hiddenCount > 0 && (
        <label className="dr-ws-toggle">
          <input type="checkbox" checked={showUnfit} data-testid="workshop-show-unfit" onChange={(e) => setShowUnfit(e.target.checked)} />
          Also show {hiddenCount} parts that are not made for this vehicle
        </label>
      )}
    </div>
  );
};
