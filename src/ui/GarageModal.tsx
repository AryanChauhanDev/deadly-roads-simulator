import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_DAMAGE_COMPONENT_IDS,
  createDefaultVehicleDamageState,
} from '../schemas/index.ts';
import type {
  DamageComponentId,
  DriveHand,
  EconomyConfigSpec,
  GarageUpgradeId,
  SaveGameV1,
  VehicleCategory,
  VehicleCustomization,
  VehicleDamageState,
  VehicleSpec,
} from '../schemas/index.ts';
import {
  INTERNAL_DAMAGE_ENABLED,
  OUTER_DAMAGE_COMPONENTS,
} from '../physics/ComponentDamageSystem.ts';
import type { FleetVehicle } from '../fleet/catalog.ts';
import { estimateTopSpeedKmh } from '../fleet/fleetSpec.ts';
import { computeDriverProgression } from './progression.ts';
import { useModalFocusTrap } from './useModalFocusTrap.ts';

export interface GarageModalProps {
  isOpen: boolean;
  saveGame: SaveGameV1;
  vehicles: readonly VehicleSpec[];
  fleet?: readonly FleetVehicle[];
  economy: EconomyConfigSpec;
  vehicleLoading?: boolean;
  vehicleLoadError?: string | null;
  spawnedVehicleId?: string;
  onSelectVehicle: (vehicleId: string) => void;
  onPreviewVehicle?: (vehicleId: string) => void;
  onDriveVehicle?: (vehicleId: string) => void;
  onUpdateCustomization: (vehicleId: string, patch: Partial<VehicleCustomization>) => void;
  onRepairComponent: (vehicleId: string, componentId: DamageComponentId) => void;
  onRepairAll: (vehicleId: string) => void;
  onRefuel: (vehicleId: string) => void;
  onInstallUpgrade: (vehicleId: string, upgradeId: GarageUpgradeId) => void;
  onClose: () => void;
}

const PAINT_SWATCHES = ['#d97706', '#f59e0b', '#dc2626', '#2563eb', '#059669', '#e5e7eb', '#374151'];
const ACCENT_SWATCHES = ['#111827', '#1f2937', '#f59e0b', '#f3f4f6', '#7f1d1d', '#0f172a'];

const TWO_AXLE_EXCLUDED = new Set<DamageComponentId>([
  'suspension_ml',
  'suspension_mr',
  'wheel_ml',
  'wheel_mr',
]);

const COMPONENT_LABELS: Record<DamageComponentId, string> = {
  chassis: 'Body Panels & Frame',
  engine: 'Diesel Engine',
  steering: 'Steering Rack',
  brakes: 'Air Brakes & Drums',
  headlights: 'Headlamp Assembly',
  windshield: 'Windshield Glass',
  suspension_fl: 'Suspension Front-L',
  suspension_fr: 'Suspension Front-R',
  suspension_ml: 'Suspension Mid-L',
  suspension_mr: 'Suspension Mid-R',
  suspension_rl: 'Suspension Rear-L',
  suspension_rr: 'Suspension Rear-R',
  wheel_fl: 'Wheel / Tire Front-L',
  wheel_fr: 'Wheel / Tire Front-R',
  wheel_ml: 'Wheel / Tire Mid-L',
  wheel_mr: 'Wheel / Tire Mid-R',
  wheel_rl: 'Wheel / Tire Rear-L',
  wheel_rr: 'Wheel / Tire Rear-R',
};

type CategoryTab = 'all' | VehicleCategory;
type SortMode = 'power' | 'price' | 'name';
type DetailTab = 'specs' | 'custom' | 'service';

interface GarageEntry {
  spec: VehicleSpec;
  fleet: FleetVehicle | null;
  priceCredits: number | null;
  topSpeedKmh: number;
  capacityLabel: string;
  archetype: string;
}

function getComponentRepairCost(healthRatio: number, repairCostPerPct: number): number {
  const missingPct = Math.max(0, (1 - Math.max(0, Math.min(1, healthRatio))) * 100);
  if (missingPct < 0.1) return 0;
  return Math.max(1, Math.ceil(missingPct * repairCostPerPct));
}

