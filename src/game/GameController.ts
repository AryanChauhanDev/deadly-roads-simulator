import type { BootStage } from './bootStages.ts';
import { dragOrbit, stepOrbitSpin } from './orbitCamera.ts';
import { collisionFeedback } from './collisionFeedback.ts';
import { forwardNowToRef } from './simHeading.ts';
import { RECOVERY_DIALOG_ENABLED } from './featureFlags.ts';
import { computeCameraShakeM } from './cameraShake.ts';
import { resolveArrivalPose } from './regionTransition.ts';
import { componentRepairCost, computeRepairCosts } from './repairCosts.ts';
import { RescueDispatch } from '../ai/RescueDispatch.ts';
import { GarageWorkshop, WORKSHOP_LAYER, DEFAULT_LAYER } from '../world/GarageWorkshop.ts';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import HavokPhysics from '@babylonjs/havok';
import { AiGlbAdapter, LivingWorldEngine, type LivingWorldSnapshots } from '../ai/index.ts';
import { ProceduralAudioEngine } from '../audio/index.ts';
import {
  BabylonEngineManager,
  CAMERA_ORDER,
  EventBus,
  FIXED_DT,
  FixedTimestepLoop,
  FrameGenerationController,
  FrameGenerationPresenter,
  GraphicsPresetManager,
  computeWarpUniforms,
  isWarpSafe,
  type CameraPoseSample,
  InputManager,
  PerformanceGovernor,
  type DiscreteInputAction,
  type InputContext,
  type TouchInputState,
} from '../engine/index.ts';
import { CameraSpringSmoother, PoseSmoother } from '../engine/PoseSmoother.ts';
import { DrivingFunDirector, winchDeltaV, type TacticalStatusSnapshot } from './DrivingFunDirector.ts';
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
  type FrameGenerationMode,
  type VehicleSimulationMode,
  type GarageUpgradeId,
  type GraphicsPreset,
  type LevelSpec,
  type MissionSpec,
  type MobileFpsMode,
  type PerformanceTelemetry,
  type RoadGraphSpec,
  type RockfallRuntimeState,
  type SaveGameV1,
  type VehicleCustomization,
  type VehicleSpec,
  type VehicleTelemetry,
  type WeatherId,
} from '../schemas/index.ts';
import { SaveManager } from '../storage/index.ts';
import { resolveMobileTierBudgets, type MobileTierBudgets } from '../engine/adaptiveQuality.ts';
import {
  VehicleAnimationController,
  VehicleDeformationSystem,
  buildGarudaTruckBundle,
  buildHimachalBusBundle,
  type VehicleMeshBundle,
} from '../vehicles/index.ts';
import { FLEET_CATALOG, type FleetVehicle } from '../fleet/catalog.ts';
import { fleetVehicleToSpec } from '../fleet/fleetSpec.ts';
import {
  buildGlbVehicleBundle,
  isGlbBundle,
} from '../fleet/GlbVehicleBundle.ts';
import { resolveVehicle, UpgradeWorkshop, type UpgradeAction, type UpgradeOutcome } from '../upgrades/index.ts';
import {
  AmbientBirds,
  BridgesAndTunnelsSystem,
  ChunkStreamer,
  DustAndSpraySystem,
  TyreTrackSystem,
  FloatingOriginManager,
  MountainDisasterDirector,
  MountainHeightField,
  ProceduralPBRMaterials,
  poseNeedsReseat,
  RoadGraphSampler,
  SkyAndDayNightSystem,
  SnowfallSystem,
  TacticalHazardsSystem,
  TerrainChunkBuilder,
  WaterfallsAndMudSystem,
  type ActiveDisasterSnapshot,
  type MountainDisasterKind,
  type TacticalHazardQueryResult,
  WeatherAndDisasterSystem,
  buildLevelProps,
  consumeLevelChange,
  generateLevelRoadGraph,
  resolveSelectedLevel,
  shouldEnableSnowfall,
  type LevelPropsResult,
} from '../world/index.ts';

declare global {
  interface Window {
    __DEADLY_ROADS_DEBUG__?: DeadlyRoadsDebugAPI;
  }
}

/** The two original procedural vehicles, kept first for save compatibility. */
export const ORIGINAL_VEHICLES: VehicleSpec[] = (
  vehiclesJson as { schemaVersion: 1; vehicles: VehicleSpec[] }
).vehicles;
/** Raw 150-vehicle fleet catalog (showroom data: price, capacity, model). */
export const FLEET_VEHICLES: readonly FleetVehicle[] = FLEET_CATALOG;
const FLEET_SPECS: VehicleSpec[] = FLEET_CATALOG.map(fleetVehicleToSpec);
/** Every drivable vehicle: originals first, then the 150 fleet vehicles. */
export const VEHICLES_CATALOG: VehicleSpec[] = [
  ...ORIGINAL_VEHICLES,
  ...FLEET_SPECS,
];
export const ECONOMY_CONFIG: EconomyConfigSpec = economyJson as EconomyConfigSpec;

// N+1 fix: catalog lookups were linear .find() over 152 vehicles per call;
// index once into Maps (O(1) thereafter).
const VEHICLE_BY_ID = new Map(VEHICLES_CATALOG.map((v) => [v.id, v]));
const FLEET_BY_ID = new Map(FLEET_CATALOG.map((v) => [v.id, v]));
export function getVehicleSpecById(id: string): VehicleSpec {
  return VEHICLE_BY_ID.get(id) ?? VEHICLES_CATALOG[0];
}
export function getFleetVehicleById(id: string): FleetVehicle | null {
  return FLEET_BY_ID.get(id) ?? null;
}

/** Main menu lighting; gameplay keeps the level's own clock and exposure. */
const MENU_TIME_OF_DAY_H = 15.5;
const PORTRAIT_LOOK_DROP_M = 4.5;
/** Camera bearing from the vehicle's heading for each fixed garage angle. */
const SHOWROOM_YAW = { front: 0.25, side: Math.PI / 2, rear: Math.PI - 0.25, wheels: 1.25, top: 0.9 };
const MENU_EXPOSURE = 1.7;

export interface MinimapData {
  /** Sampled main-route polyline in world XZ. */
  routePoints: Array<{ x: number; z: number }>;
  nodes: Array<{ id: string; name: string; x: number; z: number; kind: string }>;
  nextStopPos: { x: number; z: number } | null;
  vehicleHeadingRad: number;
}

export interface PhotoCameraState {
  yawRad: number;
  pitchRad: number;
  distanceM: number;
  fovRad: number;
}

export interface ActionFeedbackNotice {
  id: number;
  message: string;
  severity: 'info' | 'warn';
}

export interface UIStateSnapshot {
  initialized: boolean;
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
  /** True while a (fleet GLB) vehicle spawn is loading. */
  vehicleLoading: boolean;
  /** Set when a GLB failed and the procedural fallback was spawned. */
  vehicleLoadError: string | null;
  /** Vehicle currently in the scene (may be a garage preview). */
  spawnedVehicleId: string;
  previewVehicleId: string | null;
  showroomActive: boolean;
  photoMode: boolean;
  photoCamera: PhotoCameraState;
  gamepadConnected: boolean;
  gamepadId: string | null;
  minimap: MinimapData;
  /** Level/environment the world was built for (M8). */
  activeLevel: LevelSpec;
  /** Latest non-blocking simulation-backed action/rejection feedback (§24.2). */
  actionFeedback: ActionFeedbackNotice | null;
  /** v0.9.9 tactical hazard advisory, Quick-Winch & live Skill Chain state. */
  tacticalStatus?: TacticalStatusSnapshot;
  /** v0.9.12 active dynamic 3D mountain disaster alert. */
  activeDisaster?: ActiveDisasterSnapshot | null;
  /** v0.9.12 vertical drop below road shelf when off-cliff / immobilized. */
  recoveryDropDepthM?: number;
}

/** Mesh-name fragments that never earn a shadow-map draw (see GameController.isShadowCasterCandidate). */
const SHADOW_CASTER_EXCLUDE_NAME =
  /(tread|needle|pedal|dash|gauge|seat|shifter|steer-(col|hub|rim|spoke|wheel)|mirror-(glass|pane)|glass|windshield|wiper|warn-lamp|headlight|-hl-|tail-|-rev-|sig-|marker|fsig|rsig|dest-board|crack|pax-|pseat|sun-visor|center-console|aisle|driver-partition|interior|rear-window|-win-|grille-slat|lug-|sidewall-ring|-hub|shock|susp-arm|exhaust-shield|bay-handle|door-handle|-rim|sky-dome|cloud|rain|snow|particle|water|ford|prayer_flags)/i;
/** Terrain chunk roots: receive shadows, never cast (huge, acne-prone). */
const TERRAIN_CHUNK_NAME = /^chunk_x-?\d+_z-?\d+_lod\d+$/;
/** Small vegetation that only casts on Ultra/Cinematic. */
const SMALL_PROP_NAME = /(_pine_trunks|_shrubs)$/;

export class GameController {
  private readonly canvas: HTMLCanvasElement;
  private readonly onUiState: (state: UIStateSnapshot) => void;
  private readonly onInitProgress:
    | ((stage: string, fraction: number) => void)
    | null;

  private readonly eventBus = new EventBus();
  private readonly saveManager = new SaveManager();
  private readonly inputManager = new InputManager();
  private readonly audio = new ProceduralAudioEngine();
  // Render locked to 60 FPS by default on desktop and mobile (Aryan,
  // 2026-12-18); Settings can still select 30 FPS. Physics stays 120 Hz.
  private readonly fixedLoop = new FixedTimestepLoop(60);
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
  /** Selected level (URL > localStorage > default), built once at boot. */
  private readonly activeLevel: LevelSpec = resolveSelectedLevel();
  private levelProps: LevelPropsResult | null = null;
  private presetManager!: GraphicsPresetManager;
  private perfGovernor!: PerformanceGovernor;
  // Browser frame generation (M5): scene renders at half rate, alternate
  // presented frames are camera-motion-reprojected. See FrameGeneration.ts.
  private readonly frameGen = new FrameGenerationController('auto');
  private frameGenPresenter: FrameGenerationPresenter | null = null;
  private frameGenLastRealPose: CameraPoseSample | null = null;
  private frameGenLastRealAtMs = 0;
  private frameGenWasActive = false;
  private msSinceRealRender = 0;
  private livingWorld!: LivingWorldEngine;
  private response!: RescueDispatch;
  private missionManager!: MissionManager;

  private camera!: FreeCamera;
  private vehicleBundle: VehicleMeshBundle | null = null;
  private tyreTracks: TyreTrackSystem | null = null;
  private dustSpray: DustAndSpraySystem | null = null;
  private ambientBirds: AmbientBirds | null = null;
  private snowfallSystem: SnowfallSystem | null = null;
  private bridgesAndTunnels: BridgesAndTunnelsSystem | null = null;
  private cachedTunnelStructures: Array<{ worldPos: { x: number; y: number; z: number }; lengthM: number }> = [];
  private waterfallsAndMud: WaterfallsAndMudSystem | null = null;
  private tacticalHazards: TacticalHazardsSystem | null = null;
  private drivingFun: DrivingFunDirector | null = null;
  private disasterDirector: MountainDisasterDirector | null = null;
  private lastActiveDisaster: ActiveDisasterSnapshot | null = null;
  private lastTacticalStatus: TacticalStatusSnapshot | undefined = undefined;
  private lastHazardRumble = 0;
  private prevThrottleVal = 0;
  private prevPlayerLateralM = 0;
  private lastOncomingAiDistM = 999;
  private aiGlbAdapter: AiGlbAdapter | null = null;
  private vehiclePhysics: HeavyVehiclePhysics | null = null;
  private vehicleAnim: VehicleAnimationController | null = null;
  private vehicleDeform: VehicleDeformationSystem | null = null;
  private unregisterOriginVehicle: (() => void) | null = null;

  private saveGame!: SaveGameV1;
  private paused = true;
  private inMenu = true;
  private cameraMode: CameraMode = 'chase';
  private initialized = false;
  private disposed = false;

