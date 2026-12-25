import { readFileSync } from 'node:fs';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ECONOMY_CONFIG, VEHICLES_CATALOG } from '../../src/game/GameController.ts';
import { MISSIONS_CATALOG } from '../../src/missions/MissionManager.ts';
import {
  flushPendingSwReload,
  isSwUpdatePending,
  registerServiceWorkerWithAutoUpdate,
  resetSwUpdateStateForTests,
  setSwSafeCheckpointPredicate,
  SW_RELOAD_MIN_INTERVAL_MS,
} from '../../src/pwa/registerServiceWorker.ts';
import { applyKeyRebind, createDefaultKeyBindings, saveKeyBindings } from '../../src/engine/InputActionRegistry.ts';
import {
  createDefaultSaveGame,
  createDefaultVehicleDamageState,
  createIdleMissionRuntimeState,
  DEFAULT_ACCESSIBILITY_SETTINGS,
  type DeadlyRoadsDebugSnapshot,
} from '../../src/schemas/index.ts';
import { ExpeditionBoot } from '../../src/ui/ExpeditionBoot.tsx';
import { GameplayHud, type GameplayHudProps } from '../../src/ui/GameplayHud.tsx';
import { GarageModal } from '../../src/ui/GarageModal.tsx';
import { MainMenu } from '../../src/ui/MainMenu.tsx';
import {
  DEFAULT_HUD_PREFERENCES,
  formatDistanceByUnit,
  formatSpeedValue,
  getBlockedDrivingNotice,
  HUD_PREFS_STORAGE_KEY,
  loadHudPreferences,
  resolveMissionDisplayForLevel,
  resolveNodeDisplayName,
  saveHudPreferences,
} from '../../src/ui/hudPreferences.ts';
import { SettingsModal } from '../../src/ui/SettingsModal.tsx';
import { LEVELS } from '../../src/world/LevelCatalog.ts';

const TRUCK_6X4 = VEHICLES_CATALOG.find((v) => v.id === 'garuda-k650')!;
const BUS_HERO = VEHICLES_CATALOG.find((v) => v.id === 'himachal-sherpa-420')!;
const CANONICAL_NODE_IDS = [
  'node-baltal-depot',
  'node-junction-east',
  'node-junction-west',
  'node-mid-shelter',
  'node-west-shelf',
  'node-summit-village',
] as const;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function makeMockSnapshot(
  vehicleOverrides: Partial<DeadlyRoadsDebugSnapshot['vehicle']> = {},
): DeadlyRoadsDebugSnapshot {
  const missionState = createIdleMissionRuntimeState();
  missionState.missionId = MISSIONS_CATALOG[0].id;
  missionState.status = 'active';
  return {
    timestampMs: 123456,
    performance: {
      rendererBackend: 'webgl2',
      fps: 58,
      frameMs: 17.2,
      framePacing: null,
      physicsStepMs: 1.4,
      drawCalls: 420,
      activeVertices: 195000,
      activeChunks: 28,
      dpr: 2,
      hardwareScaling: 1,
      jsHeapUsedMb: 210,
      frameGeneration: {
        mode: 'auto',
        active: false,
        renderedFps: 58,
        presentedFps: 58,
        realFrames: 500,
        generatedFrames: 0,
        lastInterpolationAlpha: 0,
      },
    },
    activePreset: 'Medium',
    mobileFpsMode: 60,
    cameraMode: 'chase',
    worldOriginOffset: { x: 0, y: 0, z: 0 },
    playerPose: {
      worldPos: { x: 12, y: 2940, z: 340 },
      localPos: { x: 12, y: 2940, z: 340 },
      rotationQuat: { x: 0, y: 0, z: 0, w: 1 },
      velocityMps: { x: 0, y: 0, z: 9.4 },
      segmentId: 'seg-main-01',
      sNorm: 0.2,
    },
    vehicle: {
      vehicleId: TRUCK_6X4.id,
      category: 'truck',
      driveHand: 'RHD',
      speedKmh: 34,
      rpm: 1750,
      gear: 3,
      lowRange: false,
      diffLock: false,
      awdEngaged: false,
      retarderActive: false,
      handbrake: false,
      headlights: true,
      turnSignal: 'none',
      hazardLights: false,
      wipersActive: false,
      hornActive: false,
      doorsOpen: false,
      throttle: 0.65,
      brake: 0,
      steerAngleRad: 0.08,
      pitchDeg: 4.5,
      rollDeg: 1.8,
      fuelPct: 88,
      brakeHeatPct: 14,
      airPressurePsi: 112,
      cliffEdgeDistM: 2.1,
      currentSurface: 'gravel',
      slipRatio: 0.03,
      immobilized: false,
      damage: createDefaultVehicleDamageState(),
      ...vehicleOverrides,
    },
    weather: {
      id: 'clear',
      timeOfDayHours: 10.5,
      fogDensity: 0.0005,
      visibilityM: 1200,
      surfaceFrictionMultiplier: 1.0,
      rainIntensity: 0,
    },
    aiVehicles: [],
    pedestrians: [],
    wildlife: [],
    rockfalls: [],
    recentAlerts: [],
    missionState,
  };
}

