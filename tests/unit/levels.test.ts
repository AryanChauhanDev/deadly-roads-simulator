import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ALL_SEASONS,
  ALL_WEATHERS,
  seasonWeatherPrecipitation,
  validateLevelCatalog,
  validateLevelSpec,
  validateRoadGraphSpec,
  type LevelSpec,
  type SaveGameV1,
} from '../../src/schemas/index.ts';
import { FloatingOriginManager } from '../../src/world/FloatingOriginManager.ts';
import { LEVEL_CATALOG, LEVELS, getLevelById } from '../../src/world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../../src/world/LevelRouteGenerator.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import { WeatherAndDisasterSystem } from '../../src/world/WeatherAndDisasterSystem.ts';
import { MainMenu } from '../../src/ui/MainMenu.tsx';
import { VEHICLES_CATALOG } from '../../src/game/GameController.ts';
import { MISSIONS_CATALOG } from '../../src/missions/MissionManager.ts';

/**
 * M8 Track B level matrix: every level must validate, generate a drivable
 * road graph on the shared topology, shape its own heightfield, and differ
 * genuinely from the others. Season × weather combos are validated for
 * every level (7 × 5 × 4 = 140 combinations).
 */

const EXPECTED_NODE_IDS = [
  'node-baltal-depot', 'node-junction-east', 'node-junction-west',
  'node-mid-shelter', 'node-west-shelf', 'node-summit-village',
];
const EXPECTED_SEGMENT_IDS = [
  'seg-main-01', 'seg-main-02', 'seg-main-03', 'seg-main-04', 'seg-main-05', 'seg-alt-ridge',
];

describe('level catalog', () => {
  it('validates with at least 5 levels including the border checkpoint', () => {
    expect(validateLevelCatalog(LEVEL_CATALOG)).toEqual([]);
    expect(LEVELS.length).toBeGreaterThanOrEqual(5);
    expect(LEVELS.map((l) => l.id)).toContain('border-checkpoint');
  });

  it.each(LEVELS.map((l) => [l.id, l] as const))('%s spec validates', (_id, level) => {
    expect(validateLevelSpec(level)).toEqual([]);
  });
});

describe.each(LEVELS.map((l) => [l.id, l] as const))('level %s route + terrain', (_id, level) => {
  const graph = generateLevelRoadGraph(level);
  const sampler = new RoadGraphSampler(graph);
  const heightField = new MountainHeightField(sampler, { terrain: level.terrain });

  it('generates a valid road graph on the shared topology', () => {
    expect(validateRoadGraphSpec(graph)).toEqual([]);
    expect(graph.nodes.map((n) => n.id)).toEqual(EXPECTED_NODE_IDS);
    expect(graph.segments.map((s) => s.id).sort()).toEqual([...EXPECTED_SEGMENT_IDS].sort());
    expect(graph.totalMainLengthM).toBeGreaterThanOrEqual(5000);
    const actual = graph.segments
      .filter((s) => !s.isAlternateRoute)
      .reduce((sum, s) => sum + sampler.getSegmentActualLengthM(s.id), 0);
    expect(actual).toBeGreaterThan(4800);
  });

  it('keeps single-lane widths and sane gradients', () => {
    for (const seg of graph.segments) {
      expect(seg.widthMinM).toBeGreaterThanOrEqual(4.2);
      expect(seg.widthMaxM).toBeLessThanOrEqual(6.0);
      const from = graph.nodes.find((n) => n.id === seg.fromNodeId)!;
      const to = graph.nodes.find((n) => n.id === seg.toNodeId)!;
      const grade = Math.abs(to.position.y - from.position.y) / seg.lengthM;
      expect(grade).toBeLessThan(0.24);
    }
  });

  it('local sampled gradient stays climbable everywhere', () => {
    for (const segId of EXPECTED_SEGMENT_IDS) {
      for (let i = 0; i <= 20; i++) {
        const sample = sampler.sampleSegment(segId, i / 20);
        expect(Math.abs(sample.gradientPct), `${segId}@${i / 20} grad=${sample.gradientPct.toFixed(1)}`).toBeLessThan(23.5); // authored Himalayan route peaks at 22.7%
      }
    }
  });

  it('heightfield carves the road shelf at road height', () => {
    for (const segId of EXPECTED_SEGMENT_IDS) {
      for (const sNorm of [0.15, 0.5, 0.85]) {
        const sample = sampler.sampleSegment(segId, sNorm);
        const info = heightField.sampleSurfaceInfo(sample.worldPos.x, sample.worldPos.z);
        expect(info.isRoad).toBe(true);
        expect(Math.abs(info.height - sample.worldPos.y)).toBeLessThan(0.6);
      }
    }
  });

  it('macro terrain is finite across the corridor', () => {
    for (let z = -200; z <= 5200; z += 400) {
      for (const x of [-700, -300, 0, 300, 700]) {
        expect(Number.isFinite(heightField.macroMountainHeight(x, z))).toBe(true);
      }
    }
  });

  it('route starts at the level base elevation and climbs', () => {
    const start = sampler.sampleSegment('seg-main-01', 0);
    const summit = sampler.sampleSegment('seg-main-05', 1);
    expect(Math.abs(start.worldPos.y - level.route.baseElevationM)).toBeLessThan(2);
    expect(summit.worldPos.y - start.worldPos.y).toBeGreaterThan(level.route.totalClimbM * 0.9);
  });
});

