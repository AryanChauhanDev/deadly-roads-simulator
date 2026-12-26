/**
 * Automatic map checks. They report defects and never change a map: a failing
 * map stays failing in the report until its road is fixed.
 */
import { validateRoadGraphSpec, type LevelSpec } from '../../schemas/index.ts';
import { EXTREME_MAPS_100 } from '../LevelCatalog.ts';
import { generateLevelRoadGraph } from '../LevelRouteGenerator.ts';
import { RoadGraphSampler } from '../RoadGraphSampler.ts';
import { checkBends, checkGrade, checkPassingBays, checkRoute, checkWidth } from './roadChecks.ts';
import { everyMetre } from './roadShape.ts';
import { closestTwins, roadShape, type Twin } from './similarity.ts';
import { checkSpawns } from './spawnChecks.ts';
import { MAP_LIMITS, type MapCheckId, type MapDefect, type MapSubject } from './types.ts';

export * from './types.ts';
export { HERO_VEHICLES, bendSpareM } from './roadChecks.ts';

export function mapSubject(level: LevelSpec): MapSubject {
  return { level, graph: generateLevelRoadGraph(level) };
}

function load(subject: MapSubject): { sampler: RoadGraphSampler | null; error: string } {
  try {
    return { sampler: new RoadGraphSampler(subject.graph), error: '' };
  } catch (error) {
    return { sampler: null, error: error instanceof Error ? error.message : String(error) };
  }
}

function checkLoaded(subject: MapSubject, sampler: RoadGraphSampler | null, loadError: string): MapDefect[] {
  const { graph, level } = subject;
  const found: Array<Omit<MapDefect, 'mapId'>> = [];
  const schema = validateRoadGraphSpec(graph);
  for (const message of schema) found.push({ check: 'schema', severity: 'error', message });
  if (!sampler && schema.length === 0) found.push({ check: 'schema', severity: 'error', message: loadError });

  found.push(...checkRoute(graph, sampler), ...checkWidth(graph, sampler), ...checkPassingBays(graph, sampler));
  if (sampler) {
    const metres = new Map(graph.segments.map((s) => [s.id, everyMetre(sampler, s.id)]));
    found.push(
      ...checkGrade(graph, metres),
      ...checkBends(graph, metres),
      ...checkSpawns(level, sampler),
    );
  }
  return found.map((d) => ({ mapId: level.id, ...d }));
}

/** Every check on one map except similarity, which needs the others. */
export function checkMap(subject: MapSubject): MapDefect[] {
  const { sampler, error } = load(subject);
  return checkLoaded(subject, sampler, error);
}

export function similarityTable(subjects: readonly MapSubject[]): Twin[] {
  return closestTwins(
    subjects.flatMap((s) => {
      const { sampler } = load(s);
      return sampler ? [{ mapId: s.level.id, shape: roadShape(sampler) }] : [];
    }),
  );
}

export interface MapReport {
  maps: number;
  defects: MapDefect[];
  similarity: Twin[];
  totals: {
    errors: number;
    warnings: number;
    mapsWithErrors: number;
    byCheck: Record<string, { errors: number; warnings: number; maps: number }>;
  };
}

const CHECKS: readonly MapCheckId[] = ['schema', 'route', 'width', 'grade', 'bend', 'passing-bay', 'spawn', 'similarity'];

export function runMapChecks(levels: readonly LevelSpec[] = EXTREME_MAPS_100): MapReport {
  const defects: MapDefect[] = [];
  const shapes: Array<{ mapId: string; shape: ReturnType<typeof roadShape> }> = [];
  for (const level of levels) {
    const subject = mapSubject(level);
    const { sampler, error } = load(subject);
    defects.push(...checkLoaded(subject, sampler, error));
    if (sampler) shapes.push({ mapId: level.id, shape: roadShape(sampler) });
  }

  const similarity = closestTwins(shapes);
  for (const twin of similarity) {
    if (twin.similarity < MAP_LIMITS.twinSimilarity) continue;
    defects.push({
      mapId: twin.mapId,
      check: 'similarity',
      severity: 'warning',
      message: `road shape ${twin.similarity.toFixed(2)} like ${twin.twinId} (review from ${MAP_LIMITS.twinSimilarity})`,
    });
  }

  const count = (list: MapDefect[], severity: MapDefect['severity']) => list.filter((d) => d.severity === severity).length;
  return {
    maps: levels.length,
    defects,
    similarity,
    totals: {
      errors: count(defects, 'error'),
      warnings: count(defects, 'warning'),
      mapsWithErrors: new Set(defects.filter((d) => d.severity === 'error').map((d) => d.mapId)).size,
      byCheck: Object.fromEntries(
        CHECKS.map((check) => {
          const list = defects.filter((d) => d.check === check);
          return [check, { errors: count(list, 'error'), warnings: count(list, 'warning'), maps: new Set(list.map((d) => d.mapId)).size }];
        }),
      ),
    },
  };
}

/** `detail: false` prints the totals and one line per map and check. */
export function formatMapReport(report: MapReport, detail = true): string {
  const { totals } = report;
  const lines = [
    `Maps checked: ${report.maps}`,
    `Errors: ${totals.errors} on ${totals.mapsWithErrors} maps. Warnings: ${totals.warnings}.`,
    '',
    'check         errors  warnings  maps',
    ...Object.entries(totals.byCheck).map(
      ([check, t]) => `${check.padEnd(13)} ${String(t.errors).padStart(6)}  ${String(t.warnings).padStart(8)}  ${String(t.maps).padStart(4)}`,
    ),
  ];
  const highest = [...report.similarity].sort((a, b) => b.similarity - a.similarity).slice(0, 3);
  if (highest.length) lines.push('', 'Most alike roads:', ...highest.map((t) => `  ${t.similarity.toFixed(2)}  ${t.mapId} / ${t.twinId}`));

  let mapId = '';
  const groups = new Map<string, MapDefect[]>();
  for (const d of report.defects) {
    const key = `${d.mapId}|${d.check}|${d.severity}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  for (const list of [...groups.values()].sort((a, b) => a[0].mapId.localeCompare(b[0].mapId))) {
    const [first] = list;
    if (first.mapId !== mapId) {
      mapId = first.mapId;
      lines.push('', mapId);
    }
    if (detail) {
      for (const d of list) lines.push(`  ${d.severity} ${d.check}${d.where ? ` [${d.where}]` : ''}: ${d.message}`);
    } else {
      lines.push(`  ${first.severity} ${first.check} x${list.length}, e.g. ${first.where ? `[${first.where}] ` : ''}${first.message}`);
    }
  }
  return lines.join('\n');
}
