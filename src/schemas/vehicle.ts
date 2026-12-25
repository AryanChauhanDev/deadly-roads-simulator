import type { Vec3 } from './world.ts';

export type VehicleCategory = 'truck' | 'bus' | 'tractor';
export type DriveHand = 'LHD' | 'RHD';
export type DrivetrainType = '4x2' | '4x4' | '6x2' | '6x4' | '6x6';

export type DamageComponentId =
  | 'chassis'
  | 'engine'
  | 'steering'
  | 'brakes'
  | 'headlights'
  | 'windshield'
  | 'suspension_fl'
  | 'suspension_fr'
  | 'suspension_ml'
  | 'suspension_mr'
  | 'suspension_rl'
  | 'suspension_rr'
  | 'wheel_fl'
  | 'wheel_fr'
  | 'wheel_ml'
  | 'wheel_mr'
  | 'wheel_rl'
  | 'wheel_rr';

export const ALL_DAMAGE_COMPONENT_IDS: readonly DamageComponentId[] = [
  'chassis',
  'engine',
  'steering',
  'brakes',
  'headlights',
  'windshield',
  'suspension_fl',
  'suspension_fr',
  'suspension_ml',
  'suspension_mr',
  'suspension_rl',
  'suspension_rr',
  'wheel_fl',
  'wheel_fr',
  'wheel_ml',
  'wheel_mr',
  'wheel_rl',
  'wheel_rr',
] as const;

export interface AxleSpec {
  zOffsetM: number;
  trackWidthM: number;
  steerable: boolean;
  driven: boolean;
  dualTires: boolean;
  wheelRadiusM: number;
  wheelWidthM: number;
  suspensionRestLengthM: number;
  springStiffnessNPerM: number;
  damperNsPerM: number;
}

export interface VehicleSpec {
  schemaVersion: 1;
  id: string;
  name: string;
  brand: string;
  category: VehicleCategory;
  drivetrain: DrivetrainType;
  defaultDriveHand: DriveHand;
  powerHp: number;
  torqueNm: number;
  idleRpm: number;
  peakTorqueRpm: number;
  redlineRpm: number;
  curbWeightKg: number;
  maxPayloadKg: number;
  passengerCapacity: number;
  lengthM: number;
  widthM: number;
  heightM: number;
  wheelbaseM: number;
  centerOfMassOffset: Vec3;
  reverseGearRatio: number;
  forwardGearRatios: number[];
  finalDriveRatio: number;
  lowRangeMultiplier: number;
  fuelCapacityL: number;
  airTankCapacityPsi: number;
  axles: AxleSpec[];
  primaryColor: string;
  accentColor: string;
  description: string;
}

export interface VehicleDeformHit {
  localPos: Vec3;
  localNormal: Vec3;
  impulse: number;
}

/** Saved tyre condition. Ratios are 0..1; gas 1 = correctly inflated. */
export interface TyreState {
  gas: number;
  wear: number;
  carcass: number;
  leaking: boolean;
}

export interface VehicleDamageState {
  overallPct: number;
  components: Record<DamageComponentId, number>;
  brakeHeatPct: number;
  airPressurePsi: number;
  deformHits: VehicleDeformHit[];
  /** Per wheel (axle * 2 + side). Missing in saves from before tyre simulation. */
  tyres?: TyreState[];
}

export function createDefaultVehicleDamageState(airTankPsi = 115): VehicleDamageState {
  const components = {} as Record<DamageComponentId, number>;
  for (const id of ALL_DAMAGE_COMPONENT_IDS) {
    components[id] = 1.0;
  }
  return {
    overallPct: 100,
    components,
    brakeHeatPct: 0,
    airPressurePsi: airTankPsi,
    deformHits: [],
  };
}

export function computeOverallDamagePct(
  components: Record<DamageComponentId, number>,
  axleCount = 3,
): number {
  const excludedForTwoAxle = new Set<DamageComponentId>([
    'suspension_ml',
    'suspension_mr',
    'wheel_ml',
    'wheel_mr',
  ]);
  let sum = 0;
  let count = 0;
  for (const id of ALL_DAMAGE_COMPONENT_IDS) {
    if (axleCount < 3 && excludedForTwoAxle.has(id)) {
      continue;
    }
    sum += Math.max(0, Math.min(1, components[id] ?? 1));
    count++;
  }
  if (count === 0) return 100;
  return Math.round((sum / count) * 1000) / 10;
}

export function validateVehicleSpec(spec: VehicleSpec): string[] {
  const errors: string[] = [];
  if (spec.schemaVersion !== 1) errors.push(`Vehicle ${spec.id}: schemaVersion must be 1`);
  if (spec.axles.length < 2 || spec.axles.length > 3) {
    errors.push(`Vehicle ${spec.id}: axles.length must be 2 or 3`);
  }
  if (spec.forwardGearRatios.length < 4) {
    errors.push(`Vehicle ${spec.id}: forwardGearRatios must have >= 4 gears`);
  }
  if (spec.curbWeightKg <= 0 || spec.powerHp <= 0 || spec.torqueNm <= 0) {
    errors.push(`Vehicle ${spec.id}: invalid powertrain/mass values`);
  }
  return errors;
}