describe('hudPreferences — speed/distance units, storage & blocked-driving notices', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  const speedCases: Array<[number, 'kmh' | 'mph', number]> = [
    [0, 'kmh', 0],
    [0, 'mph', 0],
    [100, 'kmh', 100],
    [100, 'mph', 62],
    [-48, 'kmh', 48],
    [-48, 'mph', 30],
    [Number.NaN, 'kmh', 0],
    [Number.POSITIVE_INFINITY, 'mph', 0],
  ];

  it.each(speedCases)('formatSpeedValue(%s, %s) -> %s', (kmh, unit, expected) => {
    expect(formatSpeedValue(kmh, unit)).toBe(expected);
  });

  const distCases: Array<[number | null, 'kmh' | 'mph', string]> = [
    [null, 'kmh', '—'],
    [0, 'kmh', '0 m'],
    [450, 'kmh', '450 m'],
    [1250, 'kmh', '1.25 km'],
    [100, 'mph', '328 ft'],
    [1609.344, 'mph', '1.00 mi'],
  ];

  it.each(distCases)('formatDistanceByUnit(%s, %s) -> %s', (dist, unit, expected) => {
    expect(formatDistanceByUnit(dist, unit)).toBe(expected);
  });

  it('persists and clamps HUD preferences and recovers from corrupt storage', () => {
    expect(loadHudPreferences()).toEqual(DEFAULT_HUD_PREFERENCES);
    saveHudPreferences({
      schemaVersion: 1,
      profile: 'detailed',
      speedUnit: 'mph',
      showFps: false,
      touchScale: 2.5,
      touchOpacity: 0.1,
      brakePriority: false,
      noticeScale: 1,
      noticeOpacity: 0.92,
      noticeFilter: 'all',
      noticeHaptics: false,
      musicVolume: 1,
    });
    const loaded = loadHudPreferences();
    expect(loaded.profile).toBe('detailed');
    expect(loaded.speedUnit).toBe('mph');
    expect(loaded.showFps).toBe(false);
    expect(loaded.touchScale).toBe(1.25);
    expect(loaded.touchOpacity).toBe(0.55);
    expect(loaded.brakePriority).toBe(false);

    window.localStorage.setItem(HUD_PREFS_STORAGE_KEY, '{broken');
    expect(loadHudPreferences()).toEqual(DEFAULT_HUD_PREFERENCES);
  });

  it('explains every real driving block with strict priority and never fabricates mechanical faults', () => {
    const base = { handbrake: false, doorsOpen: false, gear: 1, fuelPct: 0.8, speedKmh: 0, throttle: 0.5 };
    expect(getBlockedDrivingNotice(base)).toBeNull();
    expect(getBlockedDrivingNotice({ ...base, gear: 0 })?.code).toBe('neutral_gear');
    expect(getBlockedDrivingNotice({ ...base, gear: 0, handbrake: true })?.code).toBe('handbrake');
    expect(getBlockedDrivingNotice({ ...base, handbrake: true, doorsOpen: true })?.code).toBe('doors_open');
    expect(getBlockedDrivingNotice({ ...base, doorsOpen: true, fuelPct: 0.02 })?.code).toBe('out_of_fuel');
  });
});

