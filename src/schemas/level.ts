import type { WeatherId } from './weather.ts';

/**
 * Level / environment / season schema (Milestone 8, Track B).
 *
 * A level is a complete drivable environment: its own generated road
 * geometry (curvature, width, elevation profile, surfaces, cliff sides),
 * terrain relief + palette, vegetation kind/density, roadside prop set,
 * sky/lighting palette, weather preset, precipitation and season.
 * Levels share the road-graph topology ids (seg-main-01…, node-…) so
 * missions, AI traffic, rockfalls and saves keep working on every level;
 * the geometry and environment around those ids are genuinely different.
 */

export type LevelId =
  | 'himalayan-pass'
  | 'border-checkpoint'
  | 'desert-canyon'
  | 'snow-summit'
  | 'monsoon-valley'
  | 'autumn-forest'
  | 'night-ridge'
  | 'sach-pass'
  | 'yungas-death-road'
  | 'spiti-gorge'
  | 'karakoram-glacier'
  | 'siberia-mud-bog';

export type SeasonId = 'spring' | 'summer' | 'monsoon' | 'autumn' | 'winter';

export type VegetationKind = 'pine' | 'cactus-scrub' | 'snow-pine' | 'lush-broadleaf' | 'autumn-broadleaf' | 'sparse-pine';

export type PropSetId = 'himalayan' | 'border' | 'desert' | 'snow' | 'monsoon' | 'autumn' | 'night';

export type PrecipitationKind = 'none' | 'rain' | 'snow' | 'dust';

export type SurfaceSetId =
  | 'himalayan'
  | 'border'
  | 'desert'
  | 'snow'
  | 'monsoon'
  | 'autumn'
  | 'night'
  | 'glacial'
  | 'yungas'
  | 'shale'
  | 'karakoram'
  | 'taiga';

/** RGB triple, linear-ish 0..~1.6 (vertex/instance colors may exceed 1). */
export type Rgb = readonly [number, number, number];

export interface LevelRouteParams {
  /** Deterministic seed for route + scatter variation. */
  seed: number;
  /** True only for the original authored Himalayan route JSON. */
  useAuthoredRoute: boolean;
  baseElevationM: number;
  totalClimbM: number;
  /** Scales the ~4.36 km spine span; generated length stays >= 5.1 km. */
  lengthScale: number;
  /** Lateral switchback amplitude (m) — the curvature knob. */
  lateralAmplitudeM: number;
  /** Switchback frequency along the spine (cycles over full route). */
  switchbackCycles: number;
  /** Secondary wiggle amplitude (m) for local bends. */
  wiggleAmplitudeM: number;
  widthMinM: number;
  widthMaxM: number;
  surfaceSet: SurfaceSetId;
  /** Cliff exposure per main segment [01..05] + alt ridge. */
  cliffSides: ReadonlyArray<'left' | 'right' | 'both' | 'none'>;
  nodeNames: readonly string[]; // depot, junctionEast, junctionWest, shelter, shelf, summit
  segmentNames: readonly string[]; // main01..05, altRidge
}

export interface LevelTerrainParams {
  /** Multiplier on macro relief (gorge depth, massif rise, ridge noise). */
  reliefScale: number;
  gorgeDepthM: number;
  massifRisePerM: number;
  seedOffset: number;
  /** Snowline relative to route base elevation (m); negative = snow at road level. */
  snowlineAboveBaseM: number;
  /** Grass/scrub altitude fade top, relative to base (m). */
  grasslineAboveBaseM: number;
  /** How sheer the off-road drop is (1 = Himalayan cliff). */
  cliffDropScale: number;
  /** How steep the inner cut wall is (1 = Himalayan). */
  cutWallScale: number;
}

export interface LevelPalette {
  rockTint: Rgb;
  grass: Rgb;
  dryGrass: Rgb;
  scrub: Rgb;
  valleyFloor: Rgb;
  riverBank: Rgb;
  snow: Rgb;
  roadGravel: Rgb;
  roadTarmac: Rgb;
  roadMud: Rgb;
  shoulderInner: Rgb;
  shoulderOuter: Rgb;
  foliageAlbedo: Rgb;
  shrubAlbedo: Rgb;
  trunkAlbedo: Rgb;
  boulderAlbedo: Rgb;
  waterAlbedo: Rgb;
}

