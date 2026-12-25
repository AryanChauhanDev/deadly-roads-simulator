import React, { useEffect, useState } from 'react';
import type {
  AccessibilitySettings,
  CameraMode,
  DeadlyRoadsDebugSnapshot,
  GraphicsPreset,
  LevelSpec,
  MissionSpec,
  PanicLevel,
  VehicleSpec,
  WeatherId,
} from '../schemas/index.ts';
import type { ActionFeedbackNotice, MinimapData } from '../game/GameController.ts';
import type { TacticalStatusSnapshot } from '../game/DrivingFunDirector.ts';
import type { ActiveDisasterSnapshot } from '../world/MountainDisasterDirector.ts';
import {
  formatActionPrimaryKey,
  getActionCapability,
  loadKeyBindings,
  type KeyBindingMap,
} from '../engine/InputActionRegistry.ts';
import { APP_VERSION } from '../version.ts';
import { isRegionComplete } from '../game/regionTransition.ts';
import { nominalTyreBar } from '../physics/TyreSystem.ts';
import { Minimap } from './Minimap.tsx';
import { HudNotices, type HudNotice } from './HudNotices.tsx';
import { Telltales, telltaleInput } from './DrivingCluster.tsx';
import { t, useAppLanguage, type AppLanguage } from './i18n.ts';
import { playUiSound } from '../audio/UiAudioSystem.ts';
import {
  formatDistanceByUnit,
  formatSpeedValue,
  getBlockedDrivingNotice,
  loadHudPreferences,
  resolveMissionDisplayForLevel,
  type HudPreferences,
} from './hudPreferences.ts';
import {
  IconCamera,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconMenu,
} from './Icons.tsx';

export interface GameplayHudProps {
  snapshot: DeadlyRoadsDebugSnapshot;
  activeMission: MissionSpec | null;
  activeLevel?: LevelSpec | null;
  vehicleSpec?: VehicleSpec | null;
  nextStopName?: string | null;
  nextStopDistanceM?: number | null;
  altitudeM?: number;
  gradientPct?: number;
  hudHidden: boolean;
  devInspectorOpen: boolean;
  audioMuted: boolean;
  accessibility: AccessibilitySettings;
  actionFeedback?: ActionFeedbackNotice | null;
  tacticalStatus?: TacticalStatusSnapshot;
  activeDisaster?: ActiveDisasterSnapshot | null;
  onToggleQuickWinch?: () => void;
  swUpdatePending?: boolean;
  touchControlsActive?: boolean;
  onCycleCamera: () => void;
  onToggleHudHidden: () => void;
  onToggleDevInspector: () => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onOpenMenu: () => void;
  onOpenRecovery?: () => void;
  onToggleAudioMute: () => void;
  onToggleLowRange: () => void;
  onToggleDiffLock: () => void;
  onToggleAwd: () => void;
  onToggleRetarder: () => void;
  onToggleHandbrake: () => void;
  onToggleHeadlights: () => void;
  onToggleWipers: () => void;
  onToggleDoors: () => void;
  onToggleDriveHand: () => void;
  onSignalLeft?: () => void;
  onSignalRight?: () => void;
  onToggleHazards?: () => void;
  onGearUp?: () => void;
  onGearDown?: () => void;
  onDismissMissionToMenu?: () => void;
  onRestartMission?: () => void;
  minimap?: MinimapData | null;
  onOpenWorldMap?: () => void;
  /** Opens the region decision dialog; the HUD itself never travels. */
  onOpenRegionTravel?: () => void;
  onOpenPhotoMode?: () => void;
  graphicsPreset?: GraphicsPreset;
  onCycleGraphicsPreset?: () => void;
  gamepadConnected?: boolean;
  language?: AppLanguage;
  onHudNavigationChange?: (open: boolean) => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  cab: 'Cab',
  hood: 'Hood',
  orbit: 'Orbit',
  wheel: 'Wheel',
  passenger: 'Passenger',
};

const WEATHER_LABELS: Record<WeatherId, string> = {
  clear: 'Clear',
  fog: 'Dense Fog',
  rain: 'Rain',
  storm: 'Storm',
};

const PANIC_BADGE_CLASSES: Record<PanicLevel, string> = {
  calm: 'dr-badge dr-badge-success',
  nervous: 'dr-badge dr-badge-amber',
  terrified: 'dr-badge dr-badge-danger',
};

