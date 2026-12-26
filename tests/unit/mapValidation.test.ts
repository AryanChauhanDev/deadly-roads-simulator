import { describe, expect, it } from 'vitest';
import {
  HERO_VEHICLES,
  checkMap,
  formatMapReport,
  mapSubject,
  runMapChecks,
  similarityTable,
  type MapDefect,
  type MapSubject,
} from '../../src/world/validation/index.ts';
import { loadHimalayanRouteGraph } from '../../src/world/RoadGraphSampler.ts';
import type { RoadGraphSpec, RoadSegment } from '../../src/schemas/index.ts';
import { getLevelById } from '../../src/world/LevelCatalog.ts';

const level = getLevelById('himalayan-pass');

/** The authored road with one thing broken. */
function broken(breakIt: (graph: RoadGraphSpec, segment: (id: string) => RoadSegment) => void): MapSubject {
  const graph = structuredClone(loadHimalayanRouteGraph());
  breakIt(graph, (id) => graph.segments.find((s) => s.id === id)!);
  return { level, graph };
}
const found = (defects: MapDefect[], check: MapDefect['check'], text: RegExp) =>
  defects.filter((d) => d.check === check && text.test(d.message));

describe('map checks find what they claim to find', () => {
  const clean = checkMap(mapSubject(level));

  it('passes the authored Himalayan road on route, width, grade and bend radius', () => {
    const hard = clean.filter((d) => ['schema', 'route', 'width', 'grade', 'bend'].includes(d.check));
    expect(hard).toEqual([]);
  });

  it('takes the hero sizes from the vehicle data', () => {
    expect(HERO_VEHICLES.map((h) => [h.widthM, +h.wheelbaseM.toFixed(2), h.lengthM, h.rearAxleM])).toEqual([
      [2.5, 4.45, 7.9, -2.55],
      [2.55, 7.36, 11.32, -4.302],
    ]);
  });

  it('finds a break in the route', () => {
    const subject = broken((_, seg) => {
      seg('seg-main-03').controlPoints = seg('seg-main-03').controlPoints.map((p, i) => (i === 0 ? { ...p, x: p.x + 30 } : p));
    });
    expect(found(checkMap(subject), 'route', /seg-main-03.*node/).length).toBeGreaterThan(0);
  });

  it('finds a main road that does not join up', () => {
    const subject = broken((_, seg) => {
      seg('seg-main-02').toNodeId = 'node-summit-village';
    });
    expect(found(checkMap(subject), 'route', /do not join/).length).toBeGreaterThan(0);
  });

  it('holds every map to the 4.2 m width of the project rules', () => {
    const subject = broken((graph, seg) => {
      // The sampler lets exp- routes down to 2.8 m; the rule does not.
      graph.routeId = 'level-exp-test';
      seg('seg-main-02').widthMinM = 3.4;
      seg('seg-main-02').widthProfile = [4.4, 3.4, 4.4];
    });
    expect(found(checkMap(subject), 'width', /3\.4/).length).toBeGreaterThan(0);
  });

  it('reports a road the game would refuse to load, without crashing', () => {
    const subject = broken((_, seg) => {
      seg('seg-main-02').widthMaxM = 7.5;
    });
    const defects = checkMap(subject);
    expect(found(defects, 'schema', /seg-main-02/).length).toBeGreaterThan(0);
    expect(found(defects, 'width', /7\.5/).length).toBeGreaterThan(0);
  });

  it('finds a wall of a gradient, and says where', () => {
    const subject = broken((_, seg) => {
      const points = seg('seg-main-02').controlPoints;
      const mid = Math.floor(points.length / 2);
      points[mid] = { ...points[mid], y: points[mid].y + 60 };
    });
    const grade = found(checkMap(subject), 'grade', /%/);
    expect(grade.length).toBeGreaterThan(0);
    expect(grade[0].where).toMatch(/seg-main-02 \d+-\d+ m/);
  });

  it('finds a bend too tight for the coach', () => {
    const subject = broken((_, seg) => {
      const points = seg('seg-main-02').controlPoints;
      const mid = Math.floor(points.length / 2);
      const p = points[mid];
      // A 20 m jink over 8 m of road: a hairpin no coach can follow.
      points.splice(mid + 1, 0, { ...p, x: p.x + 20, z: p.z + 4 }, { ...p, z: p.z + 8 });
    });
    expect(found(checkMap(subject), 'bend', /Alpine Coach/).length).toBeGreaterThan(0);
  });

  it('finds a passing bay that is too narrow and a long road without one', () => {
    const narrow = broken((_, seg) => {
      seg('seg-main-02').passingBays[0].bayWidthM = 6.2;
    });
    expect(found(checkMap(narrow), 'passing-bay', /6\.2/).length).toBeGreaterThan(0);
    const none = broken((graph) => {
      for (const s of graph.segments) s.passingBays = [];
    });
    expect(found(checkMap(none), 'passing-bay', /without a passing bay/).length).toBeGreaterThan(0);
  });

  it('finds a mission stop that is off the road', () => {
    const subject = broken((graph) => {
      const depot = graph.nodes.find((n) => n.id === 'node-mid-shelter')!;
      depot.position = { ...depot.position, x: depot.position.x + 25 };
    });
    expect(found(checkMap(subject), 'spawn', /node-mid-shelter/).length).toBeGreaterThan(0);
  });

  it('scores a road against its own copy as identical', () => {
    const table = similarityTable([mapSubject(level), { level: { ...level, id: 'copy' as typeof level.id }, graph: loadHimalayanRouteGraph() }]);
    expect(table[0]).toMatchObject({ mapId: level.id, twinId: 'copy' });
    expect(table[0].similarity).toBeCloseTo(1, 9);
  });
});

// All 100 maps take about 20 s on an idle machine and minutes on a busy one, so
// that run is `node scripts/check-maps.mjs`; here a few maps prove the report.
describe('map report', () => {
  const levels = ['himalayan-pass', 'border-checkpoint', 'exp-028-jalori-steep-grade', 'exp-050-manang-annapurna'].map(
    getLevelById,
  );

  it('counts what it reports and names every map with a finding', () => {
    const report = runMapChecks(levels);
    expect(report.maps).toBe(4);
    expect(report.similarity).toHaveLength(4);
    expect(report.totals.errors).toBe(report.defects.filter((d) => d.severity === 'error').length);
    expect(report.totals.warnings).toBe(report.defects.filter((d) => d.severity === 'warning').length);
    expect(report.totals.errors).toBeGreaterThan(0);
    const text = formatMapReport(report);
    expect(text).toContain('Maps checked: 4');
    for (const d of report.defects) expect(text).toContain(d.message);
  }, 60_000);

  it('reproduces the closest pair of docs/MAP_UNIQUENESS_MATRIX.md', () => {
    const [jalori] = similarityTable(levels.slice(2).map(mapSubject));
    expect(jalori.similarity).toBeCloseTo(0.8, 2);
  });
});
