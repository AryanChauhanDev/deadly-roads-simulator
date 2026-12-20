import { describe, expect, it } from 'vitest';
import { MISSIONS_CATALOG } from '../../src/missions/MissionManager.ts';
import {
  validateLevelCatalog,
  validateLevelSpec,
  validateRoadGraphSpec,
  type LevelId,
} from '../../src/schemas/index.ts';
import {
  resolveMissionDisplayForLevel,
  resolveNodeDisplayName,
} from '../../src/ui/hudPreferences.ts';
import { LEVEL_CATALOG, LEVELS, getLevelById } from '../../src/world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../../src/world/LevelRouteGenerator.ts';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';
import { RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

const ORIGINAL_7_IDS: readonly LevelId[] = [
  'himalayan-pass',
  'border-checkpoint',
  'desert-canyon',
  'snow-summit',
  'monsoon-valley',
  'autumn-forest',
  'night-ridge',
];

const NEW_5_HARDCORE_IDS: readonly LevelId[] = [
  'sach-pass',
  'yungas-death-road',
  'spiti-gorge',
  'karakoram-glacier',
  'siberia-mud-bog',
];

const CANONICAL_NODE_IDS = [
  'node-baltal-depot',
  'node-junction-east',
  'node-junction-west',
  'node-mid-shelter',
  'node-west-shelf',
  'node-summit-village',
] as const;

describe('12 Hardcore Mountain Passes — Catalog, Schema & Uniqueness', () => {
  it('exposes exactly 12 valid levels preserving all 7 originals plus 5 new extreme passes', () => {
    expect(validateLevelCatalog(LEVEL_CATALOG)).toEqual([]);
    expect(LEVELS).toHaveLength(12);

    const ids = LEVELS.map((l) => l.id);
    for (const id of ORIGINAL_7_IDS) {
      expect(ids).toContain(id);
    }
    for (const id of NEW_5_HARDCORE_IDS) {
      expect(ids).toContain(id);
    }

    expect(new Set(ids).size).toBe(12);
    expect(new Set(LEVELS.map((l) => l.name)).size).toBe(12);
    expect(new Set(LEVELS.map((l) => l.regionLabel)).size).toBe(12);
  });

  it.each(LEVELS.map((l) => [l.id, l] as const))(
    '%s validates schema and maintains hardcore difficulty (>= 3)',
    (id, level) => {
      expect(validateLevelSpec(level)).toEqual([]);
      expect(level.difficulty).toBeGreaterThanOrEqual(3);
      if (NEW_5_HARDCORE_IDS.includes(id)) {
        expect(level.difficulty).toBeGreaterThanOrEqual(4);
      }
    },
  );
});

describe.each(LEVELS.map((l) => [l.id, l] as const))(
  '12 Hardcore Passes — RoadGraph, Passing Bays & Grounding (%s)',
  (id, level) => {
    const graph = generateLevelRoadGraph(level);
    const sampler = new RoadGraphSampler(graph);
    const heightField = new MountainHeightField(sampler, { terrain: level.terrain });

    it('passes validateRoadGraphSpec with narrow single-lane widths, >=6.8m passing bays, and zero guardrails', () => {
      expect(validateRoadGraphSpec(graph)).toEqual([]);
      expect(graph.totalMainLengthM).toBeGreaterThanOrEqual(5000);

      for (const seg of graph.segments) {
        expect(seg.widthMinM).toBeGreaterThanOrEqual(4.2);
        expect(seg.widthMaxM).toBeLessThanOrEqual(6.0);
        if (NEW_5_HARDCORE_IDS.includes(id)) {
          expect(seg.widthMinM).toBeGreaterThanOrEqual(4.3);
          expect(seg.widthMaxM).toBeLessThanOrEqual(5.6);
        }
        expect(seg.passingBays.length).toBeGreaterThanOrEqual(1);
        for (const bay of seg.passingBays) {
          expect(bay.bayWidthM).toBeGreaterThanOrEqual(6.8);
          expect(bay.bayWidthM).toBeLessThanOrEqual(8.5);
        }
        // Zero guardrails: schema has no guardrail property and outer edges stay exposed.
        expect('guardrails' in (seg as unknown as Record<string, unknown>)).toBe(false);
      }
    });

    it('keeps spawn, mid-route, and summit grounded accurately on the carved heightfield', () => {
      const checkpoints: ReadonlyArray<[string, number]> = [
        ['seg-main-01', 0.05],
        ['seg-main-03', 0.5],
        ['seg-main-05', 0.95],
      ];
      for (const [segId, sNorm] of checkpoints) {
        const sample = sampler.sampleSegment(segId, sNorm);
        const info = heightField.sampleSurfaceInfo(sample.worldPos.x, sample.worldPos.z);
        expect(Number.isFinite(info.height)).toBe(true);
        expect(info.isRoad).toBe(true);
        expect(Math.abs(info.height - sample.worldPos.y)).toBeLessThan(0.6);
      }
    });
  },
);

describe('12 Hardcore Passes — Pairwise Distinctness (Zero Clones)', () => {
  it('ensures every pair of the 12 maps differs in route spline, elevation profile, and visual environment', () => {
    const graphs = LEVELS.map((l) => ({
      level: l,
      graph: generateLevelRoadGraph(l),
    }));

    const splineSigs = graphs.map(({ graph }) =>
      graph.segments
        .flatMap((s) => s.controlPoints)
        .map((p) => `${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`)
        .join(';'),
    );
    expect(new Set(splineSigs).size).toBe(12);

    const elevationSigs = graphs.map(({ level, graph }) => {
      const startY = Math.round(graph.nodes[0].position.y);
      const midY = Math.round(graph.nodes[3].position.y);
      const summitY = Math.round(graph.nodes[5].position.y);
      return `${startY}:${midY}:${summitY}:${graph.totalMainLengthM}:${level.route.surfaceSet}`;
    });
    expect(new Set(elevationSigs).size).toBe(12);

    const palettes = LEVELS.map((l) => JSON.stringify(l.palette));
    const skies = LEVELS.map((l) => JSON.stringify(l.sky));
    expect(new Set(palettes).size).toBe(12);
    expect(new Set(skies).size).toBe(12);
  });

  it('matches the target peak elevations for the 5 new extreme passes', () => {
    const peakOf = (id: LevelId): number => {
      const level = getLevelById(id);
      return level.route.baseElevationM + level.route.totalClimbM;
    };
    expect(peakOf('sach-pass')).toBe(4420);
    expect(peakOf('yungas-death-road')).toBe(2150);
    expect(peakOf('spiti-gorge')).toBe(3840);
    expect(peakOf('karakoram-glacier')).toBe(4080);
    expect(peakOf('siberia-mud-bog')).toBe(620);
  });
});

describe('12 Hardcore Passes — Level-Accurate Missions & Stop Names (Zero Leaks)', () => {
  it.each(LEVELS.map((l) => [l.id, l] as const))(
    '%s resolves all 6 stops and all 3 missions with zero raw node IDs or Baltal/Zoji/Himalayan leaks',
    (levelId, level) => {
      for (const nodeId of CANONICAL_NODE_IDS) {
        const stopName = resolveNodeDisplayName(nodeId, level);
        expect(stopName.length).toBeGreaterThan(3);
        expect(stopName.toLowerCase()).not.toContain('node-');
        if (levelId !== 'himalayan-pass') {
          expect(stopName).not.toMatch(/Baltal|Zoji|Himalayan/i);
        }
      }

      for (const mission of MISSIONS_CATALOG) {
        const display = resolveMissionDisplayForLevel(mission, level);
        expect(display.title.length).toBeGreaterThan(4);
        expect(display.subtitle.length).toBeGreaterThan(6);
        expect(display.routeLabel).toContain('→');
        expect(display.routeLabel.toLowerCase()).not.toContain('node-');

        if (levelId !== 'himalayan-pass') {
          expect(display.title).toContain(level.name);
          expect(display.title).not.toMatch(/Baltal|Zoji|Himalayan/i);
          expect(display.subtitle).not.toMatch(/Baltal|Zoji|Himalayan/i);
          expect(display.routeLabel).not.toMatch(/Baltal|Zoji|Himalayan/i);
        }
      }
    },
  );
});
