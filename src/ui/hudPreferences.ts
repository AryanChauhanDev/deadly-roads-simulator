import type { LevelSpec, MissionSpec } from '../schemas/index.ts';

import type { NoticeFilter } from './hudNotifications.ts';
export type HudProfile = 'minimal' | 'standard' | 'detailed';
export type SpeedUnit = 'kmh' | 'mph';

export interface HudPreferences {
  schemaVersion: 1;
  profile: HudProfile;
  speedUnit: SpeedUnit;
  showFps: boolean;
  touchScale: number;
  touchOpacity: number;
  brakePriority: boolean;
  noticeScale: number;
  noticeOpacity: number;
  noticeFilter: NoticeFilter;
  noticeHaptics: boolean;
  musicVolume: number;
}

export const HUD_PREFS_STORAGE_KEY = 'dr-hud-prefs-v1';

export const DEFAULT_HUD_PREFERENCES: HudPreferences = {
  schemaVersion: 1,
  profile: 'standard',
  speedUnit: 'kmh',
  showFps: false,
  touchScale: 1.0,
  touchOpacity: 0.92,
  brakePriority: true,
  noticeScale: 1,
  noticeOpacity: 0.92,
  noticeFilter: 'all',
  noticeHaptics: false,
  musicVolume: 1,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function loadHudPreferences(): HudPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_HUD_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(HUD_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HUD_PREFERENCES };
    const p = JSON.parse(raw) as Partial<HudPreferences>;
    return {
      schemaVersion: 1,
      profile: p.profile === 'minimal' || p.profile === 'standard' || p.profile === 'detailed'
        ? p.profile
        : DEFAULT_HUD_PREFERENCES.profile,
      speedUnit: p.speedUnit === 'kmh' || p.speedUnit === 'mph'
        ? p.speedUnit
        : DEFAULT_HUD_PREFERENCES.speedUnit,
      showFps: typeof p.showFps === 'boolean' ? p.showFps : DEFAULT_HUD_PREFERENCES.showFps,
      touchScale: typeof p.touchScale === 'number' && Number.isFinite(p.touchScale)
        ? clamp(p.touchScale, 0.85, 1.25)
        : DEFAULT_HUD_PREFERENCES.touchScale,
      touchOpacity: typeof p.touchOpacity === 'number' && Number.isFinite(p.touchOpacity)
        ? clamp(p.touchOpacity, 0.55, 1.0)
        : DEFAULT_HUD_PREFERENCES.touchOpacity,
      brakePriority: typeof p.brakePriority === 'boolean'
        ? p.brakePriority
        : DEFAULT_HUD_PREFERENCES.brakePriority,
      noticeScale: typeof p.noticeScale === 'number' && Number.isFinite(p.noticeScale)
        ? clamp(p.noticeScale, 0.8, 1.4)
        : DEFAULT_HUD_PREFERENCES.noticeScale,
      noticeOpacity: typeof p.noticeOpacity === 'number' && Number.isFinite(p.noticeOpacity)
        ? clamp(p.noticeOpacity, 0.5, 1)
        : DEFAULT_HUD_PREFERENCES.noticeOpacity,
      noticeFilter: p.noticeFilter === 'warnings' || p.noticeFilter === 'critical' ? p.noticeFilter : 'all',
      noticeHaptics: p.noticeHaptics === true,
      musicVolume: typeof p.musicVolume === 'number' && Number.isFinite(p.musicVolume) ? clamp(p.musicVolume, 0, 1) : 1,
    };
  } catch {
    return { ...DEFAULT_HUD_PREFERENCES };
  }
}

export function saveHudPreferences(prefs: HudPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HUD_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('dr-hud-prefs-changed'));
}

export function formatSpeedValue(speedKmh: number, unit: SpeedUnit): number {
  const abs = Math.abs(Number.isFinite(speedKmh) ? speedKmh : 0);
  return Math.round(unit === 'mph' ? abs * 0.621371 : abs);
}

export function formatDistanceByUnit(distanceM: number | null | undefined, unit: SpeedUnit): string {
  if (distanceM == null || !Number.isFinite(distanceM)) return '—';
  const clamped = Math.max(0, distanceM);
  if (unit === 'mph') {
    const miles = clamped / 1609.344;
    if (miles >= 0.2) return `${miles.toFixed(2)} mi`;
    return `${Math.round(clamped * 3.28084)} ft`;
  }
  if (clamped >= 1000) return `${(clamped / 1000).toFixed(2)} km`;
  return `${Math.round(clamped)} m`;
}

