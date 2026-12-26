import { describe, expect, it } from 'vitest';
import {
  CLIMATE_CATALOG,
  airTemperatureC,
  profileForLevel,
  seasonOf,
  weatherAt,
  type TimelineKey,
} from '../../src/climate/index.ts';
import { getLevelById } from '../../src/world/LevelCatalog.ts';

const key = (mapId = 'himalayan-pass', season: TimelineKey['season'] = 'monsoon', seed = 7): TimelineKey => ({
  mapId,
  profile: profileForLevel(getLevelById(mapId))!,
  season,
  seed,
});
const sky = (k: TimelineKey, from = 0, count = 400) =>
  Array.from({ length: count }, (_, i) => weatherAt(k, from + i * 3).stateId).join();

describe('weather timeline', () => {
  it('gives the same sky for the same map, seed, season and time, in any order of asking', () => {
    const late = weatherAt(key(), 2000.25);
    weatherAt(key(), 5);
    expect(weatherAt(key(), 2000.25)).toEqual(late);
  });

  it('changes with the seed, the map and the season', () => {
    const base = sky(key());
    expect(sky(key('himalayan-pass', 'monsoon', 8))).not.toBe(base);
    expect(sky(key('himalayan-pass', 'winter', 7))).not.toBe(base);
    expect(sky(key('exp-013-killar-kishtwar', 'monsoon', 7))).not.toBe(base);
  });

  // A failing test here means old saves would replay a different sky: bump CLIMATE_TIMELINE_VERSION.
  it('is pinned for timeline version 1', () => {
    expect([0, 30, 100, 500, 1000].map((h) => weatherAt(key(), h).stateId)).toMatchSnapshot();
    expect(Number(airTemperatureC(weatherAt(key(), 100), 2840).toFixed(3))).toMatchSnapshot();
  });

  it('draws each weather state about as often as the profile weights say', () => {
    const k = key();
    const weights = seasonOf(k.profile, 'monsoon')!.weights;
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    const n = 20_000;
    const seen: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const id = weatherAt(k, i * 6 + 3).stateId;
      seen[id] = (seen[id] ?? 0) + 1;
    }
    for (const [state, weight] of Object.entries(weights)) {
      expect(Math.abs((seen[state] ?? 0) / n - weight / total), state).toBeLessThan(0.025);
    }
    expect(Object.keys(seen).every((s) => s in weights)).toBe(true);
  });

  it('lets weather persist, without freezing it in place', () => {
    const k = key();
    let same = 0;
    for (let i = 1; i < 4000; i++) if (weatherAt(k, i * 6 + 3).stateId === weatherAt(k, i * 6 - 3).stateId) same++;
    // Independent draws with these weights would repeat about 36 % of the time.
    expect(same / 3999).toBeGreaterThan(0.45);
    expect(same / 3999).toBeLessThan(0.8);
  });

  it('never jumps: visibility, wind, rain and temperature move gradually', () => {
    const k = key();
    const step = 1 / 60;
    let previous = weatherAt(k, 0);
    let worst = 0;
    for (let h = step; h < 240; h += step) {
      const now = weatherAt(k, h);
      worst = Math.max(
        worst,
        Math.abs(Math.log(now.visibilityM / previous.visibilityM)) / Math.log(1800 / 75),
        Math.abs(now.crosswindMps - previous.crosswindMps) / 20,
        Math.abs(now.precipitationMmPerH - previous.precipitationMmPerH) / 8,
        Math.abs(airTemperatureC(now, 2840) - airTemperatureC(previous, 2840)) / 15,
      );
      previous = now;
    }
    // A full swing takes at least half an hour of game time.
    expect(worst).toBeLessThan(2 * step / 0.9);
  });

  it('cools with altitude at the profile lapse rate, and is warmer by day than before dawn', () => {
    const k = key('himalayan-pass', 'summer');
    const sample = weatherAt(k, 14);
    expect(airTemperatureC(sample, 2000) - airTemperatureC(sample, 4000)).toBeCloseTo(13, 5);
    let afternoon = 0;
    let dawn = 0;
    for (let day = 0; day < 30; day++) {
      afternoon += airTemperatureC(weatherAt(k, day * 24 + 14), 2800);
      dawn += airTemperatureC(weatherAt(k, day * 24 + 3), 2800);
    }
    expect((afternoon - dawn) / 30).toBeGreaterThan(5);
  });

  it('only ever names today\'s four weather presets', () => {
    for (const profile of CLIMATE_CATALOG.profiles) {
      for (const season of profile.seasons) {
        for (let h = 0; h < 300; h += 7) {
          const sample = weatherAt({ mapId: profile.id, profile, season: season.id, seed: 1 }, h);
          expect(['clear', 'fog', 'rain', 'storm']).toContain(sample.weather);
        }
      }
    }
  });
});
