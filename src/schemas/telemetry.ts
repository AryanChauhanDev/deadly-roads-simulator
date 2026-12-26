import type {
  AIAgentSnapshot,
  DispatcherAlert,
  PedestrianSnapshot,
  WildlifeSnapshot,
} from './ai.ts';
import type { GraphicsPreset, MobileFpsMode } from './economy.ts';
import type { MissionRuntimeState } from './mission.ts';
import type { RoadSample } from './roadGraph.ts';
import type { DriveHand, VehicleCategory, VehicleDamageState } from './vehicle.ts';
import type { FrameGenerationMode } from './save.ts';
import type { RockfallRuntimeState, WeatherId } from './weather.ts';
import type { Quat, SurfaceType, Vec3 } from './world.ts';

export type RendererBackend = 'webgpu' | 'webgl2';
export type CameraMode = 'chase' | 'cab' | 'hood' | 'orbit' | 'passenger' | 'wheel';
export type TurnSignalState = 'none' | 'left' | 'right';

/** Live tyre readings for one wheel. */
export interface TyreReadout {
  tempC: number;
  pressureBar: number;
  /** 0 new .. 1 no tread. */
  wear: number;
  leaking: boolean;
  flat: boolean;
}

export interface VehicleTelemetry {
  vehicleId: string;
  category: VehicleCategory;
  driveHand: DriveHand;
  speedKmh: number;
  rpm: number;
  gear: number;
  lowRange: boolean;
  diffLock: boolean;
  awdEngaged: boolean;
  retarderActive: boolean;
  handbrake: boolean;
  /** Brake was set by a spawn; the first pedal releases it. */
  parkedAtSpawn?: boolean;
  headlights: boolean;
  turnSignal: TurnSignalState;
  hazardLights: boolean;
  wipersActive: boolean;
  hornActive: boolean;
  doorsOpen: boolean;
  throttle: number;
  brake: number;
  steerAngleRad: number;
  /** Ackermann front wheel angles [left, right] (rad), real geometry. */
  steerLeftRad?: number;
  steerRightRad?: number;
  /** Actual yaw rate (rad/s) and self-aligning torque proxy (Nm). */
  yawRateRadS?: number;
  selfAligningTorqueNm?: number;
  coolantTempC?: number;
  /** Per wheel: axle * 2 + side (0 left, 1 right). */
  tyres?: TyreReadout[];
  pitchDeg: number;
  rollDeg: number;
  fuelPct: number;
  brakeHeatPct: number;
  airPressurePsi: number;
  cliffEdgeDistM: number;
  currentSurface: SurfaceType;
  slipRatio: number;
  immobilized: boolean;
  damage: VehicleDamageState;
}

export interface FramePacingTelemetry {
  sampleCount: number;
  targetMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  worstMs: number;
  overBudgetFrames: number;
  hitchFrames: number;
}

/**
 * Honest frame-generation telemetry: renderedFps counts only real scene
 * renders, presentedFps counts every frame shown (real + generated).
 * generatedFrames/realFrames are session totals since boot/mode change.
 */
export interface FrameGenerationTelemetry {
  mode: FrameGenerationMode;
  /** True while generated frames are actually being presented. */
  active: boolean;
  renderedFps: number;
  presentedFps: number;
  realFrames: number;
  generatedFrames: number;
  /** Interpolation factor of the most recent generated frame, 0..1. */
  lastInterpolationAlpha: number;
}

export interface PerformanceTelemetry {
  rendererBackend: RendererBackend;
  fps: number;
  frameMs: number;
  framePacing: FramePacingTelemetry | null;
  physicsStepMs: number;
  drawCalls: number;
  activeVertices: number;
  activeChunks: number;
  dpr: number;
  hardwareScaling: number;
  jsHeapUsedMb: number | null;
  frameGeneration?: FrameGenerationTelemetry;
}

export interface DeadlyRoadsDebugSnapshot {
  timestampMs: number;
  performance: PerformanceTelemetry;
  activePreset: GraphicsPreset;
  mobileFpsMode: MobileFpsMode;
  cameraMode: CameraMode;
  worldOriginOffset: Vec3;
  playerPose: {
    worldPos: Vec3;
    localPos: Vec3;
    rotationQuat: Quat;
    velocityMps: Vec3;
    segmentId: string;
    sNorm: number;
  };
  vehicle: VehicleTelemetry;
  weather: {
    temperatureC?: number;
    id: WeatherId;
    timeOfDayHours: number;
    fogDensity: number;
    visibilityM: number;
    surfaceFrictionMultiplier: number;
    rainIntensity: number;
  };
  aiVehicles: AIAgentSnapshot[];
  pedestrians: PedestrianSnapshot[];
  wildlife: WildlifeSnapshot[];
  rockfalls: RockfallRuntimeState[];
  recentAlerts: DispatcherAlert[];
  missionState: MissionRuntimeState;
}

export interface DeadlyRoadsDebugAPI {
  getSnapshot(): DeadlyRoadsDebugSnapshot;
  getRoadGraphSample(segmentId: string, sNorm: number): RoadSample;
  setTimeOfDay(hours: number): void;
  setWeather(weather: WeatherId): void;
  setGraphicsPreset(preset: GraphicsPreset): void;
  triggerRockfall(zoneId: string): void;
  clearRockfall(zoneId: string): void;
  setVehicleInputOverride(
    input: Partial<{ throttle: number; brake: number; steer: number }> | null,
  ): void;
  placeVehicleForTest(segmentId: string, sNorm: number, lateralOffsetM?: number, reversed?: boolean): void;
  /** Same load path a mission uses; returns the total mass in kg. */
  setLoadForTest(cargoKg: number, passengers: number): number;
  advanceSimulationForTest(seconds: number): void;
  triggerDisasterForTest?: (kind?: 'rockslide' | 'avalanche' | 'mudslide' | 'tremor') => void;
  /** Active-mesh breakdown by name prefix (draw-call audit). */
  getRenderStats(): { totalMeshes: number; activeMeshes: number; byPrefix: Record<string, number> };
}
