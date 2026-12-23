import type { VehicleCategory, VehicleSpec } from '../schemas/vehicle.ts';

export type AcousticEngineType =
  | 'diesel_i6'
  | 'diesel_v8'
  | 'diesel_v12'
  | 'diesel_i4'
  | 'diesel_i3'
  | 'diesel_vintage_thumper'
  | 'electric_ev';

export type ExhaustStyle =
  | 'straight_pipe'
  | 'vertical_stack'
  | 'rear_coach'
  | 'underbody_muffled'
  | 'open_manifold'
  | 'ev_silent';

export type HornStyle =
  | 'himalayan_air'
  | 'dual_highway'
  | 'military_bellow'
  | 'coach_chime'
  | 'pickup_dual'
  | 'classic_brass'
  | 'electric_ping'
  | 'tractor_horn';

export type AuxUnitStyle =
  | 'none'
  | 'reefer_unit'
  | 'mixer_drum'
  | 'hydraulic_pump'
  | 'cooling_fan';

export type RetarderStyle = 'jake_brake' | 'exhaust_flap' | 'ev_regen' | 'none';
export type BovStyle = 'flutter' | 'pssh' | 'none';
export type DoorHissStyle = 'bus_pneumatic' | 'truck_heavy' | 'tractor_none';

export interface VehicleAcousticProfile {
  vehicleId: string;
  category: VehicleCategory;
  archetype: string;
  engineType: AcousticEngineType;
  cylinders: number;
  /** Number of combustion events per single crankshaft revolution (cylinders / 2 for 4-stroke). */
  firingPerRev: number;
  /** Estimated engine displacement in liters (0 for EV). */
  displacementL: number;
  idleRpm: number;
  peakTorqueRpm: number;
  redlineRpm: number;
  /** Multiplier shifting fundamental voice pitch based on displacement & deterministic variant seed. */
  pitchScale: number;
  /** Overall combustion aggressiveness / load bark (0..1). */
  exhaustBark: number;
  exhaustStyle: ExhaustStyle;
  /** Primary & secondary tailpipe/manifold formant resonance frequencies (Hz). */
  exhaustResonanceHz: readonly [number, number];
  /** Exhaust resonator Q factor. */
  exhaustResonanceQ: number;
  /** Low-pass muffler cutoff at idle and full-load redline (Hz). */
  mufflerIdleHz: number;
  mufflerPeakHz: number;
  /** Direct-injection diesel metallic knock intensity (0..1). */
  dieselKnock: number;
  /** Uneven cylinder-to-cylinder idle cam chop / lope depth (0..1). */
  idleLopeDepth: number;
  /** Engine base gain before cab/perspective shaping. */
  engineBaseGain: number;
  /** Soft-clip waveshaper drive amount (higher = grittier/throatier). */
  saturationDrive: number;

  // Turbocharger
  turboPresent: boolean;
  turboTuned: boolean;
  turboWhistleBaseHz: number;
  turboWhistleSpanHz: number;
  turboGain: number;
  turboSpoolTimeS: number;
  bovStyle: BovStyle;
  flutterStrength: number;

  // Retarder / Exhaust / Jake brake
  retarderStyle: RetarderStyle;
  retarderRoughness: number;
  retarderGain: number;

  // Transmission / Differential / Axle whine
  gearWhineGain: number;
  gearWhineBaseHz: number;
  gearWhineSpanHz: number;

  // Auxiliary mechanical unit
  auxUnit: AuxUnitStyle;
  auxFreqHz: number;
  auxGain: number;

  // Cabin acoustic isolation (0 = completely open air, 1 = plush coach cabin)
  cabinInsulation: number;

  // Horn chord & air-valve profile
  hornStyle: HornStyle;
  hornNotesHz: readonly number[];
  hornFilterHz: number;
  hornFilterQ: number;
  hornGain: number;
  hornAttackS: number;

  // Safety & pneumatic details
  hasReverseBeep: boolean;
  reverseBeepHz: number;
  reverseBeepPeriodS: number;
  hasAirBrakes: boolean;
  doorHissStyle: DoorHissStyle;
  shiftHissStrength: number;
  governorPurgeIntervalS: number;

  // Electric traction motor / inverter (only active when engineType === 'electric_ev')
  evInverterBaseHz: number;
  evInverterSpanHz: number;
  evAvasHz: number;
  evRegenHz: number;
}

