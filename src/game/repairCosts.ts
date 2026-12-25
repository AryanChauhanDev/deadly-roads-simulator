import { OUTER_DAMAGE_COMPONENTS } from '../physics/ComponentDamageSystem.ts';
import {
  ALL_DAMAGE_COMPONENT_IDS,
  type DamageComponentId,
  type VehicleDamageState,
  type VehicleSpec,
} from '../schemas/index.ts';

const MIDDLE_AXLE_PARTS: readonly DamageComponentId[] = [
  'suspension_ml', 'suspension_mr', 'wheel_ml', 'wheel_mr',
];
/** A new tyre costs as much as repairing this share of a component. */
const TYRE_COST_PCT = 15;

export function componentRepairCost(healthRatio: number, costPerPct: number): number {
  const missingPct = (1 - Math.max(0, Math.min(1, healthRatio))) * 100;
  return missingPct < 0.1 ? 0 : Math.max(1, Math.ceil(missingPct * costPerPct));
}

/** One price list for the garage screen and for what is really charged. */
export function computeRepairCosts(
  spec: VehicleSpec,
  health: VehicleDamageState,
  internalDamage: boolean,
  costPerPct: number,
): { componentIds: DamageComponentId[]; tyres: number; total: number } {
  const componentIds = ALL_DAMAGE_COMPONENT_IDS.filter(
    (id) =>
      (internalDamage || OUTER_DAMAGE_COMPONENTS.includes(id)) &&
      (spec.axles.length >= 3 || !MIDDLE_AXLE_PARTS.includes(id)),
  );
  const parts = componentIds.reduce(
    (sum, id) => sum + componentRepairCost(health.components[id] ?? 1, costPerPct),
    0,
  );
  const tyres = !internalDamage
    ? 0
    : (health.tyres ?? []).reduce((sum, tyre) => {
        const used = tyre.leaking ? 1 : Math.max(tyre.wear, tyre.carcass);
        return sum + (used < 0.05 ? 0 : Math.ceil(used * TYRE_COST_PCT * costPerPct));
      }, 0);
  return { componentIds, tyres, total: parts + tyres };
}
