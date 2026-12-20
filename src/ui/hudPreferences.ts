import type { LevelSpec, MissionSpec } from '../schemas/index.ts';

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
}

export const HUD_PREFS_STORAGE_KEY = 'dr-hud-prefs-v1';

export const DEFAULT_HUD_PREFERENCES: HudPreferences = {
  schemaVersion: 1,
  profile: 'standard',
  speedUnit: 'kmh',
  showFps: true,
  touchScale: 1.0,
  touchOpacity: 0.92,
  brakePriority: true,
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
    return { code: 'handbrake', message: 'Parking brake on — release to move' };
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

  if (mission.type === 'cargo') {
    return {
      title: `${level.name} Supply Run`,
      subtitle: `Heavy cargo convoy to ${destName}`,
      routeLabel,
    };
  }
  if (mission.type === 'passenger') {
    return {
      title: `${level.name} Express`,
      subtitle: `Scheduled passenger coach · ${startName} to ${destName}`,
      routeLabel,
    };
  }
  return {
    title: `${level.name} Free Roam`,
    subtitle: `Open expedition on ${level.regionLabel}`,
    routeLabel,
  };
}