describe('level-accurate mission & stop copy across all 7 levels × 6 nodes × 3 missions', () => {
  const nodeCases = LEVELS.flatMap((level) =>
    CANONICAL_NODE_IDS.map((nodeId) => [level.id, nodeId, level] as const),
  );

  it.each(nodeCases)('resolves %s / %s to a human place name with zero raw node-* IDs', (_lid, nodeId, level) => {
    const name = resolveNodeDisplayName(nodeId, level);
    expect(name.length).toBeGreaterThan(2);
    expect(name.toLowerCase()).not.toContain('node-');
    expect(level.route.nodeNames).toContain(name);
  });

  const missionCases = LEVELS.flatMap((level) =>
    MISSIONS_CATALOG.map((mission) => [level.id, mission.id, level, mission] as const),
  );

  it.each(missionCases)('formats %s × %s accurately with zero Baltal/Zoji leaks off Himalayan Pass', (levelId, _mid, level, mission) => {
    const display = resolveMissionDisplayForLevel(mission, level);
    expect(display.title.length).toBeGreaterThan(3);
    expect(display.routeLabel).toContain('→');
    expect(display.routeLabel.toLowerCase()).not.toContain('node-');
    if (levelId === 'himalayan-pass') {
      expect(display.title).toBe(mission.title);
    } else {
      expect(display.title).toContain(level.name);
      expect(display.title).not.toMatch(/Baltal|Zoji/i);
      expect(display.subtitle).not.toMatch(/Baltal|Zoji/i);
      expect(display.routeLabel).not.toMatch(/Baltal|Zoji/i);
    }
  });
});

describe('Service Worker safe-checkpoint reload gating (§9)', () => {
  it('never shows false pending-update banner on first-ever SW install while driving', async () => {
    resetSwUpdateStateForTests();
    let safe = false;
    setSwSafeCheckpointPredicate(() => safe);
    let listener: (() => void) | null = null;
    let reloads = 0;
    const deferredSpy = vi.fn();
    const pendingEventSpy = vi.fn();
    window.addEventListener('dr-sw-update-pending', pendingEventSpy);

    const ok = await registerServiceWorkerWithAutoUpdate('sw.js', '.', {
      serviceWorker: {
        controller: null, // first install ever!
        register: async () => ({ update: async () => undefined }),
        addEventListener: (_t, l) => { listener = l; },
      },
      reload: () => { reloads++; },
      isSafeToReload: () => safe,
      onUpdateDeferred: deferredSpy,
      sessionGet: () => null,
      sessionSet: () => undefined,
      setIntervalFn: () => 0,
      now: () => 500_000,
    });
    expect(ok).toBe(true);

    listener!();
    expect(reloads).toBe(0);
    expect(isSwUpdatePending()).toBe(false);
    expect(deferredSpy).not.toHaveBeenCalled();
    expect(pendingEventSpy).not.toHaveBeenCalled();

    safe = true;
    expect(flushPendingSwReload()).toBe(false);
    expect(reloads).toBe(0);

    window.removeEventListener('dr-sw-update-pending', pendingEventSpy);
    resetSwUpdateStateForTests();
  });

  it('defers reload while actively driving and flushes once when returning to safe menu/pause checkpoint', async () => {
    resetSwUpdateStateForTests();
    let safe = false;
    setSwSafeCheckpointPredicate(() => safe);
    let listener: (() => void) | null = null;
    let reloads = 0;
    const deferredSpy = vi.fn();
    const pendingEventSpy = vi.fn();
    const store = new Map<string, string>();
    let clock = 500_000;

    window.addEventListener('dr-sw-update-pending', pendingEventSpy);

    const ok = await registerServiceWorkerWithAutoUpdate('sw.js', '.', {
      serviceWorker: {
        controller: {},
        register: async () => ({ update: async () => undefined }),
        addEventListener: (_t, l) => { listener = l; },
      },
      reload: () => { reloads++; },
      isSafeToReload: () => safe,
      onUpdateDeferred: deferredSpy,
      sessionGet: (k) => store.get(k) ?? null,
      sessionSet: (k, v) => { store.set(k, v); },
      setIntervalFn: () => 0,
      now: () => clock,
    });
    expect(ok).toBe(true);

    // Mid-drive controllerchange: MUST NOT reload!
    listener!();
    expect(reloads).toBe(0);
    expect(isSwUpdatePending()).toBe(true);
    expect(deferredSpy).toHaveBeenCalledTimes(1);
    expect(pendingEventSpy).toHaveBeenCalledTimes(1);
    expect(flushPendingSwReload()).toBe(false);
    expect(reloads).toBe(0);

    // Player pauses / returns to menu: safe checkpoint flushes exactly once.
    safe = true;
    expect(flushPendingSwReload()).toBe(true);
    expect(reloads).toBe(1);
    expect(isSwUpdatePending()).toBe(false);

    // Second flush is a no-op; reload guard window respected.
    expect(flushPendingSwReload()).toBe(false);
    clock += SW_RELOAD_MIN_INTERVAL_MS - 1000;
    listener!();
    expect(reloads).toBe(1);

    window.removeEventListener('dr-sw-update-pending', pendingEventSpy);
  });
});

