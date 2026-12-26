import type { LevelSpec } from '../../schemas/level.ts';
import type { RoadGraphSpec } from '../../schemas/roadGraph.ts';

export type MapCheckId = 'schema' | 'route' | 'width' | 'grade' | 'bend' | 'passing-bay' | 'spawn' | 'similarity';

export interface MapDefect {
  mapId: string;
  check: MapCheckId;
  severity: 'error' | 'warning';
  /** Segment and metres along it, where that applies. */
  where?: string;
  message: string;
}

export interface MapSubject {
  level: LevelSpec;
  graph: RoadGraphSpec;
}

/** Where each limit comes from. None of them may be loosened to make a map pass. */
export const MAP_LIMITS = {
  /** AGENTS.md: single-lane track widths. */
  widthMinM: 4.2,
  widthMaxM: 6.0,
  /** AGENTS.md: widened passing bays. */
  bayMinM: 6.8,
  bayMaxM: 8.4,
  /** The limit tests/unit/levels.test.ts already holds roads to. */
  maxGradePct: 23.5,
  /** tests/unit/himalayanSweptPath.test.ts: room each side of the swinging body. */
  bodyClearanceM: 0.3,
  /** Design choice: the longest acceptable reverse to a passing place. */
  bayMaxGapM: 1000,
  /** Design choice: pairs at or above this need a person to look at them. */
  twinSimilarity: 0.7,
  /** tests/unit/levels.test.ts: ground under the road within this of it. */
  groundToleranceM: 0.6,
} as const;
