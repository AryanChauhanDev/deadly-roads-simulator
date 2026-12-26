import { describe, expect, it } from 'vitest';
import {
  CLIMATE_CATALOG,
  ClimateDriver,
  createClimateRecord,
  daylight,
  dryGround,
  stepGround,
  weatherAt,
  type ClimateFrame,
  type GroundForcing,
} from '../../src/climate/index.ts';
import { readClimateSave } from '../../src/schemas/climate.ts';
import type { SurfaceType } from '../../src/schemas/index.ts';
import { EXTREME_MAPS_100, getLevelById } from '../../src/world/LevelCatalog.ts';

const SURFACES: SurfaceType[] = ['tarmac', 'gravel', 'rock', 'mud', 'water_crossing'];
/** The first map that uses a profile, so the driver can be run on it. */
const mapOf = (profileId: string) => {
  const labels = CLIMATE_CATALOG.profiles.find((p) => p.id === profileId)!.regionLabels;
  return EXTREME_MAPS_100.find((m) => labels.includes(m.regionLabel))!;
};
const frost: GroundForcing = {
  airTempC: -20,
  roadTempC: -20,
  rainMm: 0,
  snowMm: 0.02,
  windMps: 4,
  cloudCover: 0.9,
  sunFraction: 0,
  shaded: false,
};

