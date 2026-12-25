import type { LevelId, LevelSpec, MissionRuntimeState, SaveGameV1 } from '../schemas/index.ts';
import { isLevelId } from '../world/LevelCatalog.ts';

/**
 * Region transitions are always the player's decision: nothing in here runs
 * on a timer, and travelToRegion() is only called from a confirm button.
 */

const PENDING_TRAVEL_KEY = 'dr-pending-travel';
const SUMMIT_RADIUS_M = 25;
const SUMMIT_REARM_M = 60;

type MissionProgress = Pick<MissionRuntimeState, 'type' | 'status'>;

/** A finished contract, or reaching the summit node in free roam. */
export function isRegionComplete(
  mission: MissionProgress,
  level: LevelSpec,
  nextStopName: string,
  nextStopDistanceM: number,
): boolean {
  if (mission.status === 'completed') return true;
  return (
    mission.type === 'free_roam' &&
    nextStopName === level.route.nodeNames[5] &&
    nextStopDistanceM <= SUMMIT_RADIUS_M
  );
}

/** After "Stay", ask again only once the player has really left the summit. */
export function shouldRearmRegionPrompt(mission: MissionProgress, nextStopDistanceM: number): boolean {
  if (mission.status === 'completed') return false;
  return mission.type !== 'free_roam' || nextStopDistanceM > SUMMIT_REARM_M;
}

/**
 * Where the vehicle stands after boot. A new region starts at its depot;
 * keeping the old progress would arrive at the summit and complete it at
 * once. A contract still in progress keeps its place along the route.
 */
export function resolveArrivalPose(
  save: SaveGameV1,
  levelChanged: boolean,
): { segmentId: string; sNorm: number } {
  const mission = save.activeMissionSnapshot;
  const contractActive = mission?.status === 'active' && mission.type !== 'free_roam';
  if (levelChanged && !contractActive) return { segmentId: 'seg-main-01', sNorm: 0.015 };
  const segmentId = save.playerPose.segmentId || 'seg-main-01';
  const sNorm = Number.isFinite(save.playerPose.sNorm) ? save.playerPose.sNorm : 0.015;
  const margin = segmentId === 'seg-main-01' ? 0.015 : 0.01;
  return { segmentId, sNorm: Math.max(margin, Math.min(1 - margin, sNorm)) };
}

export interface PendingTravel {
  from: LevelId;
  to: LevelId;
}

/** Set while a new region is loading, so a failed boot can offer the way back. */
export function readPendingTravel(): PendingTravel | null {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(PENDING_TRAVEL_KEY) ?? 'null') as
      | { from?: string; to?: string }
      | null;
    return isLevelId(raw?.from) && isLevelId(raw?.to) ? { from: raw.from, to: raw.to } : null;
  } catch {
    return null;
  }
}

export function clearPendingTravel(): void {
  try {
    window.sessionStorage.removeItem(PENDING_TRAVEL_KEY);
  } catch {
    // Storage blocked: there was no record to clear.
  }
}

export type TravelResult = 'travelling' | 'save-failed';

export async function travelToRegion(opts: {
  from: LevelId;
  to: LevelId;
  save: () => Promise<void>;
  navigate: (id: LevelId) => void;
}): Promise<TravelResult> {
  try {
    await opts.save();
  } catch {
    return 'save-failed';
  }
  try {
    window.sessionStorage.setItem(
      PENDING_TRAVEL_KEY,
      JSON.stringify({ from: opts.from, to: opts.to }),
    );
    window.sessionStorage.setItem('dr-autostart-next', '1');
  } catch {
    // Storage blocked: travel still works, but starts from the menu.
  }
  opts.navigate(opts.to);
  return 'travelling';
}
