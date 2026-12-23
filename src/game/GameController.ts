import { BreakawayParts } from '../vehicles/BreakawayParts.ts';
import { RescueDispatch } from '../ai/RescueDispatch.ts';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import HavokPhysics from '@babylonjs/havok';
import { LivingWorldEngine, type LivingWorldSnapshots } from '../ai/index.ts';
import { ProceduralAudioEngine } from '../audio/index.ts';
import {
  BabylonEngineManager,
  CAMERA_ORDER,
  EventBus,
  FIXED_DT,
  FixedTimestepLoop,
  GraphicsPresetManager,
  InputManager,
  PerformanceGovernor,
  type DiscreteInputAction,
  type TouchInputState,
} from '../engine/index.ts';
import { MISSIONS_CATALOG, MissionManager } from '../missions/MissionManager.ts';
import {
  HeavyVehiclePhysics,
  RecoverySystem,
  type RecoveryActionResult,
  type RecoveryStatus,
} from '../physics/index.ts';
import economyJson from '../schemas/data/economy.json' with { type: 'json' };
import vehiclesJson from '../schemas/data/vehicles.json' with { type: 'json' };
import {
  createDefaultVehicleDamageState,
  type AccessibilitySettings,
  type CameraMode,
  type DamageComponentId,
  type DeadlyRoadsDebugAPI,
  type DeadlyRoadsDebugSnapshot,
  type EconomyConfigSpec,
  type GarageUpgradeId,
  type GraphicsPreset,
  type MissionSpec,
  type MobileFpsMode,
  type PerformanceTelemetry,
  type SaveGameV1,
  type VehicleCustomization,
  type VehicleSpec,
  type VehicleTelemetry,
  type WeatherId,
} from '../schemas/index.ts';
import { SaveManager } from '../storage/index.ts';
import {
  VehicleAnimationController,
  VehicleDeformationSystem,
  buildGarudaTruckBundle,
  buildHimachalBusBundle,
  type VehicleMeshBundle,
} from '../vehicles/index.ts';
import {
  ChunkStreamer,
  FloatingOriginManager,
  MountainHeightField,
  ProceduralPBRMaterials,
  RoadGraphSampler,
  SkyAndDayNightSystem,
  TerrainChunkBuilder,
  WeatherAndDisasterSystem,
  createHimalayanRoadGraphSampler,
} from '../world/index.ts';

declare global {
  interface Window {
    __DEADLY_ROADS_DEBUG__?: DeadlyRoadsDebugAPI;
  }
}

export const VEHICLES_CATALOG: VehicleSpec[] = (
  vehiclesJson as { schemaVersion: 1; vehicles: VehicleSpec[] }
).vehicles;
export const ECONOMY_CONFIG: EconomyConfigSpec = economyJson as EconomyConfigSpec;

export function getVehicleSpecById(id: string): VehicleSpec {
  return VEHICLES_CATALOG.find((v) => v.id === id) ?? VEHICLES_CATALOG[0];
}

export interface UIStateSnapshot {
  initialized: boolean;
  initError: string | null;
  paused: boolean;
  inMenu: boolean;
  saveGame: SaveGameV1;
  debugSnapshot: DeadlyRoadsDebugSnapshot;
  activeMission: MissionSpec;
  activeVehicle: VehicleSpec;
  nextStopName: string;
  nextStopDistanceM: number;
  altitudeM: number;
  gradientPct: number;
  recoveryStatus: RecoveryStatus;
  audioMuted: boolean;
  audioVolume: number;
}

export class GameController {
  private readonly canvas: HTMLCanvasElement;
  private readonly onUiState: (state: UIStateSnapshot) => void;

  private readonly eventBus = new EventBus();
  private readonly saveManager = new SaveManager();
  private readonly inputManager = new InputManager();
  private readonly audio = new ProceduralAudioEngine();
  private readonly fixedLoop = new FixedTimestepLoop();
  private readonly recoverySystem = new RecoverySystem(this.eventBus);

  private engineManager: BabylonEngineManager | null = null;
  private originManager!: FloatingOriginManager;
  private roadGraph!: RoadGraphSampler;
  private heightField!: MountainHeightField;
  private materials!: ProceduralPBRMaterials;
  private chunkBuilder!: TerrainChunkBuilder;
  private chunkStreamer!: ChunkStreamer;
  private skySystem!: SkyAndDayNightSystem;
  private weatherSystem!: WeatherAndDisasterSystem;
  private presetManager!: GraphicsPresetManager;
  private perfGovernor!: PerformanceGovernor;
  private livingWorld!: LivingWorldEngine;
  private response!: RescueDispatch;
  private missionManager!: MissionManager;

  private camera!: FreeCamera;
  private vehicleBundle: VehicleMeshBundle | null = null;
  private vehiclePhysics: HeavyVehiclePhysics | null = null;
  private vehicleAnim: VehicleAnimationController | null = null;
  private breakaway?: BreakawayParts;
  private vehicleDeform: VehicleDeformationSystem | null = null;
  private unregisterOriginVehicle: (() => void) | null = null;

  private saveGame!: SaveGameV1;
  private paused = true;
  private inMenu = true;
  private showcaseTime = 0;
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private cameraMode: CameraMode = 'chase';
  private initialized = false;
  private initError: string | null = null;

  private inputOverride: Partial<{ throttle: number; brake: number; steer: number }> | null = null;
  private lastCollisionImpulse = 0;
  private autoSaveTimerS = 0;
  private uiEmitTimerS = 0;
  private latestLivingSnapshots: LivingWorldSnapshots = {
    aiVehicles: [],
    pedestrians: [],
    wildlife: [],
    recentAlerts: [],
  };
  private audioVolume = 0.72;
  private lastRiders?: ReturnType<MissionManager['getState']>['riders'];
  private orbitYaw = 0.55;
  private orbitPitch = 0.28;
  private orbitRadius = 13.5;

