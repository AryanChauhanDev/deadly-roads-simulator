import type { GarageUpgradeId, VehicleCategory, VehicleSpec } from '../schemas/index.ts';
import { getUpgrade, isOnSale } from './catalogue.ts';
import { resolveVehicle } from './resolver.ts';
import type { FitDimension, LimitId, UpgradeDefinition } from './types.ts';

export type FitProblemCode =
  | 'unknown' | 'not-available' | 'category' | 'vehicle' | 'axles' | 'drivetrain' | 'size'
  | 'already-fitted' | 'not-fitted' | 'needs' | 'conflict' | 'needed-by' | LimitId;

export interface FitProblem {
  code: FitProblemCode;
  /** A full sentence for the player. */
  message: string;
}

export interface FitCheck {
  problems: readonly FitProblem[];
  /** Part in the same slot that comes off and goes into the store. */
  replaces: UpgradeDefinition | null;
  /** What would be fitted afterwards. Only meaningful without problems. */
  installedAfter: readonly GarageUpgradeId[];
}

const PLURAL: Record<VehicleCategory, string> = { truck: 'trucks', bus: 'buses', tractor: 'tractors' };

const DIMENSIONS: Record<FitDimension, { label: string; unit: string; digits: number; of: (s: VehicleSpec) => number }> = {
  curbWeightKg: { label: 'empty weight', unit: ' kg', digits: 0, of: (s) => s.curbWeightKg },
  grossWeightKg: { label: 'total weight', unit: ' kg', digits: 0, of: (s) => s.curbWeightKg + s.maxPayloadKg },
  torqueNm: { label: 'engine torque', unit: ' Nm', digits: 0, of: (s) => s.torqueNm },
  lengthM: { label: 'length', unit: ' m', digits: 1, of: (s) => s.lengthM },
  widthM: { label: 'width', unit: ' m', digits: 2, of: (s) => s.widthM },
  wheelbaseM: { label: 'wheelbase', unit: ' m', digits: 2, of: (s) => s.wheelbaseM },
  frontWheelRadiusM: { label: 'front wheel radius', unit: ' m', digits: 2, of: (s) => s.axles[0].wheelRadiusM },
  rearWheelRadiusM: { label: 'rear wheel radius', unit: ' m', digits: 2, of: (s) => s.axles[s.axles.length - 1].wheelRadiusM },
  forwardGears: { label: 'number of gears', unit: '', digits: 0, of: (s) => s.forwardGearRatios.length },
};

