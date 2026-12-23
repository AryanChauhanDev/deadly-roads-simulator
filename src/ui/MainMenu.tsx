import React, { useEffect, useMemo, useState } from 'react';
import type {
  LevelId,
  LevelSpec,
  MissionRating,
  MissionSpec,
  SaveGameV1,
  VehicleSpec,
  WeatherId,
} from '../schemas/index.ts';
import {
  EXTREME_MAPS_100,
  LEVELS,
  getExtremeMapNumber,
  resolveSelectedLevel,
  selectLevelAndReload,
} from '../world/LevelCatalog.ts';
import { LEVEL_TACTICAL_HAZARDS } from '../world/TacticalHazards.ts';
import { generateLevelRoadGraph } from '../world/LevelRouteGenerator.ts';
import {
  formatActionPrimaryKey,
  INPUT_ACTION_REGISTRY,
  loadKeyBindings,
  type KeyBindingMap,
} from '../engine/InputActionRegistry.ts';
import { computeDriverProgression } from './progression.ts';
import { resolveMissionDisplayForLevel } from './hudPreferences.ts';
import { APP_VERSION } from '../version.ts';
import { IconGarage, IconSettings } from './Icons.tsx';
import { t, useAppLanguage, type AppLanguage } from './i18n.ts';
import { playUiSound } from '../audio/UiAudioSystem.ts';

const WEATHER_LABELS: Record<WeatherId, string> = {
  clear: 'Clear',
  fog: 'Fog',
  rain: 'Rain',
  storm: 'Storm',
};
const DIFFICULTY_LABELS = ['', 'Gentle', 'Moderate', 'Hard', 'Severe', 'Extreme'] as const;

const LEVEL_LENGTH_KM = new Map<LevelId, number>(
  LEVELS.map((level) => [level.id, generateLevelRoadGraph(level).totalMainLengthM / 1000]),
);

function getLevelLengthKm(level: LevelSpec): string {
  const cached = LEVEL_LENGTH_KM.get(level.id);
  if (typeof cached === 'number') return cached.toFixed(1);
  return (level.route.lengthScale * 5.2).toFixed(1);
}

function getLevelPrecipLabel(level: LevelSpec): string {
  if (level.precipitation === 'snow') return 'Snowfall';
  if (level.precipitation === 'dust') return 'Dust Haze';
  return WEATHER_LABELS[level.weather];
}

function getLevelMetaShort(level: LevelSpec): string {
  const season = level.season[0].toUpperCase() + level.season.slice(1);
  return `${getLevelPrecipLabel(level)} · ${season} · ${getLevelLengthKm(level)} km`;
}

function getLevelMetaFull(level: LevelSpec): string {
  const hazardCount = (LEVEL_TACTICAL_HAZARDS[level.id] ?? []).length;
  const hPart = hazardCount > 0 ? ` · ${hazardCount} hazards` : '';
  return `${getLevelMetaShort(level)}${hPart} · ${DIFFICULTY_LABELS[level.difficulty]}`;
}

export interface MainMenuProps {
  saveGame: SaveGameV1;
  vehicles: readonly VehicleSpec[];
  missions: readonly MissionSpec[];
  isPausedInGame?: boolean;
  activeLevelId?: LevelId;
  onSelectLevel?: (levelId: LevelId) => void;
  onContinue: () => void;
  onStartMission: (missionId: string) => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onOpenWorldMap?: () => void;
  onOpenTutorial?: () => void;
  language?: AppLanguage;
}

type MenuTab = 'drive' | 'contracts' | 'controls';
type RouteFilter = 'core' | 'all100';

function getRatingClass(rating: MissionRating | undefined): string {
  if (!rating) return 'dr-rating-pill dr-rating-pill-status';
  return `dr-rating-pill rating-${rating}`;
}

function formatParTime(seconds: number): string {
  const mins = Math.round(seconds / 60);
  return `Par ${mins} min`;
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, value));
}