  private bindOrbitControls(): void {
    const canvas = this.canvas;
    const events = new AbortController();
    const { signal } = events;
    let drag: { id: number; x: number; y: number } | undefined;
    const active = () => this.cameraMode === 'orbit' && !this.inMenu && !this.paused;
    canvas.addEventListener('pointerdown', e => {
      if (!active() || drag || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }, { signal });
    canvas.addEventListener('pointermove', e => {
      if (!active() || drag?.id !== e.pointerId) return;
      this.orbitYaw -= (e.clientX - drag.x) * 0.007;
      this.orbitPitch = Math.max(0.04, Math.min(1.25,
        this.orbitPitch + (e.clientY - drag.y) * 0.006));
      drag.x = e.clientX;
      drag.y = e.clientY;
    }, { signal });
    canvas.addEventListener('lostpointercapture', e => {
      if (drag?.id === e.pointerId) drag = undefined;
    }, { signal });
    canvas.addEventListener('wheel', e => {
      if (!active() || e.ctrlKey) return;
      e.preventDefault();
      const pixels = e.deltaY * (e.deltaMode === 0 ? 1 : e.deltaMode === 1 ? 16 : canvas.clientHeight);
      this.orbitRadius = Math.max(8, Math.min(25, this.orbitRadius * Math.exp(pixels * 0.001)));
    }, { passive: false, signal });
    this.unsubs.push(() => events.abort());
  }

  private readonly camPosSmoothed = new Vector3();
  private readonly camLookSmoothed = new Vector3();
  private camSmoothedReady = false;
  private readonly unsubs: Array<() => void> = [];

  constructor(canvas: HTMLCanvasElement, onUiState: (state: UIStateSnapshot) => void) {
    this.canvas = canvas;
    this.onUiState = onUiState;
    this.bindOrbitControls();
  }

  public async init(): Promise<void> {
    try {
      this.saveGame = await this.saveManager.load();

      this.engineManager = await BabylonEngineManager.create(this.canvas, {
        antialias: true,
      });
      const { engine, scene, backend } = this.engineManager;

      const havokInstance = await HavokPhysics({
        locateFile: () => '/wasm/HavokPhysics.wasm',
      });
      const havokPlugin = new HavokPlugin(true, havokInstance);
      scene.enablePhysics(new Vector3(0, -9.81, 0), havokPlugin);
      // Step Havok in 1:1 lockstep inside stepSimulation(dt) so fixed-timestep forces
      // and headless deterministic test steps never desync from render frame delta.
      // Havok converts forces and torque to impulses using its configured step.
      havokPlugin.setTimeStep(FIXED_DT);
      scene.physicsEnabled = false;

      this.roadGraph = createHimalayanRoadGraphSampler();
      this.heightField = new MountainHeightField(this.roadGraph);

      const spawnSample = this.roadGraph.sampleSegment(
        this.saveGame.playerPose.segmentId || 'seg-main-01',
        this.saveGame.playerPose.sNorm || 0.01,
      );

      this.originManager = new FloatingOriginManager({
        initialOriginOffset: {
          x: Math.round(spawnSample.worldPos.x),
          y: Math.round(spawnSample.worldPos.y),
          z: Math.round(spawnSample.worldPos.z),
        },
        rebaseThresholdM: 500,
        syncBody: (body, node) => havokPlugin.setPhysicsBodyTransformation(body, node),
        eventBus: this.eventBus,
        scene,
      });

      this.materials = new ProceduralPBRMaterials(scene);
      this.chunkBuilder = new TerrainChunkBuilder(
        scene,
        this.heightField,
        this.materials,
        this.originManager,
      );
      this.presetManager = new GraphicsPresetManager(this.saveGame.selectedPreset, this.eventBus);
      const profile = this.presetManager.getProfile();

      this.chunkStreamer = new ChunkStreamer(this.chunkBuilder, {
        vegetationDensity: profile.vegetationDensity,
      });

      this.skySystem = new SkyAndDayNightSystem(scene, this.saveGame.selectedPreset, backend);
      this.weatherSystem = new WeatherAndDisasterSystem({
        scene,
        roadGraph: this.roadGraph,
        originManager: this.originManager,
        materials: this.materials,
        eventBus: this.eventBus,
        heightField: this.heightField,
        initialWeather: this.saveGame.weather,
        initialTimeOfDayHours: this.saveGame.worldTimeHours,
      });
      if (this.saveGame.activeRockfalls.length > 0) {
        this.weatherSystem.loadRockfallStates(this.saveGame.activeRockfalls);
      }

      this.perfGovernor = new PerformanceGovernor(engine, scene, backend);

      this.camera = new FreeCamera('deadly-roads-main-cam', new Vector3(0, 5, -14), scene);
      this.camera.minZ = 0.25;
      this.camera.maxZ = 8000;
      this.camera.fov = 0.92;
      scene.activeCamera = this.camera;

      this.presetManager.applyPreset(this.saveGame.selectedPreset, {
        engine,
        scene,
        shadowGenerator: this.skySystem.getShadowGenerator(),
      });

      this.livingWorld = new LivingWorldEngine({
        groundHeight: (x, z) => this.heightField.sampleGroundHeight(x, z),
        scene,
        roadGraph: this.roadGraph,
        eventBus: this.eventBus,
        initialOriginOffset: this.originManager.getOriginOffset(),
      });

      this.response = new RescueDispatch(this.roadGraph, this.originManager, scene, this.saveGame.rescueCall);
      this.missionManager = new MissionManager(this.roadGraph, this.eventBus);
      if (
        this.saveGame.activeMissionSnapshot &&
        this.saveGame.activeMissionSnapshot.missionId &&
        this.saveGame.activeMissionSnapshot.status === 'active'
      ) {
        this.missionManager.restoreMission(this.saveGame.activeMissionSnapshot);
      } else {
        this.missionManager.startMission(
          'mission-himalayan-free-roam',
          getVehicleSpecById(this.saveGame.selectedVehicleId),
        );
      }

      this.unsubs.push(
        this.eventBus.on('vehicle:collision', (ev) => {
          this.lastCollisionImpulse = Math.max(this.lastCollisionImpulse, ev.impulse);
          this.audio.triggerImpact(ev.impulse);
        }),
        this.eventBus.on('rockfall:triggered', () => {
          this.audio.triggerRockfallRumble(2.4);
        }),
      );

      this.chunkStreamer.preloadAround(this.saveGame.playerPose.worldPos);
      this.spawnPlayerVehicle(this.saveGame.selectedVehicleId, true);

      this.fixedLoop.setMobileFpsMode(this.saveGame.mobileFpsMode);
      this.fixedLoop.start(
        (dt) => this.stepSimulation(dt),
        (frameMs, physicsMs) => this.onFrameRendered(frameMs, physicsMs),
      );

      this.installDebugApi();
      this.initialized = true;
      this.emitUiState();
    } catch (err) {
      this.initError = err instanceof Error ? err.message : String(err);
      this.initialized = true;
      this.emitUiState();
    }
  }

  private spawnPlayerVehicle(vehicleId: string, useSavedPose: boolean): void {
    if (!this.engineManager) return;
    const { scene } = this.engineManager;
    const spec = getVehicleSpecById(vehicleId);

    this.unregisterOriginVehicle?.();
    this.unregisterOriginVehicle = null;
    this.vehicleAnim?.dispose();
    this.vehicleAnim = null;
    this.breakaway?.dispose();
    this.vehiclePhysics?.dispose();
    this.vehiclePhysics = null;
    if (this.vehicleBundle) {
      for (const m of this.vehicleBundle.allMeshes) {
        this.skySystem.removeShadowCaster(m);
      }
      this.vehicleBundle.dispose();
      this.vehicleBundle = null;
    }

    const custom: VehicleCustomization = this.saveGame.vehicleCustomizations[spec.id] ?? {
      paintHex: spec.primaryColor,
      accentHex: spec.accentColor,
      driveHand: spec.defaultDriveHand,
      installedUpgrades: [],
    };
    const savedHealth =
      this.saveGame.vehicleHealth[spec.id] ?? createDefaultVehicleDamageState(spec.airTankCapacityPsi);
    const savedFuel = this.saveGame.vehicleFuelPct[spec.id] ?? 100;

    this.vehicleBundle =
      spec.category === 'bus'
        ? buildHimachalBusBundle(scene, spec, custom.driveHand, custom.paintHex, custom.accentHex)
        : buildGarudaTruckBundle(scene, spec, custom.driveHand, custom.paintHex, custom.accentHex);

    for (const m of this.vehicleBundle.allMeshes) {
      this.skySystem.addShadowCaster(m, false);
    }

    this.breakaway = new BreakawayParts(this.vehicleBundle.deformableParts,
      this.originManager, savedHealth.detachedParts ?? []);
    this.vehicleDeform = new VehicleDeformationSystem(this.vehicleBundle);
    this.vehicleDeform.replayHits(savedHealth.deformHits, savedHealth.components.windshield ?? 1);

    const activeMission = this.missionManager.getActiveSpec();
    const initialCargoKg =
      activeMission.type === 'cargo'
        ? activeMission.cargoWeightKg
        : spec.category === 'truck'
          ? 1800
          : 0;
    const initialPax =
      activeMission.type === 'passenger'
        ? Math.min(this.missionManager.getState().aboardPassengers, spec.passengerCapacity)
        : 0;

    this.vehiclePhysics = new HeavyVehiclePhysics(spec, {
      scene,
      chassisNode: this.vehicleBundle.chassisRoot,
      managedOrigin: true,
      eventBus: this.eventBus,
      initialCargoKg,
      initialPassengers: initialPax,
      initialFuelPct: savedFuel,
      initialDriveHand: custom.driveHand,
      installedUpgrades: custom.installedUpgrades,
    });
    this.vehiclePhysics.damageSystem.loadState(savedHealth);
    this.vehiclePhysics.damageSystem.setDeformCallback((localPos, localNormal, impulse, wsHealth) => {
      const detached = this.breakaway?.impact(localPos, impulse);
      if (detached) this.vehiclePhysics?.damageSystem.recordDetachedPart(detached);
      this.vehicleDeform?.applyImpact(localPos, localNormal, impulse, wsHealth);
    });

    this.unregisterOriginVehicle = this.originManager.registerDynamicNode(
      this.vehicleBundle.chassisRoot,
      this.vehiclePhysics.physicsBody,
    );

    if (useSavedPose) {
      this.vehiclePhysics.placeAtWorldPose(
        this.saveGame.playerPose.worldPos,
        this.saveGame.playerPose.rotationQuat,
        this.originManager.getOriginOffset(),
      );
      this.vehiclePhysics.setImmobilized(this.saveGame.playerPose.immobilized);
    } else {
      const sample = this.roadGraph.sampleSegment('seg-main-01', 0.015);
      this.vehiclePhysics.placeAlongRoadSample(sample, this.originManager.getOriginOffset(), 0);
    }

    this.vehicleBundle.setCargoLoadRatio(
      spec.maxPayloadKg > 0 ? Math.min(1, initialCargoKg / spec.maxPayloadKg) : 0,
    );
    this.lastRiders = undefined;
    this.vehicleBundle.setPassengerCount(initialPax);

    this.vehicleAnim = new VehicleAnimationController(scene, this.vehicleBundle, spec);
    this.camSmoothedReady = false;
    this.updateCamera(0.016, true);
  }

  private stepSimulation(dt: number): void {
    if (!this.engineManager || !this.vehiclePhysics || !this.vehicleBundle || !this.vehicleAnim) {
      return;
    }

    const worldPos = this.vehiclePhysics.getWorldPosition(this.originManager.getOriginOffset());
    const localPos = this.vehiclePhysics.getLocalPosition();

    // Always keep chunks & sky updated even while menu/paused
    this.chunkStreamer.requestAround(worldPos);
    this.materials.updateWaterAnimation(dt);

    const weatherState = this.weatherSystem.getWeatherState();
    this.skySystem.update({
      timeOfDayHours: weatherState.timeOfDayHours,
      weather: weatherState.weather,
      followLocalPos: new Vector3(localPos.x, localPos.y, localPos.z),
      presetProfile: this.presetManager.getProfile(),
      dtS: dt,
    });

    if (this.paused || this.inMenu) {
      this.updateCamera(dt, false);
      this.uiEmitTimerS += dt;
      if (this.uiEmitTimerS >= 0.15) {
        this.uiEmitTimerS = 0;
        this.emitUiState();
      }
      return;
    }

    // 1. Poll user / override input
    const polled = this.inputManager.poll(this.saveGame.accessibility);
    for (const action of polled.actions) {
      if (action === 'cycle_camera') {
        this.cycleCameraMode();
      }
    }
    const effectiveInput = {
      throttle: this.inputOverride?.throttle ?? polled.throttle,
      brake: this.inputOverride?.brake ?? polled.brake,
      steer: this.inputOverride?.steer ?? polled.steer,
      horn: polled.horn,
      actions: polled.actions,
      autoShiftAssist: this.saveGame.accessibility.autoShiftAssist,
    };

    // 2. Step vehicle physics & Havok in lockstep
    const telemetry = this.vehiclePhysics.step(dt, effectiveInput, {
      sampleRoad: (wp, hint) => this.roadGraph.findClosestSample(wp, hint),
      getWeatherState: () => this.weatherSystem.getWeatherState(),
      getWaterDepthM: (wp) => this.chunkBuilder.getWaterCrossingDepth(wp).depthM,
      getOriginOffset: () => this.originManager.getOriginOffset(),
      sampleTerrainFallback: (wp) => {
        const y = this.heightField.sampleGroundHeight(wp.x, wp.z);
        const eps = 0.8;
        const n = new Vector3(
          this.heightField.sampleGroundHeight(wp.x - eps, wp.z) -
            this.heightField.sampleGroundHeight(wp.x + eps, wp.z),
          2 * eps,
          this.heightField.sampleGroundHeight(wp.x, wp.z - eps) -
            this.heightField.sampleGroundHeight(wp.x, wp.z + eps),
        ).normalize();
        return { elevationY: y, normal: { x: n.x, y: n.y, z: n.z } };
      },
    });

    // Step Havok physics world by exact fixed dt
    const physicsEngine = this.engineManager.scene.getPhysicsEngine();
    if (physicsEngine) {
      this.engineManager.scene.onBeforePhysicsObservable.notifyObservers(this.engineManager.scene);
      physicsEngine._step(dt);
      this.engineManager.scene.onAfterPhysicsObservable.notifyObservers(this.engineManager.scene);
    }

    if (this.lastCollisionImpulse > 0) this.breakaway?.flush(this.vehiclePhysics.getLinearVelocity());
    const newWorldPos = this.vehiclePhysics.getWorldPosition(this.originManager.getOriginOffset());
    const newLocalPos = this.vehiclePhysics.getLocalPosition();
    const roadSample =
      this.vehiclePhysics.lastRoadSample ?? this.roadGraph.findClosestSample(newWorldPos);

    // 3. Floating origin rebase check
    if (this.originManager.checkAndRebase(newLocalPos)) this.camSmoothedReady = false;

    // 4. Weather & rockfall simulation
    this.weatherSystem.update(dt, newWorldPos, this.vehiclePhysics.getLocalPosition(), true);
    const updatedWeather = this.weatherSystem.getWeatherState();

    // 5. Autonomous Living World AI (traffic, passing bays, rockfall reroutes, wildlife, dispatcher)
    // Project the chassis forward axis (+Z) onto the local road tangent.
    // Heading stays defined while parked and when backing into a turnout.
    const q = this.vehiclePhysics.getRotationQuat();
    const tangent = roadSample.tangent;
    const alongRoad = 2 * (q.x * q.z + q.w * q.y) * tangent.x
      + 2 * (q.y * q.z - q.w * q.x) * tangent.y
      + (1 - 2 * (q.x * q.x + q.y * q.y)) * tangent.z;
    this.latestLivingSnapshots = this.livingWorld.update({
      dt,
      playerPose: {
        worldPos: newWorldPos,
        segmentId: roadSample.segmentId,
        sNorm: roadSample.sNorm,
        direction: alongRoad >= 0 ? 1 : -1,
        lengthM: this.vehiclePhysics.spec.lengthM,
      },
      vehicleTelemetry: telemetry,
      weather: updatedWeather,
      rockfalls: this.weatherSystem.getRockfallStates(),
    });

    // 6. Vehicle animations & Audio
    const wheelKeys: DamageComponentId[] =
      this.vehiclePhysics.spec.axles.length === 3
        ? ['wheel_fl', 'wheel_fr', 'wheel_ml', 'wheel_mr', 'wheel_rl', 'wheel_rr']
        : ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
    const wheelWobbles = wheelKeys.map((k) => {
      const wh = telemetry.damage.components[k] ?? 1;
      return wh < 0.5 ? (0.5 - wh) * 0.25 : 0;
    });
    this.vehicleAnim.update(
      dt,
      telemetry,
      this.vehiclePhysics.wheelAngles,
      this.vehiclePhysics.suspensionOffsets,
      wheelWobbles,
      updatedWeather.weather,
      this.cameraMode,
      this.saveGame.selectedPreset,
    );

    this.audio.update(telemetry, updatedWeather.weather, dt);

    // 7. Recovery & Mission progression
    const incident = this.recoverySystem.update(dt, telemetry, newWorldPos, roadSample, this.vehiclePhysics);
    if (incident.immobilized && !this.response.call) {
      const mechanical = incident.reason === 'out_of_fuel' || incident.reason === 'engine_destroyed';
      this.response.request(roadSample, mechanical, mechanical ? 0 : this.missionManager.getState().aboardPassengers);
    }
    if (this.response.call && this.response.step(dt, this.weatherSystem.getRockfallStates(), updatedWeather.weather === 'storm')
        && this.response.call.passengers) this.missionManager.evacuate();
    const missionState = this.missionManager.update(
      dt,
      newWorldPos,
      telemetry,
      this.lastCollisionImpulse,
    );
    this.lastCollisionImpulse = 0;

    if (this.vehicleBundle.category === 'bus') {
      const riders = missionState.riders;
      if (riders && this.lastRiders !== riders) {
        this.lastRiders = riders;
        let baggage = 0, x = 0, z = 0;
        this.vehicleBundle.dynamicLoad.passengerMeshes.forEach((mesh, seat) => {
          const rider = riders.find(r => r.seat === seat);
          mesh.isVisible = !!rider;
          for (const child of mesh.getChildMeshes()) child.isVisible = !!rider;
          if (!rider) return;
          baggage += rider.luggageKg;
          x += mesh.position.x * (72 + rider.luggageKg);
          z += mesh.position.z * (72 + rider.luggageKg);
        });
        this.vehiclePhysics.setCabinLoad(baggage, riders.length, {x,z});
      }
    }
    if (missionState.status === 'completed' && !missionState.rewardPaid && missionState.earnedCredits > 0) {
      const mId = this.missionManager.getActiveSpec().id;
      if (!this.saveGame.completedMissionIds.includes(mId)) {
        this.saveGame.completedMissionIds.push(mId);
      }
      const prevRating = this.saveGame.bestMissionRatings[mId];
      const rankOrder = { S: 4, A: 3, B: 2, C: 1 };
      if (!prevRating || rankOrder[missionState.rating] > rankOrder[prevRating]) {
        this.saveGame.bestMissionRatings[mId] = missionState.rating;
      }
      this.saveGame.credits += this.missionManager.takeReward();
      void this.persistSaveNow();
    }

    // 8. Camera & periodic autosave/UI sync
    this.updateCamera(dt, false);

    this.autoSaveTimerS += dt;
    if (this.autoSaveTimerS >= 6.0) {
      this.autoSaveTimerS = 0;
      void this.persistSaveNow();
    }

    this.uiEmitTimerS += dt;
    if (this.uiEmitTimerS >= 0.08) {
      this.uiEmitTimerS = 0;
      this.emitUiState();
    }
  }

  private onFrameRendered(frameMs: number, physicsMs: number): void {
    if (!this.engineManager || !this.perfGovernor) return;
    this.engineManager.scene.render();
    this.perfGovernor.recordFrame(frameMs, physicsMs, this.chunkStreamer.activeChunkCount);
  }

  private updateCamera(dt: number, snap: boolean): void {
    if (!this.vehicleBundle || !this.camera) return;

    if (this.inMenu) {
      // Frame the current rig directly in the existing scene. Preserve the
      // driver's camera choice, including orbit yaw and zoom, across menus.
      const root = this.vehicleBundle.chassisRoot;
      const world = root.computeWorldMatrix(true);
      const aspect = this.camera.getEngine().getAspectRatio(this.camera);
      const portrait = aspect < 1;
      const length = this.vehiclePhysics?.spec.lengthM ?? 8;
      this.showcaseTime += dt;
      const drift = this.reduceMotion.matches ? 0 : Math.sin(this.showcaseTime * 0.16);
      const distance = (length * 0.65 + 6.2) * (portrait ? 0.91 / aspect : 1);
      const yaw = 0.54 + drift * 0.095;
      const eye = Vector3.TransformCoordinates(new Vector3(Math.sin(yaw) * distance,
        3.3 + drift * 0.14, Math.cos(yaw) * distance), world);
      const origin = this.originManager.getOriginOffset();
      eye.y = Math.max(eye.y, this.heightField.sampleGroundHeight(eye.x + origin.x, eye.z + origin.z) - origin.y + 1);
      const target = root.position.clone();
      target.y += portrait ? 1.6 - distance * 0.16 : 1.55;
      if (!portrait) {
        const offset = distance * Math.min(aspect * 0.142, 0.32);
        const right = new Vector3(eye.z - target.z, 0, target.x - eye.x).normalize();
        target.addInPlace(right.scale(offset));
      }
      this.camera.position.copyFrom(eye);
      this.camera.setTarget(target);
      this.camSmoothedReady = false;
      return;
    }

    if (this.cameraMode === 'orbit') {
      const rootPos = this.vehicleBundle.chassisRoot.position;
      const radius = this.orbitRadius * Math.cos(this.orbitPitch);
      const x = rootPos.x + Math.sin(this.orbitYaw) * radius;
      const z = rootPos.z + Math.cos(this.orbitYaw) * radius;
      const origin = this.originManager.getOriginOffset();
      const ground = this.heightField.sampleGroundHeight(x + origin.x, z + origin.z) - origin.y;
      const lookAt = new Vector3(rootPos.x, rootPos.y + 1.4, rootPos.z);
      const targetPos = new Vector3(x,
        Math.max(ground + 0.65, lookAt.y + this.orbitRadius * Math.sin(this.orbitPitch)), z);
      if (snap || !this.camSmoothedReady) {
        this.camPosSmoothed.copyFrom(targetPos);
        this.camLookSmoothed.copyFrom(lookAt);
        this.camSmoothedReady = true;
      } else {
        Vector3.LerpToRef(this.camPosSmoothed, targetPos, 1 - Math.exp(-8 * dt), this.camPosSmoothed);
        Vector3.LerpToRef(this.camLookSmoothed, lookAt, 1 - Math.exp(-10 * dt), this.camLookSmoothed);
      }
      this.camera.position.copyFrom(this.camPosSmoothed);
      this.camera.setTarget(this.camLookSmoothed);
      return;
    }

    const anchorNode = this.vehicleBundle.cameraAnchors[this.cameraMode];
    const lookNode = this.vehicleBundle.cameraLookTargets[this.cameraMode];
    anchorNode.computeWorldMatrix(true);
    lookNode.computeWorldMatrix(true);
    const desiredPos = anchorNode.getAbsolutePosition().clone();
    const desiredLook = lookNode.getAbsolutePosition().clone();

    if (this.cameraMode === 'chase') {
      const originOffset = this.originManager.getOriginOffset();
      const groundLocalY =
        this.heightField.sampleGroundHeight(desiredPos.x + originOffset.x, desiredPos.z + originOffset.z) -
        originOffset.y;
      if (desiredPos.y < groundLocalY + 1.5) {
        desiredPos.y = groundLocalY + 1.5;
      }
    }

    if (snap || !this.camSmoothedReady || this.cameraMode === 'cab' || this.cameraMode === 'hood' || this.cameraMode === 'passenger' || this.cameraMode === 'wheel') {
      this.camPosSmoothed.copyFrom(desiredPos);
      this.camLookSmoothed.copyFrom(desiredLook);
      this.camSmoothedReady = true;
    } else {
      Vector3.LerpToRef(this.camPosSmoothed, desiredPos, 1 - Math.exp(-9 * dt), this.camPosSmoothed);
      Vector3.LerpToRef(this.camLookSmoothed, desiredLook, 1 - Math.exp(-12 * dt), this.camLookSmoothed);
    }

    this.camera.position.copyFrom(this.camPosSmoothed);
    this.camera.setTarget(this.camLookSmoothed);
  }

  private buildDebugSnapshot(): DeadlyRoadsDebugSnapshot {
    const perf: PerformanceTelemetry = this.perfGovernor
      ? this.perfGovernor.getTelemetry()
      : {
          rendererBackend: 'webgl2',
          fps: 60,
          frameMs: 16.67,
          physicsStepMs: 0,
          drawCalls: 0,
          activeVertices: 0,
          activeChunks: 0,
          dpr: 1,
          hardwareScaling: 1,
          jsHeapUsedMb: null,
        };

    const originOffset = this.originManager?.getOriginOffset() ?? { x: 0, y: 2840, z: 0 };
    const worldPos = this.vehiclePhysics?.getWorldPosition(originOffset) ?? { x: 0, y: 2840, z: 0 };
    const localPos = this.vehiclePhysics?.getLocalPosition() ?? { x: 0, y: 0, z: 0 };
    const rot = this.vehiclePhysics?.getRotationQuat() ?? { x: 0, y: 0, z: 0, w: 1 };
    const vel = this.vehiclePhysics?.getLinearVelocity() ?? { x: 0, y: 0, z: 0 };
    const roadSample =
      this.vehiclePhysics?.lastRoadSample ??
      (this.roadGraph ? this.roadGraph.findClosestSample(worldPos) : null);
    const vehicle =
      this.vehiclePhysics?.getTelemetry() ??
      ({
        vehicleId: this.saveGame.selectedVehicleId,
        category: 'truck',
        driveHand: 'RHD',
        speedKmh: 0,
        rpm: 650,
        gear: 1,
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
        throttle: 0,
        brake: 0,
        steerAngleRad: 0,
        pitchDeg: 0,
        rollDeg: 0,
        fuelPct: 100,
        brakeHeatPct: 0,
        airPressurePsi: 115,
        cliffEdgeDistM: 1.5,
        currentSurface: 'gravel',
        slipRatio: 0,
        immobilized: false,
        damage: createDefaultVehicleDamageState(115),
      } satisfies VehicleTelemetry);

    const weatherState = this.weatherSystem?.getWeatherState();

    return {
      timestampMs: Date.now(),
      performance: perf,
      activePreset: this.saveGame.selectedPreset,
      mobileFpsMode: this.saveGame.mobileFpsMode,
      cameraMode: this.cameraMode,
      worldOriginOffset: originOffset,
      playerPose: {
        worldPos,
        localPos,
        rotationQuat: rot,
        velocityMps: vel,
        segmentId: roadSample?.segmentId ?? 'seg-main-01',
        sNorm: roadSample?.sNorm ?? 0.01,
      },
      vehicle,
      weather: {
        temperatureC: weatherState?.temperatureC,
        id: weatherState?.weather ?? this.saveGame.weather,
        timeOfDayHours: weatherState?.timeOfDayHours ?? this.saveGame.worldTimeHours,
        fogDensity: weatherState?.fogDensity ?? 0.00055,
        visibilityM: weatherState?.visibilityM ?? 1800,
        surfaceFrictionMultiplier: weatherState?.surfaceFrictionMultiplier ?? 1,
        rainIntensity: weatherState?.rainIntensity ?? 0,
      },
      aiVehicles: this.latestLivingSnapshots.aiVehicles,
      pedestrians: this.latestLivingSnapshots.pedestrians,
      wildlife: this.latestLivingSnapshots.wildlife,
      rockfalls: this.weatherSystem?.getRockfallStates() ?? [],
      recentAlerts: this.latestLivingSnapshots.recentAlerts,
      missionState: this.missionManager?.getState() ?? this.saveGame.activeMissionSnapshot!,
    };
  }

  private emitUiState(): void {
    const snap = this.buildDebugSnapshot();
    const spec = getVehicleSpecById(this.saveGame.selectedVehicleId);
    const activeMission = this.missionManager
      ? this.missionManager.getActiveSpec()
      : MISSIONS_CATALOG[0];
    const nextStopName = this.missionManager ? this.missionManager.getNextStopName() : 'Summit';
    const nextStopDistanceM = this.missionManager
      ? this.missionManager.getDistanceToNextStopM(snap.playerPose.worldPos)
      : 0;
    const roadSample = this.vehiclePhysics?.lastRoadSample;
    const gradientPct = roadSample ? Math.round(roadSample.tangent.y * 1000) / 10 : 0;

    this.onUiState({
      initialized: this.initialized,
      initError: this.initError,
      paused: this.paused,
      inMenu: this.inMenu,
      saveGame: { ...this.saveGame },
      debugSnapshot: snap,
      activeMission,
      activeVehicle: spec,
      nextStopName,
      nextStopDistanceM,
      altitudeM: snap.playerPose.worldPos.y,
      gradientPct,
      recoveryStatus: {
        ...this.recoverySystem.getStatus(),
        responder: this.response?.call && this.response.call.role + ' · ' + this.response.call.phase,
      },
      audioMuted: this.audio.isMuted(),
      audioVolume: this.audioVolume,
    });
  }

  private installDebugApi(): void {
    window.__DEADLY_ROADS_DEBUG__ = {
      getSnapshot: () => this.buildDebugSnapshot(),
      getRoadGraphSample: (segmentId, sNorm) => this.roadGraph.sampleSegment(segmentId, sNorm),
      setTimeOfDay: (hours) => this.setTimeOfDay(hours),
      setWeather: (weather) => this.setWeather(weather),
      setGraphicsPreset: (preset) => this.setGraphicsPreset(preset),
      triggerRockfall: (zoneId) => this.triggerRockfall(zoneId),
      clearRockfall: (zoneId) => this.clearRockfall(zoneId),
      setVehicleInputOverride: (input) => {
        this.inputOverride = input;
      },
      placeVehicleForTest: (segmentId, sNorm, lateralOffsetM = 0) => {
        if (!this.vehiclePhysics) return;
        const sample = this.roadGraph.sampleSegment(segmentId, sNorm);
        this.originManager.checkAndRebase(
          this.originManager.worldToLocal(sample.worldPos),
        );
        this.chunkStreamer.update(sample.worldPos, 8);
        this.vehiclePhysics.placeAlongRoadSample(
          sample,
          this.originManager.getOriginOffset(),
          lateralOffsetM,
        );
        this.recoverySystem.resetStatus();
        this.camSmoothedReady = false;
        this.updateCamera(0.016, true);
        this.emitUiState();
      },
      advanceSimulationForTest: (seconds) => {
        const wasPaused = this.paused;
        const wasMenu = this.inMenu;
        this.paused = false;
        this.inMenu = false;
        this.fixedLoop.stepDeterministic(seconds, dt => this.stepSimulation(dt), () => {});
        this.paused = wasPaused;
        this.inMenu = wasMenu;
        this.emitUiState();
      },
    };
  }

  // ==================== Public UI Actions ====================

  public async unlockAudio(): Promise<void> {
    await this.audio.unlock();
  }

  public startMission(missionId: string): void {
    void this.unlockAudio();
    const spec = getVehicleSpecById(this.saveGame.selectedVehicleId);
    const mission = MISSIONS_CATALOG.find((m) => m.id === missionId) ?? MISSIONS_CATALOG[0];

    // Switch to recommended vehicle if mission requires a specific category
    if (mission.requiredCategory && spec.category !== mission.requiredCategory) {
      this.saveGame.selectedVehicleId = mission.recommendedVehicleId;
    }

    const nextSpec = getVehicleSpecById(this.saveGame.selectedVehicleId);
    this.response.dispose();
    this.missionManager.startMission(mission.id, nextSpec);
    this.spawnPlayerVehicle(nextSpec.id, false);
    this.recoverySystem.resetStatus();
    if (mission.weatherOverride) {
      this.weatherSystem.setWeather(mission.weatherOverride);
    }
    if (mission.timeOfDayOverride !== null) {
      this.weatherSystem.setTimeOfDay(mission.timeOfDayOverride);
    }

    this.inMenu = false;
    this.paused = false;
    this.updateCamera(0, true);
    this.emitUiState();
  }

  public continueJourney(): void {
    void this.unlockAudio();
    this.inMenu = false;
    this.paused = false;
    this.updateCamera(0, true);
    this.emitUiState();
  }

  public openMenu(): void {
    this.inMenu = true;
    this.paused = true;
    this.emitUiState();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.emitUiState();
  }

  public triggerDiscreteAction(action: DiscreteInputAction): void {
    if (action === 'cycle_camera') {
      this.cycleCameraMode();
      return;
    }
    this.inputManager.triggerAction(action);
  }

  public setTouchInput(partial: Partial<TouchInputState>): void {
    this.inputManager.setTouchInput(partial);
  }

  public cycleCameraMode(): void {
    const modes: readonly CameraMode[] = this.vehicleBundle?.category === 'bus'
      ? [...CAMERA_ORDER, 'wheel', 'passenger'] : [...CAMERA_ORDER, 'wheel'];
    this.cameraMode = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
    this.camSmoothedReady = false;
    this.updateCamera(0.016, true);
    this.emitUiState();
  }

  public selectVehicle(vehicleId: string): void {
    this.saveGame.selectedVehicleId = vehicleId;
    this.spawnPlayerVehicle(vehicleId, false);
    void this.persistSaveNow();
    this.emitUiState();
  }

  public updateCustomization(vehicleId: string, patch: Partial<VehicleCustomization>): void {
    const spec = getVehicleSpecById(vehicleId);
    const prev = this.saveGame.vehicleCustomizations[vehicleId] ?? {
      paintHex: spec.primaryColor,
      accentHex: spec.accentColor,
      driveHand: spec.defaultDriveHand,
      installedUpgrades: [],
    };
    const next: VehicleCustomization = { ...prev, ...patch };
    this.saveGame.vehicleCustomizations[vehicleId] = next;

    if (vehicleId === this.saveGame.selectedVehicleId && this.vehicleAnim && this.vehiclePhysics) {
      this.vehicleAnim.applyCustomization(next.paintHex, next.accentHex, next.driveHand);
      this.vehiclePhysics.setDriveHand(next.driveHand);
      this.vehiclePhysics.setUpgrades(next.installedUpgrades);
    }
    void this.persistSaveNow();
    this.emitUiState();
  }

  public repairComponent(vehicleId: string, componentId: DamageComponentId): void {
    const health =
      this.saveGame.vehicleHealth[vehicleId] ?? createDefaultVehicleDamageState(115);
    const ratio = health.components[componentId] ?? 1;
    const missingPct = Math.max(0, (1 - ratio) * 100);
    if (missingPct < 0.1) return;
    const cost = Math.max(1, Math.ceil(missingPct * ECONOMY_CONFIG.repairCostPerPct));
    if (this.saveGame.credits < cost) return;

    this.saveGame.credits -= cost;
    if (vehicleId === this.saveGame.selectedVehicleId && this.vehiclePhysics) {
      this.vehiclePhysics.damageSystem.repairComponent(componentId);
      this.saveGame.vehicleHealth[vehicleId] = this.vehiclePhysics.damageSystem.getState();
    } else {
      health.components[componentId] = 1;
      const vals = Object.values(health.components);
      health.overallPct = Math.round(
        (vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length)) * 100,
      );
      this.saveGame.vehicleHealth[vehicleId] = health;
    }
    void this.persistSaveNow();
    this.emitUiState();
  }

