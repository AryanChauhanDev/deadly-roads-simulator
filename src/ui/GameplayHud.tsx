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
import { getExtremeMapNumber, getNextExtremeMap, selectLevelAndReload } from '../world/LevelCatalog.ts';
import { Minimap } from './Minimap.tsx';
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
  IconAudio,
  IconCamera,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconGarage,
  IconHazard,
  IconMenu,
  IconSettings,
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
  onOpenPhotoMode?: () => void;
  graphicsPreset?: GraphicsPreset;
  onCycleGraphicsPreset?: () => void;
  gamepadConnected?: boolean;
  language?: AppLanguage;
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
  onOpenPhotoMode,
  graphicsPreset,
  onCycleGraphicsPreset,
  gamepadConnected = false,
  language,
}) => {
  const [lang] = useAppLanguage(language);
  const [hudPrefs, setHudPrefs] = useState<HudPreferences>(loadHudPreferences);
  const [keyBindings, setKeyBindings] = useState<KeyBindingMap>(loadKeyBindings);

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

  const [autoNextCancelled, setAutoNextCancelled] = useState(false);
  const [autoNextCountdownS, setAutoNextCountdownS] = useState(2);
  const nextLevel = getNextExtremeMap(activeLevel?.id);
  const nextMapNumber = getExtremeMapNumber(nextLevel.id);
  const summitNodeName = activeLevel?.route.nodeNames[5] ?? null;
  const atFreeRoamSummit =
    snapshot.missionState.type === 'free_roam' &&
    Boolean(summitNodeName) &&
    nextStopName === summitNodeName &&
    typeof nextStopDistanceM === 'number' &&
    nextStopDistanceM <= 25;
  const missionDone = snapshot.missionState.status === 'completed' || atFreeRoamSummit;

  const advanceToNextMapNow = () => {
    try {
      window.sessionStorage.setItem('dr-autostart-next', '1');
    } catch {
      // Proceed even when sessionStorage is unavailable.
    }
    selectLevelAndReload(nextLevel.id);
  };

  useEffect(() => {
    if (!missionDone) {
      setAutoNextCancelled(false);
      setAutoNextCountdownS(2);
      return;
    }
    if (autoNextCancelled) return;
    if (autoNextCountdownS <= 0) {
      advanceToNextMapNow();
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoNextCountdownS((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [missionDone, autoNextCancelled, autoNextCountdownS, nextLevel.id]);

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

  const resolvedAltitudeM = altitudeM ?? playerPose.worldPos.y;
  const backendLabel = performance.rendererBackend === 'webgpu' ? 'WebGPU' : 'WebGL2';

  const cliffDist = vehicle.cliffEdgeDistM;
  const cliffFall = cliffDist < 0;
  const cliffDanger = cliffDist < 0.7;
  const cliffWarn = !cliffDanger && cliffDist < 1.5;
  const cliffStateClass = cliffDanger ? 'danger' : cliffWarn ? 'warn' : '';
  const cliffBarPct = Math.max(0, Math.min(100, (cliffDist / 3.0) * 100));

  const redlineRpm = vehicleSpec?.redlineRpm ?? 2500;
  const rpmPct = Math.max(0, Math.min(100, (vehicle.rpm / redlineRpm) * 100));
  const speedDisplay = formatSpeedValue(vehicle.speedKmh, hudPrefs.speedUnit);
  const speedUnitLabel = hudPrefs.speedUnit === 'mph' ? 'mph' : 'km/h';
  const isCab = snapshot.cameraMode === 'cab';
  const isMinimal = hudPrefs.profile === 'minimal';
  const isDetailed = hudPrefs.profile === 'detailed';
  const InstrumentPanel = isCab ? 'details' : 'div';

  const visibleAlerts = recentAlerts.slice(-2).reverse();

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
    doorsOpen: vehicle.doorsOpen,
    gear: vehicle.gear,
    fuelPct: vehicle.fuelPct,
    speedKmh: vehicle.speedKmh,
    throttle: vehicle.throttle,
  });

  const awdCap = getActionCapability('toggle_awd', vehicleSpec ?? null, vehicle.speedKmh);
  const doorsCap = getActionCapability('toggle_doors', vehicleSpec ?? null, vehicle.speedKmh);
  const isBus = vehicleSpec?.category === 'bus';

  return (
    <div
      className={`dr-hud-layer dr-hud-profile-${hudPrefs.profile} ${touchControlsActive ? 'dr-hud-touch-active' : ''} ${rootClass} ${isCab ? `dr-hud-cab dr-hud-cab-${vehicle.driveHand.toLowerCase()}` : ''}`}
      style={uiScaleStyle}
      data-testid="gameplay-hud"
    >
      {/* Top Row: Compact Route Telemetry (left) + Streamlined Actions (right) */}
      <div className="dr-hud-top-row">
        <div className="dr-hud-telemetry-bar" aria-label="Route and Hazard Telemetry">
          <div className="dr-hud-metric dr-hud-metric-route">
            <span className="dr-hud-metric-label">Route</span>
            <span className="dr-hud-metric-value" data-testid="hud-mission-title">
              {missionTitle}
            </span>
          </div>

          <div className="dr-hud-divider" />

          <div className="dr-hud-metric dr-hud-metric-stop">
            <span className="dr-hud-metric-label">{t('hud.nextStop', lang)}</span>
            <span className="dr-hud-metric-value dr-hud-stop-value" data-testid="hud-next-stop">
              <span className="dr-next-stop-name">{nextStopName ?? 'Corridor'}</span>
              <span className="dr-next-stop-dist dr-mono">
                · {formatDistanceByUnit(nextStopDistanceM, hudPrefs.speedUnit)}
              </span>
            </span>
          </div>

          {!isMinimal && (
            <>
              <div className="dr-hud-divider dr-hud-secondary" />
              <div className="dr-hud-metric dr-hud-secondary">
                <span className="dr-hud-metric-label">
                  Elevation
                </span>
                <span className="dr-hud-metric-value dr-mono" data-testid="hud-altitude">
                  {Math.round(resolvedAltitudeM).toLocaleString()} m
                </span>
              </div>
              <div className="dr-hud-metric dr-hud-secondary">
                <span className="dr-hud-metric-label">{t('hud.grade', lang)}</span>
                <span className="dr-hud-metric-value dr-mono" data-testid="hud-gradient">
                  {gradientPct >= 0 ? `+${gradientPct.toFixed(1)}` : gradientPct.toFixed(1)}%
                </span>
              </div>
              <div className="dr-hud-divider dr-hud-secondary" />
              <div className="dr-hud-metric dr-hud-secondary">
                <span className="dr-hud-metric-label">Conditions</span>
                <span className="dr-hud-metric-value dr-mono" data-testid="hud-weather-time">
                  {WEATHER_LABELS[weather.id]}
                  {weather.temperatureC !== undefined ? ` ${weather.temperatureC.toFixed(0)}°C` : ''} · {formatClock24h(weather.timeOfDayHours)}
                </span>
              </div>
            </>
          )}

          <div className="dr-hud-divider" />

          <div
            className={`dr-cliff-box ${cliffStateClass}`}
            data-testid="hud-cliff-bar"
            aria-label="Cliff Edge Distance"
          >
            <div className="dr-cliff-header">
              <span className="dr-cliff-label">{t('hud.cliffDist', lang)}</span>
              <span className="dr-cliff-value dr-mono">
                {cliffFall ? 'OVER EDGE' : `${cliffDist.toFixed(2)} m`}
              </span>
            </div>
            <div
              className="dr-cliff-track"
              role="progressbar"
              aria-label="Cliff edge distance"
              aria-valuenow={Math.round(cliffBarPct)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="dr-cliff-fill" style={{ width: `${cliffBarPct}%` }} />
            </div>
          </div>

          {hudPrefs.showFps && (
            <>
              <div className="dr-hud-divider" />
              <div className="dr-hud-metric dr-hud-metric-telemetry">
                <span className="dr-hud-metric-label">Telemetry · {APP_VERSION}</span>
                <span className="dr-hud-fps" data-testid="hud-fps-badge">
                  {performance.frameGeneration?.active
                    ? `${performance.frameGeneration.presentedFps.toFixed(performance.frameGeneration.presentedFps < 10 ? 1 : 0)} pres · ${performance.frameGeneration.renderedFps.toFixed(performance.frameGeneration.renderedFps < 10 ? 1 : 0)} ren`
                    : `${performance.fps.toFixed(performance.fps < 10 ? 1 : 0)} FPS`} · {backendLabel}
                  {isDetailed ? ` · ${performance.drawCalls} dc` : ''}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="dr-hud-quick-actions" aria-label="HUD Quick Actions">
          {onToggleQuickWinch && (
            <button
              type="button"
              className={`dr-hud-icon-btn dr-winch-btn${tacticalStatus?.winchActive ? ' is-active' : tacticalStatus?.winchAvailable ? ' is-ready' : ''}`}
              data-testid="btn-quick-winch"
              disabled={!tacticalStatus?.winchActive && !tacticalStatus?.winchAvailable}
              onClick={() => {
                playUiSound('click');
                onToggleQuickWinch();
              }}
              title="Quick Winch (Shift+W)"
            >
              <span>
                {tacticalStatus?.winchActive
                  ? `WINCH ${tacticalStatus.winchRemainingS.toFixed(1)}s`
                  : tacticalStatus?.winchCooldownS && tacticalStatus.winchCooldownS > 0
                    ? `WINCH ${tacticalStatus.winchCooldownS.toFixed(0)}s`
                    : tacticalStatus?.winchAvailable
                      ? `WINCH ${Math.round(tacticalStatus.winchAnchorDistM)}m`
                      : 'WINCH'}
              </span>
            </button>
          )}
          <button
            type="button"
            className="dr-hud-icon-btn"
            data-testid="hud-camera-btn"
            onClick={onCycleCamera}
            title={`Cycle Camera (${k('cycle_camera')})`}
          >
            <IconCamera size={14} />
            <span>{CAMERA_LABELS[snapshot.cameraMode]}</span>
          </button>
          <button
            type="button"
            className="dr-hud-icon-btn"
            data-testid="hud-garage-btn"
            onClick={() => {
              playUiSound('click');
              onOpenGarage();
            }}
            title="Fleet Garage"
          >
            <IconGarage size={14} />
            <span>{t('menu.garage', lang)}</span>
          </button>
          {onOpenWorldMap && (
            <button
              type="button"
              className="dr-hud-icon-btn"
              data-testid="hud-map-btn"
              onClick={() => {
                playUiSound('click');
                onOpenWorldMap();
              }}
              title="World Map (M)"
            >
              <span>{t('hud.openMap', lang)}</span>
            </button>
          )}
          <button
            type="button"
            className="dr-hud-icon-btn"
            data-testid="hud-settings-btn"
            onClick={() => {
              playUiSound('click');
              onOpenSettings();
            }}
            title="Settings"
          >
            <IconSettings size={14} />
            <span>{t('menu.settings', lang)}</span>
          </button>
          {onOpenPhotoMode && (
            <button
              type="button"
              className="dr-hud-icon-btn"
              data-testid="hud-photo-btn"
              onClick={onOpenPhotoMode}
              title={`Photo mode (${k('photo_mode')})`}
            >
              Photo
            </button>
          )}
          <button
            type="button"
            className={`dr-hud-icon-btn ${audioMuted ? 'active' : ''}`}
            data-testid="hud-mute-btn"
            aria-pressed={audioMuted}
            onClick={onToggleAudioMute}
            title="Toggle Audio Mute"
          >
            <IconAudio muted={audioMuted} size={14} />
            <span>{audioMuted ? 'Muted' : 'Audio'}</span>
          </button>
          {graphicsPreset && onCycleGraphicsPreset && (
            <button
              type="button"
              className="dr-hud-icon-btn"
              data-testid="hud-quality-btn"
              onClick={onCycleGraphicsPreset}
              title="Cycle graphics quality preset"
            >
              {graphicsPreset}
            </button>
          )}
          <button
            type="button"
            className="dr-hud-icon-btn"
            data-testid="hud-hide-btn"
            onClick={onToggleHudHidden}
            title={`Hide HUD (${k('toggle_hud')})`}
          >
            Hide
          </button>
          <button
            type="button"
            className={`dr-hud-icon-btn ${devInspectorOpen ? 'active' : ''}`}
            data-testid="hud-inspector-btn"
            aria-pressed={devInspectorOpen}
            onClick={onToggleDevInspector}
            title={`Developer Inspector (${k('toggle_dev_inspector')})`}
          >
            QA
          </button>
          {onOpenRecovery &&
            (cliffDanger || Math.abs(vehicle.rollDeg) > 25 || Math.abs(vehicle.pitchDeg) > 32) && (
              <button
                type="button"
                className="dr-hud-icon-btn"
                data-testid="hud-recovery-btn"
                onClick={onOpenRecovery}
                title="Recovery Options (R)"
              >
                Rescue
              </button>
            )}
          <button
            type="button"
            className="dr-hud-icon-btn dr-hud-menu-primary"
            data-testid="hud-menu-btn"
            onClick={onOpenMenu}
            title="Pause / Menu (Esc)"
          >
            <IconMenu size={14} />
            <span>Menu</span>
          </button>
        </div>
      </div>

      {/* Reserved Upper-Center Warning Band (never overlaps central vanishing point) */}
      <div className="dr-hud-warning-band" aria-live="polite">
        {activeDisaster &&
          (activeDisaster.phase === 'warning' ||
            activeDisaster.phase === 'active' ||
            (activeDisaster.phase === 'aftermath' && activeDisaster.distanceAheadM < 36)) && (
            <div
              className={`dr-disaster-alert-banner is-${activeDisaster.phase}`}
              role="alert"
              data-testid="hud-disaster-alert"
            >
              <IconHazard size={15} />
              <div className="dr-disaster-alert-body">
                <span className="dr-disaster-alert-headline">{activeDisaster.headline}</span>
                <span className="dr-disaster-alert-advisory">{activeDisaster.advisory}</span>
              </div>
              {activeDisaster.distanceAheadM > 1 && (
                <span className="dr-disaster-alert-dist dr-mono">
                  {Math.round(activeDisaster.distanceAheadM)} m
                </span>
              )}
            </div>
          )}
        {tacticalStatus?.activeHazard && !cliffFall && (
          <div
            className={`dr-tactical-hazard-pill${tacticalStatus.activeHazard.inCleanLine ? ' is-clean' : ''}`}
            role="status"
            data-testid="hud-tactical-hazard"
          >
            <IconHazard size={14} />
            <span>
              <strong>{tacticalStatus.activeHazard.name}</strong> · {tacticalStatus.activeHazard.advisory}
              {tacticalStatus.activeHazard.inCleanLine ? ' · CLEAN LINE' : ''}
            </span>
          </div>
        )}
        {tacticalStatus && (tacticalStatus.skillCombo.comboPoints > 0 || tacticalStatus.skillCombo.justBankedCr > 0 || tacticalStatus.skillCombo.comboLostFlash) && (
          <div
            className={`dr-skill-combo-pill${tacticalStatus.skillCombo.comboLostFlash ? ' is-lost' : tacticalStatus.skillCombo.justBankedCr > 0 ? ' is-banked' : ''}`}
            data-testid="hud-skill-combo"
          >
            {tacticalStatus.skillCombo.comboLostFlash ? (
              <span>COMBO LOST</span>
            ) : tacticalStatus.skillCombo.justBankedCr > 0 && tacticalStatus.skillCombo.comboPoints === 0 ? (
              <span>BANKED +{tacticalStatus.skillCombo.justBankedCr} CR</span>
            ) : (
              <>
                <span className="dr-skill-label">{tacticalStatus.skillCombo.activeSkillLabel ?? 'SKILL CHAIN'}</span>
                <span className="dr-mono dr-skill-score">
                  {tacticalStatus.skillCombo.comboPoints} × {tacticalStatus.skillCombo.comboMultiplier.toFixed(1)}
                </span>
                <span className="dr-skill-timer">
                  <span style={{ width: `${tacticalStatus.skillCombo.bankTimerPct}%` }} />
                </span>
              </>
            )}
          </div>
        )}
        {cliffFall && (
          <div className="dr-cliff-fall-banner" role="alert" data-testid="hud-cliff-fall-warning">
            <IconHazard size={16} />
            <span>OFF CLIFF EDGE — BRAKE AND STEER TOWARD MOUNTAIN WALL</span>
            {onOpenRecovery && (
              <button
                type="button"
                className="dr-btn dr-btn-amber-outline dr-btn-sm"
                data-testid="hud-cliff-rescue-btn"
                style={{ pointerEvents: 'auto' }}
                onClick={onOpenRecovery}
              >
                Rescue (R)
              </button>
            )}
          </div>
        )}
        {!cliffFall && blockedNotice && (
          <div className="dr-notice-pill is-warn" role="status" data-testid="hud-blocked-notice">
            <IconHazard size={14} />
            <span>{blockedNotice.message}</span>
          </div>
        )}
        {actionFeedback && (
          <div
            key={actionFeedback.id}
            className={`dr-notice-pill ${actionFeedback.severity === 'warn' ? 'is-warn' : 'is-info'}`}
            role="status"
            data-testid="hud-action-feedback"
          >
            <span>{actionFeedback.message}</span>
          </div>
        )}
        {swUpdatePending && (
          <div className="dr-notice-pill is-info" role="status" data-testid="hud-update-pending">
            <span>New build ready — updates cleanly when you pause</span>
          </div>
        )}
      </div>

      {/* Middle Row: Left Mission / Radio Feed */}
      <div className="dr-hud-middle-row">
        <div className="dr-hud-left-feed">
          {!isMinimal && minimap && (
            <Minimap
              minimap={minimap}
              vehicleWorldPos={playerPose.worldPos}
              nextStopName={nextStopName}
              onClick={onOpenWorldMap}
            />
          )}
          {gamepadConnected && !isMinimal && (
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
              <div style={{ fontSize: 12, opacity: 0.9, marginTop: 6, marginBottom: 4 }}>
                {autoNextCancelled
                  ? `Next route ready: #${String(nextMapNumber).padStart(3, '0')} ${nextLevel.name}`
                  : `Auto-advancing to Map #${String(nextMapNumber).padStart(3, '0')} ${nextLevel.name} in ${autoNextCountdownS}s…`}
              </div>
              <div className="dr-mission-banner-actions">
                <button
                  type="button"
                  className="dr-btn dr-btn-primary dr-btn-sm"
                  data-testid="btn-next-map-auto"
                  onClick={advanceToNextMapNow}
                >
                  Next Map →
                </button>
                {!autoNextCancelled && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    onClick={() => setAutoNextCancelled(true)}
                  >
                    Stay Here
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

          {!isMinimal && visibleAlerts.length > 0 && (
            <div className="dr-alert-list" aria-label="Dispatcher and Co-Driver Alerts" aria-live="polite">
              {visibleAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`dr-alert-item ${alert.severity}`}
                  data-testid="hud-alert-item"
                >
                  <div className="dr-alert-speaker">{alert.speaker}</div>
                  <div>{alert.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Desktop Instrument Cluster (hidden on coarse touch where MobileTouchControls renders the centered compact cluster) */}
      <div className="dr-hud-bottom-row">
        <InstrumentPanel
          key={isCab ? 'cab-controls' : 'driving-controls'}
          className={isCab ? 'dr-cab-controls' : 'dr-driving-controls'}
          data-testid={isCab ? 'cab-controls' : undefined}
        >
          {isCab && <summary className="dr-btn dr-cab-controls-toggle">Vehicle controls</summary>}
          <div className="dr-cluster" aria-label="Vehicle Instrument Cluster">
            <div className="dr-cluster-vehicle">
              <span className="dr-cluster-vehicle-name">
                {vehicleSpec ? `${vehicleSpec.brand} ${vehicleSpec.name}` : vehicle.vehicleId}
              </span>
              <span className="dr-cluster-vehicle-meta">
                {vehicle.driveHand}
                {vehicleSpec ? ` · ${vehicleSpec.drivetrain}` : ''}
              </span>
            </div>

            <div className="dr-cluster-primary">
              <div className="dr-speed-block">
                <span className="dr-speed-num dr-mono" data-testid="hud-speed-value">
                  {speedDisplay}
                </span>
                <span className="dr-speed-unit">{speedUnitLabel}</span>
              </div>

              <div className="dr-rpm-wrap">
                <div className="dr-rpm-head">
                  <span>RPM</span>
                  <span className="dr-mono">{Math.round(vehicle.rpm)}</span>
                </div>
                <div
                  className="dr-rpm-track"
                  role="progressbar"
                  aria-label="Engine RPM"
                  aria-valuenow={Math.round(vehicle.rpm)}
                  aria-valuemin={0}
                  aria-valuemax={redlineRpm}
                >
                  <div
                    className={`dr-rpm-fill${rpmPct > 88 ? ' is-redline' : ''}`}
                    style={{ width: `${rpmPct}%` }}
                  />
                </div>
              </div>

              <div className="dr-gear-group">
                {onGearDown && (
                  <button
                    type="button"
                    className="dr-gear-step-btn"
                    data-testid="hud-gear-down"
                    aria-label={`Shift gear down (${k('gear_down')})`}
                    title={`Shift down (${k('gear_down')})`}
                    onClick={onGearDown}
                  >
                    <IconChevronDown size={12} />
                  </button>
                )}
                <div className="dr-gear-box dr-mono" data-testid="hud-gear-value" title="Current Gear">
                  {formatGear(vehicle.gear)}
                </div>
                {onGearUp && (
                  <button
                    type="button"
                    className="dr-gear-step-btn"
                    data-testid="hud-gear-up"
                    aria-label={`Shift gear up (${k('gear_up')})`}
                    title={`Shift up (${k('gear_up')})`}
                    onClick={onGearUp}
                  >
                    <IconChevronUp size={12} />
                  </button>
                )}
              </div>
            </div>

            {!isMinimal && (
              <div className="dr-cluster-gauges">
                <div className="dr-mini-gauge">
                  <span className="dr-mini-gauge-label">{t('hud.fuel', lang)}</span>
                  <span
                    className={`dr-mini-gauge-val dr-mono${vehicle.fuelPct < 15 ? ' is-danger' : ''}`}
                  >
                    {Math.round(vehicle.fuelPct)}%
                  </span>
                </div>
                <div className="dr-mini-gauge">
                  <span className="dr-mini-gauge-label">
                    Brake
                  </span>
                  <span
                    className={`dr-mini-gauge-val dr-mono${
                      vehicle.brakeHeatPct > 80 ? ' is-danger' : vehicle.brakeHeatPct > 55 ? ' is-warn' : ''
                    }`}
                  >
                    {Math.round(vehicle.brakeHeatPct)}%
                  </span>
                </div>
                <div className="dr-mini-gauge">
                  <span className="dr-mini-gauge-label">{t('hud.airPressure', lang)}</span>
                  <span
                    className={`dr-mini-gauge-val dr-mono${vehicle.airPressurePsi < 65 ? ' is-danger' : ''}`}
                  >
                    {Math.round(vehicle.airPressurePsi)}
                  </span>
                </div>
                <div className="dr-mini-gauge">
                  <span className="dr-mini-gauge-label">Body</span>
                  <span
                    className={`dr-mini-gauge-val dr-mono${vehicle.damage.overallPct < 45 ? ' is-danger' : ''}`}
                  >
                    {Math.round(vehicle.damage.overallPct)}%
                  </span>
                </div>
              </div>
            )}

            {!isMinimal && (
              <div className="dr-pill-grid" aria-label="Drivetrain and Cabin Controls">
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
                  className={`dr-pill ${vehicle.retarderActive ? 'on' : ''}`}
                  data-testid="pill-retarder"
                  aria-pressed={vehicle.retarderActive}
                  aria-label={`Retarder (${k('toggle_retarder')})`}
                  title={`Retarder (${k('toggle_retarder')})`}
                  onClick={onToggleRetarder}
                >
                  RET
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
                <button
                  type="button"
                  className={`dr-pill ${vehicle.headlights ? 'on' : ''}`}
                  data-testid="pill-lights"
                  aria-pressed={vehicle.headlights}
                  aria-label={`Headlights (${k('toggle_headlights')})`}
                  title={`Headlights (${k('toggle_headlights')})`}
                  onClick={onToggleHeadlights}
                >
                  LIGHTS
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
                  WIPERS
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
                    <IconChevronLeft size={12} />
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
                    <IconChevronRight size={12} />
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
                    HAZ
                  </button>
                )}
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
                    DOORS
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
                  {vehicle.driveHand}
                </button>
              </div>
            )}
          </div>
        </InstrumentPanel>
      </div>
    </div>
  );
});
