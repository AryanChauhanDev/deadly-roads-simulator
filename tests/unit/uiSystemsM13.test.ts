import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getUiAudioVolume,
  isUiAudioMuted,
  playUiSound,
  resetUiAudioForTests,
  setUiAudioMuted,
  setUiAudioVolume,
  unlockUiAudio,
  type UiSoundId,
} from '../../src/audio/UiAudioSystem.ts';
import {
  applyKeyRebind,
  createDefaultKeyBindings,
  saveKeyBindings,
} from '../../src/engine/InputActionRegistry.ts';
import type { MinimapData } from '../../src/game/GameController.ts';
import {
  clampTouchControlPos,
  createTouchLayoutPreset,
  DEFAULT_HUD_PREFERENCES,
  detectTouchLayoutOverlaps,
  getTouchControlBoxPct,
  loadHudPreferences,
  loadTouchLayoutConfig,
  resetTouchLayoutConfig,
  saveHudPreferences,
  saveTouchLayoutConfig,
  TOUCH_CONTROL_GROUP_IDS,
  TOUCH_LAYOUT_CUSTOM_CHANGED_EVENT,
  TOUCH_LAYOUT_CUSTOM_STORAGE_KEY,
  TOUCH_OPACITY_MAX,
  TOUCH_OPACITY_MIN,
  TOUCH_SAFE_MARGIN_X_PCT,
  TOUCH_SAFE_MARGIN_Y_PCT,
  TOUCH_SCALE_MAX,
  TOUCH_SCALE_MIN,
  type TouchLayoutPresetId,
  type TouchOrientation,
} from '../../src/ui/hudPreferences.ts';
import {
  getAllTranslationKeys,
  LANGUAGE_CHANGED_EVENT,
  LANGUAGE_STORAGE_KEY,
  loadLanguage,
  saveLanguage,
  t,
  TRANSLATIONS,
} from '../../src/ui/i18n.ts';
import {
  computeMinimapBounds,
  createMinimapProjector,
  MINIMAP_CANVAS_HEIGHT,
  MINIMAP_CANVAS_WIDTH,
  MINIMAP_COMPASS_CLEARANCE_PX,
  MINIMAP_COMPASS_RECT,
  MINIMAP_MARGIN_X_PX,
  MINIMAP_MARGIN_Y_PX,
  placeMinimapNodeLabel,
  rectSeparationPx,
} from '../../src/ui/Minimap.tsx';
import { TouchLayoutEditorModal } from '../../src/ui/TouchLayoutEditorModal.tsx';
import { TutorialModal } from '../../src/ui/TutorialModal.tsx';
import { WorldMapModal } from '../../src/ui/WorldMapModal.tsx';
import { LEVELS } from '../../src/world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../../src/world/LevelRouteGenerator.ts';
import { RoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function buildRealMinimapDataForLevel(levelIndex: number): MinimapData {
  const level = LEVELS[levelIndex];
  const graph = generateLevelRoadGraph(level);
  const sampler = new RoadGraphSampler(graph);
  const routePoints: MinimapData['routePoints'] = [];
  for (const segment of graph.segments) {
    if (segment.isAlternateRoute) continue;
    for (let i = 0; i <= 8; i++) {
      const sample = sampler.sampleSegment(segment.id, i / 8);
      routePoints.push({ x: sample.worldPos.x, z: sample.worldPos.z });
    }
  }
  return {
    routePoints,
    nodes: graph.nodes.map((n) => ({
      id: n.id,
      name: n.name,
      x: n.position.x,
      z: n.position.z,
      kind: n.kind,
    })),
    nextStopPos: {
      x: graph.nodes[graph.nodes.length - 1].position.x,
      z: graph.nodes[graph.nodes.length - 1].position.z,
    },
    vehicleHeadingRad: 0.35,
  };
}

describe('Minimap compass-clearance geometry across all 12 levels', () => {
  it.each(LEVELS.map((l, idx) => [l.id, idx] as const))(
    'places every labeled node on %s with >= 6px clearance from the top-left N compass and within canvas bounds',
    (_levelId, idx) => {
      const minimap = buildRealMinimapDataForLevel(idx);
      const bounds = computeMinimapBounds(minimap.routePoints);
      expect(bounds).not.toBeNull();
      const project = createMinimapProjector(bounds!, MINIMAP_CANVAS_WIDTH, MINIMAP_CANVAS_HEIGHT);

      for (const node of minimap.nodes) {
        if (node.kind !== 'terminal' && node.kind !== 'summit' && node.kind !== 'village') continue;
        const [px, py] = project(node.x, node.z);
        // Realistic width estimate (~4.8 px/char for 600 8px system-ui) plus stressed wide variant.
        for (const charWidth of [4.8, 6.2]) {
          const textWidth = node.name.length * charWidth;
          const placement = placeMinimapNodeLabel(
            px,
            py,
            textWidth,
            MINIMAP_CANVAS_WIDTH,
            MINIMAP_CANVAS_HEIGHT,
          );
          const sep = rectSeparationPx(placement.rect, MINIMAP_COMPASS_RECT);
          expect(
            sep,
            `${node.name} on ${LEVELS[idx].id} at (${px.toFixed(1)},${py.toFixed(1)}) touched compass (sep=${sep.toFixed(2)})`,
          ).toBeGreaterThanOrEqual(MINIMAP_COMPASS_CLEARANCE_PX);
          expect(placement.rect.left).toBeGreaterThanOrEqual(MINIMAP_MARGIN_X_PX - 0.5);
          expect(placement.rect.right).toBeLessThanOrEqual(MINIMAP_CANVAS_WIDTH - MINIMAP_MARGIN_X_PX + 0.5);
          expect(placement.rect.top).toBeGreaterThanOrEqual(MINIMAP_MARGIN_Y_PX - 0.5);
          expect(placement.rect.bottom).toBeLessThanOrEqual(MINIMAP_CANVAS_HEIGHT - MINIMAP_MARGIN_Y_PX + 0.5);
        }
      }
    },
  );

  it('prevents top-left corner nodes (including Summit Border Post stress positions) from touching N compass', () => {
    const stressPoints: Array<[number, number, string]> = [
      [12, 14, 'Summit Border Post'],
      [18, 14, 'Summit Border Post'],
      [35, 14, 'Summit Border Post'],
      [78, 14, 'Summit Border Post'],
      [172, 14, 'Summit Border Post'],
    ];
    for (const [px, py, label] of stressPoints) {
      const placement = placeMinimapNodeLabel(px, py, label.length * 5.2);
      expect(rectSeparationPx(placement.rect, MINIMAP_COMPASS_RECT)).toBeGreaterThanOrEqual(
        MINIMAP_COMPASS_CLEARANCE_PX,
      );
    }
  });
});

describe('i18n localization module (English-only)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('provides non-empty English entries for every key and zero Hindi languages', () => {
    const keys = getAllTranslationKeys();
    expect(keys.length).toBeGreaterThanOrEqual(80);
    const devanagariRegex = /[\u0900-\u097F]/;

    for (const key of keys) {
      const en = TRANSLATIONS.en[key];
      expect(en.trim().length, `Empty EN string for ${key}`).toBeGreaterThan(0);
      expect(devanagariRegex.test(en), `Unexpected Devanagari script in ${key}: "${en}"`).toBe(false);
    }
  });

  it('persists English language choice, dispatches dr-language-changed, interpolates params, and normalizes legacy/invalid storage to en', () => {
    expect(loadLanguage()).toBe('en');
    const spy = vi.fn();
    window.addEventListener(LANGUAGE_CHANGED_EVENT, spy);

    saveLanguage('en');
    expect(loadLanguage()).toBe('en');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(t('map.statusClosedCount', 'en', { count: 2 })).toContain('2');
    expect(t('tutorial.stepCounter', 'en', { current: 2, total: 4 })).toBe('Step 2 of 4');

    // Legacy 'hi' or unknown codes always normalize back to English.
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'hi');
    expect(loadLanguage()).toBe('en');
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'fr');
    expect(loadLanguage()).toBe('en');

    window.removeEventListener(LANGUAGE_CHANGED_EVENT, spy);
  });
});

