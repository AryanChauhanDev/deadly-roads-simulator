import { axleLoadShares } from '../fleet/fleetSpec.ts';
import type { DrivetrainType, GarageUpgradeId, VehicleSpec } from '../schemas/index.ts';
import { ALL_UPGRADES } from './catalogue.ts';
import { massAnchor } from './sockets.ts';
import type {
  LimitHit,
  LimitId,
  ResolvedModifiers,
  ResolvedVehicle,
  UpgradeDefinition,
  UpgradeEffects,
} from './types.ts';

/** Bounds of what one set of vehicle parts can plausibly be made to do. */
export const UPGRADE_LIMITS = {
  torqueRatio: 1.35,
  redlineRatio: [0.9, 1.1],
  /** First gear, final drive and low range together, against stock. */
  reductionRatio: 2,
  springRatio: [0.7, 1.6],
  dampingRatio: [0.25, 0.8],
  grip: 0.3,
  brakeCooling: 0.6,
  grossWeightRatio: 1.15,
  payloadRatio: 0.5,
  /** A steering axle that carries less than this no longer steers reliably. */
  frontAxleShare: 0.2,
} as const;

const STOCK_ANTI_ROLL_SHARE = 0.28;
const ALL_WHEEL_DRIVE: Partial<Record<DrivetrainType, DrivetrainType>> = { '4x2': '4x4', '6x2': '6x6', '6x4': '6x6' };

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const round2 = (v: number) => Math.round(v * 100) / 100;
const pct = (ratio: number) => `${Math.round(Math.abs(ratio - 1) * 100)}%`;

type NumericEffect = {
  [K in keyof UpgradeEffects]-?: NonNullable<UpgradeEffects[K]> extends number ? K : never;
}[keyof UpgradeEffects];

const sum = (parts: readonly UpgradeDefinition[], key: NumericEffect) =>
  parts.reduce((total, p) => total + (p.effects[key] ?? 0), 0);
const product = (parts: readonly UpgradeDefinition[], key: NumericEffect) =>
  parts.reduce((total, p) => total * (p.effects[key] ?? 1), 1);
const highest = (parts: readonly UpgradeDefinition[], key: NumericEffect) =>
  parts.reduce<number | null>((top, p) => {
    const v = p.effects[key];
    return v === undefined ? top : Math.max(top ?? v, v);
  }, null);

/** Largest ratio between neighbouring gears. */
export function widestGearStep(ratios: readonly number[]): number {
  return Math.max(1, ...ratios.slice(1).map((r, i) => ratios[i] / r));
}

/**
 * The automatic shifts up at 89 % of the engine speed limit and back down below
 * 92 % of peak-torque speed under full throttle (HeavyVehiclePhysics). A wider
 * step than this lands below that point and the gearbox hunts.
 */
function safeGearStep(spec: VehicleSpec): number {
  return (spec.redlineRpm * 0.89) / (spec.peakTorqueRpm * 0.92);
}

function gearSet(stock: readonly number[], parts: readonly UpgradeDefinition[]): number[] {
  const count = highest(parts, 'forwardGears') ?? stock.length;
  const firstRatio = product(parts, 'firstGearRatio');
  const topRatio = product(parts, 'topGearRatio');
  if (count === stock.length && firstRatio === 1 && topRatio === 1) return [...stock];
  return Array.from({ length: count }, (_, g) => {
    const t = g / (count - 1);
    const change = firstRatio ** (1 - t) * topRatio ** t;
    const base = count === stock.length
      ? stock[g] // keeps the spacing the vehicle was built with
      : stock[0] * (stock[stock.length - 1] / stock[0]) ** t;
    return round2(base * change);
  });
}

/** Share of the empty vehicle's weight on the front axle, from the lever between the axles. */
export function frontAxleShare(spec: VehicleSpec): number {
  return axleLoadShares(spec.axles, spec.centerOfMassOffset.z)[0];
}

/** Damper rate for a share of critical damping, with each wheel carrying its part of a half-loaded vehicle. */
function damperFor(springNPerM: number, wheelMassKg: number, dampingRatio: number): number {
  return Math.round(2 * dampingRatio * Math.sqrt(springNPerM * wheelMassKg));
}

export function halfLoadWheelMasses(spec: VehicleSpec): number[] {
  const massKg = spec.curbWeightKg + spec.maxPayloadKg * 0.5;
  return axleLoadShares(spec.axles, spec.centerOfMassOffset.z).map((share) => (massKg * share) / 2);
}

/**
 * The vehicle with its parts fitted, as numbers for HeavyVehiclePhysics.
 *
 * Parts are applied in catalogue order, never in the order they were bought:
 * amounts add up, ratios multiply, and every ratio is taken from the stock
 * value. Unknown ids (from a newer version) are left out here and stay in the save.
 */