const IconRidgeMark: React.FC = () => (
  <svg
    width="26"
    height="26"
    viewBox="0 0 28 28"
    fill="none"
    aria-hidden="true"
    focusable="false"
    className="dr-brand-emblem"
  >
    <path d="M2 22L10.5 7L16.5 16L20 11L26 22H2Z" stroke="#D6A75E" strokeWidth="2" strokeLinejoin="round" />
    <path d="M6.5 22L13 13.5L15.5 17.5L19.5 13L22.5 22" fill="rgba(214,167,94,0.18)" />
    <path d="M2 22H26" stroke="#F1EBDD" strokeWidth="1.6" strokeLinecap="round" opacity="0.72" />
  </svg>
);

const IconCompassNav: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <polygon points="15.5 8.5 13.4 13.4 8.5 15.5 10.6 10.6 15.5 8.5" />
  </svg>
);

const IconContractNav: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="3.5" width="14" height="17" rx="2" />
    <path d="M9 8.5h6M9 12.5h6M9 16.5h4" />
  </svg>
);

const IconMapNav: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5V6.5z" />
    <path d="M9 4v13.5M15 6.5V20" />
  </svg>
);

const IconControlsNav: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="6.5" width="19" height="11" rx="2.5" />
    <path d="M6.5 10.5h.01M10 10.5h.01M13.5 10.5h.01M17 10.5h.01M7.5 14h9" />
  </svg>
);

const IconGuideNav: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M9.6 9.4a2.6 2.6 0 1 1 4.1 2.2c-.9.6-1.7 1.1-1.7 2.2M12 17h.01" />
  </svg>
);

