import React from 'react';
import type { MissionSpec, SaveGameV1, VehicleSpec } from '../schemas/index.ts';

export interface MainMenuProps {
  saveGame: SaveGameV1;
  vehicles: readonly VehicleSpec[];
  missions: readonly MissionSpec[];
  isPausedInGame?: boolean;
  onContinue: () => void;
  onStartMission: (missionId: string) => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  saveGame,
  vehicles,
  missions,
  isPausedInGame = false,
  onContinue,
  onStartMission,
  onOpenGarage,
  onOpenSettings,
}) => {
  const selectedVehicle =
    vehicles.find((v) => v.id === saveGame.selectedVehicleId) ?? vehicles[0] ?? null;

  const cargoMission = missions.find((m) => m.type === 'cargo') ?? missions[0];
  const passengerMission = missions.find((m) => m.type === 'passenger') ?? missions[1];
  const freeRoamMission = missions.find((m) => m.type === 'free_roam') ?? missions[2];

  const cargoId = cargoMission?.id ?? 'mission-baltal-supply-run';
  const passengerId = passengerMission?.id ?? 'mission-zoji-ridge-express';
  const freeRoamId = freeRoamMission?.id ?? 'mission-himalayan-free-roam';

  const cargoRating = saveGame.bestMissionRatings[cargoId];
  const passengerRating = saveGame.bestMissionRatings[passengerId];
  const freeRoamCompleted = saveGame.completedMissionIds.includes(freeRoamId);

  const selectedHealthPct = selectedVehicle
    ? Math.round(saveGame.vehicleHealth[selectedVehicle.id]?.overallPct ?? 100)
    : 100;
  const selectedFuelPct = selectedVehicle
    ? Math.round(saveGame.vehicleFuelPct[selectedVehicle.id] ?? 100)
    : 100;

  const [panel, setPanel] = React.useState<'controls' | 'rig' | null>(null);
  const detailsTrigger = React.useRef<HTMLButtonElement | null>(null);
  const closePanel = () => {
    setPanel(null);
    detailsTrigger.current?.focus();
  };
  const routes = [
    { id: cargoId, test: 'btn-mission-cargo', type: 'cargo', name: cargoMission?.title ?? "Baltal Supply Run",
      label: 'Truck', reward: cargoMission?.rewardCredits ?? 0, rating: cargoRating },
    { id: passengerId, test: 'btn-mission-passenger', type: 'passenger', name: passengerMission?.title ?? "Zoji Ridge Express",
      label: 'Bus', reward: passengerMission?.rewardCredits ?? 0, rating: passengerRating },
    { id: freeRoamId, test: 'btn-free-roam', type: 'free', name: 'Free Roam',
      label: 'Explore', reward: 0, rating: freeRoamCompleted ? '✓' : undefined },
  ];
  const bindings = [
    ['W / S', 'Throttle / brake'], ['A / D', 'Steering'], ['Space', 'Parking brake'],
    ['C', 'Camera'], ['G', 'Bus doors'], ['R', 'Recovery'], ['H', 'Horn'],
    ['Shift H', 'Hide HUD'], ['F', 'Headlights'], ['V', 'Wipers'], ['Q / E', 'Signals'],
    ['Z', 'Hazards'], ['L / X', 'Low range / diff lock'], ['U', 'AWD'],
    ['B', 'Retarder'], [', / .', 'Shift gear'], ['T', 'Driving side'], ['F9', 'Inspector'],
  ];
  return (
    <div className="dr-menu-overlay" role="dialog" aria-modal="true" aria-label="Main Menu"
      onKeyDown={event => {
        if (panel && event.key === 'Escape') {
          event.stopPropagation();
          closePanel();
        }
      }}>
      <div className="dr-launch">
        <header className="dr-launch-top">
          <span><svg width="38" height="23" viewBox="0 0 38 23" aria-hidden="true">
            <path fill="currentColor" d="M0 22 14 2l5 7 5-8 14 21H25l-6-8-5 8H0Zm8-4h4l5-6-3-4Zm14-6 5 6h4l-7-10Z"/>
          </svg> Zoji La <i/> Himalayas</span>
          <strong data-testid="menu-credits">{saveGame.credits.toLocaleString()} CR</strong>
        </header>
        <div className="dr-launch-title">
          <h1>DEADLY<br/><em>ROADS</em></h1>
          <span>World Truck &amp; Bus Simulator</span>
        </div>
        <section className="dr-launch-routes" aria-label="Expedition modes">
          <button className="dr-launch-drive" data-testid="btn-continue" onClick={onContinue}>
            {isPausedInGame ? 'Resume drive' : 'Continue journey'} <b aria-hidden="true">❯❯</b>
          </button>
          <div className="dr-launch-caption">New expedition <i/> 5.1 km</div>
          {routes.map((route, i) => (
            <button key={route.id} className="dr-launch-route" data-testid={route.test}
              onClick={() => onStartMission(route.id)}>
              <small>0{i+1}</small>
              <span>{route.name}<small>{route.label}{route.reward ? ' · +' + route.reward.toLocaleString() + ' CR' : ' · Open route'}</small></span>
              <b data-testid={'rating-' + route.type}>{route.rating ?? '›'}</b>
            </button>
          ))}
        </section>
        {selectedVehicle && <button className="dr-launch-vehicle" data-testid="menu-selected-vehicle"
          aria-expanded={panel === 'rig'} onClick={e => {
            detailsTrigger.current = e.currentTarget;
            setPanel(panel === 'rig' ? null : 'rig');
          }}>
          <small>{selectedVehicle.drivetrain} &nbsp; / &nbsp; {selectedVehicle.category}</small>
          <strong>{selectedVehicle.name} <b>+</b></strong>
          <span>Fuel {selectedFuelPct}% &nbsp; · &nbsp; Condition {selectedHealthPct}%</span>
        </button>}
        <nav aria-label="Tools">
          <button data-testid="btn-open-garage" onClick={onOpenGarage}>Garage</button>
          <button data-testid="btn-open-settings" onClick={onOpenSettings}>Settings</button>
          <button aria-expanded={panel === 'controls'} onClick={e => {
            detailsTrigger.current = e.currentTarget;
            setPanel(panel === 'controls' ? null : 'controls');
          }}>Controls</button>
        </nav>
        {panel && <section className="dr-launch-panel" aria-label="Details">
          <button autoFocus onClick={closePanel} aria-label="Close details">×</button>
          {panel === 'controls' ? <>
            <h2>Driver controls</h2>
            <div className="dr-launch-keys">{bindings.map(([key, label]) =>
              <div key={key}><kbd>{key}</kbd> {label}</div>)}</div>
          </> : selectedVehicle && <>
            <h2>{selectedVehicle.name}</h2>
            <p>{selectedVehicle.description}</p>
            <strong>{selectedVehicle.powerHp} HP · {selectedVehicle.torqueNm} Nm · {saveGame.vehicleCustomizations[selectedVehicle.id]?.driveHand ?? selectedVehicle.defaultDriveHand}</strong>
          </>}
        </section>}
      </div>
    </div>
  );
};
