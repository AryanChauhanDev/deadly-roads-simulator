import type { GarageUpgradeId, SaveGameV1, VehicleSpec } from '../schemas/index.ts';
import { getUpgrade, isOnSale, resaleCredits } from './catalogue.ts';
import { checkInstall, checkRemove, checkVehicle } from './fitment.ts';

export type UpgradeActionKind =
  | 'buy-and-fit'
  /** Buy into the store without fitting. */
  | 'buy'
  /** Fit from the store. */
  | 'fit'
  /** Take off into the store. */
  | 'remove'
  /** Sell from the store. */
  | 'sell';

export interface UpgradeAction {
  kind: UpgradeActionKind;
  vehicleId: string;
  upgradeId: GarageUpgradeId;
  /** SaveGameV1.workshop.revision on the screen the player clicked. */
  revision: number;
}

export type UpgradeOutcome =
  | { ok: true; message: string }
  | { ok: false; reasons: readonly string[] };

/** What one action changes, worked out before anything is touched. */
export interface UpgradeChange {
  creditsDelta: number;
  inventoryDelta: Record<GarageUpgradeId, number>;
  installedBefore: readonly GarageUpgradeId[];
  installedAfter: readonly GarageUpgradeId[];
  message: string;
}

type Plan = { ok: true; change: UpgradeChange } | { ok: false; reasons: readonly string[] };

export function planUpgradeAction(save: SaveGameV1, spec: VehicleSpec, action: UpgradeAction): Plan {
  const refuse = (...reasons: string[]): Plan => ({ ok: false, reasons });
  if (action.revision !== save.workshop.revision) {
    return refuse('The workshop has just finished another job. Look again before you confirm.');
  }
  const upgrade = getUpgrade(action.upgradeId);
  if (!upgrade) return refuse('This part is not in the catalogue.');
  const { id, name, priceCredits } = upgrade;
  const installed = save.vehicleCustomizations[spec.id]?.installedUpgrades ?? [];
  const stored = save.workshop.inventory[id] ?? 0;

  const buys = action.kind === 'buy' || action.kind === 'buy-and-fit';
  if (buys && !isOnSale(upgrade)) return refuse('This part is not available yet.');
  if (buys && !(save.credits >= priceCredits)) {
    return refuse(`This costs ${priceCredits} credits. You have ${save.credits}.`);
  }
  if ((action.kind === 'fit' || action.kind === 'sell') && stored < 1) {
    return refuse('There is none of this part in your store.');
  }

  const done = (change: Partial<UpgradeChange> & { message: string }): Plan => ({
    ok: true,
    change: { creditsDelta: 0, inventoryDelta: {}, installedBefore: installed, installedAfter: installed, ...change },
  });
  switch (action.kind) {
    case 'buy': {
      const misfit = checkVehicle(spec, upgrade);
      if (misfit.length > 0) return refuse(...misfit.map((p) => p.message));
      return done({ creditsDelta: -priceCredits, inventoryDelta: { [id]: 1 }, message: `${name} is in your store.` });
    }
    case 'sell': {
      const credits = resaleCredits(upgrade);
      return done({ creditsDelta: credits, inventoryDelta: { [id]: -1 }, message: `${name} sold for ${credits} credits.` });
    }
    case 'remove': {
      const check = checkRemove(spec, installed, id);
      if (check.problems.length > 0) return refuse(...check.problems.map((p) => p.message));
      return done({ inventoryDelta: { [id]: 1 }, installedAfter: check.installedAfter, message: `${name} is off and in your store.` });
    }
    case 'fit':
    case 'buy-and-fit': {
      const check = checkInstall(spec, installed, id);
      if (check.problems.length > 0) return refuse(...check.problems.map((p) => p.message));
      const inventoryDelta: Record<GarageUpgradeId, number> = {};
      if (action.kind === 'fit') inventoryDelta[id] = -1;
      if (check.replaces) inventoryDelta[check.replaces.id] = 1;
      return done({
        creditsDelta: action.kind === 'fit' ? 0 : -priceCredits,
        inventoryDelta,
        installedAfter: check.installedAfter,
        message: check.replaces ? `${name} is fitted. The ${check.replaces.name} is in your store.` : `${name} is fitted.`,
      });
    }
  }
}

/** Writes a change into the live save in one go; nothing can run in between. */
function apply(save: SaveGameV1, spec: VehicleSpec, change: UpgradeChange, direction: 1 | -1): void {
  const inventory = { ...save.workshop.inventory };
  for (const [id, delta] of Object.entries(change.inventoryDelta)) {
    const count = (inventory[id] ?? 0) + delta * direction;
    if (count > 0) inventory[id] = count;
    else delete inventory[id];
  }
  save.credits += change.creditsDelta * direction;
  save.workshop = { revision: save.workshop.revision + 1, inventory };
  if (change.installedAfter !== change.installedBefore) {
    const custom = save.vehicleCustomizations[spec.id] ?? {
      paintHex: spec.primaryColor,
      accentHex: spec.accentColor,
      driveHand: spec.defaultDriveHand,
      installedUpgrades: [],
    };
    save.vehicleCustomizations = {
      ...save.vehicleCustomizations,
      [spec.id]: { ...custom, installedUpgrades: [...(direction === 1 ? change.installedAfter : change.installedBefore)] },
    };
  }
}

export interface WorkshopPorts {
  /** The live save; the workshop changes it in place. */
  save(): SaveGameV1;
  specOf(vehicleId: string): VehicleSpec;
  /** Stores the live save. Rejects when it could not be stored. */
  persist(): Promise<unknown>;
}

/**
 * Buys, fits, removes and sells parts. Credits, store and fitted parts change
 * together and are stored in one record, so neither the running game nor the
 * saved one can hold the payment without the part. If the save fails, this
 * action alone is taken back; credits earned meanwhile stay, and a sale whose
 * credits are already spent stands.
 */
export class UpgradeWorkshop {
  private busy = false;

  constructor(private readonly ports: WorkshopPorts) {}

  public async run(action: UpgradeAction): Promise<UpgradeOutcome> {
    if (this.busy) return { ok: false, reasons: ['The workshop is still finishing the last job.'] };
    const save = this.ports.save();
    const spec = this.ports.specOf(action.vehicleId);
    if (spec.id !== action.vehicleId) return { ok: false, reasons: ['This vehicle is not in your fleet.'] };
    const plan = planUpgradeAction(save, spec, action);
    if (!plan.ok) return plan;

    this.busy = true;
    apply(save, spec, plan.change, 1);
    try {
      await this.ports.persist();
      return { ok: true, message: plan.change.message };
    } catch {
      // A new game may have started while the write was running; it has nothing to take back.
      if (this.ports.save() === save) {
        if (save.credits < plan.change.creditsDelta) {
          // The money of this sale is already spent. Taking it back would leave a debt, so the sale stands.
          return { ok: true, message: `${plan.change.message} It has not been saved yet; the next save will include it.` };
        }
        apply(save, spec, plan.change, -1);
      }
      return { ok: false, reasons: ['Your progress could not be saved, so nothing was changed and no credits were taken.'] };
    } finally {
      this.busy = false;
    }
  }
}
