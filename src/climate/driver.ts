/**
 * The one object the game talks to. It exists only when a save names a season;
 * otherwise the map keeps its fixed weather exactly as before.
 */
import {
  CLIMATE_TIMELINE_VERSION,
  readClimateSave,
  type ClimateProfileSpec,
  type ClimateSaveRecord,
} from '../schemas/climate.ts';
import type { LevelSpec, PrecipitationKind } from '../schemas/level.ts';
import type { WeatherPresetSpec, WeatherState } from '../schemas/weather.ts';
import type { CliffSide, SurfaceType, Vec3 } from '../schemas/world.ts';
import { dryGround, stepGround, type GroundForcing, type GroundState } from './ground.ts';
import { CLIMATE_CATALOG, daylight, profileForLevel, seasonOf, type Daylight } from './profiles.ts';
import { surfaceCondition, type SurfaceCondition } from './surfaceGrip.ts';
import { airTemperatureC, weatherAt, type TimelineKey, type WeatherSample } from './timeline.ts';

type ClimateLevel = Pick<LevelSpec, 'id' | 'regionLabel' | 'season' | 'timeOfDayHours'>;

/** Weather run before the season starts, so the ground is not blank on day one. */
const SPINUP_HOURS = 240;
/** Ground is worked out per height band this tall. */
const ALTITUDE_BAND_M = 50;
/** Antecedent snow doubles this far above the reference height and is gone this far below. */
const SNOWLINE_SPAN_M = 600;

export interface ClimateConditions {
  surface: SurfaceType;
  altitudeM: number;
  /** A stretch the sun does not reach; see isShadedStretch. */
  shaded?: boolean;
}

export interface ClimateFrame {
  /** Drop-in for a WeatherPresetSpec: what WeatherAndDisasterSystem reads from a preset. */
  preset: WeatherPresetSpec;
  temperatureC: number;
  roadTemperatureC: number;
  precipitation: { kind: PrecipitationKind; intensity: number };
  ground: GroundState;
  surface: SurfaceCondition;
  daylight: Daylight;
}

/** Lowest friction multiplier climate produces is about 0.1 (ice on tarmac). */
export const CLIMATE_FRICTION_FLOOR = 0.05;

/** WeatherState plus the two things today's physics has no way to hear yet. */
export interface ClimateWeatherState extends WeatherState {
  /** Replaces the physics' own per-surface value while climate runs. */
  rollingResistanceCoefficient: number;
  /** Lowest friction multiplier to honour, instead of the usual 0.35. */
  surfaceFrictionFloor: number;
}

export function createClimateRecord(level: ClimateLevel, seed: number, season = level.season): ClimateSaveRecord {
  return { version: CLIMATE_TIMELINE_VERSION, seed: Math.trunc(seed), season, hours: level.timeOfDayHours };
}

/** Roads run colder than the air on clear nights and much warmer in sun. */
function roadTemperatureC(airC: number, cloud: number, sunFraction: number, shaded: boolean): number {
  const clearSky = 1 - cloud;
  if (shaded) return airC - 1.5 * clearSky;
  return airC + clearSky * (8 * sunFraction - 2.5 * (1 - Math.min(1, sunFraction * 4)));
}

function sunFraction(day: Daylight, hourOfDay: number): number {
  if (hourOfDay <= day.sunriseH || hourOfDay >= day.sunsetH) return 0;
  return Math.sin((Math.PI * (hourOfDay - day.sunriseH)) / day.dayLengthH);
}

/** 1 = falls as snow, 0 = as rain. Freezing rain stays liquid until it is very cold. */
function snowShare(sample: WeatherSample, airC: number): number {
  const liquid = sample.freezing * Math.max(0, Math.min(1, airC + 6));
  return Math.max(0, Math.min(1, 1.5 - airC)) * (1 - liquid);
}