describe('§25.2 Design System Token Contrast & UI Surface SSR Integrity', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('enforces WCAG AA contrast ratios across §25.2 palette tokens defined in src/ui/styles.css', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    const getVar = (name: string): string => {
      const m = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
      expect(m, `Missing CSS variable ${name}`).not.toBeNull();
      return m![1];
    };

    const bgBase = getVar('--dr-color-base');
    const bgRaised = getVar('--dr-color-surface-raised');
    const inkPrimary = getVar('--dr-color-text-primary');
    const inkSecondary = getVar('--dr-color-text-secondary');
    const inkDark = getVar('--dr-color-text-on-accent');
    const accent = getVar('--dr-color-accent');
    const accentHover = getVar('--dr-color-accent-strong');
    const success = getVar('--dr-color-success');
    const warning = getVar('--dr-color-warning');
    const danger = getVar('--dr-color-danger');
    const route = getVar('--dr-color-route');

    // Text tokens over dark surfaces >= 4.5:1 (WCAG AA normal text)
    expect(contrastRatio(inkPrimary, bgBase)).toBeGreaterThanOrEqual(12);
    expect(contrastRatio(inkPrimary, bgRaised)).toBeGreaterThanOrEqual(10);
    expect(contrastRatio(inkSecondary, bgBase)).toBeGreaterThanOrEqual(6);
    expect(contrastRatio(inkSecondary, bgRaised)).toBeGreaterThanOrEqual(5);
    // Dark ink over sandstone primary CTA button >= 7:1
    expect(contrastRatio(inkDark, accent)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(inkDark, accentHover)).toBeGreaterThanOrEqual(7);
    // Semantic indicator accents over raised surface >= 4.5:1
    expect(contrastRatio(success, bgRaised)).toBeGreaterThanOrEqual(6);
    expect(contrastRatio(warning, bgRaised)).toBeGreaterThanOrEqual(6);
    expect(contrastRatio(danger, bgRaised)).toBeGreaterThanOrEqual(5);
    expect(contrastRatio(route, bgRaised)).toBeGreaterThanOrEqual(7);
  });

  it('renders GameplayHud across profiles, hides DOORS on trucks, shows DOORS on buses, and renders warning banner', () => {
    const noop = () => undefined;
    const baseProps: GameplayHudProps = {
      snapshot: makeMockSnapshot(),
      activeMission: MISSIONS_CATALOG[0],
      activeLevel: LEVELS[0],
      vehicleSpec: TRUCK_6X4,
      nextStopName: 'Gompa Summit Village',
      nextStopDistanceM: 3200,
      altitudeM: 2940,
      gradientPct: 8.4,
      hudHidden: false,
      devInspectorOpen: false,
      audioMuted: false,
      accessibility: DEFAULT_ACCESSIBILITY_SETTINGS,
      actionFeedback: { id: 1, message: 'Stop before shifting into reverse', severity: 'warn' },
      swUpdatePending: false,
      onCycleCamera: noop,
      onToggleHudHidden: noop,
      onToggleDevInspector: noop,
      onOpenGarage: noop,
      onOpenSettings: noop,
      onOpenMenu: noop,
      onToggleAudioMute: noop,
      onToggleLowRange: noop,
      onToggleDiffLock: noop,
      onToggleAwd: noop,
      onToggleRetarder: noop,
      onToggleHandbrake: noop,
      onToggleHeadlights: noop,
      onToggleWipers: noop,
      onToggleDoors: noop,
      onToggleDriveHand: noop,
    };

    saveHudPreferences({ ...DEFAULT_HUD_PREFERENCES, profile: 'standard', speedUnit: 'mph' });
    const truckMarkup = renderToStaticMarkup(React.createElement(GameplayHud, baseProps));
    expect(truckMarkup).toContain('mph');
    expect(truckMarkup).toContain('Stop before shifting into reverse');
    expect(truckMarkup).not.toContain('data-testid="pill-doors"');
    expect(truckMarkup).not.toContain(' °C');

    saveHudPreferences({ ...DEFAULT_HUD_PREFERENCES, profile: 'detailed', speedUnit: 'kmh' });
    // Rebind bus doors G -> KeyO and confirm GameplayHud reflects live keybindings!
    const rebound = applyKeyRebind(createDefaultKeyBindings(), 'toggle_doors', 'KeyO', { slot: 0 }).bindings;
    saveKeyBindings(rebound);
    const busMarkup = renderToStaticMarkup(
      React.createElement(GameplayHud, {
        ...baseProps,
        snapshot: makeMockSnapshot({ vehicleId: BUS_HERO.id, category: 'bus', speedKmh: 0 }),
        vehicleSpec: BUS_HERO,
        actionFeedback: null,
        swUpdatePending: true,
      }),
    );
    expect(busMarkup).toContain('km/h');
    expect(busMarkup).toContain('data-testid="pill-doors"');
    expect(busMarkup).toContain('Toggle bus doors (O)');
    expect(busMarkup).toContain('data-testid="hud-update-pending"');
    expect(busMarkup).toContain('88%');
    window.localStorage.clear();
  });

  it('renders ExpeditionBoot across all boot stages and error screen cleanly', () => {
    for (const stage of ['journal', 'renderer', 'physics', 'route'] as const) {
      const html = renderToStaticMarkup(React.createElement(ExpeditionBoot, { stage, error: null }));
      expect(html).toContain('DEADLY ROADS');
      expect(html).toContain('data-testid="loading-screen"');
    }
    const errHtml = renderToStaticMarkup(
      React.createElement(ExpeditionBoot, { stage: 'renderer', error: 'WebGL unavailable' }),
    );
    expect(errHtml).toContain('data-testid="init-error-screen"');
    expect(errHtml).toContain('WebGL unavailable');
  });

  it('renders split-rail GarageModal and tabbed SettingsModal cleanly', () => {
    const noop = () => undefined;
    const saveGame = createDefaultSaveGame();
    const garageHtml = renderToStaticMarkup(
      React.createElement(GarageModal, {
        isOpen: true,
        saveGame,
        vehicles: VEHICLES_CATALOG,
        economy: ECONOMY_CONFIG,
        onSelectVehicle: noop,
        onUpdateCustomization: noop,
        onRepairComponent: noop,
        onRepairAll: noop,
        onRefuel: noop,
        onInstallUpgrade: noop,
        onClose: noop,
      }),
    );
    expect(garageHtml).toContain('data-testid="garage-modal"');
    expect(garageHtml).toContain('data-testid="fleet-search"');
    expect(garageHtml).toContain('LIVE 3D TURNTABLE');

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsModal, {
        isOpen: true,
        activePreset: 'High',
        mobileFpsMode: 60,
        weather: 'clear',
        timeOfDayHours: 10.5,
        accessibility: DEFAULT_ACCESSIBILITY_SETTINGS,
        audioMuted: false,
        audioVolume: 0.75,
        forceTouchControls: false,
        canInstallPwa: false,
        onChangePreset: noop,
        onChangeMobileFps: noop,
        onChangeWeather: noop,
        onChangeTimeOfDay: noop,
        onChangeAccessibility: noop,
        onToggleAudioMute: noop,
        onChangeAudioVolume: noop,
        onToggleForceTouchControls: noop,
        onSaveNow: noop,
        onResetSave: noop,
        onInstallPwa: noop,
        onClose: noop,
      }),
    );
    expect(settingsHtml).toContain('data-testid="settings-modal"');
    expect(settingsHtml).toContain('Controls &amp; Remap');
  });

  it('SettingsModal hides Replace Binding on forbidden keys (F9/Tab), supports Unbind, cancels cleanly on Esc, and restores focus', () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    const container = document.createElement('div');
    const triggerBtn = document.createElement('button');
    triggerBtn.textContent = 'Open Settings';
    document.body.append(triggerBtn, container);
    triggerBtn.focus();

    const onClose = vi.fn();
    const windowEscSpy = vi.fn();
    const onWinEsc = (ev: KeyboardEvent) => {
      if (ev.code === 'Escape') windowEscSpy();
    };
    window.addEventListener('keydown', onWinEsc);

    const noop = () => undefined;
    const baseProps = {
      activePreset: 'High' as const,
      mobileFpsMode: 60 as const,
      weather: 'clear' as const,
      timeOfDayHours: 10.5,
      accessibility: DEFAULT_ACCESSIBILITY_SETTINGS,
      audioMuted: false,
      audioVolume: 0.75,
      forceTouchControls: false,
      canInstallPwa: false,
      onChangePreset: noop,
      onChangeMobileFps: noop,
      onChangeWeather: noop,
      onChangeTimeOfDay: noop,
      onChangeAccessibility: noop,
      onToggleAudioMute: noop,
      onChangeAudioVolume: noop,
      onToggleForceTouchControls: noop,
      onSaveNow: noop,
      onResetSave: noop,
      onInstallPwa: noop,
      onClose,
    };

    const root = createRoot(container);
    act(() => {
      root.render(React.createElement(SettingsModal, { ...baseProps, isOpen: true }));
    });

    // Switch to Controls & Remap tab.
    act(() => {
      (container.querySelector('[data-testid="settings-tab-controls"]') as HTMLButtonElement).click();
    });

    // Start listening on Air Horn, press forbidden key F9 -> MUST NOT show Replace Binding button!
    act(() => {
      (container.querySelector('[data-testid="remap-horn"]') as HTMLButtonElement).click();
    });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F9', bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('[data-testid="rebind-conflict-banner"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rebind-conflict-swap"]')).toBeNull();

    // Start listening on Air Horn, press Escape -> cancels listen WITHOUT leaking Escape to window!
    act(() => {
      (container.querySelector('[data-testid="remap-horn"]') as HTMLButtonElement).click();
    });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(windowEscSpy).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    // Unbind Air Horn -> button shows 'Unbound'.
    act(() => {
      (container.querySelector('[data-testid="unbind-horn"]') as HTMLButtonElement).click();
    });
    expect((container.querySelector('[data-testid="remap-horn"]') as HTMLButtonElement).textContent).toBe('Unbound');

    // Closing SettingsModal restores focus back to triggerBtn.
    act(() => {
      root.render(React.createElement(SettingsModal, { ...baseProps, isOpen: false }));
    });
    expect(document.activeElement).toBe(triggerBtn);

    act(() => {
      root.unmount();
    });
    window.removeEventListener('keydown', onWinEsc);
    triggerBtn.remove();
    container.remove();
  });

  it('MainMenu renders READY status pills for uncompleted contracts, preserves actual ratings once completed, and marks desktop keyboard footer hints for coarse/mobile hiding', () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const noop = () => undefined;
    const freshSave = createDefaultSaveGame();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        React.createElement(MainMenu, {
          saveGame: freshSave,
          vehicles: VEHICLES_CATALOG,
          missions: MISSIONS_CATALOG,
          activeLevelId: 'himalayan-pass',
          onSelectLevel: noop,
          onContinue: noop,
          onStartMission: noop,
          onOpenGarage: noop,
          onOpenSettings: noop,
        }),
      );
    });

    const cargoPill = container.querySelector('[data-testid="rating-cargo"]') as HTMLElement;
    const busPill = container.querySelector('[data-testid="rating-passenger"]') as HTMLElement;
    expect(cargoPill?.textContent?.trim()).toBe('READY');
    expect(busPill?.textContent?.trim()).toBe('READY');
    expect(cargoPill?.className).toContain('dr-rating-pill-status');
    expect(busPill?.className).toContain('dr-rating-pill-status');

    // Footer separates desktop keyboard hints from IndexedDB save marker.
    const kbdHints = container.querySelectorAll('.dr-menu-footer-kbd');
    const saveNote = container.querySelector('.dr-menu-footer-save');
    expect(kbdHints.length).toBe(2);
    expect(saveNote?.textContent).toContain('Local IndexedDB save');

    // Contracts tab also shows READY for uncompleted contracts (never bare dash).
    act(() => {
      (container.querySelector('[data-testid="menu-tab-contracts"]') as HTMLButtonElement).click();
    });
    const cargoContractRow = container.querySelector('[data-testid="contract-mission-baltal-supply-run"]') as HTMLElement;
    expect(cargoContractRow?.textContent).toContain('READY');
    expect(cargoContractRow?.textContent).not.toContain('—');

    // Once completed with real ratings, preserve actual ratings (S/A/B/C) and drop status pill class.
    const ratedSave = {
      ...freshSave,
      completedMissionIds: ['mission-baltal-supply-run', 'mission-zoji-ridge-express', 'mission-himalayan-free-roam'],
      bestMissionRatings: {
        'mission-baltal-supply-run': 'S' as const,
        'mission-zoji-ridge-express': 'A' as const,
      },
    };
    act(() => {
      root.render(
        React.createElement(MainMenu, {
          saveGame: ratedSave,
          vehicles: VEHICLES_CATALOG,
          missions: MISSIONS_CATALOG,
          activeLevelId: 'himalayan-pass',
          onSelectLevel: noop,
          onContinue: noop,
          onStartMission: noop,
          onOpenGarage: noop,
          onOpenSettings: noop,
        }),
      );
    });

    // Still on Contracts tab: rated contracts show S/A, completed unrated Free Roam shows CLEARED.
    expect(
      container.querySelector('[data-testid="contract-mission-baltal-supply-run"] .dr-rating-pill')?.textContent?.trim(),
    ).toBe('S');
    expect(
      container.querySelector('[data-testid="contract-mission-himalayan-free-roam"] .dr-rating-pill')?.textContent?.trim(),
    ).toBe('CLEARED');

    // Switch back to Expeditions & Routes tab: Cargo/Bus show S/A without status-pill fallback class.
    act(() => {
      (container.querySelector('[data-testid="menu-tab-drive"]') as HTMLButtonElement).click();
    });
    const ratedCargo = container.querySelector('[data-testid="rating-cargo"]') as HTMLElement;
    const ratedBus = container.querySelector('[data-testid="rating-passenger"]') as HTMLElement;
    expect(ratedCargo?.textContent?.trim()).toBe('S');
    expect(ratedCargo?.className).toContain('rating-S');
    expect(ratedCargo?.className).not.toContain('dr-rating-pill-status');
    expect(ratedBus?.textContent?.trim()).toBe('A');
    expect(ratedBus?.className).toContain('rating-A');

    // Verify CSS hides .dr-menu-footer-kbd on coarse/mobile and keeps .dr-cliff-header single-line.
    const css = readFileSync('src/ui/styles.css', 'utf8');
    expect(css).toMatch(/@media\s*\(pointer:\s*coarse\),\s*\(max-width:\s*900px\)\s*\{[^}]*\.dr-menu-footer-kbd\s*\{\s*display:\s*none;/);
    expect(css).toMatch(/\.dr-cliff-header\s*\{[^}]*white-space:\s*nowrap;/);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
