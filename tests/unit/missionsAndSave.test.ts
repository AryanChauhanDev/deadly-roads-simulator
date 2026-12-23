import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import vehiclesJson from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import { EventBus } from '../../src/engine/EventBus.ts';
import { MissionManager } from '../../src/missions/MissionManager.ts';
import { IndexedDbStore } from '../../src/storage/IndexedDbStore.ts';
import { SaveManager } from '../../src/storage/SaveManager.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';
import {
  computeMissionRating,
  createDefaultSaveGame,
  createDefaultVehicleDamageState,
  validateAndMigrateSaveGame,
  type VehicleSpec,
  type VehicleTelemetry,
} from '../../src/schemas/index.ts';

const VEHICLES = (vehiclesJson as { vehicles: VehicleSpec[] }).vehicles;

function getVehicleSpec(id: string): VehicleSpec {
  const spec = VEHICLES.find((v) => v.id === id);
  if (!spec) throw new Error(`Missing vehicle spec: ${id}`);
  return spec;
}

function makeTelemetry(overrides: Partial<VehicleTelemetry> = {}): VehicleTelemetry {
  return {
    vehicleId: 'garuda-k650',
    category: 'truck',
    driveHand: 'RHD',
    speedKmh: 20,
    rpm: 1400,
    gear: 3,
    lowRange: false,
    diffLock: false,
    awdEngaged: true,
    retarderActive: false,
    handbrake: false,
    headlights: false,
    turnSignal: 'none',
    hazardLights: false,
    wipersActive: false,
    hornActive: false,
    doorsOpen: false,
    throttle: 0.4,
    brake: 0,
    steerAngleRad: 0,
    pitchDeg: 2,
    rollDeg: 1,
    fuelPct: 90,
    brakeHeatPct: 12,
    airPressurePsi: 115,
    cliffEdgeDistM: 1.5,
    currentSurface: 'gravel',
    slipRatio: 0,
    immobilized: false,
    damage: createDefaultVehicleDamageState(115),
    ...overrides,
  };
}