export class ClimateDriver {
  private readonly key: TimelineKey;
  private readonly profile: ClimateProfileSpec;
  private hours: number;
  /** Ground at each midnight since spin-up, per height band and shade. */
  private readonly checkpoints = new Map<string, GroundState[]>();
  /** The last whole hour reached per band, so a frame does not replay its day. */
  private readonly latest = new Map<string, { hour: number; state: GroundState }>();

  public static forLevel(level: ClimateLevel, saved: unknown): ClimateDriver | null {
    const record = readClimateSave(saved);
    const profile = profileForLevel(level);
    if (!record || !profile || !seasonOf(profile, record.season)) return null;
    return new ClimateDriver(level, record);
  }

  public constructor(level: ClimateLevel, record: ClimateSaveRecord) {
    const profile = profileForLevel(level);
    if (!profile || !seasonOf(profile, record.season)) {
      throw new Error(`No ${record.season} climate for ${level.regionLabel}`);
    }
    this.profile = profile;
    this.key = { mapId: level.id, profile, season: record.season, seed: record.seed };
    this.hours = record.hours;
  }

  public get latitudeDeg(): number {
    return this.profile.latitudeDeg;
  }

  public record(): ClimateSaveRecord {
    return { version: CLIMATE_TIMELINE_VERSION, seed: this.key.seed, season: this.key.season, hours: this.hours };
  }

  public advance(gameHours: number): void {
    if (Number.isFinite(gameHours) && gameHours > 0) this.hours += gameHours;
  }

  /** Moves the clock within the current day. */
  public setTimeOfDay(hourOfDay: number): void {
    if (!Number.isFinite(hourOfDay)) return;
    this.hours = Math.floor(this.hours / 24) * 24 + (((hourOfDay % 24) + 24) % 24);
  }

  public timeOfDayHours(): number {
    return this.hours % 24;
  }

  public frame({ surface, altitudeM, shaded = false }: ClimateConditions): ClimateFrame {
    const sample = weatherAt(this.key, this.hours);
    const day = daylight(this.profile.latitudeDeg, sample.dayOfYear);
    const airC = airTemperatureC(sample, altitudeM);
    const roadC = roadTemperatureC(airC, sample.cloudCover, sunFraction(day, sample.hourOfDay), shaded);
    const ground = this.groundAt(altitudeM, shaded);
    const condition = surfaceCondition(surface, ground, roadC);

    const falling = sample.precipitationMmPerH;
    const snow = snowShare(sample, airC);
    const snowing = falling > 0.05 && snow > 0.5;
    const state = CLIMATE_CATALOG.states[sample.stateId];
    // Rain only freezes on something at or below zero; above that it is ordinary rain.
    const label = state.freezing && Math.min(airC, roadC) > 0 ? 'Rain' : state.label;
    const precipitation: ClimateFrame['precipitation'] =
      falling > 0.05
        ? snowing
          ? { kind: 'snow', intensity: Math.min(1, 0.35 + falling / 8) }
          : { kind: 'rain', intensity: sample.rainIntensity }
        : sample.dust > 0.3
          ? { kind: 'dust', intensity: 0.6 * sample.dust }
          : { kind: 'none', intensity: 0 };

    // Falling snow hides far more than the same water falling as rain.
    const sight = 1 - 0.4 * snow * Math.min(1, falling);
    return {
      preset: {
        id: sample.weather,
        label: snowing ? (sample.weather === 'storm' ? 'Blizzard' : 'Snowfall') : label,
        rainIntensity: snowing ? 0 : sample.rainIntensity,
        fogDensity: sample.fogDensity / sight,
        visibilityM: sample.visibilityM * sight,
        surfaceFrictionMultiplier: condition.frictionMultiplier,
        crosswindMps: sample.crosswindMps,
        ambientLightMultiplier: sample.ambientLightMultiplier,
        description: `${sample.season.label}, ${this.profile.label}`,
      },
      temperatureC: airC,
      roadTemperatureC: roadC,
      precipitation,
      ground,
      surface: condition,
      daylight: day,
    };
  }