export interface LevelVegetationParams {
  kind: VegetationKind;
  densityScale: number;
  treeScale: number;
  shrubScale: number;
  /** Treeline relative to route base elevation (m). */
  treelineAboveBaseM: number;
  foliageTint: Rgb;
  shrubTint: Rgb;
  tuftTint: Rgb;
  deadTreeChance: number;
}

export interface LevelSkyParams {
  dayZenith: Rgb;
  dayHorizon: Rgb;
  dayGround: Rgb;
  sunTint: Rgb;
  /** Distant ridge ring vertical scale (desert mesas low, snow peaks high). */
  ridgeScaleY: number;
  /** Multiplier on weather-preset fog density (heat haze, clear night…). */
  fogDensityScale: number;
}

export interface LevelSpec {
  schemaVersion: 1;
  id: LevelId;
  name: string;
  regionLabel: string;
  environment: string;
  description: string;
  /** 1 (gentle) .. 5 (extreme). */
  difficulty: number;
  weather: WeatherId;
  season: SeasonId;
  timeOfDayHours: number;
  precipitation: PrecipitationKind;
  /** 0..1 particle intensity, independent of the weather preset. */
  precipitationIntensity: number;
  /** Auto-enable headlights on spawn (night / whiteout). */
  headlightsOnSpawn: boolean;
  /** Menu card accent (CSS hex) + gradient pair. */
  accentHex: string;
  cardGradient: readonly [string, string];
  route: LevelRouteParams;
  terrain: LevelTerrainParams;
  palette: LevelPalette;
  vegetation: LevelVegetationParams;
  sky: LevelSkyParams;
  props: PropSetId;
}

export interface LevelCatalogSpec {
  schemaVersion: 1;
  defaultLevelId: LevelId;
  levels: LevelSpec[];
}

const WEATHERS: readonly WeatherId[] = ['clear', 'fog', 'rain', 'storm'];
const SEASONS: readonly SeasonId[] = ['spring', 'summer', 'monsoon', 'autumn', 'winter'];
const VEG_KINDS: readonly VegetationKind[] = [
  'pine', 'cactus-scrub', 'snow-pine', 'lush-broadleaf', 'autumn-broadleaf', 'sparse-pine',
];
const PROP_SETS: readonly PropSetId[] = ['himalayan', 'border', 'desert', 'snow', 'monsoon', 'autumn', 'night'];
const PRECIP: readonly PrecipitationKind[] = ['none', 'rain', 'snow', 'dust'];

function isRgb(v: unknown): v is Rgb {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 2.5);
}

