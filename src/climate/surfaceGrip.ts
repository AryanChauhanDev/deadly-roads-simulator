/**
 * Grip and rolling resistance of one road surface in a given ground state, in
 * the units the physics uses: a multiplier on SURFACE_FRICTION_BASE and a
 * rolling-resistance coefficient.
 *
 * Basis: the average road adhesion coefficients tabulated in J. Y. Wong,
 * "Theory of Ground Vehicles" (after Taborek): dry asphalt 0.8 to 0.9, wet
 * asphalt 0.5 to 0.7, wet earth road about 0.55, hard-packed snow 0.2, ice
 * 0.1. Quoted from memory of the standard table, not re-checked against the
 * book. Wet conditions are applied as ratios to the game's own dry values, so
 * dry ground behaves exactly as before. Gravel, rock and mud ratios, and the
 * rolling-resistance additions, are design estimates inside that picture.
 */
import { SURFACE_FRICTION_BASE, type SurfaceType } from '../schemas/world.ts';
import { SOIL_CAPACITY_MM, type GroundState } from './ground.ts';

export const SNOW_MU = 0.2;
export const ICE_MU_AT_ZERO = 0.1;
/** Cold ice has less melt water on it, so it grips a little better. */
export const ICE_MU_DEEP_COLD = 0.16;

const WET_RATIO: Readonly<Record<SurfaceType, number>> = {
  tarmac: 0.71, gravel: 0.83, rock: 0.78, mud: 1, water_crossing: 1,
};
/** Same dry values HeavyVehiclePhysics uses. */
const DRY_ROLLING: Readonly<Record<SurfaceType, number>> = {
  tarmac: 0.022, gravel: 0.03, rock: 0.022, mud: 0.055, water_crossing: 0.022,
};
const MAX_MUD_DEPTH_M: Readonly<Record<SurfaceType, number>> = {
  tarmac: 0, gravel: 0.08, rock: 0, mud: 0.3, water_crossing: 0,
};

export interface SurfaceCondition {
  surface: SurfaceType;
  /** Absolute coefficient of friction. */
  mu: number;
  /** mu over the surface's dry base value: what WeatherState carries. */
  frictionMultiplier: number;
  rollingResistanceCoefficient: number;
  wetness: number;
  standingWaterMm: number;
  mudDepthM: number;
  snowDepthM: number;
  iceMm: number;
  /** Extra depth at a ford on top of the map's own water. */
  fordRiseM: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function surfaceCondition(surface: SurfaceType, ground: GroundState, roadTempC: number): SurfaceCondition {
  const base = SURFACE_FRICTION_BASE[surface];
  const saturation = ground.soilWaterMm / SOIL_CAPACITY_MM;
  const film = clamp01(ground.surfaceWaterMm / 0.5);

  // Unpaved ground turns to mud when full of water, and sets hard in frost.
  const mudStart = surface === 'gravel' ? 0.7 : 0.45;
  const soft = clamp01((saturation - mudStart) / (surface === 'gravel' ? 0.3 : 0.5)) * clamp01((roadTempC + 3) / 3);
  const mudDepthM = MAX_MUD_DEPTH_M[surface] * soft;
  const mudShare = MAX_MUD_DEPTH_M[surface] > 0 ? mudDepthM / MAX_MUD_DEPTH_M[surface] : 0;

  let mu: number;
  if (surface === 'mud') {
    // The base value is wet clay; dried out it is a firmer earth road.
    mu = base * lerp(1.15, 1, Math.max(film, clamp01((saturation - 0.2) / 0.25))) * (1 - 0.25 * mudShare);
  } else {
    mu = base * lerp(1, WET_RATIO[surface], film) * (1 - 0.2 * mudShare);
  }

  const ice = clamp01(ground.iceMm / 0.5);
  mu = lerp(mu, lerp(ICE_MU_AT_ZERO, ICE_MU_DEEP_COLD, clamp01(-roadTempC / 15)), ice);
  // A ford does not hold snow.
  const snowDepthM = surface === 'water_crossing' ? 0 : ground.snowDepthM;
  mu = lerp(mu, Math.min(mu, SNOW_MU), clamp01(snowDepthM / 0.02));

  return {
    surface,
    mu,
    frictionMultiplier: mu / base,
    rollingResistanceCoefficient:
      DRY_ROLLING[surface] +
      Math.min(0.06, snowDepthM * 0.3) +
      (surface === 'mud' ? 0.09 : 0.02) * mudShare +
      (surface === 'gravel' ? 0.004 * film : 0),
    wetness: film,
    standingWaterMm: surface === 'water_crossing' ? 0 : ground.pondMm + ground.surfaceWaterMm,
    mudDepthM,
    snowDepthM,
    iceMm: ground.iceMm,
    fordRiseM: surface === 'water_crossing' ? Math.min(0.5, ground.riverMm * 0.004) : 0,
  };
}