export const MainMenu: React.FC<MainMenuProps> = ({
  saveGame,
  vehicles,
  missions,
  isPausedInGame = false,
  activeLevelId,
  onSelectLevel,
  onContinue,
  onStartMission,
  onOpenGarage,
  onOpenSettings,
  onOpenWorldMap,
  onOpenTutorial,
  language,
}) => {
  const [lang] = useAppLanguage(language);
  const [tab, setTab] = useState<MenuTab>('drive');
  const [routeDrawerOpen, setRouteDrawerOpen] = useState(false);
  const [routeFilter, setRouteFilter] = useState<RouteFilter>('core');
  const [expeditionQuery, setExpeditionQuery] = useState('');
  const [keyBindings, setKeyBindings] = useState<KeyBindingMap>(loadKeyBindings);

  useEffect(() => {
    const sync = () => setKeyBindings(loadKeyBindings());
    window.addEventListener('dr-keybindings-changed', sync);
    return () => window.removeEventListener('dr-keybindings-changed', sync);
  }, []);

  const activeLevel =
    EXTREME_MAPS_100.find((l) => l.id === (activeLevelId ?? resolveSelectedLevel().id)) ?? LEVELS[0];
  const activeMapNumber = String(getExtremeMapNumber(activeLevel.id)).padStart(3, '0');

  const allFilteredMaps = useMemo(() => {
    const q = expeditionQuery.trim().toLowerCase();
    if (!q) return EXTREME_MAPS_100;
    return EXTREME_MAPS_100.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.regionLabel.toLowerCase().includes(q) ||
        m.environment.toLowerCase().includes(q) ||
        m.weather.toLowerCase().includes(q) ||
        m.season.toLowerCase().includes(q),
    );
  }, [expeditionQuery]);

  const handleSelectLevel = (levelId: LevelId) => {
    if (levelId === activeLevel.id) return;
    playUiSound('confirm');
    if (onSelectLevel) onSelectLevel(levelId);
    else selectLevelAndReload(levelId);
  };

  const selectedVehicle =
    vehicles.find((v) => v.id === saveGame.selectedVehicleId) ?? vehicles[0] ?? null;

  const cargoMission = missions.find((m) => m.type === 'cargo') ?? missions[0];
  const passengerMission = missions.find((m) => m.type === 'passenger') ?? missions[1];
  const freeRoamMission = missions.find((m) => m.type === 'free_roam') ?? missions[2];

  const cargoId = cargoMission?.id ?? 'mission-baltal-supply-run';
  const passengerId = passengerMission?.id ?? 'mission-zoji-ridge-express';
  const freeRoamId = freeRoamMission?.id ?? 'mission-himalayan-free-roam';

  const cargoDisplay = cargoMission ? resolveMissionDisplayForLevel(cargoMission, activeLevel) : null;
  const passengerDisplay = passengerMission
    ? resolveMissionDisplayForLevel(passengerMission, activeLevel)
    : null;
  const freeRoamDisplay = freeRoamMission
    ? resolveMissionDisplayForLevel(freeRoamMission, activeLevel)
    : null;

  const cargoRating = saveGame.bestMissionRatings[cargoId];
  const passengerRating = saveGame.bestMissionRatings[passengerId];
  const freeRoamCompleted = saveGame.completedMissionIds.includes(freeRoamId);

  const selectedHealthPct = selectedVehicle
    ? Math.round(saveGame.vehicleHealth[selectedVehicle.id]?.overallPct ?? 100)
    : 100;
  const selectedFuelPct = selectedVehicle
    ? Math.round(saveGame.vehicleFuelPct[selectedVehicle.id] ?? 100)
    : 100;
  const driveHand =
    saveGame.vehicleCustomizations[saveGame.selectedVehicleId]?.driveHand ??
    selectedVehicle?.defaultDriveHand ??
    'RHD';
  const progression = computeDriverProgression(saveGame);
  const fleetCounts = {
    truck: vehicles.filter((v) => v.category === 'truck').length,
    bus: vehicles.filter((v) => v.category === 'bus').length,
    tractor: vehicles.filter((v) => v.category === 'tractor').length,
  };

  const controlItems = INPUT_ACTION_REGISTRY.filter(
    (a) => a.category !== 'system' || a.id === 'toggle_pause',
  );

  const activeHazardCount = (LEVEL_TACTICAL_HAZARDS[activeLevel.id] ?? []).length;

  return (
    <div className="dr-menu-overlay dr-ecc-overlay" role="dialog" aria-modal="true" aria-label="Main Menu">
      {/* Subtle authoritative version marker — single source: src/version.ts */}
      <div className="dr-version-marker" data-testid="app-version">
        {APP_VERSION}
      </div>

      {/* Top Expedition Command Header (floats over sky, preserves full 3D view) */}
      <header className="dr-ecc-topbar">
        <div className="dr-ecc-brand">
          <IconRidgeMark />
          <div className="dr-ecc-brand-text">
            <h1 className="dr-ecc-title">
              Deadly <span className="dr-ecc-title-accent">Roads</span>
            </h1>
            <span className="dr-ecc-classification">World Truck &amp; Bus Simulator</span>
          </div>
        </div>

        <nav className="dr-ecc-nav" aria-label="Primary navigation">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'drive'}
            data-testid="menu-tab-drive"
            className={`dr-ecc-nav-btn ${tab === 'drive' ? 'is-active' : ''}`}
            onClick={() => {
              playUiSound('click');
              setTab('drive');
            }}
          >
            <IconCompassNav />
            <span>Expeditions</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'contracts'}
            data-testid="menu-tab-contracts"
            className={`dr-ecc-nav-btn ${tab === 'contracts' ? 'is-active' : ''}`}
            onClick={() => {
              playUiSound('click');
              setTab('contracts');
            }}
          >
            <IconContractNav />
            <span>{t('menu.contracts', lang)}</span>
          </button>

          <button
            type="button"
            className="dr-ecc-nav-btn"
            data-testid="btn-open-garage"
            onClick={() => {
              playUiSound('click');
              onOpenGarage();
            }}
          >
            <IconGarage size={15} />
            <span>{t('menu.garage', lang)}</span>
            <span className="dr-ecc-nav-count dr-mono">{vehicles.length}</span>
          </button>

          {onOpenWorldMap && (
            <button
              type="button"
              className="dr-ecc-nav-btn"
              data-testid="btn-open-world-map"
              onClick={() => {
                playUiSound('click');
                onOpenWorldMap();
              }}
            >
              <IconMapNav />
              <span>{t('menu.worldMap', lang)}</span>
            </button>
          )}
        </nav>

        <div className="dr-ecc-topbar-right">
          <div className="dr-ecc-player-pill">
            <span className="dr-ecc-credits dr-mono" data-testid="menu-credits">
              {saveGame.credits.toLocaleString()} CR
            </span>
            <span className="dr-ecc-sep" aria-hidden="true" />
            <span className="dr-ecc-rank" data-testid="menu-driver-level">
              Lv {progression.level} · {progression.title}
            </span>
          </div>

          <div className="dr-ecc-util-icons">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'controls'}
              data-testid="menu-tab-controls"
              className={`dr-ecc-icon-btn ${tab === 'controls' ? 'is-active' : ''}`}
              title="Controls"
              aria-label="Controls"
              onClick={() => {
                playUiSound('click');
                setTab(tab === 'controls' ? 'drive' : 'controls');
              }}
            >
              <IconControlsNav />
            </button>
            {onOpenTutorial && (
              <button
                type="button"
                className="dr-ecc-icon-btn"
                data-testid="btn-open-tutorial"
                title="Guide"
                aria-label="Guide"
                onClick={() => {
                  playUiSound('click');
                  onOpenTutorial();
                }}
              >
                <IconGuideNav />
              </button>
            )}
            <button
              type="button"
              className="dr-ecc-icon-btn"
              data-testid="btn-open-settings"
              title={t('menu.settings', lang)}
              aria-label={t('menu.settings', lang)}
              onClick={() => {
                playUiSound('click');
                onOpenSettings();
              }}
            >
              <IconSettings size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Grid — Left Command Dock (<= 31% width), Right 69%+ Open 3D World */}
      <div className="dr-ecc-stage">
        <aside className="dr-ecc-dock" key={tab}>
          {tab === 'drive' && (
            <div className="dr-ecc-dock-inner">
              {/* Featured Active Expedition */}
              <section
                className="dr-ecc-featured"
                style={{ '--dr-level-accent': activeLevel.accentHex } as React.CSSProperties}
                aria-label="Featured Expedition"
              >
                <div className="dr-ecc-featured-swatch" aria-hidden="true" style={{ background: `linear-gradient(90deg, ${activeLevel.cardGradient[0]}, ${activeLevel.cardGradient[1]})` }} />
                <div className="dr-ecc-featured-head">
                  <span className="dr-ecc-region">
                    Map #{activeMapNumber} · {activeLevel.regionLabel}
                  </span>
                  <span className="dr-ecc-status-tag">
                    {DIFFICULTY_LABELS[activeLevel.difficulty]}
                  </span>
                </div>
                <h2 className="dr-ecc-featured-title">{activeLevel.name}</h2>
                <p className="dr-ecc-featured-route">
                  {activeLevel.route.nodeNames[0]} → {activeLevel.route.nodeNames[5]}
                </p>
                <div className="dr-ecc-featured-stats dr-mono">
                  <span>{getLevelLengthKm(activeLevel)} km</span>
                  <span>{getLevelPrecipLabel(activeLevel)}</span>
                  <span>{activeLevel.season[0].toUpperCase() + activeLevel.season.slice(1)}</span>
                  {activeHazardCount > 0 && <span>{activeHazardCount} hazards</span>}
                </div>
              </section>

              {/* HERO PRIMARY CTA */}
              <button
                type="button"
                className="dr-ecc-hero-cta"
                data-testid="btn-continue"
                onClick={() => {
                  playUiSound('confirm');
                  onContinue();
                }}
              >
                <span className="dr-ecc-hero-cta-label">
                  {isPausedInGame ? 'Resume Drive' : 'Continue Journey'}
                </span>
                <span className="dr-ecc-hero-cta-arrow" aria-hidden="true">→</span>
              </button>

              {/* Expedition Launch Modes */}
              <nav className="dr-ecc-modes" aria-label="Expedition Modes">
                <button
                  type="button"
                  className="dr-ecc-mode-row"
                  data-testid="btn-mission-cargo"
                  onClick={() => onStartMission(cargoId)}
                >
                  <span className="dr-ecc-mode-idx dr-mono">01</span>
                  <span className="dr-ecc-mode-body">
                    <span className="dr-ecc-mode-title">
                      {cargoDisplay?.title ?? 'Baltal Supply Run'}
                    </span>
                    <span className="dr-ecc-mode-meta dr-mono">
                      {cargoMission
                        ? `+${cargoMission.rewardCredits.toLocaleString()} CR · ${formatParTime(cargoMission.parTimeS)} · Truck`
                        : 'Cargo · Truck'}
                    </span>
                  </span>
                  <span
                    className={getRatingClass(cargoRating)}
                    data-testid="rating-cargo"
                  >
                    {cargoRating ?? 'READY'}
                  </span>
                </button>

                <button
                  type="button"
                  className="dr-ecc-mode-row"
                  data-testid="btn-mission-passenger"
                  onClick={() => onStartMission(passengerId)}
                >
                  <span className="dr-ecc-mode-idx dr-mono">02</span>
                  <span className="dr-ecc-mode-body">
                    <span className="dr-ecc-mode-title">
                      {passengerDisplay?.title ?? 'Zoji Ridge Express'}
                    </span>
                    <span className="dr-ecc-mode-meta dr-mono">
                      {passengerMission
                        ? `+${passengerMission.rewardCredits.toLocaleString()} CR · ${passengerMission.passengerCount} pax · Bus`
                        : 'Passenger · Bus'}
                    </span>
                  </span>
                  <span
                    className={getRatingClass(passengerRating)}
                    data-testid="rating-passenger"
                  >
                    {passengerRating ?? 'READY'}
                  </span>
                </button>

                <button
                  type="button"
                  className="dr-ecc-mode-row"
                  data-testid="btn-free-roam"
                  onClick={() => onStartMission(freeRoamId)}
                >
                  <span className="dr-ecc-mode-idx dr-mono">03</span>
                  <span className="dr-ecc-mode-body">
                    <span className="dr-ecc-mode-title">
                      {freeRoamDisplay?.title ?? 'Free Roam'}
                    </span>
                    <span className="dr-ecc-mode-meta">
                      Open route · Auto-advances to next pass at summit
                    </span>
                  </span>
                  <span className="dr-badge">{freeRoamCompleted ? 'CLEARED' : 'OPEN'}</span>
                </button>
              </nav>

              {/* Active Vehicle Compact Identity Strip */}
              {selectedVehicle && (
                <section className="dr-ecc-rig" data-testid="menu-fleet-count" aria-label="Active vehicle">
                  <div className="dr-ecc-rig-top" data-testid="menu-selected-vehicle">
                    <div className="dr-ecc-rig-name-wrap">
                      <span className="dr-ecc-rig-label">Active Rig</span>
                      <span className="dr-ecc-rig-name">{selectedVehicle.name}</span>
                    </div>
                    <span className="dr-badge dr-badge-amber dr-mono">
                      {selectedVehicle.drivetrain} · {driveHand}
                    </span>
                  </div>
                  <div className="dr-ecc-rig-bars">
                    <div className="dr-ecc-mini-bar">
                      <span>Body</span>
                      <span className="dr-progress-bar" role="progressbar" aria-label="Vehicle body integrity" aria-valuenow={selectedHealthPct} aria-valuemin={0} aria-valuemax={100}>
                        <span className={`dr-progress-fill${selectedHealthPct < 45 ? ' is-danger' : ''}`} style={{ width: `${clampPct(selectedHealthPct)}%`, display: 'block' }} />
                      </span>
                      <span className="dr-mono">{selectedHealthPct}%</span>
                    </div>
                    <div className="dr-ecc-mini-bar">
                      <span>Fuel</span>
                      <span className="dr-progress-bar" role="progressbar" aria-label="Fuel level" aria-valuenow={selectedFuelPct} aria-valuemin={0} aria-valuemax={100}>
                        <span className={`dr-progress-fill${selectedFuelPct < 15 ? ' is-danger' : ''}`} style={{ width: `${clampPct(selectedFuelPct)}%`, display: 'block' }} />
                      </span>
                      <span className="dr-mono">{selectedFuelPct}%</span>
                    </div>
                  </div>
                  <div className="dr-ecc-rig-specs dr-mono">
                    <span>{selectedVehicle.category.toUpperCase()}</span>
                    <span>{selectedVehicle.powerHp} HP</span>
                    <span>{selectedVehicle.torqueNm} Nm</span>
                    <span>{fleetCounts.truck}T · {fleetCounts.bus}B · {fleetCounts.tractor}Tr</span>
                  </div>
                </section>
              )}

              {/* Compact Route Browser Toggle */}
              <button
                type="button"
                className={`dr-ecc-routes-toggle ${routeDrawerOpen && routeFilter === 'all100' ? 'is-open' : ''}`}
                data-testid="btn-toggle-route-browser"
                onClick={() => {
                  playUiSound('click');
                  if (routeDrawerOpen && routeFilter === 'all100') {
                    setRouteDrawerOpen(false);
                    setRouteFilter('core');
                  } else {
                    setRouteFilter('all100');
                    setRouteDrawerOpen(true);
                  }
                }}
              >
                <span>Browse All {EXTREME_MAPS_100.length} Maps (001–100)</span>
                <span className="dr-mono">{routeDrawerOpen && routeFilter === 'all100' ? 'Hide ↓' : 'Open ↑'}</span>
              </button>
            </div>
          )}

          {tab === 'contracts' && (
            <div className="dr-ecc-dock-inner dr-ecc-scroll-panel" data-testid="menu-contracts-board">
              <div className="dr-ecc-panel-head">
                <span className="dr-menu-section-label">Active Corridor · {activeLevel.regionLabel}</span>
                <span className="dr-ecc-region dr-mono">{missions.length} contracts</span>
              </div>
              <div className="dr-menu-contracts-wrap">
                {missions.map((mission) => {
                  const rating = saveGame.bestMissionRatings[mission.id];
                  const done = saveGame.completedMissionIds.includes(mission.id);
                  const display = resolveMissionDisplayForLevel(mission, activeLevel);
                  return (
                    <button
                      key={mission.id}
                      type="button"
                      className="dr-contract-row"
                      data-testid={`contract-${mission.id}`}
                      onClick={() => onStartMission(mission.id)}
                    >
                      <span className="dr-contract-main">
                        <span className="dr-contract-title">{display.title}</span>
                        <span className="dr-contract-sub">
                          {display.routeLabel}
                          {mission.requiredCategory
                            ? ` · requires ${mission.requiredCategory}`
                            : ' · any vehicle'}
                        </span>
                      </span>
                      <span className="dr-contract-side dr-mono">
                        +{mission.rewardCredits.toLocaleString()} CR
                        <span className={getRatingClass(rating)}>
                          {rating ?? (done ? 'CLEARED' : 'READY')}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="dr-menu-progression-strip" data-testid="menu-progression">
                <div className="dr-row-between">
                  <span className="dr-menu-section-label">Driver Career</span>
                  <span className="dr-badge dr-badge-amber">LEVEL {progression.level}</span>
                </div>
                <div
                  className="dr-progress-bar"
                  role="progressbar"
                  aria-label="Experience to next level"
                  aria-valuenow={Math.round(progression.progressPct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span className="dr-progress-fill" style={{ width: `${progression.progressPct}%`, display: 'block' }} />
                </div>
                <div className="dr-menu-note dr-mono">
                  {progression.xpIntoLevel} / {progression.xpForNextLevel} XP ·{' '}
                  {progression.completedContracts} contracts completed
                </div>
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="dr-ecc-dock-inner dr-ecc-scroll-panel" data-testid="menu-controls-reference">
              <div className="dr-row-between" style={{ marginBottom: 4 }}>
                <span className="dr-menu-section-label">Keyboard &amp; Gamepad Bindings</span>
                <button type="button" className="dr-btn dr-btn-sm" onClick={onOpenSettings}>
                  Remap
                </button>
              </div>
              <div className="dr-menu-controls-hint">
                {controlItems.map((action) => (
                  <div key={action.id} className="dr-control-ref-row">
                    <span className="dr-kbd">{formatActionPrimaryKey(keyBindings, action.id)}</span>
                    <span className="dr-control-ref-label">{action.label}</span>
                    {action.gamepadHint && (
                      <span className="dr-control-ref-pad dr-mono">{action.gamepadHint}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Bottom Expedition Shelf — Core 12 carousel by default, expandable All-100 drawer */}
        {tab === 'drive' && (
          <section className={`dr-ecc-shelf ${routeDrawerOpen ? 'is-expanded' : ''}`} aria-label="Expedition routes">
            <div className="dr-ecc-shelf-head">
              <div className="dr-ecc-shelf-tabs">
                <button
                  type="button"
                  className={`dr-ecc-shelf-tab ${routeFilter === 'core' ? 'is-active' : ''}`}
                  onClick={() => {
                    playUiSound('click');
                    setRouteFilter('core');
                    setRouteDrawerOpen(false);
                  }}
                >
                  Featured ({LEVELS.length})
                </button>
                <button
                  type="button"
                  className={`dr-ecc-shelf-tab ${routeFilter === 'all100' ? 'is-active' : ''}`}
                  onClick={() => {
                    playUiSound('click');
                    setRouteFilter('all100');
                    setRouteDrawerOpen(true);
                  }}
                >
                  All {EXTREME_MAPS_100.length} Maps ({allFilteredMaps.length})
                </button>
              </div>

              <div className="dr-ecc-shelf-controls">
                {routeFilter === 'all100' && (
                  <input
                    type="search"
                    value={expeditionQuery}
                    onChange={(e) => setExpeditionQuery(e.target.value)}
                    placeholder="Filter by pass, region, weather…"
                    aria-label="Search 88 extreme expedition maps"
                    className="dr-input dr-ecc-search"
                  />
                )}
                <button
                  type="button"
                  className="dr-ecc-shelf-minbtn dr-mono"
                  onClick={() => {
                    playUiSound('click');
                    if (routeDrawerOpen) {
                      setRouteDrawerOpen(false);
                      setRouteFilter('core');
                    } else {
                      setRouteFilter('all100');
                      setRouteDrawerOpen(true);
                    }
                  }}
                >
                  {routeDrawerOpen ? 'Collapse' : 'Show All 100'}
                </button>
              </div>
            </div>

            {routeFilter === 'core' ? (
              <div className="dr-ecc-carousel" role="radiogroup" aria-label="Select featured route environment">
                {LEVELS.map((level) => {
                  const isActive = level.id === activeLevel.id;
                  return (
                    <button
                      key={level.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      aria-label={`${level.name}, ${level.environment}, ${getLevelMetaFull(level)}${isActive ? ', current route' : ''}`}
                      data-testid={`level-${level.id}`}
                      className={`dr-ecc-route-card ${isActive ? 'is-active' : ''}`}
                      style={{ '--dr-level-accent': level.accentHex } as React.CSSProperties}
                      onClick={() => handleSelectLevel(level.id)}
                    >
                      <span
                        className="dr-ecc-route-swatch"
                        aria-hidden="true"
                        style={{ background: `linear-gradient(115deg, ${level.cardGradient[0]}, ${level.cardGradient[1]})` }}
                      />
                      <span className="dr-ecc-route-body">
                        <span className="dr-ecc-route-top">
                          <span className="dr-ecc-route-name">{level.name}</span>
                          {isActive && <span className="dr-ecc-current-dot" title="Active route" />}
                        </span>
                        <span className="dr-ecc-route-meta dr-mono">{getLevelMetaShort(level)}</span>
                        <span className="dr-level-diff" aria-hidden="true">
                          {[1, 2, 3, 4, 5].map((step) => (
                            <span key={step} className={step <= level.difficulty ? 'is-filled' : ''} />
                          ))}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div
              className={`dr-ecc-all100-grid ${routeFilter === 'all100' ? 'is-visible' : ''}`}
              data-testid="extreme-maps-88-grid"
            >
              {allFilteredMaps.map((m) => {
                const active = m.id === activeLevel.id;
                const estKm = getLevelLengthKm(m);
                const num = String(getExtremeMapNumber(m.id)).padStart(3, '0');
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`dr-ecc-100-card ${active ? 'is-active' : ''}`}
                    style={{ '--dr-level-accent': m.accentHex } as React.CSSProperties}
                    onClick={() => handleSelectLevel(m.id)}
                  >
                    <span className="dr-ecc-100-name">{m.name}</span>
                    <span className="dr-ecc-100-meta dr-mono">
                      #{num} · {m.regionLabel} · {estKm} km · {getLevelPrecipLabel(m)} · {m.season}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Minimal Bottom System Bar */}
      <footer className="dr-ecc-footer">
        <div className="dr-ecc-footer-hints">
          <span className="dr-menu-footer-kbd"><span className="dr-kbd">Esc</span> {isPausedInGame ? 'Resume' : 'Drive'}</span>
          <span className="dr-menu-footer-kbd"><span className="dr-kbd">F9</span> Inspector</span>
        </div>
        <span className="dr-menu-footer-save dr-ecc-footer-save dr-mono">Local IndexedDB save · {APP_VERSION}</span>
      </footer>
    </div>
  );
};
