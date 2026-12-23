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

/** Real route length per level, generated once (same data the world builds). */
const LEVEL_LENGTH_KM = new Map<LevelId, number>(
  LEVELS.map((level) => [level.id, generateLevelRoadGraph(level).totalMainLengthM / 1000]),
);

function levelMeta(level: LevelSpec): string {
  const precip =
    level.precipitation === 'snow'
      ? 'Snowfall'
      : level.precipitation === 'dust'
        ? 'Dust haze'
        : WEATHER_LABELS[level.weather];
  const season = level.season[0].toUpperCase() + level.season.slice(1);
  const length = LEVEL_LENGTH_KM.get(level.id)?.toFixed(1) ?? '—';
  const hazardCount = (LEVEL_TACTICAL_HAZARDS[level.id] ?? []).length;
  return `${precip} · ${season} · ${length} km · ${hazardCount} hazards · ${DIFFICULTY_LABELS[level.difficulty]}`;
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
  const [expeditionQuery, setExpeditionQuery] = useState('');
  const extraExtremeMaps = useMemo(() => {
    const q = expeditionQuery.trim().toLowerCase();
    const list = EXTREME_MAPS_100.slice(12);
    if (!q) return list;
    return list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.regionLabel.toLowerCase().includes(q) ||
        m.environment.toLowerCase().includes(q),
    );
  }, [expeditionQuery]);
  const [keyBindings, setKeyBindings] = useState<KeyBindingMap>(loadKeyBindings);

  useEffect(() => {
    const sync = () => setKeyBindings(loadKeyBindings());
    window.addEventListener('dr-keybindings-changed', sync);
    return () => window.removeEventListener('dr-keybindings-changed', sync);
  }, []);

  const activeLevel =
    EXTREME_MAPS_100.find((l) => l.id === (activeLevelId ?? resolveSelectedLevel().id)) ?? LEVELS[0];
  const handleSelectLevel = (levelId: LevelId) => {
    if (levelId === activeLevel.id) return;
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

  return (
    <div className="dr-menu-overlay" role="dialog" aria-modal="true" aria-label="Main Menu">
      <div className="dr-version-marker" data-testid="app-version">
        {APP_VERSION}
      </div>

      <div className="dr-menu-shell">
        {/* Left-Anchored Expedition Rail: leaves right 55% clear for the 3D truck & mountain road */}
        <div className="dr-menu-rail">
          <header className="dr-menu-header">
            <div className="dr-menu-kicker">
              {activeLevel.regionLabel} · {activeLevel.name}
            </div>
            <h1 className="dr-menu-title">
              Deadly <span className="dr-menu-title-accent">Roads</span>
            </h1>

            {/* Compact Single-Line Status Strip (above the fold on phone landscape + desktop) */}
            <div className="dr-menu-status-strip">
              <div className="dr-stat-chip">
                <span className="dr-stat-chip-label">Credits</span>
                <span className="dr-stat-chip-value amber dr-mono" data-testid="menu-credits">
                  {saveGame.credits.toLocaleString()} CR
                </span>
              </div>
              {selectedVehicle && (
                <div className="dr-stat-chip" data-testid="menu-selected-vehicle">
                  <span className="dr-stat-chip-label">Active Rig</span>
                  <span className="dr-stat-chip-value">
                    {selectedVehicle.name}{' '}
                    <span className="dr-badge dr-badge-amber">
                      {selectedVehicle.drivetrain} · {driveHand}
                    </span>
                  </span>
                </div>
              )}
              <div className="dr-stat-chip" data-testid="menu-driver-level">
                <span className="dr-stat-chip-label">Rank</span>
                <span className="dr-stat-chip-value">
                  Lv {progression.level} · {progression.title}
                </span>
              </div>
            </div>

            {/* Primary Utility Actions always reachable without scrolling */}
            <div className="dr-menu-utility-row">
              <button
                type="button"
                className="dr-btn dr-btn-primary dr-menu-cta-btn"
                data-testid="btn-continue"
                onClick={() => {
                  playUiSound('confirm');
                  onContinue();
                }}
              >
                {isPausedInGame ? 'Resume Drive' : 'Continue Journey'}
              </button>
              <button
                type="button"
                className="dr-btn dr-btn-amber-outline"
                data-testid="btn-open-garage"
                onClick={() => {
                  playUiSound('click');
                  onOpenGarage();
                }}
              >
                <IconGarage size={16} />
                <span>{t('menu.garage', lang)} ({vehicles.length})</span>
              </button>
              <button
                type="button"
                className="dr-btn"
                data-testid="btn-open-settings"
                onClick={() => {
                  playUiSound('click');
                  onOpenSettings();
                }}
              >
                <IconSettings size={16} />
                <span>{t('menu.settings', lang)}</span>
              </button>
            </div>
          </header>

          {/* Clean Section Tabs (§25.5: task-specific navigation, right 55% clear for 3D scene) */}
          <div className="dr-menu-tabs" role="tablist" aria-label="Menu sections">
            {(
              [
                {
                  id: 'drive',
                  label: `Expeditions & Routes (${LEVELS.length})`,
                },
                { id: 'contracts', label: t('menu.contracts', lang) },
                { id: 'controls', label: 'Controls' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                data-testid={`menu-tab-${item.id}`}
                className={`dr-menu-tab ${tab === item.id ? 'active' : ''}`}
                onClick={() => {
                  playUiSound('click');
                  setTab(item.id);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="dr-menu-panel-body">
            {tab === 'drive' && (
              <nav className="dr-menu-actions-col" aria-label="Expedition Modes">
                <button
                  type="button"
                  className="dr-mission-card-btn"
                  data-testid="btn-mission-cargo"
                  onClick={() => onStartMission(cargoId)}
                >
                  <span className="dr-mission-index" aria-hidden="true">01</span>
                  <span className="dr-mission-card-body">
                    <span className="dr-mission-card-title">
                      {cargoDisplay?.title ?? 'Baltal Supply Run'}
                    </span>
                    <span className="dr-mission-card-sub">
                      {cargoDisplay?.routeLabel ?? cargoMission?.subtitle}
                    </span>
                    {cargoMission && (
                      <span className="dr-mission-card-meta">
                        <span><strong>+{cargoMission.rewardCredits.toLocaleString()} CR</strong></span>
                        <span>{formatParTime(cargoMission.parTimeS)}</span>
                        <span>{cargoMission.cargoWeightKg.toLocaleString()} kg</span>
                        <span>Truck</span>
                      </span>
                    )}
                  </span>
                  <span
                    className={getRatingClass(cargoRating)}
                    title={cargoRating ? `Best Rating: ${cargoRating}` : 'Contract ready'}
                    aria-label={cargoRating ? `Best rating ${cargoRating}` : 'Contract ready'}
                    data-testid="rating-cargo"
                  >
                    {cargoRating ?? 'READY'}
                  </span>
                </button>

                <button
                  type="button"
                  className="dr-mission-card-btn"
                  data-testid="btn-mission-passenger"
                  onClick={() => onStartMission(passengerId)}
                >
                  <span className="dr-mission-index" aria-hidden="true">02</span>
                  <span className="dr-mission-card-body">
                    <span className="dr-mission-card-title">
                      {passengerDisplay?.title ?? 'Zoji Ridge Express'}
                    </span>
                    <span className="dr-mission-card-sub">
                      {passengerDisplay?.routeLabel ?? passengerMission?.subtitle}
                    </span>
                    {passengerMission && (
                      <span className="dr-mission-card-meta">
                        <span><strong>+{passengerMission.rewardCredits.toLocaleString()} CR</strong></span>
                        <span>{formatParTime(passengerMission.parTimeS)}</span>
                        <span>{passengerMission.passengerCount} pax</span>
                        <span>Bus</span>
                      </span>
                    )}
                  </span>
                  <span
                    className={getRatingClass(passengerRating)}
                    title={passengerRating ? `Best Rating: ${passengerRating}` : 'Contract ready'}
                    aria-label={passengerRating ? `Best rating ${passengerRating}` : 'Contract ready'}
                    data-testid="rating-passenger"
                  >
                    {passengerRating ?? 'READY'}
                  </span>
                </button>

                <button
                  type="button"
                  className="dr-mission-card-btn"
                  data-testid="btn-free-roam"
                  onClick={() => onStartMission(freeRoamId)}
                >
                  <span className="dr-mission-index" aria-hidden="true">03</span>
                  <span className="dr-mission-card-body">
                    <span className="dr-mission-card-title">
                      {freeRoamDisplay?.title ?? 'Free Roam'}
                    </span>
                    <span className="dr-mission-card-sub">
                      {freeRoamDisplay?.subtitle ?? 'Open expedition & dynamic weather'}
                    </span>
                  </span>
                  <span className="dr-badge">{freeRoamCompleted ? 'CLEARED' : 'OPEN'}</span>
                </button>

                {/* Compact Active Rig Summary */}
                {selectedVehicle && (
                  <div className="dr-menu-rig-strip" data-testid="menu-fleet-count">
                    <div className="dr-condition-row">
                      <span className="dr-condition-label">Body</span>
                      <span
                        className="dr-progress-bar"
                        role="progressbar"
                        aria-label="Vehicle body integrity"
                        aria-valuenow={selectedHealthPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <span
                          className={`dr-progress-fill${selectedHealthPct < 45 ? ' is-danger' : ''}`}
                          style={{ width: `${clampPct(selectedHealthPct)}%`, display: 'block' }}
                        />
                      </span>
                      <span className="dr-condition-value">{selectedHealthPct}%</span>
                    </div>
                    <div className="dr-condition-row">
                      <span className="dr-condition-label">Fuel</span>
                      <span
                        className="dr-progress-bar"
                        role="progressbar"
                        aria-label="Fuel level"
                        aria-valuenow={selectedFuelPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <span
                          className={`dr-progress-fill${selectedFuelPct < 15 ? ' is-danger' : ''}`}
                          style={{ width: `${clampPct(selectedFuelPct)}%`, display: 'block' }}
                        />
                      </span>
                      <span className="dr-condition-value">{selectedFuelPct}%</span>
                    </div>
                    <div className="dr-menu-rig-meta dr-mono">
                      <span>{selectedVehicle.powerHp} HP</span>
                      <span>{selectedVehicle.torqueNm} Nm</span>
                      <span>{selectedVehicle.lengthM.toFixed(1)} m</span>
                      <span>
                        {fleetCounts.truck}T / {fleetCounts.bus}B / {fleetCounts.tractor}Tr
                      </span>
                    </div>
                  </div>
                )}

                <div className="dr-menu-routes-wrap" style={{ marginTop: 12 }}>
                  <div className="dr-menu-section-label" style={{ marginBottom: 6 }}>
                    Select Route · Environment ({LEVELS.length})
                  </div>
                  <div className="dr-level-grid" role="radiogroup" aria-label="Select route environment">
                    {LEVELS.map((level) => {
                      const isActive = level.id === activeLevel.id;
                      return (
                        <button
                          key={level.id}
                          type="button"
                          role="radio"
                          aria-checked={isActive}
                          aria-label={`${level.name}, ${level.environment}, ${levelMeta(level)}${isActive ? ', current route' : ''}`}
                          data-testid={`level-${level.id}`}
                          className={`dr-level-card ${isActive ? 'is-active' : ''}`}
                          style={{ '--dr-level-accent': level.accentHex } as React.CSSProperties}
                          onClick={() => handleSelectLevel(level.id)}
                        >
                          <span
                            className="dr-level-card-swatch"
                            aria-hidden="true"
                            style={{
                              background: `linear-gradient(120deg, ${level.cardGradient[0]}, ${level.cardGradient[1]})`,
                            }}
                          />
                          <span className="dr-level-card-body">
                            <span className="dr-level-card-head">
                              <span className="dr-level-card-name">{level.name}</span>
                              {isActive && <span className="dr-badge dr-badge-amber">CURRENT</span>}
                            </span>
                            <span className="dr-level-card-env">{level.environment}</span>
                            <span className="dr-level-card-meta dr-mono">{levelMeta(level)}</span>
                            <span className="dr-level-diff" aria-hidden="true">
                              {[1, 2, 3, 4, 5].map((step) => (
                                <span
                                  key={step}
                                  className={step <= level.difficulty ? 'is-filled' : ''}
                                />
                              ))}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <div
                      className="dr-row-between"
                      style={{ alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}
                    >
                      <span className="dr-menu-section-label">
                        Extreme Expedition Series · Maps 013–100 ({extraExtremeMaps.length} shown · {EXTREME_MAPS_100.length} total)
                      </span>
                      <input
                        type="search"
                        value={expeditionQuery}
                        onChange={(e) => setExpeditionQuery(e.target.value)}
                        placeholder="Search region or pass (Ladakh, Yungas, Alps…)"
                        aria-label="Search 88 extreme expedition maps"
                        className="dr-input"
                        style={{ maxWidth: 260, fontSize: 12, padding: '5px 8px' }}
                      />
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                        gap: 6,
                        maxHeight: 220,
                        overflowY: 'auto',
                        paddingRight: 4,
                      }}
                      data-testid="extreme-maps-88-grid"
                    >
                      {extraExtremeMaps.map((m) => {
                        const active = m.id === activeLevel.id;
                        const estKm = (m.route.lengthScale * 5.2).toFixed(1);
                        const num = String(getExtremeMapNumber(m.id)).padStart(3, '0');
                        return (
                          <button
                            key={m.id}
                            type="button"
                            className={`dr-btn dr-btn-sm ${active ? 'dr-btn-primary' : ''}`}
                            style={{
                              justifyContent: 'flex-start',
                              textAlign: 'left',
                              flexDirection: 'column',
                              alignItems: 'flex-start',
                              padding: '7px 9px',
                              gap: 2,
                              borderLeft: `3px solid ${m.accentHex}`,
                            }}
                            onClick={() => handleSelectLevel(m.id)}
                          >
                            <span style={{ fontSize: 12, fontWeight: 700, width: '100%' }}>
                              {m.name} {active ? '· ACTIVE' : ''}
                            </span>
                            <span style={{ fontSize: 10, opacity: 0.78 }}>
                              #{num} · {m.regionLabel} · {estKm} km · {m.weather}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <p className="dr-menu-note">
                    Selecting another route loads that region and weather profile; your vehicle, credits and progress carry over.
                  </p>
                </div>
              </nav>
            )}

            {tab === 'contracts' && (
              <div className="dr-menu-contracts-wrap" data-testid="menu-contracts-board">
                <div className="dr-menu-section-label">
                  Active Corridor · {activeLevel.regionLabel}
                </div>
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
                    <span
                      className="dr-progress-fill"
                      style={{ width: `${progression.progressPct}%`, display: 'block' }}
                    />
                  </div>
                  <div className="dr-menu-note dr-mono">
                    {progression.xpIntoLevel} / {progression.xpForNextLevel} XP ·{' '}
                    {progression.completedContracts} contracts completed
                  </div>
                </div>
              </div>
            )}

            {tab === 'controls' && (
              <div className="dr-menu-controls-wrap" data-testid="menu-controls-reference">
                <div className="dr-row-between">
                  <span className="dr-menu-section-label">Active Keyboard &amp; Gamepad Bindings</span>
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    onClick={onOpenSettings}
                  >
                    Remap in Settings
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
          </div>

          <footer className="dr-menu-footer">
            {(onOpenWorldMap || onOpenTutorial) && (
              <div className="dr-menu-footer-actions">
                {onOpenWorldMap && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    data-testid="btn-open-world-map"
                    onClick={() => {
                      playUiSound('click');
                      onOpenWorldMap();
                    }}
                  >
                    {t('menu.worldMap', lang)}
                  </button>
                )}
                {onOpenTutorial && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    data-testid="btn-open-tutorial"
                    onClick={() => {
                      playUiSound('click');
                      onOpenTutorial();
                    }}
                  >
                    Guide
                  </button>
                )}
              </div>
            )}
            <span className="dr-menu-footer-kbd">
              <span className="dr-kbd">Esc</span> {isPausedInGame ? 'Resume' : 'Drive'}
            </span>
            <span className="dr-menu-footer-kbd">
              <span className="dr-kbd">F9</span> QA Inspector
            </span>
            <span className="dr-menu-footer-save">Local IndexedDB save · {APP_VERSION}</span>
          </footer>
        </div>
      </div>
    </div>
  );
};