export function resolveVehicle(stock: VehicleSpec, installedIds: readonly GarageUpgradeId[]): ResolvedVehicle {
  const wanted = new Set(installedIds);
  const parts = ALL_UPGRADES.filter((u) => wanted.has(u.id));
  const limits: LimitHit[] = [];
  const hit = (id: LimitId, message: string) => { limits.push({ id, message }); };

  // Engine. Boost stays a modifier: it adds torque without the bigger radiator that a higher rating brings.
  let torqueNm = stock.torqueNm + sum(parts, 'torqueNm');
  let powerMultiplier = product(parts, 'boostRatio');
  const torqueRatio = (torqueNm * powerMultiplier) / stock.torqueNm;
  if (torqueRatio > UPGRADE_LIMITS.torqueRatio) {
    hit('torque', `The engine would make ${pct(torqueRatio)} more torque than stock. The driveline is safe up to ${pct(UPGRADE_LIMITS.torqueRatio)} more.`);
    const excess = torqueRatio / UPGRADE_LIMITS.torqueRatio;
    const fromBoost = Math.min(excess, powerMultiplier);
    powerMultiplier /= fromBoost;
    torqueNm = Math.floor(torqueNm / (excess / fromBoost));
  }
  const [minRedline, maxRedline] = UPGRADE_LIMITS.redlineRatio.map((r) => r * stock.redlineRpm);
  let redlineRpm = stock.redlineRpm + sum(parts, 'redlineRpm');
  if (redlineRpm < minRedline || redlineRpm > maxRedline) {
    hit('engine-speed', `The engine speed limit would change by more than ${pct(UPGRADE_LIMITS.redlineRatio[1])}.`);
    redlineRpm = Math.round(clamp(redlineRpm, minRedline, maxRedline));
  }

  const spec: VehicleSpec = {
    ...stock,
    torqueNm,
    powerHp: stock.powerHp + sum(parts, 'powerHp'),
    redlineRpm,
    peakTorqueRpm: stock.peakTorqueRpm + sum(parts, 'peakTorqueRpm'),
    axles: stock.axles.map((axle) => ({ ...axle })),
    airTankCapacityPsi: stock.airTankCapacityPsi + sum(parts, 'airPressurePsi'),
    fuelCapacityL: stock.fuelCapacityL + sum(parts, 'fuelCapacityL'),
  };

  // Gears.
  const stockStep = widestGearStep(stock.forwardGearRatios);
  spec.forwardGearRatios = gearSet(stock.forwardGearRatios, parts);
  spec.reverseGearRatio = stock.reverseGearRatio * product(parts, 'firstGearRatio');
  if (widestGearStep(spec.forwardGearRatios) > Math.max(stockStep, safeGearStep(spec)) + 0.02) {
    hit('gear-steps', 'The steps between the gears would be too wide for this engine, and the gearbox would keep shifting up and down.');
    spec.forwardGearRatios = [...stock.forwardGearRatios];
    spec.reverseGearRatio = stock.reverseGearRatio;
  }
  spec.finalDriveRatio = stock.finalDriveRatio * product(parts, 'finalDriveRatio');
  spec.lowRangeMultiplier = stock.lowRangeMultiplier * product(parts, 'lowRangeRatio');
  const reduction = (s: VehicleSpec) => s.forwardGearRatios[0] * s.finalDriveRatio * s.lowRangeMultiplier;
  const reductionRatio = reduction(spec) / reduction(stock);
  if (reductionRatio > UPGRADE_LIMITS.reductionRatio) {
    hit('reduction', `First gear in low range would be ${reductionRatio.toFixed(1)} times as short as stock. The axle shafts stand ${UPGRADE_LIMITS.reductionRatio.toFixed(1)} times.`);
    spec.lowRangeMultiplier *= UPGRADE_LIMITS.reductionRatio / reductionRatio;
  }
  if (parts.some((p) => p.effects.drivesFrontAxle)) {
    spec.drivetrain = ALL_WHEEL_DRIVE[stock.drivetrain] ?? stock.drivetrain;
    spec.axles[0].driven = true;
  }

  // Mass, where it sits, and what that leaves for cargo.
  const stockGrossKg = stock.curbWeightKg + stock.maxPayloadKg;
  let grossKg = stockGrossKg + sum(parts, 'grossWeightKg');
  if (grossKg > stockGrossKg * UPGRADE_LIMITS.grossWeightRatio) {
    hit('gross-weight', `The total weight would rise by more than ${pct(UPGRADE_LIMITS.grossWeightRatio)}, which the axles cannot carry.`);
    grossKg = Math.round(stockGrossKg * UPGRADE_LIMITS.grossWeightRatio);
  }
  const heavy = parts.filter((p) => p.mass.kg !== 0);
  if (heavy.length > 0) {
    const addedKg = heavy.reduce((kg, p) => kg + p.mass.kg, 0);
    const at = heavy.map((p) => ({ kg: p.mass.kg, pos: massAnchor(stock, p.mass.at) }));
    const com = stock.centerOfMassOffset;
    const moved = (axis: 'x' | 'y' | 'z') =>
      (com[axis] * stock.curbWeightKg + at.reduce((m, a) => m + a.kg * a.pos[axis], 0)) / (stock.curbWeightKg + addedKg);
    spec.curbWeightKg = stock.curbWeightKg + addedKg;
    spec.centerOfMassOffset = { x: moved('x'), y: moved('y'), z: moved('z') };
  }
  spec.maxPayloadKg = grossKg - spec.curbWeightKg;
  const leastPayloadKg = Math.round(stock.maxPayloadKg * UPGRADE_LIMITS.payloadRatio);
  if (spec.maxPayloadKg < leastPayloadKg) {
    hit('payload', `Only ${Math.max(0, spec.maxPayloadKg)} kg of payload would be left of ${stock.maxPayloadKg} kg.`);
    spec.maxPayloadKg = leastPayloadKg;
  }
  // Where the mass sits is a fact, so there is nothing to hold back here: the player is told instead.
  const share = frontAxleShare(spec);
  if (share < UPGRADE_LIMITS.frontAxleShare && share < frontAxleShare(stock)) {
    hit('front-axle-load', `Only ${Math.round(share * 100)}% of the weight would rest on the front axle. It needs ${UPGRADE_LIMITS.frontAxleShare * 100}% to steer.`);
  }

  // Springs, then dampers, which depend on the springs and the mass.
  const [minSpring, maxSpring] = UPGRADE_LIMITS.springRatio;
  const springRatio = product(parts, 'springRatio');
  let springsOut = false;
  spec.axles.forEach((axle, i) => {
    const own = product(parts, i === 0 ? 'frontSpringRatio' : 'rearSpringRatio');
    const held = clamp(own * springRatio, minSpring, maxSpring) / springRatio;
    if (Math.abs(held - own) > 1e-9) springsOut = true;
    if (own !== 1) axle.springStiffnessNPerM = stock.axles[i].springStiffnessNPerM * held;
  });
  if (springsOut) hit('springs', 'The springs would be too far from what this chassis was built for.');
  const dampingRatio = highest(parts, 'dampingRatio');
  if (dampingRatio !== null) {
    const wheelMasses = halfLoadWheelMasses(spec);
    const zeta = clamp(dampingRatio, ...UPGRADE_LIMITS.dampingRatio);
    for (const [i, axle] of spec.axles.entries()) {
      axle.damperNsPerM = damperFor(axle.springStiffnessNPerM * springRatio, wheelMasses[i], zeta);
    }
  }

  // Grip and brakes.
  const grip = sum(parts, 'grip');
  if (grip > UPGRADE_LIMITS.grip) {
    hit('grip', `The tyres would grip more than ${UPGRADE_LIMITS.grip * 100}% better than stock, which rubber cannot do.`);
  }
  const brakeCooling = sum(parts, 'brakeCooling');
  if (brakeCooling > UPGRADE_LIMITS.brakeCooling + 1e-9) {
    hit('brake-cooling', `The brakes would shed more than ${UPGRADE_LIMITS.brakeCooling * 100}% more heat, which these wheels leave no room for.`);
  }

  const surfaceGrip: ResolvedModifiers['surfaceGrip'] = {};
  for (const part of parts) {
    for (const [surface, value] of Object.entries(part.effects.surfaceGrip ?? {})) {
      const key = surface as keyof typeof surfaceGrip;
      surfaceGrip[key] = clamp((surfaceGrip[key] ?? 0) + value, -UPGRADE_LIMITS.grip, UPGRADE_LIMITS.grip);
    }
  }

  return {
    stock,
    installed: parts,
    spec,
    limits,
    modifiers: {
      tractionBonus: Math.min(grip, UPGRADE_LIMITS.grip),
      brakeCoolingBonus: Math.min(brakeCooling, UPGRADE_LIMITS.brakeCooling),
      springStiffnessMultiplier: springRatio,
      powerMultiplier,
      fuelBurnMultiplier: stock.fuelCapacityL / spec.fuelCapacityL,
      radiatorMultiplier: product(parts, 'radiatorRatio'),
      retarderMultiplier: product(parts, 'retarderRatio'),
      antiRollShare: highest(parts, 'antiRollShare') ?? STOCK_ANTI_ROLL_SHARE,
      surfaceGrip,
    },
  };
}
