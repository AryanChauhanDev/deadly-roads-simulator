import upgradesJson from '../schemas/data/upgrades.json' with { type: 'json' };
import type { GarageUpgradeId } from '../schemas/index.ts';
import { UPGRADE_SLOTS, type UpgradeDefinition, type UpgradeEffects } from './types.ts';

/**
 * Effects the resolver already works out but HeavyVehiclePhysics does not read
 * yet. Parts that use one are not offered. Remove an effect from this list in
 * the same change that makes the physics use it; its parts then appear, and
 * tests/integration/havokUpgrades.test.ts checks each of them on the road.
 *
 * fuelCapacityL also needs vehicleFuelPct rescaled when a tank is changed: the
 * save counts fuel in percent, so a full small tank would become a full big one.
 */
export const AWAITED_EFFECTS: ReadonlySet<keyof UpgradeEffects> = new Set([
  'fuelCapacityL',
  'radiatorRatio',
  'retarderRatio',
  'antiRollShare',
  'surfaceGrip',
]);

/** Every defined part, in the order in which parts are applied. */
export const ALL_UPGRADES: readonly UpgradeDefinition[] = (
  upgradesJson as unknown as { upgrades: UpgradeDefinition[] }
).upgrades.slice().sort((a, b) => UPGRADE_SLOTS.indexOf(a.slot) - UPGRADE_SLOTS.indexOf(b.slot));

const BY_ID = new Map(ALL_UPGRADES.map((u) => [u.id, u]));

export function getUpgrade(id: GarageUpgradeId): UpgradeDefinition | undefined {
  return BY_ID.get(id);
}

export function isOnSale(upgrade: UpgradeDefinition): boolean {
  return !(Object.keys(upgrade.effects) as (keyof UpgradeEffects)[]).some((key) => AWAITED_EFFECTS.has(key));
}

/** The parts a player can see and buy. */
export const UPGRADES_ON_SALE: readonly UpgradeDefinition[] = ALL_UPGRADES.filter(isOnSale);

/** What the workshop pays for a used part. Always less than the price. */
export function resaleCredits(upgrade: UpgradeDefinition): number {
  return Math.floor(upgrade.priceCredits * 0.6);
}