function formatClock24h(hoursFloat: number): string {
  const normalized = ((hoursFloat % 24) + 24) % 24;
  const hh = Math.floor(normalized);
  const mm = Math.floor((normalized - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatGear(gear: number): string {
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  return String(gear);
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const GameplayHud: React.FC<GameplayHudProps> = React.memo(({
  snapshot,
  activeMission,
  activeLevel,
  vehicleSpec,
  nextStopName,
  nextStopDistanceM,
  altitudeM,
  gradientPct = 0,
  hudHidden,
  devInspectorOpen,
  audioMuted,
  accessibility,
  actionFeedback = null,
  tacticalStatus,
  activeDisaster = null,
  onToggleQuickWinch,
  swUpdatePending = false,
  touchControlsActive = false,
  onCycleCamera,
  onToggleHudHidden,
  onToggleDevInspector,
  onOpenGarage,
  onOpenSettings,
  onOpenMenu,
  onOpenRecovery,
  onToggleAudioMute,
  onToggleLowRange,
  onToggleDiffLock,
  onToggleAwd,
  onToggleRetarder,
  onToggleHandbrake,
  onToggleHeadlights,
  onToggleWipers,
  onToggleDoors,
  onToggleDriveHand,
  onSignalLeft,
  onSignalRight,
  onToggleHazards,
  onGearUp,
  onGearDown,
  onDismissMissionToMenu,
  onRestartMission,
  minimap,
  onOpenWorldMap,
  onOpenRegionTravel,
  onOpenPhotoMode,
  graphicsPreset,
  onCycleGraphicsPreset,
  gamepadConnected = false,
  language,
  onHudNavigationChange,
}) => {
  const [lang] = useAppLanguage(language);
  const [hudPrefs, setHudPrefs] = useState<HudPreferences>(loadHudPreferences);
  const [keyBindings, setKeyBindings] = useState<KeyBindingMap>(loadKeyBindings);
  const [fnOpen, setFnOpen] = useState(false);

  // Controller: X opens or closes the menu, B closes it. App.tsx moves focus inside the open dialog.
  useEffect(() => {
    const onPad = (e: Event) => {
      const action = (e as CustomEvent<string>).detail;
      if (action === 'functions') setFnOpen((v) => !v);
      else if (action === 'back') setFnOpen(false);
    };
    window.addEventListener('dr-gamepad-menu-action', onPad);
    return () => window.removeEventListener('dr-gamepad-menu-action', onPad);
  }, []);
  useEffect(() => {
    onHudNavigationChange?.(fnOpen);
    if (fnOpen) document.querySelector<HTMLButtonElement>('[data-testid="hud-functions-panel"] button')?.focus();
    return () => onHudNavigationChange?.(false);
  }, [fnOpen, onHudNavigationChange]);

  useEffect(() => {
    const syncPrefs = () => setHudPrefs(loadHudPreferences());
    const syncKeys = () => setKeyBindings(loadKeyBindings());
    window.addEventListener('dr-hud-prefs-changed', syncPrefs);
    window.addEventListener('dr-keybindings-changed', syncKeys);
    return () => {
      window.removeEventListener('dr-hud-prefs-changed', syncPrefs);
      window.removeEventListener('dr-keybindings-changed', syncKeys);
    };
  }, []);

  const missionDone =
    Boolean(activeLevel) &&
    isRegionComplete(
      snapshot.missionState,
      activeLevel!,
      nextStopName ?? '',
      nextStopDistanceM ?? Infinity,
    );

  const k = (id: Parameters<typeof formatActionPrimaryKey>[1]) =>
    formatActionPrimaryKey(keyBindings, id);

  const uiScaleStyle = {
    '--dr-ui-scale': String(accessibility.uiScale),
  } as React.CSSProperties;

  const rootClass = accessibility.highContrastHud ? 'dr-high-contrast' : '';

  if (hudHidden) {
    return (
      <div className={rootClass} style={uiScaleStyle}>
        <button
          type="button"
          className="dr-hud-restore-btn"
          data-testid="btn-restore-hud"
          onClick={onToggleHudHidden}
          title={`Show HUD (${k('toggle_hud')})`}
        >
          Show HUD ({k('toggle_hud')})
        </button>
      </div>
    );
  }

  const { vehicle, weather, performance, missionState, recentAlerts, playerPose } = snapshot;

  const worstTyre = vehicle.tyres?.reduce((a, b) => (b.pressureBar < a.pressureBar ? b : a));
  const resolvedAltitudeM = altitudeM ?? playerPose.worldPos.y;
  const backendLabel = performance.rendererBackend === 'webgpu' ? 'WebGPU' : 'WebGL2';

  const cliffDist = vehicle.cliffEdgeDistM;
  const cliffFall = cliffDist < 0;
  const cliffDanger = cliffDist < 0.7;
  const cliffWarn = !cliffDanger && cliffDist < 1.5;
  const cliffStateClass = cliffDanger ? 'danger' : cliffWarn ? 'warn' : '';

  const redlineRpm = vehicleSpec?.redlineRpm ?? 2500;
  const speedDisplay = formatSpeedValue(vehicle.speedKmh, hudPrefs.speedUnit);
  const speedUnitLabel = hudPrefs.speedUnit === 'mph' ? 'mph' : 'km/h';
  const isCab = snapshot.cameraMode === 'cab';
  const isMinimal = hudPrefs.profile === 'minimal';
  const isDetailed = hudPrefs.profile === 'detailed';
  const debugTelemetry = devInspectorOpen
    || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('dev'));
  const devMode = isDetailed || debugTelemetry;
  const nominalBar = nominalTyreBar(vehicleSpec?.category ?? 'truck');


  const resolvedMission =
    activeMission && activeLevel
      ? resolveMissionDisplayForLevel(activeMission, activeLevel)
      : null;

  const missionTitle =
    resolvedMission?.title ??
    activeMission?.title ??
    (missionState.type === 'cargo'
      ? 'Cargo Delivery'
      : missionState.type === 'passenger'
        ? 'Passenger Service'
        : 'Free Roam');

  const blockedNotice = getBlockedDrivingNotice({
    handbrake: vehicle.handbrake,
    parkedAtSpawn: vehicle.parkedAtSpawn,
    doorsOpen: vehicle.doorsOpen,
    gear: vehicle.gear,
    fuelPct: vehicle.fuelPct,
    speedKmh: vehicle.speedKmh,
    throttle: vehicle.throttle,
  });

  const notices: HudNotice[] = [];
  if (cliffFall) {
    notices.push({
      key: 'cliff', level: 'critical', persistent: true, testId: 'hud-cliff-fall-warning',
      text: 'Off cliff edge: brake, steer to the mountain',
      action: onOpenRecovery ? { label: 'Rescue (R)', testId: 'hud-cliff-rescue-btn', onClick: onOpenRecovery } : undefined,
    });
  }
  if (activeDisaster && (activeDisaster.phase === 'warning' || activeDisaster.phase === 'active'
    || (activeDisaster.phase === 'aftermath' && activeDisaster.distanceAheadM < 36))) {
    notices.push({
      key: `disaster:${activeDisaster.headline}`, persistent: true, testId: 'hud-disaster-alert',
      level: activeDisaster.phase === 'active' ? 'critical' : activeDisaster.phase === 'warning' ? 'warning' : 'caution',
      text: activeDisaster.headline,
      detail: activeDisaster.distanceAheadM > 1 ? `${Math.round(activeDisaster.distanceAheadM)} m` : undefined,
    });
  }
  const hazard = tacticalStatus?.activeHazard;
  if (hazard && !cliffFall) {
    notices.push({
      key: `hazard:${hazard.name}`, persistent: true, testId: 'hud-tactical-hazard',
      level: hazard.inCleanLine ? 'info' : 'caution',
      text: hazard.name, detail: hazard.inCleanLine ? 'clean line' : hazard.advisory,
    });
  }
  if (!cliffFall && blockedNotice) {
    notices.push({ key: 'blocked', level: 'warning', persistent: true, testId: 'hud-blocked-notice', text: blockedNotice.message });
  }
  if (actionFeedback) {
    notices.push({
      key: `action:${actionFeedback.id}`, testId: 'hud-action-feedback',
      level: actionFeedback.severity === 'warn' ? 'caution' : 'info', text: actionFeedback.message,
    });
  }
  if (!isMinimal) {
    for (const alert of recentAlerts.slice(-2).reverse()) {
      notices.push({
        key: `radio:${alert.message}`, testId: 'hud-alert-item',
        level: alert.severity === 'critical' ? 'critical' : alert.severity === 'warn' ? 'caution' : 'info',
        text: alert.message,
      });
    }
  }
  const combo = tacticalStatus?.skillCombo;
  if (combo && (combo.comboPoints > 0 || combo.justBankedCr > 0 || combo.comboLostFlash)) {
    notices.push({
      key: 'skill', level: 'info', persistent: true, testId: 'hud-skill-combo',
      text: combo.comboLostFlash ? 'Combo lost'
        : combo.justBankedCr > 0 && combo.comboPoints === 0 ? `Banked +${combo.justBankedCr} CR`
        : `${combo.activeSkillLabel ?? 'Skill chain'} ${combo.comboPoints} × ${combo.comboMultiplier.toFixed(1)}`,
    });
  }
  if (swUpdatePending) {
    notices.push({ key: 'update', level: 'info', testId: 'hud-update-pending', text: 'New build ready: updates when you pause' });
  }

  const awdCap = getActionCapability('toggle_awd', vehicleSpec ?? null, vehicle.speedKmh);
  const doorsCap = getActionCapability('toggle_doors', vehicleSpec ?? null, vehicle.speedKmh);
  const isBus = vehicleSpec?.category === 'bus';

  const maxGear = vehicleSpec?.forwardGearRatios.length ?? 6;
  const gearStrip = [-1, 0, ...Array.from({ length: maxGear }, (_, i) => i + 1)];
  const danger = cliffDanger || Math.abs(vehicle.rollDeg) > 25 || Math.abs(vehicle.pitchDeg) > 32;
  const winchReady = Boolean(tacticalStatus?.winchActive || tacticalStatus?.winchAvailable);
  const bars = [
    ['gauge-fuel', t('hud.fuel', lang), vehicle.fuelPct, `${Math.round(vehicle.fuelPct)}%`, vehicle.fuelPct < 20],
    ['gauge-body', 'Body', vehicle.damage.overallPct, `${Math.round(vehicle.damage.overallPct)}%`, vehicle.damage.overallPct < 45],
    ['gauge-coolant', 'Engine', vehicle.coolantTempC === undefined ? null : ((vehicle.coolantTempC - 40) / 90) * 100, `${Math.round(vehicle.coolantTempC ?? 0)}°C`, (vehicle.coolantTempC ?? 0) > 105],
    ['gauge-tyre', 'Tyres', worstTyre ? (worstTyre.pressureBar / (nominalBar * 1.125)) * 100 : null, worstTyre?.flat ? 'FLAT' : `${worstTyre?.pressureBar.toFixed(1)} bar`, Boolean(worstTyre?.leaking)],
  ] as const;
  const fnButton = (label: string) => (
    <button type="button" className="dr-hud-round" data-testid="hud-functions-btn" aria-expanded={fnOpen}
      onClick={() => { playUiSound('click'); setFnOpen((v) => !v); }}>{label}</button>
  );

  return (
    <div
      className={`dr-hud-layer dr-hud-profile-${hudPrefs.profile} ${touchControlsActive ? 'dr-hud-touch-active' : ''} ${rootClass} ${isCab ? `dr-hud-cab dr-hud-cab-${vehicle.driveHand.toLowerCase()}` : ''}`}
      style={uiScaleStyle}
      data-testid="gameplay-hud"
    >
      <div className="dr-hud-top-row">
        <div className="dr-top-left">
        <div className="dr-obj dr-hud-telemetry-bar" aria-label="Objective">
          <span className="dr-obj-title" data-testid="hud-mission-title">{missionTitle}</span>
          <span className="dr-obj-stop" data-testid="hud-next-stop">
            <span className="dr-next-stop-name">{nextStopName ?? 'Corridor'}</span>
            <span className="dr-next-stop-dist dr-mono"> · {formatDistanceByUnit(nextStopDistanceM, hudPrefs.speedUnit)}</span>
          </span>
          {/* Once over the edge the critical notice says so; do not repeat it here. */}
          {!cliffFall && (cliffDanger || cliffWarn) && (
            <span className={`dr-obj-cliff ${cliffStateClass}`} data-testid="hud-cliff-bar">
              {t('hud.cliffDist', lang)} {`${cliffDist.toFixed(2)} m`}
            </span>
          )}
          {(hudPrefs.showFps || debugTelemetry) && (
            <span className="dr-obj-fps dr-mono" data-testid="hud-fps-badge">
              {performance.frameGeneration?.active
                ? `${performance.frameGeneration.presentedFps.toFixed(0)} pres · ${performance.frameGeneration.renderedFps.toFixed(0)} ren`
                : `${performance.fps.toFixed(0)} FPS`}
              {debugTelemetry ? ` · ${backendLabel} · ${APP_VERSION} · ${performance.drawCalls} dc` : ''}
            </span>
          )}
        </div>
          <HudNotices notices={notices} prefs={hudPrefs} cab={isCab} />
        </div>
        <div className="dr-nav dr-hud-quick-actions" aria-label="Navigation">
          {!isMinimal && minimap && (
            <Minimap minimap={minimap} vehicleWorldPos={playerPose.worldPos} nextStopName={nextStopName} onClick={onOpenWorldMap} />
          )}
          <div className="dr-nav-buttons">
            <button type="button" className="dr-hud-round" data-testid="hud-camera-btn" onClick={onCycleCamera} title={`Cycle Camera (${k('cycle_camera')})`}>
              <IconCamera size={14} /> {CAMERA_LABELS[snapshot.cameraMode]}
            </button>
            {fnButton('Functions')}
            <button type="button" className="dr-hud-round" data-testid="hud-menu-btn" onClick={onOpenMenu} title="Pause / Menu (Esc)" aria-label="Menu">
              <IconMenu size={14} />
            </button>
          </div>
        </div>
      </div>

      <div className="dr-fn-panel" data-testid="hud-functions-panel" aria-label="Vehicle functions" role={fnOpen ? 'dialog' : undefined} hidden={!fnOpen}>
        <div className="dr-fn-head">
          <span>{vehicleSpec ? `${vehicleSpec.brand} ${vehicleSpec.name}` : vehicle.vehicleId}</span>
          <span className="dr-mono" data-testid="hud-weather-time">
            <span data-testid="hud-altitude">{Math.round(resolvedAltitudeM).toLocaleString()} m</span> · <span data-testid="hud-gradient">{gradientPct >= 0 ? '+' : ''}{gradientPct.toFixed(1)}%</span> · {WEATHER_LABELS[weather.id]}{weather.temperatureC !== undefined ? ` ${weather.temperatureC.toFixed(0)}°C` : ''} · {formatClock24h(weather.timeOfDayHours)}
          </span>
        </div>
        <div className="dr-fn-grid">
          {onToggleQuickWinch && (
            <button type="button" className={`dr-fn${tacticalStatus?.winchActive ? ' on' : ''}`} data-testid="btn-quick-winch" disabled={!winchReady} title="Quick Winch (Shift+W)"
              onClick={() => { playUiSound('click'); onToggleQuickWinch(); }}>
              {tacticalStatus?.winchActive
                  ? `Winch ${tacticalStatus.winchRemainingS.toFixed(1)}s`
                  : tacticalStatus?.winchCooldownS && tacticalStatus.winchCooldownS > 0
                    ? `Winch ${tacticalStatus.winchCooldownS.toFixed(0)}s`
                    : tacticalStatus?.winchAvailable
                      ? `Winch · anchor ${Math.round(tacticalStatus.winchAnchorDistM)} m`
                      : 'Winch · no anchor'}
            </button>
          )}
<button
                  type="button"
                  className={`dr-pill ${vehicle.headlights ? 'on' : ''}`}
                  data-testid="pill-lights"
                  aria-pressed={vehicle.headlights}
                  aria-label={`Headlights (${k('toggle_headlights')})`}
                  title={`Headlights (${k('toggle_headlights')})`}
                  onClick={onToggleHeadlights}
                >
                  Lights
                </button>
<button
                  type="button"
                  className={`dr-pill ${vehicle.wipersActive ? 'on' : ''}`}
                  data-testid="pill-wipers"
                  aria-pressed={vehicle.wipersActive}
                  aria-label={`Wipers (${k('toggle_wipers')})`}
                  title={`Wipers (${k('toggle_wipers')})`}
                  onClick={onToggleWipers}
                >
                  Wipers
                </button>
{onSignalLeft && (
<button
                    type="button"
                    className={`dr-pill ${vehicle.turnSignal === 'left' ? 'on' : ''}`}
                    data-testid="pill-signal-left"
                    aria-pressed={vehicle.turnSignal === 'left'}
                    aria-label={`Left indicator (${k('signal_left')})`}
                    title={`Left turn signal (${k('signal_left')})`}
                    onClick={onSignalLeft}
                  >
                    <IconChevronLeft size={12} /> Left signal
                  </button>
)}
{onSignalRight && (
<button
                    type="button"
                    className={`dr-pill ${vehicle.turnSignal === 'right' ? 'on' : ''}`}
                    data-testid="pill-signal-right"
                    aria-pressed={vehicle.turnSignal === 'right'}
                    aria-label={`Right indicator (${k('signal_right')})`}
                    title={`Right turn signal (${k('signal_right')})`}
                    onClick={onSignalRight}
                  >
                    Right signal <IconChevronRight size={12} />
                  </button>
)}
{onToggleHazards && (
<button
                    type="button"
                    className={`dr-pill ${vehicle.hazardLights ? 'danger-on' : ''}`}
                    data-testid="pill-hazards"
                    aria-pressed={vehicle.hazardLights}
                    aria-label={`Hazard flashers (${k('toggle_hazards')})`}
                    title={`Hazard flashers (${k('toggle_hazards')})`}
                    onClick={onToggleHazards}
                  >
                    Hazards
                  </button>
)}
<button
                  type="button"
                  className={`dr-pill ${vehicle.retarderActive ? 'on' : ''}`}
                  data-testid="pill-retarder"
                  aria-pressed={vehicle.retarderActive}
                  aria-label={`Retarder (${k('toggle_retarder')})`}
                  title={`Retarder (${k('toggle_retarder')})`}
                  onClick={onToggleRetarder}
                >
                  Retarder
                </button>
{isBus && (
<button
                    type="button"
                    className={`dr-pill ${vehicle.doorsOpen ? 'on' : ''}`}
                    data-testid="pill-doors"
                    aria-pressed={vehicle.doorsOpen}
                    disabled={!doorsCap.available}
                    aria-label={`Bus doors (${k('toggle_doors')})`}
                    title={doorsCap.available ? `Toggle bus doors (${k('toggle_doors')})` : doorsCap.reason}
                    onClick={onToggleDoors}
                  >
                    Doors
                  </button>
)}
<button
                  type="button"
                  className="dr-pill on"
                  data-testid="pill-drive-hand"
                  aria-label={`Drive hand ${vehicle.driveHand}, toggle (${k('toggle_drive_hand')})`}
                  title={`Toggle drive hand (${k('toggle_drive_hand')})`}
                  onClick={onToggleDriveHand}
                >
                  Driver side: {vehicle.driveHand}
                </button>
<button type="button" className="dr-fn" data-testid="hud-garage-btn" title="Fleet Garage" onClick={() => { playUiSound('click'); setFnOpen(false); onOpenGarage(); }}>{t('menu.garage', lang)}</button>
{onOpenWorldMap && (
<button type="button" className="dr-fn" data-testid="hud-map-btn" title="World Map (M)" onClick={() => { playUiSound('click'); setFnOpen(false); onOpenWorldMap(); }}>{t('hud.openMap', lang)}</button>
)}
<button type="button" className="dr-fn" data-testid="hud-settings-btn" title="Settings" onClick={() => { playUiSound('click'); setFnOpen(false); onOpenSettings(); }}>{t('menu.settings', lang)}</button>
{onOpenPhotoMode && (
<button type="button" className="dr-fn" data-testid="hud-photo-btn" title={`Photo mode (${k('photo_mode')})`} onClick={() => { playUiSound('click'); setFnOpen(false); onOpenPhotoMode(); }}>Photo</button>
)}
<button type="button" className="dr-fn" data-testid="hud-mute-btn" title="Toggle Audio Mute" aria-pressed={audioMuted} onClick={() => { playUiSound('click'); setFnOpen(false); onToggleAudioMute(); }}>{audioMuted ? 'Sound off' : 'Sound on'}</button>
{graphicsPreset && onCycleGraphicsPreset && (
<button type="button" className="dr-fn" data-testid="hud-quality-btn" onClick={onCycleGraphicsPreset} title="Cycle graphics quality preset">Graphics: {graphicsPreset}</button>
)}
<button type="button" className="dr-fn" data-testid="hud-hide-btn" title={`Hide HUD (${k('toggle_hud')})`} onClick={() => { playUiSound('click'); setFnOpen(false); onToggleHudHidden(); }}>Hide HUD</button>
{onOpenRecovery && (
<button type="button" className="dr-fn" data-testid="hud-recovery-menu-btn" title="Recovery Options (R)" onClick={() => { playUiSound('click'); setFnOpen(false); onOpenRecovery(); }}>Recovery</button>
)}
{devMode && (
<button type="button" className="dr-fn" data-testid="hud-inspector-btn" title={`Developer Inspector (${k('toggle_dev_inspector')})`} aria-pressed={devInspectorOpen} onClick={() => { playUiSound('click'); setFnOpen(false); onToggleDevInspector(); }}>Developer inspector</button>
)}
        </div>
      </div>

      <div className="dr-hud-middle-row">
        <div className="dr-hud-left-feed">
          {gamepadConnected && devMode && (
            <div className="dr-gamepad-prompts" data-testid="hud-gamepad-prompts">
              <span className="dr-badge dr-badge-success">Gamepad</span>
              <span>Stick steer · RT gas · LT brake · B park · Y cam · LB/RB gear · D-pad lights/signals</span>
            </div>
          )}

          {missionState.type === 'cargo' && (
            <div className="dr-hud-card" data-testid="hud-cargo-card">
              <div className="dr-row-between">
                <span className="dr-hud-metric-label">Cargo Integrity</span>
                <span className="dr-hud-card-value">
                  {Math.round(missionState.cargoIntegrityPct)}%
                </span>
              </div>
              <div
                className="dr-progress-bar"
                role="progressbar"
                aria-label="Cargo integrity"
                aria-valuenow={Math.round(missionState.cargoIntegrityPct)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`dr-progress-fill${missionState.cargoIntegrityPct < 45 ? ' is-danger' : ''}`}
                  style={{ width: `${Math.max(0, Math.min(100, missionState.cargoIntegrityPct))}%` }}
                />
              </div>
              {activeMission?.cargoName && (
                <div className="dr-hud-card-sub">
                  {activeMission.cargoName} · {activeMission.cargoWeightKg.toLocaleString()} kg
                </div>
              )}
            </div>
          )}

          {missionState.type === 'passenger' && (
            <div className="dr-hud-card" data-testid="hud-passenger-card">
              <div className="dr-row-between">
                <span className="dr-hud-metric-label">
                  Passengers ({missionState.aboardPassengers}) ·{' '}
                  {doorsCap.available ? `${k('toggle_doors')} for doors` : 'Stop to board'}
                </span>
                <span
                  className={PANIC_BADGE_CLASSES[missionState.panicLevel]}
                  data-testid="hud-panic-badge"
                >
                  {missionState.panicLevel}
                </span>
              </div>
              <div className="dr-row-between">
                <span className="dr-hud-metric-label">Cabin Comfort</span>
                <span className="dr-hud-card-value">
                  {Math.round(missionState.passengerComfortPct)}%
                </span>
              </div>
              <div
                className="dr-progress-bar"
                role="progressbar"
                aria-label="Passenger comfort"
                aria-valuenow={Math.round(missionState.passengerComfortPct)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`dr-progress-fill${
                    missionState.panicLevel === 'terrified'
                      ? ' is-danger'
                      : missionState.panicLevel === 'calm'
                        ? ' is-success'
                        : ''
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, missionState.passengerComfortPct))}%` }}
                />
              </div>
            </div>
          )}

          {missionDone && (
            <div
              className="dr-mission-banner"
              role="status"
              data-testid="mission-complete-banner"
            >
              <div className="dr-row-between">
                <div>
                  <div className="dr-hud-metric-label">Mission Completed</div>
                  <div className="dr-mission-banner-title">{missionTitle}</div>
                </div>
                <span
                  className={`dr-rating-pill rating-${missionState.rating}`}
                  data-testid="mission-complete-rating"
                >
                  {missionState.rating}
                </span>
              </div>
              <div className="dr-kv-grid dr-mono">
                <div className="dr-kv-cell">
                  Reward: <strong>+{missionState.earnedCredits} CR</strong>
                </div>
                <div className="dr-kv-cell">
                  Time: <strong>{formatDuration(missionState.elapsedS)}</strong>
                </div>
                <div className="dr-kv-cell">
                  Collisions: <strong>{missionState.collisions}</strong>
                </div>
                <div className="dr-kv-cell">
                  Recoveries: <strong>{missionState.recoveriesUsed}</strong>
                </div>
              </div>
              <div className="dr-mission-banner-actions">
                {onOpenRegionTravel && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-primary dr-btn-sm"
                    data-testid="btn-region-travel"
                    onClick={onOpenRegionTravel}
                  >
                    Next Region…
                  </button>
                )}
                {onRestartMission && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    onClick={onRestartMission}
                  >
                    Replay
                  </button>
                )}
                {onDismissMissionToMenu && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    onClick={onDismissMissionToMenu}
                  >
                    Main Menu
                  </button>
                )}
              </div>
            </div>
          )}

          {missionState.status === 'failed' && (
            <div
              className="dr-mission-banner is-failed"
              role="alert"
              data-testid="mission-failed-banner"
            >
              <div className="dr-hud-metric-label">Mission Failed</div>
              <div className="dr-mission-banner-title">
                {missionState.failureReason ?? 'Route objective failed.'}
              </div>
              <div className="dr-mission-banner-actions">
                {onRestartMission && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-danger dr-btn-sm"
                    onClick={onRestartMission}
                  >
                    Retry
                  </button>
                )}
                {onDismissMissionToMenu && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    onClick={onDismissMissionToMenu}
                  >
                    Main Menu
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="dr-hud-bottom-row">
        <div className="dr-cond" aria-label="Vehicle condition">
          <Telltales {...telltaleInput(vehicle, vehicleSpec?.category ?? 'truck')} />
          {!isCab && bars.map(([id, label, pct, text, bad]) => pct === null ? null : (
            <div className={`dr-cond-row${bad ? ' is-bad' : ''}`} data-testid={id} key={id}>
              <span className="dr-cond-label">{label}</span>
              <span className="dr-cond-bar"><span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></span>
              <span className="dr-cond-val dr-mono">{text}</span>
            </div>
          ))}
        </div>

        <div className="dr-drive" aria-label="Drive controls">
          {winchReady && onToggleQuickWinch && (
            <button type="button" className="dr-drive-context" onClick={onToggleQuickWinch}>{tacticalStatus?.winchActive
                  ? `Winch ${tacticalStatus.winchRemainingS.toFixed(1)}s`
                  : tacticalStatus?.winchCooldownS && tacticalStatus.winchCooldownS > 0
                    ? `Winch ${tacticalStatus.winchCooldownS.toFixed(0)}s`
                    : tacticalStatus?.winchAvailable
                      ? `Winch · anchor ${Math.round(tacticalStatus.winchAnchorDistM)} m`
                      : 'Winch · no anchor'}</button>
          )}
          {danger && onOpenRecovery && (
            <button type="button" className="dr-drive-context is-danger" data-testid="hud-recovery-btn" onClick={onOpenRecovery} title="Recovery Options (R)">Rescue</button>
          )}
          <div className="dr-drive-readout">
            <span className="dr-drive-speed dr-mono" data-testid="hud-speed-value">{speedDisplay}</span>
            <span className="dr-drive-unit">{speedUnitLabel}</span>
          </div>
          <div className="dr-drive-rpm" role="meter" aria-label="Engine RPM" aria-valuemin={0} aria-valuemax={redlineRpm} aria-valuenow={Math.round(vehicle.rpm)} data-testid="hud-rpm-value">
            <span className={vehicle.rpm > redlineRpm * 0.92 ? 'is-red' : ''} style={{ width: `${Math.max(0, Math.min(100, (vehicle.rpm / redlineRpm) * 100))}%` }} />
          </div>
          <div className="dr-gearbox">
            {onGearDown && (
              <button type="button" className="dr-gear-step-btn" data-testid="hud-gear-down" aria-label={`Shift gear down (${k('gear_down')})`} onClick={onGearDown}><IconChevronDown size={12} /></button>
            )}
            <ol className="dr-gear-strip" aria-label="Gear">
              {gearStrip.map((g) => (
                <li key={g} className={g === vehicle.gear ? 'is-current' : ''} data-testid={g === vehicle.gear ? 'hud-gear-value' : undefined}>{formatGear(g)}</li>
              ))}
            </ol>
            {onGearUp && (
              <button type="button" className="dr-gear-step-btn" data-testid="hud-gear-up" aria-label={`Shift gear up (${k('gear_up')})`} onClick={onGearUp}><IconChevronUp size={12} /></button>
            )}
          </div>
          <div className="dr-drivetrain">
<button
                  type="button"
                  className={`dr-pill ${vehicle.lowRange ? 'on' : ''}`}
                  data-testid="pill-low-range"
                  aria-pressed={vehicle.lowRange}
                  aria-label={`Low range 4L (${k('toggle_low_range')})`}
                  title={`Low range 4L (${k('toggle_low_range')})`}
                  onClick={onToggleLowRange}
                >
                  4L
                </button>
<button
                  type="button"
                  className={`dr-pill ${vehicle.diffLock ? 'on' : ''}`}
                  data-testid="pill-diff-lock"
                  aria-pressed={vehicle.diffLock}
                  aria-label={`Differential lock (${k('toggle_diff_lock')})`}
                  title={`Differential lock (${k('toggle_diff_lock')})`}
                  onClick={onToggleDiffLock}
                >
                  DIFF
                </button>
<button
                  type="button"
                  className={`dr-pill ${vehicle.awdEngaged ? 'on' : ''}`}
                  data-testid="pill-awd"
                  aria-pressed={vehicle.awdEngaged}
                  disabled={!awdCap.available}
                  aria-label={`All-wheel drive (${k('toggle_awd')})`}
                  title={awdCap.available ? `All-wheel drive (${k('toggle_awd')})` : awdCap.reason}
                  onClick={onToggleAwd}
                >
                  AWD
                </button>
<button
                  type="button"
                  className={`dr-pill ${vehicle.handbrake ? 'danger-on' : ''}`}
                  data-testid="pill-handbrake"
                  aria-pressed={vehicle.handbrake}
                  aria-label={`Park brake (${k('toggle_handbrake')})`}
                  title={`Park brake (${k('toggle_handbrake')})`}
                  onClick={onToggleHandbrake}
                >
                  PARK
                </button>
          </div>
        </div>
      </div>
    </div>
  );
});