export const GarageModal: React.FC<GarageModalProps> = ({
  isOpen,
  saveGame,
  vehicles,
  fleet = [],
  economy,
  vehicleLoading = false,
  vehicleLoadError = null,
  spawnedVehicleId,
  onSelectVehicle,
  onPreviewVehicle,
  onDriveVehicle,
  onUpdateCustomization,
  onRepairComponent,
  onRepairAll,
  onRefuel,
  onInstallUpgrade,
  onClose,
}) => {
  const [category, setCategory] = useState<CategoryTab>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('power');
  const [detailTab, setDetailTab] = useState<DetailTab>('specs');
  const [previewId, setPreviewId] = useState<string>(saveGame.selectedVehicleId);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(isOpen, dialogRef);

  useEffect(() => {
    if (isOpen) {
      setPreviewId(saveGame.selectedVehicleId);
      setDetailTab('specs');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const entries = useMemo<GarageEntry[]>(() => {
    const fleetById = new Map(fleet.map((f) => [f.id, f]));
    return vehicles.map((spec) => {
      const f = fleetById.get(spec.id) ?? null;
      return {
        spec,
        fleet: f,
        priceCredits: f ? f.priceCredits : null,
        topSpeedKmh: f ? f.topSpeedKmh : estimateTopSpeedKmh(spec),
        capacityLabel: f
          ? f.capacityLabel
          : spec.category === 'bus'
            ? `${spec.passengerCapacity} passengers`
            : `${(spec.maxPayloadKg / 1000).toFixed(1)} t payload`,
        archetype: f ? f.archetype : 'original',
      };
    });
  }, [vehicles, fleet]);

  const counts = useMemo(() => {
    const c: Record<CategoryTab, number> = {
      all: entries.length,
      truck: 0,
      bus: 0,
      tractor: 0,
    };
    for (const e of entries) c[e.spec.category]++;
    return c;
  }, [entries]);

  const visibleEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = entries.filter((e) => {
      if (category !== 'all' && e.spec.category !== category) return false;
      if (!q) return true;
      const haystack =
        `${e.spec.name} ${e.spec.brand} ${e.archetype} ${e.spec.category}`.toLowerCase();
      return haystack.includes(q);
    });
    const sorted = [...filtered];
    if (sort === 'power') sorted.sort((a, b) => b.spec.powerHp - a.spec.powerHp);
    else if (sort === 'price')
      sorted.sort((a, b) => (a.priceCredits ?? -1) - (b.priceCredits ?? -1));
    else sorted.sort((a, b) => a.spec.name.localeCompare(b.spec.name));
    return sorted;
  }, [entries, category, search, sort]);

  if (!isOpen) return null;

  const activeEntry =
    entries.find((e) => e.spec.id === previewId) ??
    entries.find((e) => e.spec.id === saveGame.selectedVehicleId) ??
    entries[0];
  if (!activeEntry) return null;
  const activeVehicle = activeEntry.spec;
  const isSelected = activeVehicle.id === saveGame.selectedVehicleId;
  const isSpawned = (spawnedVehicleId ?? saveGame.selectedVehicleId) === activeVehicle.id;
  const progression = computeDriverProgression(saveGame);

  const customization: VehicleCustomization = saveGame.vehicleCustomizations[activeVehicle.id] ?? {
    paintHex: activeVehicle.primaryColor,
    accentHex: activeVehicle.accentColor,
    driveHand: activeVehicle.defaultDriveHand,
    installedUpgrades: [],
  };

  const healthState: VehicleDamageState =
    saveGame.vehicleHealth[activeVehicle.id] ??
    createDefaultVehicleDamageState(activeVehicle.airTankCapacityPsi);

  const fuelPct = Math.max(0, Math.min(100, saveGame.vehicleFuelPct[activeVehicle.id] ?? 100));
  const missingLiters = ((100 - fuelPct) / 100) * activeVehicle.fuelCapacityL;
  const refuelCost =
    missingLiters > 0.2 ? Math.max(1, Math.ceil(missingLiters * economy.fuelCostPerLiter)) : 0;

  const activeComponents = ALL_DAMAGE_COMPONENT_IDS.filter(
    (id) =>
      (INTERNAL_DAMAGE_ENABLED || OUTER_DAMAGE_COMPONENTS.includes(id)) &&
      (activeVehicle.axles.length >= 3 || !TWO_AXLE_EXCLUDED.has(id)),
  );

  const totalRepairCost = activeComponents.reduce((sum, id) => {
    const ratio = healthState.components[id] ?? 1;
    return sum + getComponentRepairCost(ratio, economy.repairCostPerPct);
  }, 0);

  const installedSet = new Set(customization.installedUpgrades);
  const powerMult = economy.upgrades.reduce(
    (acc, u) => (installedSet.has(u.id) ? acc * u.powerMultiplier : acc),
    1.0,
  );
  const effectiveHp = Math.round(activeVehicle.powerHp * powerMult);

  const handlePreview = (vehicleId: string) => {
    setPreviewId(vehicleId);
    onPreviewVehicle?.(vehicleId);
  };

  const handleDrive = () => {
    if (onDriveVehicle) onDriveVehicle(activeVehicle.id);
    else onSelectVehicle(activeVehicle.id);
  };

  const handleListKeyDown = (ev: React.KeyboardEvent) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    const items = listRef.current?.querySelectorAll<HTMLButtonElement>('[data-fleet-item]');
    if (!items || items.length === 0) return;
    const current = Array.from(items).indexOf(document.activeElement as HTMLButtonElement);
    ev.preventDefault();
    const next =
      ev.key === 'ArrowDown'
        ? Math.min(items.length - 1, current + 1)
        : Math.max(0, current - 1);
    items[next]?.focus();
    const id = items[next]?.getAttribute('data-fleet-item');
    if (id) handlePreview(id);
  };

  const tabs: Array<{ id: CategoryTab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'truck', label: 'Trucks' },
    { id: 'bus', label: 'Buses' },
    { id: 'tractor', label: 'Tractors' },
  ];

  return (
    <div
      className="dr-showroom-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Fleet Garage and Showroom"
      data-testid="garage-modal"
      ref={dialogRef}
    >
      {/* Top Showroom Header Bar — keeps central 3D turntable unobstructed (§25.5) */}
      <header className="dr-showroom-header">
        <div className="dr-showroom-title-wrap">
          <h2 className="dr-modal-title">FLEET GARAGE &amp; SHOWROOM</h2>
          <span className="dr-showroom-sub">
            {entries.length} vehicles · Lv {progression.level} {progression.title}
          </span>
        </div>
        <div className="dr-showroom-header-actions">
          <span className="dr-badge dr-badge-amber dr-mono" data-testid="garage-credits">
            {saveGame.credits.toLocaleString()} CR
          </span>
          <button
            type="button"
            className="dr-btn dr-btn-sm"
            data-testid="garage-close-btn"
            onClick={onClose}
          >
            Back (Esc)
          </button>
        </div>
      </header>

      {vehicleLoadError && (
        <div className="dr-fleet-load-error" role="alert" data-testid="fleet-load-error">
          {vehicleLoadError}
        </div>
      )}

      {/* Split Showroom Workspace: Left Rail (Fleet) | Open 3D Stage | Right Rail (Specs & Custom) */}
      <div className="dr-showroom-stage">
        <aside className="dr-showroom-rail dr-showroom-rail-left" aria-label="Fleet catalog">
          <div className="dr-fleet-tabs" role="tablist" aria-label="Vehicle category">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={category === tab.id}
                className={`dr-fleet-tab ${category === tab.id ? 'active' : ''}`}
                data-testid={`fleet-category-${tab.id}`}
                onClick={() => setCategory(tab.id)}
              >
                {tab.label}
                <span className="dr-fleet-tab-count dr-mono">{counts[tab.id]}</span>
              </button>
            ))}
          </div>

          <div className="dr-showroom-search-row">
            <input
              type="search"
              className="dr-fleet-search"
              placeholder="Search model, brand…"
              aria-label="Search fleet"
              data-testid="fleet-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="dr-fleet-sort"
              aria-label="Sort fleet"
              data-testid="fleet-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortMode)}
            >
              <option value="power">Power</option>
              <option value="price">Price</option>
              <option value="name">Name</option>
            </select>
          </div>

          <div
            className="dr-fleet-list dr-showroom-list"
            ref={listRef}
            role="listbox"
            aria-label="Fleet vehicles"
            onKeyDown={handleListKeyDown}
            data-testid="fleet-list"
          >
            {visibleEntries.length === 0 && (
              <div className="dr-fleet-empty" data-testid="fleet-empty">
                No vehicles match “{search}”.
              </div>
            )}
            {visibleEntries.map((entry) => {
              const veh = entry.spec;
              const highlighted = veh.id === activeVehicle.id;
              const selected = veh.id === saveGame.selectedVehicleId;
              return (
                <button
                  key={veh.id}
                  type="button"
                  role="option"
                  aria-selected={highlighted}
                  data-fleet-item={veh.id}
                  className={`dr-fleet-item ${highlighted ? 'highlighted' : ''}`}
                  data-testid={`fleet-item-${veh.id}`}
                  onClick={() => handlePreview(veh.id)}
                  onFocus={() => {
                    if (veh.id !== previewId) handlePreview(veh.id);
                  }}
                >
                  <span
                    className="dr-fleet-swatch"
                    style={{ background: veh.primaryColor }}
                    aria-hidden="true"
                  />
                  <span className="dr-fleet-item-main">
                    <span className="dr-fleet-item-name">{veh.name}</span>
                    <span className="dr-fleet-item-sub">
                      {veh.brand} · {veh.powerHp} HP · {entry.capacityLabel}
                    </span>
                  </span>
                  <span className="dr-fleet-item-side">
                    {selected ? (
                      <span className="dr-badge dr-badge-success">ACTIVE</span>
                    ) : highlighted ? (
                      <span className="dr-badge dr-badge-amber">VIEW</span>
                    ) : (
                      <span className="dr-badge">{veh.category.toUpperCase()}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Open Center Turntable Window (3D canvas shines through unobstructed) */}
        <div className="dr-showroom-viewport-spacer" aria-hidden="true">
          <div className="dr-showroom-stage-caption">
            <span className="dr-badge dr-badge-amber">LIVE 3D TURNTABLE</span>
            <span>{activeVehicle.brand} {activeVehicle.name}</span>
          </div>
        </div>

        {/* Right Showroom Rail: Contextual Specs / Paint & Cabin / Upgrades & Service */}
        <aside className="dr-showroom-rail dr-showroom-rail-right" aria-label="Vehicle details">
          <div className="dr-row-between">
            <div>
              <div className="dr-menu-section-label">
                {activeVehicle.brand} · {activeEntry.archetype.replace(/-/g, ' ')}
              </div>
              <h3 className="dr-fleet-detail-name">{activeVehicle.name}</h3>
            </div>
            <span className="dr-badge dr-badge-amber">
              {activeVehicle.category.toUpperCase()} · {activeVehicle.drivetrain}
            </span>
          </div>

          <div className="dr-showroom-detail-tabs" role="tablist" aria-label="Vehicle inspector tabs">
            {(
              [
                { id: 'specs', label: 'Specs' },
                { id: 'custom', label: 'Paint & Cabin' },
                { id: 'service', label: 'Upgrades' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={detailTab === t.id}
                data-testid={`garage-tab-${t.id}`}
                className={`dr-menu-tab ${detailTab === t.id ? 'active' : ''}`}
                onClick={() => setDetailTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="dr-showroom-detail-scroll">
            {detailTab === 'specs' && (
              <>
                <p className="dr-fleet-detail-desc">{activeVehicle.description}</p>
                <div className="dr-fleet-spec-grid dr-mono">
                  <div>
                    <span>Power</span>
                    <strong>{effectiveHp} HP</strong>
                  </div>
                  <div>
                    <span>Torque</span>
                    <strong>{activeVehicle.torqueNm.toLocaleString()} Nm</strong>
                  </div>
                  <div>
                    <span>Top speed</span>
                    <strong>{activeEntry.topSpeedKmh} km/h</strong>
                  </div>
                  <div>
                    <span>Capacity</span>
                    <strong>{activeEntry.capacityLabel}</strong>
                  </div>
                  <div>
                    <span>Dimensions</span>
                    <strong>
                      {activeVehicle.lengthM.toFixed(1)} × {activeVehicle.widthM.toFixed(2)} m
                    </strong>
                  </div>
                  <div>
                    <span>Wheelbase</span>
                    <strong>{activeVehicle.wheelbaseM.toFixed(2)} m</strong>
                  </div>
                  <div>
                    <span>Weight</span>
                    <strong>{activeVehicle.curbWeightKg.toLocaleString()} kg</strong>
                  </div>
                  <div>
                    <span>Fuel tank</span>
                    <strong>{activeVehicle.fuelCapacityL} L</strong>
                  </div>
                  <div>
                    <span>Body / Fuel</span>
                    <strong>
                      {Math.round(healthState.overallPct)}% · {Math.round(fuelPct)}%
                    </strong>
                  </div>
                </div>
              </>
            )}

            {detailTab === 'custom' && (
              <div className="dr-showroom-subpanel">
                <div className="dr-menu-section-label">Primary Paint</div>
                <div className="dr-swatch-row">
                  {PAINT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`dr-swatch ${customization.paintHex.toLowerCase() === hex ? 'active' : ''}`}
                      style={{ background: hex }}
                      aria-label={`Primary paint ${hex}`}
                      onClick={() => onUpdateCustomization(activeVehicle.id, { paintHex: hex })}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom primary paint hex"
                    value={customization.paintHex}
                    onChange={(e) =>
                      onUpdateCustomization(activeVehicle.id, { paintHex: e.target.value })
                    }
                    className="dr-color-input"
                  />
                </div>

                <div className="dr-menu-section-label" style={{ marginTop: 8 }}>
                  Accent Trim
                </div>
                <div className="dr-swatch-row">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`dr-swatch ${customization.accentHex.toLowerCase() === hex ? 'active' : ''}`}
                      style={{ background: hex }}
                      aria-label={`Accent paint ${hex}`}
                      onClick={() => onUpdateCustomization(activeVehicle.id, { accentHex: hex })}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom accent paint hex"
                    value={customization.accentHex}
                    onChange={(e) =>
                      onUpdateCustomization(activeVehicle.id, { accentHex: e.target.value })
                    }
                    className="dr-color-input"
                  />
                </div>

                <div className="dr-menu-section-label" style={{ marginTop: 10 }}>
                  Steering Side (Drive Hand)
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {(['RHD', 'LHD'] as DriveHand[]).map((hand) => (
                    <button
                      key={hand}
                      type="button"
                      className={`dr-btn dr-btn-sm ${
                        customization.driveHand === hand ? 'dr-btn-primary' : ''
                      }`}
                      data-testid={`garage-drivehand-${hand}`}
                      onClick={() => onUpdateCustomization(activeVehicle.id, { driveHand: hand })}
                    >
                      {hand} ({hand === 'RHD' ? 'Himalayan' : 'Export'})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {detailTab === 'service' && (
              <div className="dr-showroom-subpanel">
                <div className="dr-row-between">
                  <span className="dr-mono" style={{ fontSize: '0.82em' }}>
                    Fuel: <strong>{Math.round(fuelPct)}%</strong>
                  </span>
                  <button
                    type="button"
                    className="dr-btn dr-btn-amber-outline dr-btn-sm"
                    data-testid="garage-refuel-btn"
                    disabled={refuelCost === 0 || saveGame.credits < refuelCost}
                    onClick={() => onRefuel(activeVehicle.id)}
                  >
                    {refuelCost === 0 ? 'Tank Full' : `Refuel (${refuelCost} CR)`}
                  </button>
                </div>

                <div className="dr-row-between">
                  <span className="dr-mono" style={{ fontSize: '0.82em' }}>
                    Outer Body: <strong>{Math.round(healthState.overallPct)}%</strong>
                  </span>
                  <button
                    type="button"
                    className="dr-btn dr-btn-primary dr-btn-sm"
                    data-testid="garage-repair-all-btn"
                    disabled={totalRepairCost === 0 || saveGame.credits < totalRepairCost}
                    onClick={() => onRepairAll(activeVehicle.id)}
                  >
                    {totalRepairCost === 0 ? 'All Clean' : `Repair (${totalRepairCost} CR)`}
                  </button>
                </div>

                <div className="dr-menu-section-label" style={{ marginTop: 6 }}>
                  Mountain Upgrades
                </div>
                {economy.upgrades.map((upg) => {
                  const installed = installedSet.has(upg.id);
                  const canAfford = saveGame.credits >= upg.costCredits;
                  return (
                    <div
                      key={upg.id}
                      className={`dr-kv-cell dr-row-between ${installed ? 'is-selected' : ''}`}
                      data-testid={`garage-upgrade-${upg.id}`}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.82em' }}>{upg.name}</div>
                        <div style={{ fontSize: '0.72em', color: 'var(--dr-text-muted)' }}>
                          {upg.description}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`dr-btn dr-btn-sm ${installed ? '' : 'dr-btn-amber-outline'}`}
                        data-testid={`garage-install-${upg.id}`}
                        disabled={installed || !canAfford}
                        onClick={() => onInstallUpgrade(activeVehicle.id, upg.id)}
                      >
                        {installed ? 'Equipped' : `${upg.costCredits} CR`}
                      </button>
                    </div>
                  );
                })}

                <div className="dr-menu-section-label" style={{ marginTop: 6 }}>
                  Outer Cosmetic Panels
                </div>
                {activeComponents.map((compId) => {
                  const ratio = Math.max(0, Math.min(1, healthState.components[compId] ?? 1));
                  const pct = Math.round(ratio * 100);
                  const cost = getComponentRepairCost(ratio, economy.repairCostPerPct);
                  return (
                    <div key={compId} className="dr-kv-cell dr-row-between">
                      <div>
                        <div style={{ fontSize: '0.8em', fontWeight: 600 }}>
                          {COMPONENT_LABELS[compId]}
                        </div>
                        <div className="dr-mono" style={{ fontSize: '0.72em', color: 'var(--dr-text-muted)' }}>
                          {pct}% Integrity
                        </div>
                      </div>
                      <button
                        type="button"
                        className="dr-btn dr-btn-sm"
                        data-testid={`garage-repair-${compId}`}
                        disabled={cost === 0 || saveGame.credits < cost}
                        onClick={() => onRepairComponent(activeVehicle.id, compId)}
                      >
                        {cost === 0 ? 'OK' : `Fix (${cost} CR)`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="dr-showroom-footer-actions">
            <button
              type="button"
              className="dr-btn dr-btn-primary dr-fleet-drive-btn"
              data-testid="fleet-drive"
              disabled={vehicleLoading && !isSpawned}
              onClick={handleDrive}
            >
              {vehicleLoading && !isSpawned
                ? 'Loading model…'
                : isSelected
                  ? 'Drive this vehicle'
                  : 'Select & drive'}
            </button>
            <button
              type="button"
              className="dr-btn dr-btn-sm"
              data-testid={`garage-select-${activeVehicle.id}`}
              onClick={() => onSelectVehicle(activeVehicle.id)}
            >
              {isSelected ? 'Selected' : 'Set Active'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
