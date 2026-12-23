import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MISSIONS_CATALOG } from './missions/MissionManager.ts';
import {
  ECONOMY_CONFIG,
  GameController,
  VEHICLES_CATALOG,
  getVehicleSpecById,
  type UIStateSnapshot,
} from './game/GameController.ts';
import {
  DevInspectorDrawer,
  GameplayHud,
  GarageModal,
  MainMenu,
  MobileTouchControls,
  RecoveryModal,
  SettingsModal,
} from './ui/index.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<GameController | null>(null);
  // The touch layer releases held controls when its input sink changes.
  const updateTouch = useCallback((input: Parameters<GameController['setTouchInput']>[0]) => {
    controllerRef.current?.setTouchInput(input);
  }, []);
  const [uiState, setUiState] = useState<UIStateSnapshot | null>(null);

  const [garageOpen, setGarageOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const immobilized = uiState?.recoveryStatus.immobilized ?? false;
  useEffect(() => {
    if (immobilized) setRecoveryOpen(true);
  }, [immobilized]);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [forceTouchControls, setForceTouchControls] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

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
    const ctrl = new GameController(canvas, (nextState) => {
      setUiState(nextState);
    });
    controllerRef.current = ctrl;
    void ctrl.init();

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.repeat) return;
      if (ev.code === 'F9') {
        ev.preventDefault();
        setInspectorOpen((v) => !v);
      } else if (ev.code === 'KeyH') {
        // Note: KeyH is Horn in InputManager; Shift+H toggles No-HUD mode cleanly
        if (ev.shiftKey) {
          ev.preventDefault();
          setHudHidden((v) => !v);
        }
      } else if (ev.code === 'KeyR' && uiState && !uiState.inMenu) {
        setRecoveryOpen(true);
      } else if (ev.code === 'Escape') {
        if (garageOpen) {
          setGarageOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (recoveryOpen) {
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
  }, [garageOpen, settingsOpen, recoveryOpen, uiState]);

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }, [installPrompt]);

  const ctrl = controllerRef.current;

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#0b0d10' }}>
      <canvas
        ref={canvasRef}
        id="deadly-roads-canvas"
        data-testid="game-canvas"
        style={{
          position: 'fixed',
          inset: 0,
          width: '100vw',
          height: '100vh',
          display: 'block',
          outline: 'none',
          touchAction: uiState?.debugSnapshot.cameraMode === 'orbit' ? 'none' : 'auto',
        }}
      />

      {!uiState?.initialized && (
        <div className="dr-loading-screen" data-testid="loading-screen">
          <div className="dr-loading-card">
            <div className="dr-menu-kicker">DEADLY ROADS: WORLD TRUCK &amp; BUS SIMULATOR</div>
            <h2 style={{ margin: '8px 0 6px', fontSize: '1.25rem' }}>
              Initializing Himalayan Terrain &amp; Havok Physics…
            </h2>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--dr-text-muted)' }}>
              Streaming single-lane Zoji La shelf road, procedural PBR materials &amp; autonomous Living World AI
            </p>
          </div>
        </div>
      )}

      {uiState?.initError && (
        <div className="dr-loading-screen" data-testid="init-error-screen">
          <div className="dr-loading-card">
            <div className="dr-hud-metric-label" style={{ color: '#fca5a5' }}>
              Engine Initialization Error
            </div>
            <h2 style={{ margin: '6px 0' }}>WebGPU / WebGL2 Context Unavailable</h2>
            <p style={{ margin: 0, color: 'var(--dr-text-muted)', fontSize: '0.85rem' }}>
              {uiState.initError}
            </p>
          </div>
        </div>
      )}

      {uiState && uiState.initialized && !uiState.initError && (
        <>
          {!uiState.inMenu && (
            <>
              <GameplayHud
                snapshot={uiState.debugSnapshot}
                activeMission={uiState.activeMission}
                vehicleSpec={uiState.activeVehicle}
                nextStopName={uiState.nextStopName}
                nextStopDistanceM={uiState.nextStopDistanceM}
                altitudeM={uiState.altitudeM}
                gradientPct={uiState.gradientPct}
                hudHidden={hudHidden}
                devInspectorOpen={inspectorOpen}
                audioMuted={uiState.audioMuted}
                accessibility={uiState.saveGame.accessibility}
                onCycleCamera={() => ctrl?.cycleCameraMode()}
                onToggleHudHidden={() => setHudHidden((v) => !v)}
                onToggleDevInspector={() => setInspectorOpen((v) => !v)}
                onOpenGarage={() => {
                  ctrl?.setPaused(true);
                  setGarageOpen(true);
                }}
                onOpenSettings={() => {
                  ctrl?.setPaused(true);
                  setSettingsOpen(true);
                }}
                onOpenMenu={() => ctrl?.openMenu()}
                onOpenRecovery={() => setRecoveryOpen(true)}
                onToggleAudioMute={() => ctrl?.toggleAudioMute()}
                onToggleLowRange={() => ctrl?.triggerDiscreteAction('toggle_low_range')}
                onToggleDiffLock={() => ctrl?.triggerDiscreteAction('toggle_diff_lock')}
                onToggleAwd={() => ctrl?.triggerDiscreteAction('toggle_awd')}
                onToggleRetarder={() => ctrl?.triggerDiscreteAction('toggle_retarder')}
                onToggleHandbrake={() => ctrl?.triggerDiscreteAction('toggle_handbrake')}
                onToggleHeadlights={() => ctrl?.triggerDiscreteAction('toggle_headlights')}
                onToggleWipers={() => ctrl?.triggerDiscreteAction('toggle_wipers')}
                onToggleDoors={() => ctrl?.triggerDiscreteAction('toggle_doors')}
                onToggleDriveHand={() => ctrl?.triggerDiscreteAction('toggle_drive_hand')}
                onDismissMissionToMenu={() => ctrl?.openMenu()}
                onRestartMission={() => ctrl?.startMission(uiState.activeMission.id)}
              />

              {!hudHidden && (
                <MobileTouchControls
                  forceShow={forceTouchControls}
                  handbrakeActive={uiState.debugSnapshot.vehicle.handbrake}
                  headlightsActive={uiState.debugSnapshot.vehicle.headlights}
                  cameraMode={uiState.debugSnapshot.cameraMode}
                  onTouchInput={updateTouch}
                  onToggleHandbrake={() => ctrl?.triggerDiscreteAction('toggle_handbrake')}
                  onToggleHeadlights={() => ctrl?.triggerDiscreteAction('toggle_headlights')}
                  onCycleCamera={() => ctrl?.cycleCameraMode()}
                />
              )}
            </>
          )}

          {uiState.inMenu && !garageOpen && !settingsOpen && (
            <MainMenu
              saveGame={uiState.saveGame}
              vehicles={VEHICLES_CATALOG}
              missions={MISSIONS_CATALOG}
              isPausedInGame={uiState.debugSnapshot.missionState.elapsedS > 1}
              onContinue={() => ctrl?.continueJourney()}
              onStartMission={(id) => ctrl?.startMission(id)}
              onOpenGarage={() => setGarageOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}

          <GarageModal
            isOpen={garageOpen}
            saveGame={uiState.saveGame}
            vehicles={VEHICLES_CATALOG}
            economy={ECONOMY_CONFIG}
            onSelectVehicle={(id) => ctrl?.selectVehicle(id)}
            onUpdateCustomization={(id, patch) => ctrl?.updateCustomization(id, patch)}
            onRepairComponent={(id, comp) => ctrl?.repairComponent(id, comp)}
            onRepairAll={(id) => ctrl?.repairAll(id)}
            onRefuel={(id) => ctrl?.refuel(id)}
            onInstallUpgrade={(id, upg) => ctrl?.installUpgrade(id, upg)}
            onClose={() => {
              setGarageOpen(false);
              if (!uiState.inMenu) ctrl?.setPaused(false);
            }}
          />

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
            onChangeWeather={(w) => ctrl?.setWeather(w)}
            onChangeTimeOfDay={(h) => ctrl?.setTimeOfDay(h)}
            onChangeAccessibility={(patch) => ctrl?.updateAccessibility(patch)}
            onToggleAudioMute={() => ctrl?.toggleAudioMute()}
            onChangeAudioVolume={(vol) => ctrl?.setAudioVolume(vol)}
            onToggleForceTouchControls={(en) => setForceTouchControls(en)}
            onSaveNow={() => ctrl?.persistSaveNow()}
            onResetSave={() => ctrl?.resetSave()}
            onInstallPwa={handleInstallPwa}
            onClose={() => {
              setSettingsOpen(false);
              if (!uiState.inMenu) ctrl?.setPaused(false);
            }}
          />

          <RecoveryModal
            isOpen={recoveryOpen && !uiState.inMenu}
            recoveryStatus={uiState.recoveryStatus}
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

          <DevInspectorDrawer
            isOpen={inspectorOpen}
            snapshot={uiState.debugSnapshot}
            onTriggerRockfall={(zoneId) => ctrl?.triggerRockfall(zoneId)}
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