describe('climate edges', () => {
  it('keeps the lightest snowfall as snow in deep frost, never as water or ice', () => {
    let ground = dryGround(0.3);
    for (let h = 0; h < 48; h++) ground = stepGround(ground, frost, 1);
    expect(ground.iceMm).toBe(0);
    expect(ground.surfaceWaterMm).toBe(0);
    expect(ground.soilWaterMm).toBeLessThanOrEqual(dryGround(0.3).soilWaterMm);
    expect(ground.snowWaterMm).toBeGreaterThan(0.5);
    // A frame-sized step must not lose it either.
    expect(stepGround(dryGround(0.3), frost, 1 / 120).iceMm).toBe(0);
  });

  it('never jumps in visibility when freezing rain takes over from snow or gives way to it', () => {
    let worst = 0;
    let freezingSeen = 0;
    for (const id of ['norway', 'alps', 'iceland']) {
      const level = mapOf(id);
      for (let seed = 1; seed <= 4; seed++) {
        const key = { mapId: level.id, profile: CLIMATE_CATALOG.profiles.find((p) => p.id === id)!, season: 'winter' as const, seed };
        for (let slot = 0; slot < 360; slot++) {
          if (weatherAt(key, slot * 6 + 3).stateId !== 'freezing-rain') continue;
          freezingSeen++;
          const start = Math.max(0, slot * 6 - 1);
          const driver = new ClimateDriver(level, { version: 1, seed, season: 'winter', hours: start });
          let previous: ClimateFrame | null = null;
          for (let minute = 0; minute < 9 * 60; minute++) {
            const frame = driver.frame({ surface: 'tarmac', altitudeM: CLIMATE_CATALOG.profiles.find((p) => p.id === id)!.refElevationM });
            if (frame.preset.label === 'Freezing rain') {
              expect(Math.min(frame.temperatureC, frame.roadTemperatureC)).toBeLessThanOrEqual(0);
            }
            if (previous) worst = Math.max(worst, Math.abs(Math.log(frame.preset.visibilityM / previous.preset.visibilityM)));
            previous = frame;
            driver.advance(1 / 60);
          }
        }
      }
    }
    expect(freezingSeen).toBeGreaterThan(5);
    // The same bound the timeline test holds: a full swing takes half an hour or more.
    expect(worst).toBeLessThan((2 / 60 / 0.9) * Math.log(1800 / 75));
  }, 60_000);

  it('moves daylight by a day at a time, also where a season starts again', () => {
    for (const profile of CLIMATE_CATALOG.profiles) {
      for (const season of profile.seasons) {
        const key = { mapId: 'x', profile, season: season.id, seed: 1 };
        let previous = weatherAt(key, 12).dayOfYear;
        for (let day = 1; day <= 2 * season.days + 2; day++) {
          const now = weatherAt(key, day * 24 + 12).dayOfYear;
          const apart = Math.abs(now - previous);
          expect(Math.min(apart, 365 - apart), `${profile.id} ${season.id} day ${day}`).toBeLessThanOrEqual(1);
          previous = now;
        }
      }
    }
  });

  it('refuses a clock that would freeze the game or break it', () => {
    expect(readClimateSave({ version: 1, seed: 1, season: 'winter', hours: 1e12 })).toBeNull();
    expect(readClimateSave({ version: 1, seed: 1, season: 'winter', hours: 24 * 365 })).not.toBeNull();
    const level = getLevelById('himalayan-pass');
    const driver = new ClimateDriver(level, createClimateRecord(level, 1));
    driver.setTimeOfDay(Number.NaN);
    expect(driver.record().hours).toBe(level.timeOfDayHours);
  });

  it('has a finite day from pole to pole, with polar day and polar night', () => {
    expect(daylight(80, 172).dayLengthH).toBe(24);
    expect(daylight(80, 355).dayLengthH).toBe(0);
    expect(daylight(-80, 355).dayLengthH).toBe(24);
    for (const latitude of [-90, -70, 0, 66, 70, 90]) {
      for (let day = 1; day <= 365; day++) {
        const d = daylight(latitude, day);
        expect([d.sunriseH, d.sunsetH, d.dayLengthH].every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('keeps every profile and season within physical limits: snow, rain, grip', () => {
    for (const profile of CLIMATE_CATALOG.profiles) {
      const level = mapOf(profile.id);
      for (const season of profile.seasons) {
        const driver = new ClimateDriver(level, { version: 1, seed: 3, season: season.id, hours: 0 });
        for (let i = 0; i < 300; i++) {
          driver.advance(7.3);
          const altitudeM = profile.refElevationM + ((i % 5) - 2) * 500;
          const surface = SURFACES[i % SURFACES.length];
          const f = driver.frame({ surface, altitudeM, shaded: i % 3 === 0 });
          const at = `${profile.id} ${season.id} ${f.temperatureC.toFixed(1)} C`;
          if (f.precipitation.kind === 'snow') expect(f.temperatureC, at).toBeLessThan(1.5);
          if (f.precipitation.kind === 'rain') expect(f.temperatureC, at).toBeGreaterThan(-6);
          expect(f.surface.frictionMultiplier, at).toBeGreaterThan(0.05);
          expect(f.surface.frictionMultiplier, at).toBeLessThanOrEqual(1.2);
          expect(f.surface.rollingResistanceCoefficient, at).toBeGreaterThanOrEqual(0.022);
          expect(f.surface.rollingResistanceCoefficient, at).toBeLessThanOrEqual(0.21);
          expect(Object.values(f.ground).every((v) => Number.isFinite(v) && v >= 0), at).toBe(true);
        }
      }
    }
  }, 60_000);

  it('never snows or freezes on the desert map, whatever the season', () => {
    const level = getLevelById('desert-canyon');
    for (const season of ['winter', 'spring', 'summer', 'monsoon', 'autumn'] as const) {
      const driver = new ClimateDriver(level, createClimateRecord(level, 2, season));
      for (let i = 0; i < 500; i++) {
        driver.advance(5.1);
        const f = driver.frame({ surface: 'gravel', altitudeM: level.route.baseElevationM + level.route.totalClimbM });
        expect(f.precipitation.kind).not.toBe('snow');
        expect(f.ground.snowDepthM + f.ground.iceMm).toBe(0);
      }
    }
  });

  it('gives the same answer whatever was asked before: other heights, shade, an earlier clock', () => {
    const level = getLevelById('sach-pass');
    const record = { version: 1, seed: 12, season: 'winter' as const, hours: 500.4 };
    const wandered = new ClimateDriver(level, record);
    wandered.frame({ surface: 'rock', altitudeM: 4400, shaded: true });
    wandered.frame({ surface: 'gravel', altitudeM: 3590 });
    wandered.advance(70);
    wandered.frame({ surface: 'gravel', altitudeM: 3610 });
    wandered.setTimeOfDay(1.25);
    wandered.frame({ surface: 'gravel', altitudeM: 3610 });
    const direct = new ClimateDriver(level, wandered.record());
    for (const altitudeM of [3600, 4400, 3610]) {
      expect(wandered.frame({ surface: 'gravel', altitudeM })).toEqual(direct.frame({ surface: 'gravel', altitudeM }));
    }
  });
});