  public repairAll(vehicleId: string): void {
    const health =
      this.saveGame.vehicleHealth[vehicleId] ?? createDefaultVehicleDamageState(115);
    const missingPct = Math.max(0, 100 - health.overallPct);
    const cost = missingPct > 0.1 ? Math.max(1, Math.ceil(missingPct * ECONOMY_CONFIG.repairCostPerPct)) : 0;
    if (cost <= 0 || this.saveGame.credits < cost) return;

    this.saveGame.credits -= cost;
    if (vehicleId === this.saveGame.selectedVehicleId && this.vehiclePhysics) {
      this.vehiclePhysics.damageSystem.repairAll();
      this.vehicleDeform?.resetDeformation();
      this.breakaway?.repair();
      this.vehiclePhysics.setImmobilized(false);
      this.saveGame.vehicleHealth[vehicleId] = this.vehiclePhysics.damageSystem.getState();
    } else {
      const spec = getVehicleSpecById(vehicleId);
      this.saveGame.vehicleHealth[vehicleId] = createDefaultVehicleDamageState(spec.airTankCapacityPsi);
    }
    this.recoverySystem.resetStatus();
    void this.persistSaveNow();
    this.emitUiState();
  }

  public refuel(vehicleId: string): void {
    const spec = getVehicleSpecById(vehicleId);
    const curFuel = this.saveGame.vehicleFuelPct[vehicleId] ?? 100;
    const missingL = Math.max(0, ((100 - curFuel) / 100) * spec.fuelCapacityL);
    const cost = missingL > 0.2 ? Math.max(1, Math.ceil(missingL * ECONOMY_CONFIG.fuelCostPerLiter)) : 0;
    if (cost <= 0 || this.saveGame.credits < cost) return;

    this.saveGame.credits -= cost;
    this.saveGame.vehicleFuelPct[vehicleId] = 100;
    if (vehicleId === this.saveGame.selectedVehicleId && this.vehiclePhysics) {
      this.vehiclePhysics.setFuelPct(100);
    }
    void this.persistSaveNow();
    this.emitUiState();
  }

