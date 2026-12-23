import type {
  AxleSpec,
  DrivetrainType,
  VehicleSpec,
} from '../schemas/vehicle.ts';
import type { FleetAxle, FleetVehicle } from './catalog.ts';

/**
 * Fleet catalog -> simulation VehicleSpec conversion (Milestone 3, Track B).
 *
 * The catalog (Track A) carries showroom data only: dimensions, power,
 * torque, top speed, masses, capacity and axle geometry. Everything the
 * HeavyVehiclePhysics model needs beyond that is derived here, in one
 * place, from those numbers:
 *
 * - Gearbox: top gear is solved so the catalog top speed is reached at
 *   ~92% of redline; first gear is solved for a launch tractive effort of
 *   ~55% of gross weight (clamped to a sane ratio band); intermediate
 *   gears form a geometric progression. NOTE: HeavyVehiclePhysics couples
 *   engine rpm and drive force through axles[0].wheelRadiusM, so gearing
 *   is solved against the FRONT axle radius even on tractors whose rear
 *   wheels are much larger — that is what makes the catalog top speed
 *   come out right in the existing physics.
 * - Suspension: static axle load shares are computed from the centre of
 *   mass position (lever rule; tandem axles split their share), spring
 *   stiffness targets ~35% of rest length sag at curb + 55% payload,
 *   damper is critical-damping-ratio based (zeta = 0.38).
 * - Fuel / air tank / COM / rpm limits are category-scaled from power,
 *   dimensions and axle layout.
 */

const GRAVITY = 9.81;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function deriveDrivetrain(axles: readonly FleetAxle[]): DrivetrainType {
  const driven = axles.filter((a) => a.driven).length;
  if (axles.length >= 3) {
    if (driven >= 3) return '6x6';
    if (driven === 2) return '6x4';
    return '6x2';
  }
  return driven >= 2 ? '4x4' : '4x2';
}

interface PowertrainDerived {
  idleRpm: number;
  peakTorqueRpm: number;
  redlineRpm: number;
  forwardGearRatios: number[];
  reverseGearRatio: number;
  finalDriveRatio: number;
  lowRangeMultiplier: number;
}

function derivePowertrain(fleet: FleetVehicle): PowertrainDerived {
  const isTractor = fleet.category === 'tractor';
  const isBus = fleet.category === 'bus';

  const redlineRpm = isTractor
    ? fleet.powerHp < 70
      ? 2400
      : 2200
    : isBus
      ? 2500
      : 2400;
  const idleRpm = isTractor ? 750 : isBus ? 680 : 650;
  // rpm at which peak torque would produce peak power, scaled back to a
  // plausible diesel peak-torque point.
  const powerTorqueRpm =
    fleet.torqueNm > 0
      ? ((fleet.powerHp * 745.7) / fleet.torqueNm) * (60 / (2 * Math.PI))
      : 1800;
  const peakTorqueRpm = Math.round(
    clamp(powerTorqueRpm * 0.62, idleRpm + 350, redlineRpm * 0.68),
  );

  const frontRadiusM = Math.max(0.2, fleet.axles[0]?.wheelRadiusM ?? 0.5);
  const topSpeedMs = Math.max(4, fleet.topSpeedKmh / 3.6);
  const engineOmegaAtTop = (redlineRpm * 0.92 * 2 * Math.PI) / 60;
  const wheelOmegaAtTop = topSpeedMs / frontRadiusM;
  const totalTopRatio = engineOmegaAtTop / wheelOmegaAtTop;

  // Pick a final drive in a realistic band, then let top gear absorb the
  // remainder so the catalog top speed is honoured exactly.
  const targetTopGear = isTractor ? 0.9 : 1.0;
  let finalDriveRatio = clamp(totalTopRatio / targetTopGear, 2.6, 8.5);
  let topGearRatio = totalTopRatio / finalDriveRatio;
  if (topGearRatio < 0.55 || topGearRatio > 1.9) {
    topGearRatio = clamp(topGearRatio, 0.55, 1.9);
    finalDriveRatio = totalTopRatio / topGearRatio;
  }

  // First gear: launch tractive effort target as a fraction of gross
  // weight, solved through torque -> wheel force. Tractors are geared
  // for draft work, so they get a deeper first and a real low range.
  const grossKg = fleet.curbWeightKg + fleet.maxPayloadKg;
  const launchFraction = isTractor ? 0.75 : isBus ? 0.42 : 0.55;
  const targetForceN = grossKg * GRAVITY * launchFraction;
  const totalFirstRatio =
    fleet.torqueNm > 0
      ? (targetForceN * frontRadiusM) / (fleet.torqueNm * 0.87)
      : totalTopRatio * 6;
  const firstGearRatio = clamp(
    totalFirstRatio / finalDriveRatio,
    topGearRatio * 2.2,
    isTractor ? 16 : 13.5,
  );

  const gearCount = isTractor
    ? fleet.powerHp >= 110
      ? 8
      : 6
    : isBus
      ? 6
      : fleet.powerHp >= 330
        ? 9
        : fleet.powerHp >= 200
          ? 6
          : 5;

  const forwardGearRatios: number[] = [];
  for (let g = 0; g < gearCount; g++) {
    const t = g / (gearCount - 1);
    const ratio = firstGearRatio * Math.pow(topGearRatio / firstGearRatio, t);
    forwardGearRatios.push(round2(ratio));
  }
  // Guarantee strict monotonic decrease even after rounding.
  for (let g = 1; g < forwardGearRatios.length; g++) {
    if (forwardGearRatios[g] >= forwardGearRatios[g - 1]) {
      forwardGearRatios[g] = round2(forwardGearRatios[g - 1] * 0.92);
    }
  }

  return {
    idleRpm,
    peakTorqueRpm,
    redlineRpm,
    forwardGearRatios,
    reverseGearRatio: round2(firstGearRatio * 0.95),
    finalDriveRatio: round2(finalDriveRatio),
    lowRangeMultiplier: isTractor ? 3.1 : isBus ? 1.95 : 2.15,
  };
}