export interface BlockedDrivingNotice {
  code: 'handbrake' | 'doors_open' | 'neutral_gear' | 'out_of_fuel';
  message: string;
}

/**
 * Authoritative driving-block explanation: reads real telemetry state
 * instead of guessing. Never invents faults (internal damage stays off).
 */
export function getBlockedDrivingNotice(state: {
  handbrake: boolean;
  parkedAtSpawn?: boolean;
  doorsOpen: boolean;
  gear: number;
  fuelPct: number;
  speedKmh: number;
  throttle: number;
}): BlockedDrivingNotice | null {
  if (state.fuelPct <= 0.05) {
    return { code: 'out_of_fuel', message: 'Fuel empty — refuel in Garage' };
  }
  if (state.doorsOpen) {
    return { code: 'doors_open', message: 'Doors open — close doors to drive' };
  }
  if (state.handbrake && (state.throttle > 0.08 || Math.abs(state.speedKmh) < 1)) {
    return {
      code: 'handbrake',
      message: state.parkedAtSpawn
        ? 'Parked — accelerate to set off'
        : 'Parking brake on — release to move',
    };
  }
  if (state.gear === 0 && state.throttle > 0.08) {
    return { code: 'neutral_gear', message: 'Neutral selected — shift into gear' };
  }
  return null;
}

const NODE_ID_TO_INDEX: Readonly<Record<string, number>> = {
  'node-baltal-depot': 0,
  'node-junction-east': 1,
  'node-junction-west': 2,
  'node-mid-shelter': 3,
  'node-west-shelf': 4,
  'node-summit-village': 5,
};

/**
 * Resolve a canonical road-graph node ID to the active level's human-readable
 * place name (never exposes raw `node-*` IDs in player-facing UI).
 */