describe('levels are genuinely distinct, not recolors', () => {
  it('every pair differs in route geometry', () => {
    const signatures = LEVELS.map((level) => {
      const graph = generateLevelRoadGraph(level);
      return graph.segments
        .flatMap((s) => s.controlPoints)
        .map((p) => `${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`)
        .join(';');
    });
    expect(new Set(signatures).size).toBe(LEVELS.length);
  });

  it('every level has a unique environment tuple', () => {
    const tuples = LEVELS.map((l) => [
      l.props, l.vegetation.kind, l.weather, l.season, l.precipitation,
      l.route.surfaceSet, l.route.widthMaxM, l.terrain.reliefScale,
    ].join('|'));
    expect(new Set(tuples).size).toBe(LEVELS.length);
  });

  it('palettes, sky and vegetation tints all differ per level', () => {
    const palettes = LEVELS.map((l) => JSON.stringify(l.palette));
    const skies = LEVELS.map((l) => JSON.stringify(l.sky));
    expect(new Set(palettes).size).toBe(LEVELS.length);
    expect(new Set(skies).size).toBe(LEVELS.length);
  });

  it('border pass is the narrowest and desert the widest/flattest', () => {
    const border = getLevelById('border-checkpoint');
    const desert = getLevelById('desert-canyon');
    for (const level of LEVELS) {
      expect(border.route.widthMaxM).toBeLessThanOrEqual(level.route.widthMaxM);
      expect(desert.route.widthMinM).toBeGreaterThanOrEqual(level.route.widthMinM);
      expect(desert.terrain.reliefScale).toBeLessThanOrEqual(level.terrain.reliefScale);
    }
  });

  it('snow summit snowline sits below the road; desert has none in reach', () => {
    expect(getLevelById('snow-summit').terrain.snowlineAboveBaseM).toBeLessThan(0);
    expect(getLevelById('desert-canyon').terrain.snowlineAboveBaseM).toBeGreaterThan(1500);
    expect(getLevelById('night-ridge').timeOfDayHours).toBeGreaterThan(21);
    expect(getLevelById('night-ridge').headlightsOnSpawn).toBe(true);
    expect(getLevelById('monsoon-valley').weather).toBe('rain');
    expect(getLevelById('snow-summit').precipitation).toBe('snow');
    expect(getLevelById('desert-canyon').vegetation.kind).toBe('cactus-scrub');
    expect(getLevelById('autumn-forest').season).toBe('autumn');
  });

  it('desert macro relief is gentler than Himalayan relief', () => {
    const reliefOf = (level: LevelSpec): number => {
      const sampler = new RoadGraphSampler(generateLevelRoadGraph(level));
      const field = new MountainHeightField(sampler, { terrain: level.terrain });
      let min = Infinity;
      let max = -Infinity;
      for (let z = 0; z <= 4400; z += 220) {
        for (const x of [-600, -350, 350, 600]) {
          const h = field.macroMountainHeight(x, z) - field.corridorStateAtZ(z).y;
          min = Math.min(min, h);
          max = Math.max(max, h);
        }
      }
      return max - min;
    };
    expect(reliefOf(getLevelById('desert-canyon')))
      .toBeLessThan(reliefOf(getLevelById('himalayan-pass')) * 0.75);
  });
});