  public installUpgrade(vehicleId: string, upgradeId: GarageUpgradeId): void {
    const spec = getVehicleSpecById(vehicleId);
    const upg = ECONOMY_CONFIG.upgrades.find((u) => u.id === upgradeId);
    if (!upg) return;
    const cur = this.saveGame.vehicleCustomizations[vehicleId] ?? {
      paintHex: spec.primaryColor,
      accentHex: spec.accentColor,
      driveHand: spec.defaultDriveHand,
      installedUpgrades: [],
    };
    if (cur.installedUpgrades.includes(upgradeId) || this.saveGame.credits < upg.costCredits) return;
    this.saveGame.credits -= upg.costCredits;
    this.updateCustomization(vehicleId, {
      installedUpgrades: [...cur.installedUpgrades, upgradeId],
    });
  }

  public winchRecover(): RecoveryActionResult | null {
    if (!this.vehiclePhysics) return null;
    const res = this.recoverySystem.winchToNearestRoad(
      this.vehiclePhysics,
      this.roadGraph,
      this.originManager.getOriginOffset(),
      this.saveGame.credits,
      ECONOMY_CONFIG.winchRecoveryFee,
    );
    this.saveGame.credits = Math.max(0, this.saveGame.credits - res.deductedCredits);
    this.response.dispose();
    this.missionManager.recordRecovery();
    this.camSmoothedReady = false;
    this.updateCamera(0.016, true);
    void this.persistSaveNow();
    this.emitUiState();
    return res;
  }