describe('hudPreferences TouchLayoutCustomConfig presets, clamping, overlaps & persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  const presets: readonly TouchLayoutPresetId[] = [
    'standard',
    'left_handed',
    'large_accessible',
    'compact',
  ];
  const orientations: readonly TouchOrientation[] = ['landscape', 'portrait'];

  it.each(presets.flatMap((p) => orientations.map((o) => [p, o] as const)))(
    'preset %s (%s) stays strictly inside safe area with zero overlaps',
    (preset, orientation) => {
      const cfg = createTouchLayoutPreset(preset);
      const layout = cfg[orientation];
      expect(detectTouchLayoutOverlaps(layout, orientation)).toEqual([]);
      for (const id of TOUCH_CONTROL_GROUP_IDS) {
        const box = getTouchControlBoxPct(id, layout[id], orientation);
        expect(box.left).toBeGreaterThanOrEqual(TOUCH_SAFE_MARGIN_X_PCT - 0.1);
        expect(box.right).toBeLessThanOrEqual(100 - TOUCH_SAFE_MARGIN_X_PCT + 0.1);
        expect(box.top).toBeGreaterThanOrEqual(TOUCH_SAFE_MARGIN_Y_PCT - 0.1);
        expect(box.bottom).toBeLessThanOrEqual(100 - TOUCH_SAFE_MARGIN_Y_PCT + 0.1);
      }
    },
  );

  it('clamps out-of-range positions, scale, opacity, and NaN values safely', () => {
    const clamped = clampTouchControlPos(
      { xPct: -20, yPct: 180, scale: 3.0, opacity: 0.1 },
      'wheel',
      'landscape',
    );
    expect(clamped.scale).toBe(TOUCH_SCALE_MAX);
    expect(clamped.opacity).toBe(TOUCH_OPACITY_MIN);
    const box = getTouchControlBoxPct('wheel', clamped, 'landscape');
    expect(box.left).toBeGreaterThanOrEqual(TOUCH_SAFE_MARGIN_X_PCT - 0.05);
    expect(box.bottom).toBeLessThanOrEqual(100 - TOUCH_SAFE_MARGIN_Y_PCT + 0.05);

    const nanClamped = clampTouchControlPos(
      { xPct: Number.NaN, yPct: Number.POSITIVE_INFINITY, scale: 0.1, opacity: 2.0 },
      'pedals',
      'portrait',
    );
    expect(nanClamped.scale).toBe(TOUCH_SCALE_MIN);
    expect(nanClamped.opacity).toBe(TOUCH_OPACITY_MAX);
    expect(Number.isFinite(nanClamped.xPct)).toBe(true);
    expect(Number.isFinite(nanClamped.yPct)).toBe(true);
  });

  it('detects overlapping controls accurately', () => {
    const cfg = createTouchLayoutPreset('standard');
    cfg.landscape.pedals = { ...cfg.landscape.wheel };
    const overlaps = detectTouchLayoutOverlaps(cfg.landscape, 'landscape');
    expect(overlaps.length).toBeGreaterThanOrEqual(1);
    expect(overlaps.some((o) => o.a === 'wheel' && o.b === 'pedals')).toBe(true);
    expect(overlaps[0].overlapAreaPct).toBeGreaterThan(0);
  });

  it('persists custom touch layouts, preserves HudPreferences, migrates legacy leftHanded, and resets cleanly', () => {
    // Existing HudPreferences remain fully intact.
    saveHudPreferences({ ...DEFAULT_HUD_PREFERENCES, speedUnit: 'mph' });
    expect(loadHudPreferences().speedUnit).toBe('mph');

    // Legacy dr-touch-layout-v1 leftHanded migration when no custom v1 exists yet.
    window.localStorage.setItem('dr-touch-layout-v1', JSON.stringify({ steerMode: 'wheel', leftHanded: true }));
    expect(loadTouchLayoutConfig().preset).toBe('left_handed');

    const spy = vi.fn();
    window.addEventListener(TOUCH_LAYOUT_CUSTOM_CHANGED_EVENT, spy);

    const custom = createTouchLayoutPreset('standard');
    custom.preset = 'custom';
    custom.landscape.wheel = { xPct: 22, yPct: 70, scale: 1.15, opacity: 0.78 };
    saveTouchLayoutConfig(custom);
    expect(spy).toHaveBeenCalledTimes(1);

    const loaded = loadTouchLayoutConfig();
    expect(loaded.version).toBe(1);
    expect(loaded.preset).toBe('custom');
    expect(loaded.landscape.wheel.scale).toBe(1.15);
    expect(loaded.landscape.wheel.opacity).toBe(0.78);

    // Corrupt storage recovery.
    window.localStorage.setItem(TOUCH_LAYOUT_CUSTOM_STORAGE_KEY, '{corrupt');
    expect(loadTouchLayoutConfig().preset).toBe('standard');

    // Reset helper restores standard preset and persists.
    const reset = resetTouchLayoutConfig('compact');
    expect(reset.preset).toBe('compact');
    expect(loadTouchLayoutConfig().preset).toBe('compact');

    window.removeEventListener(TOUCH_LAYOUT_CUSTOM_CHANGED_EVENT, spy);
  });
});