  /** `base` supplies what climate does not decide (the time scale). */
  public weatherState(base: WeatherState, frame: ClimateFrame): ClimateWeatherState {
    const p = frame.preset;
    return {
      ...base,
      weather: p.id,
      temperatureC: frame.temperatureC,
      timeOfDayHours: this.timeOfDayHours(),
      rainIntensity: p.rainIntensity,
      fogDensity: p.fogDensity,
      visibilityM: p.visibilityM,
      surfaceFrictionMultiplier: frame.surface.frictionMultiplier,
      crosswindMps: p.crosswindMps,
      rollingResistanceCoefficient: frame.surface.rollingResistanceCoefficient,
      surfaceFrictionFloor: CLIMATE_FRICTION_FLOOR,
    };
  }

  private forcing(hours: number, altitudeM: number, shaded: boolean): GroundForcing {
    const sample = weatherAt(this.key, hours);
    const day = daylight(this.profile.latitudeDeg, sample.dayOfYear);
    const sun = sunFraction(day, sample.hourOfDay);
    const airC = airTemperatureC(sample, altitudeM);
    const snow = snowShare(sample, airC);
    return {
      airTempC: airC,
      roadTempC: roadTemperatureC(airC, sample.cloudCover, sun, shaded),
      rainMm: sample.precipitationMmPerH * (1 - snow),
      snowMm: sample.precipitationMmPerH * snow,
      windMps: sample.crosswindMps,
      cloudCover: sample.cloudCover,
      sunFraction: sun,
      shaded,
    };
  }

  /** The history from season start to now, replayed from the nearest stored midnight. */
  private groundAt(altitudeM: number, shaded: boolean): GroundState {
    const band = Math.round(altitudeM / ALTITUDE_BAND_M) * ALTITUDE_BAND_M;
    const cacheKey = `${band}|${shaded}`;
    let midnights = this.checkpoints.get(cacheKey);
    if (!midnights) {
      const season = seasonOf(this.profile, this.key.season)!;
      const byHeight = Math.max(0, 1 + (band - this.profile.refElevationM) / SNOWLINE_SPAN_M);
      midnights = [dryGround(season.antecedentSoil, Math.min(1, season.antecedentSnowM * byHeight))];
      this.checkpoints.set(cacheKey, midnights);
    }
    const step = (state: GroundState, fromH: number, dtH: number) =>
      stepGround(state, this.forcing(fromH + dtH / 2 - SPINUP_HOURS, band, shaded), dtH);

    const elapsed = this.hours + SPINUP_HOURS;
    const day = Math.floor(elapsed / 24);
    while (midnights.length <= day) {
      let state = midnights[midnights.length - 1];
      const start = (midnights.length - 1) * 24;
      for (let h = 0; h < 24; h++) state = step(state, start + h, 1);
      midnights.push(state);
    }
    const wholeHour = Math.floor(elapsed);
    const cached = this.latest.get(cacheKey);
    const reuse = cached !== undefined && cached.hour >= day * 24 && cached.hour <= wholeHour;
    let hour = reuse ? cached.hour : day * 24;
    let state = reuse ? cached.state : midnights[day];
    for (; hour < wholeHour; hour++) state = step(state, hour, 1);
    this.latest.set(cacheKey, { hour, state });
    return elapsed > hour ? step(state, hour, elapsed - hour) : state;
  }
}

/**
 * True when the cut wall stands between the road and the midday sun. The map's
 * +Z is taken as north (a design choice); the sun is to the south above the
 * equator and to the north below it.
 */
export function isShadedStretch(
  sample: { right: Vec3; cliffSide: CliffSide },
  latitudeDeg: number,
): boolean {
  if (sample.cliffSide !== 'left' && sample.cliffSide !== 'right') return false;
  const wallZ = sample.cliffSide === 'right' ? -sample.right.z : sample.right.z;
  return wallZ * (latitudeDeg >= 0 ? -1 : 1) > 0.5;
}
