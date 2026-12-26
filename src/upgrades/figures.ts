import type { GarageUpgradeId, VehicleSpec } from '../schemas/index.ts';
import { estimateTopSpeedKmh } from '../fleet/fleetSpec.ts';
import { frontAxleShare, halfLoadWheelMasses, resolveVehicle } from './resolver.ts';
import type { ResolvedVehicle } from './types.ts';

export type FigureId =
  | 'power' | 'torque' | 'first-gear-pull' | 'crawl-pull' | 'gears' | 'cruise-rpm' | 'top-speed' | 'redline' | 'drive'
  | 'curb-weight' | 'payload' | 'front-share' | 'com-height' | 'tilt-angle'
  | 'front-springs' | 'rear-springs' | 'damping'
  | 'grip' | 'brake-cooling'
  | 'fuel-capacity' | 'radiator' | 'retarder' | 'anti-roll' | 'grip-mud' | 'grip-tarmac';

export interface VehicleFigure {
  id: FigureId;
  label: string;
  value: number;
  text: string;
  /** Null where more is neither better nor worse. */
  better: 'higher' | 'lower' | null;
  /** 'rated': a number the simulation takes as it is. 'calculated': worked out from those numbers, not measured. */
  source: 'rated' | 'calculated';
}

export interface FigureComparison {
  id: FigureId;
  label: string;
  before: string;
  after: string;
  changed: boolean;
  effect: 'better' | 'worse' | 'neutral';
  source: VehicleFigure['source'];
}

/** Share of engine torque that reaches the wheels in HeavyVehiclePhysics. */
const DRIVETRAIN_EFFICIENCY = 0.87;
const CRUISE_MS = 50 / 3.6;
const DRIVE_NAMES: Record<VehicleSpec['drivetrain'], number> = { '4x2': 1, '6x2': 1, '6x4': 2, '4x4': 2, '6x6': 3 };