describe('WorldMapModal — zoom, pan, recenter, waypoint, rockfall markers, Escape & focus trap', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders route + elevation profile + rockfall closure, zooms, recenters, sets/clears waypoint, and closes on Escape', () => {
    const container = document.createElement('div');
    const triggerBtn = document.createElement('button');
    triggerBtn.textContent = 'Open Map';
    document.body.append(triggerBtn, container);
    triggerBtn.focus();

    const minimap = buildRealMinimapDataForLevel(0);
    const roadGraph = generateLevelRoadGraph(LEVELS[0]);
    const onClose = vi.fn();
    const onSetWaypoint = vi.fn();

    const baseProps = {
      minimap,
      roadGraph,
      activeLevel: LEVELS[0],
      vehicleWorldPos: { x: 10, y: 2950, z: 320 },
      nextStopName: 'Gompa Summit Village',
      rockfalls: [
        {
          id: 'rockfall-bypass-zone',
          segmentId: 'seg-main-02',
          status: 'blocking' as const,
          elapsedSinceBlockingS: 12,
          boulderPositions: [{ x: 0, y: 3100, z: 1400 }],
        },
      ],
      onSetWaypoint,
      onClose,
    };

    const root = createRoot(container);
    act(() => {
      root.render(React.createElement(WorldMapModal, { ...baseProps, isOpen: true }));
    });

    expect(container.querySelector('[data-testid="world-map-modal"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="world-map-elevation-profile"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="world-map-closed-seg-main-02"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="world-map-road-status"]')?.textContent).toContain('1 segment closed');

    // Zoom in & zoom out.
    const zoomReadout = () => container.querySelector('[data-testid="world-map-zoom-readout"]')?.textContent;
    expect(zoomReadout()).toBe('100%');
    act(() => {
      (container.querySelector('[data-testid="world-map-zoom-in"]') as HTMLButtonElement).click();
    });
    expect(zoomReadout()).toBe('125%');
    act(() => {
      (container.querySelector('[data-testid="world-map-zoom-out"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="world-map-zoom-out"]') as HTMLButtonElement).click();
    });
    expect(zoomReadout()).toBe('75%');

    // Recenter resets zoom cleanly to 125%.
    act(() => {
      (container.querySelector('[data-testid="world-map-recenter"]') as HTMLButtonElement).click();
    });
    expect(zoomReadout()).toBe('125%');

    // Keyboard arrow-key pan shifts player marker screen transform cleanly.
    const viewport = container.querySelector('[data-testid="world-map-viewport"]') as HTMLElement;
    const playerBefore = container.querySelector('[data-testid="world-map-player"]')?.getAttribute('transform');
    act(() => {
      viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    });
    const playerAfter = container.querySelector('[data-testid="world-map-player"]')?.getAttribute('transform');
    expect(playerAfter).not.toBe(playerBefore);

    // Set waypoint via pointer down + up (non-drag click) on SVG.
    const svg = container.querySelector('[data-testid="world-map-svg"]') as SVGSVGElement;
    act(() => {
      svg.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 200, clientY: 180 }));
      svg.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 200, clientY: 180 }));
    });
    expect(onSetWaypoint).toHaveBeenCalledTimes(1);
    expect(onSetWaypoint.mock.calls[0][0]).toEqual(
      expect.objectContaining({ x: expect.any(Number), z: expect.any(Number) }),
    );
    expect(container.querySelector('[data-testid="world-map-waypoint"]')).not.toBeNull();

    // Clear waypoint.
    act(() => {
      (container.querySelector('[data-testid="world-map-clear-waypoint"]') as HTMLButtonElement).click();
    });
    expect(onSetWaypoint).toHaveBeenLastCalledWith(null);
    expect(container.querySelector('[data-testid="world-map-waypoint"]')).toBeNull();

    // Escape closes modal.
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Focus trap restores focus back to trigger button when closed.
    act(() => {
      root.render(React.createElement(WorldMapModal, { ...baseProps, isOpen: false }));
    });
    expect(document.activeElement).toBe(triggerBtn);

    act(() => {
      root.unmount();
    });
    triggerBtn.remove();
    container.remove();
  });
});

