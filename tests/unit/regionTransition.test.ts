import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPendingTravel,
  isRegionComplete,
  readPendingTravel,
  resolveArrivalPose,
  shouldRearmRegionPrompt,
  travelToRegion,
} from '../../src/game/regionTransition.ts';
import { createDefaultSaveGame, createIdleMissionRuntimeState } from '../../src/schemas/index.ts';
import { RegionTravelDialog } from '../../src/ui/RegionTravelDialog.tsx';
import { EXTREME_MAPS_100, getNextExtremeMap } from '../../src/world/LevelCatalog.ts';

const HOME = EXTREME_MAPS_100[0];
const NEXT = getNextExtremeMap(HOME.id);
const SUMMIT = HOME.route.nodeNames[5];

describe('region completion detection', () => {
  const freeRoam = { type: 'free_roam', status: 'active' } as const;

  it('completes on a finished contract', () => {
    expect(isRegionComplete({ type: 'cargo', status: 'completed' }, HOME, 'x', 900)).toBe(true);
    expect(isRegionComplete({ type: 'cargo', status: 'active' }, HOME, SUMMIT, 1)).toBe(false);
  });

  it('completes in free roam only at the summit node', () => {
    expect(isRegionComplete(freeRoam, HOME, SUMMIT, 20)).toBe(true);
    expect(isRegionComplete(freeRoam, HOME, SUMMIT, 26)).toBe(false);
    expect(isRegionComplete(freeRoam, HOME, 'Baltal Depot', 1)).toBe(false);
  });

  it('does not re-arm while parked on the edge of the trigger radius', () => {
    expect(shouldRearmRegionPrompt(freeRoam, 27)).toBe(false);
    expect(shouldRearmRegionPrompt(freeRoam, 61)).toBe(true);
    expect(shouldRearmRegionPrompt({ type: 'cargo', status: 'completed' }, 900)).toBe(false);
    expect(shouldRearmRegionPrompt({ type: 'cargo', status: 'active' }, 900)).toBe(true);
  });
});

describe('travelToRegion', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('saves before it navigates and records where to return to', async () => {
    const order: string[] = [];
    const result = await travelToRegion({
      from: HOME.id,
      to: NEXT.id,
      save: async () => void order.push('save'),
      navigate: (id) => void order.push(`go:${id}`),
    });
    expect(result).toBe('travelling');
    expect(order).toEqual(['save', `go:${NEXT.id}`]);
    expect(readPendingTravel()).toEqual({ from: HOME.id, to: NEXT.id });
    clearPendingTravel();
    expect(readPendingTravel()).toBeNull();
  });

  it('stays in the region when the save fails', async () => {
    const navigate = vi.fn();
    const result = await travelToRegion({
      from: HOME.id,
      to: NEXT.id,
      save: () => Promise.reject(new Error('quota')),
      navigate,
    });
    expect(result).toBe('save-failed');
    expect(navigate).not.toHaveBeenCalled();
    expect(readPendingTravel()).toBeNull();
  });

  it('ignores a malformed pending-travel record', () => {
    window.sessionStorage.setItem('dr-pending-travel', '{"from":"nope","to":3}');
    expect(readPendingTravel()).toBeNull();
  });
});

describe('arrival pose in a new region', () => {
  const atSummit = () => {
    const save = createDefaultSaveGame();
    save.playerPose.segmentId = 'seg-main-05';
    save.playerPose.sNorm = 0.98;
    return save;
  };

  it('starts at the depot, not at the summit progress of the old region', () => {
    expect(resolveArrivalPose(atSummit(), true)).toEqual({ segmentId: 'seg-main-01', sNorm: 0.015 });
  });

  it('keeps progress for a contract still in progress and on a same-region reload', () => {
    const save = atSummit();
    expect(resolveArrivalPose(save, false)).toEqual({ segmentId: 'seg-main-05', sNorm: 0.98 });
    save.activeMissionSnapshot = {
      ...createIdleMissionRuntimeState(),
      missionId: 'mission-baltal-supply-run',
      type: 'cargo',
      status: 'active',
    };
    expect(resolveArrivalPose(save, true)).toEqual({ segmentId: 'seg-main-05', sNorm: 0.98 });
  });

  it('repairs a non-finite saved progress', () => {
    const save = createDefaultSaveGame();
    save.playerPose.sNorm = Number.NaN;
    expect(resolveArrivalPose(save, false)).toEqual({ segmentId: 'seg-main-01', sNorm: 0.015 });
  });
});

describe('RegionTravelDialog', () => {
  let host: HTMLDivElement;
  let root: Root;
  const cb = { onTravel: vi.fn(), onStay: vi.fn(), onWorldMap: vi.fn() };

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    Object.values(cb).forEach((f) => f.mockReset());
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const show = (completed = true) =>
    act(() =>
      root.render(
        React.createElement(RegionTravelDialog, {
          completed,
          current: HOME,
          destination: NEXT,
          contractInProgress: false,
          ...cb,
        }),
      ),
    );
  const click = async (id: string) =>
    act(async () => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.click());

  it('shows both regions and all four choices, and never travels by itself', () => {
    vi.useFakeTimers();
    show();
    expect(host.textContent).toContain(HOME.name);
    expect(host.textContent).toContain(NEXT.name);
    for (const id of ['region-continue', 'region-stay', 'region-view', 'region-world-map']) {
      expect(host.querySelector(`[data-testid="${id}"]`)).not.toBeNull();
    }
    act(() => void vi.advanceTimersByTime(10 * 60_000));
    expect(cb.onTravel).not.toHaveBeenCalled();
  });

  it('travels only after Continue and then Confirm', async () => {
    cb.onTravel.mockResolvedValue('travelling');
    show();
    await click('region-continue');
    expect(cb.onTravel).not.toHaveBeenCalled();
    await click('region-confirm');
    expect(cb.onTravel).toHaveBeenCalledTimes(1);
  });

  it('Cancel on the confirm step goes back without travelling', async () => {
    show();
    await click('region-continue');
    await click('region-cancel');
    expect(host.querySelector('[data-testid="region-continue"]')).not.toBeNull();
    expect(cb.onTravel).not.toHaveBeenCalled();
  });

  it('View Destination shows its details', async () => {
    show();
    await click('region-view');
    expect(host.textContent).toContain(NEXT.environment);
    expect(cb.onTravel).not.toHaveBeenCalled();
  });

  it('Stay, World Map and Escape call their own handlers', async () => {
    show();
    await click('region-stay');
    await click('region-world-map');
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })));
    expect(cb.onStay).toHaveBeenCalledTimes(2);
    expect(cb.onWorldMap).toHaveBeenCalledTimes(1);
  });

  it('reports a failed save and lets the player try again', async () => {
    cb.onTravel.mockResolvedValue('save-failed');
    show();
    await click('region-continue');
    await click('region-confirm');
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/not saved/i);
    expect(host.querySelector<HTMLButtonElement>('[data-testid="region-confirm"]')!.disabled).toBe(false);
  });

  it('opens on the confirm step for a region picked from the menu', () => {
    show(false);
    expect(host.querySelector('[data-testid="region-confirm"]')).not.toBeNull();
    expect(host.textContent).not.toMatch(/region completed/i);
  });
});