/** Everything the garage shows about a vehicle, taken from the numbers the simulation will run on. */
export function vehicleFigures({ spec, modifiers }: ResolvedVehicle): VehicleFigure[] {
  const wheelRadiusM = spec.axles[0].wheelRadiusM; // the physics couples engine and road through this one
  const torqueNm = spec.torqueNm * modifiers.powerMultiplier;
  const firstGearN = (torqueNm * spec.forwardGearRatios[0] * spec.finalDriveRatio * DRIVETRAIN_EFFICIENCY) / wheelRadiusM;
  const topRatio = spec.forwardGearRatios[spec.forwardGearRatios.length - 1] * spec.finalDriveRatio;
  const rear = spec.axles.length - 1;
  const spring = (axle: number) => spec.axles[axle].springStiffnessNPerM * modifiers.springStiffnessMultiplier;
  const damping = spec.axles[rear].damperNsPerM / (2 * Math.sqrt(spring(rear) * halfLoadWheelMasses(spec)[rear]));
  const narrowestTrackM = Math.min(...spec.axles.map((a) => a.trackWidthM));
  const comHeightM = spec.centerOfMassOffset.y;

  const number = (v: number, digits = 0) =>
    v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const figure = (
    id: FigureId, label: string, value: number, text: string,
    better: VehicleFigure['better'], source: VehicleFigure['source'],
  ): VehicleFigure => ({ id, label, value, text, better, source });
  const share = (id: FigureId, label: string, value: number, better: VehicleFigure['better'] = 'higher') =>
    figure(id, label, value, `${number(value * 100)}%`, better, 'rated');

  return [
    figure('power', 'Power', spec.powerHp * modifiers.powerMultiplier, `${number(spec.powerHp * modifiers.powerMultiplier)} HP`, 'higher', 'rated'),
    figure('torque', 'Torque', torqueNm, `${number(torqueNm)} Nm`, 'higher', 'rated'),
    figure('first-gear-pull', 'Pull in first gear', firstGearN, `${number(firstGearN / 1000, 1)} kN`, 'higher', 'calculated'),
    figure('crawl-pull', 'Pull in first gear, low range', firstGearN * spec.lowRangeMultiplier, `${number((firstGearN * spec.lowRangeMultiplier) / 1000, 1)} kN`, 'higher', 'calculated'),
    figure('gears', 'Forward gears', spec.forwardGearRatios.length, `${spec.forwardGearRatios.length}`, 'higher', 'rated'),
    figure('cruise-rpm', 'Engine speed at 50 km/h, top gear', (CRUISE_MS / wheelRadiusM) * topRatio * (30 / Math.PI), `${number((CRUISE_MS / wheelRadiusM) * topRatio * (30 / Math.PI))} rpm`, 'lower', 'calculated'),
    figure('top-speed', 'Top speed the gearing allows', estimateTopSpeedKmh(spec), `${estimateTopSpeedKmh(spec)} km/h`, 'higher', 'calculated'),
    figure('redline', 'Engine speed limit', spec.redlineRpm, `${number(spec.redlineRpm)} rpm`, null, 'rated'),
    figure('drive', 'Driven wheels', DRIVE_NAMES[spec.drivetrain], spec.drivetrain, 'higher', 'rated'),
    figure('curb-weight', 'Empty weight', spec.curbWeightKg, `${number(spec.curbWeightKg)} kg`, null, 'rated'),
    figure('payload', 'Payload', spec.maxPayloadKg, `${number(spec.maxPayloadKg)} kg`, 'higher', 'rated'),
    figure('front-share', 'Weight on front axle, empty', frontAxleShare(spec), `${number(frontAxleShare(spec) * 100, 1)}%`, null, 'calculated'),
    figure('com-height', 'Centre of mass height, empty', comHeightM, `${number(comHeightM, 3)} m`, 'lower', 'rated'),
    figure('tilt-angle', 'Side slope it tips over on, empty', Math.atan(narrowestTrackM / 2 / comHeightM), `${number((Math.atan(narrowestTrackM / 2 / comHeightM) * 180) / Math.PI, 1)}°`, 'higher', 'calculated'),
    figure('front-springs', 'Front springs, each', spring(0), `${number(spring(0) / 1000)} kN/m`, null, 'rated'),
    figure('rear-springs', 'Rear springs, each', spring(rear), `${number(spring(rear) / 1000)} kN/m`, null, 'rated'),
    figure('damping', 'Damping, half loaded', damping, `${number(damping * 100)}% of critical`, null, 'calculated'),
    share('grip', 'Tyre grip against stock', 1 + modifiers.tractionBonus),
    share('brake-cooling', 'Brake cooling against stock', 1 + modifiers.brakeCoolingBonus),
    figure('fuel-capacity', 'Fuel tank', spec.fuelCapacityL, `${number(spec.fuelCapacityL)} L`, 'higher', 'rated'),
    share('radiator', 'Radiator against stock', modifiers.radiatorMultiplier),
    share('retarder', 'Retarder against stock', modifiers.retarderMultiplier),
    figure('anti-roll', 'Anti-roll bars against the springs', modifiers.antiRollShare, `${number(modifiers.antiRollShare * 100)}%`, null, 'rated'),
    share('grip-mud', 'Extra grip in mud', modifiers.surfaceGrip.mud ?? 0),
    share('grip-tarmac', 'Extra grip on tarmac', modifiers.surfaceGrip.tarmac ?? 0),
  ];
}

/** The same vehicle with two sets of parts, figure by figure, both from the resolver the game drives on. */
export function compareConfigurations(
  stock: VehicleSpec,
  installed: readonly GarageUpgradeId[],
  proposed: readonly GarageUpgradeId[],
): FigureComparison[] {
  const after = vehicleFigures(resolveVehicle(stock, proposed));
  return vehicleFigures(resolveVehicle(stock, installed)).map((before, i) => {
    const next = after[i];
    const changed = before.text !== next.text;
    const effect = !changed || before.better === null ? 'neutral'
      : (next.value > before.value) === (before.better === 'higher') ? 'better' : 'worse';
    return { id: before.id, label: before.label, before: before.text, after: next.text, changed, effect, source: before.source };
  });
}