describe('season × weather matrix (all levels)', () => {
  it('every combination yields a valid level spec with matched precipitation', () => {
    let combos = 0;
    for (const level of LEVELS) {
      for (const season of ALL_SEASONS) {
        for (const weather of ALL_WEATHERS) {
          const precipitation = seasonWeatherPrecipitation(season, weather);
          expect(precipitation).not.toBeNull();
          const variant: LevelSpec = {
            ...level,
            season,
            weather,
            precipitation: precipitation!,
            precipitationIntensity: precipitation === 'none' ? 0 : 0.6,
          };
          expect(validateLevelSpec(variant)).toEqual([]);
          combos++;
        }
      }
    }
    expect(combos).toBe(LEVELS.length * ALL_SEASONS.length * ALL_WEATHERS.length);
  });

  it('rain weather without rain precipitation is rejected', () => {
    const broken: LevelSpec = {
      ...getLevelById('desert-canyon'),
      weather: 'storm',
      precipitation: 'dust',
      precipitationIntensity: 0.5,
    };
    expect(validateLevelSpec(broken).join(' ')).toMatch(/requires rain/);
  });

  it('winter rain renders as snow, monsoon rain as rain', () => {
    expect(seasonWeatherPrecipitation('winter', 'rain')).toBe('snow');
    expect(seasonWeatherPrecipitation('monsoon', 'storm')).toBe('rain');
    expect(seasonWeatherPrecipitation('summer', 'clear')).toBe('none');
  });
});

describe('weather system level parameters', () => {
  it('applies fog density scale and precipitation kind headlessly', () => {
    const level = getLevelById('desert-canyon');
    const sampler = new RoadGraphSampler(generateLevelRoadGraph(level));
    const system = new WeatherAndDisasterSystem({
      scene: null,
      roadGraph: sampler,
      originManager: new FloatingOriginManager(),
      initialWeather: 'clear',
      precipitationKind: level.precipitation,
      precipitationIntensity: level.precipitationIntensity,
      fogDensityScale: level.sky.fogDensityScale,
      cloudBaseM: level.route.baseElevationM - 40,
    });
    try {
      expect(system.getPrecipitation()).toEqual({ kind: 'dust', intensity: 0.35 });
      // Physics steps before the first weather update and needs the real value.
      expect(system.getWeatherState().temperatureC).toBeTypeOf('number');
      system.update(0.016, { x: 0, y: level.route.baseElevationM, z: 0 }, { x: 0, y: 0, z: 0 });
      const state = system.getWeatherState();
      // Clear preset 0.0011 × desert haze scale, before altitude haze.
      expect(state.fogDensity).toBeGreaterThan(0.0011 * level.sky.fogDensityScale * 0.95);
      system.setPrecipitation('snow', 0.8);
      expect(system.getPrecipitation().kind).toBe('snow');
    } finally {
      system.dispose();
    }
  });
});

describe('level select UI', () => {
  it('renders a keyboard-accessible card per level with real metadata', () => {
    const saveGame = {
      credits: 1000,
      selectedVehicleId: VEHICLES_CATALOG[0].id,
      bestMissionRatings: {},
      completedMissionIds: [],
      vehicleHealth: {},
      vehicleFuelPct: {},
      vehicleCustomizations: {},
    } as unknown as SaveGameV1;
    const root = document.createElement('div');
    root.innerHTML = renderToStaticMarkup(createElement(MainMenu, {
      saveGame,
      vehicles: VEHICLES_CATALOG,
      missions: MISSIONS_CATALOG,
      activeLevelId: 'border-checkpoint',
      onSelectLevel: () => undefined,
      onContinue: () => undefined,
      onStartMission: () => undefined,
      onOpenGarage: () => undefined,
      onOpenSettings: () => undefined,
    }));
    const cards = root.querySelectorAll('[data-testid^="level-"]');
    expect(cards).toHaveLength(LEVELS.length);
    for (const card of cards) {
      expect(card.tagName).toBe('BUTTON');
      expect(card.getAttribute('role')).toBe('radio');
    }
    const border = root.querySelector('[data-testid="level-border-checkpoint"]');
    expect(border?.getAttribute('aria-checked')).toBe('true');
    expect(border?.textContent).toContain('Border Checkpoint Pass');
    expect(border?.textContent).toContain('km');
    expect(root.textContent).toContain('Desert Canyon');
    expect(root.textContent).toContain('Night Ridge');
    // No debug identifiers leak into the menu.
    expect(root.textContent).not.toContain('seg-main');
  });
});
