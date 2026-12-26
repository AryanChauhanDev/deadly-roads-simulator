import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CLIMATE_CATALOG,
  daylight,
  expectedAnnualPrecipitationMm,
  profileForLevel,
  seasonOf,
} from '../../src/climate/index.ts';
import { validateClimateCatalog } from '../../src/schemas/climate.ts';
import { EXTREME_MAPS_100 } from '../../src/world/LevelCatalog.ts';

const profile = (id: string) => CLIMATE_CATALOG.profiles.find((p) => p.id === id)!;

describe('regional climate profiles', () => {
  it('is a valid catalog with calendars that cover the year', () => {
    expect(validateClimateCatalog(CLIMATE_CATALOG)).toEqual([]);
  });

  it('gives every one of the 100 maps a profile that has the map\'s own season', () => {
    expect(EXTREME_MAPS_100).toHaveLength(100);
    const missing = EXTREME_MAPS_100.filter((m) => {
      const p = profileForLevel(m);
      return !p || !seasonOf(p, m.season);
    }).map((m) => `${m.id} (${m.regionLabel}, ${m.season})`);
    expect(missing).toEqual([]);
    expect(profileForLevel(EXTREME_MAPS_100[0])?.id).toBe('outer-himalaya');
  });

  it('claims no region that no map has', () => {
    const used = new Set(EXTREME_MAPS_100.map((m) => m.regionLabel));
    const unused = CLIMATE_CATALOG.profiles.flatMap((p) => p.regionLabels).filter((l) => !used.has(l));
    expect(unused).toEqual([]);
  });

  it('only cites research headings that exist in the research document', () => {
    const doc = fs.readFileSync('docs/REAL_WORLD_GEOGRAPHY_RESEARCH.md', 'utf8');
    const headings = new Set([...doc.matchAll(/^#### (.+)$/gm)].map((m) => m[1].trim()));
    const cited = CLIMATE_CATALOG.profiles.flatMap((p) => p.basis.research.map((r) => r.heading));
    expect(cited.length).toBeGreaterThan(10);
    expect(cited.filter((h) => !headings.has(h))).toEqual([]);
  });

  // Spiti: about 50 mm rain and under 200 cm of snow (roughly 200 mm of water) a year.
  it('keeps yearly precipitation in line with the figures the research gives', () => {
    const mm = (id: string) => expectedAnnualPrecipitationMm(profile(id));
    expect(mm('spiti')).toBeLessThan(260);
    expect(mm('ladakh')).toBeLessThan(350);
    expect(mm('thar')).toBeLessThan(450);
    expect(mm('western-ghats')).toBeGreaterThan(2500);
    expect(mm('eastern-himalaya')).toBeGreaterThan(2500);
    // Anchorage: about 41 cm a year.
    expect(mm('alaska')).toBeGreaterThan(200);
    expect(mm('alaska')).toBeLessThan(700);
  });

  it('matches the researched temperature limits', () => {
    const ladakh = profile('ladakh');
    expect(seasonOf(ladakh, 'winter')!.tempMinC).toBeGreaterThanOrEqual(-35);
    expect(seasonOf(ladakh, 'winter')!.tempMinC).toBeLessThanOrEqual(-20);
    expect(seasonOf(ladakh, 'summer')!.tempMaxC).toBeGreaterThanOrEqual(3);
    expect(seasonOf(ladakh, 'summer')!.tempMaxC).toBeLessThanOrEqual(35);
    const siberia = seasonOf(profile('siberia'), 'winter')!;
    expect((siberia.tempMinC + siberia.tempMaxC) / 2).toBeLessThanOrEqual(-24);
  });

  it('has longer summer days at high latitude, on the right half of the year for each hemisphere', () => {
    const june = 172;
    const december = 355;
    expect(daylight(64, june).dayLengthH).toBeGreaterThan(19);
    expect(daylight(64, december).dayLengthH).toBeLessThan(5);
    expect(daylight(-45, december).dayLengthH).toBeGreaterThan(daylight(-45, june).dayLengthH + 5);
    expect(daylight(0, june).dayLengthH).toBeCloseTo(12, 1);
    expect(daylight(33, june).sunriseH).toBeLessThan(6);
  });
});