const list = (words: readonly string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
const nameOf = (id: GarageUpgradeId) => getUpgrade(id)?.name ?? id;

/** Whether the part is made for this vehicle at all, whatever else is fitted. */
export function checkVehicle(spec: VehicleSpec, upgrade: UpgradeDefinition): FitProblem[] {
  const { fits } = upgrade;
  const problems: FitProblem[] = [];
  const add = (code: FitProblemCode, message: string) => { problems.push({ code, message }); };
  if (!fits.categories.includes(spec.category)) {
    add('category', `Made for ${list(fits.categories.map((c) => PLURAL[c]))}. This is a ${spec.category}.`);
    return problems; // the measurements below mean nothing on another kind of vehicle
  }
  if (fits.vehicleIds && !fits.vehicleIds.includes(spec.id)) {
    add('vehicle', `Made for another model, not for the ${spec.name}.`);
  }
  if (fits.except?.vehicleIds.includes(spec.id)) add('vehicle', fits.except.reason);
  if (fits.axleCounts && !fits.axleCounts.includes(spec.axles.length)) {
    add('axles', `Needs ${list(fits.axleCounts.map(String))} axles. This vehicle has ${spec.axles.length}.`);
  }
  if (fits.drivetrains && !fits.drivetrains.includes(spec.drivetrain)) {
    add('drivetrain', `Made for ${list(fits.drivetrains)} vehicles. This one is ${spec.drivetrain}.`);
  }
  for (const [key, [min, max]] of Object.entries(fits.range ?? {})) {
    const { label, unit, digits, of } = DIMENSIONS[key as FitDimension];
    const value = of(spec);
    if (value >= min && value <= max) continue;
    const show = (v: number) => `${v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;
    add('size', `The ${label} is ${show(value)}. This part needs ${value < min ? `at least ${show(min)}` : `at most ${show(max)}`}.`);
  }
  return problems;
}

/** Problems of the new combination that the present one does not already have. */
function checkCombination(
  spec: VehicleSpec,
  before: readonly GarageUpgradeId[],
  after: readonly GarageUpgradeId[],
): FitProblem[] {
  const had = new Set(resolveVehicle(spec, before).limits.map((l) => l.id));
  return resolveVehicle(spec, after).limits
    .filter((l) => !had.has(l.id))
    .map((l) => ({ code: l.id, message: l.message }));
}

/** Parts in `installed` that would lose something they need. */
function orphaned(installed: readonly GarageUpgradeId[], removed: GarageUpgradeId): GarageUpgradeId[] {
  return installed.filter((id) => getUpgrade(id)?.needs?.includes(removed) && !installed.includes(removed));
}

export function checkInstall(
  spec: VehicleSpec,
  installed: readonly GarageUpgradeId[],
  upgradeId: GarageUpgradeId,
): FitCheck {
  const refuse = (...problems: FitProblem[]): FitCheck => ({ problems, replaces: null, installedAfter: installed });
  const upgrade = getUpgrade(upgradeId);
  if (!upgrade) return refuse({ code: 'unknown', message: 'This part is not in the catalogue.' });
  if (!isOnSale(upgrade)) return refuse({ code: 'not-available', message: 'This part is not available yet.' });
  if (installed.includes(upgradeId)) return refuse({ code: 'already-fitted', message: 'This part is already fitted.' });

  const occupants = installed.filter((id) => getUpgrade(id)?.slot === upgrade.slot);
  if (occupants.length > 1) { // only a damaged save has this
    return refuse({ code: 'conflict', message: `Two parts share the place of this one. Take off the ${occupants.map(nameOf).join(' or the ')} first.` });
  }

  const problems = checkVehicle(spec, upgrade);
  const [replacedId] = occupants;
  const after = [...installed.filter((id) => id !== replacedId), upgradeId];
  for (const id of upgrade.needs ?? []) {
    if (!after.includes(id)) problems.push({ code: 'needs', message: `Needs the ${nameOf(id)} first.` });
  }
  for (const id of after) {
    if (id !== upgradeId && (upgrade.conflicts?.includes(id) || getUpgrade(id)?.conflicts?.includes(upgradeId))) {
      problems.push({ code: 'conflict', message: `Does not fit together with the ${nameOf(id)}.` });
    }
  }
  if (replacedId) {
    for (const id of orphaned(after, replacedId)) {
      problems.push({ code: 'needed-by', message: `It would replace the ${nameOf(replacedId)}, which the ${nameOf(id)} needs.` });
    }
  }
  // Limits are worked out for parts that belong on the vehicle; otherwise the sums would mislead.
  if (problems.length === 0) problems.push(...checkCombination(spec, installed, after));
  return { problems, replaces: replacedId ? getUpgrade(replacedId)! : null, installedAfter: after };
}

export function checkRemove(
  spec: VehicleSpec,
  installed: readonly GarageUpgradeId[],
  upgradeId: GarageUpgradeId,
): FitCheck {
  if (!installed.includes(upgradeId)) {
    return { problems: [{ code: 'not-fitted', message: 'This part is not fitted.' }], replaces: null, installedAfter: installed };
  }
  const after = installed.filter((id) => id !== upgradeId);
  const problems: FitProblem[] = orphaned(after, upgradeId).map((id) => ({
    code: 'needed-by',
    message: `The ${nameOf(id)} needs this part. Remove that one first.`,
  }));
  problems.push(...checkCombination(spec, installed, after));
  return { problems, replaces: null, installedAfter: after };
}
