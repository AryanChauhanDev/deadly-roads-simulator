/**
 * What the weather leaves on the ground. A bucket model, pure in its inputs:
 * the same history always gives the same ground.
 *
 * Physical basis: degree-day snow melt (a standard hydrology method, 4 mm/°C/day
 * here), fresh snow ten times deeper than its water, rain heat melting snow.
 * The drainage, drying, ice and traffic-clearing rates are design estimates.
 */

export interface GroundState {
  /** Water film on the running surface. */
  surfaceWaterMm: number;
  /** Puddles that sit where the ground can take no more. */
  pondMm: number;
  /** Moisture in the top layer, 0..SOIL_CAPACITY_MM. */
  soilWaterMm: number;
  /** Recent run-off feeding streams; raises fords. */
  riverMm: number;
  snowWaterMm: number;
  snowDepthM: number;
  iceMm: number;
}

export interface GroundForcing {
  airTempC: number;
  roadTempC: number;
  /** Liquid rain per hour. */
  rainMm: number;
  /** Snowfall per hour, as water. */
  snowMm: number;
  windMps: number;
  cloudCover: number;
  /** 0 at night, 1 with the sun at its highest. */
  sunFraction: number;
  shaded: boolean;
}

export const SOIL_CAPACITY_MM = 40;
const MELT_MM_PER_C_H = 4 / 24;
const FRESH_SNOW_RATIO = 10;
const SETTLED_SNOW_RATIO = 3.3;
const MAX_ICE_MM = 8;
const MAX_POND_MM = 30;

export function dryGround(soil01: number, snowDepthM = 0): GroundState {
  return {
    surfaceWaterMm: 0,
    pondMm: 0,
    soilWaterMm: Math.max(0, Math.min(1, soil01)) * SOIL_CAPACITY_MM,
    riverMm: 0,
    snowWaterMm: (snowDepthM * 1000) / SETTLED_SNOW_RATIO,
    snowDepthM,
    iceMm: 0,
  };
}

export function stepGround(state: GroundState, f: GroundForcing, dtH: number): GroundState {
  let { surfaceWaterMm, pondMm, soilWaterMm, riverMm, snowWaterMm, snowDepthM, iceMm } = state;
  const rain = f.rainMm * dtH;
  const sun = f.shaded ? 0 : f.sunFraction * (1 - f.cloudCover);

  // Snow: fall, settle, traffic and road clearing, then melt.
  snowWaterMm += f.snowMm * dtH;
  snowDepthM += (f.snowMm * dtH * FRESH_SNOW_RATIO) / 1000;
  let melt = 0;
  if (snowWaterMm > 0) {
    const settled = (snowWaterMm * SETTLED_SNOW_RATIO) / 1000;
    if (snowDepthM > settled) snowDepthM = settled + (snowDepthM - settled) * Math.pow(0.99, dtH);
    const kept = Math.pow(0.995, dtH);
    snowWaterMm *= kept;
    snowDepthM *= kept;

    const warm = Math.max(0, f.airTempC);
    const rate = warm * MELT_MM_PER_C_H + (f.airTempC > -3 ? 0.15 * sun : 0);
    melt = Math.min(snowWaterMm, rate * dtH + (rain * warm) / 80);
    snowDepthM *= (snowWaterMm - melt) / snowWaterMm;
    snowWaterMm -= melt;
    // Only a thaw clears a trace away: a light snowfall in frost is a trace at every step.
    if (melt > 0 && snowWaterMm < 0.05) {
      melt += snowWaterMm;
      snowWaterMm = 0;
      snowDepthM = 0;
    }
  }
  const liquid = rain + melt;

  // Drying: warmth, wind and clear sky; almost none while it rains.
  const warmth = Math.max(0, Math.min(1.5, (f.roadTempC + 5) / 25));
  const evaporation =
    (0.02 + 0.12 * (1 + f.windMps / 5) * warmth * (1 - 0.6 * f.cloudCover) * (f.shaded ? 0.5 : 1)) *
    (f.rainMm > 0.1 ? 0.1 : 1) *
    dtH;

  // Film: camber drains it, so it lasts a few hours after rain.
  surfaceWaterMm = Math.max(0, surfaceWaterMm * Math.pow(0.7, dtH) + liquid - evaporation);

  // Ground: soaks most of the water, drains slowly, ponds when full.
  soilWaterMm = soilWaterMm * Math.pow(0.996, dtH) + liquid * 0.7 - evaporation * 0.5;
  const excess = Math.max(0, soilWaterMm - SOIL_CAPACITY_MM);
  soilWaterMm = Math.max(0, Math.min(SOIL_CAPACITY_MM, soilWaterMm));
  pondMm = Math.max(0, Math.min(MAX_POND_MM, pondMm * Math.pow(0.9, dtH) + excess - evaporation));

  riverMm = riverMm * Math.pow(0.98, dtH) + liquid;

  // Frost turns the film to ice; a road above zero thaws it back.
  if (f.roadTempC <= 0) {
    iceMm = Math.min(MAX_ICE_MM, iceMm + surfaceWaterMm);
    surfaceWaterMm = 0;
    iceMm = Math.max(0, iceMm - 0.02 * dtH);
  } else if (iceMm > 0) {
    const thawed = Math.min(iceMm, (0.2 * f.roadTempC + 0.3 * sun) * dtH);
    iceMm -= thawed;
    surfaceWaterMm += thawed;
  }

  return { surfaceWaterMm, pondMm, soilWaterMm, riverMm, snowWaterMm, snowDepthM, iceMm };
}

export function groundFromHistory(
  initial: GroundState,
  history: ReadonlyArray<{ forcing: GroundForcing; dtH: number }>,
): GroundState {
  return history.reduce((state, h) => stepGround(state, h.forcing, h.dtH), initial);
}