  public towRecover(): RecoveryActionResult | null {
    if (!this.vehiclePhysics) return null;
    const res = this.recoverySystem.towToGarage(
      this.vehiclePhysics,
      this.roadGraph,
      this.originManager.getOriginOffset(),
      this.saveGame.credits,
      ECONOMY_CONFIG.towRecoveryFee,
    );
    this.saveGame.credits = Math.max(0, this.saveGame.credits - res.deductedCredits);
    this.response.dispose();
    this.missionManager.recordRecovery();
    this.camSmoothedReady = false;
    this.updateCamera(0.016, true);
    void this.persistSaveNow();
    this.emitUiState();
    return res;
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    this.saveGame.selectedPreset = preset;
    if (this.engineManager) {
      const profile = this.presetManager.applyPreset(preset, {
        engine: this.engineManager.engine,
        scene: this.engineManager.scene,
        shadowGenerator: this.skySystem.getShadowGenerator(),
      });
      this.skySystem.syncShadowProfile(profile);
      this.chunkStreamer.setVegetationDensity(profile.vegetationDensity, false);
    }
    void this.persistSaveNow();
    this.emitUiState();
  }

  public setMobileFpsMode(mode: MobileFpsMode): void {
    this.saveGame.mobileFpsMode = mode;
    this.fixedLoop.setMobileFpsMode(mode);
    void this.persistSaveNow();
    this.emitUiState();
  }

