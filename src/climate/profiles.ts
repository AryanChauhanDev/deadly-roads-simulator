import profilesJson from '../schemas/data/climate_profiles.json' with { type: 'json' };
import type { ClimateCatalogSpec, ClimateProfileSpec, ClimateSeasonSpec, ClimateStateId } from '../schemas/climate.ts';
import type { LevelSpec, SeasonId } from '../schemas/level.ts';

export const CLIMATE_CATALOG = profilesJson as unknown as ClimateCatalogSpec;

const BY_REGION = new Map(
  CLIMATE_CATALOG.profiles.flatMap((p) => p.regionLabels.map((label) => [label, p] as const)),
);

export function profileForLevel(level: Pick<LevelSpec, 'regionLabel'>): ClimateProfileSpec | null {
  return BY_REGION.get(level.regionLabel) ?? null;
}

export function seasonOf(profile: ClimateProfileSpec, season: SeasonId): ClimateSeasonSpec | null {
  return profile.seasons.find((s) => s.id === season) ?? null;
}

/**
 * Cold air holds less water, about 7 % less per degree (Clausius-Clapeyron), so
 * a winter snowfall is much lighter than a tropical downpour. 1 at 15 °C.
 */
export function moistureFactor(season: ClimateSeasonSpec): number {
  return Math.max(0.15, Math.min(1.6, Math.pow(1.07, (season.tempMinC + season.tempMaxC) / 2 - 15)));
}

/** Water-equivalent a year of the weighted weather states adds up to. */
export function expectedAnnualPrecipitationMm(profile: ClimateProfileSpec): number {
  return profile.seasons.reduce((year, season) => {
    const entries = Object.entries(season.weights) as Array<[ClimateStateId, number]>;
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    const mmPerH = entries.reduce((sum, [id, w]) => sum + w * CLIMATE_CATALOG.states[id].precipitationMmPerH, 0) / total;
    return year + mmPerH * moistureFactor(season) * 24 * season.days;
  }, 0);
}

export interface Daylight {
  sunriseH: number;
  sunsetH: number;
  dayLengthH: number;
}

/** Solar time, from Cooper's declination formula and the sunrise equation. */
export function daylight(latitudeDeg: number, dayOfYear: number): Daylight {
  const rad = Math.PI / 180;
  const declination = 23.44 * rad * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  const cosHourAngle = Math.max(-1, Math.min(1, -Math.tan(latitudeDeg * rad) * Math.tan(declination)));
  const dayLengthH = (2 * Math.acos(cosHourAngle)) / rad / 15;
  return { sunriseH: 12 - dayLengthH / 2, sunsetH: 12 + dayLengthH / 2, dayLengthH };
}
