import { describe, expect, it } from 'vitest';
import {
  ClimateDriver,
  createClimateRecord,
  dryGround,
  groundFromHistory,
  isShadedStretch,
  surfaceCondition,
  type GroundForcing,
  type GroundState,
} from '../../src/climate/index.ts';
import { readClimateSave } from '../../src/schemas/climate.ts';
import { SURFACE_FRICTION_BASE, type SurfaceType, type WeatherState } from '../../src/schemas/index.ts';
import { getLevelById } from '../../src/world/LevelCatalog.ts';

const SURFACES: SurfaceType[] = ['tarmac', 'gravel', 'rock', 'mud', 'water_crossing'];
const forcing = (over: Partial<GroundForcing> = {}): GroundForcing => ({
  airTempC: 12,
  roadTempC: 12,
  rainMm: 0,
  snowMm: 0,
  windMps: 4,
  cloudCover: 0.5,
  sunFraction: 0,
  shaded: false,
  ...over,
});
const run = (from: GroundState, hours: number, over: Partial<GroundForcing> = {}) =>
  groundFromHistory(from, Array.from({ length: hours }, () => ({ forcing: forcing(over), dtH: 1 })));
const grip = (ground: GroundState, surface: SurfaceType, roadTempC = 12) =>
  surfaceCondition(surface, ground, roadTempC);

describe('ground state from weather history', () => {
  it('leaves dry ground exactly as the game treats it today', () => {
    for (const surface of SURFACES) {
      const c = grip(dryGround(0.2), surface);
      if (surface !== 'mud' && surface !== 'water_crossing') expect(c.frictionMultiplier).toBeCloseTo(1, 6);
    }
    expect(grip(dryGround(0.2), 'gravel').rollingResistanceCoefficient).toBeCloseTo(0.03, 6);
    expect(grip(dryGround(0.2), 'tarmac').rollingResistanceCoefficient).toBeCloseTo(0.022, 6);
    expect(grip(dryGround(0.2), 'mud').rollingResistanceCoefficient).toBeCloseTo(0.055, 6);
  });

  it('is a pure function: the same history gives the same ground and the input is untouched', () => {
    const start = dryGround(0.3);
    const copy = { ...start };
    expect(run(start, 30, { rainMm: 2 })).toEqual(run(start, 30, { rainMm: 2 }));
    expect(start).toEqual(copy);
  });

  it('wets in rain, costs grip, and dries again, faster in sun and wind than in shade', () => {
    const wet = run(dryGround(0.3), 3, { rainMm: 2 });
    expect(grip(wet, 'tarmac').wetness).toBeGreaterThan(0.9);
    // Wet asphalt keeps about 70 % of its dry grip.
    expect(grip(wet, 'tarmac').frictionMultiplier).toBeGreaterThan(0.65);
    expect(grip(wet, 'tarmac').frictionMultiplier).toBeLessThan(0.78);
    const sunny = run(wet, 4, { roadTempC: 25, windMps: 8, cloudCover: 0, sunFraction: 1 });
    const shady = run(wet, 4, { roadTempC: 8, windMps: 1, cloudCover: 0.9, shaded: true });
    expect(grip(sunny, 'tarmac').wetness).toBeLessThan(grip(shady, 'tarmac').wetness);
    expect(grip(run(wet, 48, { sunFraction: 0.5 }), 'tarmac').wetness).toBeLessThan(0.05);
  });

  it('turns days of rain into deep mud and higher fords that outlast the rain', () => {
    const soaked = run(dryGround(0.3), 48, { rainMm: 2 });
    const mud = grip(soaked, 'mud');
    expect(mud.mudDepthM).toBeGreaterThan(0.2);
    expect(mud.frictionMultiplier * SURFACE_FRICTION_BASE.mud).toBeLessThan(0.4);
    expect(mud.rollingResistanceCoefficient).toBeGreaterThan(0.11);
    expect(mud.standingWaterMm).toBeGreaterThan(1);
    expect(grip(soaked, 'water_crossing').fordRiseM).toBeGreaterThan(0.15);
    expect(grip(soaked, 'rock').mudDepthM).toBe(0);
    // A day later the surface water has gone but the mud has not.
    const later = run(soaked, 24, { sunFraction: 0.4 });
    expect(grip(later, 'mud').mudDepthM).toBeGreaterThan(0.08);
    expect(grip(later, 'tarmac').wetness).toBeLessThan(0.2);
  });

  it('lays snow, keeps it in frost and melts it in warmth', () => {
    const snowed = run(dryGround(0.3), 12, { airTempC: -5, roadTempC: -5, snowMm: 1.5 });
    const c = grip(snowed, 'gravel', -5);
    expect(c.snowDepthM).toBeGreaterThan(0.08);
    // Hard-packed snow: a tyre finds about 0.2.
    expect(c.frictionMultiplier * SURFACE_FRICTION_BASE.gravel).toBeLessThanOrEqual(0.21);
    expect(c.rollingResistanceCoefficient).toBeGreaterThan(0.04);
    const cold = run(snowed, 24, { airTempC: -5, roadTempC: -5 });
    const warm = run(snowed, 24, { airTempC: 8, roadTempC: 8 });
    expect(grip(cold, 'gravel', -5).snowDepthM).toBeGreaterThan(0.05);
    expect(grip(warm, 'gravel', 8).snowDepthM).toBe(0);
  });

  it('freezes a wet road into ice that shaded stretches keep after the sun thaws the rest', () => {
    const wet = run(dryGround(0.3), 2, { rainMm: 2 });
    const frozen = run(wet, 3, { airTempC: -4, roadTempC: -5 });
    const ice = grip(frozen, 'tarmac', -5);
    expect(ice.iceMm).toBeGreaterThan(0.2);
    expect(ice.frictionMultiplier * SURFACE_FRICTION_BASE.tarmac).toBeLessThan(0.2);
    expect(grip(run(frozen, 3, { airTempC: 2, roadTempC: 8, sunFraction: 1 }), 'tarmac', 8).iceMm).toBe(0);
    expect(grip(run(frozen, 3, { airTempC: 2, roadTempC: -1, shaded: true }), 'tarmac', -1).iceMm).toBeGreaterThan(0.2);
  });
});

