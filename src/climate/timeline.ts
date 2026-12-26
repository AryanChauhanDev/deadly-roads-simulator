/**
 * The weather over time. Every value is computed straight from (map, seed,
 * season, hours), with no stored state, so a reload gives the same sky and any
 * moment can be asked for directly.
 *
 * Time is cut into 6 h slots. A slot usually follows a 36 h spell and sometimes
 * draws its own weather; both draws use the season's weights, so weather
 * persists while each state still turns up as often as its weight says. The
 * first 1.5 h of a slot blend from the one before.
 */
import weatherJson from '../schemas/data/weather_presets.json' with { type: 'json' };
import {
  CLIMATE_TIMELINE_VERSION,
  type ClimateProfileSpec,
  type ClimateSeasonSpec,
  type ClimateStateId,
} from '../schemas/climate.ts';
import type { SeasonId } from '../schemas/level.ts';
import type { WeatherCatalogSpec, WeatherId } from '../schemas/weather.ts';
import { CLIMATE_CATALOG, moistureFactor, seasonOf } from './profiles.ts';
import { hashText, randomAt, smoothNoise, smoothstep01 } from './random.ts';

const PRESETS = (weatherJson as WeatherCatalogSpec).presets;

export const SLOT_HOURS = 6;
const SPELL_SLOTS = 6;
const FOLLOW_SPELL = 0.6;
const TRANSITION_HOURS = 1.5;
const MAX_WIND_MPS = 30;

const enum Stream { Follow, Spell, Slot, Gust, Temperature }

export interface TimelineKey {
  mapId: string;
  profile: ClimateProfileSpec;
  season: SeasonId;
  seed: number;
}

export interface WeatherSample {
  stateId: ClimateStateId;
  weather: WeatherId;
  precipitationMmPerH: number;
  rainIntensity: number;
  visibilityM: number;
  fogDensity: number;
  cloudCover: number;
  crosswindMps: number;
  ambientLightMultiplier: number;
  /** 0..1 */
  dust: number;
  /** 0..1, how much of the sky's water is freezing rain; blends with the slot. */
  freezing: number;
  hours: number;
  hourOfDay: number;
  dayOfYear: number;
  temperatureNoiseC: number;
  season: ClimateSeasonSpec;
  profile: ClimateProfileSpec;
}

function pick(weights: ClimateSeasonSpec['weights'], u: number): ClimateStateId {
  const entries = Object.entries(weights) as Array<[ClimateStateId, number]>;
  let left = u * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [id, w] of entries) {
    left -= w;
    if (left < 0) return id;
  }
  return entries[entries.length - 1][0];
}

function values(id: ClimateStateId) {
  const state = CLIMATE_CATALOG.states[id];
  const preset = PRESETS[state.weather];
  return {
    precipitationMmPerH: state.precipitationMmPerH,
    rainIntensity: state.rainIntensity,
    visibilityM: preset.visibilityM * state.visibilityScale,
    fogDensity: preset.fogDensity / state.visibilityScale,
    cloudCover: state.cloudCover,
    windMps: preset.crosswindMps * state.windScale,
    light: preset.ambientLightMultiplier,
    dust: state.dust ? 1 : 0,
    freezing: state.freezing ? 1 : 0,
  };
}

/** `hours` may be negative: the ground model looks back before the season starts. */
export function weatherAt(key: TimelineKey, hours: number): WeatherSample {
  const season = seasonOf(key.profile, key.season);
  if (!season) throw new Error(`Climate profile ${key.profile.id} has no season ${key.season}`);
  const seed = hashText(`${CLIMATE_TIMELINE_VERSION}|${key.mapId}|${key.season}|${key.seed}`);

  const slotState = (i: number): ClimateStateId =>
    pick(
      season.weights,
      randomAt(seed, Stream.Follow, i) < FOLLOW_SPELL
        ? randomAt(seed, Stream.Spell, Math.floor(i / SPELL_SLOTS))
        : randomAt(seed, Stream.Slot, i),
    );

  const slot = Math.floor(hours / SLOT_HOURS);
  const blend = smoothstep01((hours - slot * SLOT_HOURS) / TRANSITION_HOURS);
  const toId = slotState(slot);
  const fromId = blend < 1 ? slotState(slot - 1) : toId;
  const from = values(fromId);
  const to = values(toId);
  const lerp = (a: number, b: number) => a + (b - a) * blend;
  // Sight spans a factor of twenty between states, so it is blended by ratio.
  const logLerp = (a: number, b: number) => a * Math.pow(b / a, blend);

  const stateId = blend >= 0.5 ? toId : fromId;
  // Past its end a season runs back the way it came, so the sun never jumps by months.
  const lap = ((Math.floor(hours / 24) % (2 * season.days)) + 2 * season.days) % (2 * season.days);
  const day = lap < season.days ? lap : 2 * season.days - 1 - lap;
  const gust = 1 + 0.2 * smoothNoise(seed, Stream.Gust, hours, 1);

  return {
    stateId,
    weather: CLIMATE_CATALOG.states[stateId].weather,
    precipitationMmPerH: lerp(from.precipitationMmPerH, to.precipitationMmPerH) * moistureFactor(season),
    rainIntensity: lerp(from.rainIntensity, to.rainIntensity),
    visibilityM: logLerp(from.visibilityM, to.visibilityM),
    fogDensity: logLerp(from.fogDensity, to.fogDensity),
    cloudCover: lerp(from.cloudCover, to.cloudCover),
    crosswindMps: Math.min(MAX_WIND_MPS, lerp(from.windMps, to.windMps) * season.windScale * gust),
    ambientLightMultiplier: lerp(from.light, to.light),
    dust: lerp(from.dust, to.dust),
    freezing: lerp(from.freezing, to.freezing),
    hours,
    hourOfDay: ((hours % 24) + 24) % 24,
    dayOfYear: ((season.startDay - 1 + day) % 365) + 1,
    temperatureNoiseC: 2 * smoothNoise(seed, Stream.Temperature, hours, 24),
    season,
    profile: key.profile,
  };
}

/** Coldest before dawn, warmest about 14:00; cloud flattens the swing; lapse with height. */
export function airTemperatureC(sample: WeatherSample, altitudeM: number): number {
  const { season, profile } = sample;
  const mean = (season.tempMinC + season.tempMaxC) / 2;
  const swing = ((season.tempMaxC - season.tempMinC) / 2) * (1 - 0.55 * sample.cloudCover);
  const daily = Math.cos(((sample.hourOfDay - 14) * Math.PI) / 12);
  const evaporative = Math.min(1.5, sample.precipitationMmPerH / 2);
  const lapse = (profile.lapseRateCPerKm * (altitudeM - profile.refElevationM)) / 1000;
  return mean + swing * daily + sample.temperatureNoiseC - evaporative - lapse;
}
