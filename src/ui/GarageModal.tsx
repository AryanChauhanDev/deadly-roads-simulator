import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createDefaultVehicleDamageState } from '../schemas/index.ts';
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
import { componentRepairCost, computeRepairCosts } from '../game/repairCosts.ts';
import type { FleetVehicle } from '../fleet/catalog.ts';
import { estimateTopSpeedKmh } from '../fleet/fleetSpec.ts';
import { computeDriverProgression } from './progression.ts';
import { useModalFocusTrap } from './useModalFocusTrap.ts';
import { UpgradeWorkshopPanel } from './garage/UpgradeWorkshopPanel.tsx';
import { UPGRADES_ON_SALE, resolveVehicle, type UpgradeAction, type UpgradeOutcome } from '../upgrades/index.ts';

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
  /** Runs a job in the workshop. Without it only the parts of the economy file can be fitted, through onInstallUpgrade. */
  onUpgradeAction?: (action: UpgradeAction) => Promise<UpgradeOutcome>;
  onClose: () => void;
  /** Camera angle on the live vehicle; `panelOpen` asks to frame it clear of the side panel. */
  onShowroomView?: (view: ShowroomView, panelOpen: boolean) => void;
  onShowroomRotate?: (dxPx: number) => void;
  onShowroomZoom?: (factor: number) => void;
}

const PAINT_SWATCHES = ['#d97706', '#f59e0b', '#dc2626', '#2563eb', '#059669', '#e5e7eb', '#374151'];
const ACCENT_SWATCHES = ['#111827', '#1f2937', '#f59e0b', '#f3f4f6', '#7f1d1d', '#0f172a'];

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
type Section = 'vehicles' | 'specs' | 'custom' | 'service' | 'condition';
export type ShowroomView = 'turntable' | 'front' | 'side' | 'rear' | 'wheels' | 'top';

const SECTIONS: ReadonlyArray<{ id: Section; label: string }> = [
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'specs', label: 'Inspect' },
  { id: 'custom', label: 'Customise' },
  { id: 'service', label: 'Upgrades' },
  { id: 'condition', label: 'Condition' },
];
const VIEWS: ReadonlyArray<{ id: ShowroomView; label: string }> = [
  { id: 'turntable', label: 'Turntable' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'rear', label: 'Rear' },
  { id: 'wheels', label: 'Wheels' },
  { id: 'top', label: 'Top' },
];
// Line glyphs on a 24px grid: the angle each button looks from.
const VIEW_GLYPHS: Partial<Record<ShowroomView, string>> = {
  turntable: 'M4 12a8 4 0 1 0 16 0a8 4 0 1 0-16 0M17 5l3 3-4 1',
  front: 'M6 6h12v10H6zM6 11h12M8 16v3M16 16v3',
  side: 'M3 8h11v7H3zM14 10h4l3 3v2h-7M7 18a1.6 1.6 0 1 0 0-.1M17 18a1.6 1.6 0 1 0 0-.1',
  rear: 'M6 5h12v11H6zM12 5v11M8 16v3M16 16v3',
  wheels: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  top: 'M8 3h8v18H8zM8 8h8M5 6v3M19 6v3M5 15v3M19 15v3',
};
const WHEELS = ['fl', 'fr', 'ml', 'mr', 'rl', 'rr'] as const;
const health = (ratio: number) => (ratio > 0.85 ? 'good' : ratio > 0.5 ? 'worn' : 'bad');