/**
 * Static axle load shares (fractions of total weight) from the COM z
 * position. Two axles: exact lever rule. Three axles: front axle vs the
 * tandem pair treated as one support at its centroid, split evenly.
 */
export function axleLoadShares(
  axles: readonly FleetAxle[],
  comZM: number,
): number[] {
  if (axles.length === 0) return [];
  if (axles.length === 1) return [1];
  const frontZ = axles[0].zOffsetM;
  if (axles.length === 2) {
    const rearZ = axles[1].zOffsetM;
    const span = Math.max(0.5, frontZ - rearZ);
    const frontShare = clamp((comZM - rearZ) / span, 0.12, 0.88);
    return [frontShare, 1 - frontShare];
  }
  const tandemZ =
    axles.slice(1).reduce((sum, a) => sum + a.zOffsetM, 0) / (axles.length - 1);
  const span = Math.max(0.5, frontZ - tandemZ);
  const frontShare = clamp((comZM - tandemZ) / span, 0.1, 0.7);
  const tandemEach = (1 - frontShare) / (axles.length - 1);
  return axles.map((_, i) => (i === 0 ? frontShare : tandemEach));
}

function deriveAxles(fleet: FleetVehicle, comZM: number): AxleSpec[] {
  const shares = axleLoadShares(fleet.axles, comZM);
  // Springs are sized for a working load, not empty or fully laden.
  const workingMassKg = fleet.curbWeightKg + fleet.maxPayloadKg * 0.55;
  return fleet.axles.map((axle, i) => {
    const isTractor = fleet.category === 'tractor';
    const suspensionRestLengthM = isTractor
      ? clamp(axle.wheelRadiusM * 0.55, 0.2, 0.36)
      : clamp(axle.wheelRadiusM * 0.78, 0.34, 0.48);
    const wheelLoadN = (workingMassKg * shares[i] * GRAVITY) / 2;
    const targetSagM = suspensionRestLengthM * 0.35;
    const springStiffnessNPerM = Math.round(
      clamp(wheelLoadN / targetSagM, 18000, 420000),
    );
    const wheelMassKg = Math.max(60, (workingMassKg * shares[i]) / 2);
    const damperNsPerM = Math.round(
      clamp(
        2 * 0.38 * Math.sqrt(springStiffnessNPerM * wheelMassKg),
        1800,
        42000,
      ),
    );
    return {
      zOffsetM: axle.zOffsetM,
      trackWidthM: axle.trackWidthM,
      steerable: axle.steerable,
      driven: axle.driven,
      dualTires: axle.dualTires,
      wheelRadiusM: axle.wheelRadiusM,
      wheelWidthM: axle.wheelWidthM,
      suspensionRestLengthM: round2(suspensionRestLengthM),
      springStiffnessNPerM,
      damperNsPerM,
    };
  });
}