/** Deterministic FNV-1a 32-bit hash for unique per-vehicle acoustic DNA. */
export function hashVehicleId(id: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic PRNG (Mulberry32) seeded from a 32-bit hash. */
export function createAcousticRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function inferArchetypeFromId(spec: VehicleSpec): string {
  const id = spec.id.toLowerCase();
  if (id === 'garuda-k650') return 'bonneted-tipper';
  if (id === 'himachal-sherpa-420') return 'alpine-coach';
  // Fleet ids follow: fleet-<category>-<nn>-<archetype>
  const parts = id.split('-');
  if (parts.length >= 4 && parts[0] === 'fleet') {
    return parts.slice(3).join('-');
  }
  if (spec.category === 'bus') return 'alpine-coach';
  if (spec.category === 'tractor') return 'utility';
  return 'cabover-cargo';
}

function pickHornNotes(
  style: HornStyle,
  rand: () => number,
): { notes: number[]; filterHz: number; filterQ: number; gain: number; attackS: number } {
  const detune = 0.94 + rand() * 0.14; // +/- 6..8% unique horn tuning per vehicle
  switch (style) {
    case 'himalayan_air':
      // Classic Indian highway triple-tube musical air chord (rich major/suspended voicing)
      return {
        notes: [207.65 * detune, 261.63 * detune, 311.13 * detune],
        filterHz: 1850 + rand() * 450,
        filterQ: 2.8,
        gain: 0.31,
        attackS: 0.032,
      };
    case 'military_bellow':
      // Deep thunderous twin brass air-horn (6x6 army/expedition rigs)
      return {
        notes: [138.59 * detune, 174.61 * detune],
        filterHz: 1380 + rand() * 320,
        filterQ: 3.1,
        gain: 0.33,
        attackS: 0.042,
      };
    case 'dual_highway':
      // Authoritative Euro/American twin air horn
      return {
        notes: [164.81 * detune, 207.65 * detune],
        filterHz: 1620 + rand() * 380,
        filterQ: 2.5,
        gain: 0.29,
        attackS: 0.03,
      };
    case 'coach_chime':
      // Refined dual-note alpine coach air horn
      return {
        notes: [246.94 * detune, 311.13 * detune],
        filterHz: 1750 + rand() * 320,
        filterQ: 2.2,
        gain: 0.26,
        attackS: 0.028,
      };
    case 'pickup_dual':
      // Crisp automotive electromagnetic twin-disc horn
      return {
        notes: [392.0 * detune, 493.88 * detune],
        filterHz: 2400 + rand() * 500,
        filterQ: 2.0,
        gain: 0.22,
        attackS: 0.012,
      };
    case 'electric_ping':
      // Modern clean city e-bus dual electromagnetic horn
      return {
        notes: [349.23 * detune, 440.0 * detune],
        filterHz: 2250 + rand() * 350,
        filterQ: 1.9,
        gain: 0.23,
        attackS: 0.014,
      };
    case 'classic_brass':
      // Vintage single-tone brass Klaxon / farm tractor horn
      return {
        notes: [293.66 * detune],
        filterHz: 1450 + rand() * 350,
        filterQ: 3.6,
        gain: 0.24,
        attackS: 0.02,
      };
    case 'tractor_horn':
      // Single gritty agricultural electric horn
      return {
        notes: [311.13 * detune, 329.63 * detune * 1.015],
        filterHz: 1950 + rand() * 400,
        filterQ: 2.6,
        gain: 0.22,
        attackS: 0.016,
      };
  }
}

/**
 * Resolves a unique, physically grounded acoustic profile for any of the
 * 152 vehicles (2 procedural originals + 150 catalog trucks/buses/tractors).
 */
export function resolveVehicleAcousticProfile(
  spec: VehicleSpec,
  archetypeOverride?: string | null,
  options?: { turboTuned?: boolean },
): VehicleAcousticProfile {
  const archetype = (archetypeOverride || inferArchetypeFromId(spec)).toLowerCase();
  const seed = hashVehicleId(spec.id);
  const rand = createAcousticRng(seed);
  const microPitch = 0.92 + rand() * 0.16; // unique tuning across archetype variants
  const microColor = rand();
  const turboTuned = Boolean(options?.turboTuned);
  const isSixWheel = spec.axles.length >= 3;
  const powerHp = Math.max(25, spec.powerHp);
  const torqueNm = Math.max(120, spec.torqueNm);

  let engineType: AcousticEngineType = 'diesel_i6';
  let cylinders = 6;
  let exhaustStyle: ExhaustStyle = 'underbody_muffled';
  let exhaustResonanceHz: [number, number] = [125, 290];
  let exhaustResonanceQ = 2.4;
  let mufflerIdleHz = 280;
  let mufflerPeakHz = 1150;
  let exhaustBark = 0.58;
  let dieselKnock = 0.45;
  let idleLopeDepth = 0.22;
  let engineBaseGain = 0.34;
  let saturationDrive = 14;
  let turboPresent = true;
  let turboWhistleBaseHz = 1350;
  let turboWhistleSpanHz = 2400;
  let turboGain = 0.05;
  let turboSpoolTimeS = 0.32;
  let bovStyle: BovStyle = 'flutter';
  let flutterStrength = 0.65;
  let retarderStyle: RetarderStyle = 'jake_brake';
  let retarderRoughness = 0.72;
  let retarderGain = 0.19;
  let gearWhineGain = 0.032;
  let gearWhineBaseHz = 260;
  let gearWhineSpanHz = 780;
  let auxUnit: AuxUnitStyle = 'none';
  let auxFreqHz = 110;
  let auxGain = 0;
  let cabinInsulation = 0.52;
  let hornStyle: HornStyle = 'dual_highway';
  let hasReverseBeep = true;
  let reverseBeepHz = 1220;
  let reverseBeepPeriodS = 0.72;
  let hasAirBrakes = true;
  let doorHissStyle: DoorHissStyle = 'truck_heavy';
  let shiftHissStrength = 0.6;
  let governorPurgeIntervalS = 28 + rand() * 14;
  let evInverterBaseHz = 180;
  let evInverterSpanHz = 1950;
  let evAvasHz = 390;
  let evRegenHz = 520;

  if (spec.category === 'truck') {
    switch (archetype) {
      case 'army-6x6':
        engineType = powerHp >= 380 || microColor > 0.55 ? 'diesel_v12' : 'diesel_v8';
        cylinders = engineType === 'diesel_v12' ? 12 : 8;
        exhaustStyle = 'straight_pipe';
        exhaustResonanceHz = [95, 215];
        exhaustResonanceQ = 2.9;
        mufflerIdleHz = 340;
        mufflerPeakHz = 1580;
        exhaustBark = 0.92;
        dieselKnock = 0.68;
        idleLopeDepth = 0.42;
        engineBaseGain = 0.4;
        saturationDrive = 22;
        turboWhistleBaseHz = 1180;
        turboWhistleSpanHz = 2650;
        turboGain = 0.068;
        turboSpoolTimeS = 0.42;
        bovStyle = 'flutter';
        flutterStrength = 0.95;
        retarderStyle = 'jake_brake';
        retarderRoughness = 0.95;
        retarderGain = 0.24;
        gearWhineGain = 0.052;
        gearWhineBaseHz = 210;
        gearWhineSpanHz = 860;
        cabinInsulation = 0.34;
        hornStyle = 'military_bellow';
        shiftHissStrength = 0.85;
        break;
      case 'logging':
        engineType = powerHp >= 400 ? 'diesel_v8' : 'diesel_i6';
        cylinders = engineType === 'diesel_v8' ? 8 : 6;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [104, 240];
        exhaustResonanceQ = 2.7;
        mufflerIdleHz = 320;
        mufflerPeakHz = 1480;
        exhaustBark = 0.86;
        dieselKnock = 0.62;
        idleLopeDepth = 0.38;
        engineBaseGain = 0.38;
        saturationDrive = 19;
        turboWhistleBaseHz = 1280;
        turboWhistleSpanHz = 2500;
        turboGain = 0.062;
        turboSpoolTimeS = 0.38;
        bovStyle = 'flutter';
        flutterStrength = 0.88;
        retarderStyle = 'jake_brake';
        retarderRoughness = 0.9;
        retarderGain = 0.23;
        gearWhineGain = 0.04;
        cabinInsulation = 0.44;
        hornStyle = 'himalayan_air';
        shiftHissStrength = 0.78;
        break;
      case 'bonneted-tipper':
        engineType = powerHp >= 410 ? 'diesel_v8' : 'diesel_i6';
        cylinders = engineType === 'diesel_v8' ? 8 : 6;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [112, 265];
        exhaustResonanceQ = 2.6;
        mufflerIdleHz = 310;
        mufflerPeakHz = 1380;
        exhaustBark = 0.78;
        dieselKnock = 0.65;
        idleLopeDepth = 0.34;
        engineBaseGain = 0.37;
        saturationDrive = 17;
        turboWhistleBaseHz = 1340;
        turboWhistleSpanHz = 2450;
        turboGain = 0.056;
        turboSpoolTimeS = 0.34;
        bovStyle = 'flutter';
        flutterStrength = 0.8;
        retarderStyle = 'jake_brake';
        retarderRoughness = 0.85;
        retarderGain = 0.21;
        gearWhineGain = 0.036;
        cabinInsulation = 0.46;
        hornStyle = 'himalayan_air';
        shiftHissStrength = 0.72;
        break;
      case 'cabover-cargo':
        engineType = powerHp >= 420 ? 'diesel_v8' : 'diesel_i6';
        cylinders = engineType === 'diesel_v8' ? 8 : 6;
        exhaustStyle = 'underbody_muffled';
        exhaustResonanceHz = [122, 295];
        exhaustResonanceQ = 2.2;
        mufflerIdleHz = 265;
        mufflerPeakHz = 1180;
        exhaustBark = 0.62;
        dieselKnock = 0.42;
        idleLopeDepth = 0.2;
        engineBaseGain = 0.34;
        saturationDrive = 13;
        turboWhistleBaseHz = 1480;
        turboWhistleSpanHz = 2550;
        turboGain = 0.052;
        turboSpoolTimeS = 0.28;
        bovStyle = 'pssh';
        flutterStrength = 0.58;
        retarderStyle = 'jake_brake';
        retarderRoughness = 0.72;
        retarderGain = 0.18;
        cabinInsulation = 0.6;
        hornStyle = microColor > 0.45 ? 'dual_highway' : 'himalayan_air';
        shiftHissStrength = 0.68;
        break;
      case 'cement-mixer':
        engineType = 'diesel_i6';
        cylinders = 6;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [115, 255];
        mufflerIdleHz = 290;
        mufflerPeakHz = 1220;
        exhaustBark = 0.7;
        dieselKnock = 0.58;
        idleLopeDepth = 0.3;
        engineBaseGain = 0.36;
        saturationDrive = 16;
        turboWhistleBaseHz = 1320;
        turboWhistleSpanHz = 2250;
        turboGain = 0.048;
        auxUnit = 'mixer_drum';
        auxFreqHz = 68 + rand() * 18;
        auxGain = 0.068;
        cabinInsulation = 0.48;
        hornStyle = 'himalayan_air';
        break;
      case 'crane':
        engineType = isSixWheel ? 'diesel_v8' : 'diesel_i6';
        cylinders = isSixWheel ? 8 : 6;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [108, 248];
        mufflerIdleHz = 300;
        mufflerPeakHz = 1280;
        exhaustBark = 0.74;
        dieselKnock = 0.56;
        idleLopeDepth = 0.32;
        engineBaseGain = 0.36;
        auxUnit = 'hydraulic_pump';
        auxFreqHz = 285 + rand() * 75;
        auxGain = 0.048;
        cabinInsulation = 0.46;
        hornStyle = 'dual_highway';
        reverseBeepHz = 1080;
        break;
      case 'flatbed':
        engineType = powerHp >= 390 ? 'diesel_v8' : 'diesel_i6';
        cylinders = engineType === 'diesel_v8' ? 8 : 6;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [118, 275];
        mufflerIdleHz = 295;
        mufflerPeakHz = 1340;
        exhaustBark = 0.72;
        dieselKnock = 0.52;
        idleLopeDepth = 0.27;
        turboGain = 0.058;
        bovStyle = 'flutter';
        flutterStrength = 0.74;
        hornStyle = 'dual_highway';
        cabinInsulation = 0.52;
        break;
      case 'tanker':
        engineType = 'diesel_i6';
        cylinders = 6;
        exhaustStyle = 'underbody_muffled';
        exhaustResonanceHz = [108, 250];
        exhaustResonanceQ = 2.8;
        mufflerIdleHz = 250;
        mufflerPeakHz = 1120;
        exhaustBark = 0.65;
        dieselKnock = 0.44;
        idleLopeDepth = 0.22;
        turboGain = 0.054;
        bovStyle = 'pssh';
        flutterStrength = 0.55;
        cabinInsulation = 0.62;
        hornStyle = 'dual_highway';
        reverseBeepHz = 1320;
        break;
      case 'refrigerated':
        engineType = 'diesel_i6';
        cylinders = 6;
        exhaustStyle = 'underbody_muffled';
        exhaustResonanceHz = [126, 305];
        mufflerIdleHz = 255;
        mufflerPeakHz = 1120;
        exhaustBark = 0.56;
        dieselKnock = 0.36;
        idleLopeDepth = 0.16;
        turboGain = 0.048;
        bovStyle = 'pssh';
        flutterStrength = 0.48;
        auxUnit = 'reefer_unit';
        auxFreqHz = 148 + rand() * 34;
        auxGain = 0.042;
        cabinInsulation = 0.68;
        hornStyle = 'dual_highway';
        break;
      case 'pickup':
        engineType = 'diesel_i4';
        cylinders = 4;
        exhaustStyle = 'underbody_muffled';
        exhaustResonanceHz = [165, 390];
        exhaustResonanceQ = 2.0;
        mufflerIdleHz = 340;
        mufflerPeakHz = 1420;
        exhaustBark = 0.54;
        dieselKnock = 0.38;
        idleLopeDepth = 0.18;
        engineBaseGain = 0.3;
        saturationDrive = 11;
        turboWhistleBaseHz = 1950;
        turboWhistleSpanHz = 2900;
        turboGain = 0.045;
        turboSpoolTimeS = 0.2;
        bovStyle = 'pssh';
        flutterStrength = 0.62;
        retarderStyle = 'exhaust_flap';
        retarderRoughness = 0.4;
        retarderGain = 0.11;
        gearWhineGain = 0.022;
        cabinInsulation = 0.58;
        hornStyle = 'pickup_dual';
        hasReverseBeep = false;
        hasAirBrakes = false;
        doorHissStyle = 'tractor_none';
        shiftHissStrength = 0;
        break;
      default:
        engineType = 'diesel_i6';
        cylinders = 6;
        break;
    }
  } else if (spec.category === 'bus') {
    doorHissStyle = 'bus_pneumatic';
    hasAirBrakes = true;
    hasReverseBeep = true;
    reverseBeepHz = 1160 + Math.round(rand() * 140);
    reverseBeepPeriodS = 0.68;
    hornStyle = 'coach_chime';

    switch (archetype) {
      case 'electric-city':
        engineType = 'electric_ev';
        cylinders = 0;
        exhaustStyle = 'ev_silent';
        exhaustBark = 0;
        dieselKnock = 0;
        idleLopeDepth = 0;
        engineBaseGain = 0.2;
        turboPresent = false;
        turboGain = 0;
        bovStyle = 'none';
        flutterStrength = 0;
        retarderStyle = 'ev_regen';
        retarderRoughness = 0.1;
        retarderGain = 0.13;
        gearWhineGain = 0.048;
        gearWhineBaseHz = 340;
        gearWhineSpanHz = 1180;
        cabinInsulation = 0.72;
        hornStyle = 'electric_ping';
        evInverterBaseHz = 165 + rand() * 55;
        evInverterSpanHz = 1850 + rand() * 480;
        evAvasHz = 330 + rand() * 90;
        evRegenHz = 480 + rand() * 120;
        shiftHissStrength = 0;
        governorPurgeIntervalS = 42 + rand() * 18;
        break;
      case 'alpine-coach':
      case 'sleeper-coach':
        engineType = 'diesel_i6';
        cylinders = 6;
        exhaustStyle = 'rear_coach';
        exhaustResonanceHz = [110, 260];
        exhaustResonanceQ = 2.0;
        mufflerIdleHz = 215;
        mufflerPeakHz = 890;
        exhaustBark = 0.44;
        dieselKnock = 0.28;
        idleLopeDepth = 0.14;
        engineBaseGain = 0.28;
        saturationDrive = 10;
        turboWhistleBaseHz = 1520;
        turboWhistleSpanHz = 2400;
        turboGain = 0.04;
        turboSpoolTimeS = 0.36;
        bovStyle = 'pssh';
        flutterStrength = 0.38;
        retarderStyle = 'exhaust_flap';
        retarderRoughness = 0.48;
        retarderGain = 0.15;
        gearWhineGain = 0.036;
        gearWhineBaseHz = 310;
        gearWhineSpanHz = 960;
        auxUnit = archetype === 'sleeper-coach' ? 'reefer_unit' : 'cooling_fan';
        auxFreqHz = archetype === 'sleeper-coach' ? 128 + rand() * 24 : 92 + rand() * 22;
        auxGain = archetype === 'sleeper-coach' ? 0.025 : 0.03;
        cabinInsulation = archetype === 'sleeper-coach' ? 0.78 : 0.68;
        hornStyle = microColor > 0.5 ? 'coach_chime' : 'himalayan_air';
        shiftHissStrength = 0.55;
        break;
      case 'city-bus':
      case 'articulated':
        engineType = 'diesel_i6';
        cylinders = 6;
        exhaustStyle = 'rear_coach';
        exhaustResonanceHz = [116, 272];
        mufflerIdleHz = 235;
        mufflerPeakHz = 960;
        exhaustBark = archetype === 'articulated' ? 0.58 : 0.48;
        dieselKnock = 0.36;
        idleLopeDepth = 0.2;
        engineBaseGain = 0.31;
        turboWhistleBaseHz = 1420;
        turboWhistleSpanHz = 2250;
        turboGain = 0.044;
        retarderStyle = 'exhaust_flap';
        retarderRoughness = 0.54;
        retarderGain = 0.15;
        gearWhineGain = 0.056; // classic ZF transit bus whine
        gearWhineBaseHz = 340;
        gearWhineSpanHz = 1120;
        cabinInsulation = 0.58;
        hornStyle = 'coach_chime';
        governorPurgeIntervalS = 18 + rand() * 10;
        break;
      case 'double-decker':
        engineType = 'diesel_i6';
        cylinders = 6;
        exhaustStyle = 'rear_coach';
        exhaustResonanceHz = [100, 232];
        mufflerIdleHz = 225;
        mufflerPeakHz = 910;
        exhaustBark = 0.55;
        dieselKnock = 0.38;
        idleLopeDepth = 0.22;
        engineBaseGain = 0.32;
        gearWhineGain = 0.05;
        gearWhineBaseHz = 290;
        gearWhineSpanHz = 980;
        cabinInsulation = 0.62;
        hornStyle = 'dual_highway';
        governorPurgeIntervalS = 20 + rand() * 10;
        break;
      case 'open-top-tour':
        engineType = 'diesel_i6';
        cylinders = 6;
        exhaustStyle = 'underbody_muffled';
        exhaustResonanceHz = [128, 285];
        mufflerIdleHz = 290;
        mufflerPeakHz = 1180;
        exhaustBark = 0.62;
        dieselKnock = 0.44;
        idleLopeDepth = 0.24;
        engineBaseGain = 0.34;
        gearWhineGain = 0.042;
        cabinInsulation = 0.12; // open roof sightseeing deck!
        hornStyle = 'coach_chime';
        break;
      case 'school-bus':
        engineType = powerHp >= 250 ? 'diesel_v8' : 'diesel_i6';
        cylinders = engineType === 'diesel_v8' ? 8 : 6;
        exhaustStyle = 'underbody_muffled';
        exhaustResonanceHz = [124, 290];
        mufflerIdleHz = 285;
        mufflerPeakHz = 1220;
        exhaustBark = 0.64;
        dieselKnock = 0.52;
        idleLopeDepth = 0.28;
        engineBaseGain = 0.34;
        cabinInsulation = 0.46;
        hornStyle = 'dual_highway';
        break;
      case 'minibus':
      case 'staff-shuttle':
        engineType = 'diesel_i4';
        cylinders = 4;
        exhaustStyle = 'underbody_muffled';
        exhaustResonanceHz = [155, 365];
        mufflerIdleHz = 310;
        mufflerPeakHz = 1320;
        exhaustBark = 0.5;
        dieselKnock = 0.4;
        idleLopeDepth = 0.19;
        engineBaseGain = 0.3;
        turboWhistleBaseHz = 1880;
        turboWhistleSpanHz = 2700;
        turboGain = 0.044;
        turboSpoolTimeS = 0.22;
        retarderStyle = 'exhaust_flap';
        retarderRoughness = 0.36;
        retarderGain = 0.1;
        gearWhineGain = 0.028;
        cabinInsulation = archetype === 'staff-shuttle' ? 0.6 : 0.48;
        hornStyle = 'pickup_dual';
        hasAirBrakes = false;
        shiftHissStrength = 0;
        break;
    }
  } else {
    // Tractor category (50 vehicles across 10 archetypes)
    hasAirBrakes = false;
    doorHissStyle = 'tractor_none';
    shiftHissStrength = 0;
    hasReverseBeep = archetype === 'construction' || archetype === 'front-loader';
    reverseBeepHz = 1040 + Math.round(rand() * 140);
    hornStyle = 'tractor_horn';
    retarderStyle = 'exhaust_flap';
    retarderRoughness = 0.52;
    retarderGain = 0.1;
    gearWhineGain = 0.048; // agricultural straight-cut spur gears!
    gearWhineBaseHz = 230;
    gearWhineSpanHz = 720;

    switch (archetype) {
      case 'vintage':
        engineType = 'diesel_vintage_thumper';
        cylinders = microColor > 0.55 ? 2 : 1;
        exhaustStyle = 'open_manifold';
        exhaustResonanceHz = [88, 198];
        exhaustResonanceQ = 3.2;
        mufflerIdleHz = 380;
        mufflerPeakHz = 1520;
        exhaustBark = 0.9;
        dieselKnock = 0.88;
        idleLopeDepth = 0.72; // unmistakable slow hit-and-miss / 2-cyl thump!
        engineBaseGain = 0.39;
        saturationDrive = 22;
        turboPresent = false;
        turboGain = 0;
        bovStyle = 'none';
        flutterStrength = 0;
        retarderStyle = 'none';
        retarderGain = 0;
        gearWhineGain = 0.058;
        cabinInsulation = 0.04;
        hornStyle = 'classic_brass';
        break;
      case 'compact':
      case 'orchard-narrow':
      case 'vineyard':
        engineType = 'diesel_i3';
        cylinders = 3;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [152, 345];
        exhaustResonanceQ = 2.6;
        mufflerIdleHz = 350;
        mufflerPeakHz = 1380;
        exhaustBark = 0.68;
        dieselKnock = 0.66;
        idleLopeDepth = 0.42; // 3-cyl odd firing pulse cadence
        engineBaseGain = 0.35;
        saturationDrive = 17;
        turboPresent = powerHp >= 65;
        turboWhistleBaseHz = 2150;
        turboWhistleSpanHz = 2500;
        turboGain = turboPresent ? 0.032 : 0;
        turboSpoolTimeS = 0.24;
        bovStyle = turboPresent ? 'pssh' : 'none';
        flutterStrength = turboPresent ? 0.35 : 0;
        cabinInsulation = archetype === 'compact' ? 0.14 : 0.08;
        break;
      case 'utility':
        engineType = powerHp >= 75 ? 'diesel_i4' : 'diesel_i3';
        cylinders = engineType === 'diesel_i4' ? 4 : 3;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [132, 305];
        exhaustResonanceQ = 2.7;
        mufflerIdleHz = 340;
        mufflerPeakHz = 1420;
        exhaustBark = 0.74;
        dieselKnock = 0.72;
        idleLopeDepth = 0.44;
        engineBaseGain = 0.36;
        saturationDrive = 18;
        turboPresent = powerHp >= 60;
        turboWhistleBaseHz = 1850;
        turboWhistleSpanHz = 2450;
        turboGain = turboPresent ? 0.038 : 0;
        auxUnit = 'cooling_fan';
        auxFreqHz = 86 + rand() * 20;
        auxGain = 0.032;
        cabinInsulation = 0.12;
        break;
      case 'front-loader':
      case 'construction':
        engineType = powerHp >= 110 ? 'diesel_i6' : 'diesel_i4';
        cylinders = engineType === 'diesel_i6' ? 6 : 4;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [122, 285];
        mufflerIdleHz = 315;
        mufflerPeakHz = 1360;
        exhaustBark = 0.76;
        dieselKnock = 0.62;
        idleLopeDepth = 0.34;
        engineBaseGain = 0.36;
        turboPresent = true;
        turboWhistleBaseHz = 1620;
        turboWhistleSpanHz = 2500;
        turboGain = 0.048;
        auxUnit = 'hydraulic_pump';
        auxFreqHz = archetype === 'construction' ? 320 + rand() * 90 : 275 + rand() * 75;
        auxGain = 0.056;
        cabinInsulation = 0.38;
        hasAirBrakes = archetype === 'construction' && spec.curbWeightKg > 5500;
        break;
      case 'row-crop':
        engineType = powerHp >= 135 ? 'diesel_i6' : 'diesel_i4';
        cylinders = engineType === 'diesel_i6' ? 6 : 4;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [116, 268];
        mufflerIdleHz = 305;
        mufflerPeakHz = 1320;
        exhaustBark = 0.74;
        dieselKnock = 0.56;
        idleLopeDepth = 0.3;
        engineBaseGain = 0.35;
        turboPresent = true;
        turboWhistleBaseHz = 1480;
        turboWhistleSpanHz = 2600;
        turboGain = 0.052;
        auxUnit = 'cooling_fan';
        auxFreqHz = 95 + rand() * 18;
        auxGain = 0.032;
        cabinInsulation = 0.42;
        break;
      case 'cabbed-heavy':
      case 'equal-wheel-4wd':
        engineType = 'diesel_i6';
        cylinders = 6;
        exhaustStyle = 'vertical_stack';
        exhaustResonanceHz = [98, 226];
        exhaustResonanceQ = 2.8;
        mufflerIdleHz = 290;
        mufflerPeakHz = 1350;
        exhaustBark = 0.84;
        dieselKnock = 0.54;
        idleLopeDepth = 0.32;
        engineBaseGain = 0.38;
        saturationDrive = 19;
        turboPresent = true;
        turboWhistleBaseHz = 1280;
        turboWhistleSpanHz = 2700;
        turboGain = 0.064;
        turboSpoolTimeS = 0.34;
        bovStyle = 'flutter';
        flutterStrength = 0.78;
        retarderStyle = 'exhaust_flap';
        retarderGain = 0.14;
        auxUnit = 'hydraulic_pump';
        auxFreqHz = 250 + rand() * 65;
        auxGain = 0.038;
        cabinInsulation = 0.48;
        hasAirBrakes = true;
        hornStyle = 'dual_highway';
        break;
    }
  }

  // Estimate physical displacement (L) from torque & engine family
  const displacementL =
    engineType === 'electric_ev'
      ? 0
      : clamp(
          Math.round((torqueNm / (turboPresent ? 165 : 108)) * 10) / 10,
          engineType === 'diesel_vintage_thumper' ? 1.8 : 2.1,
          engineType === 'diesel_v12' ? 22.0 : engineType === 'diesel_v8' ? 16.4 : 13.0,
        );

  // Larger displacement sounds deeper; smaller displacement sounds tighter/higher
  const dispNorm = engineType === 'electric_ev' ? 0.5 : clamp((displacementL - 2.0) / 16.0, 0, 1);
  const dispPitchScale = engineType === 'electric_ev' ? 1.0 : 1.12 - dispNorm * 0.24;
  const pitchScale = clamp(dispPitchScale * microPitch, 0.76, 1.24);

  // Apply aftermarket turbo_tune garage upgrade audibly!
  if (turboTuned && engineType !== 'electric_ev') {
    turboPresent = true;
    turboGain = clamp(turboGain * 1.48, 0.055, 0.11);
    turboWhistleBaseHz *= 1.08;
    turboWhistleSpanHz *= 1.15;
    turboSpoolTimeS = Math.max(0.14, turboSpoolTimeS * 0.72);
    bovStyle = 'flutter';
    flutterStrength = clamp(Math.max(flutterStrength, 0.85) * 1.2, 0.85, 1.0);
    exhaustBark = clamp(exhaustBark + 0.1, 0, 1);
  }

  const horn = pickHornNotes(hornStyle, rand);

  return {
    vehicleId: spec.id,
    category: spec.category,
    archetype,
    engineType,
    cylinders,
    firingPerRev: engineType === 'electric_ev' ? 0 : Math.max(0.5, cylinders / 2),
    displacementL,
    idleRpm: spec.idleRpm,
    peakTorqueRpm: spec.peakTorqueRpm,
    redlineRpm: spec.redlineRpm,
    pitchScale,
    exhaustBark,
    exhaustStyle,
    exhaustResonanceHz: [
      Math.round(exhaustResonanceHz[0] * microPitch * (1.06 - dispNorm * 0.12)),
      Math.round(exhaustResonanceHz[1] * microPitch * (1.06 - dispNorm * 0.12)),
    ],
    exhaustResonanceQ,
    mufflerIdleHz: Math.round(mufflerIdleHz * (0.94 + microColor * 0.12)),
    mufflerPeakHz: Math.round(mufflerPeakHz * (0.94 + microColor * 0.12)),
    dieselKnock,
    idleLopeDepth,
    engineBaseGain,
    saturationDrive,
    turboPresent,
    turboTuned,
    turboWhistleBaseHz: Math.round(turboWhistleBaseHz * (0.93 + rand() * 0.14)),
    turboWhistleSpanHz: Math.round(turboWhistleSpanHz * (0.94 + rand() * 0.12)),
    turboGain,
    turboSpoolTimeS,
    bovStyle,
    flutterStrength,
    retarderStyle,
    retarderRoughness,
    retarderGain,
    gearWhineGain,
    gearWhineBaseHz: Math.round(gearWhineBaseHz * (0.92 + rand() * 0.16)),
    gearWhineSpanHz: Math.round(gearWhineSpanHz * (0.92 + rand() * 0.16)),
    auxUnit,
    auxFreqHz: Math.round(auxFreqHz),
    auxGain,
    cabinInsulation,
    hornStyle,
    hornNotesHz: horn.notes.map((f) => Math.round(f * 100) / 100),
    hornFilterHz: Math.round(horn.filterHz),
    hornFilterQ: horn.filterQ,
    hornGain: horn.gain,
    hornAttackS: horn.attackS,
    hasReverseBeep,
    reverseBeepHz,
    reverseBeepPeriodS,
    hasAirBrakes,
    doorHissStyle,
    shiftHissStrength,
    governorPurgeIntervalS,
    evInverterBaseHz: Math.round(evInverterBaseHz),
    evInverterSpanHz: Math.round(evInverterSpanHz),
    evAvasHz: Math.round(evAvasHz),
    evRegenHz: Math.round(evRegenHz),
  };
}