interface GarageEntry {
  spec: VehicleSpec;
  fleet: FleetVehicle | null;
  priceCredits: number | null;
  topSpeedKmh: number;
  capacityLabel: string;
  archetype: string;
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
  onUpgradeAction,
  onClose,
  onShowroomView,
  onShowroomRotate,
  onShowroomZoom,
}) => {
  const [category, setCategory] = useState<CategoryTab>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('power');
  const [section, setSection] = useState<Section>('vehicles');
  const [view, setView] = useState<ShowroomView>('turntable');
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [previewId, setPreviewId] = useState<string>(saveGame.selectedVehicleId);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(isOpen, dialogRef);

  useEffect(() => {
    if (isOpen) {
      setPreviewId(saveGame.selectedVehicleId);
      setSection('vehicles');
      setView('turntable');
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

  useEffect(() => {
    if (isOpen) onShowroomView?.(view, section !== 'vehicles');
  }, [isOpen, view, section]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // The vehicle with its parts, from the resolver the simulation uses.
  const fitted = resolveVehicle(activeVehicle, customization.installedUpgrades);

  const fuelPct = Math.max(0, Math.min(100, saveGame.vehicleFuelPct[activeVehicle.id] ?? 100));
  const missingLiters = ((100 - fuelPct) / 100) * fitted.spec.fuelCapacityL;
  const refuelCost =
    missingLiters > 0.2 ? Math.max(1, Math.ceil(missingLiters * economy.fuelCostPerLiter)) : 0;

  const realistic = saveGame.vehicleSimulation === 'realistic';
  const {
    componentIds: activeComponents,
    tyres: tyreCost,
    total: totalRepairCost,
  } = computeRepairCosts(activeVehicle, healthState, realistic, economy.repairCostPerPct);

  const effectiveHp = Math.round(fitted.spec.powerHp * fitted.modifiers.powerMultiplier);
  const effectiveNm = Math.round(fitted.spec.torqueNm * fitted.modifiers.powerMultiplier);

  const handlePreview = (vehicleId: string) => {
    setPreviewId(vehicleId);
    onPreviewVehicle?.(vehicleId);
  };

  const handleDrive = () => {
    if (onDriveVehicle) onDriveVehicle(activeVehicle.id);
    else onSelectVehicle(activeVehicle.id);
  };

  const handleListKeyDown = (ev: React.KeyboardEvent) => {
    const forward = ev.key === 'ArrowDown' || ev.key === 'ArrowRight';
    if (!forward && ev.key !== 'ArrowUp' && ev.key !== 'ArrowLeft') return;
    const items = listRef.current?.querySelectorAll<HTMLButtonElement>('[data-fleet-item]');
    if (!items || items.length === 0) return;
    const current = Array.from(items).indexOf(document.activeElement as HTMLButtonElement);
    ev.preventDefault();
    const next =
      forward
        ? Math.min(items.length - 1, current + 1)
        : Math.max(0, current - 1);
    items[next]?.focus();
    items[next]?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    const id = items[next]?.getAttribute('data-fleet-item');
    if (id) handlePreview(id);
  };

  const tabs: Array<{ id: CategoryTab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'truck', label: 'Trucks' },
    { id: 'bus', label: 'Buses' },
    { id: 'tractor', label: 'Tractors' },
  ];

  // The catalogue speed, changed by as much as the parts change the gearing.
  const topSpeedKmh = Math.round(activeEntry.topSpeedKmh * (estimateTopSpeedKmh(fitted.spec) / estimateTopSpeedKmh(activeVehicle)));
  const maxOf = (pick: (e: GarageEntry) => number) => Math.max(1, ...entries.map(pick));
  const statBars = [
    ['Power', `${effectiveHp} HP`, effectiveHp / maxOf((e) => e.spec.powerHp)],
    ['Torque', `${effectiveNm.toLocaleString()} Nm`, effectiveNm / maxOf((e) => e.spec.torqueNm)],
    ['Top speed', `${topSpeedKmh} km/h`, topSpeedKmh / maxOf((e) => e.topSpeedKmh)],
    ['Fuel', `${Math.round(fuelPct)}%`, fuelPct / 100],
    ['Condition', `${Math.round(healthState.overallPct)}%`, healthState.overallPct / 100],
  ] as const;
  const ratioOf = (id: DamageComponentId) => Math.max(0, Math.min(1, healthState.components[id] ?? 1));
  const systems = activeComponents.filter((id) => !id.startsWith('wheel_'));
  const wheels = activeComponents.filter((id) => id.startsWith('wheel_'));

  const repairRow = (compId: DamageComponentId) => {
    const ratio = ratioOf(compId);
    const cost = componentRepairCost(ratio, economy.repairCostPerPct);
    return (
      <div key={compId} className={`dr-gar-part is-${health(ratio)}`}>
        <span className="dr-gar-part-name">{COMPONENT_LABELS[compId]}</span>
        <span className="dr-gar-meter"><span style={{ width: `${ratio * 100}%` }} /></span>
        <span className="dr-mono">{Math.round(ratio * 100)}%</span>
        <button type="button" className="dr-btn dr-btn-sm" data-testid={`garage-repair-${compId}`}
          disabled={cost === 0 || saveGame.credits < cost} onClick={() => onRepairComponent(activeVehicle.id, compId)}>
          {cost === 0 ? 'OK' : `Fix ${cost} CR`}
        </button>
      </div>
    );
  };

  const swatches = (label: string, key: 'paintHex' | 'accentHex', colors: readonly string[]) => (
    <>
      <h4>{label}</h4>
      <div className="dr-swatch-row">
        {colors.map((hex) => (
          <button key={hex} type="button" className={`dr-swatch ${customization[key].toLowerCase() === hex ? 'active' : ''}`}
            style={{ background: hex }} aria-label={`${label} ${hex}`} aria-pressed={customization[key].toLowerCase() === hex}
            onClick={() => onUpdateCustomization(activeVehicle.id, { [key]: hex })} />
        ))}
        <input type="color" aria-label={`Custom ${label.toLowerCase()} colour`} value={customization[key]} className="dr-color-input"
          onChange={(e) => onUpdateCustomization(activeVehicle.id, { [key]: e.target.value })} />
      </div>
    </>
  );

  return (
    <div
      className="dr-showroom-overlay dr-gar"
      role="dialog"
      aria-modal="true"
      aria-label="Fleet Garage and Showroom"
      data-testid="garage-modal"
      data-section={section}
      ref={dialogRef}
    >
      <header className="dr-gar-top">
        <h2 className="dr-modal-title">Garage</h2>
        <nav className="dr-gar-nav" role="tablist" aria-label="Garage sections">
          {SECTIONS.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={section === item.id}
              data-testid={`garage-tab-${item.id}`} className={section === item.id ? 'active' : ''}
              onClick={() => setSection(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="dr-gar-wallet">
          <span className="dr-mono" data-testid="garage-credits">{saveGame.credits.toLocaleString()} CR</span>
          <button type="button" className="dr-btn dr-btn-sm" data-testid="garage-close-btn" onClick={onClose}>
            Back (Esc)
          </button>
        </div>
      </header>

      {vehicleLoadError && (
        <div className="dr-fleet-load-error" role="alert" data-testid="fleet-load-error">{vehicleLoadError}</div>
      )}

      <div className="dr-gar-stage">
        <section className="dr-gar-card" aria-label="Selected vehicle">
          <span className="dr-gar-kicker">
            {activeVehicle.brand} · {activeVehicle.category} · {activeVehicle.drivetrain}
          </span>
          <h3>{activeVehicle.name}</h3>
          <dl className="dr-gar-stats">
            {statBars.map(([label, text, ratio]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd><span className="dr-gar-meter"><span style={{ width: `${Math.min(100, ratio * 100)}%` }} /></span>{text}</dd>
              </div>
            ))}
          </dl>
          <div className="dr-gar-actions">
            <button type="button" className="dr-btn dr-btn-primary" data-testid="fleet-drive"
              disabled={vehicleLoading && !isSpawned} onClick={handleDrive}>
              {vehicleLoading && !isSpawned ? 'Loading model…' : isSelected ? 'Drive this vehicle' : 'Select & drive'}
            </button>
            <button type="button" className="dr-btn" data-testid={`garage-select-${activeVehicle.id}`}
              onClick={() => onSelectVehicle(activeVehicle.id)}>
              {isSelected ? 'Selected' : 'Set active'}
            </button>
          </div>
        </section>

        {/* Open window onto the live 3D vehicle: drag to turn it, or pick a fixed angle. */}
        <div
          className="dr-gar-viewport"
          data-testid="garage-viewport"
          onPointerDown={(e) => {
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            const last = pointers.current.get(e.pointerId);
            if (!last) return;
            const next = { x: e.clientX, y: e.clientY };
            const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
            if (other) {
              const before = Math.hypot(last.x - other.x, last.y - other.y);
              const after = Math.hypot(next.x - other.x, next.y - other.y);
              if (before > 0 && after > 0) onShowroomZoom?.(before / after);
            } else {
              onShowroomRotate?.(next.x - last.x);
            }
            pointers.current.set(e.pointerId, next);
          }}
          onPointerUp={(e) => { pointers.current.delete(e.pointerId); }}
          onPointerCancel={(e) => { pointers.current.delete(e.pointerId); }}
          onWheel={(e) => onShowroomZoom?.(e.deltaY > 0 ? 1.08 : 1 / 1.08)}
        >
          <span className="dr-gar-live">{view === 'turntable' ? 'LIVE 3D TURNTABLE' : 'LIVE 3D VIEW'} · drag to turn, scroll or pinch to zoom</span>
          <div className="dr-gar-views" role="group" aria-label="Camera angle" onPointerDown={(e) => e.stopPropagation()}>
            {VIEWS.map((item) => (
              <button key={item.id} type="button" aria-pressed={view === item.id} data-testid={`garage-view-${item.id}`}
                className={view === item.id ? 'active' : ''} onClick={() => setView(item.id)} title={`${item.label} view`}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d={VIEW_GLYPHS[item.id]} />
                </svg>
                <span>{item.label}</span>
              </button>
            ))}
            <button type="button" aria-label="Zoom in" data-testid="garage-zoom-in" onClick={() => onShowroomZoom?.(1 / 1.15)}>+</button>
            <button type="button" aria-label="Zoom out" data-testid="garage-zoom-out" onClick={() => onShowroomZoom?.(1.15)}>−</button>
          </div>
        </div>

        {section !== 'vehicles' && (
          <aside className="dr-gar-panel" aria-label={SECTIONS.find((item) => item.id === section)?.label}>
            {section === 'specs' && (
              <>
                <p>{activeVehicle.description}</p>
                <dl className="dr-gar-sheet">
                  {([
                    ['Type', activeEntry.archetype.replace(/-/g, ' ')],
                    ['Capacity', activeEntry.capacityLabel],
                    ['Length × width', `${activeVehicle.lengthM.toFixed(1)} × ${activeVehicle.widthM.toFixed(2)} m`],
                    ['Height', `${activeVehicle.heightM.toFixed(2)} m`],
                    ['Wheelbase', `${activeVehicle.wheelbaseM.toFixed(2)} m`],
                    ['Kerb weight', `${fitted.spec.curbWeightKg.toLocaleString()} kg`],
                    ['Payload', `${fitted.spec.maxPayloadKg.toLocaleString()} kg`],
                    ['Axles', `${activeVehicle.axles.length}`],
                    ['Forward gears', `${fitted.spec.forwardGearRatios.length}`],
                    ['Fuel tank', `${fitted.spec.fuelCapacityL} L`],
                  ] as const).map(([label, value]) => (
                    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                  ))}
                </dl>
              </>
            )}

            {section === 'custom' && (
              <>
                {swatches('Primary paint', 'paintHex', PAINT_SWATCHES)}
                {swatches('Accent trim', 'accentHex', ACCENT_SWATCHES)}
                <h4>Steering side</h4>
                <div className="dr-gar-row">
                  {(['RHD', 'LHD'] as DriveHand[]).map((hand) => (
                    <button key={hand} type="button" aria-pressed={customization.driveHand === hand}
                      className={`dr-btn dr-btn-sm ${customization.driveHand === hand ? 'dr-btn-primary' : ''}`}
                      data-testid={`garage-drivehand-${hand}`}
                      onClick={() => onUpdateCustomization(activeVehicle.id, { driveHand: hand })}>
                      {hand === 'RHD' ? 'Right-hand drive' : 'Left-hand drive'}
                    </button>
                  ))}
                </div>
                <p className="dr-gar-note">Changes are applied to the vehicle and saved at once.</p>
              </>
            )}

            {section === 'service' && (onUpgradeAction ? (
              <UpgradeWorkshopPanel vehicle={activeVehicle} saveGame={saveGame} onAction={onUpgradeAction} />
            ) : (
              <UpgradeWorkshopPanel vehicle={activeVehicle} saveGame={saveGame} actions={['buy-and-fit']}
                offered={UPGRADES_ON_SALE.filter((u) => economy.upgrades.some((old) => old.id === u.id))}
                onAction={async ({ vehicleId, upgradeId }) => {
                  onInstallUpgrade(vehicleId, upgradeId);
                  return { ok: true, message: '' };
                }} />
            ))}

            {section === 'condition' && (
              <>
                <div className="dr-gar-row">
                  <button type="button" className="dr-btn dr-btn-sm" data-testid="garage-refuel-btn"
                    disabled={refuelCost === 0 || saveGame.credits < refuelCost} onClick={() => onRefuel(activeVehicle.id)}>
                    {refuelCost === 0 ? 'Tank full' : `Refuel ${refuelCost} CR`}
                  </button>
                  <button type="button" className="dr-btn dr-btn-sm dr-btn-primary" data-testid="garage-repair-all-btn"
                    disabled={totalRepairCost === 0 || saveGame.credits < totalRepairCost} onClick={() => onRepairAll(activeVehicle.id)}>
                    {totalRepairCost === 0 ? 'Nothing to repair' : `Repair all ${totalRepairCost} CR`}
                  </button>
                </div>
                {tyreCost > 0 && (
                  <p className="dr-gar-note" data-testid="garage-tyre-cost">Includes worn or damaged tyres: {tyreCost} CR</p>
                )}
                {wheels.length > 0 && (
                  <div className="dr-gar-plan" role="img" aria-label={`Top view. ${wheels.map((id) => `${COMPONENT_LABELS[id]} ${Math.round(ratioOf(id) * 100)}%`).join(', ')}`}>
                    <span className="dr-gar-plan-body">FRONT</span>
                    {WHEELS.map((pos) => wheels.includes(`wheel_${pos}`) && (
                      <span key={pos} className={`dr-gar-plan-wheel at-${pos} is-${health(ratioOf(`wheel_${pos}`))}`} />
                    ))}
                  </div>
                )}
                <h4>{realistic ? 'Vehicle parts' : 'Outer cosmetic panels'}</h4>
                {systems.map(repairRow)}
                {wheels.map(repairRow)}
              </>
            )}
          </aside>
        )}
      </div>

      {section === 'vehicles' && (
        <footer className="dr-gar-shelf" aria-label="Fleet catalog">
          <div className="dr-gar-filters">
            <div role="tablist" aria-label="Vehicle category" className="dr-gar-nav">
              {tabs.map((tab) => (
                <button key={tab.id} type="button" role="tab" aria-selected={category === tab.id}
                  className={category === tab.id ? 'active' : ''} data-testid={`fleet-category-${tab.id}`}
                  onClick={() => setCategory(tab.id)}>
                  {tab.label} <span className="dr-mono">{counts[tab.id]}</span>
                </button>
              ))}
            </div>
            <input type="search" className="dr-fleet-search" placeholder="Search model, brand…" aria-label="Search fleet"
              data-testid="fleet-search" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="dr-fleet-sort" aria-label="Sort fleet" data-testid="fleet-sort" value={sort}
              onChange={(e) => setSort(e.target.value as SortMode)}>
              <option value="power">Power</option>
              <option value="price">Price</option>
              <option value="name">Name</option>
            </select>
            <span className="dr-gar-note">Lv {progression.level} {progression.title}</span>
          </div>
          <div className="dr-gar-strip" ref={listRef} role="listbox" aria-label="Fleet vehicles"
            aria-orientation="horizontal" onKeyDown={handleListKeyDown} data-testid="fleet-list">
            {visibleEntries.length === 0 && (
              <div className="dr-fleet-empty" data-testid="fleet-empty">No vehicles match “{search}”.</div>
            )}
            {visibleEntries.map((entry) => {
              const veh = entry.spec;
              const highlighted = veh.id === activeVehicle.id;
              return (
                <button key={veh.id} type="button" role="option" aria-selected={highlighted} data-fleet-item={veh.id}
                  className={`dr-gar-tile${highlighted ? ' highlighted' : ''}`} data-testid={`fleet-item-${veh.id}`}
                  onClick={() => handlePreview(veh.id)}
                  onFocus={() => { if (veh.id !== previewId) handlePreview(veh.id); }}>
                  <span className="dr-gar-tile-paint" style={{ background: veh.primaryColor }} aria-hidden="true" />
                  <img className="dr-gar-thumb" src={`${import.meta.env.BASE_URL}fleet/thumbs/${veh.id}.webp`} alt="" loading="lazy"
                    width={320} height={180} onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                  <strong>{veh.name}</strong>
                  <span>{veh.brand}</span>
                  <span>{veh.id === saveGame.selectedVehicleId ? '● Active' : entry.capacityLabel}</span>
                </button>
              );
            })}
          </div>
        </footer>
      )}
    </div>
  );
};
