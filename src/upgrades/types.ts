import type {
  DrivetrainType,
  GarageUpgradeId,
  SurfaceType,
  VehicleCategory,
  VehicleSpec,
} from '../schemas/index.ts';
import type { UpgradePhysicsModifiers } from '../physics/HeavyVehiclePhysics.ts';

/** A vehicle carries at most one part per slot. The order is also the order in which parts are applied. */
export const UPGRADE_SLOTS = [
  'frame',
  'engine',
  'engine-tune',
  'cooling',
  'gearbox',
  'transfer-case',
  'final-drive',
  'front-drive',
  'springs',
  'dampers',
  'anti-roll',
  'tyres',
  'brakes',
  'brake-cooling',
  'brake-air',
  'retarder',
  'fuel-tank',
  'ballast-front',
  'ballast-rear',
] as const;
export type UpgradeSlot = (typeof UPGRADE_SLOTS)[number];

/** Where the mass of a part sits. Turned into metres from the vehicle's own dimensions. */
export type MassAnchor =
  | 'engine'
  | 'gearbox'
  | 'frame'
  | 'fuel-tank'
  | 'front-axle'
  | 'rear-axles'
  | 'all-axles';

/** Vehicle figures a part can require to lie in a range. */
export type FitDimension =
  | 'curbWeightKg'
  | 'grossWeightKg'
  | 'torqueNm'
  | 'lengthM'
  | 'widthM'
  | 'wheelbaseM'
  | 'frontWheelRadiusM'
  | 'rearWheelRadiusM'
  | 'forwardGears';

export interface FitRule {
  categories: readonly VehicleCategory[];
  axleCounts?: readonly number[];
  drivetrains?: readonly DrivetrainType[];
  /** Inclusive limits, measured on the stock vehicle. */
  range?: Partial<Record<FitDimension, readonly [min: number, max: number]>>;
  /** Only these vehicles, when given. */
  vehicleIds?: readonly string[];
  /** Never these vehicles, with the reason the player reads. */
  except?: { vehicleIds: readonly string[]; reason: string };
}

/**
 * What a part does, in the units the simulation uses. "Ratio" values are the
 * new value divided by the stock one, for things that scale with vehicle size.
 */
export interface UpgradeEffects {
  /** Added to the engine's rating; its cooling system grows with the rated power. */
  torqueNm?: number;
  powerHp?: number;
  peakTorqueRpm?: number;
  redlineRpm?: number;
  /** More boost from the same engine and radiator: more torque at every speed, and more heat. */
  boostRatio?: number;

  forwardGears?: number;
  firstGearRatio?: number;
  topGearRatio?: number;
  lowRangeRatio?: number;
  finalDriveRatio?: number;
  drivesFrontAxle?: true;

  frontSpringRatio?: number;
  rearSpringRatio?: number;
  /** Springs on every axle, leaving the anti-roll bars as they are. */
  springRatio?: number;
  /** Share of critical damping with the vehicle half loaded. */
  dampingRatio?: number;

  /** Added share of tyre grip on every surface. */
  grip?: number;
  /** Share less heat per stop, and the same share faster cooling. */
  brakeCooling?: number;
  airPressurePsi?: number;

  /** Higher permitted total weight. */
  grossWeightKg?: number;
  fuelCapacityL?: number;

  // The effects below need an input the physics does not have yet: see AWAITED_EFFECTS.
  radiatorRatio?: number;
  retarderRatio?: number;
  /** Roll-bar stiffness as a share of the spring rate; stock is 0.28. */
  antiRollShare?: number;
  /** Added share of grip per surface; replaces nothing, adds to `grip`. */
  surfaceGrip?: Partial<Record<SurfaceType, number>>;
}

export interface UpgradeDefinition {
  id: GarageUpgradeId;
  name: string;
  description: string;
  slot: UpgradeSlot;
  priceCredits: number;
  /** Change in vehicle mass against the parts it replaces; negative for lighter parts. */
  mass: { kg: number; at: MassAnchor };
  fits: FitRule;
  needs?: readonly GarageUpgradeId[];
  conflicts?: readonly GarageUpgradeId[];
  effects: UpgradeEffects;
}

/** Everything about the fitted parts that HeavyVehiclePhysics takes besides the vehicle spec. */
export interface ResolvedModifiers extends UpgradePhysicsModifiers {
  /** Fuel is counted in percent of the tank, so a bigger tank empties more slowly. */
  fuelBurnMultiplier: number;
  radiatorMultiplier: number;
  retarderMultiplier: number;
  antiRollShare: number;
  surfaceGrip: Partial<Record<SurfaceType, number>>;
}

export type LimitId =
  | 'torque'
  | 'engine-speed'
  | 'gear-steps'
  | 'reduction'
  | 'springs'
  | 'grip'
  | 'brake-cooling'
  | 'gross-weight'
  | 'payload'
  | 'front-axle-load';

export interface LimitHit {
  id: LimitId;
  /** A full sentence for the player. */
  message: string;
}

export interface ResolvedVehicle {
  stock: VehicleSpec;
  /** Known parts, once each, in the order they were applied. */
  installed: readonly UpgradeDefinition[];
  /** The vehicle to simulate: a normal spec with the parts already in its numbers. */
  spec: VehicleSpec;
  modifiers: ResolvedModifiers;
  /** Limits this combination ran into. The numbers above are already held at them. */
  limits: readonly LimitHit[];
}
