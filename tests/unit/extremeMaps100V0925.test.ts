import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateLevelSpec } from '../../src/schemas/level.ts';
import {
  EXTREME_MAPS_100,
  LEVELS,
  buildProceduralHazardsForLevel,
  buildProceduralMudZonesForLevel,
  buildProceduralStructuresForLevel,
  buildProceduralWaterfallsForLevel,
  classifyRoadArchetype,
  getExtremeMapById,
  getExtremeMapNumber,
  getLevelById,
  getNextExtremeMap,
  isLevelId,
} from '../../src/world/LevelCatalog.ts';

describe('v0.9.25 100 Extreme Hard Maps & Auto-Win Next-Map Progression', () => {
  it('provides exactly 100 unique extreme hard mountain maps (12 core + 88 new)', () => {
    expect(LEVELS).toHaveLength(12);
    expect(EXTREME_MAPS_100).toHaveLength(100);

    const ids = new Set<string>();
    const names = new Set<string>();
    const seeds = new Set<number>();

    for (const m of EXTREME_MAPS_100) {
      expect(ids.has(m.id)).toBe(false);
      ids.add(m.id);
      expect(names.has(m.name)).toBe(false);
      names.add(m.name);
      expect(seeds.has(m.route.seed)).toBe(false);
      seeds.add(m.route.seed);
      expect(isLevelId(m.id)).toBe(true);
      expect(getLevelById(m.id).id).toBe(m.id);
      expect(getExtremeMapById(m.id)?.id).toBe(m.id);
      expect(m.route.widthMinM).toBeGreaterThanOrEqual(2.8);
      expect(m.route.widthMaxM).toBeLessThanOrEqual(6.0);
    }

    // All 88 new expedition maps are Extreme (difficulty 5), narrow cliff roads, non-authored procedural routes
    for (const m of EXTREME_MAPS_100.slice(12)) {
      expect(m.difficulty).toBe(5);
      expect(m.route.useAuthoredRoute).toBe(false);
      expect(m.route.widthMaxM).toBeLessThanOrEqual(5.9);
      expect(m.route.totalClimbM).toBeGreaterThanOrEqual(600);
    }
  });

  it('chains auto-win next-map progression cleanly from Map 001 -> 100 -> 001', () => {
    expect(getExtremeMapNumber(EXTREME_MAPS_100[0].id)).toBe(1);
    expect(getExtremeMapNumber(EXTREME_MAPS_100[99].id)).toBe(100);

    for (let i = 0; i < 100; i++) {
      const cur = EXTREME_MAPS_100[i];
      const next = getNextExtremeMap(cur.id);
      const expected = EXTREME_MAPS_100[(i + 1) % 100];
      expect(next.id).toBe(expected.id);
    }
  });

  it('assigns all 6 real-world road geometry archetypes & unique structures/falls/mud/hazards to maps 13–100', () => {
    const archetypes = new Set<string>();
    const structSigs = new Set<string>();
    for (const m of EXTREME_MAPS_100.slice(12)) {
      archetypes.add(classifyRoadArchetype(m.id));
      const structs = buildProceduralStructuresForLevel(m.id);
      const falls = buildProceduralWaterfallsForLevel(m.id);
      const mud = buildProceduralMudZonesForLevel(m.id);
      const hz = buildProceduralHazardsForLevel(m.id);
      expect(structs && structs.length >= 3).toBe(true);
      expect(falls).not.toBeNull();
      expect(mud && mud.length >= 2).toBe(true);
      expect(hz && hz.length === 5).toBe(true);
      structSigs.add(structs!.map((s) => `${s.type}:${s.segmentId}:${s.sNorm}`).join('|'));
    }
    expect(archetypes.size).toBe(6);
    expect(structSigs.size).toBeGreaterThan(25);
  });

  it('leaves map changes to the player and wires the 100-map selector', () => {
    const hudSrc = fs.readFileSync(path.resolve('src/ui/GameplayHud.tsx'), 'utf8');
    // The HUD may only open the decision dialog; it must never travel itself.
    expect(hudSrc).not.toContain('Auto-advancing');
    expect(hudSrc).not.toContain('selectLevelAndReload');
    expect(hudSrc).toContain('onOpenRegionTravel');
    const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    expect(appSrc).toContain('<RegionTravelDialog');
    expect(appSrc.match(/selectLevelAndReload/g)).toHaveLength(2); // import + travelToRegion

    const menuSrc = fs.readFileSync(path.resolve('src/ui/MainMenu.tsx'), 'utf8');
    expect(menuSrc).not.toMatch(/auto-advance/i);
    expect(menuSrc).not.toContain('selectLevelAndReload');
    expect(menuSrc).toContain('EXTREME_MAPS_100');
    expect(menuSrc).toContain('extreme-maps-88-grid');
  });

  it('passes validateLevelSpec for all 100 maps with distinct climate, sky, terrain & vegetation profiles', () => {
    const envSigs = new Set<string>();
    const climateBuckets = new Set<string>();
    for (const m of EXTREME_MAPS_100) {
      expect(validateLevelSpec(m)).toEqual([]);
      climateBuckets.add(`${m.season}|${m.weather}|${m.precipitation}|${Math.round(m.timeOfDayHours)}`);
      envSigs.add([
        m.season, m.weather, m.timeOfDayHours, m.vegetation.kind, m.vegetation.densityScale,
        m.terrain.reliefScale, m.terrain.snowlineAboveBaseM, m.sky.fogDensityScale,
        m.palette.rockTint.join(','), m.sky.dayZenith.join(','),
      ].join('|'));
    }
    expect(envSigs.size).toBe(100);
    expect(climateBuckets.size).toBeGreaterThanOrEqual(55);
  });
});