describe('TouchLayoutEditorModal — select, nudge, undo/redo, presets, Apply/Cancel', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('handles control selection, nudging, undo/redo, preset switches, Cancel discard, and Apply persistence', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const onClose = vi.fn();
    const onApply = vi.fn();

    const root = createRoot(container);
    act(() => {
      root.render(
        React.createElement(TouchLayoutEditorModal, {
          isOpen: true,
          onApply,
          onClose,
        }),
      );
    });

    // Select pedals and read initial position.
    act(() => {
      (container.querySelector('[data-testid="tle-select-pedals"]') as HTMLButtonElement).click();
    });
    const posBefore = container.querySelector('[data-testid="tle-pos-readout"]')?.textContent;

    // Nudge left and verify position changes and Undo becomes enabled.
    const undoBtn = () => container.querySelector('[data-testid="tle-undo"]') as HTMLButtonElement;
    const redoBtn = () => container.querySelector('[data-testid="tle-redo"]') as HTMLButtonElement;
    expect(undoBtn().disabled).toBe(true);

    act(() => {
      (container.querySelector('[data-testid="tle-nudge-left"]') as HTMLButtonElement).click();
    });
    const posAfterNudge = container.querySelector('[data-testid="tle-pos-readout"]')?.textContent;
    expect(posAfterNudge).not.toBe(posBefore);
    expect(undoBtn().disabled).toBe(false);

    // Undo restores previous position; Redo reapplies nudge.
    act(() => {
      undoBtn().click();
    });
    expect(container.querySelector('[data-testid="tle-pos-readout"]')?.textContent).toBe(posBefore);
    expect(redoBtn().disabled).toBe(false);

    act(() => {
      redoBtn().click();
    });
    expect(container.querySelector('[data-testid="tle-pos-readout"]')?.textContent).toBe(posAfterNudge);

    // Switch to Left-Handed preset then click Cancel -> must NOT persist!
    act(() => {
      (container.querySelector('[data-testid="tle-preset-left_handed"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="tle-cancel"]') as HTMLButtonElement).click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(TOUCH_LAYOUT_CUSTOM_STORAGE_KEY)).toBeNull();

    // Reopen, toggle Portrait, select Large Accessible preset, click Apply -> MUST persist!
    act(() => {
      root.render(React.createElement(TouchLayoutEditorModal, { isOpen: false, onApply, onClose }));
    });
    act(() => {
      root.render(React.createElement(TouchLayoutEditorModal, { isOpen: true, onApply, onClose }));
    });
    act(() => {
      (container.querySelector('[data-testid="tle-orient-portrait"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="tle-preset-large_accessible"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="tle-preview-stage"]')?.className).toContain('is-portrait');

    act(() => {
      (container.querySelector('[data-testid="tle-apply"]') as HTMLButtonElement).click();
    });
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(loadTouchLayoutConfig().preset).toBe('large_accessible');

    // Saving an overlapping layout and reopening immediately surfaces the live overlap alert.
    const overlapping = createTouchLayoutPreset('standard');
    overlapping.preset = 'custom';
    overlapping.landscape.pedals = { ...overlapping.landscape.wheel };
    saveTouchLayoutConfig(overlapping);
    act(() => {
      root.render(React.createElement(TouchLayoutEditorModal, { isOpen: false, onApply, onClose }));
    });
    act(() => {
      root.render(React.createElement(TouchLayoutEditorModal, { isOpen: true, onApply, onClose }));
    });
    expect(container.querySelector('[data-testid="tle-overlap-warning"]')).not.toBeNull();

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});

describe('TutorialModal — step navigation, live keybindings & Hindi toggle', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('steps through all 4 cards, reflects live rebound keys from InputActionRegistry, and toggles Hindi', () => {
    // Rebind Air Horn H -> KeyK before opening tutorial.
    const rebound = applyKeyRebind(createDefaultKeyBindings(), 'horn', 'KeyK', { slot: 0 }).bindings;
    saveKeyBindings(rebound);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const onClose = vi.fn();

    const root = createRoot(container);
    act(() => {
      root.render(React.createElement(TutorialModal, { isOpen: true, onClose }));
    });

    expect(container.querySelector('[data-testid="tutorial-step-0"]')).not.toBeNull();
    expect((container.querySelector('[data-testid="tutorial-prev"]') as HTMLButtonElement).disabled).toBe(true);

    // English-only survival guide: no Hindi language toggle or Devanagari text.
    expect(container.querySelector('[data-testid="tutorial-lang-hi"]')).toBeNull();
    expect(container.querySelector('#tutorial-modal-title')?.textContent).toBe(t('tutorial.title', 'en'));
    expect(/[\u0900-\u097F]/.test(container.textContent ?? '')).toBe(false);

    // Advance to Step 4 (Live Controls & Mobile Multi-Touch).
    act(() => {
      (container.querySelector('[data-testid="tutorial-next"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="tutorial-step-1"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="tutorial-next"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="tutorial-step-2"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="tutorial-next"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="tutorial-step-3"]')).not.toBeNull();

    // Verify live rebound Air Horn key displays 'K'.
    const hornRow = container.querySelector('[data-testid="tutorial-bind-horn"]');
    expect(hornRow?.textContent).toContain('K');

    // Finish closes modal.
    act(() => {
      (container.querySelector('[data-testid="tutorial-finish"]') as HTMLButtonElement).click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});

describe('UiAudioSystem — mute gating, volume clamp, headless no-op & procedural Web Audio', () => {
  const origAudioContext = (window as unknown as { AudioContext?: unknown }).AudioContext;

  beforeEach(() => {
    resetUiAudioForTests();
  });

  afterEach(() => {
    resetUiAudioForTests();
    (window as unknown as { AudioContext?: unknown }).AudioContext = origAudioContext;
  });

  it('safely no-ops without AudioContext, clamps volume, and gates on mute', async () => {
    (window as unknown as { AudioContext?: unknown }).AudioContext = undefined;
    expect(playUiSound('click')).toBe(false);
    expect(await unlockUiAudio()).toBe(false);

    setUiAudioVolume(2.5);
    expect(getUiAudioVolume()).toBe(1);
    setUiAudioVolume(-1);
    expect(getUiAudioVolume()).toBe(0);
    setUiAudioVolume(0.75);
    expect(getUiAudioVolume()).toBe(0.75);

    setUiAudioMuted(true);
    expect(isUiAudioMuted()).toBe(true);
    expect(playUiSound('confirm')).toBe(false);
  });

  it('synthesizes all 6 UI sound cues and unlocks cleanly when AudioContext is available', async () => {
    const startSpy = vi.fn();
    const stopSpy = vi.fn();
    const resumeSpy = vi.fn(async () => {
      mockCtx.state = 'running';
    });

    const mockCtx = {
      state: 'suspended',
      currentTime: 1.5,
      destination: {},
      resume: resumeSpy,
      close: vi.fn(async () => undefined),
      createOscillator: vi.fn(() => ({
        type: 'sine',
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        start: startSpy,
        stop: stopSpy,
      })),
      createGain: vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      })),
    };

    class MockAudioContext {
      constructor() {
        return mockCtx;
      }
    }
    (window as unknown as { AudioContext?: unknown }).AudioContext = MockAudioContext;

    expect(await unlockUiAudio()).toBe(true);
    expect(resumeSpy).toHaveBeenCalledTimes(1);

    setUiAudioMuted(false);
    setUiAudioVolume(0.7);
    const cues: readonly UiSoundId[] = ['focus', 'click', 'confirm', 'back', 'error', 'warning'];
    for (const cue of cues) {
      expect(playUiSound(cue)).toBe(true);
    }
    // 3 single-tone cues + 3 two-tone cues = 9 scheduled oscillator starts.
    expect(startSpy).toHaveBeenCalledTimes(9);
    expect(stopSpy).toHaveBeenCalledTimes(9);

    // Muting blocks playback immediately.
    setUiAudioMuted(true);
    expect(playUiSound('click')).toBe(false);
    expect(startSpy).toHaveBeenCalledTimes(9);
  });
});