export function resolveNodeDisplayName(nodeId: string, level: LevelSpec): string {
  const idx = NODE_ID_TO_INDEX[nodeId];
  if (idx !== undefined && level.route.nodeNames[idx]) {
    return level.route.nodeNames[idx];
  }
  return nodeId
    .replace(/^node-/, '')
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export interface LevelMissionDisplay {
  title: string;
  subtitle: string;
  routeLabel: string;
}

interface CustomLevelMissionCopy {
  cargoTitle: string;
  cargoSubtitle: (destName: string) => string;
  passengerTitle: string;
  passengerSubtitle: (startName: string, destName: string) => string;
  freeRoamTitle: string;
  freeRoamSubtitle: (regionLabel: string) => string;
}

const LEVEL_MISSION_COPY: Readonly<Partial<Record<LevelSpec['id'], CustomLevelMissionCopy>>> = {
  'sach-pass': {
    cargoTitle: 'Sach Pass Glacial Cornice Supply Run',
    cargoSubtitle: (dest) => `High-altitude winter rations haul to ${dest}`,
    passengerTitle: 'Sach Pass Glacial Cornice Express',
    passengerSubtitle: (start, dest) => `Blizzard cornice coach · ${start} to ${dest}`,
    freeRoamTitle: 'Sach Pass Glacial Cornice Free Roam',
    freeRoamSubtitle: (region) => `Glacial hairpin expedition on ${region}`,
  },
  'yungas-death-road': {
    cargoTitle: 'Yungas Mist Abyss Freight Run',
    cargoSubtitle: (dest) => `Heavy wet-clay cliffside cargo to ${dest}`,
    passengerTitle: 'Yungas Mist Abyss Express',
    passengerSubtitle: (start, dest) => `Cloud-forest cliff coach · ${start} to ${dest}`,
    freeRoamTitle: 'Yungas Mist Abyss Free Roam',
    freeRoamSubtitle: (region) => `Andean abyss expedition on ${region}`,
  },
  'spiti-gorge': {
    cargoTitle: 'Spiti Shale Gorge Supply Convoy',
    cargoSubtitle: (dest) => `Loose-shale canyon haul across twin fords to ${dest}`,
    passengerTitle: 'Spiti Shale Gorge Express',
    passengerSubtitle: (start, dest) => `Cold-desert gorge shuttle · ${start} to ${dest}`,
    freeRoamTitle: 'Spiti Shale Gorge Free Roam',
    freeRoamSubtitle: (region) => `High-altitude shale canyon run on ${region}`,
  },
  'karakoram-glacier': {
    cargoTitle: 'Karakoram Glacier Track Expedition',
    cargoSubtitle: (dest) => `Extreme +16% granite-chasm freight to ${dest}`,
    passengerTitle: 'Karakoram Glacier Track Express',
    passengerSubtitle: (start, dest) => `Moraine & glacier coach · ${start} to ${dest}`,
    freeRoamTitle: 'Karakoram Glacier Track Free Roam',
    freeRoamSubtitle: (region) => `High Karakoram traverse along ${region}`,
  },
  'siberia-mud-bog': {
    cargoTitle: 'Siberian Taiga Mudway Timber Haul',
    cargoSubtitle: (dest) => `Deep mud-rut logistics convoy to ${dest}`,
    passengerTitle: 'Siberian Taiga Mudway Express',
    passengerSubtitle: (start, dest) => `Twilight taiga overland coach · ${start} to ${dest}`,
    freeRoamTitle: 'Siberian Taiga Mudway Free Roam',
    freeRoamSubtitle: (region) => `Permafrost timber-track run on ${region}`,
  },
};

/**
 * Map a mission template to active-level-accurate titles and stop labels
 * while preserving the exact canonical titles on Himalayan Pass.
 */
export function resolveMissionDisplayForLevel(
  mission: MissionSpec,
  level: LevelSpec,
): LevelMissionDisplay {
  const startName = resolveNodeDisplayName(mission.startNodeId, level);
  const destName = resolveNodeDisplayName(mission.destinationNodeId, level);
  const routeLabel = `${startName} → ${destName}`;

  if (level.id === 'himalayan-pass') {
    return {
      title: mission.title,
      subtitle: mission.subtitle,
      routeLabel,
    };
  }

  const custom = LEVEL_MISSION_COPY[level.id];
  if (mission.type === 'cargo') {
    return {
      title: custom?.cargoTitle ?? `${level.name} Supply Run`,
      subtitle: custom?.cargoSubtitle(destName) ?? `Heavy cargo convoy to ${destName}`,
      routeLabel,
    };
  }
  if (mission.type === 'passenger') {
    return {
      title: custom?.passengerTitle ?? `${level.name} Express`,
      subtitle:
        custom?.passengerSubtitle(startName, destName) ??
        `Scheduled passenger coach · ${startName} to ${destName}`,
      routeLabel,
    };
  }
  return {
    title: custom?.freeRoamTitle ?? `${level.name} Free Roam`,
    subtitle: custom?.freeRoamSubtitle(level.regionLabel) ?? `Open expedition on ${level.regionLabel}`,
    routeLabel,
  };
}

// ==========================================================================
// M13 Touch Control Custom Layout Persistence, Presets & Geometry (§24.4)
// ==========================================================================

export type TouchControlGroupId = 'wheel' | 'pedals' | 'gears' | 'vehDrawer' | 'cluster';
export type TouchOrientation = 'landscape' | 'portrait';
export type TouchLayoutPresetId = 'standard' | 'left_handed' | 'large_accessible' | 'compact';

export const TOUCH_CONTROL_GROUP_IDS: readonly TouchControlGroupId[] = [
  'wheel',
  'pedals',
  'gears',
  'vehDrawer',
  'cluster',
] as const;

export interface TouchControlPlacement {
  xPct: number;
  yPct: number;
  scale: number;
  opacity: number;
}

export type TouchOrientationLayout = Record<TouchControlGroupId, TouchControlPlacement>;

export interface TouchLayoutCustomConfig {
  version: 1;
  preset: TouchLayoutPresetId | 'custom';
  landscape: TouchOrientationLayout;
  portrait: TouchOrientationLayout;
}

export interface TouchControlBoxPct {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface TouchLayoutOverlap {
  a: TouchControlGroupId;
  b: TouchControlGroupId;
  overlapAreaPct: number;
}

export const TOUCH_LAYOUT_CUSTOM_STORAGE_KEY = 'dr-touch-layout-custom-v1';
export const TOUCH_LAYOUT_CUSTOM_CHANGED_EVENT = 'dr-touch-layout-custom-changed';
export const TOUCH_SCALE_MIN = 0.8;
export const TOUCH_SCALE_MAX = 1.35;
export const TOUCH_OPACITY_MIN = 0.5;
export const TOUCH_OPACITY_MAX = 1.0;
export const TOUCH_SAFE_MARGIN_X_PCT = 3;
export const TOUCH_SAFE_MARGIN_Y_PCT = 4;

/** Base control-group bounding box percentages (at scale = 1.0) per orientation. */
export const TOUCH_CONTROL_BASE_BOX_PCT: Readonly<
  Record<TouchOrientation, Readonly<Record<TouchControlGroupId, { width: number; height: number }>>>
> = {
  landscape: {
    wheel: { width: 18, height: 34 },
    pedals: { width: 19, height: 34 },
    gears: { width: 11, height: 22 },
    vehDrawer: { width: 12, height: 14 },
    cluster: { width: 16, height: 18 },
  },
  portrait: {
    wheel: { width: 34, height: 18 },
    pedals: { width: 34, height: 18 },
    gears: { width: 20, height: 12 },
    vehDrawer: { width: 22, height: 8 },
    cluster: { width: 28, height: 10 },
  },
};

function cloneOrientationLayout(src: TouchOrientationLayout): TouchOrientationLayout {
  return {
    wheel: { ...src.wheel },
    pedals: { ...src.pedals },
    gears: { ...src.gears },
    vehDrawer: { ...src.vehDrawer },
    cluster: { ...src.cluster },
  };
}

const STANDARD_LANDSCAPE: TouchOrientationLayout = {
  wheel: { xPct: 16, yPct: 74, scale: 1.0, opacity: 0.92 },
  vehDrawer: { xPct: 15, yPct: 38, scale: 1.0, opacity: 0.9 },
  cluster: { xPct: 50, yPct: 84, scale: 1.0, opacity: 0.92 },
  gears: { xPct: 68, yPct: 80, scale: 1.0, opacity: 0.92 },
  pedals: { xPct: 85, yPct: 74, scale: 1.0, opacity: 0.92 },
};

const STANDARD_PORTRAIT: TouchOrientationLayout = {
  wheel: { xPct: 24, yPct: 82, scale: 1.0, opacity: 0.92 },
  pedals: { xPct: 76, yPct: 82, scale: 1.0, opacity: 0.92 },
  vehDrawer: { xPct: 18, yPct: 62, scale: 1.0, opacity: 0.9 },
  cluster: { xPct: 50, yPct: 62, scale: 1.0, opacity: 0.92 },
  gears: { xPct: 82, yPct: 62, scale: 1.0, opacity: 0.92 },
};

const TOUCH_LAYOUT_PRESETS: Readonly<Record<TouchLayoutPresetId, TouchLayoutCustomConfig>> = {
  standard: {
    version: 1,
    preset: 'standard',
    landscape: STANDARD_LANDSCAPE,
    portrait: STANDARD_PORTRAIT,
  },
  left_handed: {
    version: 1,
    preset: 'left_handed',
    landscape: {
      pedals: { xPct: 15, yPct: 74, scale: 1.0, opacity: 0.92 },
      gears: { xPct: 32, yPct: 80, scale: 1.0, opacity: 0.92 },
      cluster: { xPct: 50, yPct: 84, scale: 1.0, opacity: 0.92 },
      vehDrawer: { xPct: 85, yPct: 38, scale: 1.0, opacity: 0.9 },
      wheel: { xPct: 84, yPct: 74, scale: 1.0, opacity: 0.92 },
    },
    portrait: {
      pedals: { xPct: 24, yPct: 82, scale: 1.0, opacity: 0.92 },
      wheel: { xPct: 76, yPct: 82, scale: 1.0, opacity: 0.92 },
      gears: { xPct: 18, yPct: 62, scale: 1.0, opacity: 0.92 },
      cluster: { xPct: 50, yPct: 62, scale: 1.0, opacity: 0.92 },
      vehDrawer: { xPct: 82, yPct: 62, scale: 1.0, opacity: 0.9 },
    },
  },
  large_accessible: {
    version: 1,
    preset: 'large_accessible',
    landscape: {
      wheel: { xPct: 16, yPct: 73, scale: 1.22, opacity: 0.98 },
      vehDrawer: { xPct: 15, yPct: 28, scale: 1.22, opacity: 0.98 },
      cluster: { xPct: 45, yPct: 83, scale: 1.22, opacity: 0.98 },
      gears: { xPct: 65, yPct: 80, scale: 1.22, opacity: 0.98 },
      pedals: { xPct: 85, yPct: 73, scale: 1.22, opacity: 0.98 },
    },
    portrait: {
      wheel: { xPct: 24, yPct: 83, scale: 1.18, opacity: 0.98 },
      pedals: { xPct: 76, yPct: 83, scale: 1.18, opacity: 0.98 },
      vehDrawer: { xPct: 18, yPct: 60, scale: 1.18, opacity: 0.98 },
      cluster: { xPct: 50, yPct: 44, scale: 1.18, opacity: 0.98 },
      gears: { xPct: 82, yPct: 60, scale: 1.18, opacity: 0.98 },
    },
  },
  compact: {
    version: 1,
    preset: 'compact',
    landscape: {
      wheel: { xPct: 14, yPct: 78, scale: 0.86, opacity: 0.82 },
      vehDrawer: { xPct: 13, yPct: 44, scale: 0.86, opacity: 0.82 },
      cluster: { xPct: 50, yPct: 87, scale: 0.86, opacity: 0.82 },
      gears: { xPct: 68, yPct: 83, scale: 0.86, opacity: 0.82 },
      pedals: { xPct: 86, yPct: 78, scale: 0.86, opacity: 0.82 },
    },
    portrait: {
      wheel: { xPct: 22, yPct: 85, scale: 0.86, opacity: 0.82 },
      pedals: { xPct: 78, yPct: 85, scale: 0.86, opacity: 0.82 },
      vehDrawer: { xPct: 16, yPct: 66, scale: 0.86, opacity: 0.82 },
      cluster: { xPct: 50, yPct: 66, scale: 0.86, opacity: 0.82 },
      gears: { xPct: 84, yPct: 66, scale: 0.86, opacity: 0.82 },
    },
  },
};

export function createTouchLayoutPreset(preset: TouchLayoutPresetId = 'standard'): TouchLayoutCustomConfig {
  const base = TOUCH_LAYOUT_PRESETS[preset] ?? TOUCH_LAYOUT_PRESETS.standard;
  return {
    version: 1,
    preset: base.preset,
    landscape: cloneOrientationLayout(base.landscape),
    portrait: cloneOrientationLayout(base.portrait),
  };
}

export function getTouchControlBoxPct(
  controlId: TouchControlGroupId,
  placement: TouchControlPlacement,
  orientation: TouchOrientation,
): TouchControlBoxPct {
  const base = TOUCH_CONTROL_BASE_BOX_PCT[orientation][controlId];
  const scale = clamp(Number.isFinite(placement.scale) ? placement.scale : 1, TOUCH_SCALE_MIN, TOUCH_SCALE_MAX);
  const width = base.width * scale;
  const height = base.height * scale;
  return {
    left: placement.xPct - width * 0.5,
    top: placement.yPct - height * 0.5,
    right: placement.xPct + width * 0.5,
    bottom: placement.yPct + height * 0.5,
    width,
    height,
  };
}

/**
 * Clamp a touch control's position, scale (`0.80–1.35`), and opacity (`0.50–1.0`)
 * so its entire scaled footprint stays inside the safe-area viewport margins.
 */
export function clampTouchControlPos(
  placement: Partial<TouchControlPlacement>,
  controlId: TouchControlGroupId = 'wheel',
  orientation: TouchOrientation = 'landscape',
): TouchControlPlacement {
  const fallback = TOUCH_LAYOUT_PRESETS.standard[orientation][controlId];
  const scale = clamp(
    typeof placement.scale === 'number' && Number.isFinite(placement.scale)
      ? placement.scale
      : fallback.scale,
    TOUCH_SCALE_MIN,
    TOUCH_SCALE_MAX,
  );
  const opacity = clamp(
    typeof placement.opacity === 'number' && Number.isFinite(placement.opacity)
      ? placement.opacity
      : fallback.opacity,
    TOUCH_OPACITY_MIN,
    TOUCH_OPACITY_MAX,
  );
  const base = TOUCH_CONTROL_BASE_BOX_PCT[orientation][controlId];
  const halfW = (base.width * scale) * 0.5;
  const halfH = (base.height * scale) * 0.5;
  const minX = Math.min(50, TOUCH_SAFE_MARGIN_X_PCT + halfW);
  const maxX = Math.max(50, 100 - TOUCH_SAFE_MARGIN_X_PCT - halfW);
  const minY = Math.min(50, TOUCH_SAFE_MARGIN_Y_PCT + halfH);
  const maxY = Math.max(50, 100 - TOUCH_SAFE_MARGIN_Y_PCT - halfH);

  const rawX = typeof placement.xPct === 'number' && Number.isFinite(placement.xPct) ? placement.xPct : fallback.xPct;
  const rawY = typeof placement.yPct === 'number' && Number.isFinite(placement.yPct) ? placement.yPct : fallback.yPct;

  return {
    xPct: Math.round(clamp(rawX, minX, maxX) * 100) / 100,
    yPct: Math.round(clamp(rawY, minY, maxY) * 100) / 100,
    scale: Math.round(scale * 100) / 100,
    opacity: Math.round(opacity * 100) / 100,
  };
}

/**
 * Detect every overlapping pair of touch control groups within an orientation layout.
 */
export function detectTouchLayoutOverlaps(
  layout: TouchOrientationLayout,
  orientation: TouchOrientation,
): TouchLayoutOverlap[] {
  const boxes = TOUCH_CONTROL_GROUP_IDS.map((id) => ({
    id,
    box: getTouchControlBoxPct(id, layout[id], orientation),
  }));
  const overlaps: TouchLayoutOverlap[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const ix = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const iy = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (ix > 0.1 && iy > 0.1) {
        overlaps.push({
          a: a.id,
          b: b.id,
          overlapAreaPct: Math.round(ix * iy * 100) / 100,
        });
      }
    }
  }
  return overlaps;
}

function sanitizeOrientationLayout(
  raw: Partial<Record<TouchControlGroupId, Partial<TouchControlPlacement>>> | undefined,
  fallback: TouchOrientationLayout,
  orientation: TouchOrientation,
): TouchOrientationLayout {
  const out = {} as TouchOrientationLayout;
  for (const id of TOUCH_CONTROL_GROUP_IDS) {
    out[id] = clampTouchControlPos(raw?.[id] ?? fallback[id], id, orientation);
  }
  return out;
}

function isValidPresetField(v: unknown): v is TouchLayoutPresetId | 'custom' {
  return (
    v === 'standard' ||
    v === 'left_handed' ||
    v === 'large_accessible' ||
    v === 'compact' ||
    v === 'custom'
  );
}

export function loadTouchLayoutConfig(): TouchLayoutCustomConfig {
  if (typeof window === 'undefined') return createTouchLayoutPreset('standard');
  try {
    const raw = window.localStorage.getItem(TOUCH_LAYOUT_CUSTOM_STORAGE_KEY);
    if (!raw) {
      // Backward-compatible migration from legacy dr-touch-layout-v1 leftHanded preference.
      const legacyRaw = window.localStorage.getItem('dr-touch-layout-v1');
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw) as { leftHanded?: boolean };
        if (legacy && legacy.leftHanded) {
          return createTouchLayoutPreset('left_handed');
        }
      }
      return createTouchLayoutPreset('standard');
    }
    const parsed = JSON.parse(raw) as Partial<TouchLayoutCustomConfig>;
    if (!parsed || parsed.version !== 1) {
      return createTouchLayoutPreset('standard');
    }
    const preset: TouchLayoutPresetId | 'custom' = isValidPresetField(parsed.preset)
      ? parsed.preset
      : 'custom';
    const basePreset = preset === 'custom' ? 'standard' : preset;
    const defaults = createTouchLayoutPreset(basePreset);
    return {
      version: 1,
      preset,
      landscape: sanitizeOrientationLayout(parsed.landscape, defaults.landscape, 'landscape'),
      portrait: sanitizeOrientationLayout(parsed.portrait, defaults.portrait, 'portrait'),
    };
  } catch {
    return createTouchLayoutPreset('standard');
  }
}

export function saveTouchLayoutConfig(config: TouchLayoutCustomConfig): TouchLayoutCustomConfig {
  const defaults = createTouchLayoutPreset(config.preset === 'custom' ? 'standard' : config.preset);
  const sanitized: TouchLayoutCustomConfig = {
    version: 1,
    preset: isValidPresetField(config.preset) ? config.preset : 'custom',
    landscape: sanitizeOrientationLayout(config.landscape, defaults.landscape, 'landscape'),
    portrait: sanitizeOrientationLayout(config.portrait, defaults.portrait, 'portrait'),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TOUCH_LAYOUT_CUSTOM_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      /* ignore private mode */
    }
    window.dispatchEvent(new CustomEvent(TOUCH_LAYOUT_CUSTOM_CHANGED_EVENT));
  }
  return sanitized;
}

export function resetTouchLayoutConfig(
  preset: TouchLayoutPresetId = 'standard',
): TouchLayoutCustomConfig {
  return saveTouchLayoutConfig(createTouchLayoutPreset(preset));
}