  public setWeather(weather: WeatherId): void {
    this.saveGame.weather = weather;
    this.weatherSystem?.setWeather(weather);
    void this.persistSaveNow();
    this.emitUiState();
  }

  public setTimeOfDay(hours: number): void {
    this.saveGame.worldTimeHours = hours;
    this.weatherSystem?.setTimeOfDay(hours);
    this.emitUiState();
  }

  public updateAccessibility(patch: Partial<AccessibilitySettings>): void {
    this.saveGame.accessibility = { ...this.saveGame.accessibility, ...patch };
    if (patch.tiltSteeringEnabled !== undefined) {
      if (patch.tiltSteeringEnabled) {
        void this.inputManager.enableTiltSteering();
      } else {
        this.inputManager.disableTiltSteering();
      }
    }
    void this.persistSaveNow();
    this.emitUiState();
  }

  public toggleAudioMute(): void {
    void this.unlockAudio();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitUiState();
  }

  public setAudioVolume(volume: number): void {
    this.audioVolume = Math.max(0, Math.min(1, volume));
    this.audio.setMasterVolume(this.audioVolume);
    this.emitUiState();
  }

  public triggerRockfall(zoneId: string): void {
    this.weatherSystem?.triggerRockfall(zoneId);
    this.emitUiState();
  }

