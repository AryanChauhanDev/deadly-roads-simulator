import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { t, useAppLanguage, type AppLanguage } from './i18n.ts';
import { getSharedUiAudio, playUiSound } from '../audio/UiAudioSystem.ts';
import { startMenuMusic } from '../audio/menuMusic.ts';
import { loadHudPreferences } from './hudPreferences.ts';
import { ExitDialog } from './ExitDialog.tsx';
import { UpdateCard } from './storage/UpdateCard.tsx';
import { useMenuNavigation } from './useMenuNavigation.ts';
import { activeSlot } from '../storage/saveSlots.ts';
import { SaveSlotsScreen } from './SaveSlotsScreen.tsx';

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
  onSelectLevel: (levelId: LevelId) => void;
  onContinue: () => void;
  onStartMission: (missionId: string) => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onOpenWorldMap?: () => void;
  onOpenTutorial?: () => void;
  /** Pause menu only: open the recovery dispatch for the current drive. */
  onOpenRecovery?: () => void;
  /** Persists the save for "Exit game"; the entry is hidden without it. */
  onExitSave?: () => Promise<unknown>;
  onSwitchSaveSlot?: (slot: number) => Promise<void>;
  language?: AppLanguage;
}

type MenuTab = 'home' | 'saves' | 'drive' | 'contracts' | 'career' | 'controls';
type RouteFilter = 'core' | 'all100';

function getRatingClass(rating: MissionRating | undefined): string {
  if (!rating) return 'dr-rating-pill dr-rating-pill-status';
  return `dr-rating-pill rating-${rating}`;
}

