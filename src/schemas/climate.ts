/**
 * Regional climate and season contracts.
 *
 * A profile belongs to one or more region labels (the `regionLabel` every level
 * already has), so maps get a climate without any change to their ids or data.
 */
import type { SeasonId } from './level.ts';
import type { WeatherId } from './weather.ts';

export const CLIMATE_SCHEMA_VERSION = 1;
/**
 * Version of the timeline and ground maths. Bump it whenever the same inputs
 * would give a different sky or ground: saves remember which one they ran on.
 */
export const CLIMATE_TIMELINE_VERSION = 1;

export type ClimateStateId = 'clear' | 'fog' | 'rain' | 'downpour' | 'storm' | 'dust' | 'freezing-rain';

export const CLIMATE_STATE_IDS: readonly ClimateStateId[] = [
  'clear', 'fog', 'rain', 'downpour', 'storm', 'dust', 'freezing-rain',
];

export interface ClimateStateSpec {
  label: string;
  /** Today's preset this state renders with and takes its base numbers from. */
  weather: WeatherId;
  /** Mean water-equivalent rate over a weather spell; falls as snow when cold. */
  precipitationMmPerH: number;
  /** Multiplies the preset's visibility; fog density is divided by it. */
  visibilityScale: number;
  rainIntensity: number;
  cloudCover: number;
  windScale: number;
  dust?: boolean;
  /** Stays liquid below 0 °C and freezes on whatever it touches. */
  freezing?: boolean;
}

export interface ClimateSeasonSpec {
  id: SeasonId;
  label: string;
  /** Day of the year (1..365) the season starts on. */
  startDay: number;
  days: number;
  /** Mean daily low and high at the profile's reference elevation. */
  tempMinC: number;
  tempMaxC: number;
  windScale: number;
  weights: Partial<Record<ClimateStateId, number>>;
  /** Snow lying at the reference elevation when the season starts. */
  antecedentSnowM: number;
  /** Ground moisture at season start, 0 (dust dry) .. 1 (saturated). */
  antecedentSoil: number;
}

export interface ClimateResearchNote {
  /** A `####` region heading in docs/REAL_WORLD_GEOGRAPHY_RESEARCH.md. */
  heading: string;
  facts: string;
}

export interface ClimateProfileSpec {
  id: string;
  label: string;
  regionLabels: string[];
  latitudeDeg: number;
  refElevationM: number;
  lapseRateCPerKm: number;
  seasons: ClimateSeasonSpec[];
  /** Where the numbers come from. Anything not in `research` is a design choice. */
  basis: { research: ClimateResearchNote[]; design: string };
}

export interface ClimateCatalogSpec {
  schemaVersion: 1;
  states: Record<ClimateStateId, ClimateStateSpec>;
  profiles: ClimateProfileSpec[];
}

/** Additive save field: absent means the map keeps its fixed weather. */
export interface ClimateSaveRecord {
  version: number;
  seed: number;
  season: SeasonId;
  /** Game hours since 00:00 on the season's first day. */
  hours: number;
}

const SEASON_IDS: readonly SeasonId[] = ['spring', 'summer', 'monsoon', 'autumn', 'winter'];
const WEATHER_IDS: readonly WeatherId[] = ['clear', 'fog', 'rain', 'storm'];

/** Ten years of game time. The ground is replayed from the season start, so a huge clock would hang the game. */
export const MAX_CLIMATE_HOURS = 24 * 365 * 10;

/** A record this build can replay, or null (then the map behaves as it did before). */
export function readClimateSave(value: unknown): ClimateSaveRecord | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Partial<ClimateSaveRecord>;
  if (r.version !== CLIMATE_TIMELINE_VERSION) return null;
  if (!Number.isInteger(r.seed) || !SEASON_IDS.includes(r.season as SeasonId)) return null;
  if (typeof r.hours !== 'number' || !Number.isFinite(r.hours) || r.hours < 0 || r.hours > MAX_CLIMATE_HOURS) return null;
  return { version: r.version, seed: r.seed!, season: r.season!, hours: r.hours };
}

export function validateClimateCatalog(catalog: ClimateCatalogSpec): string[] {
  const errors: string[] = [];
  if (catalog.schemaVersion !== CLIMATE_SCHEMA_VERSION) errors.push('schemaVersion must be 1');

  for (const id of CLIMATE_STATE_IDS) {
    const state = catalog.states[id];
    if (!state) {
      errors.push(`state ${id} missing`);
      continue;
    }
    if (!WEATHER_IDS.includes(state.weather)) errors.push(`state ${id}: unknown weather ${state.weather}`);
    if (!(state.precipitationMmPerH >= 0 && state.precipitationMmPerH <= 30)) errors.push(`state ${id}: precipitation rate`);
    if (!(state.visibilityScale > 0)) errors.push(`state ${id}: visibilityScale`);
    if (!(state.cloudCover >= 0 && state.cloudCover <= 1)) errors.push(`state ${id}: cloudCover`);
    if (!(state.rainIntensity >= 0 && state.rainIntensity <= 1)) errors.push(`state ${id}: rainIntensity`);
  }

  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const p of catalog.profiles) {
    const at = (msg: string) => errors.push(`profile ${p.id}: ${msg}`);
    if (ids.has(p.id)) at('duplicate id');
    ids.add(p.id);
    if (p.regionLabels.length === 0) at('no region labels');
    for (const label of p.regionLabels) {
      if (labels.has(label)) at(`region label "${label}" already claimed`);
      labels.add(label);
    }
    if (!(Math.abs(p.latitudeDeg) <= 70)) at('latitude outside ±70 (the day-length formula stops there)');
    if (!(p.lapseRateCPerKm >= 3 && p.lapseRateCPerKm <= 10)) at('lapse rate outside 3..10 °C/km');
    if (!p.basis?.design) at('no design-choice note');

    const seen = new Set<SeasonId>();
    let days = 0;
    const byStart = [...p.seasons].sort((a, b) => a.startDay - b.startDay);
    for (let i = 0; i < byStart.length; i++) {
      const s = byStart[i];
      const next = byStart[(i + 1) % byStart.length];
      if (!SEASON_IDS.includes(s.id)) at(`unknown season ${s.id}`);
      if (seen.has(s.id)) at(`season ${s.id} listed twice`);
      seen.add(s.id);
      days += s.days;
      if (((s.startDay - 1 + s.days) % 365) + 1 !== next.startDay) at(`season ${s.id} does not meet ${next.id}`);
      if (!(s.tempMinC < s.tempMaxC)) at(`${s.id}: temperature range`);
      if (!(s.windScale > 0)) at(`${s.id}: windScale`);
      if (!(s.antecedentSnowM >= 0 && s.antecedentSnowM <= 1)) at(`${s.id}: antecedentSnowM`);
      if (!(s.antecedentSoil >= 0 && s.antecedentSoil <= 1)) at(`${s.id}: antecedentSoil`);
      const entries = Object.entries(s.weights);
      if (entries.length === 0) at(`${s.id}: no weather weights`);
      for (const [state, weight] of entries) {
        if (!CLIMATE_STATE_IDS.includes(state as ClimateStateId)) at(`${s.id}: unknown state ${state}`);
        if (!(weight > 0)) at(`${s.id}: weight of ${state} must be positive`);
      }
    }
    if (days !== 365) at(`seasons cover ${days} days, not 365`);
  }
  return errors;
}