  public clearRockfall(zoneId: string): void {
    this.weatherSystem?.clearRockfall(zoneId);
    this.emitUiState();
  }

  public clearAllRockfalls(): void {
    for (const rf of this.weatherSystem?.getRockfallStates() ?? []) {
      this.weatherSystem.clearRockfall(rf.id);
    }
    this.emitUiState();
  }

  public async persistSaveNow(): Promise<void> {
    if (!this.saveGame) return;
    const snap = this.buildDebugSnapshot();
    this.saveGame.playerPose = {
      worldPos: snap.playerPose.worldPos,
      rotationQuat: snap.playerPose.rotationQuat,
      segmentId: snap.playerPose.segmentId,
      sNorm: snap.playerPose.sNorm,
      immobilized: snap.vehicle.immobilized,
    };
    this.saveGame.vehicleHealth[this.saveGame.selectedVehicleId] = snap.vehicle.damage;
    this.saveGame.vehicleFuelPct[this.saveGame.selectedVehicleId] = snap.vehicle.fuelPct;
    this.saveGame.worldTimeHours = snap.weather.timeOfDayHours;
    this.saveGame.weather = snap.weather.id;
    this.saveGame.rescueCall = this.response.call && {...this.response.call};
    this.saveGame.activeRockfalls = snap.rockfalls;
    this.saveGame.activeMissionSnapshot = snap.missionState;
    this.saveGame = await this.saveManager.save(this.saveGame);
    this.emitUiState();
  }