export function validateLevelSpec(level: LevelSpec): string[] {
  const errors: string[] = [];
  const at = (msg: string) => errors.push(`Level ${level.id}: ${msg}`);
  if (level.schemaVersion !== 1) at(`schemaVersion ${String(level.schemaVersion)} != 1`);
  if (!level.name || !level.environment || !level.description) at('name/environment/description required');
  if (level.difficulty < 1 || level.difficulty > 5) at(`difficulty ${level.difficulty} outside 1..5`);
  if (!WEATHERS.includes(level.weather)) at(`unknown weather ${level.weather}`);
  if (!SEASONS.includes(level.season)) at(`unknown season ${level.season}`);
  if (level.timeOfDayHours < 0 || level.timeOfDayHours >= 24) at(`timeOfDayHours ${level.timeOfDayHours} outside 0..24`);
  if (!PRECIP.includes(level.precipitation)) at(`unknown precipitation ${level.precipitation}`);
  if (level.precipitationIntensity < 0 || level.precipitationIntensity > 1) at('precipitationIntensity outside 0..1');
  if (level.precipitation === 'none' && level.precipitationIntensity !== 0) at('precipitation none but intensity > 0');
  if (level.precipitation !== 'none' && level.precipitationIntensity <= 0) at('precipitation set but intensity 0');
  // Rain weather must render rain; snow/dust are level-driven particle kinds.
  if (
    (level.weather === 'rain' || level.weather === 'storm') &&
    level.precipitation !== 'rain' &&
    !(level.season === 'winter' && level.precipitation === 'snow')
  ) {
    at(`weather ${level.weather} requires rain precipitation`);
  }
  if (!PROP_SETS.includes(level.props)) at(`unknown prop set ${level.props}`);
  if (!VEG_KINDS.includes(level.vegetation.kind)) at(`unknown vegetation ${level.vegetation.kind}`);

  const r = level.route;
  const isExp = level.id.startsWith('exp-');
  const minLaneW = isExp ? 2.8 : 4.2;
  const maxLengthScale = isExp ? 1.6 : 1.35;
  if (r.widthMinM < minLaneW || r.widthMaxM > 6.0 || r.widthMinM > r.widthMaxM) {
    at(`width [${r.widthMinM}, ${r.widthMaxM}] violates single-lane [${minLaneW}, 6.0]`);
  }
  if (r.lengthScale < 0.9 || r.lengthScale > maxLengthScale) at(`lengthScale ${r.lengthScale} outside 0.9..${maxLengthScale}`);
  if (r.lateralAmplitudeM < 0 || r.lateralAmplitudeM > 320) at('lateralAmplitudeM outside 0..320');
  if (r.switchbackCycles < 1 || r.switchbackCycles > 14) at('switchbackCycles outside 1..14');
  if (r.totalClimbM < 0 || r.totalClimbM > 1100) at('totalClimbM outside 0..1100');
  if (r.cliffSides.length !== 6) at('cliffSides must have 6 entries (main01..05 + alt)');
  if (r.nodeNames.length !== 6 || r.segmentNames.length !== 6) at('nodeNames/segmentNames must have 6 entries');

  const t = level.terrain;
  if (t.reliefScale <= 0.15 || t.reliefScale > 1.6) at('reliefScale outside 0.15..1.6');
  if (t.gorgeDepthM < 40 || t.gorgeDepthM > 520) at('gorgeDepthM outside 40..520');
  if (t.cliffDropScale <= 0 || t.cutWallScale <= 0) at('cliff/cut scales must be positive');

  for (const [key, value] of Object.entries(level.palette)) {
    if (!isRgb(value)) at(`palette.${key} is not an RGB triple in 0..2.5`);
  }
  for (const key of ['dayZenith', 'dayHorizon', 'dayGround', 'sunTint'] as const) {
    if (!isRgb(level.sky[key])) at(`sky.${key} is not an RGB triple`);
  }
  if (level.sky.ridgeScaleY <= 0.1 || level.sky.ridgeScaleY > 1.8) at('ridgeScaleY outside 0.1..1.8');
  if (level.sky.fogDensityScale <= 0.1 || level.sky.fogDensityScale > 3) at('fogDensityScale outside 0.1..3');
  if (level.vegetation.densityScale < 0 || level.vegetation.densityScale > 2) at('vegetation densityScale outside 0..2');
  return errors;
}

export function validateLevelCatalog(catalog: LevelCatalogSpec): string[] {
  const errors: string[] = [];
  if (catalog.schemaVersion !== 1) errors.push(`Catalog schemaVersion ${String(catalog.schemaVersion)} != 1`);
  const ids = new Set<string>();
  for (const level of catalog.levels) {
    if (ids.has(level.id)) errors.push(`Duplicate level id ${level.id}`);
    ids.add(level.id);
    errors.push(...validateLevelSpec(level));
  }
  if (!ids.has(catalog.defaultLevelId)) errors.push(`defaultLevelId ${catalog.defaultLevelId} not in catalog`);
  if (catalog.levels.length < 5) errors.push(`Catalog needs >= 5 levels, has ${catalog.levels.length}`);
  if (!ids.has('border-checkpoint')) errors.push('Catalog must include the border-checkpoint level');
  return errors;
}

/**
 * Season × weather compatibility used by the matrix tests and by any future
 * season picker: which weather presets make sense in which season, and the
 * precipitation kind that pairing renders.
 */
export function seasonWeatherPrecipitation(
  season: SeasonId,
  weather: WeatherId,
): PrecipitationKind | null {
  if (weather === 'rain' || weather === 'storm') {
    if (season === 'winter') return 'snow';
    return 'rain';
  }
  if (weather === 'fog') return season === 'winter' ? 'snow' : 'none';
  return 'none'; // clear
}

export const ALL_SEASONS: readonly SeasonId[] = SEASONS;
export const ALL_WEATHERS: readonly WeatherId[] = WEATHERS;