function deriveCenterOfMass(fleet: FleetVehicle): { x: number; y: number; z: number } {
  const frontZ = fleet.axles[0]?.zOffsetM ?? fleet.lengthM * 0.3;
  const rearZ = fleet.axles[fleet.axles.length - 1]?.zOffsetM ?? -fleet.lengthM * 0.3;
  let z: number;
  if (fleet.category === 'tractor') {
    // Tractors carry most mass over/behind the rear axle (engine ahead of
    // the operator, draft load at the hitch).
    z = rearZ + (frontZ - rearZ) * 0.34;
  } else if (fleet.category === 'bus') {
    z = (frontZ + rearZ) / 2 - fleet.lengthM * 0.02;
  } else {
    z = (frontZ + rearZ) / 2 + fleet.lengthM * 0.02;
  }
  const y =
    fleet.category === 'tractor'
      ? clamp(fleet.heightM * 0.38, 0.55, 1.25)
      : clamp(fleet.heightM * 0.31, 0.7, 1.35);
  return { x: 0, y: round2(y), z: round2(z) };
}

export function fleetVehicleToSpec(fleet: FleetVehicle): VehicleSpec {
  const powertrain = derivePowertrain(fleet);
  const com = deriveCenterOfMass(fleet);
  const fuelCapacityL = Math.round(
    fleet.category === 'tractor'
      ? clamp(fleet.powerHp * 1.15, 55, 340)
      : fleet.category === 'bus'
        ? clamp(180 + fleet.powerHp * 0.55, 220, 460)
        : clamp(140 + fleet.powerHp * 0.8, 180, 620),
  );
  const torqueBoost = fleet.category === 'tractor' ? 1.32 : 1.24;
  const powerBoost = fleet.category === 'tractor' ? 1.26 : 1.20;
  return {
    schemaVersion: 1,
    id: fleet.id,
    name: fleet.name,
    brand: fleet.brand,
    category: fleet.category,
    drivetrain: deriveDrivetrain(fleet.axles),
    defaultDriveHand: 'RHD',
    powerHp: Math.round(fleet.powerHp * powerBoost),
    torqueNm: Math.round(fleet.torqueNm * torqueBoost),
    idleRpm: powertrain.idleRpm,
    peakTorqueRpm: powertrain.peakTorqueRpm,
    redlineRpm: powertrain.redlineRpm,
    curbWeightKg: fleet.curbWeightKg,
    maxPayloadKg: fleet.maxPayloadKg,
    passengerCapacity: fleet.passengerCapacity,
    lengthM: fleet.lengthM,
    widthM: fleet.widthM,
    heightM: fleet.heightM,
    wheelbaseM: fleet.wheelbaseM,
    centerOfMassOffset: com,
    reverseGearRatio: powertrain.reverseGearRatio,
    forwardGearRatios: powertrain.forwardGearRatios,
    finalDriveRatio: powertrain.finalDriveRatio,
    lowRangeMultiplier: powertrain.lowRangeMultiplier,
    fuelCapacityL,
    airTankCapacityPsi:
      fleet.category === 'tractor' ? 100 : fleet.category === 'bus' ? 115 : 120,
    axles: deriveAxles(fleet, com.z),
    primaryColor: fleet.primaryColor,
    accentColor: fleet.accentColor,
    description: fleet.description,
  };
}

/**
 * Gearing-limited top speed of any VehicleSpec (used for the two original
 * procedural vehicles, which have no catalog topSpeedKmh). Solves the
 * speed at which top gear reaches 92% of redline through the front axle
 * radius, matching HeavyVehiclePhysics' coupling.
 */
export function estimateTopSpeedKmh(spec: VehicleSpec): number {
  const topGear = spec.forwardGearRatios[spec.forwardGearRatios.length - 1] ?? 1;
  const totalRatio = topGear * spec.finalDriveRatio;
  const frontRadiusM = Math.max(0.2, spec.axles[0]?.wheelRadiusM ?? 0.5);
  const engineOmega = (spec.redlineRpm * 0.92 * 2 * Math.PI) / 60;
  const speedMs = (engineOmega / totalRatio) * frontRadiusM;
  return Math.round(speedMs * 3.6);
}