  public async resetSave(): Promise<void> {
    this.response.dispose();
    this.recoverySystem.resetStatus();
    this.saveGame = await this.saveManager.reset();
    this.setGraphicsPreset(this.saveGame.selectedPreset);
    this.setMobileFpsMode(this.saveGame.mobileFpsMode);
    this.weatherSystem.setWeather(this.saveGame.weather);
    this.weatherSystem.setTimeOfDay(this.saveGame.worldTimeHours);
    this.weatherSystem.loadRockfallStates([]);
    this.missionManager.startMission(
      'mission-himalayan-free-roam',
      getVehicleSpecById(this.saveGame.selectedVehicleId),
    );
    this.spawnPlayerVehicle(this.saveGame.selectedVehicleId, true);
    this.emitUiState();
  }

  public dispose(): void {
    this.fixedLoop.stop();
    for (const unsub of this.unsubs) unsub();
    this.unregisterOriginVehicle?.();
    this.vehicleAnim?.dispose();
    this.breakaway?.dispose();
    this.vehiclePhysics?.dispose();
    this.vehicleBundle?.dispose();
    this.response?.dispose();
    this.livingWorld?.dispose();
    this.weatherSystem?.dispose();
    this.skySystem?.dispose();
    this.chunkStreamer?.dispose();
    this.materials?.dispose();
    this.originManager?.dispose();
    this.presetManager?.dispose();
    this.perfGovernor?.dispose();
    this.inputManager.dispose();
    this.audio.dispose();
    this.engineManager?.dispose();
    void this.saveManager.dispose();
    delete window.__DEADLY_ROADS_DEBUG__;
  }
}
