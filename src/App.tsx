import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StartupIntro } from './ui/StartupIntro.tsx';
import { slotSwitchAddress, switchToSlot } from './storage/saveSlots.ts';
import type { BootStage } from './game/bootStages.ts';
import type { MenuGamepadAction, TouchInputState } from './engine/InputManager.ts';
import { loadKeyBindings, type KeyBindingMap } from './engine/InputActionRegistry.ts';
import {
  flushPendingSwReload,
  isSwUpdatePending,
  setSwBeforeReload,
  setSwSafeCheckpointPredicate,
} from './pwa/registerServiceWorker.ts';
import { ExpeditionBoot } from './ui/ExpeditionBoot.tsx';
import { MISSIONS_CATALOG } from './missions/MissionManager.ts';
import { RECOVERY_DIALOG_ENABLED } from './game/featureFlags.ts';
import {
  clearPendingTravel,
  isRegionComplete,
  shouldRearmRegionPrompt,
  travelToRegion,
  type TravelResult,
} from './game/regionTransition.ts';
import type { LevelSpec } from './schemas/index.ts';
import { getLevelById, getNextExtremeMap, selectLevelAndReload } from './world/LevelCatalog.ts';
import { loadHudPreferences } from './ui/hudPreferences.ts';
import { detectTouchDevice } from './ui/MobileTouchControls.tsx';
import {
  ECONOMY_CONFIG,
  FLEET_VEHICLES,
  GameController,
  VEHICLES_CATALOG,
  getVehicleSpecById,
  type UIStateSnapshot,
} from './game/GameController.ts';
import {
  playUiSound,
  setUiAudioMuted,
  setUiAudioVolume,
  unlockUiAudio,
} from './audio/index.ts';
import {
  DevInspectorDrawer,
  GameplayHud,
  GarageModal,
  MainMenu,
  MobileTouchControls,
  PhotoMode,
  RecoveryModal,
  RegionTravelDialog,
  SettingsModal,
  TouchLayoutEditorModal,
  TutorialModal,
  WorldMapModal,
  useAppLanguage,
  type WorldMapWaypoint,
} from './ui/index.ts';
import { telltaleInput } from './ui/DrivingCluster.tsx';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<GameController | null>(null);
  const [uiState, setUiState] = useState<UIStateSnapshot | null>(null);

  const [bootStage, setBootStage] = useState<BootStage>('journal');
  const [bootError, setBootError] = useState<string | null>(null);

  const [garageOpen, setGarageOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [worldMapOpen, setWorldMapOpen] = useState(false);
  const [touchEditorOpen, setTouchEditorOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [customWaypoint, setCustomWaypoint] = useState<WorldMapWaypoint | null>(null);
  const [language, setLanguage] = useAppLanguage();
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [regionTravel, setRegionTravel] = useState<{
    destination: LevelSpec;
    completed: boolean;
  } | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [forceTouchControls, setForceTouchControls] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(detectTouchDevice);
  const [keyBindings, setKeyBindings] = useState<KeyBindingMap>(loadKeyBindings);
  const [swUpdatePending, setSwUpdatePending] = useState<boolean>(isSwUpdatePending);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [, setInitProgress] = useState<{ stage: string; fraction: number }>({
    stage: 'Starting engine',
    fraction: 0,
  });
  const [colorblindSafe, setColorblindSafe] = useState<boolean>(
    () => window.localStorage.getItem('dr-colorblind-safe') === '1',
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(
    () => window.localStorage.getItem('dr-reduced-motion') === '1',
  );

  // Track safe SW reload checkpoint via ref so SW update never interrupts mid-drive (§9).
  const isSafeCheckpointRef = useRef(true);
  isSafeCheckpointRef.current = !uiState || uiState.inMenu || uiState.paused;

  useEffect(() => {
    setSwSafeCheckpointPredicate(() => isSafeCheckpointRef.current);
    const onSwPending = () => setSwUpdatePending(true);
    window.addEventListener('dr-sw-update-pending', onSwPending);
    return () => window.removeEventListener('dr-sw-update-pending', onSwPending);
  }, []);

  useEffect(() => {
    setIsTouchDevice(detectTouchDevice());
    const syncKeys = () => setKeyBindings(loadKeyBindings());
    const onUserGesture = () => {
      unlockUiAudio();
    };
    window.addEventListener('dr-keybindings-changed', syncKeys);
    window.addEventListener('pointerdown', onUserGesture, { once: true, passive: true });
    window.addEventListener('keydown', onUserGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('dr-keybindings-changed', syncKeys);
      window.removeEventListener('pointerdown', onUserGesture);
      window.removeEventListener('keydown', onUserGesture);
    };
  }, []);

  useEffect(() => {
    if (!uiState) return;
    setUiAudioMuted(uiState.audioMuted);
    setUiAudioVolume(Math.max(0, Math.min(1, uiState.audioVolume * 0.85)));
  }, [uiState?.audioMuted, uiState?.audioVolume]);

  // Flush deferred service-worker update cleanly when entering menu/pause after saving.
  useEffect(() => {
    if (swUpdatePending && uiState && (uiState.inMenu || uiState.paused)) {
      controllerRef.current?.persistSaveNow().then(
        () => {
          if (!flushPendingSwReload()) setSwUpdatePending(false);
        },
        // Not saved: keep the update pending rather than reload over progress.
        (error: unknown) => console.error('Update postponed: save failed', error),
      );
    }
  }, [swUpdatePending, uiState?.inMenu, uiState?.paused]);

  useEffect(() => {
    const onBeforeInstall = (ev: Event) => {
      ev.preventDefault();
      setInstallPrompt(ev as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    const ctrl = new GameController(
      canvas,
      (nextState) => {
        if (active) setUiState(nextState);
      },
      (stage, fraction) => setInitProgress({ stage, fraction }),
    );
    ctrl.setBrakePriority(loadHudPreferences().brakePriority);
    controllerRef.current = ctrl;
    queueMicrotask(() => {
      if (!active) return;
      void ctrl
        .init((stage) => {
          if (active) setBootStage(stage);
        })
        // A version accepted in another tab reloads this one: save first.
        .then(() => { if (active) setSwBeforeReload(() => ctrl.persistSaveNow()); })
        .catch((error: unknown) => {
          if (!active) return;
          setBootError(error instanceof Error ? error.message : String(error));
        });
    });

    return () => {
      active = false;
      setSwBeforeReload(null);
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Enforce strict modal input isolation (§24.6 / §24.8): modals never leak inputs to vehicle.
  useEffect(() => {
    controllerRef.current?.setModalInputLock(
      garageOpen ||
        settingsOpen ||
        worldMapOpen ||
        touchEditorOpen ||
        tutorialOpen ||
        recoveryOpen ||
        regionTravel !== null ||
        Boolean(
          RECOVERY_DIALOG_ENABLED &&
            !uiState?.inMenu &&
            uiState?.recoveryStatus.immobilized,
        ),
    );
  }, [
    garageOpen,
    settingsOpen,
    worldMapOpen,
    touchEditorOpen,
    tutorialOpen,
    recoveryOpen,
    regionTravel,
    uiState?.inMenu,
    uiState?.recoveryStatus.immobilized,
  ]);

  const inMenuRef = useRef(true);
  inMenuRef.current = uiState?.inMenu ?? true;

  // After travel the player already confirmed: start driving instead of showing the menu.
  const autoStartConsumedRef = useRef(false);
  useEffect(() => {
    if (!uiState?.initialized || !uiState.inMenu || autoStartConsumedRef.current) return;
    clearPendingTravel();
    let shouldStart = false;
    try {
      if (window.sessionStorage.getItem('dr-autostart-next') === '1') {
        window.sessionStorage.removeItem('dr-autostart-next');
        shouldStart = true;
      }
    } catch {
      // Ignore restricted storage.
    }
    if (shouldStart) {
      autoStartConsumedRef.current = true;
      controllerRef.current?.continueJourney();
    }
  }, [uiState?.initialized, uiState?.inMenu]);

  // Region completed: pause and ask. Travel only ever starts from the dialog.
  const travellingRef = useRef(false);
  const regionPromptedRef = useRef(false);
  const openRegionTravel = useCallback((destination: LevelSpec, completed: boolean) => {
    if (!inMenuRef.current) controllerRef.current?.setPaused(true);
    setRegionTravel({ destination, completed });
  }, []);

  const closeRegionTravel = useCallback(() => {
    if (travellingRef.current) return;
    setRegionTravel(null);
    if (!inMenuRef.current) controllerRef.current?.setPaused(false);
  }, []);

  const confirmRegionTravel = useCallback(async (): Promise<TravelResult> => {
    const ctrl = controllerRef.current;
    if (!ctrl || !uiState || !regionTravel || travellingRef.current) return 'save-failed';
    travellingRef.current = true;
    const result = await travelToRegion({
      from: uiState.activeLevel.id,
      to: regionTravel.destination.id,
      save: () => ctrl.persistSaveNow(),
      navigate: selectLevelAndReload,
    });
    if (result === 'save-failed') travellingRef.current = false;
    return result;
  }, [uiState, regionTravel]);

  useEffect(() => {
    if (!uiState?.initialized || uiState.inMenu) return;
    const mission = uiState.debugSnapshot.missionState;
    const { activeLevel, nextStopName, nextStopDistanceM } = uiState;
    if (!isRegionComplete(mission, activeLevel, nextStopName, nextStopDistanceM)) {
      if (shouldRearmRegionPrompt(mission, nextStopDistanceM)) regionPromptedRef.current = false;
      return;
    }
    const busy =
      garageOpen ||
      settingsOpen ||
      worldMapOpen ||
      touchEditorOpen ||
      tutorialOpen ||
      recoveryOpen ||
      uiState.photoMode ||
      uiState.recoveryStatus.immobilized;
    if (regionPromptedRef.current || busy) return;
    regionPromptedRef.current = true;
    openRegionTravel(getNextExtremeMap(activeLevel.id), true);
  }, [
    uiState,
    garageOpen,
    settingsOpen,
    worldMapOpen,
    touchEditorOpen,
    tutorialOpen,
    recoveryOpen,
    openRegionTravel,
  ]);

  const openGarage = useCallback(() => {
    const ctrl = controllerRef.current;
    if (!inMenuRef.current) ctrl?.setPaused(true);
    ctrl?.setShowroomMode(true);
    setGarageOpen(true);
  }, []);

  const closeGarage = useCallback(() => {
    const ctrl = controllerRef.current;
    setGarageOpen(false);
    ctrl?.setShowroomMode(false);
    ctrl?.endPreview();
    if (!inMenuRef.current) ctrl?.setPaused(false);
  }, []);

  const openSettings = useCallback(() => {
    if (!inMenuRef.current) controllerRef.current?.setPaused(true);
    setSettingsOpen(true);
  }, []);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    if (!inMenuRef.current) controllerRef.current?.setPaused(false);
  }, []);

  const openWorldMap = useCallback(() => {
    if (!inMenuRef.current) controllerRef.current?.setPaused(true);
    setWorldMapOpen(true);
  }, []);

  const closeWorldMap = useCallback(() => {
    setWorldMapOpen(false);
    if (!inMenuRef.current && !settingsOpen && !garageOpen) {
      controllerRef.current?.setPaused(false);
    }
  }, [settingsOpen, garageOpen]);

  const openTouchEditor = useCallback(() => {
    if (!inMenuRef.current) controllerRef.current?.setPaused(true);
    setTouchEditorOpen(true);
  }, []);

  const closeTouchEditor = useCallback(() => {
    setTouchEditorOpen(false);
    if (!inMenuRef.current && !settingsOpen && !garageOpen) {
      controllerRef.current?.setPaused(false);
    }
  }, [settingsOpen, garageOpen]);

  const openTutorial = useCallback(() => {
    if (!inMenuRef.current) controllerRef.current?.setPaused(true);
    setTutorialOpen(true);
  }, []);

  const closeTutorial = useCallback(() => {
    setTutorialOpen(false);
    if (!inMenuRef.current && !settingsOpen && !garageOpen) {
      controllerRef.current?.setPaused(false);
    }
  }, [settingsOpen, garageOpen]);

  const driveVehicle = useCallback((vehicleId: string) => {
    const ctrl = controllerRef.current;
    ctrl?.selectVehicle(vehicleId);
    setGarageOpen(false);
    ctrl?.setShowroomMode(false);
    if (inMenuRef.current) {
      ctrl?.continueJourney();
    } else {
      ctrl?.setPaused(false);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      // The region dialog owns the keyboard while it is open (it handles Escape).
      if (ev.repeat || regionTravel) return;
      const target = ev.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      const hasSystemMod = ev.ctrlKey || ev.metaKey || ev.altKey;
      const photoCodes = keyBindings.photo_mode ?? ['KeyP'];
      const hudCodes = keyBindings.toggle_hud ?? ['KeyH'];
      const keyMBoundElsewhere = Object.values(keyBindings).some((codes) =>
        codes.includes('KeyM'),
      );

      if (ev.code === 'F9') {
        ev.preventDefault();
        setInspectorOpen((v) => !v);
      } else if (
        !hasSystemMod &&
        ev.code === 'KeyM' &&
        !keyMBoundElsewhere &&
        !typing &&
        uiState?.initialized &&
        !garageOpen &&
        !settingsOpen &&
        !touchEditorOpen &&
        !tutorialOpen
      ) {
        ev.preventDefault();
        if (worldMapOpen) {
          playUiSound('back');
          closeWorldMap();
        } else {
          playUiSound('click');
          openWorldMap();
        }
      } else if (
        !hasSystemMod &&
        photoCodes.includes(ev.code) &&
        !typing &&
        uiState?.initialized &&
        !garageOpen &&
        !settingsOpen &&
        !worldMapOpen &&
        !touchEditorOpen &&
        !tutorialOpen
      ) {
        ev.preventDefault();
        controllerRef.current?.setPhotoMode(!uiState.photoMode);
      } else if (
        !hasSystemMod &&
        ev.shiftKey &&
        ev.code === 'KeyW' &&
        !typing &&
        uiState?.initialized &&
        !uiState.inMenu &&
        !garageOpen &&
        !settingsOpen &&
        !worldMapOpen &&
        !touchEditorOpen &&
        !tutorialOpen
      ) {
        ev.preventDefault();
        controllerRef.current?.toggleQuickWinch();
      } else if (
        !hasSystemMod &&
        ev.shiftKey &&
        hudCodes.includes(ev.code) &&
        !typing &&
        !garageOpen &&
        !settingsOpen &&
        !worldMapOpen &&
        !touchEditorOpen &&
        !tutorialOpen
      ) {
        ev.preventDefault();
        setHudHidden((v) => !v);
      } else if (
        !hasSystemMod &&
        !ev.shiftKey &&
        ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].includes(ev.code) &&
        !Object.values(keyBindings).some((codes) => codes.includes(ev.code)) &&
        !typing &&
        uiState?.initialized &&
        !uiState.inMenu &&
        !uiState.photoMode &&
        !garageOpen &&
        !settingsOpen &&
        !worldMapOpen &&
        !touchEditorOpen &&
        !tutorialOpen &&
        !recoveryOpen
      ) {
        ev.preventDefault();
        const modeMap: Record<string, 'chase' | 'cab' | 'hood' | 'orbit' | 'wheel' | 'passenger'> = {
          Digit1: 'chase',
          Digit2: 'cab',
          Digit3: 'hood',
          Digit4: 'orbit',
          Digit5: 'wheel',
          Digit6: 'passenger',
        };
        const targetMode = modeMap[ev.code];
        if (targetMode) controllerRef.current?.setCameraMode(targetMode);
      } else if (
        !hasSystemMod &&
        ev.code === 'KeyR' &&
        RECOVERY_DIALOG_ENABLED &&
        !typing &&
        uiState &&
        !uiState.inMenu
      ) {
        setRecoveryOpen(true);
      } else if (ev.code === 'Escape') {
        if (uiState?.photoMode) {
          controllerRef.current?.setPhotoMode(false);
        } else if (touchEditorOpen) {
          closeTouchEditor();
        } else if (tutorialOpen) {
          closeTutorial();
        } else if (worldMapOpen) {
          closeWorldMap();
        } else if (garageOpen) {
          closeGarage();
        } else if (settingsOpen) {
          closeSettings();
        } else if (recoveryOpen && !uiState?.recoveryStatus.immobilized) {
          setRecoveryOpen(false);
        } else if (uiState && !uiState.inMenu) {
          controllerRef.current?.openMenu();
        } else if (uiState && uiState.inMenu) {
          controllerRef.current?.continueJourney();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    garageOpen,
    settingsOpen,
    worldMapOpen,
    touchEditorOpen,
    tutorialOpen,
    recoveryOpen,
    regionTravel,
    uiState,
    keyBindings,
    closeGarage,
    closeSettings,
    openWorldMap,
    closeWorldMap,
    closeTouchEditor,
    closeTutorial,
  ]);

  // Gamepad menu/modal navigation & unpause handler (§24.7): prevents Start button pause trap.
  useEffect(() => {
    const onGamepadMenu = (ev: Event) => {
      const action = (ev as CustomEvent<MenuGamepadAction>).detail;
      if (action === 'resume' || action === 'back') {
        if (regionTravel) {
          closeRegionTravel();
        } else if (uiState?.photoMode) {
          controllerRef.current?.setPhotoMode(false);
        } else if (touchEditorOpen) {
          closeTouchEditor();
        } else if (tutorialOpen) {
          closeTutorial();
        } else if (worldMapOpen) {
          closeWorldMap();
        } else if (garageOpen) {
          closeGarage();
        } else if (settingsOpen) {
          closeSettings();
        } else if (recoveryOpen && !uiState?.recoveryStatus.immobilized) {
          setRecoveryOpen(false);
        } else if (action === 'resume' && uiState?.inMenu) {
          controllerRef.current?.continueJourney();
        }
        return;
      }
      if (action === 'confirm') {
        const active = document.activeElement as HTMLElement | null;
        if (active && active !== document.body && typeof active.click === 'function') {
          active.click();
        }
        return;
      }
      if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
        const scope =
          document.querySelector('[role="dialog"]') ?? document.body;
        const focusables = Array.from(
          scope.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled])',
          ),
        ).filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
        if (focusables.length === 0) return;
        const idx = focusables.indexOf(document.activeElement as HTMLElement);
        const delta = action === 'down' || action === 'right' ? 1 : -1;
        const nextIdx =
          idx < 0 ? 0 : (idx + delta + focusables.length) % focusables.length;
        focusables[nextIdx]?.focus();
      }
    };
    window.addEventListener('dr-gamepad-menu-action', onGamepadMenu);
    return () => window.removeEventListener('dr-gamepad-menu-action', onGamepadMenu);
  }, [
    garageOpen,
    settingsOpen,
    worldMapOpen,
    touchEditorOpen,
    tutorialOpen,
    recoveryOpen,
    regionTravel,
    uiState,
    closeGarage,
    closeSettings,
    closeWorldMap,
    closeTouchEditor,
    closeTutorial,
    closeRegionTravel,
  ]);

  // Stable callbacks prevent GameplayHud / MobileTouchControls prop churn on 8 Hz telemetry updates.
  const handleTouchInput = useCallback((t: TouchInputState) => {
    controllerRef.current?.setTouchInput(t);
  }, []);
  const handleCycleCamera = useCallback(() => controllerRef.current?.cycleCameraMode(), []);
  const handleToggleHudHidden = useCallback(() => setHudHidden((v) => !v), []);
  const handleToggleDevInspector = useCallback(() => setInspectorOpen((v) => !v), []);
  const handleOpenPhotoMode = useCallback(() => controllerRef.current?.setPhotoMode(true), []);
  const handleCycleGraphicsPreset = useCallback(() => controllerRef.current?.cycleGraphicsPreset(), []);
  const handleOpenMenu = useCallback(() => controllerRef.current?.openMenu(), []);
  const handleOpenRecovery = useCallback(() => setRecoveryOpen(true), []);
  const handleHudNavigation = useCallback((open: boolean) => controllerRef.current?.setHudNavigation(open), []);
  const handleToggleAudioMute = useCallback(() => controllerRef.current?.toggleAudioMute(), []);
  const handleToggleLowRange = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_low_range'), []);
  const handleToggleDiffLock = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_diff_lock'), []);
  const handleToggleAwd = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_awd'), []);
  const handleToggleRetarder = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_retarder'), []);
  const handleToggleHandbrake = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_handbrake'), []);
  const handleToggleQuickWinch = useCallback(() => controllerRef.current?.toggleQuickWinch(), []);
  const handleToggleHeadlights = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_headlights'), []);
  const handleToggleWipers = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_wipers'), []);
  const handleToggleDoors = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_doors'), []);
  const handleToggleDriveHand = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_drive_hand'), []);
  const handleSignalLeft = useCallback(() => controllerRef.current?.triggerDiscreteAction('signal_left'), []);
  const handleSignalRight = useCallback(() => controllerRef.current?.triggerDiscreteAction('signal_right'), []);
  const handleToggleHazards = useCallback(() => controllerRef.current?.triggerDiscreteAction('toggle_hazards'), []);
  const handleGearUp = useCallback(() => controllerRef.current?.triggerDiscreteAction('gear_up'), []);
  const handleGearDown = useCallback(() => controllerRef.current?.triggerDiscreteAction('gear_down'), []);
  const handleRecenterTilt = useCallback(() => controllerRef.current?.recenterTilt(), []);
  const handleBrakePriority = useCallback((en: boolean) => controllerRef.current?.setBrakePriority(en), []);
  const handleRestartActiveMission = useCallback(() => {
    const id = uiState?.activeMission.id;
    if (id) controllerRef.current?.startMission(id);
  }, [uiState?.activeMission.id]);

  const activeLevelId = uiState?.activeLevel.id;
  const handleOpenRegionTravel = useCallback(
    () => openRegionTravel(getNextExtremeMap(activeLevelId), true),
    [activeLevelId, openRegionTravel],
  );

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }, [installPrompt]);

  const ctrl = controllerRef.current;
  const touchControlsActive = forceTouchControls || isTouchDevice;
  const rootUiScaleStyle = {
    position: 'fixed' as const,
    inset: 0,
    overflow: 'hidden' as const,
    background: '#101719',
    '--dr-ui-scale': String(uiState?.saveGame.accessibility.uiScale ?? 1),
  } as React.CSSProperties;

  return (
    <div
      className={`${colorblindSafe ? 'dr-colorblind-safe' : ''} ${reducedMotion ? 'dr-reduced-motion' : ''}`}
      style={rootUiScaleStyle}
    >
      <canvas
        ref={canvasRef}
        id="deadly-roads-canvas"
        data-testid="game-canvas"
        style={{
          position: 'fixed',
          inset: 0,
          width: '100dvw',
          height: '100dvh',
          display: 'block',
          outline: 'none',
        }}
      />

      <StartupIntro />
      {(!uiState?.initialized || bootError !== null) && (
        <ExpeditionBoot stage={bootStage} error={bootError} />
      )}

      {uiState && uiState.initialized && bootError === null && (
        <>
          {!uiState.inMenu && !uiState.photoMode && (
            <>
              <GameplayHud
                  onHudNavigationChange={handleHudNavigation}
                snapshot={uiState.debugSnapshot}
                activeMission={uiState.activeMission}
                activeLevel={uiState.activeLevel}
                vehicleSpec={uiState.activeVehicle}
                nextStopName={uiState.nextStopName}
                nextStopDistanceM={uiState.nextStopDistanceM}
                altitudeM={uiState.altitudeM}
                gradientPct={uiState.gradientPct}
                hudHidden={hudHidden}
                devInspectorOpen={inspectorOpen}
                audioMuted={uiState.audioMuted}
                accessibility={uiState.saveGame.accessibility}
                actionFeedback={uiState.actionFeedback}
                tacticalStatus={uiState.tacticalStatus}
                activeDisaster={garageOpen ? null : (uiState.activeDisaster ?? null)}
                onToggleQuickWinch={handleToggleQuickWinch}
                swUpdatePending={swUpdatePending}
                touchControlsActive={touchControlsActive}
                onCycleCamera={handleCycleCamera}
                onToggleHudHidden={handleToggleHudHidden}
                onToggleDevInspector={handleToggleDevInspector}
                onOpenGarage={openGarage}
                minimap={uiState.minimap}
                onOpenWorldMap={openWorldMap}
                onOpenRegionTravel={handleOpenRegionTravel}
                onOpenPhotoMode={handleOpenPhotoMode}
                graphicsPreset={uiState.saveGame.selectedPreset}
                onCycleGraphicsPreset={handleCycleGraphicsPreset}
                gamepadConnected={uiState.gamepadConnected}
                language={language}
                onOpenSettings={openSettings}
                onOpenMenu={handleOpenMenu}
                onOpenRecovery={RECOVERY_DIALOG_ENABLED ? handleOpenRecovery : undefined}
                onToggleAudioMute={handleToggleAudioMute}
                onToggleLowRange={handleToggleLowRange}
                onToggleDiffLock={handleToggleDiffLock}
                onToggleAwd={handleToggleAwd}
                onToggleRetarder={handleToggleRetarder}
                onToggleHandbrake={handleToggleHandbrake}
                onToggleHeadlights={handleToggleHeadlights}
                onToggleWipers={handleToggleWipers}
                onToggleDoors={handleToggleDoors}
                onToggleDriveHand={handleToggleDriveHand}
                onSignalLeft={handleSignalLeft}
                onSignalRight={handleSignalRight}
                onToggleHazards={handleToggleHazards}
                onGearUp={handleGearUp}
                onGearDown={handleGearDown}
                onDismissMissionToMenu={handleOpenMenu}
                onRestartMission={handleRestartActiveMission}
              />

              {!hudHidden && (
                <MobileTouchControls
                  forceShow={forceTouchControls}
                  speedKmh={uiState.debugSnapshot.vehicle.speedKmh}
                  rpm={uiState.debugSnapshot.vehicle.rpm}
                  redlineRpm={uiState.activeVehicle.redlineRpm}
                  gear={uiState.debugSnapshot.vehicle.gear}
                  handbrakeActive={uiState.debugSnapshot.vehicle.handbrake}
                  headlightsActive={uiState.debugSnapshot.vehicle.headlights}
                  wipersActive={uiState.debugSnapshot.vehicle.wipersActive}
                  turnSignal={uiState.debugSnapshot.vehicle.turnSignal}
                  hazardLights={uiState.debugSnapshot.vehicle.hazardLights}
                  lowRange={uiState.debugSnapshot.vehicle.lowRange}
                  diffLock={uiState.debugSnapshot.vehicle.diffLock}
                  awdEngaged={uiState.debugSnapshot.vehicle.awdEngaged}
                  retarderActive={uiState.debugSnapshot.vehicle.retarderActive}
                  doorsOpen={uiState.debugSnapshot.vehicle.doorsOpen}
                  telltales={telltaleInput(uiState.debugSnapshot.vehicle, uiState.activeVehicle.category)}
                  tiltSteeringEnabled={uiState.saveGame.accessibility.tiltSteeringEnabled}
                  vehicleSpec={uiState.activeVehicle}
                  cameraMode={uiState.debugSnapshot.cameraMode}
                  onTouchInput={handleTouchInput}
                  onToggleHandbrake={handleToggleHandbrake}
                  onToggleQuickWinch={handleToggleQuickWinch}
                  winchAvailable={uiState.tacticalStatus?.winchAvailable}
                  winchActive={uiState.tacticalStatus?.winchActive}
                  onToggleHeadlights={handleToggleHeadlights}
                  onToggleWipers={handleToggleWipers}
                  onSignalLeft={handleSignalLeft}
                  onSignalRight={handleSignalRight}
                  onToggleHazards={handleToggleHazards}
                  onToggleLowRange={handleToggleLowRange}
                  onToggleDiffLock={handleToggleDiffLock}
                  onToggleAwd={handleToggleAwd}
                  onToggleRetarder={handleToggleRetarder}
                  onToggleDoors={handleToggleDoors}
                  onGearUp={handleGearUp}
                  onGearDown={handleGearDown}
                  onCycleCamera={handleCycleCamera}
                  onOpenMenu={handleOpenMenu}
                  onOpenRecovery={RECOVERY_DIALOG_ENABLED ? handleOpenRecovery : undefined}
                  onRecenterTilt={handleRecenterTilt}
                />
              )}
            </>
          )}

          {uiState.inMenu &&
            !garageOpen &&
            !settingsOpen &&
            !worldMapOpen &&
            !touchEditorOpen &&
            !tutorialOpen &&
            !uiState.photoMode && (
              <MainMenu
                saveGame={uiState.saveGame}
                vehicles={VEHICLES_CATALOG}
                missions={MISSIONS_CATALOG}
                activeLevelId={uiState.activeLevel.id}
                onSelectLevel={(id) => openRegionTravel(getLevelById(id), false)}
                isPausedInGame={uiState.debugSnapshot.missionState.elapsedS > 1}
                onContinue={() => ctrl?.continueJourney()}
                onStartMission={(id) => ctrl?.startMission(id)}
                onOpenGarage={openGarage}
                onOpenSettings={openSettings}
                onOpenWorldMap={openWorldMap}
                onOpenTutorial={openTutorial}
                onOpenRecovery={RECOVERY_DIALOG_ENABLED ? () => { ctrl?.continueJourney(); handleOpenRecovery(); } : undefined}
                onExitSave={async () => { await ctrl?.persistSaveNow(); }}
                onSwitchSaveSlot={async (slot) => {
                  if (!ctrl) throw new Error('Game not ready');
                  await ctrl.persistSaveNow();
                  switchToSlot(slot, uiState.activeLevel.id);
                  window.location.assign(slotSwitchAddress(window.location.href));
                }}
                language={language}
              />
            )}

          <GarageModal
            isOpen={garageOpen}
            saveGame={uiState.saveGame}
            vehicles={VEHICLES_CATALOG}
            fleet={FLEET_VEHICLES}
            economy={ECONOMY_CONFIG}
            vehicleLoading={uiState.vehicleLoading}
            vehicleLoadError={uiState.vehicleLoadError}
            spawnedVehicleId={uiState.spawnedVehicleId}
            onSelectVehicle={(id) => ctrl?.selectVehicle(id)}
            onPreviewVehicle={(id) => ctrl?.previewVehicle(id)}
            onDriveVehicle={driveVehicle}
            onUpdateCustomization={(id, patch) => ctrl?.updateCustomization(id, patch)}
            onRepairComponent={(id, comp) => ctrl?.repairComponent(id, comp)}
            onRepairAll={(id) => ctrl?.repairAll(id)}
            onRefuel={(id) => ctrl?.refuel(id)}
            onInstallUpgrade={(id, upg) => ctrl?.installUpgrade(id, upg)}
            onUpgradeAction={(action) =>
              ctrl ? ctrl.runUpgradeAction(action) : Promise.resolve({ ok: false, reasons: ['The game is not ready.'] })
            }
            onClose={closeGarage}
            onShowroomView={(view, panelOpen) => ctrl?.setShowroomView(view, panelOpen)}
            onShowroomRotate={(dx) => ctrl?.rotateShowroom(dx)}
            onShowroomZoom={(factor) => ctrl?.zoomShowroom(factor)}
          />

          {uiState.photoMode && (
            <PhotoMode
              camera={uiState.photoCamera}
              onChangeCamera={(patch) => ctrl?.setPhotoCamera(patch)}
              onCapture={() => ctrl?.capturePhotoDataUrl() ?? null}
              onExit={() => ctrl?.setPhotoMode(false)}
            />
          )}

          <SettingsModal
            isOpen={settingsOpen}
            activePreset={uiState.saveGame.selectedPreset}
            mobileFpsMode={uiState.saveGame.mobileFpsMode}
            weather={uiState.debugSnapshot.weather.id}
            timeOfDayHours={uiState.debugSnapshot.weather.timeOfDayHours}
            accessibility={uiState.saveGame.accessibility}
            audioMuted={uiState.audioMuted}
            audioVolume={uiState.audioVolume}
            forceTouchControls={forceTouchControls}
            canInstallPwa={Boolean(installPrompt)}
            savedAtIso={uiState.saveGame.savedAtIso}
            onChangePreset={(p) => ctrl?.setGraphicsPreset(p)}
            onChangeMobileFps={(m) => ctrl?.setMobileFpsMode(m)}
            frameGenerationMode={uiState.saveGame.frameGenerationMode ?? 'auto'}
            onChangeFrameGeneration={(m) => ctrl?.setFrameGenerationMode(m)}
            vehicleSimulation={uiState.saveGame.vehicleSimulation}
            onChangeVehicleSimulation={(m) => ctrl?.setVehicleSimulation(m)}
            onChangeWeather={(w) => ctrl?.setWeather(w)}
            onChangeTimeOfDay={(h) => ctrl?.setTimeOfDay(h)}
            onChangeAccessibility={(patch) => ctrl?.updateAccessibility(patch)}
            onToggleAudioMute={handleToggleAudioMute}
            onChangeAudioVolume={(vol) => ctrl?.setAudioVolume(vol)}
            onToggleForceTouchControls={(en) => setForceTouchControls(en)}
            onChangeBrakePriority={handleBrakePriority}
            onRecenterTilt={handleRecenterTilt}
            onSaveNow={() => ctrl?.persistSaveNow()}
            onResetSave={() => ctrl?.resetSave()}
            onInstallPwa={handleInstallPwa}
            colorblindSafe={colorblindSafe}
            onToggleColorblindSafe={(en) => {
              setColorblindSafe(en);
              window.localStorage.setItem('dr-colorblind-safe', en ? '1' : '0');
            }}
            reducedMotion={reducedMotion}
            onToggleReducedMotion={(en) => {
              setReducedMotion(en);
              window.localStorage.setItem('dr-reduced-motion', en ? '1' : '0');
            }}
            onOpenTouchEditor={openTouchEditor}
            onOpenTutorial={openTutorial}
            language={language}
            onLanguageChange={(nextLang) => setLanguage(nextLang)}
            onClose={closeSettings}
          />

          <WorldMapModal
            isOpen={worldMapOpen}
            minimap={uiState.minimap}
            roadGraph={ctrl?.getRoadGraph() ?? null}
            activeLevel={uiState.activeLevel}
            vehicleWorldPos={uiState.debugSnapshot.playerPose.worldPos}
            nextStopName={uiState.nextStopName}
            rockfalls={ctrl?.getRockfalls() ?? uiState.debugSnapshot.rockfalls}
            customWaypoint={customWaypoint}
            onSetWaypoint={setCustomWaypoint}
            speedUnit={loadHudPreferences().speedUnit}
            language={language}
            onClose={closeWorldMap}
          />

          <TouchLayoutEditorModal
            isOpen={touchEditorOpen}
            initialOrientation={
              typeof window !== 'undefined' && window.innerHeight > window.innerWidth
                ? 'portrait'
                : 'landscape'
            }
            language={language}
            onApply={() => {
              setTouchEditorOpen(false);
            }}
            onClose={closeTouchEditor}
          />

          <TutorialModal
            isOpen={tutorialOpen}
            language={language}
            onLanguageChange={(nextLang) => setLanguage(nextLang)}
            onClose={closeTutorial}
          />

          {RECOVERY_DIALOG_ENABLED && !uiState.inMenu && (
            <RecoveryModal
              isOpen={recoveryOpen}
              recoveryStatus={uiState.recoveryStatus}
              dropDepthM={uiState.recoveryDropDepthM ?? 0}
              credits={uiState.saveGame.credits}
              economy={ECONOMY_CONFIG}
              onWinchRecover={() => {
                ctrl?.winchRecover();
                setRecoveryOpen(false);
              }}
              onTowRecover={() => {
                ctrl?.towRecover();
                setRecoveryOpen(false);
              }}
              onClose={() => setRecoveryOpen(false)}
            />
          )}

          {regionTravel && (
            <RegionTravelDialog
              completed={regionTravel.completed}
              current={uiState.activeLevel}
              destination={regionTravel.destination}
              contractInProgress={
                uiState.debugSnapshot.missionState.status === 'active' &&
                uiState.debugSnapshot.missionState.type !== 'free_roam'
              }
              onTravel={confirmRegionTravel}
              onStay={closeRegionTravel}
              onWorldMap={() => {
                closeRegionTravel();
                openWorldMap();
              }}
            />
          )}

          <DevInspectorDrawer
            isOpen={inspectorOpen}
            snapshot={uiState.debugSnapshot}
            onTriggerRockfall={(zoneId) => ctrl?.triggerRockfall(zoneId)}
            onTriggerDisaster={(kind) => ctrl?.triggerMountainDisaster(kind)}
            onClearAllRockfalls={() => ctrl?.clearAllRockfalls()}
            onSetWeather={(w) => ctrl?.setWeather(w)}
            onSetTimeOfDay={(h) => ctrl?.setTimeOfDay(h)}
            onClose={() => setInspectorOpen(false)}
          />
        </>
      )}
    </div>
  );
};

export function getActiveVehicleDisplayName(id: string): string {
  return getVehicleSpecById(id).name;
}