const BASE: WeatherState = {
  weather: 'clear', timeOfDayHours: 9, timeScaleMultiplier: 12, rainIntensity: 0, fogDensity: 0.0011,
  visibilityM: 1800, surfaceFrictionMultiplier: 1, crosswindMps: 3.5,
};

describe('climate driver', () => {
  const himalaya = getLevelById('himalayan-pass');
  const sach = getLevelById('sach-pass');

  it('is absent for a save with no chosen season, so the map behaves as before', () => {
    expect(ClimateDriver.forLevel(himalaya, undefined)).toBeNull();
    expect(ClimateDriver.forLevel(himalaya, null)).toBeNull();
    expect(ClimateDriver.forLevel(himalaya, { version: 99, seed: 1, season: 'winter', hours: 4 })).toBeNull();
    // A season the region does not have.
    expect(ClimateDriver.forLevel(getLevelById('desert-canyon'), { version: 1, seed: 1, season: 'winter', hours: 1 })).not.toBeNull();
    expect(ClimateDriver.forLevel(sach, { version: 1, seed: 1, season: 'monsoon', hours: 1 })).not.toBeNull();
    expect(ClimateDriver.forLevel(getLevelById('exp-059-nujiang-72-turns'), { version: 1, seed: 1, season: 'monsoon', hours: 1 })).toBeNull();
  });

  it('round-trips through a save and replays the same sky and ground', () => {
    const first = new ClimateDriver(sach, createClimateRecord(sach, 42));
    for (let i = 0; i < 200; i++) {
      first.advance(0.7);
      first.frame({ surface: 'gravel', altitudeM: 3600 });
    }
    const saved = readClimateSave(JSON.parse(JSON.stringify(first.record())))!;
    const reloaded = ClimateDriver.forLevel(sach, saved)!;
    expect(reloaded.frame({ surface: 'gravel', altitudeM: 3600 })).toEqual(first.frame({ surface: 'gravel', altitudeM: 3600 }));
  });

  it('asking for a time directly equals having driven there', () => {
    const record = createClimateRecord(sach, 3);
    const walked = new ClimateDriver(sach, record);
    for (let i = 0; i < 500; i++) {
      walked.advance(1);
      walked.frame({ surface: 'mud', altitudeM: 3900 });
    }
    const jumped = new ClimateDriver(sach, { ...record, hours: walked.record().hours });
    expect(jumped.frame({ surface: 'mud', altitudeM: 3900 })).toEqual(walked.frame({ surface: 'mud', altitudeM: 3900 }));
  });

  it('keeps the time of day in step when the player moves the clock', () => {
    const driver = new ClimateDriver(himalaya, createClimateRecord(himalaya, 1));
    driver.advance(30);
    driver.setTimeOfDay(5.5);
    expect(driver.record().hours).toBeCloseTo(29.5, 6);
    expect(driver.timeOfDayHours()).toBeCloseTo(5.5, 6);
  });

  it('has more snow higher up and more ice in shade over a winter', () => {
    const driver = new ClimateDriver(sach, createClimateRecord(sach, 5));
    let highSnow = 0;
    let lowSnow = 0;
    let shadedIce = 0;
    let sunnyIce = 0;
    for (let i = 0; i < 400; i++) {
      driver.advance(2.9);
      highSnow += driver.frame({ surface: 'gravel', altitudeM: 4400 }).ground.snowDepthM;
      lowSnow += driver.frame({ surface: 'gravel', altitudeM: 2600 }).ground.snowDepthM;
      shadedIce += driver.frame({ surface: 'rock', altitudeM: 3000, shaded: true }).ground.iceMm;
      sunnyIce += driver.frame({ surface: 'rock', altitudeM: 3000 }).ground.iceMm;
    }
    expect(highSnow).toBeGreaterThan(lowSnow * 1.2);
    expect(shadedIce).toBeGreaterThan(sunnyIce);
  });

  it('produces a WeatherState in the units the game already uses', () => {
    const driver = new ClimateDriver(himalaya, { version: 1, seed: 9, season: 'winter', hours: 0 });
    const kinds = new Set<string>();
    for (let i = 0; i < 600; i++) {
      driver.advance(1.7);
      const frame = driver.frame({ surface: 'gravel', altitudeM: 3300 });
      const state = driver.weatherState(BASE, frame);
      kinds.add(frame.precipitation.kind);
      expect(state.timeScaleMultiplier).toBe(12);
      expect(state.weather).toBe(frame.preset.id);
      expect(state.surfaceFrictionMultiplier).toBe(frame.surface.frictionMultiplier);
      expect(state.timeOfDayHours).toBeCloseTo(driver.timeOfDayHours(), 9);
      expect(state.visibilityM).toBeGreaterThan(20);
      expect(state.visibilityM).toBeLessThanOrEqual(1800);
      expect(Number.isFinite(state.temperatureC)).toBe(true);
      if (frame.precipitation.kind === 'snow') {
        expect(state.rainIntensity).toBe(0);
        expect(frame.precipitation.intensity).toBeGreaterThan(0);
      }
    }
    expect(kinds.has('snow')).toBe(true);
    expect(kinds.has('none')).toBe(true);
  });

  it('hands the physics the rolling resistance and lets ice go below the usual grip floor', () => {
    const driver = new ClimateDriver(sach, createClimateRecord(sach, 11));
    let slipperiest = 1;
    for (let i = 0; i < 500; i++) {
      driver.advance(2.3);
      const frame = driver.frame({ surface: 'tarmac', altitudeM: 3600, shaded: true });
      const state = driver.weatherState(BASE, frame);
      expect(state.rollingResistanceCoefficient).toBe(frame.surface.rollingResistanceCoefficient);
      expect(state.surfaceFrictionMultiplier).toBeGreaterThan(state.surfaceFrictionFloor);
      slipperiest = Math.min(slipperiest, state.surfaceFrictionMultiplier);
    }
    // Ice and snow are unreachable behind today's 0.35 clamp.
    expect(slipperiest).toBeLessThan(0.35);
  });

  it('starts a chosen season, and gives the latitude the shade test needs', () => {
    const driver = new ClimateDriver(himalaya, createClimateRecord(himalaya, 1, 'winter'));
    expect(driver.record().season).toBe('winter');
    expect(createClimateRecord(himalaya, 1).season).toBe(himalaya.season);
    expect(driver.latitudeDeg).toBe(33);
  });

  it('calls a stretch shaded when the cut wall stands between it and the sun', () => {
    // Heading east (+x): right is -z (south). A cliff on the right means the wall is on the north side.
    const east = { right: { x: 0, y: 0, z: -1 } };
    expect(isShadedStretch({ ...east, cliffSide: 'right' }, 33)).toBe(false);
    expect(isShadedStretch({ ...east, cliffSide: 'left' }, 33)).toBe(true);
    expect(isShadedStretch({ ...east, cliffSide: 'left' }, -33)).toBe(false);
    expect(isShadedStretch({ ...east, cliffSide: 'both' }, 33)).toBe(false);
  });
});