  private readonly mobileTier: MobileTierBudgets = resolveMobileTierBudgets({
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
    screenWidth: typeof window !== 'undefined' ? Math.min(window.screen.width, window.screen.height) : undefined,
  });
  private inputOverride: Partial<{ throttle: number; brake: number; steer: number }> | null = null;
  private prevHandbrake = false;
  private prevBrakeActive = false;
  private signalBlinkPhaseS = 0;
  private prevSignalBlinkOn = false;
  private lastCollisionImpulse = 0;
  private autoSaveTimerS = 0;
  private saveFailing = false;
  private uiEmitTimerS = 0;
  private simTick = 0;
  private latestLivingSnapshots: LivingWorldSnapshots = {
    aiVehicles: [],
    pedestrians: [],
    wildlife: [],
    recentAlerts: [],
  };
  private audioVolume = 0.72;
  private lastRiders?: ReturnType<MissionManager['getState']>['riders'];
  private orbitYaw = 0.55;
  private menuCameraPhase = 0;
  /** 0..1 progress of the opening camera move; plays once per session. */
  private menuIntro = 0;
  private readonly camPosSmoothed = new Vector3();
  private readonly camLookSmoothed = new Vector3();
  private camSmoothedReady = false;
  private readonly poseSmoother = new PoseSmoother();
  private readonly cameraSmoother = new CameraSpringSmoother({ posStiffness: 14, targetStiffness: 18 });
  private readonly interpPos = new Vector3();
  private readonly interpRot = new Quaternion();
  private readonly savedPhysPos = new Vector3();
  private readonly savedPhysRot = new Quaternion();
  // Cinematic camera state (see updateCamera).
  private camFov = 0.92;
  private camShakeTime = 0;
  private camImpactShake = 0;
  private camYawRateSmoothed = 0;
  private camPrevHeading: number | null = null;
  private camUserYawOffset = 0;
  private camUserPitchOffset = 0;
  private camUserZoom = 1.0;
  private camUserIdleTimerS = 0;
  private camDragging = false;
  private camDragPointerId: number | null = null;
  private camDragLastX = 0;
  private camDragLastY = 0;
  private readonly camTmpA = new Vector3();
  private readonly camTmpB = new Vector3();
  private readonly camTmpC = new Vector3();
  private readonly camTmpD = new Vector3();
  private readonly camTmpE = new Vector3();
  private readonly camTmpF = new Vector3();
  private readonly camTmpG = new Vector3();
  private readonly camDesiredPos = new Vector3();
  private readonly camDesiredLook = new Vector3();
  private readonly simSkyFollowPos = new Vector3();
  private readonly simForwardVec = new Vector3();
  // Shadow-caster registry + static-mesh freezing (see
  // updateShadowAndStaticRegistry). Player casters are registered at spawn;
  // world/AI/prop casters are distance-gated and budget-capped per preset.
  private readonly playerMeshSet = new Set<AbstractMesh>();
  private readonly playerInteriorMeshes = new Set<AbstractMesh>();
  private readonly worldShadowCasters = new Set<AbstractMesh>();
  private readonly frozenStaticMeshes = new Set<AbstractMesh>();
  private shadowRegistryTimerS = 0;
  private readonly unsubs: Array<() => void> = [];
  private actionFeedback: (ActionFeedbackNotice & { expiresAtMs: number }) | null = null;
  private actionFeedbackSeq = 0;
  private modalOpenOverride = false;
  private modalRenderDirty = false;
  // Fleet spawn / garage showroom / photo mode state.
  private spawnToken = 0;
  private vehicleLoading = false;
  private vehicleLoadError: string | null = null;
  private spawnedVehicleId = '';
  private previewVehicleId: string | null = null;
  private showroomActive = false;
  private showroomView: keyof typeof SHOWROOM_YAW | 'turntable' | 'free' = 'turntable';
  private showroomPanelOpen = false;
  private showroomZoom = 1;
  private workshop: GarageWorkshop | null = null;
  private partsWorkshop: UpgradeWorkshop | null = null;
  private photoMode = false;
  private photoWasPaused = false;
  private photoCamera: PhotoCameraState = {
    yawRad: 0.7,
    pitchRad: 0.32,
    distanceM: 13,
    fovRad: 0.9,
  };
  private routePointsCache: MinimapData['routePoints'] | null = null;
  private routeNodesCache: MinimapData['nodes'] | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    onUiState: (state: UIStateSnapshot) => void,
    onInitProgress?: (stage: string, fraction: number) => void,
  ) {
    this.canvas = canvas;
    this.onUiState = onUiState;
    this.onInitProgress = onInitProgress ?? null;
  }

  public async init(onStage?: (stage: BootStage) => void): Promise<void> {
    try {
      this.onInitProgress?.('Loading save game', 1 / 8);
      onStage?.('journal');
      this.saveGame = await this.saveManager.load();
      if (this.disposed) return;

      onStage?.('renderer');

      this.onInitProgress?.('Creating renderer', 2 / 8);
      this.engineManager = await BabylonEngineManager.create(this.canvas, {
        antialias: false, // FXAA+sharpen in pipeline; canvas MSAA only AA'd the blit quad
      });
      if (this.disposed) {
        this.engineManager.dispose();
        return;
      }
      const { engine, scene, backend } = this.engineManager;
      onStage?.('physics');

      this.onInitProgress?.('Loading Havok physics', 3 / 8);
      const havokInstance = await HavokPhysics({
        locateFile: () => `${import.meta.env.BASE_URL}wasm/HavokPhysics.wasm`,
      });
      if (this.disposed) return;
      const havokPlugin = new HavokPlugin(true, havokInstance);
      scene.enablePhysics(new Vector3(0, -9.81, 0), havokPlugin);
      // Step Havok in 1:1 lockstep inside stepSimulation(dt) so fixed-timestep forces
      // and headless deterministic test steps never desync from render frame delta.
      // Havok converts forces and torque to impulses using its configured step.
      havokPlugin.setTimeStep(FIXED_DT);
      scene.physicsEnabled = false;

      this.onInitProgress?.(`Building ${this.activeLevel.name}`, 4 / 8);
      onStage?.('route');
      // Yield to the browser before the synchronous procedural route build.
      // No timed progress, minimum screen time or artificial completion gate.
      if (typeof window !== 'undefined' && document.visibilityState === 'visible') {
        await new Promise<void>(done => requestAnimationFrame(() => setTimeout(done, 0)));
        if (this.disposed) return;
      }
      const levelBoot = consumeLevelChange(this.activeLevel);
      const levelChanged =
        levelBoot === 'changed' ||
        (levelBoot === 'first' && this.activeLevel.id !== 'himalayan-pass');
      this.roadGraph = new RoadGraphSampler(generateLevelRoadGraph(this.activeLevel));
      this.heightField = new MountainHeightField(this.roadGraph, {
        terrain: this.activeLevel.terrain,
      });

      const arrival = resolveArrivalPose(this.saveGame, levelChanged);
      const spawnSample = this.roadGraph.sampleSegment(arrival.segmentId, arrival.sNorm);
      if (levelChanged) {
        // Different geometry: put the saved pose on this level's route and
        // reset weather/time to the level's conditions.
        const yaw = Math.atan2(spawnSample.tangent.x, spawnSample.tangent.z);
        this.saveGame.playerPose = {
          ...arrival,
          worldPos: { ...spawnSample.worldPos, y: spawnSample.worldPos.y + 0.02 },
          rotationQuat: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
          immobilized: false,
          geometryVersion: this.roadGraph.getGraph().geometryVersion,
        };
        this.saveGame.weather = this.activeLevel.weather;
        this.saveGame.worldTimeHours = this.activeLevel.timeOfDayHours;
        this.saveGame.activeRockfalls = [];
      }

      this.originManager = new FloatingOriginManager({
        initialOriginOffset: {
          x: Math.round(spawnSample.worldPos.x),
          y: Math.round(spawnSample.worldPos.y),
          z: Math.round(spawnSample.worldPos.z),
        },
        rebaseThresholdM: 500,
        eventBus: this.eventBus,
        scene,
      });

      this.onInitProgress?.('Streaming terrain & sky', 5 / 8);
      this.materials = new ProceduralPBRMaterials(scene);
      this.materials.applyLevelPalette(this.activeLevel.palette);
      this.chunkBuilder = new TerrainChunkBuilder(
        scene,
        this.heightField,
        this.materials,
        this.originManager,
        this.activeLevel,
      );
      this.presetManager = new GraphicsPresetManager(this.saveGame.selectedPreset, this.eventBus);
      const profile = this.presetManager.getProfile();

      this.chunkStreamer = new ChunkStreamer(this.chunkBuilder, {
        vegetationDensity: profile.vegetationDensity,
        activePhysicsRadiusM: this.mobileTier.activePhysicsRadiusM,
        midLodRadiusM: this.mobileTier.midLodRadiusM,
        vistaRadiusM: this.mobileTier.vistaRadiusM,
        vegetationFloor: this.mobileTier.vegetationFloor,
      });

      this.skySystem = new SkyAndDayNightSystem(scene, this.saveGame.selectedPreset);
      this.skySystem.setLevelEnvironment(this.activeLevel.sky);
      this.weatherSystem = new WeatherAndDisasterSystem({
        scene,
        roadGraph: this.roadGraph,
        originManager: this.originManager,
        materials: this.materials,
        eventBus: this.eventBus,
        heightField: this.heightField,
        initialWeather: this.saveGame.weather,
        initialTimeOfDayHours: this.saveGame.worldTimeHours,
        precipitationKind: this.activeLevel.precipitation,
        precipitationIntensity: this.activeLevel.precipitationIntensity,
        fogDensityScale: this.activeLevel.sky.fogDensityScale,
        cloudBaseM: this.activeLevel.route.baseElevationM - 40,
      });
      this.levelProps = buildLevelProps(
        scene,
        this.activeLevel,
        this.roadGraph,
        this.heightField,
        this.materials,
        this.originManager,
      );
      if (this.saveGame.activeRockfalls.length > 0) {
        this.weatherSystem.loadRockfallStates(this.saveGame.activeRockfalls);
      }

      this.perfGovernor = new PerformanceGovernor(engine, scene, backend);
      // Milestone 3 environment systems: tyre tracks, dust/spray, birds.
      this.tyreTracks = new TyreTrackSystem(scene, { maxSegments: 500 });
      this.dustSpray = new DustAndSpraySystem(scene, {
        maxParticles: 400,
        quality: profile.particleMultiplier,
      });
      this.ambientBirds = new AmbientBirds(scene, { count: 14 });
      // M11 environment realism systems: snowfall, bridges/tunnels, waterfalls & mud ruts.
      this.snowfallSystem = new SnowfallSystem(scene, {
        initialPreset: this.saveGame.selectedPreset,
        enabled: shouldEnableSnowfall(this.activeLevel),
      });
      this.bridgesAndTunnels = new BridgesAndTunnelsSystem();
      this.bridgesAndTunnels.buildForLevel(
        scene,
        this.roadGraph,
        this.activeLevel.id,
        this.originManager,
        this.heightField,
      );
      this.cachedTunnelStructures = this.bridgesAndTunnels
        .getStructures()
        .filter((s) => s.type === 'rock_cut_tunnel')
        .map((s) => ({ worldPos: { ...s.worldPos }, lengthM: s.lengthM }));
      this.waterfallsAndMud = new WaterfallsAndMudSystem();
      this.waterfallsAndMud.buildForLevel(
        scene,
        this.roadGraph,
        this.activeLevel.id,
        this.originManager,
        this.heightField,
      );
      this.tacticalHazards = new TacticalHazardsSystem();
      this.tacticalHazards.buildForLevel(
        scene,
        this.roadGraph,
        this.activeLevel.id,
        this.originManager,
        this.heightField,
      );
      this.drivingFun = new DrivingFunDirector(scene, (credits) => {
        this.saveGame.credits += credits;
        this.pushActionFeedback(`Skill bonus banked: +${credits} CR`, 'info', 2400);
      });
      this.disasterDirector = new MountainDisasterDirector(
        scene,
        this.activeLevel.id,
        this.roadGraph,
        this.originManager,
        this.heightField,
        {
          boulderMaterial: this.materials.boulderMaterial,
          onImpact: (worldPos, intensity) => {
            if (this.dustSpray) {
              const local = this.originManager.worldToLocal(worldPos);
              this.dustSpray.burst(local, 28, intensity);
            }
          },
        },
      );
      this.unsubs.push(
        this.originManager.onShift((shiftDelta) => {
          this.tyreTracks?.shiftBy(shiftDelta);
          this.dustSpray?.shiftBy(shiftDelta);
          this.ambientBirds?.shiftBy(shiftDelta);
          this.snowfallSystem?.rebase(shiftDelta);
          this.bridgesAndTunnels?.rebase(shiftDelta);
          this.waterfallsAndMud?.rebase(shiftDelta);
          this.tacticalHazards?.rebase(shiftDelta);
          this.disasterDirector?.rebase(shiftDelta);
        }),
      );

      this.camera = new FreeCamera('deadly-roads-main-cam', new Vector3(0, 5, -14), scene);
      // Tighter depth range than the old 0.25/8000: cab dash/wheel framing
      // needs the near plane, SSAO depth precision needs the far plane
      // pulled in (sky dome radius is 3000, fog visibility ~1800).
      this.camera.minZ = 0.12;
      this.camera.maxZ = 4000;
      this.camera.fov = 0.88;
      scene.activeCamera = this.camera;
      this.attachCameraPointerControls();

      this.presetManager.applyPreset(this.saveGame.selectedPreset, {
        engine,
        scene,
        shadowGenerator: this.skySystem.getShadowGenerator(),
      });
      // Dynamic resolution from the first frame (previously only enabled
      // after a manual preset change): downscales only under sustained
      // load, never sharper than the preset baseline.
      this.perfGovernor.setDynamicResolutionEnabled(true, {
        targetFrameMs: this.saveGame.mobileFpsMode === 30 ? 1000 / 30 : 1000 / 60,
      });
      // Adaptive post ladder: sustained overload steps SSR->SSAO->bloom->
      // mirrors off (resolution scaling in parallel) so a persisted laggy
      // preset rescues itself in seconds; headroom steps back up slowly.
      this.perfGovernor.onSustainedOverload = () => {
        const before = this.presetManager.getAdaptiveLevel();
        return this.presetManager.setAdaptiveLevel(before + 1) !== before;
      };
      this.perfGovernor.onSustainedHeadroom = () => {
        const before = this.presetManager.getAdaptiveLevel();
        return this.presetManager.setAdaptiveLevel(before - 1) !== before;
      };
      this.perfGovernor.setPacingTargetMs(
        this.saveGame.mobileFpsMode === 30 ? 1000 / 30 : 1000 / 60,
      );
      // Frame generation presenter: detached (zero overhead) until the
      // controller actually engages. Presets without a post pipeline get
      // MSAA on the off-screen target so real frames keep canvas AA.
      this.frameGen.setMode(this.saveGame.frameGenerationMode ?? 'auto');
      this.frameGenPresenter = new FrameGenerationPresenter(
        engine,
        scene,
        this.camera,
        profile.fxaaEnabled || profile.pipelineSamples > 1 ? 1 : 4,
      );

      this.onInitProgress?.('Waking the living world', 6 / 8);
      this.livingWorld = new LivingWorldEngine({
        trafficCount: this.mobileTier.trafficCount,
        ambientLifeScale: this.mobileTier.isMobile ? 0.35 : 1,
        scene,
        roadGraph: this.roadGraph,
        eventBus: this.eventBus,
        initialOriginOffset: this.originManager.getOriginOffset(),
        onPlayerImpact: (ev) => {
          this.vehiclePhysics?.applyImpactSpeedLoss(ev.playerSpeedLossFrac);
          this.camImpactShake = Math.min(1, Math.max(this.camImpactShake, ev.impactSpeedMs / 9));
          this.lastCollisionImpulse = Math.max(this.lastCollisionImpulse, ev.impactSpeedMs * 320);
          if (ev.impactSpeedMs > 1.2) this.audio.triggerImpact(Math.min(1, ev.impactSpeedMs / 11));
        },
      });
      // M10/M12 Living World AI: terrain-aware grounding (traffic + wildlife + villagers) & GLB visuals.
      this.livingWorld.setHeightField((x, z) =>
        this.heightField.sampleGroundHeight(x, z),
      );
      this.aiGlbAdapter = new AiGlbAdapter({ scene });
      this.livingWorld.trafficAI.attachGlbAdapter(this.aiGlbAdapter);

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
          const felt = collisionFeedback(ev);
          this.lastCollisionImpulse = Math.max(this.lastCollisionImpulse, felt.cargoImpulse);
          this.camImpactShake = Math.max(this.camImpactShake, felt.shake);
          if (felt.loudness > 0.08) this.audio.triggerImpact(felt.loudness);
        }),
        this.eventBus.on('rockfall:triggered', () => {
          this.audio.triggerRockfallRumble(2.4);
        }),
        // Frozen static meshes do not follow the floating-origin shift on
        // their own (position mutation does not dirty a frozen world
        // matrix); refresh them after every rebase, before the next render.
        this.eventBus.on('origin:rebase', () => {
          this.frameGen.resetHistory();
          this.chunkStreamer.refreshFrozenWorldMatrices();
          this.refreshFrozenStaticMeshes();
          this.camSmoothedReady = false;
          this.camPrevHeading = null;
        }),
      );

      this.chunkStreamer.preloadAround(spawnSample.worldPos);
      this.onInitProgress?.('Preparing your vehicle', 7 / 8);
      await this.spawnPlayerVehicle(this.saveGame.selectedVehicleId, 'saved');
      // Headlights applied on drive entry (continue/startMission), not
      // here: a toggle queued in the menu plus one after respawn would
      // cancel out when both are consumed by the new physics body.

      // Prime sky and camera BEFORE scene.whenReadyAsync() so frustum meshes,
      // sky shader, and post-processing all compile while ExpeditionBoot is
      // still up and Main Menu never flashes a dark void on first paint (§6.2 / §25.5).
      if (this.vehiclePhysics) {
        const lp = this.vehiclePhysics.getLocalPosition();
        const ws = this.weatherSystem.getWeatherState();
        this.simSkyFollowPos.set(lp.x, lp.y, lp.z);
        this.skySystem.update({
          timeOfDayHours: MENU_TIME_OF_DAY_H,
          weather: ws.weather,
          followLocalPos: this.simSkyFollowPos,
          presetProfile: this.presetManager.getProfile(),
          dtS: 0.016,
        });
      }
      this.updateCamera(0.016, true);
      if (this.snowfallSystem && shouldEnableSnowfall(this.activeLevel) && this.camera) {
        this.snowfallSystem.update(
          0.016,
          { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
          Math.max(0.55, this.activeLevel.precipitationIntensity),
          { x: 0.9, y: 0, z: -0.45 },
          this.saveGame.selectedPreset,
        );
      }
      scene.render();

      // Shader prewarm: compile materials/post during the boot screen so
      // first-drive frames don't hitch on program compilation. Bounded so
      // a stuck texture can never hang boot.
      try {
        await Promise.race([
          scene.whenReadyAsync(),
          new Promise<void>((done) => setTimeout(done, 6000)),
        ]);
      } catch { /* prewarm is best-effort; rendering compiles lazily */ }
      if (this.disposed) return;
      this.updateCamera(0.016, true);
      if (this.snowfallSystem && shouldEnableSnowfall(this.activeLevel) && this.camera) {
        this.snowfallSystem.update(
          0.016,
          { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
          Math.max(0.55, this.activeLevel.precipitationIntensity),
          { x: 0.9, y: 0, z: -0.45 },
          this.saveGame.selectedPreset,
        );
      }
      scene.render();

      this.fixedLoop.setMobileFpsMode(this.saveGame.mobileFpsMode);
      this.fixedLoop.start(
        (dt) => this.stepSimulation(dt),
        (frameMs, physicsMs, alpha) => this.onFrameRendered(frameMs, physicsMs, alpha ?? 1),
      );

      this.installDebugApi();
      this.onInitProgress?.('Ready', 1);
      this.initialized = true;
      this.syncInputContext();
      this.emitUiState();
    } catch (error) {
      // A failure can occur before a save/mission exists. Don't build a
      // debug snapshot from partial state; the boot screen owns this error.
      this.dispose();
      throw error;
    }
  }

  /**
   * Async-safe vehicle spawn. Fleet vehicles lazy-load their GLB (only
   * the selected/previewed model); the new bundle is built BEFORE the
   * old one is torn down, and a token guards against rapid switching —
   * a stale build is disposed and never installed. GLB fetch/parse
   * failure falls back to the procedural donor vehicle with a warning.
   */
  private async spawnPlayerVehicle(
    vehicleId: string,
    poseMode: 'saved' | 'start' | 'current',
  ): Promise<void> {
    if (!this.engineManager) return;
    const { scene } = this.engineManager;
    const spec = getVehicleSpecById(vehicleId);
    const fleet = getFleetVehicleById(spec.id);
    const token = ++this.spawnToken;

    const custom: VehicleCustomization = this.saveGame.vehicleCustomizations[spec.id] ?? {
      paintHex: spec.primaryColor,
      accentHex: spec.accentColor,
      driveHand: spec.defaultDriveHand,
      installedUpgrades: [],
    };

    let bundle: VehicleMeshBundle;
    if (fleet) {
      this.vehicleLoading = true;
      this.emitUiState();
      try {
        bundle = await buildGlbVehicleBundle(
          scene,
          spec,
          fleet,
          custom.driveHand,
          custom.paintHex,
          custom.accentHex,
        );
        this.vehicleLoadError = null;
      } catch (err) {
        console.warn(
          `[DEADLY ROADS] GLB load failed for ${fleet.id} (${fleet.modelPath}); ` +
            'falling back to procedural vehicle.',
          err,
        );
        this.vehicleLoadError =
          `Model for ${fleet.name} could not be loaded; showing the ` +
          'procedural stand-in vehicle. Driving and physics are unaffected.';
        bundle =
          spec.category === 'bus'
            ? buildHimachalBusBundle(scene, spec, custom.driveHand, custom.paintHex, custom.accentHex)
            : buildGarudaTruckBundle(scene, spec, custom.driveHand, custom.paintHex, custom.accentHex);
      }
      if (token !== this.spawnToken) {
        bundle.dispose();
        return;
      }
      this.vehicleLoading = false;
    } else {
      bundle =
        spec.category === 'bus'
          ? buildHimachalBusBundle(scene, spec, custom.driveHand, custom.paintHex, custom.accentHex)
          : buildGarudaTruckBundle(scene, spec, custom.driveHand, custom.paintHex, custom.accentHex);
      this.vehicleLoadError = null;
    }

    // Capture the current pose before teardown so garage preview/drive
    // swaps keep the vehicle where it stands.
    const currentPose =
      poseMode === 'current' && this.vehiclePhysics
        ? {
            worldPos: this.vehiclePhysics.getWorldPosition(
              this.originManager.getOriginOffset(),
            ),
            rotationQuat: this.vehiclePhysics.getRotationQuat(),
          }
        : null;

    this.unregisterOriginVehicle?.();
    this.unregisterOriginVehicle = null;
    this.vehicleAnim?.dispose();
    this.vehicleAnim = null;
    this.vehiclePhysics?.dispose();
    this.vehiclePhysics = null;
    if (this.vehicleBundle) {
      for (const m of this.vehicleBundle.allMeshes) {
        this.skySystem.removeShadowCaster(m);
      }
      this.vehicleBundle.dispose();
      this.vehicleBundle = null;
    }

    const savedHealth =
      this.saveGame.vehicleHealth[spec.id] ?? createDefaultVehicleDamageState(spec.airTankCapacityPsi);
    const savedFuel = this.saveGame.vehicleFuelPct[spec.id] ?? 100;

    this.vehicleBundle = bundle;
    this.spawnedVehicleId = spec.id;
    const fleetMeta = getFleetVehicleById(spec.id);
    this.audio.setVehicle(
      spec,
      fleetMeta?.archetype ?? null,
      custom.installedUpgrades.includes('turbo_tune'),
    );
    this.audio.setPerspective(this.cameraMode);
    if (!this.inMenu && !this.showroomActive && !this.photoMode) {
      this.audio.triggerEngineStart();
    }

    this.playerMeshSet.clear();
    this.playerInteriorMeshes.clear();
    for (const m of this.vehicleBundle.driverRig.interiorRoot.getChildMeshes(false)) {
      this.playerInteriorMeshes.add(m);
    }
    for (const m of this.vehicleBundle.allMeshes) {
      this.playerMeshSet.add(m);
      // Filtered registration: tread lugs/interior/glass/lamps casting into
      // every CSM cascade were hundreds of shadow draw calls for no visible
      // shadow (see isShadowCasterCandidate).
      if (this.isShadowCasterCandidate(m)) {
        this.skySystem.addShadowCaster(m, false);
      }
    }
    this.shadowRegistryTimerS = 0;

    this.vehicleDeform = new VehicleDeformationSystem(this.vehicleBundle);
    this.vehicleDeform.replayHits(savedHealth.deformHits, savedHealth.components.windshield ?? 1);

    const activeMission = this.missionManager.getActiveSpec();
    const initialCargoKg =
      activeMission.type === 'cargo'
        ? activeMission.cargoWeightKg
        : spec.category === 'truck'
          ? Math.min(1800, spec.maxPayloadKg * 0.4)
          : 0;
    const initialPax =
      activeMission.type === 'passenger'
        ? Math.min(this.missionManager.getState().aboardPassengers, spec.passengerCapacity)
        : 0;

    const fitted = resolveVehicle(spec, custom.installedUpgrades);
    this.vehiclePhysics = new HeavyVehiclePhysics(fitted.spec, {
      scene,
      chassisNode: this.vehicleBundle.chassisRoot,
      managedOrigin: true,
      eventBus: this.eventBus,
      initialCargoKg,
      initialPassengers: initialPax,
      initialFuelPct: savedFuel,
      initialDriveHand: custom.driveHand,
      upgradeModifiers: fitted.modifiers,
    });
    this.vehiclePhysics.damageSystem.setInternalDamage(
      this.saveGame.vehicleSimulation === 'realistic',
    );
    this.vehiclePhysics.damageSystem.loadState(savedHealth);
    this.vehiclePhysics.damageSystem.setDeformCallback((localPos, localNormal, impulse, wsHealth) => {
      this.vehicleDeform?.applyImpact(localPos, localNormal, impulse, wsHealth);
    });

    this.unregisterOriginVehicle = this.originManager.registerDynamicNode(
      this.vehicleBundle.chassisRoot,
      this.vehiclePhysics.physicsBody,
    );

    if (poseMode === 'saved') {
      // Ground-snap guard + synchronous LOD0 collider preload at the actual
      // spawn coordinate so vehicles NEVER fall from the sky or get stuck inside
      // road/depot seams at launch.
      const pose = this.saveGame.playerPose;
      const segId = pose.segmentId || 'seg-main-01';
      const sNorm = segId === 'seg-main-01'
        ? Math.max(0.015, Math.min(0.985, Number.isFinite(pose.sNorm) ? pose.sNorm : 0.015))
        : Math.max(0.01, Math.min(0.99, Number.isFinite(pose.sNorm) ? pose.sNorm : 0.015));
      const roadSample = this.roadGraph.sampleSegment(segId, sNorm);
      this.chunkStreamer.preloadAround(roadSample.worldPos);
      const dy = pose.worldPos.y - roadSample.worldPos.y;
      const lateral =
        (pose.worldPos.x - roadSample.worldPos.x) * roadSample.right.x +
        (pose.worldPos.z - roadSample.worldPos.z) * roadSample.right.z;
      // The road changed shape since this save: old coordinates may be off the
      // edge, so put the vehicle on the road at the same distance along it.
      const reseat = poseNeedsReseat(pose, this.roadGraph.getGraph());
      if (reseat) {
        this.vehiclePhysics.placeAlongRoadSample(roadSample, this.originManager.getOriginOffset(), 0);
      } else if (!Number.isFinite(dy) || Math.abs(dy) > 0.18 || Math.abs(lateral) > roadSample.widthM * 0.9) {
        this.vehiclePhysics.placeAlongRoadSample(
          roadSample,
          this.originManager.getOriginOffset(),
          Math.max(-0.85, Math.min(0.85, Number.isFinite(lateral) ? lateral : 0)),
        );
      } else {
        this.vehiclePhysics.placeAtWorldPose(
          pose.worldPos,
          pose.rotationQuat,
          this.originManager.getOriginOffset(),
        );
      }
      this.vehiclePhysics.setImmobilized(
        RECOVERY_DIALOG_ENABLED && !reseat && this.saveGame.playerPose.immobilized,
      );
      this.tyreTracks?.clear();
    } else if (currentPose) {
      // Ensure LOD0 Havok terrain colliders exist around the vehicle before placing
      // a newly swapped truck/bus/tractor, and snap cleanly onto the road if the
      // previous vehicle sat low, tilted, or had sunk below the surface.
      this.chunkStreamer.preloadAround(currentPose.worldPos);
      const nearest = this.roadGraph.findClosestSample(currentPose.worldPos);
      const dy = currentPose.worldPos.y - nearest.worldPos.y;
      const lateral =
        (currentPose.worldPos.x - nearest.worldPos.x) * nearest.right.x +
        (currentPose.worldPos.z - nearest.worldPos.z) * nearest.right.z;
      if (Math.abs(dy) > 0.35 && (Math.abs(lateral) <= nearest.widthM * 1.6 || dy < -1.5)) {
        this.vehiclePhysics.placeAlongRoadSample(
          nearest,
          this.originManager.getOriginOffset(),
          Math.max(-0.85, Math.min(0.85, lateral)),
        );
      } else if (dy < -0.25) {
        const groundY = Math.max(nearest.worldPos.y, this.heightField.sampleGroundHeight(currentPose.worldPos.x, currentPose.worldPos.z));
        this.vehiclePhysics.placeAtWorldPose(
          { x: currentPose.worldPos.x, y: groundY + 0.18, z: currentPose.worldPos.z },
          currentPose.rotationQuat,
          this.originManager.getOriginOffset(),
        );
      } else {
        this.vehiclePhysics.placeAtWorldPose(
          currentPose.worldPos,
          currentPose.rotationQuat,
          this.originManager.getOriginOffset(),
        );
      }
      this.tyreTracks?.clear();
    } else {
      const sample = this.roadGraph.sampleSegment('seg-main-01', 0.015);
      this.chunkStreamer.preloadAround(sample.worldPos);
      this.vehiclePhysics.placeAlongRoadSample(sample, this.originManager.getOriginOffset(), 0);
      this.tyreTracks?.clear();
    }
    // Depots sit on a slope: without a brake the rig rolls away on its own.
    this.vehiclePhysics.park();

    this.poseSmoother.reset();
    this.cameraSmoother.reset();
    this.camSmoothedReady = false;
    this.camPrevHeading = null;
    this.vehicleBundle.setCargoLoadRatio(
      spec.maxPayloadKg > 0 ? Math.min(1, initialCargoKg / spec.maxPayloadKg) : 0,
    );
    this.lastRiders = undefined;
    this.vehicleBundle.setPassengerCount(initialPax);

    this.vehicleAnim = new VehicleAnimationController(scene, this.vehicleBundle, spec);
    // Exterior preview modes (Garage Showroom, Main Menu, Photo Mode) must always
    // show the full GLB exterior shell even if the player was previously in Cab cam.
    const forceExterior = this.showroomActive || this.inMenu || this.photoMode;
    this.vehicleBundle.setCameraMode(forceExterior ? 'chase' : this.cameraMode);
    this.camSmoothedReady = false;
    this.cameraSmoother.reset();
    if (this.vehicleBundle.chassisRoot.rotationQuaternion) {
      this.poseSmoother.snap(
        this.vehicleBundle.chassisRoot.position,
        this.vehicleBundle.chassisRoot.rotationQuaternion,
      );
    } else {
      this.poseSmoother.reset();
    }
    this.updateCamera(0.016, true);
    this.emitUiState();
  }
  private stepSimulation(dt: number): void {
    if (!this.engineManager || !this.vehiclePhysics || !this.vehicleBundle || !this.vehicleAnim) {
      return;
    }
    // Physics runs 120 Hz; visual/AI/audio work only needs 60 Hz. Running
    // animation, AI, weather and audio on every physics substep was a major
    // CPU cost on integrated-GPU laptops (lag with low GPU load).
    this.simTick++;
    const visualTick = this.simTick % 2 === 0;
    const visualDt = dt * 2;

    const worldPos = this.vehiclePhysics.getWorldPosition(this.originManager.getOriginOffset());
    const localPos = this.vehiclePhysics.getLocalPosition();

    // Always keep chunks & sky updated even while menu/paused, at 60 Hz visual
    // cadence (avoiding redundant 120 Hz CPU work & Vector3 allocations).
    if (visualTick) {
      const velForStream = this.vehiclePhysics.getLinearVelocity();
      this.chunkStreamer.requestAround(worldPos, { x: velForStream.x, z: velForStream.z });
      this.materials.updateWaterAnimation(visualDt);

      const weatherState = this.weatherSystem.getWeatherState();
      this.simSkyFollowPos.set(localPos.x, localPos.y, localPos.z);
      this.skySystem.update({
        timeOfDayHours: this.inMenu ? MENU_TIME_OF_DAY_H : weatherState.timeOfDayHours,
        weather: weatherState.weather,
        followLocalPos: this.simSkyFollowPos,
        presetProfile: this.presetManager.getProfile(),
        dtS: visualDt,
      });

      const scene = this.camera?.getScene();
      if (scene) {
        scene.imageProcessingConfiguration.exposure =
          this.presetManager.getProfile().exposure * (this.inMenu ? MENU_EXPOSURE : 1);
      }

      this.waterfallsAndMud?.update(visualDt);
      this.tacticalHazards?.update(visualDt);
      if (this.snowfallSystem && this.camera) {
        const snowEnabled = shouldEnableSnowfall(this.activeLevel);
        if (this.snowfallSystem.isEnabled() !== snowEnabled) {
          this.snowfallSystem.setEnabled(snowEnabled);
        }
        if (snowEnabled) {
          const snowIntensity =
            weatherState.weather === 'storm'
              ? 1.0
              : weatherState.weather === 'rain'
                ? 0.85
                : weatherState.weather === 'fog'
                  ? 0.65
                  : Math.max(0.4, this.activeLevel.precipitationIntensity);
          const windScale = weatherState.weather === 'storm' ? 2.4 : 1.0;
          this.snowfallSystem.update(
            visualDt,
            { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
            snowIntensity,
            { x: 0.9 * windScale, y: 0, z: -0.45 * windScale },
            this.saveGame.selectedPreset,
          );
        }
      }
    }

    if (this.paused || this.inMenu) {
      if (visualTick && typeof window !== 'undefined') {
        const menuActions = this.inputManager.pollMenuGamepad();
        for (const action of menuActions) {
          window.dispatchEvent(new CustomEvent('dr-gamepad-menu-action', { detail: action }));
        }
      }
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
    for (const action of this.inputManager.takeHudActions()) {
      window.dispatchEvent(new CustomEvent('dr-gamepad-menu-action', { detail: action }));
    }
    const validatedActions = this.filterAndHandleActions(polled.actions);
    const effectiveInput = {
      throttle: this.inputOverride?.throttle ?? polled.throttle,
      brake: this.inputOverride?.brake ?? polled.brake,
      steer: this.inputOverride?.steer ?? polled.steer,
      horn: polled.horn,
      actions: validatedActions,
      autoShiftAssist: this.saveGame.accessibility.autoShiftAssist,
    };

    // 2. Step vehicle physics & Havok in lockstep with live mud/snow/tactical hazard coupling (v0.9.9)
    const preTel = this.vehiclePhysics.getTelemetry();
    const preDrivetrain = {
      awd: preTel.awdEngaged,
      diffLock: preTel.diffLock,
      lowRange: preTel.lowRange,
    };
    const winchOn = this.drivingFun?.isWinchActive() ?? false;
    const preHazard: TacticalHazardQueryResult = this.tacticalHazards
      ? this.tacticalHazards.queryAt(worldPos, this.prevPlayerLateralM, preDrivetrain)
      : {
          active: false,
          hazardId: null,
          kind: null,
          name: null,
          advisory: null,
          inCleanLine: true,
          frictionMultiplier: 1,
          equivalentFluidDepthM: 0,
          lateralGustMps: 0,
          rumbleAmp: 0,
          surfaceOverride: null,
        };
    const preMud = this.waterfallsAndMud?.getMudDragAt(worldPos);
    const preDisaster = this.disasterDirector?.queryPhysicsEffectAt(worldPos);
    const mudDragScale = winchOn
      ? 0.25
      : preDrivetrain.lowRange && preDrivetrain.diffLock
        ? 0.52
        : preDrivetrain.awd || preDrivetrain.diffLock
          ? 0.72
          : 1.0;

    if (preDisaster?.boulderHitImpulse && this.vehiclePhysics.physicsBody) {
      const vel = new Vector3();
      this.vehiclePhysics.physicsBody.getLinearVelocityToRef(vel);
      vel.x += preDisaster.boulderHitImpulse.x;
      vel.y += preDisaster.boulderHitImpulse.y;
      vel.z += preDisaster.boulderHitImpulse.z;
      this.vehiclePhysics.physicsBody.setLinearVelocity(vel);
      this.camImpactShake = Math.max(this.camImpactShake, 0.85);
      this.audio.triggerChassisClatter(0.95);
    }

    const telemetry = this.vehiclePhysics.step(dt, effectiveInput, {
      sampleRoad: (wp, hint) => {
        const s = this.roadGraph.findClosestSample(wp, hint);
        if (preDisaster?.surfaceOverride) {
          return { ...s, surface: preDisaster.surfaceOverride };
        }
        if (preHazard.surfaceOverride) {
          return { ...s, surface: preHazard.surfaceOverride };
        }
        if (preMud?.inMud) {
          return { ...s, surface: 'mud' };
        }
        return s;
      },
      getWeatherState: () => {
        const ws = this.weatherSystem.getWeatherState();
        if (!preHazard.active && !preDisaster?.active) return ws;
        const friBoost = winchOn ? 1.25 : 1.0;
        const disasterFri = preDisaster?.active ? preDisaster.frictionMultiplier : 1.0;
        const disasterPush = preDisaster?.active ? preDisaster.lateralPushMps : 0;
        return {
          ...ws,
          surfaceFrictionMultiplier: Math.max(
            0.35,
            Math.min(
              1.15,
              ws.surfaceFrictionMultiplier * preHazard.frictionMultiplier * disasterFri * friBoost,
            ),
          ),
          crosswindMps: ws.crosswindMps + preHazard.lateralGustMps + disasterPush,
        };
      },
      getWaterDepthM: (wp) => {
        const fordDepth = this.chunkBuilder.getWaterCrossingDepth(wp).depthM;
        const mudDepth = preMud?.inMud ? preMud.depthM * mudDragScale : 0;
        const hzDepth = preHazard.equivalentFluidDepthM * mudDragScale;
        const disasterDepth = (preDisaster?.equivalentFluidDepthM ?? 0) * mudDragScale;
        return Math.max(fordDepth, mudDepth, hzDepth, disasterDepth);
      },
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

    const newWorldPos = this.vehiclePhysics.getWorldPosition(this.originManager.getOriginOffset());
    const newLocalPos = this.vehiclePhysics.getLocalPosition();
    const roadSample =
      this.vehiclePhysics.lastRoadSample ?? this.roadGraph.findClosestSample(newWorldPos);

    // 3. Floating origin rebase check
    if (this.originManager.checkAndRebase(newLocalPos)) {
      this.camSmoothedReady = false;
      this.cameraSmoother.reset();
      if (this.vehicleBundle.chassisRoot.rotationQuaternion) {
        this.poseSmoother.snap(
          this.vehicleBundle.chassisRoot.position,
          this.vehicleBundle.chassisRoot.rotationQuaternion,
        );
      } else {
        this.poseSmoother.reset();
      }
    } else if (this.vehicleBundle.chassisRoot.rotationQuaternion) {
      this.poseSmoother.captureStep(
        this.vehicleBundle.chassisRoot.position,
        this.vehicleBundle.chassisRoot.rotationQuaternion,
      );
    }

    // 4. Weather & rockfall simulation
    if (visualTick) this.weatherSystem.update(visualDt, newWorldPos, this.vehiclePhysics.getLocalPosition(), true);
    const updatedWeather = this.weatherSystem.getWeatherState();

    // 5. Autonomous Living World AI (traffic, passing bays, rockfall reroutes, wildlife, dispatcher)
    // M4 traffic fix: AI must know the player's real travel direction, lateral
    // offset and signed speed. Previously direction/lateral were omitted, so
    // every AI treated the player as oncoming (yielding/reversing into a
    // same-direction player) and merely driving through a bay zone counted
    // as "yielded".
    if (visualTick) {
      forwardNowToRef(this.vehicleBundle.chassisRoot, this.simForwardVec);
      const headingDotTangent =
        this.simForwardVec.x * roadSample.tangent.x +
        this.simForwardVec.y * roadSample.tangent.y +
        this.simForwardVec.z * roadSample.tangent.z;
      const playerLateralM =
        (newWorldPos.x - roadSample.worldPos.x) * roadSample.right.x +
        (newWorldPos.y - roadSample.worldPos.y) * roadSample.right.y +
        (newWorldPos.z - roadSample.worldPos.z) * roadSample.right.z;
      this.prevPlayerLateralM = playerLateralM;
      this.latestLivingSnapshots = this.livingWorld.update({
        dt: visualDt,
        playerPose: {
          worldPos: newWorldPos,
          segmentId: roadSample.segmentId,
          sNorm: roadSample.sNorm,
          direction: headingDotTangent >= 0 ? 1 : -1,
          lateralOffsetM: playerLateralM,
          inPassingBay: roadSample.isPassingBay && Math.abs(playerLateralM) >= 1.4,
          lengthM: this.vehiclePhysics.spec.lengthM,
          widthM: this.vehiclePhysics.spec.widthM,
          forward: { x: this.simForwardVec.x, y: this.simForwardVec.y, z: this.simForwardVec.z },
          velocityWorld: this.vehiclePhysics.getLinearVelocity(),
          massKg: this.vehiclePhysics.spec.curbWeightKg + this.vehiclePhysics.spec.maxPayloadKg * 0.4,
        },
        vehicleTelemetry: telemetry,
        weather: updatedWeather,
        rockfalls: this.weatherSystem.getRockfallStates(),
      });
      let closestAi = 999;
      for (const ai of this.latestLivingSnapshots.aiVehicles) {
        const d = Math.hypot(ai.worldPos.x - newWorldPos.x, ai.worldPos.z - newWorldPos.z);
        if (d < closestAi) closestAi = d;
      }
      this.lastOncomingAiDistM = closestAi;
    }

    // 5b. v0.9.9 Tactical Quick-Winch pull & Live Skill Chain Director
    this.lastHazardRumble = Math.max(
      preHazard.rumbleAmp,
      preMud?.inMud ? 0.45 : 0,
      preDisaster?.rumbleAmp ?? 0,
    );
    if (this.drivingFun && this.tacticalHazards) {
      forwardNowToRef(this.vehicleBundle.chassisRoot, this.simForwardVec);
      const fwdDir = { x: this.simForwardVec.x, y: this.simForwardVec.y, z: this.simForwardVec.z };
      const anchor = this.tacticalHazards.findBestWinchAnchor(newWorldPos, fwdDir, 28);
      const funRes = this.drivingFun.update({
        dt,
        playerWorldPos: newWorldPos,
        playerForwardDir: fwdDir,
        originOffset: this.originManager.getOriginOffset(),
        speedKmh: telemetry.speedKmh,
        pitchDeg: telemetry.pitchDeg,
        cliffEdgeDistM: telemetry.cliffEdgeDistM,
        brake: effectiveInput.brake,
        brakeHeatPct: telemetry.brakeHeatPct,
        lowRange: telemetry.lowRange,
        diffLock: telemetry.diffLock,
        awdEngaged: telemetry.awdEngaged,
        retarderActive: telemetry.retarderActive,
        inMudBog: Boolean(preMud?.inMud),
        hazard: preHazard,
        nearestAnchor: anchor,
        closestOncomingAiDistM: this.lastOncomingAiDistM,
        collisionImpulse: this.lastCollisionImpulse,
      });
      this.lastTacticalStatus = funRes.status;
      if (funRes.eventSound === 'winch_attach') this.audio.triggerWinchChirp(true);
      else if (funRes.eventSound === 'winch_release') this.audio.triggerWinchChirp(false);
      if (funRes.winchPull.active && this.vehiclePhysics.physicsBody) {
        const vel = new Vector3();
        this.vehiclePhysics.physicsBody.getLinearVelocityToRef(vel);
        const along = vel.x * funRes.winchPull.dirX + vel.y * funRes.winchPull.dirY + vel.z * funRes.winchPull.dirZ;
        const boost = winchDeltaV(along, this.vehiclePhysics.getMassPropertiesSnapshot().mass, dt);
        if (boost > 0) {
          vel.x += funRes.winchPull.dirX * boost;
          vel.y += funRes.winchPull.dirY * boost * 0.45;
          vel.z += funRes.winchPull.dirZ * boost;
          this.vehiclePhysics.physicsBody.setLinearVelocity(vel);
        }
      }
    }

    // 5c. v0.9.12 Dynamic 3D Mountain Disaster Director
    if (this.disasterDirector) {
      forwardNowToRef(this.vehicleBundle.chassisRoot, this.simForwardVec);
      const fwdDir = { x: this.simForwardVec.x, y: this.simForwardVec.y, z: this.simForwardVec.z };
      const disasterRes = this.disasterDirector.update({
        dt,
        playerWorldPos: newWorldPos,
        playerForward: fwdDir,
        speedKmh: telemetry.speedKmh,
        weather: updatedWeather.weather,
        autoSpawnEnabled:
          !this.inMenu &&
          !this.paused &&
          !this.photoMode &&
          !this.inputOverride &&
          !this.recoverySystem.getStatus().immobilized,
      });
      this.lastActiveDisaster = this.disasterDirector.getSnapshot(newWorldPos);
      if (disasterRes.event === 'warning') {
        this.audio.triggerRockfallRumble(2.6);
      } else if (disasterRes.event === 'strike') {
        this.audio.triggerRockfallRumble(2.6);
        this.camImpactShake = Math.max(this.camImpactShake, 0.55);
        if (this.lastActiveDisaster && this.dustSpray) {
          const localCenter = this.originManager.worldToLocal(this.lastActiveDisaster.centerWorldPos);
          this.dustSpray.burst(localCenter, 64, 2.2);
        }
      }
      if (disasterRes.survivedBonusCr > 0) {
        this.saveGame.credits += disasterRes.survivedBonusCr;
        this.pushActionFeedback(
          `DISASTER SURVIVOR +${disasterRes.survivedBonusCr} CR`,
          'info',
          2600,
        );
      }
    }

    // Turbo wastegate flutter on high-RPM lift + undercarriage clatter on rough set-pieces
    const redline = this.vehiclePhysics.spec.redlineRpm;
    if (
      this.prevThrottleVal > 0.68 &&
      effectiveInput.throttle < 0.18 &&
      telemetry.rpm > redline * 0.72
    ) {
      this.audio.triggerTurboFlutter(Math.min(1, telemetry.rpm / redline));
    }
    this.prevThrottleVal = effectiveInput.throttle;
    if (this.lastHazardRumble > 0.65 && telemetry.speedKmh > 12) {
      this.audio.triggerChassisClatter(this.lastHazardRumble * Math.min(1, telemetry.speedKmh / 28));
    }

    // 6. Vehicle animations & Audio (60 Hz visual cadence)
    if (visualTick) {
      const wheelKeys: DamageComponentId[] =
        this.vehiclePhysics.spec.axles.length === 3
          ? ['wheel_fl', 'wheel_fr', 'wheel_ml', 'wheel_mr', 'wheel_rl', 'wheel_rr']
          : ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
      const wheelWobbles = wheelKeys.map((k) => {
        const wh = telemetry.damage.components[k] ?? 1;
        return wh < 0.5 ? (0.5 - wh) * 0.25 : 0;
      });
      this.vehicleAnim.update(
        visualDt,
        telemetry,
        this.vehiclePhysics.wheelAngles,
        this.vehiclePhysics.suspensionOffsets,
        wheelWobbles,
        updatedWeather.weather,
        this.cameraMode,
        this.saveGame.selectedPreset,
      );

      // Tyre tracks + dust/spray + ambient birds (local scene coords).
      const wheelContacts = this.vehicleBundle.wheels.map((w) => {
        const p = w.wheelSpinPivot.getAbsolutePosition();
        return { x: p.x, y: p.y - w.wheelRadiusM, z: p.z };
      });
      const headingRad = Math.atan2(this.simForwardVec.x, this.simForwardVec.z);
      const wetness = this.weatherSystem.getWetness();
      const speedMps = telemetry.speedKmh / 3.6;
      this.tyreTracks?.setWetness(wetness);
      this.tyreTracks?.update(visualDt, wheelContacts, headingRad, speedMps, telemetry.slipRatio ?? 0);
      this.dustSpray?.update(visualDt, wheelContacts, headingRad, speedMps, wetness, telemetry.slipRatio ?? 0);
      this.ambientBirds?.update(visualDt, newLocalPos);
    }

    if (isGlbBundle(this.vehicleBundle)) {
      this.vehicleBundle.setLightState(
        telemetry.headlights,
        telemetry.brake > 0.08 || telemetry.handbrake,
        telemetry.gear === -1,
      );
    }

    if (this.prevBrakeActive && effectiveInput.brake <= 0.05 && telemetry.speedKmh < 12) {
      this.audio.triggerAirBrakeHiss(0.75);
    }
    if (telemetry.handbrake !== this.prevHandbrake) {
      this.audio.triggerAirBrakeHiss(0.9);
    }
    this.prevBrakeActive = effectiveInput.brake > 0.05;
    this.prevHandbrake = telemetry.handbrake;
    this.audio.setHorn(telemetry.hornActive);
    if (visualTick) {
      // Smooth tunnel proximity reverb factor from cached rock-cut galleries (zero per-frame alloc)
      let tunnelFactor = 0;
      const structures = this.cachedTunnelStructures;
      if (structures.length > 0) {
        for (let i = 0; i < structures.length; i++) {
          const st = structures[i];
          const dx = newWorldPos.x - st.worldPos.x;
          const dy = newWorldPos.y - st.worldPos.y;
          const dz = newWorldPos.z - st.worldPos.z;
          const distSq = dx * dx + dy * dy + dz * dz;
          const halfLen = Math.max(12, st.lengthM * 0.52);
          const outer = halfLen + 14;
          if (distSq < outer * outer) {
            const dist = Math.sqrt(distSq);
            const f = dist <= halfLen ? 1 : 1 - (dist - halfLen) / 14;
            if (f > tunnelFactor) tunnelFactor = f;
          }
        }
      }

      // Subtle cab turn-signal / hazard relay click-tock
      if (telemetry.turnSignal !== 'none' || telemetry.hazardLights) {
        this.signalBlinkPhaseS += visualDt;
        const blinkOn = (this.signalBlinkPhaseS % 0.8) < 0.4;
        if (blinkOn !== this.prevSignalBlinkOn) {
          this.audio.triggerTurnSignalTick(blinkOn);
          this.prevSignalBlinkOn = blinkOn;
        }
      } else {
        this.signalBlinkPhaseS = 0;
        this.prevSignalBlinkOn = false;
      }

      this.audio.update(telemetry, updatedWeather.weather, visualDt, {
        cameraMode: this.cameraMode,
        tunnelFactor,
      });
    }

    // 7. Recovery & Mission progression
    // Recovery dialog/immobilization gated off for now (Aryan, 2026-12-18:
    // remove it, add at the end). Systems stay in code; see featureFlags.ts.
    const incident = RECOVERY_DIALOG_ENABLED
      ? this.recoverySystem.update(dt, telemetry, newWorldPos, roadSample, this.vehiclePhysics)
      : this.recoverySystem.getStatus();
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
      this.saveInBackground();
    }

    // 8. Periodic autosave/UI sync (active-driving camera runs once per render
    // frame in onFrameRendered using the interpolated physics pose).
    this.autoSaveTimerS += dt;
    if (this.autoSaveTimerS >= 6.0) {
      this.autoSaveTimerS = 0;
      this.saveInBackground();
    }

    this.uiEmitTimerS += dt;
    if (this.uiEmitTimerS >= 0.125) {
      this.uiEmitTimerS = 0;
      this.emitUiState();
    }
  }

  private onFrameRendered(frameMs: number, physicsMs: number, interpolationAlpha = 1): void {
    if (!this.engineManager || !this.perfGovernor) return;
    const nowMs = performance.now();
    this.msSinceRealRender += frameMs;

    // When a blocking modal (Settings, World Map, Tutorial, Touch Editor) is
    // open over a paused scene (excluding live Showroom turntable / Photo Mode),
    // avoid re-rendering an identical frozen frame every rAF so UI interactions
    // stay instant and GPU/battery stay idle; redraw only when visual settings
    // (weather/time) change, and resume 60 Hz immediately when the modal closes.
    if (
      this.modalOpenOverride &&
      this.paused &&
      !this.showroomActive &&
      !this.photoMode
    ) {
      if (!this.modalRenderDirty) {
        return;
      }
      this.modalRenderDirty = false;
    }

    // Frame generation only while actually driving at the 60 FPS lock:
    // never in menus, pause, photo mode or the garage showroom, and never
    // overriding a user's 30 FPS lock. Physics (120 Hz) and DOM HUD are
    // unaffected either way; they already run at presented cadence.
    const presenter = this.frameGenPresenter;
    const eligible =
      !this.paused &&
      !this.inMenu &&
      !this.photoMode &&
      !this.showroomActive &&
      this.saveGame.mobileFpsMode === 60 &&
      presenter !== null &&
      presenter.isReady();
    const kind = this.frameGen.nextFrame({
      eligible,
      presentedIntervalMs: frameMs,
      nowMs,
      canReduceQuality:
        this.presetManager.getAdaptiveLevel() < 4 || !this.perfGovernor.isResolutionExhausted(),
    });
    const fgActive = this.frameGen.isActive();
    // Auto engages only once every quality step is spent. The governor then
    // holds still: a 33.3 ms budget would hand quality back and pin the game
    // at 30 real FPS for good. A player who picks "On" does get that budget.
    const holdQuality = fgActive && this.frameGen.getMode() === 'auto';
    if (fgActive !== this.frameGenWasActive) {
      this.frameGenWasActive = fgActive;
      this.perfGovernor.setDynamicResolutionTargetMs(
        (fgActive && !holdQuality) || this.saveGame.mobileFpsMode === 30 ? 1000 / 30 : 1000 / 60,
      );
      if (!fgActive) presenter?.detach();
    }

    // Smoothly interpolate vehicle visual pose + camera once per render frame
    // from the 120 Hz physics buffer, then restore the exact Havok chassis pose
    // immediately after scene.render() so physics stays 100% deterministic.
    const root = this.vehicleBundle?.chassisRoot ?? null;
    const applySmoothPose =
      !this.paused &&
      !this.inMenu &&
      !this.photoMode &&
      !this.showroomActive &&
      root !== null &&
      root.rotationQuaternion !== null &&
      this.poseSmoother.isInitialized();

    let cameraDtS = frameMs / 1000;
    const renderWithSmoothedPose = (draw: () => void): void => {
      if (!applySmoothPose || !root || !root.rotationQuaternion) {
        if (!this.paused && !this.inMenu) {
          this.updateCamera(cameraDtS, false);
        }
        draw();
        return;
      }
      this.savedPhysPos.copyFrom(root.position);
      this.savedPhysRot.copyFrom(root.rotationQuaternion);
      this.poseSmoother.sampleInterpolated(interpolationAlpha, this.interpPos, this.interpRot);
      root.position.copyFrom(this.interpPos);
      root.rotationQuaternion.copyFrom(this.interpRot);
      root.computeWorldMatrix(true);
      try {
        this.updateCamera(cameraDtS, false);
        draw();
      } finally {
        root.position.copyFrom(this.savedPhysPos);
        root.rotationQuaternion.copyFrom(this.savedPhysRot);
        root.computeWorldMatrix(true);
      }
    };

    if (kind === 'generated' && presenter && this.frameGenLastRealPose) {
      // Advance the camera first: without this the generated frame repeats the
      // last one, and "60 presented" looks like the 30 it really is.
      let currentPose = this.frameGenLastRealPose;
      renderWithSmoothedPose(() => { currentPose = presenter.captureCameraPose(); });
      cameraDtS = 0; // already advanced, should this fall through to a real render
      if (isWarpSafe(this.frameGenLastRealPose, currentPose)) {
        // Cab-family cameras carry large camera-locked geometry (dash,
        // wheel) that must not swim: soften the warp there.
        const strengthScale =
          this.cameraMode === 'cab' || this.cameraMode === 'passenger' || this.cameraMode === 'wheel'
            ? 0.6
            : 1;
        presenter.presentGeneratedFrame(
          computeWarpUniforms(this.frameGenLastRealPose, currentPose, strengthScale),
        );
        this.perfGovernor.recordFrame(
          frameMs,
          physicsMs,
          this.chunkStreamer.activeChunkCount,
          -1, // generated frame: governor must judge only true rendered intervals
        );
        return;
      }
      // Camera cut/teleport since the last real frame: never warp stale
      // history across it — fall through to a real render.
      this.frameGen.resetHistory();
    }

    this.updateShadowAndStaticRegistry(this.msSinceRealRender / 1000);
    this.msSinceRealRender = 0;
    if (fgActive && presenter) {
      const renderedIntervalMs = Math.max(frameMs, nowMs - this.frameGenLastRealAtMs);
      this.frameGenLastRealAtMs = nowMs;
      // Record frame telemetry & apply any dynamic-resolution / post-ladder
      // changes BEFORE scene.render() so canvas resize never wipes the
      // just-rendered WebGL drawing buffer into a black flash frame.
      this.perfGovernor.recordFrame(
        frameMs,
        physicsMs,
        this.chunkStreamer.activeChunkCount,
        holdQuality ? -1 : renderedIntervalMs,
      );
      if (presenter.beginRealFrame()) {
        renderWithSmoothedPose(() => {
          this.engineManager!.scene.render();
          presenter.presentRealFrame();
          this.frameGenLastRealPose = presenter.captureCameraPose();
        });
        return;
      }
      presenter.detach();
      this.frameGenLastRealPose = null;
      renderWithSmoothedPose(() => this.engineManager!.scene.render());
      return;
    }
    presenter?.detach();
    this.frameGenLastRealPose = null;
    this.frameGenLastRealAtMs = nowMs;
    this.perfGovernor.recordFrame(frameMs, physicsMs, this.chunkStreamer.activeChunkCount);
    renderWithSmoothedPose(() => this.engineManager!.scene.render());
  }

  private canUseCameraOrbitControls(): boolean {
    return (
      !this.disposed &&
      !this.inMenu &&
      !this.paused &&
      !this.photoMode &&
      !this.showroomActive &&
      !this.modalOpenOverride &&
      (this.cameraMode === 'chase' ||
        this.cameraMode === 'orbit' ||
        this.cameraMode === 'cab' ||
        this.cameraMode === 'passenger')
    );
  }

  private resetCameraUserOffsets(): void {
    this.camUserYawOffset = 0;
    this.camUserPitchOffset = 0;
    this.camUserZoom = 1.0;
    this.camUserIdleTimerS = 0;
  }

  private attachCameraPointerControls(): void {
    const canvas = this.canvas;
    const onPointerDown = (ev: PointerEvent): void => {
      if (!this.canUseCameraOrbitControls()) return;
      if (ev.target !== canvas) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0 && ev.button !== 1) return;
      this.camDragging = true;
      this.camDragPointerId = ev.pointerId;
      this.camDragLastX = ev.clientX;
      this.camDragLastY = ev.clientY;
      this.camUserIdleTimerS = 0;
      try {
        canvas.setPointerCapture?.(ev.pointerId);
      } catch {
        // Ignore capture failures in headless / synthetic events.
      }
    };
    const onPointerMove = (ev: PointerEvent): void => {
      if (!this.camDragging || this.camDragPointerId !== ev.pointerId) return;
      if (!this.canUseCameraOrbitControls()) {
        this.camDragging = false;
        this.camDragPointerId = null;
        return;
      }
      const dx = ev.clientX - this.camDragLastX;
      const dy = ev.clientY - this.camDragLastY;
      this.camDragLastX = ev.clientX;
      this.camDragLastY = ev.clientY;
      this.camUserIdleTimerS = 0;
      if (this.cameraMode === 'orbit') {
        const view = dragOrbit({ yaw: this.camUserYawOffset, pitch: this.camUserPitchOffset }, dx, dy);
        this.camUserYawOffset = view.yaw;
        this.camUserPitchOffset = view.pitch;
        return;
      }
      const isInterior = this.cameraMode === 'cab' || this.cameraMode === 'passenger';
      const yawLimit = isInterior ? 1.85 : Math.PI;
      const pitchMin = isInterior ? -0.48 : -0.28;
      const pitchMax = isInterior ? 0.42 : 0.55;
      this.camUserYawOffset = Math.max(
        -yawLimit,
        Math.min(yawLimit, this.camUserYawOffset - dx * 0.0055),
      );
      this.camUserPitchOffset = Math.max(
        pitchMin,
        Math.min(pitchMax, this.camUserPitchOffset + dy * 0.004),
      );
      this.camUserIdleTimerS = 0;
    };
    const endDrag = (ev: PointerEvent): void => {
      if (this.camDragPointerId !== ev.pointerId) return;
      this.camDragging = false;
      this.camDragPointerId = null;
      try {
        canvas.releasePointerCapture?.(ev.pointerId);
      } catch {
        // Ignore release failures.
      }
    };
    const onWheel = (ev: WheelEvent): void => {
      if (!this.canUseCameraOrbitControls()) return;
      ev.preventDefault();
      const [zoomMin, zoomMax] = this.cameraMode === 'orbit' ? [0.65, 1.6] : [0.75, 1.38];
      this.camUserZoom = Math.max(zoomMin, Math.min(zoomMax, this.camUserZoom + ev.deltaY * 0.0008));
      this.camUserIdleTimerS = 0;
    };
    const onDblClick = (): void => {
      if (!this.canUseCameraOrbitControls()) return;
      this.resetCameraUserOffsets();
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDblClick);
    this.unsubs.push(() => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDblClick);
      this.camDragging = false;
      this.camDragPointerId = null;
    });
  }

  private clampAboveTerrain(pos: Vector3, rootPos: Vector3, clearanceM = 1.15): void {
    const originOffset = this.originManager.getOriginOffset();
    const groundAt = (x: number, z: number): number =>
      this.heightField.sampleGroundHeight(x + originOffset.x, z + originOffset.z) - originOffset.y;
    const g25 = groundAt(rootPos.x + (pos.x - rootPos.x) * 0.25, rootPos.z + (pos.z - rootPos.z) * 0.25);
    const g50 = groundAt(rootPos.x + (pos.x - rootPos.x) * 0.50, rootPos.z + (pos.z - rootPos.z) * 0.50);
    const g75 = groundAt(rootPos.x + (pos.x - rootPos.x) * 0.75, rootPos.z + (pos.z - rootPos.z) * 0.75);
    const gEnd = groundAt(pos.x, pos.z);
    const maxGround = Math.max(g25, g50, g75, gEnd);
    if (pos.y < maxGround + clearanceM) {
      pos.y = maxGround + clearanceM;
    }
  }

  /**
   * Pro simulation camera rig modeled after SnowRunner / ETS2 / BeamNG / Forza.
   * Chase is dead-center and elevated over the roof so the cliff road ahead
   * stays unobstructed; orbit is a vehicle-relative 3/4 valley-side scout cam
   * (no world auto-spin); wheel hugs the cliff-side front fender looking ahead.
   * Supports pointer-drag free-look and scroll zoom in chase & orbit.
   */
  private updateCamera(dt: number, snap: boolean): void {
    if (!this.vehicleBundle || !this.camera) return;
    const safeDt = Math.min(0.1, Math.max(0.0001, dt));
    const bundle = this.vehicleBundle;
    const root = bundle.chassisRoot;
    root.computeWorldMatrix(true);
    const rootPos = root.getAbsolutePosition();

    // Vehicle frame (full orientation) + horizontal frame (grade-stable).
    const forward = this.camTmpA.set(0, 0, 1);
    Vector3.TransformNormalToRef(forward, root.getWorldMatrix(), forward);
    forward.normalize();
    const right = this.camTmpB.set(1, 0, 0);
    Vector3.TransformNormalToRef(right, root.getWorldMatrix(), right);
    right.normalize();
    const up = this.camTmpC.set(0, 1, 0);
    Vector3.TransformNormalToRef(up, root.getWorldMatrix(), up);
    up.normalize();
    const hForward = this.camTmpE.set(forward.x, 0, forward.z);
    if (hForward.lengthSquared() < 0.04) hForward.set(0, 0, 1);
    hForward.normalize();
    const hRight = this.camTmpF.set(hForward.z, 0, -hForward.x);

    const vel = this.vehiclePhysics?.getLinearVelocity() ?? { x: 0, y: 0, z: 0 };
    const forwardSpeedMs = vel.x * forward.x + vel.y * forward.y + vel.z * forward.z;
    const speedKmh = Math.hypot(vel.x, vel.z) * 3.6;
    const speedFactor = Math.min(1, speedKmh / 70);

    // Yaw rate (smoothed) drives look-ahead into turns + cab head sway.
    const heading = Math.atan2(hForward.x, hForward.z);
    if (snap || this.camPrevHeading === null) {
      this.camYawRateSmoothed = 0;
    } else {
      let delta = heading - this.camPrevHeading;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const yawRate = delta / safeDt;
      this.camYawRateSmoothed += (yawRate - this.camYawRateSmoothed) * (1 - Math.exp(-6 * safeDt));
    }
    this.camPrevHeading = heading;
    const turnLookM = Math.max(-2.4, Math.min(2.4, this.camYawRateSmoothed * (2.2 + speedKmh * 0.045)));

    // Gentle auto-recenter after pointer-drag idle while moving (chase + interior views).
    if (!this.camDragging && !this.inMenu && !this.paused && !this.photoMode) {
      const isInterior = this.cameraMode === 'cab' || this.cameraMode === 'passenger';
      if (this.cameraMode === 'chase' || isInterior) {
        this.camUserIdleTimerS += safeDt;
        const idleThresholdS = isInterior ? 2.0 : 2.2;
        const speedThresholdKmh = isInterior ? 4 : 3;
        if (this.camUserIdleTimerS > idleThresholdS && speedKmh > speedThresholdKmh) {
          const decay = Math.exp((isInterior ? -2.8 : -2.6) * safeDt);
          this.camUserYawOffset *= decay;
          this.camUserPitchOffset *= decay;
          if (Math.abs(this.camUserYawOffset) < 0.002) this.camUserYawOffset = 0;
          if (Math.abs(this.camUserPitchOffset) < 0.002) this.camUserPitchOffset = 0;
        }
      }
    }

    const spec = this.vehiclePhysics?.spec ?? null;
    const specLengthM = spec?.lengthM ?? (bundle.category === 'bus' ? 10.2 : 7.9);
    const specWidthM = spec?.widthM ?? 2.48;
    const specHeightM = spec?.heightM ?? (bundle.category === 'bus' ? 3.35 : 3.15);
    // Include any hitched tractor trolley so chase/orbit/menu cams frame the entire load cleanly.
    const extraRearM = bundle.trailerRig
      ? Math.max(0, bundle.trailerRig.rearExtentM - specLengthM * 0.5)
      : 0;
    const framedLengthM = specLengthM + extraRearM;
    const rigCenterShiftM = bundle.trailerRig ? -extraRearM * 0.48 : 0;
    const cliffSide = this.vehiclePhysics?.lastRoadSample?.cliffSide ?? 'none';
    const steerAngleRad = this.vehiclePhysics?.getTelemetry().steerAngleRad ?? 0;
    const driveHand = this.vehiclePhysics?.getDriveHand() ?? 'RHD';
    const desiredPos = this.camDesiredPos;
    const desiredLook = this.camDesiredLook;
    let targetFov = 0.88;
    let posRate = 7.2;
    let lookRate = 10.5;
    let rigid = false;
    let shakeModeAmp = 1;

    if (this.photoMode) {
      // Photo mode free camera: user-controlled orbit/pitch/zoom/FOV.
      const pc = this.photoCamera;
      const horiz = Math.cos(pc.pitchRad) * pc.distanceM;
      desiredPos.set(
        rootPos.x + Math.sin(pc.yawRad) * horiz,
        rootPos.y + 1.2 + Math.sin(pc.pitchRad) * pc.distanceM,
        rootPos.z + Math.cos(pc.yawRad) * horiz,
      );
      desiredLook.set(rootPos.x, rootPos.y + 1.2, rootPos.z);
      targetFov = pc.fovRad;
      posRate = 14;
      lookRate = 14;
      shakeModeAmp = 0;
    } else if (this.showroomActive) {
      // Garage showroom: turntable or a fixed inspection angle around the whole vehicle+trailer.
      const view = this.showroomView;
      if (view === 'turntable') this.orbitYaw += safeDt * 0.16;
      else if (view !== 'free') {
        // Ease round to the chosen angle instead of cutting across the vehicle.
        const delta = Math.atan2(hForward.x, hForward.z) + SHOWROOM_YAW[view] - this.orbitYaw;
        this.orbitYaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (snap ? 1 : 1 - Math.exp(-4 * safeDt));
      }
      const showroomAspect = this.canvas.clientHeight > 0 ? this.canvas.clientWidth / this.canvas.clientHeight : 1.6;
      const r = Math.max(9.5, Math.min(22, framedLengthM * 1.62))
        * (view === 'wheels' ? 0.66 : 1.05) * (showroomAspect < 1 ? 1.45 : 1) * this.showroomZoom;
      // Aim beside the vehicle so it sits clear of the side panel on wide screens.
      const shift = this.showroomPanelOpen && showroomAspect >= 1.2 ? r * 0.14 : 0;
      desiredPos.set(
        rootPos.x + hForward.x * rigCenterShiftM + Math.sin(this.orbitYaw) * r,
        rootPos.y + (view === 'top' ? r * 0.95 : view === 'wheels' ? 0.9 : bundle.trailerRig ? 2.9 : 2.1),
        rootPos.z + hForward.z * rigCenterShiftM + Math.cos(this.orbitYaw) * r,
      );
      desiredLook.set(
        rootPos.x + hForward.x * rigCenterShiftM - Math.cos(this.orbitYaw) * shift,
        rootPos.y + (view === 'wheels' ? 0.35 : showroomAspect < 1 ? -0.4 : 0.3),
        rootPos.z + hForward.z * rigCenterShiftM + Math.sin(this.orbitYaw) * shift,
      );
      // The hall stands on the vehicle's own floor, so the camera is built in that frame: no tilted horizon.
      const up = Vector3.TransformNormal(Vector3.Up(), root.getWorldMatrix()).normalize();
      const tilt = Quaternion.FromUnitVectorsToRef(Vector3.Up(), up, new Quaternion());
      desiredPos.subtractInPlace(rootPos).applyRotationQuaternionInPlace(tilt).addInPlace(rootPos);
      desiredLook.subtractInPlace(rootPos).applyRotationQuaternionInPlace(tilt).addInPlace(rootPos);
      this.camera.upVector.copyFrom(up);
      targetFov = 0.64;
      posRate = 8;
      lookRate = 10;
      shakeModeAmp = 0;
    } else if (this.inMenu) {
      // Dedicated 3/4 Hero Main Menu Camera (§25.5): front-right 3/4 angle
      // framing the entire vehicle right-of-center clear of the left menu rail
      // with full bumper margin inside 16:9 desktop viewports.
      if (!snap) this.menuCameraPhase += safeDt * 0.28;
      // Slow cinematic arc from the three-quarter view towards the flank and back.
      const arc = Math.sin(this.menuCameraPhase * 0.3) * 0.32;
      if (!snap) this.menuIntro = Math.min(1, this.menuIntro + safeDt / 6);
      // Opening shot: start high and wide, then settle on the hero framing.
      const introLeft = this.saveGame.accessibility.reducedCameraShake ? 0 : (1 - this.menuIntro) ** 3;
      const viewAspect =
        this.canvas.clientHeight > 0 ? this.canvas.clientWidth / this.canvas.clientHeight : 1.6;
      const portrait = viewAspect < 1;
      const frontDist = Math.max(7.8, Math.min(13.2, framedLengthM * 1.03));
      const sideDist = Math.max(5.8, Math.min(10.0, framedLengthM * 0.77));
      const radius = Math.hypot(frontDist, sideDist) * (portrait ? 1.2 : 1) * (1 + introLeft * 0.9);
      const angle = Math.atan2(sideDist, frontDist) + arc;
      const heroHeight = bundle.category === 'bus' ? 2.8 : 2.45;
      // Aim at the middle of truck plus trailer, not at the cab, so neither end is cut off.
      desiredPos.copyFrom(rootPos)
        .addInPlace(hForward.scaleToRef(rigCenterShiftM + Math.cos(angle) * radius, this.camTmpD))
        .addInPlace(hRight.scaleToRef(Math.sin(angle) * radius, this.camTmpD));
      desiredPos.y = rootPos.y + heroHeight + introLeft * 5;

      const originOffset = this.originManager.getOriginOffset();
      const heroGroundY =
        this.heightField.sampleGroundHeight(
          desiredPos.x + originOffset.x,
          desiredPos.z + originOffset.z,
        ) - originOffset.y;
      desiredPos.y = Math.max(desiredPos.y, heroGroundY + 1.35);

      const centerX = rootPos.x + hForward.x * rigCenterShiftM;
      const centerZ = rootPos.z + hForward.z * rigCenterShiftM;
      const toVehX = centerX - desiredPos.x;
      const toVehZ = centerZ - desiredPos.z;
      const toVehLen = Math.max(1e-4, Math.hypot(toVehX, toVehZ));
      const screenLeftX = -toVehZ / toVehLen;
      const screenLeftZ = toVehX / toVehLen;
      const rightFrameOffsetM = toVehLen * (viewAspect >= 1.9 ? 0.26 : viewAspect >= 1.2 ? 0.18 : 0.02);

      desiredLook.set(
        centerX + screenLeftX * rightFrameOffsetM,
        // Portrait: aim below the rig so it sits in the clear band above the menu.
        rootPos.y + (bundle.category === 'bus' ? 1.55 : 1.35) - (portrait ? toVehLen * 0.34 : 0),
        centerZ + screenLeftZ * rightFrameOffsetM,
      );
      // Field of view is vertical, so portrait screens need a wider one to hold the whole rig.
      targetFov = portrait ? 1.15 : 0.78;
      posRate = 7;
      lookRate = 9;
      shakeModeAmp = 0;
    } else if (this.cameraMode === 'orbit') {
      // Vehicle-relative scout camera: drag all the way round; turns by itself only when parked.
      if (!this.camDragging && !this.paused) {
        this.camUserIdleTimerS += safeDt;
        this.camUserYawOffset = stepOrbitSpin(this.camUserYawOffset, safeDt, {
          speedKmh,
          idleS: this.camUserIdleTimerS,
          reducedMotion: this.saveGame.accessibility.reducedCameraShake,
        });
      }
      const valleySign = cliffSide === 'left' ? 1 : -1;
      const relYaw = heading + Math.PI + valleySign * 0.56 + this.camUserYawOffset;
      const r = Math.max(8.4, Math.min(15.2, framedLengthM * 1.04)) * this.camUserZoom;
      const elev = (specHeightM + (bundle.trailerRig ? 1.85 : 1.95) + this.camUserPitchOffset * 4.0) * this.camUserZoom;
      desiredPos.set(
        rootPos.x + hForward.x * (rigCenterShiftM * 0.55) + Math.sin(relYaw) * r,
        rootPos.y + elev,
        rootPos.z + hForward.z * (rigCenterShiftM * 0.55) + Math.cos(relYaw) * r,
      );
      this.clampAboveTerrain(desiredPos, rootPos, 1.2);
      desiredLook.copyFrom(rootPos).addInPlace(hForward.scaleToRef(bundle.trailerRig ? rigCenterShiftM + 0.4 : 1.8, this.camTmpD));
      desiredLook.y = rootPos.y + specHeightM * 0.44;
      targetFov = 0.84;
      posRate = 7.5;
      lookRate = 10.0;
      shakeModeAmp = 0.3;
    } else if (this.cameraMode === 'chase') {
      // Centered, roof-clearing chase cam tuned to SnowRunner/ETS2 framing across
      // buses, trucks, and loaded tractor+trolley combinations.
      const backBase =
        Math.max(
          6.8,
          Math.min(18.2, framedLengthM * (bundle.trailerRig ? 1.20 : 1.08) + (bundle.trailerRig ? 2.2 : 1.4)),
        ) * this.camUserZoom;
      const back = backBase + speedFactor * 1.3;
      const height =
        (Math.max(specHeightM + 0.52, bundle.category === 'tractor' ? 4.15 : specHeightM + 0.52) +
          speedFactor * 0.24 +
          this.camUserPitchOffset * 3.0) *
        this.camUserZoom;
      const yawFade = 1 - Math.min(1, Math.abs(this.camUserYawOffset) * 2);
      const lateralPeek = Math.max(-0.42, Math.min(0.42, -this.camYawRateSmoothed * 0.55)) * yawFade;
      const orbitYaw = heading + Math.PI + this.camUserYawOffset;
      desiredPos.set(
        rootPos.x + Math.sin(orbitYaw) * back + hForward.x * (rigCenterShiftM * 0.55) + hRight.x * lateralPeek,
        rootPos.y + height,
        rootPos.z + Math.cos(orbitYaw) * back + hForward.z * (rigCenterShiftM * 0.55) + hRight.z * lateralPeek,
      );
      this.clampAboveTerrain(desiredPos, rootPos, 1.2);
      const lookAheadM =
        forwardSpeedMs < -1
          ? -3.4
          : (bundle.trailerRig ? 1.4 + rigCenterShiftM * 0.3 : 6.0) + speedFactor * 3.2;
      desiredLook.copyFrom(rootPos)
        .addInPlace(hForward.scaleToRef(lookAheadM, this.camTmpD))
        .addInPlace(hRight.scaleToRef(turnLookM * yawFade, this.camTmpD));
      desiredLook.y = rootPos.y + specHeightM * (bundle.trailerRig ? 0.44 : 0.54) + forward.y * 3.2;
      targetFov = 0.84 + speedFactor * 0.10;
      posRate = 7.2 + speedFactor * 1.8;
      lookRate = 10.5 + speedFactor * 2.0;
      shakeModeAmp = 1;
    } else if (this.cameraMode === 'wheel') {
      // Dynamic SnowRunner-style cliff-side front-fender rock-crawl cam: pulled back
      // & out so the tire never clips 45% of the screen or hides the cliff road edge.
      const sideSign = cliffSide === 'left' ? -1 : cliffSide === 'right' ? 1 : (driveHand === 'LHD' ? -1 : 1);
      const frontAxle = spec?.axles[0];
      const frontZ = frontAxle?.zOffsetM ?? specLengthM * 0.34;
      const wheelR = frontAxle?.wheelRadiusM ?? 0.52;
      desiredPos.copyFrom(rootPos)
        .addInPlace(right.scaleToRef(sideSign * (specWidthM * 0.5 + 1.16), this.camTmpD))
        .addInPlace(up.scaleToRef(Math.max(0.92, wheelR * 1.72), this.camTmpG))
        .addInPlace(forward.scaleToRef(frontZ - 2.25, this.camTmpD));
      desiredLook.copyFrom(rootPos)
        .addInPlace(right.scaleToRef(sideSign * (specWidthM * 0.5 - 0.04), this.camTmpD))
        .addInPlace(up.scaleToRef(wheelR * 1.0, this.camTmpG))
        .addInPlace(forward.scaleToRef(frontZ + 9.5, this.camTmpD));
      this.clampAboveTerrain(desiredPos, rootPos, 0.45);
      rigid = true;
      targetFov = 0.90;
      shakeModeAmp = 0.42;
    } else {
      const anchorNode = bundle.cameraAnchors[this.cameraMode];
      const lookNode = bundle.cameraLookTargets[this.cameraMode];
      anchorNode.computeWorldMatrix(true);
      lookNode.computeWorldMatrix(true);
      desiredPos.copyFrom(anchorNode.getAbsolutePosition());
      desiredLook.copyFrom(lookNode.getAbsolutePosition());
      rigid = true;
      if (this.cameraMode === 'cab' || this.cameraMode === 'passenger') {
        const headYaw = -this.camUserYawOffset;
        const headPitch = -this.camUserPitchOffset;
        if (this.cameraMode === 'cab') {
          // Subtle lateral load head sway + SnowRunner door-window cliff-lean.
          const latAccel = this.camYawRateSmoothed * Math.abs(forwardSpeedMs);
          desiredPos.addInPlace(right.scaleToRef(Math.max(-0.06, Math.min(0.06, -latAccel * 0.008)), this.camTmpD));
          const driverSide = driveHand === 'RHD' ? 1 : -1;
          const outwardYaw = headYaw * driverSide;
          if (outwardYaw > 0.45) {
            const lean = Math.min(0.22, (outwardYaw - 0.45) * 0.24);
            desiredPos.addInPlace(right.scaleToRef(driverSide * lean, this.camTmpD));
            desiredPos.addInPlace(up.scaleToRef(0.03 * (lean / 0.22), this.camTmpD));
          }
          // Natural SnowRunner/ETS2 cockpit FOV (~56.2° vert = ~87° horiz at 16:9):
          // shows sky/peaks, road ahead, hood, wing mirror, 6-dial cluster & steering wheel.
          targetFov = (0.98 + speedFactor * 0.03) * Math.max(0.82, Math.min(1.18, this.camUserZoom));
          shakeModeAmp = 0.45;
        } else {
          targetFov = 0.95 * Math.max(0.82, Math.min(1.18, this.camUserZoom));
          shakeModeAmp = 0.35;
        }
        // Slope horizon stabilization + ETS2 steering apex glance + free head-look.
        const lx = desiredLook.x - desiredPos.x;
        const ly = desiredLook.y - desiredPos.y;
        const lz = desiredLook.z - desiredPos.z;
        const localFwd = lx * forward.x + ly * forward.y + lz * forward.z;
        const localRightBase = lx * right.x + ly * right.y + lz * right.z;
        const gradeComp = Math.max(-1.2, Math.min(1.4, -forward.y * 1.8));
        const localUpBase = lx * up.x + ly * up.y + lz * up.z + gradeComp;
        const yawFade = 1 - Math.min(1, Math.abs(headYaw) * 1.8);
        const apexOffset = this.cameraMode === 'cab'
          ? Math.max(-2.1, Math.min(2.1, turnLookM * 0.65 + steerAngleRad * 2.4)) * yawFade
          : turnLookM * 0.4 * yawFade;
        const localRight = localRightBase + apexOffset;
        const cosY = Math.cos(headYaw);
        const sinY = Math.sin(headYaw);
        const cosP = Math.cos(headPitch);
        const sinP = Math.sin(headPitch);
        const pFwd = localFwd * cosP - localUpBase * sinP;
        const pUp = localFwd * sinP + localUpBase * cosP;
        const rFwd = pFwd * cosY - localRight * sinY;
        const rRight = pFwd * sinY + localRight * cosY;
        desiredLook.set(
          desiredPos.x + forward.x * rFwd + right.x * rRight + up.x * pUp,
          desiredPos.y + forward.y * rFwd + right.y * rRight + up.y * pUp,
          desiredPos.z + forward.z * rFwd + right.z * rRight + up.z * pUp,
        );
      } else {
        // hood
        desiredLook.addInPlace(hRight.scaleToRef(turnLookM * 0.85, this.camTmpD));
        targetFov = 0.94 + speedFactor * 0.08;
        shakeModeAmp = 0.65;
      }
    }

    // Portrait/narrow viewports get a wider vertical FOV so the vehicle and
    // road edge stay framed (Babylon FOV is vertical by default).
    const aspect = this.canvas.clientHeight > 0 ? this.canvas.clientWidth / this.canvas.clientHeight : 1.6;
    if (aspect < 1.2) targetFov *= 1.12;
    // Portrait: the lower third holds the touch controls, so aim lower to lift the vehicle above them.
    const driving = !this.inMenu && !this.showroomActive && !this.photoMode;
    if (aspect < 1 && driving && this.cameraMode === 'chase') desiredLook.y -= PORTRAIT_LOOK_DROP_M;
    if (snap || !this.camSmoothedReady) {
      this.camFov = targetFov;
    } else {
      this.camFov += (targetFov - this.camFov) * (1 - Math.exp(-3.5 * safeDt));
    }
    this.camera.fov = this.camFov;

    if (this.showroomActive) {
      this.workshop ??= new GarageWorkshop(this.camera.getScene());
      this.workshop.show(
        bundle.trailerRig ? [bundle.chassisRoot, bundle.trailerRig.root] : [bundle.chassisRoot],
        Vector3.Dot(desiredPos.subtract(rootPos), this.camera.upVector),
      );
      this.camera.layerMask = WORKSHOP_LAYER;
    } else if (this.camera.layerMask !== DEFAULT_LAYER) {
      this.workshop?.hide();
      this.camera.upVector.copyFromFloats(0, 1, 0);
      this.camera.layerMask = DEFAULT_LAYER;
    }

    const teleport = Vector3.DistanceSquared(this.camPosSmoothed, desiredPos) > 900;
    if (snap || !this.camSmoothedReady || rigid || teleport) {
      this.cameraSmoother.snap(desiredPos, desiredLook);
      this.camPosSmoothed.copyFrom(desiredPos);
      this.camLookSmoothed.copyFrom(desiredLook);
      this.camSmoothedReady = true;
    } else {
      this.cameraSmoother.setStiffness(posRate, lookRate);
      this.cameraSmoother.update(desiredPos, desiredLook, safeDt, this.camPosSmoothed, this.camLookSmoothed);
    }

    // Subtle surface/speed shake + decaying collision thump.
    this.camShakeTime += safeDt * (0.7 + speedFactor * 0.9);
    this.camImpactShake *= Math.exp(-6 * safeDt);
    const surface = this.vehiclePhysics?.lastRoadSample?.surface ?? 'gravel';
    const shakeAmp = computeCameraShakeM({
      surface,
      hazardRumble: this.lastHazardRumble,
      speedKmh,
      impact: this.camImpactShake,
      modeScale: shakeModeAmp,
      reduced: this.saveGame.accessibility.reducedCameraShake,
    });
    const t = this.camShakeTime;
    const shakeY = (Math.sin(t * 23.7) + 0.6 * Math.sin(t * 37.1 + 1.7)) * shakeAmp * 0.55;
    const shakeX = (Math.sin(t * 19.3 + 0.6) + 0.5 * Math.sin(t * 29.7)) * shakeAmp * 0.4;

    this.camera.position.copyFrom(this.camPosSmoothed);
    this.camera.position.y += shakeY;
    this.camera.position.addInPlace(hRight.scaleToRef(shakeX, this.camTmpD));
    const lookWithShake = desiredLook.copyFrom(this.camLookSmoothed);
    lookWithShake.y += shakeY * 0.5;
    this.camera.setTarget(lookWithShake);
  }

  /**
   * Whether a mesh is worth a shadow-map draw in every cascade. Excludes
   * tiny/interior/glass/emissive parts whose shadows are invisible (tread
   * lugs alone were ~144 casters on the player truck) and transparent
   * materials. Honours metadata.castShadow === false from world builders.
   */
  private isShadowCasterCandidate(mesh: AbstractMesh): boolean {
    if (mesh.isDisposed() || !mesh.isVisible || !mesh.isEnabled()) return false;
    if ((mesh.metadata as { castShadow?: boolean } | null)?.castShadow === false) return false;
    if (!mesh.material || mesh.getTotalVertices() === 0) return false;
    const alpha = (mesh.material as { alpha?: number }).alpha;
    if (typeof alpha === 'number' && alpha < 0.99) return false;
    if (SHADOW_CASTER_EXCLUDE_NAME.test(mesh.name)) return false;
    // Sub-18 cm parts (bolts, handles, needles) cannot read in a 2048px
    // cascade spanning ~100 m; thin-instance prop sets are exempt (their
    // bounding sphere covers the whole chunk scatter).
    const thinCount = (mesh as { thinInstanceCount?: number }).thinInstanceCount ?? 0;
    if (thinCount === 0 && mesh.getBoundingInfo().boundingSphere.radiusWorld < 0.09) return false;
    return true;
  }

  /**
   * Throttled (2 Hz) registry: registers distance-gated, budget-capped
   * world/AI/prop shadow casters (vegetation, boulders, roadside masonry,
   * AI vehicles/pedestrians/wildlife, generic props) and freezes static
   * chunk meshes' world matrices. Player casters are handled at spawn.
   */
  /**
   * Phone-tier draw-call culling (1 Hz): the player truck alone was ~199
   * active meshes and AI/ped/wildlife ~248 at an iPhone viewport. Hide
   * cab interior outside cab/passenger cameras, sub-32 cm player detail,
   * and AI/ped/wildlife detail or anything beyond 150 m. Desktop untouched.
   */
  private applyPhoneDetailCulling(playerPos: Vector3): void {
    const scene = this.engineManager?.scene;
    if (!scene) return;
    const showInterior = this.cameraMode === 'cab' || this.cameraMode === 'passenger';
    for (const mesh of scene.meshes) {
      if (mesh.isDisposed()) continue;
      if (this.playerMeshSet.has(mesh)) {
        if (this.playerInteriorMeshes.has(mesh)) {
          mesh.setEnabled(showInterior);
          continue;
        }
        const d = mesh.getBoundingInfo().boundingSphere.radiusWorld * 2;
        if (d < 0.32 && !/wheel|mirror|steer|light|lamp/i.test(mesh.name)) mesh.setEnabled(false);
        continue;
      }
      if (/^(ai|ped|wild)[-_]/i.test(mesh.name)) {
        const sphere = mesh.getBoundingInfo().boundingSphere;
        const dist = Vector3.Distance(sphere.centerWorld, playerPos) - sphere.radiusWorld;
        const d = sphere.radiusWorld * 2;
        mesh.setEnabled(dist <= 150 && d >= 0.4);
      }
    }
  }

  private updateShadowAndStaticRegistry(dtS: number): void {
    if (!this.engineManager || !this.presetManager || !this.skySystem) return;
    this.shadowRegistryTimerS -= dtS;
    if (this.shadowRegistryTimerS > 0) return;
    this.shadowRegistryTimerS = 1.0;

    const { scene } = this.engineManager;
    const profile = this.presetManager.getProfile();
    const preset = this.presetManager.getActivePreset();
    const playerPos = this.vehicleBundle?.chassisRoot.getAbsolutePosition() ?? this.camera?.position;
    const wantCasters = profile.shadowsEnabled && profile.shadowCasterBudget > 0 && !!playerPos;
    const includeSmallProps = preset === 'Ultra' || preset === 'Cinematic';

    if (this.mobileTier.isMobile && playerPos) this.applyPhoneDetailCulling(playerPos);

    const candidates: Array<{ mesh: AbstractMesh; score: number }> = [];
    for (const mesh of scene.meshes) {
      // Freeze static chunk content (terrain, thin-instance props, fords,
      // hero-route detail): parented to a chunk root or chunk-named, and
      // never animated locally. Rebase refresh is in refreshFrozenStaticMeshes.
      if (
        !mesh.isWorldMatrixFrozen &&
        !this.playerMeshSet.has(mesh) &&
        (mesh.name.startsWith('chunk_') || mesh.parent?.name.startsWith('chunk_'))
      ) {
        const m = mesh.computeWorldMatrix(true);
        mesh.getBoundingInfo?.()?.update?.(m);
        mesh.freezeWorldMatrix();
        this.frozenStaticMeshes.add(mesh);
      }

      if (!wantCasters || this.playerMeshSet.has(mesh)) continue;
      const forced = (mesh.metadata as { castShadow?: boolean } | null)?.castShadow === true;
      if (!forced) {
        if (TERRAIN_CHUNK_NAME.test(mesh.name)) continue;
        if (!includeSmallProps && SMALL_PROP_NAME.test(mesh.name)) continue;
        if (!this.isShadowCasterCandidate(mesh)) continue;
        // Generic props only: cap size so backdrop/sky-scale meshes and
        // terrain LODs never enter the shadow map.
        const thinCount = (mesh as { thinInstanceCount?: number }).thinInstanceCount ?? 0;
        const diameter = mesh.getBoundingInfo().boundingSphere.radiusWorld * 2;
        if (thinCount === 0 && (diameter < 0.3 || diameter > 70)) continue;
      } else if (!mesh.isVisible || mesh.isDisposed()) {
        continue;
      }
      const sphere = mesh.getBoundingInfo().boundingSphere;
      const dist = Vector3.Distance(sphere.centerWorld, playerPos!) - sphere.radiusWorld;
      if (dist > profile.shadowMaxDistanceM) continue;
      candidates.push({ mesh, score: dist });
    }

    candidates.sort((a, b) => a.score - b.score);
    const desired = new Set<AbstractMesh>();
    const casterBudget = Math.min(profile.shadowCasterBudget, this.mobileTier.shadowCasterCap);
    for (let i = 0; i < Math.min(candidates.length, casterBudget); i++) {
      desired.add(candidates[i].mesh);
    }
    for (const mesh of [...this.worldShadowCasters]) {
      if (!desired.has(mesh)) {
        this.skySystem.removeShadowCaster(mesh);
        this.worldShadowCasters.delete(mesh);
      }
    }
    for (const mesh of desired) {
      if (!this.worldShadowCasters.has(mesh)) {
        this.skySystem.addShadowCaster(mesh, false);
        this.worldShadowCasters.add(mesh);
      }
    }
    for (const mesh of [...this.frozenStaticMeshes]) {
      if (mesh.isDisposed()) this.frozenStaticMeshes.delete(mesh);
    }
  }

  /**
   * After a floating-origin rebase, chunk roots have shifted but frozen
   * world matrices have not (position mutation does not dirty them).
   * Unfreeze/re-freeze parent-first so children inherit the shifted root.
   */
  private refreshFrozenStaticMeshes(): void {
    if (this.frozenStaticMeshes.size === 0) return;
    const depthOf = (mesh: AbstractMesh): number => {
      let depth = 0;
      let node = mesh.parent;
      while (node) {
        depth++;
        node = node.parent;
      }
      return depth;
    };
    const meshes = [...this.frozenStaticMeshes]
      .filter((m) => !m.isDisposed())
      .sort((a, b) => depthOf(a) - depthOf(b));
    for (const mesh of meshes) mesh.unfreezeWorldMatrix();
    for (const mesh of meshes) {
      const worldMat = mesh.computeWorldMatrix(true);
      mesh.getBoundingInfo?.()?.update?.(worldMat);
    }
    for (const mesh of meshes) mesh.freezeWorldMatrix();
  }

  private buildDebugSnapshot(): DeadlyRoadsDebugSnapshot {
    const perf: PerformanceTelemetry = this.perfGovernor
      ? this.perfGovernor.getTelemetry()
      : {
          rendererBackend: 'webgl2',
          fps: 0,
          frameMs: 0,
          framePacing: null,
          physicsStepMs: 0,
          drawCalls: 0,
          activeVertices: 0,
          activeChunks: 0,
          dpr: 1,
          hardwareScaling: 1,
          jsHeapUsedMb: null,
        };

    perf.frameGeneration = this.frameGen.getTelemetry();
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
    const spec = getVehicleSpecById(
      this.spawnedVehicleId || this.saveGame.selectedVehicleId,
    );
    const activeMission = this.missionManager
      ? this.missionManager.getActiveSpec()
      : MISSIONS_CATALOG[0];
    const nextStopName = this.missionManager ? this.missionManager.getNextStopName() : 'Summit';
    const nextStopDistanceM = this.missionManager
      ? this.missionManager.getDistanceToNextStopM(snap.playerPose.worldPos)
      : 0;
    const roadSample = this.vehiclePhysics?.lastRoadSample;
    const gradientPct = roadSample ? Math.round(roadSample.tangent.y * 1000) / 10 : 0;

    const gp = this.pollGamepad();
    const activeFeedback =
      this.actionFeedback && Date.now() < this.actionFeedback.expiresAtMs
        ? {
            id: this.actionFeedback.id,
            message: this.actionFeedback.message,
            severity: this.actionFeedback.severity,
          }
        : null;
    if (!activeFeedback) this.actionFeedback = null;

    this.onUiState({
      initialized: this.initialized,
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
      vehicleLoading: this.vehicleLoading,
      vehicleLoadError: this.vehicleLoadError,
      spawnedVehicleId: this.spawnedVehicleId || this.saveGame.selectedVehicleId,
      previewVehicleId: this.previewVehicleId,
      showroomActive: this.showroomActive,
      photoMode: this.photoMode,
      photoCamera: { ...this.photoCamera },
      gamepadConnected: gp.connected,
      gamepadId: gp.id,
      minimap: this.buildMinimapData(snap),
      activeLevel: this.activeLevel,
      actionFeedback: activeFeedback,
      tacticalStatus: this.lastTacticalStatus,
      activeDisaster: this.lastActiveDisaster,
      recoveryDropDepthM:
        this.recoverySystem.getStatus().immobilized || snap.vehicle.cliffEdgeDistM < 0
          ? Math.max(
              0,
              (this.vehiclePhysics?.lastRoadSample?.worldPos.y ?? snap.playerPose.worldPos.y) -
                snap.playerPose.worldPos.y,
            )
          : 0,
    });
  }

  private pollGamepad(): { connected: boolean; id: string | null } {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return { connected: false, id: null };
    }
    const pad = [...navigator.getGamepads()].find((g) => g && g.connected);
    return pad
      ? { connected: true, id: pad.id }
      : { connected: false, id: null };
  }

  private buildMinimapData(snap: DeadlyRoadsDebugSnapshot): MinimapData {
    if (!this.routePointsCache && this.roadGraph) {
      const graph = this.roadGraph.getGraph();
      const points: MinimapData['routePoints'] = [];
      for (const segment of graph.segments) {
        if (segment.isAlternateRoute) continue;
        for (let i = 0; i <= 8; i++) {
          const sample = this.roadGraph.sampleSegment(segment.id, i / 8);
          points.push({ x: sample.worldPos.x, z: sample.worldPos.z });
        }
      }
      this.routePointsCache = points;
      this.routeNodesCache = graph.nodes.map((n) => ({
        id: n.id,
        name: n.name,
        x: n.position.x,
        z: n.position.z,
        kind: n.kind,
      }));
    }
    let nextStopPos: MinimapData['nextStopPos'] = null;
    if (this.missionManager && this.roadGraph) {
      const stopName = this.missionManager.getNextStopName();
      const node = this.roadGraph
        .getGraph()
        .nodes.find((n) => n.name === stopName);
      if (node) nextStopPos = { x: node.position.x, z: node.position.z };
    }
    const q = snap.playerPose.rotationQuat;
    const headingRad = Math.atan2(
      2 * (q.w * q.y + q.x * q.z),
      1 - 2 * (q.y * q.y + q.x * q.x),
    );
    return {
      routePoints: this.routePointsCache ?? [],
      nodes: this.routeNodesCache ?? [],
      nextStopPos,
      vehicleHeadingRad: headingRad,
    };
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
      triggerDisasterForTest: (kind) => this.triggerMountainDisaster(kind),
      setVehicleInputOverride: (input) => {
        this.inputOverride = input;
      },
      setLoadForTest: (cargoKg, passengers) => {
        this.vehiclePhysics?.setPayload(cargoKg, passengers);
        return this.vehiclePhysics?.recomputeMassAndCG().mass ?? 0;
      },
      placeVehicleForTest: (segmentId, sNorm, lateralOffsetM = 0, reversed = false) => {
        if (!this.vehiclePhysics) return;
        const road = this.roadGraph.sampleSegment(segmentId, sNorm);
        const flip = (v: typeof road.tangent) => ({ x: -v.x, y: -v.y, z: -v.z });
        const sample = reversed ? { ...road, tangent: flip(road.tangent), right: flip(road.right) } : road;
        this.originManager.checkAndRebase(
          this.originManager.worldToLocal(sample.worldPos),
        );
        this.chunkStreamer.preloadAround(sample.worldPos);
        this.vehiclePhysics.placeAlongRoadSample(
          sample,
          this.originManager.getOriginOffset(),
          lateralOffsetM,
        );
        this.recoverySystem.resetStatus();
        this.camSmoothedReady = false;
        this.updateCamera(0.016, true);
        if (this.snowfallSystem && shouldEnableSnowfall(this.activeLevel) && this.camera) {
          this.snowfallSystem.update(
            0.016,
            { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
            Math.max(0.55, this.activeLevel.precipitationIntensity),
            { x: 0.9, y: 0, z: -0.45 },
            this.saveGame.selectedPreset,
          );
        }
        this.emitUiState();
      },
      getRenderStats: () => {
        const scene = this.engineManager?.scene;
        if (!scene) return { totalMeshes: 0, activeMeshes: 0, byPrefix: {} };
        const active = scene.getActiveMeshes();
        const byPrefix: Record<string, number> = {};
        for (let i = 0; i < active.length; i++) {
          const name = active.data[i].name;
          const prefix = name.split(/[_\-0-9]/)[0] || name;
          byPrefix[prefix] = (byPrefix[prefix] ?? 0) + 1;
        }
        return { totalMeshes: scene.meshes.length, activeMeshes: active.length, byPrefix };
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

  public getRoadGraph(): RoadGraphSpec | null {
    return this.roadGraph ? this.roadGraph.getGraph() : null;
  }

  public getRockfalls(): readonly RockfallRuntimeState[] {
    return this.weatherSystem ? this.weatherSystem.getRockfallStates() : [];
  }

  public async unlockAudio(): Promise<void> {
    await this.audio.unlock();
  }

  /** Night/whiteout levels spawn with headlights on (player can toggle). */
  private applyLevelHeadlights(): void {
    if (!this.activeLevel.headlightsOnSpawn) return;
    if (this.vehiclePhysics && !this.vehiclePhysics.getTelemetry().headlights) {
      this.triggerDiscreteAction('toggle_headlights');
    }
  }

  private pushActionFeedback(
    message: string,
    severity: 'info' | 'warn' = 'warn',
    durationMs = 2800,
  ): void {
    this.actionFeedback = {
      id: ++this.actionFeedbackSeq,
      message,
      severity,
      expiresAtMs: Date.now() + durationMs,
    };
    this.emitUiState();
  }

  private syncInputContext(): void {
    const ctx: InputContext =
      this.modalOpenOverride || this.showroomActive || this.photoMode
        ? 'modal'
        : this.inMenu || this.paused
          ? 'menu'
          : 'driving';
    this.inputManager.setInputContext(ctx);
  }

  private filterAndHandleActions(actions: readonly DiscreteInputAction[]): DiscreteInputAction[] {
    if (actions.length === 0) return [];
    const allowed: DiscreteInputAction[] = [];
    const spec = this.vehiclePhysics?.spec ?? null;
    const tel = this.vehiclePhysics?.getTelemetry() ?? null;
    const maxGear = spec?.forwardGearRatios.length ?? 6;
    let simulatedGear = tel?.gear ?? 1;

    for (const action of actions) {
      if (action === 'cycle_camera') {
        this.cycleCameraMode();
        continue;
      }
      if (action === 'toggle_pause') {
        this.openMenu();
        continue;
      }
      if (action === 'toggle_doors') {
        if (!spec || spec.category !== 'bus') {
          this.pushActionFeedback('Passenger doors are only fitted on buses', 'info');
          continue;
        }
        if (tel && Math.abs(tel.speedKmh) >= 0.5) {
          this.pushActionFeedback('Stop vehicle before operating bus doors', 'warn');
          continue;
        }
      } else if (action === 'toggle_awd') {
        if (spec && spec.drivetrain === '4x2') {
          this.pushActionFeedback('4x2 drivetrain — AWD not fitted', 'info');
          continue;
        }
      } else if (action === 'gear_down') {
        if (tel && simulatedGear === 0 && tel.speedKmh > 5) {
          this.pushActionFeedback('Slow below 5 km/h before shifting to Reverse', 'warn');
          continue;
        }
        if (simulatedGear > 1) simulatedGear--;
        else if (simulatedGear === 1) simulatedGear = 0;
        else if (simulatedGear === 0) simulatedGear = -1;
      } else if (action === 'gear_up') {
        if (simulatedGear === -1) simulatedGear = 0;
        else if (simulatedGear < maxGear) simulatedGear++;
      }
      allowed.push(action);
    }
    return allowed;
  }

  public setHudNavigation(on: boolean): void {
    this.inputManager.setHudNavigation(on);
  }

  public setModalInputLock(locked: boolean): void {
    this.modalOpenOverride = locked;
    this.syncInputContext();
  }

  public setBrakePriority(enabled: boolean): void {
    this.inputManager.setBrakePriority(enabled);
  }

  public recenterTilt(): void {
    this.inputManager.recenterTilt();
    this.pushActionFeedback('Tilt steering center calibrated', 'info');
  }

  public clearInputs(): void {
    this.inputManager.clearAllInputs();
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
    this.recoverySystem.resetStatus();
    if (mission.weatherOverride) {
      this.weatherSystem.setWeather(mission.weatherOverride);
    }
    if (mission.timeOfDayOverride !== null) {
      this.weatherSystem.setTimeOfDay(mission.timeOfDayOverride);
    }

    this.inMenu = false;
    // Keep physics paused while async GLB spawn & chunk preload complete so the
    // vehicle never falls through void or slams into depot walls on frame 0.
    this.paused = true;
    this.camSmoothedReady = false;
    this.frameGen.resetHistory();
    this.updateCamera(0.016, true);
    this.syncInputContext();
    this.emitUiState();
    this.showLoadNotice();
    void this.spawnPlayerVehicle(nextSpec.id, 'start').then(() => {
      if (this.disposed) return;
      this.applyLevelHeadlights();
      if (!this.inMenu && !this.showroomActive) {
        this.paused = false;
        this.audio.triggerEngineStart();
      }
      this.poseSmoother.reset();
      this.cameraSmoother.reset();
      this.camSmoothedReady = false;
      this.updateCamera(0.016, true);
      this.emitUiState();
    });
    return;
  }

  private syncVehicleVisualMode(): void {
    const forceExterior = this.showroomActive || this.inMenu || this.photoMode;
    this.vehicleBundle?.setCameraMode(forceExterior ? 'chase' : this.cameraMode);
  }

  /** Shown on the first drive because the HUD, not the menu, renders notices. */
  private showLoadNotice(): void {
    if (!this.saveManager.loadNotice) return;
    this.pushActionFeedback(this.saveManager.loadNotice, 'warn', 10_000);
    this.saveManager.loadNotice = null;
  }

  public continueJourney(): void {
    void this.unlockAudio();
    this.applyLevelHeadlights();
    this.inMenu = false;
    this.paused = false;
    this.syncVehicleVisualMode();
    this.audio.setPerspective(this.cameraMode);
    this.audio.triggerEngineStart();
    this.camSmoothedReady = false;
    this.frameGen.resetHistory();
    this.updateCamera(0.016, true);
    this.syncInputContext();
    this.emitUiState();
    this.showLoadNotice();
  }

  public openMenu(): void {
    this.inMenu = true;
    this.paused = true;
    this.syncVehicleVisualMode();
    this.camSmoothedReady = false;
    this.frameGen.resetHistory();
    this.updateCamera(0.016, true);
    this.syncInputContext();
    this.emitUiState();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.frameGen.resetHistory();
    this.syncInputContext();
    this.emitUiState();
  }

  public triggerDiscreteAction(action: DiscreteInputAction): void {
    if (action === 'cycle_camera') {
      this.cycleCameraMode();
      return;
    }
    this.inputManager.triggerAction(action);
  }

  public toggleQuickWinch(): void {
    if (!this.drivingFun) return;
    const engaged = this.drivingFun.toggleWinch();
    if (engaged) {
      this.pushActionFeedback('Quick-Winch engaged — pulling toward anchor', 'info', 1800);
    }
    this.emitUiState();
  }

  public setTouchInput(partial: Partial<TouchInputState>): void {
    this.inputManager.setTouchInput(partial);
  }

  public setCameraMode(mode: CameraMode): void {
    if (mode === 'passenger' && this.vehicleBundle?.category !== 'bus') {
      this.pushActionFeedback('Passenger cam is bus-only', 'info', 1600);
      return;
    }
    this.cameraMode = mode;
    this.resetCameraUserOffsets();
    this.vehicleBundle?.setCameraMode(this.cameraMode);
    this.audio.setPerspective(this.cameraMode);
    this.camSmoothedReady = false;
    this.frameGen.resetHistory();
    this.updateCamera(0.016, true);
    const labelMap: Record<CameraMode, string> = {
      chase: 'Camera 1: Chase',
      cab: 'Camera 2: Cab',
      hood: 'Camera 3: Hood',
      orbit: 'Camera 4: Orbit Scout',
      wheel: 'Camera 5: Wheel Crawl',
      passenger: 'Camera 6: Passenger',
    };
    this.pushActionFeedback(labelMap[mode], 'info', 1400);
    this.emitUiState();
  }

  public cycleCameraMode(): void {
    const modes: readonly CameraMode[] = this.vehicleBundle?.category === 'bus'
      ? [...CAMERA_ORDER, 'wheel', 'passenger'] : [...CAMERA_ORDER, 'wheel'];
    const next = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
    this.setCameraMode(next);
  }

  public selectVehicle(vehicleId: string): void {
    this.saveGame.selectedVehicleId = vehicleId;
    this.previewVehicleId = null;
    if (this.spawnedVehicleId !== vehicleId) {
      void this.spawnPlayerVehicle(vehicleId, 'current');
    }
    this.saveInBackground();
    this.emitUiState();
  }

  setShowroomView(view: keyof typeof SHOWROOM_YAW | 'turntable', panelOpen: boolean): void {
    this.showroomView = view;
    this.showroomPanelOpen = panelOpen;
  }

  zoomShowroom(factor: number): void {
    this.showroomZoom = Math.min(1.5, Math.max(0.55, this.showroomZoom * factor));
  }

  rotateShowroom(dxPx: number): void {
    this.showroomView = 'free';
    this.orbitYaw += dxPx * 0.008;
  }

  /**
   * Garage showroom preview: spawn the highlighted vehicle in the live
   * scene (turntable camera via setShowroomMode) without changing the
   * saved selection. endPreview() restores the selected vehicle.
   */
  public previewVehicle(vehicleId: string): void {
    if (this.spawnedVehicleId === vehicleId && !this.vehicleLoading) {
      this.previewVehicleId =
        vehicleId === this.saveGame.selectedVehicleId ? null : vehicleId;
      this.emitUiState();
      return;
    }
    this.previewVehicleId =
      vehicleId === this.saveGame.selectedVehicleId ? null : vehicleId;
    void this.spawnPlayerVehicle(vehicleId, 'current');
    this.emitUiState();
  }

  public endPreview(): void {
    if (this.previewVehicleId && this.spawnedVehicleId !== this.saveGame.selectedVehicleId) {
      void this.spawnPlayerVehicle(this.saveGame.selectedVehicleId, 'current');
    }
    this.previewVehicleId = null;
    this.emitUiState();
  }

  public setShowroomMode(active: boolean): void {
    this.showroomActive = active;
    this.showroomZoom = 1;
    this.syncVehicleVisualMode();
    this.frameGen.resetHistory();
    this.camSmoothedReady = false;
    this.syncInputContext();
    this.emitUiState();
  }

  /** Photo mode: pause the sim, free orbit camera, HUD hidden by App. */
  public setPhotoMode(active: boolean): void {
    if (active === this.photoMode) return;
    this.photoMode = active;
    this.syncVehicleVisualMode();
    this.frameGen.resetHistory();
    this.frameGenPresenter?.detach();
    if (active) {
      this.photoWasPaused = this.paused;
      this.paused = true;
      const len = this.vehiclePhysics?.spec.lengthM ?? 8;
      this.photoCamera.distanceM = Math.max(7, Math.min(26, len * 1.7));
    } else {
      this.paused = this.photoWasPaused;
      this.camSmoothedReady = false;
    }
    this.syncInputContext();
    this.emitUiState();
  }

  public setPhotoCamera(patch: Partial<PhotoCameraState>): void {
    this.photoCamera = { ...this.photoCamera, ...patch };
    this.emitUiState();
  }

  /**
   * Capture the current frame as a PNG data URL. preserveDrawingBuffer
   * is off, so render + read back synchronously in the same task.
   */
  public capturePhotoDataUrl(): string | null {
    if (!this.engineManager) return null;
    // Photo capture reads the canvas: render directly, never via the
    // frame-generation target.
    this.frameGenPresenter?.detach();
    this.updateCamera(0.016, true);
    this.engineManager.scene.render();
    return this.canvas.toDataURL('image/png');
  }

  /** Quality quick-switch: cycle Low -> Medium -> High -> Ultra -> Cinematic. */
  public cycleGraphicsPreset(): void {
    const order: GraphicsPreset[] = ['Low', 'Medium', 'High', 'Ultra', 'Cinematic'];
    const idx = order.indexOf(this.saveGame.selectedPreset);
    this.setGraphicsPreset(order[(idx + 1) % order.length]);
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

    if (vehicleId === this.spawnedVehicleId && this.vehicleAnim && this.vehiclePhysics) {
      this.vehicleAnim.applyCustomization(next.paintHex, next.accentHex, next.driveHand);
      this.vehiclePhysics.setDriveHand(next.driveHand);
      const fitted = resolveVehicle(spec, next.installedUpgrades);
      this.vehiclePhysics.refit(fitted.spec, fitted.modifiers);
      const fleetMeta = getFleetVehicleById(vehicleId);
      this.audio.setVehicle(
        spec,
        fleetMeta?.archetype ?? null,
        next.installedUpgrades.includes('turbo_tune'),
      );
    }
    this.saveInBackground();
    this.emitUiState();
  }

  public repairComponent(vehicleId: string, componentId: DamageComponentId): void {
    const health =
      this.saveGame.vehicleHealth[vehicleId] ?? createDefaultVehicleDamageState(115);
    const cost = componentRepairCost(
      health.components[componentId] ?? 1,
      ECONOMY_CONFIG.repairCostPerPct,
    );
    if (cost === 0 || this.saveGame.credits < cost) return;

    this.saveGame.credits -= cost;
    if (vehicleId === this.spawnedVehicleId && this.vehiclePhysics) {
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
    this.saveInBackground();
    this.emitUiState();
  }

  public repairAll(vehicleId: string): void {
    const health =
      this.saveGame.vehicleHealth[vehicleId] ?? createDefaultVehicleDamageState(115);
    const cost = computeRepairCosts(
      getVehicleSpecById(vehicleId),
      health,
      this.saveGame.vehicleSimulation === 'realistic',
      ECONOMY_CONFIG.repairCostPerPct,
    ).total;
    if (cost <= 0 || this.saveGame.credits < cost) return;

    this.saveGame.credits -= cost;
    if (vehicleId === this.spawnedVehicleId && this.vehiclePhysics) {
      this.vehiclePhysics.damageSystem.repairAll();
      this.vehicleDeform?.resetDeformation();
      this.vehiclePhysics.setImmobilized(false);
      this.saveGame.vehicleHealth[vehicleId] = this.vehiclePhysics.damageSystem.getState();
    } else {
      const spec = getVehicleSpecById(vehicleId);
      this.saveGame.vehicleHealth[vehicleId] = createDefaultVehicleDamageState(spec.airTankCapacityPsi);
    }
    this.recoverySystem.resetStatus();
    this.saveInBackground();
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
    if (vehicleId === this.spawnedVehicleId && this.vehiclePhysics) {
      this.vehiclePhysics.setFuelPct(100);
    }
    this.saveInBackground();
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

  /** Buys, fits, removes or sells a garage part, and puts the result on the vehicle being driven. */
  public async runUpgradeAction(action: UpgradeAction): Promise<UpgradeOutcome> {
    this.partsWorkshop ??= new UpgradeWorkshop({
      save: () => this.saveGame,
      specOf: getVehicleSpecById,
      persist: () => this.persistSaveNow(),
    });
    const outcome = await this.partsWorkshop.run(action);
    // Also after a refusal: a change that could not be saved has been taken back.
    this.updateCustomization(action.vehicleId, {});
    return outcome;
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
    const winchPos = this.vehiclePhysics.getWorldPosition(this.originManager.getOriginOffset());
    this.originManager.checkAndRebase(this.originManager.worldToLocal(winchPos));
    this.chunkStreamer.preloadAround(winchPos);
    this.tyreTracks?.clear();
    this.disasterDirector?.clearDisaster();
    this.lastActiveDisaster = null;
    this.response.dispose();
    this.missionManager.recordRecovery();
    this.poseSmoother.reset();
    this.cameraSmoother.reset();
    this.camSmoothedReady = false;
    this.updateCamera(0.016, true);
    this.audio.triggerWinchChirp(true);
    this.audio.triggerAirBrakeHiss(0.85);
    this.pushActionFeedback('Heavy Crane Recovery — back on road', 'info', 2600);
    this.saveInBackground();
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
    const towPos = this.vehiclePhysics.getWorldPosition(this.originManager.getOriginOffset());
    this.originManager.checkAndRebase(this.originManager.worldToLocal(towPos));
    this.chunkStreamer.preloadAround(towPos);
    this.tyreTracks?.clear();
    this.disasterDirector?.clearDisaster();
    this.lastActiveDisaster = null;
    this.response.dispose();
    this.missionManager.recordRecovery();
    this.poseSmoother.reset();
    this.cameraSmoother.reset();
    this.camSmoothedReady = false;
    this.updateCamera(0.016, true);
    this.audio.triggerWinchChirp(true);
    this.audio.triggerAirBrakeHiss(0.85);
    this.pushActionFeedback('Towed to Base Depot', 'info', 2600);
    this.saveInBackground();
    this.emitUiState();
    return res;
  }

  private presetSwitchTimer: number | null = null;
  private shadowSyncTimer: number | null = null;
  private lastAppliedPreset: GraphicsPreset | null = null;

  public setGraphicsPreset(preset: GraphicsPreset, immediate = false): void {
    this.saveGame.selectedPreset = preset;
    if (!this.engineManager) {
      this.saveInBackground();
      this.emitUiState();
      return;
    }
    if (!immediate && this.lastAppliedPreset === preset && this.presetSwitchTimer === null) {
      return;
    }

    if (this.presetSwitchTimer !== null) {
      window.clearTimeout(this.presetSwitchTimer);
      this.presetSwitchTimer = null;
    }
    if (this.shadowSyncTimer !== null) {
      window.clearTimeout(this.shadowSyncTimer);
      this.shadowSyncTimer = null;
    }

    const runApply = () => {
      if (this.disposed || !this.engineManager) return;
      this.lastAppliedPreset = preset;
      const profile = this.presetManager.applyPreset(preset, {
        engine: this.engineManager.engine,
        scene: this.engineManager.scene,
        shadowGenerator: this.skySystem.getShadowGenerator(),
      });
      this.chunkStreamer.setVegetationDensity(profile.vegetationDensity, false);
      this.weatherSystem?.setParticleMultiplier(profile.particleMultiplier);
      this.frameGen.reevaluate();
      this.perfGovernor?.setDynamicResolutionEnabled(true, {
        targetFrameMs: this.saveGame.mobileFpsMode === 30 ? 1000 / 30 : 1000 / 60,
      });
      this.frameGenPresenter?.setSamples(
        profile.fxaaEnabled || profile.pipelineSamples > 1 ? 1 : 4,
      );

      // Split shadow-map rebuild onto the next tick so two shader-compile storms
      // never stall the main thread inside a single frame.
      if (immediate) {
        this.skySystem.syncShadowProfile(profile);
      } else {
        this.shadowSyncTimer = window.setTimeout(() => {
          this.shadowSyncTimer = null;
          if (!this.disposed) this.skySystem.syncShadowProfile(profile);
        }, 48);
      }
      this.saveInBackground();
      this.emitUiState();
    };

    if (immediate || typeof window === 'undefined') {
      runApply();
    } else {
      // Update HUD button state immediately before compiling GPU pipelines.
      this.emitUiState();
      this.presetSwitchTimer = window.setTimeout(() => {
        this.presetSwitchTimer = null;
        runApply();
      }, 60);
    }
  }

  public setMobileFpsMode(mode: MobileFpsMode): void {
    this.saveGame.mobileFpsMode = mode;
    this.fixedLoop.setMobileFpsMode(mode);
    this.perfGovernor?.setPacingTargetMs(mode === 30 ? 1000 / 30 : 1000 / 60);
    this.perfGovernor?.setDynamicResolutionTargetMs(mode === 30 ? 1000 / 30 : 1000 / 60);
    this.frameGen.reevaluate();
    this.saveInBackground();
    this.emitUiState();
  }

  public setFrameGenerationMode(mode: FrameGenerationMode): void {
    this.saveGame.frameGenerationMode = mode;
    this.frameGen.setMode(mode);
    if (mode === 'off') this.frameGenPresenter?.detach();
    this.saveInBackground();
    this.emitUiState();
  }

  public setVehicleSimulation(mode: VehicleSimulationMode): void {
    this.saveGame.vehicleSimulation = mode;
    this.vehiclePhysics?.damageSystem.setInternalDamage(mode === 'realistic');
    this.saveInBackground();
    this.emitUiState();
  }

  public setWeather(weather: WeatherId): void {
    this.saveGame.weather = weather;
    this.weatherSystem?.setWeather(weather);
    this.modalRenderDirty = true;
    this.saveInBackground();
    this.emitUiState();
  }

  public setTimeOfDay(hours: number): void {
    this.saveGame.worldTimeHours = hours;
    this.weatherSystem?.setTimeOfDay(hours);
    this.modalRenderDirty = true;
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
    this.saveInBackground();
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

  public triggerMountainDisaster(kind?: MountainDisasterKind): void {
    if (!this.disasterDirector || !this.vehiclePhysics) return;
    const worldPos = this.vehiclePhysics.getWorldPosition(this.originManager.getOriginOffset());
    if (this.vehicleBundle) {
      forwardNowToRef(this.vehicleBundle.chassisRoot, this.simForwardVec);
    } else {
      this.simForwardVec.set(0, 0, 1);
    }
    const fwdDir = { x: this.simForwardVec.x, y: this.simForwardVec.y, z: this.simForwardVec.z };
    this.disasterDirector.trigger(kind, worldPos, fwdDir);
    this.lastActiveDisaster = this.disasterDirector.getSnapshot(worldPos);
    this.audio.triggerRockfallRumble(2.4);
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
      geometryVersion: this.roadGraph.getGraph().geometryVersion,
    };
    this.saveGame.vehicleHealth[this.saveGame.selectedVehicleId] = snap.vehicle.damage;
    this.saveGame.vehicleFuelPct[this.saveGame.selectedVehicleId] = snap.vehicle.fuelPct;
    this.saveGame.worldTimeHours = snap.weather.timeOfDayHours;
    this.saveGame.weather = snap.weather.id;
    this.saveGame.rescueCall = this.response.call && {...this.response.call};
    this.saveGame.activeRockfalls = snap.rockfalls;
    this.saveGame.activeMissionSnapshot = snap.missionState;
    // Keep the live object: anything earned while the write was in flight would
    // be lost if the stored copy replaced it.
    const target = this.saveGame;
    target.savedAtIso = (await this.saveManager.save(target)).savedAtIso;
    this.saveFailing = false;
    this.emitUiState();
  }

  /** For autosaves nobody awaits: tells the player once when saving stops working. */
  private saveInBackground(): void {
    this.persistSaveNow().catch((error: unknown) => {
      console.error('Save failed', error);
      if (this.saveFailing || this.disposed) return;
      this.saveFailing = true;
      this.pushActionFeedback('Progress is not being saved. Check browser storage.', 'warn', 8000);
    });
  }

  public async resetSave(): Promise<void> {
    this.response.dispose();
    this.recoverySystem.resetStatus();
    this.saveGame = await this.saveManager.reset();
    this.setGraphicsPreset(this.saveGame.selectedPreset, true);
    this.setMobileFpsMode(this.saveGame.mobileFpsMode);
    this.frameGen.setMode(this.saveGame.frameGenerationMode ?? 'auto');
    this.weatherSystem.setWeather(this.saveGame.weather);
    this.weatherSystem.setTimeOfDay(this.saveGame.worldTimeHours);
    this.weatherSystem.loadRockfallStates([]);
    this.missionManager.startMission(
      'mission-himalayan-free-roam',
      getVehicleSpecById(this.saveGame.selectedVehicleId),
    );
    void this.spawnPlayerVehicle(this.saveGame.selectedVehicleId, 'saved');
    this.emitUiState();
  }

  public dispose(): void {
    this.spawnToken++;
    if (this.disposed) return;
    this.disposed = true;
    if (this.presetSwitchTimer !== null) {
      window.clearTimeout(this.presetSwitchTimer);
      this.presetSwitchTimer = null;
    }
    if (this.shadowSyncTimer !== null) {
      window.clearTimeout(this.shadowSyncTimer);
      this.shadowSyncTimer = null;
    }
    this.fixedLoop.stop();
    for (const unsub of this.unsubs) unsub();
    this.unregisterOriginVehicle?.();
    this.vehicleAnim?.dispose();
    this.vehiclePhysics?.dispose();
    this.vehicleBundle?.dispose();
    this.response?.dispose();
    this.tyreTracks?.dispose();
    this.dustSpray?.dispose();
    this.ambientBirds?.dispose();
    this.snowfallSystem?.dispose();
    this.snowfallSystem = null;
    this.bridgesAndTunnels?.dispose();
    this.bridgesAndTunnels = null;
    this.waterfallsAndMud?.dispose();
    this.waterfallsAndMud = null;
    this.tacticalHazards?.dispose();
    this.tacticalHazards = null;
    this.drivingFun?.dispose();
    this.drivingFun = null;
    this.disasterDirector?.dispose();
    this.disasterDirector = null;
    this.lastActiveDisaster = null;
    this.aiGlbAdapter?.dispose();
    this.aiGlbAdapter = null;
    this.livingWorld?.dispose();
    this.levelProps?.dispose();
    this.levelProps = null;
    this.weatherSystem?.dispose();
    this.skySystem?.dispose();
    this.chunkStreamer?.dispose();
    this.materials?.dispose();
    this.originManager?.dispose();
    this.worldShadowCasters.clear();
    this.frozenStaticMeshes.clear();
    this.playerMeshSet.clear();
    this.playerInteriorMeshes.clear();
    this.frameGenPresenter?.dispose();
    this.frameGenPresenter = null;
    this.presetManager?.dispose();
    this.perfGovernor?.dispose();
    this.inputManager.dispose();
    this.audio.dispose();
    this.engineManager?.dispose();
    void this.saveManager.dispose();
    delete window.__DEADLY_ROADS_DEBUG__;
  }
}