function formatParTime(seconds: number): string {
  const mins = Math.round(seconds / 60);
  return `Par ${mins} min`;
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
  onSwitchSaveSlot,
  onOpenRecovery,
  onExitSave,
  language,
}) => {
  const [lang] = useAppLanguage(language);
  const [tab, setTab] = useState<MenuTab>('home');
  const [routeDrawerOpen, setRouteDrawerOpen] = useState(false);
  const [routeFilter, setRouteFilter] = useState<RouteFilter>('core');
  const [expeditionQuery, setExpeditionQuery] = useState('');
  const [keyBindings, setKeyBindings] = useState<KeyBindingMap>(loadKeyBindings);

  useEffect(() => {
    const sync = () => setKeyBindings(loadKeyBindings());
    window.addEventListener('dr-keybindings-changed', sync);
    return () => window.removeEventListener('dr-keybindings-changed', sync);
  }, []);

  const rootRef = useRef<HTMLDivElement>(null);
  const [exitOpen, setExitOpen] = useState(false);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const goBack = useCallback(() => {
    if (tabRef.current === 'home') return false;
    setTab('home');
    return true;
  }, []);
  useMenuNavigation(rootRef, goBack);
  useEffect(() => startMenuMusic(() => {
    const ui = getSharedUiAudio();
    // UI audio runs at 85% of the master volume; 0.64 is that value at the default master setting.
    return ui.isMuted() ? 0 : (ui.getVolume() / 0.64) * loadHudPreferences().musicVolume;
  }), []);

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
    onSelectLevel(levelId);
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
    <div ref={rootRef} className="dr-menu-overlay dr-mm" role="dialog" aria-modal="true" aria-label="Main Menu">
      <header className="dr-mm-brand">
        <IconRidgeMark />
        <div>
          <h1>Deadly <span>Roads</span></h1>
          <p>{isPausedInGame ? 'Paused' : <>World Truck &amp; Bus Simulator</>}</p>
        </div>
      </header>

      {exitOpen && onExitSave && <ExitDialog onSave={onExitSave} onCancel={() => setExitOpen(false)} />}

      {tab === 'home' && <UpdateCard onSaveNow={onExitSave} />}

      <nav className="dr-mm-list" aria-label="Primary navigation" hidden={tab !== 'home'}>
        <button type="button" className="dr-mm-item is-primary" data-testid="btn-continue" autoFocus
          onClick={() => { playUiSound('confirm'); onContinue(); }}>
          {isPausedInGame ? 'Resume Drive' : 'Continue'}
          <small>{activeLevel.name}</small>
        </button>
            {isPausedInGame && onOpenRecovery && (
              <button type="button" className="dr-mm-item" data-testid="menu-recovery" onClick={() => { playUiSound('click'); onOpenRecovery(); }}>Recovery &amp; Rescue</button>
            )}
            <button type="button" className="dr-mm-item" data-testid="menu-tab-drive" onClick={() => { playUiSound('click'); setTab('drive'); }}>Expeditions</button>
            {onSwitchSaveSlot && (
              <button type="button" className="dr-mm-item" data-testid="menu-tab-saves" onClick={() => { playUiSound('click'); setTab('saves'); }}>New / Load Game</button>
            )}
            <button type="button" className="dr-mm-item" data-testid="menu-tab-contracts" onClick={() => { playUiSound('click'); setTab('contracts'); }}>{t('menu.contracts', lang)}</button>
            <button type="button" className="dr-mm-item" data-testid="menu-tab-career" onClick={() => { playUiSound('click'); setTab('career'); }}>Career</button>
            <button type="button" className="dr-mm-item" data-testid="btn-open-garage" onClick={() => { playUiSound('click'); onOpenGarage(); }}>{t('menu.garage', lang)}</button>
        {onOpenWorldMap && (
            <button type="button" className="dr-mm-item" data-testid="btn-open-world-map" onClick={() => { playUiSound('click'); onOpenWorldMap(); }}>{t('menu.worldMap', lang)}</button>
        )}
            <button type="button" className="dr-mm-item" data-testid="btn-open-settings" onClick={() => { playUiSound('click'); onOpenSettings(); }}>{t('menu.settings', lang)}</button>
        <div className="dr-mm-minor">
          {onOpenTutorial && (
            <button type="button" className="dr-mm-link" data-testid="btn-open-tutorial" onClick={() => { playUiSound('click'); onOpenTutorial(); }}>Guide</button>
          )}
            <button type="button" className="dr-mm-link" data-testid="menu-tab-controls" onClick={() => { playUiSound('click'); setTab('controls'); }}>Controls</button>
          {onExitSave && (
            <button type="button" className="dr-mm-link" data-testid="menu-exit" onClick={() => { playUiSound('click'); setExitOpen(true); }}>Exit game</button>
          )}
        </div>
      </nav>

      {tab === 'saves' && onSwitchSaveSlot && (
        <section className="dr-mm-screen" aria-label="New or load game">
          <div className="dr-mm-head">
            <button type="button" className="dr-mm-back" data-testid="menu-back-saves" onClick={() => { playUiSound('click'); setTab('home'); }}>‹ Back</button>
            <h2>New / Load Game</h2>
          </div>
          <SaveSlotsScreen onSwitch={onSwitchSaveSlot} />
        </section>
      )}

      <section className="dr-mm-screen" hidden={tab !== 'drive'} aria-label={'Expeditions'}>
        <div className="dr-mm-head">
          <button type="button" className="dr-mm-back" data-testid="menu-back-drive" onClick={() => { playUiSound('click'); setTab('home'); }}>‹ Back</button>
          <h2>Expeditions</h2>
        </div>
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
                      Open route · You choose when to leave
                    </span>
                  </span>
                  <span className="dr-badge">{freeRoamCompleted ? 'CLEARED' : 'OPEN'}</span>
                </button>
              </nav>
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
        <section aria-label="Expedition routes">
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
      </section>

      <section className="dr-mm-screen" hidden={tab !== 'contracts'} aria-label={t('menu.contracts', lang)} data-testid="menu-contracts-board">
        <div className="dr-mm-head">
          <button type="button" className="dr-mm-back" data-testid="menu-tab-home" onClick={() => { playUiSound('click'); setTab('home'); }}>‹ Back</button>
          <h2>{t('menu.contracts', lang)}</h2>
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
      </section>

      <section className="dr-mm-screen" hidden={tab !== 'career'} aria-label={'Career'}>
        <div className="dr-mm-head">
          <button type="button" className="dr-mm-back" data-testid="menu-back-career" onClick={() => { playUiSound('click'); setTab('home'); }}>‹ Back</button>
          <h2>{'Career'}</h2>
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
        <dl className="dr-mm-stats">
          <dt>Credits</dt><dd className="dr-mono">{saveGame.credits.toLocaleString()} CR</dd>
          <dt>Rank</dt><dd>Lv {progression.level} · {progression.title}</dd>
          <dt>Fleet</dt><dd className="dr-mono">{fleetCounts.truck} trucks · {fleetCounts.bus} buses · {fleetCounts.tractor} tractors</dd>
        </dl>
      </section>

      <section className="dr-mm-screen" hidden={tab !== 'controls'} aria-label={'Controls'} data-testid="menu-controls-reference">
        <div className="dr-mm-head">
          <button type="button" className="dr-mm-back" data-testid="menu-back-controls" onClick={() => { playUiSound('click'); setTab('home'); }}>‹ Back</button>
          <h2>{'Controls'}</h2>
        </div>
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
      </section>

      <footer className="dr-mm-foot">
        {selectedVehicle && (
          <div className="dr-mm-rig" data-testid="menu-fleet-count">
            <span data-testid="menu-selected-vehicle"><strong>{selectedVehicle.name}</strong> · {selectedVehicle.drivetrain} · {driveHand}</span>
            <span className="dr-mono">Body {selectedHealthPct}% · Fuel {selectedFuelPct}%</span>
          </div>
        )}
        <div className="dr-mm-player dr-mono">
          <span data-testid="menu-credits">{saveGame.credits.toLocaleString()} CR</span>
          <span data-testid="menu-driver-level">Lv {progression.level} · {progression.title}</span>
        </div>
        <div className="dr-mm-meta">
          <span className="dr-menu-footer-kbd"><span className="dr-kbd">↑↓</span> Select</span>
          <span className="dr-menu-footer-kbd"><span className="dr-kbd">Esc</span> {isPausedInGame ? 'Resume' : 'Back'}</span>
          <span className="dr-menu-footer-save dr-mono" data-testid="app-version">Local IndexedDB save · slot {activeSlot()} · {APP_VERSION}</span>
        </div>
      </footer>
    </div>
  );
};
