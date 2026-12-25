import levelsJson from '../schemas/data/levels.json' with { type: 'json' };
import type { LevelCatalogSpec, LevelId, LevelSpec } from '../schemas/index.ts';
import { getExtremeMapById } from './ExtremeMaps100.ts';

/**
 * Level catalog + selection persistence (M8 Track B).
 *
 * Selection resolution order: `?level=<id>` URL parameter (deep links,
 * screenshot scripts) > localStorage > catalog default. Switching level
 * persists the choice and reloads through the normal boot screen — the
 * world (road graph, heightfield, chunks, AI, physics) is built once at
 * boot from the selected level, exactly like a level load in a shipped
 * game, rather than hot-swapping live simulation systems.
 */

export const LEVEL_CATALOG: LevelCatalogSpec = levelsJson as unknown as LevelCatalogSpec;
export const LEVELS: readonly LevelSpec[] = LEVEL_CATALOG.levels;
export const LEVEL_STORAGE_KEY = 'dr-selected-level';
/** Level the world was last booted with (drives weather/pose remapping). */
export const LEVEL_LAST_BOOTED_KEY = 'dr-last-booted-level';

export function getLevelById(id: string | null | undefined): LevelSpec {
  return (
    getExtremeMapById(id) ??
    LEVELS.find((l) => l.id === id) ??
    LEVELS.find((l) => l.id === LEVEL_CATALOG.defaultLevelId) ??
    LEVELS[0]
  );
}

export function isLevelId(id: string | null | undefined): id is LevelId {
  return Boolean(getExtremeMapById(id)) || LEVELS.some((l) => l.id === id);
}

export {
  EXTREME_MAPS_100,
  buildProceduralHazardsForLevel,
  buildProceduralMudZonesForLevel,
  buildProceduralStructuresForLevel,
  buildProceduralWaterfallsForLevel,
  classifyRoadArchetype,
  getExtremeMapById,
  getExtremeMapNumber,
  getNextExtremeMap,
} from './ExtremeMaps100.ts';

function storageGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}
function storageSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {
    // Private mode etc.: selection simply won't persist.
  }
}

/** The level this boot should build. */
export function resolveSelectedLevel(): LevelSpec {
  if (typeof window !== 'undefined') {
    const fromUrl = new URLSearchParams(window.location.search).get('level');
    if (isLevelId(fromUrl)) return getLevelById(fromUrl);
  }
  return getLevelById(storageGet(LEVEL_STORAGE_KEY));
}

/**
 * True when the selected level differs from the level the save game was
 * last played on: weather/time reset to the level's conditions and the
 * saved pose is remapped onto the new route instead of reused raw.
 */
export function consumeLevelChange(level: LevelSpec): 'first' | 'changed' | 'same' {
  const last = storageGet(LEVEL_LAST_BOOTED_KEY);
  storageSet(LEVEL_LAST_BOOTED_KEY, level.id);
  storageSet(LEVEL_STORAGE_KEY, level.id);
  if (last === null) return 'first';
  return last !== level.id ? 'changed' : 'same';
}

/**
 * Back out of a region that failed to load. Marking the old region as the last
 * booted one keeps its saved position instead of treating this as an arrival.
 */
export function returnToRegionAndReload(id: LevelId): void {
  storageSet(LEVEL_LAST_BOOTED_KEY, id);
  selectLevelAndReload(id);
}

/** Persist a menu selection and reload into that level's boot. */
export function selectLevelAndReload(id: LevelId): void {
  storageSet(LEVEL_STORAGE_KEY, id);
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('level', id);
    window.location.assign(url.toString());
  }
}