describe('MissionManager & SaveManager', () => {
  const roadGraph = createHimalayanRoadGraphSampler();
  const truckSpec = getVehicleSpec('garuda-k650');
  const busSpec = getVehicleSpec('himachal-sherpa-420');

  it('completes cargo mission cleanly with S rating and degrades fragility on collisions', () => {
    const bus = new EventBus();
    const updates: string[] = [];
    bus.on('mission:updated', (s) => updates.push(s.status));

    const mgr = new MissionManager(roadGraph, bus);
    const startState = mgr.startMission('mission-baltal-supply-run', truckSpec);
    expect(startState.status).toBe('active');
    expect(startState.cargoIntegrityPct).toBe(100);

    const startNode = roadGraph.getNode('node-baltal-depot')!;
    const summitNode = roadGraph.getNode('node-summit-village')!;

    // Smooth driving tick
    mgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 22 }), 0);

    // Impact reduces cargo integrity according to cargoFragility (0.65)
    const afterHit = mgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 18 }), 8800);
    expect(afterHit.collisions).toBe(1);
    expect(afterHit.cargoIntegrityPct).toBeLessThan(100);

    // A sustained contact can produce impulses separated by quiet solver steps.
    const rolling = makeTelemetry({ speedKmh: 18 });
    mgr.update(0.01, startNode.position, rolling, 0);
    const repeated = mgr.update(0.08, startNode.position, rolling, 8800);
    expect(repeated.collisions).toBe(1);
    expect(repeated.cargoIntegrityPct).toBe(afterHit.cargoIntegrityPct);
    const stronger = mgr.update(0.01, startNode.position, rolling, 17600);
    expect(stronger.collisions).toBe(1);
    expect(100 - stronger.cargoIntegrityPct).toBeCloseTo(2 * (100 - afterHit.cargoIntegrityPct));
    const separate = mgr.update(0.16, startNode.position, rolling, 8800);
    expect(separate.collisions).toBe(2);
    expect(separate.cargoIntegrityPct).toBeLessThan(repeated.cargoIntegrityPct);

    // Arrive cleanly in a fresh run -> S rating
    const cleanMgr = new MissionManager(roadGraph);
    cleanMgr.startMission('mission-baltal-supply-run', truckSpec);
    cleanMgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 15 }), 0);
    const completed = cleanMgr.update(
      0.25,
      { ...summitNode.position, x: summitNode.position.x + 5 },
      makeTelemetry({ speedKmh: 3.5 }),
      0,
    );

    expect(completed.status).toBe('completed');
    expect(completed.rating).toBe('S');
    expect(completed.earnedCredits).toBe(Math.round(1800 * 1.25));
    expect(updates.length).toBeGreaterThanOrEqual(2);

    // Total cargo loss forfeits payment while the trip stays active
    const failMgr = new MissionManager(roadGraph);
    failMgr.startMission('mission-baltal-supply-run', truckSpec);
    let failState = failMgr.getState();
    for (let i = 0; i < 6 && failState.status === 'active'; i++) {
      failState = failMgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 25 }), 35000);
      failMgr.update(0.25, startNode.position, makeTelemetry({ speedKmh: 25 }), 0);
    }
    expect(failState.status).toBe('active');
    expect(failState.cargoIntegrityPct).toBe(0);
    expect(failState.earnedCredits).toBe(0);
    const restored = new MissionManager(roadGraph);
    restored.restoreMission(failState);
    restored.recordRecovery();
    const arrival = restored.update(0.25, summitNode.position, makeTelemetry({speedKmh: 0}), 0);
    expect(arrival).toMatchObject({ status: 'completed', earnedCredits: 0, recoveriesUsed: 1 });
    expect(restored.takeReward()).toBe(0);
  });

  it('handles passenger multi-stop boarding/alighting, comfort & panic levels, and S/A/B/C ratings', () => {
    const mgr = new MissionManager(roadGraph);
    const initial = mgr.startMission('mission-zoji-ridge-express', busSpec);
    expect(initial.status).toBe('active');
    expect(initial.aboardPassengers).toBe(0);
    expect(initial.panicLevel).toBe('calm');

    const stop0 = roadGraph.getNode('node-baltal-depot')!;
    const stop1 = roadGraph.getNode('node-mid-shelter')!;
    const stop2 = roadGraph.getNode('node-summit-village')!;

    // Board at origin stop 0 (speed < 4 km/h)
    const service = (position: typeof stop0.position) => {
      const bus = makeTelemetry({ category: 'bus', vehicleId: busSpec.id, speedKmh: 0, doorsOpen: true });
      const before = mgr.getState();
      for (let i = 0; i < 6; i++) mgr.update(0.25,position,{...bus,doorsOpen:false},0);
      expect(mgr.getState().aboardPassengers).toBe(before.aboardPassengers);
      for (let i = 0; i < 78; i++) mgr.update(0.25,position,bus,0);
      return mgr.getState();
    };
    const afterBoard = service(stop0.position);
    expect(afterBoard.stopsCompleted).toBe(1);
    expect(afterBoard.currentStopIdx).toBe(1);
    expect(afterBoard.aboardPassengers).toBe(26);
    const evacuation = new MissionManager(roadGraph);
    evacuation.restoreMission(afterBoard);
    evacuation.evacuate();
    expect(evacuation.getState()).toMatchObject({evacuated:26, aboardPassengers:0, riders:[], status:'active'});
    for (let i = 0; i < 4; i++) evacuation.update(0.25, stop2.position,
      makeTelemetry({category: 'bus', speedKmh: 0, doorsOpen: true}), 0);
    expect(evacuation.getState()).toMatchObject({status: 'completed', earnedCredits: 0, riders: []});

    // Harsh braking and cliff-edge driving lowers comfort & escalates panic
    let scared = afterBoard;
    for (let i = 0; i < 30; i++) {
      scared = mgr.update(
        0.2,
        { x: stop0.position.x, y: stop0.position.y, z: stop0.position.z + 100 },
        makeTelemetry({
          category: 'bus',
          vehicleId: busSpec.id,
          speedKmh: 28,
          brake: 0.9,
          cliffEdgeDistM: 0.25,
          rollDeg: 24,
        }),
        0,
      );
    }
    expect(scared.passengerComfortPct).toBeLessThan(70);
    expect(scared.panicLevel).toBe('terrified');

    // Intermediate stop at Chorten Tea-House Shelter
    const midStop = service(stop1.position);
    expect(new Set(midStop.riders?.map(r => r.seat)).size).toBe(26);
    expect(midStop.riders?.filter(r => r.ticket.startsWith(stop1.id))).toHaveLength(13);
    expect(midStop.stopsCompleted).toBe(2);
    expect(midStop.currentStopIdx).toBe(2);
    expect(midStop.aboardPassengers).toBe(26);

    // Final alighting at Gompa Summit Village
    const finished = service(stop2.position);
    expect(finished.status).toBe('completed');
    expect(finished.stopsCompleted).toBe(3);
    expect(mgr.takeReward()).toBe(finished.earnedCredits);
    expect(mgr.takeReward()).toBe(0);
    expect(finished.aboardPassengers).toBe(0);
    expect(['A', 'B', 'C']).toContain(finished.rating);

    // Verify S / A / B / C rating tiers explicitly
    expect(computeMissionRating(300, 480, 98, 0, 0)).toBe('S');
    expect(computeMissionRating(490, 480, 84, 0, 2)).toBe('A');
    expect(computeMissionRating(520, 480, 74, 1, 0)).toBe('B');
    expect(computeMissionRating(900, 480, 50, 2, 3)).toBe('C');
  });

  it('persists and migrates SaveGameV1 via SaveManager and fake-indexeddb', async () => {
    const dbName = `deadly-roads-test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const store1 = new IndexedDbStore(dbName);
    const saveMgr1 = new SaveManager(store1, 'test-slot');

    // Initial load returns default SaveGameV1
    const initial = await saveMgr1.load();
    expect(initial.schemaVersion).toBe(1);
    expect(initial.credits).toBe(2500);
    expect(initial.selectedVehicleId).toBe('garuda-k650');

    // Persist modified state
    const updated = {
      ...initial,
      credits: 4850,
      selectedVehicleId: 'himachal-sherpa-420',
      weather: 'rain' as const,
      completedMissionIds: ['mission-baltal-supply-run'],
      bestMissionRatings: { 'mission-baltal-supply-run': 'S' as const },
      vehicleFuelPct: {
        ...initial.vehicleFuelPct,
        'himachal-sherpa-420': 64.5,
      },
    };
    await saveMgr1.save(updated);
    await saveMgr1.dispose();

    // Read back with a fresh SaveManager / IndexedDbStore instance
    const store2 = new IndexedDbStore(dbName);
    const saveMgr2 = new SaveManager(store2, 'test-slot');
    const loaded = await saveMgr2.load();

    expect(loaded.credits).toBe(4850);
    expect(loaded.selectedVehicleId).toBe('himachal-sherpa-420');
    expect(loaded.weather).toBe('rain');
    expect(loaded.completedMissionIds).toEqual(['mission-baltal-supply-run']);
    expect(loaded.bestMissionRatings['mission-baltal-supply-run']).toBe('S');
    expect(loaded.vehicleFuelPct['himachal-sherpa-420']).toBeCloseTo(64.5, 2);

    const resetState = await saveMgr2.reset();
    expect(resetState.credits).toBe(2500);
    await saveMgr2.dispose();
  });

  it('validates and migrates SaveGameV1 payloads safely', () => {
    expect(validateAndMigrateSaveGame(null)).toBeNull();
    expect(validateAndMigrateSaveGame('invalid')).toBeNull();
    expect(validateAndMigrateSaveGame({ schemaVersion: 99, credits: 100 })).toBeNull();

    const base = createDefaultSaveGame();
    const partial = {
      schemaVersion: 1,
      credits: 9999,
      accessibility: { highContrastHud: true },
      playerPose: {
        worldPos: { x: 12, y: 3000, z: 1500 },
        segmentId: 'seg-alt-ridge',
      },
    };

    const migrated = validateAndMigrateSaveGame(partial);
    expect(migrated).not.toBeNull();
    expect(migrated!.credits).toBe(9999);
    expect(migrated!.accessibility.highContrastHud).toBe(true);
    expect(migrated!.accessibility.uiScale).toBe(base.accessibility.uiScale);
    expect(migrated!.playerPose.segmentId).toBe('seg-alt-ridge');
    expect(migrated!.playerPose.worldPos.z).toBe(1500);
    expect(migrated!.vehicleHealth['garuda-k650'].overallPct).toBe(100);
  });
});
