import { CraneView, dispatch, workStep } from './RoadCrew.ts';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import '@babylonjs/core/Particles/particleSystemComponent';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { PhysicsShapeBox, PhysicsShapeConvexHull, type PhysicsShape } from '@babylonjs/core/Physics/v2/physicsShape';
import { driveAnimatedBody } from '../physics/animatedBody.ts';
import type { Scene } from '@babylonjs/core/scene';
import type { EventBus } from '../engine/EventBus.ts';
import aiConfigJson from '../schemas/data/ai_config.json' with { type: 'json' };
import weatherPresetsJson from '../schemas/data/weather_presets.json' with { type: 'json' };
import {
  vec3Add,
  vec3Distance,
  vec3Scale,
  type AIConfigSpec,
  type IRoadGraphQuery,
  type RockfallRuntimeState,
  type RockfallRuntimeStatus,
  type RockfallZoneSpec,
  type Vec3,
  type WeatherCatalogSpec,
  type WeatherId,
  type WeatherPresetSpec,
  type PrecipitationKind,
  type WeatherState,
} from '../schemas/index.ts';
import { DustAndSpraySystem } from './DustAndSpraySystem.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import {
  displaceFracturedBoulderVertices,
  resolveUpslopeWallDirXZ,
} from './MountainDisasterDirector.ts';
import type { MountainHeightField } from './MountainHeightField.ts';
import type { ProceduralPBRMaterials } from './ProceduralPBRMaterials.ts';

export const WEATHER_CATALOG: WeatherCatalogSpec = weatherPresetsJson as WeatherCatalogSpec;
export const WEATHER_PRESETS: Readonly<Record<WeatherId, WeatherPresetSpec>> = WEATHER_CATALOG.presets;

const DEFAULT_DEAD_END_CLEAR_TIMEOUT_S =
  (aiConfigJson as AIConfigSpec).deadEndRockfallClearTimeoutS ?? 25;

export interface WeatherAndDisasterSystemOptions {
  scene: Scene | null;
  roadGraph: IRoadGraphQuery;
  originManager: FloatingOriginManager;
  materials?: ProceduralPBRMaterials | null;
  eventBus?: EventBus;
  heightField?: MountainHeightField | null;
  catalog?: WeatherCatalogSpec;
  deadEndRockfallClearTimeoutS?: number;
  initialWeather?: WeatherId;
  initialTimeOfDayHours?: number;
  initialTimeScaleMultiplier?: number;
  /**
   * Scales rain particle emission (e.g. GraphicsPresetProfile.particleMultiplier:
   * 0.3 on Low). Defaults to 1 = previous behaviour. Can be changed later via
   * setParticleMultiplier().
   */
  particleMultiplier?: number;
  /** Level precipitation (M8): snow/dust render through the rain particle
   *  system with kind-specific motion; intensity is independent of preset. */
  precipitationKind?: PrecipitationKind;
  precipitationIntensity?: number;
  /** Multiplier on preset fog density (desert heat haze, clear night). */
  fogDensityScale?: number;
  /** Altitude where orographic cloud/haze begins (level base - ~40 m). */
  cloudBaseM?: number;
}

interface BoulderRuntime {
  targetWorldPos: Vec3;
  startWorldPos: Vec3;
  radiusM: number;
  mesh: Mesh | null;
  body: PhysicsBody | null;
  shape: PhysicsShape | null;
  unregisterOrigin: (() => void) | null;
}

interface RockfallZoneRuntime {
  work?: RockfallRuntimeState['work'];
  crane?: CraneView;
  spec: RockfallZoneSpec;
  zoneRoadWorldPos: Vec3;
  status: RockfallRuntimeStatus;
  elapsedSinceFallingS: number;
  elapsedSinceBlockingS: number;
  boulderPositions: Vec3[];
  boulders: BoulderRuntime[];
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

function wrapHours(hours: number): number {
  if (!Number.isFinite(hours)) return 9.5;
  const wrapped = ((hours % 24) + 24) % 24;
  return wrapped >= 24 ? 0 : wrapped;
}

function isOptionsObject(
  arg: WeatherAndDisasterSystemOptions | Scene | null,
): arg is WeatherAndDisasterSystemOptions {
  return (
    arg !== null &&
    typeof arg === 'object' &&
    'roadGraph' in arg &&
    'originManager' in arg
  );
}

/**
 * Manages Himalayan weather presets, 24h time-of-day cycling, Babylon rain particles,
 * dynamic PBR road/terrain wetness, and physical cliffside rockfall disasters.
 */
export class WeatherAndDisasterSystem {
  private readonly scene: Scene | null;
  private readonly roadGraph: IRoadGraphQuery;
  private readonly originManager: FloatingOriginManager;
  private readonly materials: ProceduralPBRMaterials | null;
  private readonly eventBus?: EventBus;
  private readonly heightField: MountainHeightField | null;
  private readonly catalog: WeatherCatalogSpec;
  private readonly deadEndRockfallClearTimeoutS: number;

  private weatherState: WeatherState;
  private wetness = 0;
  private particleMultiplier: number;
  /**
   * Rendered (smoothed) fog density / rain intensity. weatherState stays
   * authoritative and instant for gameplay/telemetry; only what the scene
   * shows eases toward it, so weather changes no longer snap visually.
   */
  private smoothedFogDensity: number;
  private smoothedRainIntensity: number;
  private rainParticleSystem: ParticleSystem | null = null;
  private precipitationKind: PrecipitationKind = 'rain';
  private precipitationIntensity = 0;
  private readonly fogDensityScale: number;
  private readonly cloudBaseM: number;
  private rockfallDust: DustAndSpraySystem | null = null;
  private rockfallDustTimer = 0;
  private rainTexture: DynamicTexture | null = null;
  private softFlakeTexture: DynamicTexture | null = null;
  private readonly zones = new Map<string, RockfallZoneRuntime>();
  private readonly unsubscribeCallbacks: Array<() => void> = [];
  private disposed = false;

  constructor(options: WeatherAndDisasterSystemOptions);
  constructor(
    scene: Scene | null,
    roadGraph: IRoadGraphQuery,
    originManager: FloatingOriginManager,
    materials?: ProceduralPBRMaterials | null,
    eventBus?: EventBus,
    heightField?: MountainHeightField | null,
  );
  constructor(
    optionsOrScene: WeatherAndDisasterSystemOptions | Scene | null,
    roadGraphArg?: IRoadGraphQuery,
    originManagerArg?: FloatingOriginManager,
    materialsArg?: ProceduralPBRMaterials | null,
    eventBusArg?: EventBus,
    heightFieldArg?: MountainHeightField | null,
  ) {
    let opts: WeatherAndDisasterSystemOptions;
    if (isOptionsObject(optionsOrScene)) {
      opts = optionsOrScene;
    } else {
      if (!roadGraphArg || !originManagerArg) {
        throw new Error(
          'WeatherAndDisasterSystem requires roadGraph and originManager arguments.',
        );
      }
      opts = {
        scene: optionsOrScene,
        roadGraph: roadGraphArg,
        originManager: originManagerArg,
        materials: materialsArg ?? null,
        eventBus: eventBusArg,
        heightField: heightFieldArg ?? null,
      };
    }

    this.scene = opts.scene ?? null;
    this.roadGraph = opts.roadGraph;
    this.originManager = opts.originManager;
    this.materials = opts.materials ?? null;
    this.eventBus = opts.eventBus;
    this.heightField = opts.heightField ?? null;
    this.catalog = opts.catalog ?? WEATHER_CATALOG;
    this.deadEndRockfallClearTimeoutS =
      opts.deadEndRockfallClearTimeoutS ?? DEFAULT_DEAD_END_CLEAR_TIMEOUT_S;

    const initialId = opts.initialWeather ?? 'clear';
    const preset = this.catalog.presets[initialId] ?? this.catalog.presets.clear;

    this.weatherState = {
      weather: preset.id,
      timeOfDayHours: wrapHours(
        opts.initialTimeOfDayHours ?? this.catalog.defaultTimeOfDayHours,
      ),
      timeScaleMultiplier: Math.max(
        0,
        opts.initialTimeScaleMultiplier ?? this.catalog.defaultTimeScaleMultiplier,
      ),
      rainIntensity: preset.rainIntensity,
      fogDensity: preset.fogDensity,
      visibilityM: preset.visibilityM,
      surfaceFrictionMultiplier: preset.surfaceFrictionMultiplier,
      crosswindMps: preset.crosswindMps,
    };
    this.weatherState.temperatureC = this.airTemperatureC(this.originManager.getOriginOffset().y);
    this.particleMultiplier =
      opts.particleMultiplier !== undefined && Number.isFinite(opts.particleMultiplier)
        ? clamp(opts.particleMultiplier, 0, 2)
        : 1;
    this.precipitationKind = opts.precipitationKind ?? 'rain';
    this.precipitationIntensity = clamp(opts.precipitationIntensity ?? 0, 0, 1);
    this.fogDensityScale = opts.fogDensityScale ?? 1;
    this.cloudBaseM = opts.cloudBaseM ?? 2800;
    this.smoothedFogDensity = preset.fogDensity * this.fogDensityScale;
    this.smoothedRainIntensity = preset.rainIntensity;

    for (const zoneSpec of this.catalog.rockfallZones) {
      const sample = this.roadGraph.sampleSegment(zoneSpec.segmentId, zoneSpec.sNorm);
      this.zones.set(zoneSpec.id, {
        spec: zoneSpec,
        zoneRoadWorldPos: { ...sample.worldPos },
        status: 'dormant',
        elapsedSinceFallingS: 0,
        elapsedSinceBlockingS: 0,
        boulderPositions: [],
        boulders: [],
      });
    }

    if (this.scene) {
      if (typeof document !== 'undefined') { this.initRainParticleSystem(this.scene); this.applyPrecipitationKind(); }
      // Rockfall impact dust (own pool, 1 draw call, quality-scaled).
      this.rockfallDust = new DustAndSpraySystem(this.scene, {
        maxParticles: 420,
        quality: Math.min(1.2, this.particleMultiplier),
      });
    }

    // Keep rain emitter and boulder world-sync aligned on floating origin rebase
    const unsubShift = this.originManager.onShift((shiftDelta) => {
      if (this.rainParticleSystem && this.rainParticleSystem.emitter instanceof Vector3) {
        this.rainParticleSystem.emitter.x -= shiftDelta.x;
        this.rainParticleSystem.emitter.y -= shiftDelta.y;
        this.rainParticleSystem.emitter.z -= shiftDelta.z;
      }
      this.rockfallDust?.shiftBy(shiftDelta);
    });
    this.unsubscribeCallbacks.push(unsubShift);

    if (this.eventBus) {
      const unsubBus = this.eventBus.on('origin:rebase', () => {
        this.syncAllBoulderWorldPositionsFromMeshes();
      });
      this.unsubscribeCallbacks.push(unsubBus);
    }
  }

  private airTemperatureC(altitudeM: number): number {
    const preset = this.catalog.presets[this.weatherState.weather];
    const daylight = Math.cos(((this.weatherState.timeOfDayHours - 14) * Math.PI) / 12);
    const moisture = Math.max(preset.rainIntensity, preset.id === 'fog' ? 1 : 0);
    return 23 + 5 * daylight - altitudeM * 0.0065 - moisture * 5;
  }

  public setWeather(weather: WeatherId): void {
    const preset = this.catalog.presets[weather] ?? this.catalog.presets.clear;
    this.weatherState = {
      ...this.weatherState,
      weather: preset.id,
      rainIntensity: preset.rainIntensity,
      fogDensity: preset.fogDensity,
      visibilityM: preset.visibilityM,
      surfaceFrictionMultiplier: preset.surfaceFrictionMultiplier,
      crosswindMps: preset.crosswindMps,
    };
    // Rendered fog/rain ease toward the new preset in update(); only the
    // authoritative state changes instantly here.
    this.syncRainParticles(null);
  }

  /** Switch rendered precipitation kind/intensity (level or season change). */
  public setPrecipitation(kind: PrecipitationKind, intensity: number): void {
    this.precipitationKind = kind;
    this.precipitationIntensity = clamp(intensity, 0, 1);
    this.applyPrecipitationKind();
    this.syncRainParticles(null);
  }

  public getPrecipitation(): { kind: PrecipitationKind; intensity: number } {
    return { kind: this.precipitationKind, intensity: this.precipitationIntensity };
  }

  private applyPrecipitationKind(): void {
    const ps = this.rainParticleSystem;
    if (!ps) return;
    if (this.precipitationKind === 'snow') {
      // Slow, large, soft round flakes drifting on the crosswind.
      if (this.softFlakeTexture) ps.particleTexture = this.softFlakeTexture;
      ps.billboardMode = ParticleSystem.BILLBOARDMODE_ALL;
      ps.minSize = 0.14; ps.maxSize = 0.30;
      ps.minScaleY = 0.9; ps.maxScaleY = 1.15;
      ps.minLifeTime = 2.6; ps.maxLifeTime = 4.2;
      ps.gravity.set(0, -1.6, 0);
      ps.direction1.set(-1.4, -2.6, -1.4);
      ps.direction2.set(1.4, -3.6, 1.4);
      ps.color1.set(0.94, 0.97, 1.0, 0);
      ps.color2.set(0.86, 0.92, 1.0, 0);
    } else if (this.precipitationKind === 'dust') {
      // Heat-haze dust motes blowing sideways through the canyon.
      if (this.softFlakeTexture) ps.particleTexture = this.softFlakeTexture;
      ps.billboardMode = ParticleSystem.BILLBOARDMODE_ALL;
      ps.minSize = 0.1; ps.maxSize = 0.24;
      ps.minScaleY = 0.85; ps.maxScaleY = 1.1;
      ps.minLifeTime = 1.8; ps.maxLifeTime = 3.2;
      ps.gravity.set(2.2, -0.35, 0);
      ps.direction1.set(2.5, -0.7, -1.2);
      ps.direction2.set(5.5, 0.25, 1.2);
      ps.color1.set(0.92, 0.76, 0.52, 0);
      ps.color2.set(0.85, 0.68, 0.44, 0);
    } else {
      // Hair-thin silky anti-aliased rain needles (matches initRainParticleSystem).
      if (this.rainTexture) ps.particleTexture = this.rainTexture;
      ps.billboardMode = ParticleSystem.BILLBOARDMODE_Y;
      ps.minSize = 0.042; ps.maxSize = 0.088;
      ps.minScaleY = 9.0; ps.maxScaleY = 16.0;
      ps.minLifeTime = 0.42; ps.maxLifeTime = 0.72;
      ps.gravity.set(0, -34, 0);
      ps.direction1.set(-0.7, -30, -0.7);
      ps.direction2.set(0.7, -38, 0.7);
      ps.color1.set(0.84, 0.90, 0.96, 0);
      ps.color2.set(0.74, 0.82, 0.90, 0);
    }
  }

  /**
   * Scale rain particle emission, e.g. from
   * GraphicsPresetProfile.particleMultiplier when the graphics preset
   * changes. 1 = previous behaviour; clamped to [0, 2].
   */
  public setParticleMultiplier(multiplier: number): void {
    this.particleMultiplier = Number.isFinite(multiplier) ? clamp(multiplier, 0, 2) : 1;
    this.syncRainParticles(null);
  }

  public getParticleMultiplier(): number {
    return this.particleMultiplier;
  }

  public setTimeOfDay(hours: number): void {
    this.weatherState = {
      ...this.weatherState,
      timeOfDayHours: wrapHours(hours),
    };
  }

  public setTimeScale(mult: number): void {
    const safeMult = Number.isFinite(mult) ? Math.max(0, mult) : 0;
    this.weatherState = {
      ...this.weatherState,
      timeScaleMultiplier: safeMult,
    };
  }

  /** Smoothed surface wetness 0..1 (drives PBR, tyre tracks, spray). */
  public getWetness(): number {
    return this.wetness;
  }

  public getWeatherState(): WeatherState {
    return { ...this.weatherState };
  }

  public getRockfallStates(): RockfallRuntimeState[] {
    const states: RockfallRuntimeState[] = [];
    for (const zone of this.zones.values()) {
      states.push({
        id: zone.spec.id,
        segmentId: zone.spec.segmentId,
        status: zone.status,
        work: zone.work && {...zone.work},
        elapsedSinceBlockingS: zone.elapsedSinceBlockingS,
        boulderPositions: zone.boulderPositions.map((p) => ({ ...p })),
      });
    }
    return states;
  }

  public loadRockfallStates(states: RockfallRuntimeState[]): void {
    // Clear existing visual/physics boulders first without firing cleared events
    for (const zone of this.zones.values()) {
      this.disposeZoneBoulders(zone);
      zone.status = 'dormant';
      zone.elapsedSinceFallingS = 0;
      zone.elapsedSinceBlockingS = 0;
      zone.boulderPositions = [];
    }

    for (const saved of states) {
      const zone = this.zones.get(saved.id);
      if (!zone) continue;

      zone.status = saved.status;
      zone.work = saved.work && {...saved.work};
      zone.elapsedSinceBlockingS = Math.max(0, saved.elapsedSinceBlockingS ?? 0);
      zone.elapsedSinceFallingS = saved.status === 'falling' ? 0.5 : 0;
      zone.boulderPositions = Array.isArray(saved.boulderPositions)
        ? saved.boulderPositions.map((p) => ({ ...p }))
        : [];

      if (
        (zone.status === 'falling' || zone.status === 'blocking') &&
        zone.boulderPositions.length > 0
      ) {
        this.spawnBouldersAtPositions(
          zone,
          zone.boulderPositions,
          zone.status === 'blocking',
        );
      }
    }
  }

  public triggerRockfall(zoneId: string): void {
    const zone = this.zones.get(zoneId);
    if (!zone) return;
    if (zone.status === 'falling' || zone.status === 'blocking') {
      return;
    }

    this.disposeZoneBoulders(zone);

    const sample = this.roadGraph.sampleSegment(zone.spec.segmentId, zone.spec.sNorm);
    const rand = seededRand(hashString(zone.spec.id));
    const tangentXZ = {
      x: sample.tangent.x,
      y: 0,
      z: sample.tangent.z,
    };
    const tLen = Math.hypot(tangentXZ.x, tangentXZ.z) || 1;
    tangentXZ.x /= tLen;
    tangentXZ.z /= tLen;
    const rightXZ = { x: sample.right.x, y: 0, z: sample.right.z };
    const { innerWallDirXZ: wallDir, hasRealWall } = resolveUpslopeWallDirXZ(
      this.heightField,
      sample.worldPos,
      tangentXZ,
      rightXZ,
      sample.cliffSide,
      sample.widthM,
    );

    const count = Math.max(1, zone.spec.boulderCount);
    const startPositions: Vec3[] = [];
    const targetPositions: Vec3[] = [];
    const radii: number[] = [];

    for (let i = 0; i < count; i++) {
      const radius = 0.62 + rand() * 0.56;
      radii.push(radius);

      // Keep boulder 0 centered on road sNorm so RockfallReactionPlanner resolves sNorm accurately
      const alongOffset = i === 0 ? 0 : (rand() - 0.5) * 11.0;
      const acrossOffset = i === 0 ? 0 : (rand() - 0.5) * (sample.widthM * 0.72);
      const wallStartOffset = hasRealWall
        ? sample.widthM * 0.5 + 2.6 + rand() * 3.8
        : sample.widthM * 0.5 + 1.2 + rand() * 1.6;
      // Keep drop seated right along the rock face instead of floating high in open sky.
      const dropHeight = hasRealWall ? radius * (0.45 + rand() * 0.95) : radius * 0.42;

      const roadPos = vec3Add(
        vec3Add(sample.worldPos, vec3Scale(sample.tangent, alongOffset)),
        vec3Scale(sample.right, acrossOffset),
      );
      const groundY = this.heightField
        ? this.heightField.sampleGroundHeight(roadPos.x, roadPos.z)
        : roadPos.y;
      const targetPos: Vec3 = {
        x: roadPos.x,
        y: groundY + radius * 0.56,
        z: roadPos.z,
      };

      const slopeStart = vec3Add(
        vec3Add(sample.worldPos, vec3Scale(sample.tangent, alongOffset)),
        vec3Scale(wallDir, wallStartOffset),
      );
      const slopeY = this.heightField
        ? this.heightField.sampleGroundHeight(slopeStart.x, slopeStart.z)
        : roadPos.y + (hasRealWall ? 3.8 : 0.4);
      const startPos: Vec3 = {
        x: slopeStart.x,
        y: hasRealWall
          ? Math.max(groundY + radius * 0.5, slopeY + dropHeight)
          : slopeY + radius * 0.42,
        z: slopeStart.z,
      };

      targetPositions.push(targetPos);
      startPositions.push(startPos);
    }

    zone.status = 'falling';
    zone.elapsedSinceFallingS = 0;
    zone.elapsedSinceBlockingS = 0;
    zone.boulderPositions = startPositions.map((p) => ({ ...p }));

    const tumbleDir = vec3Scale(wallDir, -1);
    for (let i = 0; i < count; i++) {
      const boulder = this.createBoulderRuntime(
        zone.spec.id,
        i,
        startPositions[i],
        targetPositions[i],
        radii[i],
        tumbleDir,
        false,
        rand,
      );
      zone.boulders.push(boulder);
    }

    this.eventBus?.emit('rockfall:triggered', {
      zoneId: zone.spec.id,
      segmentId: zone.spec.segmentId,
    });
  }

  public clearRockfall(zoneId: string): void {
    const zone = this.zones.get(zoneId);
    if (!zone) return;

    const wasActive =
      zone.status === 'falling' ||
      zone.status === 'blocking' ||
      zone.boulders.length > 0 ||
      zone.boulderPositions.length > 0;

    this.disposeZoneBoulders(zone);
    zone.status = 'cleared';
    zone.elapsedSinceFallingS = 0;
    zone.elapsedSinceBlockingS = 0;
    zone.boulderPositions = [];

    if (wasActive) {
      this.eventBus?.emit('rockfall:cleared', {
        zoneId: zone.spec.id,
        segmentId: zone.spec.segmentId,
      });
    }
  }

  public update(
    dtS: number,
    playerWorldPos: Vec3,
    playerLocalPos: Vec3,
    autoCycleTime = true,
  ): void {
    if (this.disposed) return;

    const safeDt = Number.isFinite(dtS) ? clamp(dtS, 0, 0.25) : 0;

    // 1. Time-of-day cycle
    if (autoCycleTime && safeDt > 0 && this.weatherState.timeScaleMultiplier > 0) {
      const deltaHours = (safeDt * this.weatherState.timeScaleMultiplier) / 3600;
      this.setTimeOfDay(this.weatherState.timeOfDayHours + deltaHours);
    }

    // Illustrative alpine lapse rate and orographic cloud layer. Recompute
    // from the preset so ascending and descending do not accumulate drift.
    const preset = this.catalog.presets[this.weatherState.weather];
    const cloud = clamp((playerWorldPos.y - this.cloudBaseM) / 1100, 0, 1);
    const moisture = Math.max(preset.rainIntensity, preset.id === 'fog' ? 1 : 0);
    const haze = 1 + cloud * (0.15 + moisture * 0.8);
    this.weatherState.temperatureC = this.airTemperatureC(playerWorldPos.y);
    this.weatherState.visibilityM = preset.visibilityM / haze;
    this.weatherState.fogDensity = preset.fogDensity * haze * this.fogDensityScale;
    this.weatherState.crosswindMps = preset.crosswindMps * (1 + cloud * 0.4);

    // Ease the rendered fog/rain toward the authoritative state. Fog density
    // spans ~20x between clear and fog presets, so damp in log space
    // (multiplicative steps, ~1.2s time constant); rain damps linearly
    // (~0.8s). weatherState itself is untouched, so gameplay, telemetry and
    // visibility ordering see the target values immediately.
    if (safeDt > 0) {
      const fogAlpha = 1 - Math.exp(-safeDt / 1.2);
      const logCurrent = Math.log(Math.max(this.smoothedFogDensity, 1e-6));
      const logTarget = Math.log(Math.max(this.weatherState.fogDensity, 1e-6));
      this.smoothedFogDensity = Math.exp(logCurrent + (logTarget - logCurrent) * fogAlpha);
      const rainAlpha = 1 - Math.exp(-safeDt / 0.8);
      this.smoothedRainIntensity +=
        (this.weatherState.rainIntensity - this.smoothedRainIntensity) * rainAlpha;
    }
    if (this.scene) {
      this.scene.fogMode = 2; // Babylon exponential squared
      this.scene.fogDensity = this.smoothedFogDensity;
    }

    // 2. Smooth road/terrain wetness accumulation & drying
    const targetWetness =
      this.weatherState.rainIntensity > 0
        ? clamp(this.weatherState.rainIntensity, 0, 1)
        : this.precipitationKind === 'snow' && this.precipitationIntensity > 0
          ? 0.2 // packed-snow sheen, not rain wetness
          : this.weatherState.weather === 'fog'
            ? 0.12
            : 0;

    if (targetWetness > this.wetness) {
      this.wetness = Math.min(targetWetness, this.wetness + safeDt * 0.18);
    } else if (targetWetness < this.wetness) {
      this.wetness = Math.max(targetWetness, this.wetness - safeDt * 0.05);
    }
    this.materials?.setWetness(this.wetness);
    // Vegetation sway follows crosswind: calm clear days barely move,
    // storm gusts thrash the pines.
    this.materials?.setWindStrength(
      clamp(0.45 + this.weatherState.crosswindMps * 0.09, 0.4, 1.5),
    );
    // Advance rockfall dust pool (emission only via burst()).
    this.rockfallDust?.update(safeDt, playerLocalPos, 0, 0, this.wetness);

    // 3. Rain particles centered above player
    this.syncRainParticles(playerLocalPos);

    // 4. Natural storm rockfalls + settling + maintenance response
    const hasPhysics = Boolean(this.scene && this.scene.getPhysicsEngine());

    for (const zone of this.zones.values()) {
      if (zone.status === 'dormant' && this.weatherState.weather === 'storm') {
        const dist = vec3Distance(playerWorldPos, zone.zoneRoadWorldPos);
        if (dist <= zone.spec.triggerRadiusM && dist >= 18) {
          this.triggerRockfall(zone.spec.id);
        }
      }

      if (zone.status === 'falling') {
        zone.elapsedSinceFallingS += safeDt;
        this.rockfallDustTimer -= safeDt;
        if (this.rockfallDustTimer <= 0) {
          this.rockfallDustTimer = 0.22;
          this.burstRockfallDust(zone, 0.55);
        }

        if (hasPhysics) {
          this.syncZoneBoulderWorldPositions(zone);
          if (zone.elapsedSinceFallingS >= 1.6) {
            zone.status = 'blocking';
            zone.elapsedSinceBlockingS = 0;
            this.burstRockfallDust(zone, 1.25);
          }
        } else {
          // Headless or non-physics settle using gravity acceleration + terrain floor clamp + tumble
          const settleT = clamp(zone.elapsedSinceFallingS / 1.0, 0, 1);
          const eased = 1 - Math.pow(1 - settleT, 2);
          const dropT = settleT * settleT;
          for (let i = 0; i < zone.boulders.length; i++) {
            const b = zone.boulders[i];
            const bx = b.startWorldPos.x + (b.targetWorldPos.x - b.startWorldPos.x) * eased;
            const bz = b.startWorldPos.z + (b.targetWorldPos.z - b.startWorldPos.z) * eased;
            const rawY = b.startWorldPos.y + (b.targetWorldPos.y - b.startWorldPos.y) * dropT;
            const floorY = this.heightField
              ? this.heightField.sampleGroundHeight(bx, bz) + b.radiusM * 0.52
              : b.targetWorldPos.y;
            const pos: Vec3 = {
              x: bx,
              y: Math.max(floorY, rawY),
              z: bz,
            };
            zone.boulderPositions[i] = pos;
            if (b.mesh) {
              const local = this.originManager.worldToLocal(pos);
              b.mesh.position.set(local.x, local.y, local.z);
              b.mesh.rotation.x += safeDt * 3.4 * (1 - settleT * 0.7);
              b.mesh.rotation.z += safeDt * 2.1 * (i % 2 === 0 ? 1 : -1) * (1 - settleT * 0.7);
            }
          }
          if (settleT >= 1) {
            zone.status = 'blocking';
            zone.elapsedSinceBlockingS = 0;
            this.burstRockfallDust(zone, 1.25);
          }
        }
      } else if (zone.status === 'blocking') {
        zone.elapsedSinceBlockingS += safeDt;
        if (hasPhysics) {
          this.syncZoneBoulderWorldPositions(zone);
        }

        const work = zone.work ??= dispatch();
        const index = work.removed;
        const step = workStep(work, safeDt, this.roadGraph, zone.spec, zone.boulderPositions,
          this.deadEndRockfallClearTimeoutS, this.weatherState.weather === 'storm');
        if (this.scene && work.phase !== 'dispatch') {
          zone.crane ??= new CraneView(this.scene);
          zone.crane.update(this.originManager, step, work);
        }
        const boulder = zone.boulders[index];
        if (step.target && boulder) {
          const pos = this.originManager.worldToLocal(step.target);
          if (boulder.body && boulder.mesh) {
            if (boulder.body.getMotionType() !== PhysicsMotionType.ANIMATED)
              boulder.body.setMotionType(PhysicsMotionType.ANIMATED);
            driveAnimatedBody(boulder.body, new Vector3(pos.x,pos.y,pos.z),
              boulder.mesh.rotationQuaternion ?? Quaternion.Identity(), safeDt);
          } else {
            zone.boulderPositions[index] = step.target;
            boulder.mesh?.position.set(pos.x,pos.y,pos.z);
          }
        }
        if (work.removed > index && boulder?.body) {
          boulder.body.setMotionType(PhysicsMotionType.DYNAMIC);
          boulder.body.setMassProperties({mass:1250 + index*220});
        }
        if (work.phase === 'reopened') this.clearRockfall(zone.spec.id);
      }
    }
  }

  private burstRockfallDust(zone: RockfallZoneRuntime, strength: number): void {
    if (!this.rockfallDust) return;
    for (const pos of zone.boulderPositions) {
      const local = this.originManager.worldToLocal(pos);
      this.rockfallDust.burst(local, 26, strength);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const unsub of this.unsubscribeCallbacks) {
      unsub();
    }
    this.unsubscribeCallbacks.length = 0;

    for (const zone of this.zones.values()) {
      this.disposeZoneBoulders(zone);
      zone.boulderPositions = [];
    }

    this.rockfallDust?.dispose();
    this.rockfallDust = null;
    if (this.rainParticleSystem) {
      this.rainParticleSystem.stop();
      this.rainParticleSystem.dispose(false);
      this.rainParticleSystem = null;
    }
    if (this.rainTexture) {
      this.rainTexture.dispose();
      this.rainTexture = null;
    }
    if (this.softFlakeTexture) {
      this.softFlakeTexture.dispose();
      this.softFlakeTexture = null;
    }
  }

  private initRainParticleSystem(scene: Scene): void {
    // High-res mipmapped anti-aliased rain-needle texture (no boxy fillRect pixels!)
    const tex = new DynamicTexture('tex-rain-streak', { width: 64, height: 256 }, scene, true);
    tex.hasAlpha = true;
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
    if (ctx) {
      ctx.clearRect(0, 0, 64, 256);
      // Soft feathered atmospheric outer halo
      const halo = ctx.createLinearGradient(32, 0, 32, 256);
      halo.addColorStop(0, 'rgba(215, 228, 244, 0)');
      halo.addColorStop(0.22, 'rgba(215, 228, 244, 0.22)');
      halo.addColorStop(0.75, 'rgba(205, 220, 238, 0.30)');
      halo.addColorStop(1, 'rgba(195, 212, 235, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.ellipse(32, 128, 4.2, 118, 0, 0, Math.PI * 2);
      ctx.fill();
      // Razor-thin motion-blurred teardrop core
      const core = ctx.createLinearGradient(32, 6, 32, 250);
      core.addColorStop(0, 'rgba(235, 244, 255, 0)');
      core.addColorStop(0.32, 'rgba(232, 242, 255, 0.62)');
      core.addColorStop(0.84, 'rgba(220, 234, 248, 0.85)');
      core.addColorStop(1, 'rgba(210, 226, 245, 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.ellipse(32, 130, 1.5, 116, 0, 0, Math.PI * 2);
      ctx.fill();
      tex.update(false);
    }
    this.rainTexture = tex;

    // Soft radial mipmapped texture for snow flakes & canyon dust motes
    const flakeTex = new DynamicTexture('tex-soft-flake', { width: 64, height: 64 }, scene, true);
    flakeTex.hasAlpha = true;
    const fCtx = flakeTex.getContext() as unknown as CanvasRenderingContext2D | null;
    if (fCtx) {
      fCtx.clearRect(0, 0, 64, 64);
      const rg = fCtx.createRadialGradient(32, 32, 2, 32, 32, 28);
      rg.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      rg.addColorStop(0.45, 'rgba(240, 246, 255, 0.55)');
      rg.addColorStop(1, 'rgba(225, 236, 250, 0)');
      fCtx.fillStyle = rg;
      fCtx.beginPath();
      fCtx.arc(32, 32, 28, 0, Math.PI * 2);
      fCtx.fill();
      flakeTex.update(false);
    }
    this.softFlakeTexture = flakeTex;

    const ps = new ParticleSystem('himalayan-rain-particles', 2200, scene);
    ps.particleTexture = tex;
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.billboardMode = ParticleSystem.BILLBOARDMODE_Y;
    ps.emitter = new Vector3(0, 13, 0);
    ps.minEmitBox = new Vector3(-19, 0, -19);
    ps.maxEmitBox = new Vector3(19, 4, 19);
    ps.color1 = new Color4(0.84, 0.90, 0.96, 0.0);
    ps.color2 = new Color4(0.74, 0.82, 0.90, 0.0);
    ps.colorDead = new Color4(0.68, 0.76, 0.86, 0.0);
    // Hair-thin silky streaks instead of fat 28cm ribbons
    ps.minSize = 0.042;
    ps.maxSize = 0.088;
    ps.minScaleY = 9.0;
    ps.maxScaleY = 16.0;
    ps.minLifeTime = 0.42;
    ps.maxLifeTime = 0.72;
    ps.emitRate = 0;
    ps.gravity = new Vector3(0, -34, 0);
    ps.direction1 = new Vector3(-0.7, -30, -0.7);
    ps.direction2 = new Vector3(0.7, -38, 0.7);
    ps.minEmitPower = 1.0;
    ps.maxEmitPower = 1.35;
    ps.updateSpeed = 0.016;
    ps.start();

    this.rainParticleSystem = ps;
  }

  private syncRainParticles(playerLocalPos: Vec3 | null): void {
    const ps = this.rainParticleSystem;
    if (!ps) return;

    if (playerLocalPos && ps.emitter instanceof Vector3) {
      ps.emitter.set(playerLocalPos.x, playerLocalPos.y + 13, playerLocalPos.z);
    }

    const intensity = clamp(
      Math.max(
        this.precipitationKind === 'rain' ? this.smoothedRainIntensity : 0,
        this.precipitationKind === 'none' ? 0 : this.precipitationIntensity,
      ),
      0, 1,
    );
    if (intensity <= 0.01) {
      ps.emitRate = 0;
      ps.color1.a = 0;
      ps.color2.a = 0;
      return;
    }

    const baseRate = this.precipitationKind === 'snow' ? 920 : this.precipitationKind === 'dust' ? 680 : 1850;
    ps.emitRate = Math.round(intensity * baseRate * this.particleMultiplier);
    ps.color1.a = 0.16 + intensity * 0.30;
    ps.color2.a = 0.11 + intensity * 0.24;
    if (this.precipitationKind === 'rain') ps.gravity.x = this.weatherState.crosswindMps * 0.42;
    else if (this.precipitationKind === 'snow') ps.gravity.x = this.weatherState.crosswindMps * 0.12;
  }

  private spawnBouldersAtPositions(
    zone: RockfallZoneRuntime,
    positions: readonly Vec3[],
    settled: boolean,
  ): void {
    const rand = seededRand(hashString(zone.spec.id));
    for (let i = 0; i < positions.length; i++) {
      const radius = 0.65 + rand() * 0.55;
      const pos = { ...positions[i] };
      const boulder = this.createBoulderRuntime(
        zone.spec.id,
        i,
        pos,
        pos,
        radius,
        { x: 0, y: -1, z: 0 },
        settled,
        rand,
      );
      zone.boulders.push(boulder);
    }
  }

  private createBoulderRuntime(
    zoneId: string,
    index: number,
    startWorldPos: Vec3,
    targetWorldPos: Vec3,
    radius: number,
    tumbleDir: Vec3,
    settledStatic: boolean,
    rand: () => number,
  ): BoulderRuntime {
    let mesh: Mesh | null = null;
    let body: PhysicsBody | null = null;
    let shape: PhysicsShape | null = null;
    let unregisterOrigin: (() => void) | null = null;

    if (this.scene) {
      const local = this.originManager.worldToLocal(startWorldPos);
      mesh = MeshBuilder.CreateIcoSphere(
        `rockfall-${zoneId}-${index}`,
        { radius, subdivisions: 2, flat: true, updatable: true },
        this.scene,
      );
      displaceFracturedBoulderVertices(
        mesh,
        hashString(zoneId) * 0.001 + (index + 1) * 4.13,
        (index % 3) as 0 | 1 | 2,
      );
      mesh.receiveShadows = true;
      mesh.position.set(local.x, local.y, local.z);
      mesh.scaling.set(
        0.92 + rand() * 0.42,
        0.78 + rand() * 0.36,
        0.92 + rand() * 0.42,
      );
      mesh.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);

      if (this.materials) {
        mesh.material = this.materials.boulderMaterial;
      }

      if (this.scene.getPhysicsEngine()) {
        try {
          shape = new PhysicsShapeConvexHull(mesh, this.scene);
        } catch {
          shape = new PhysicsShapeBox(
            Vector3.Zero(),
            Quaternion.Identity(),
            new Vector3(radius * 1.6, radius * 1.4, radius * 1.6),
            this.scene,
          );
        }
        shape.material = { friction: 0.85, restitution: 0.12 };

        body = new PhysicsBody(
          mesh,
          settledStatic ? PhysicsMotionType.STATIC : PhysicsMotionType.DYNAMIC,
          false,
          this.scene,
        );
        body.shape = shape;
        if (!settledStatic) {
          body.setMassProperties({ mass: 1250 + index * 220 });
          body.setLinearDamping(0.35);
          body.setAngularDamping(0.45);
          body.setLinearVelocity(
            new Vector3(tumbleDir.x * 2.8, -1.8, tumbleDir.z * 2.8),
          );
        }
      }

      unregisterOrigin = this.originManager.registerDynamicNode(mesh, body);
    }

    return {
      startWorldPos: { ...startWorldPos },
      targetWorldPos: { ...targetWorldPos },
      radiusM: radius,
      mesh,
      body,
      shape,
      unregisterOrigin,
    };
  }

  private syncZoneBoulderWorldPositions(zone: RockfallZoneRuntime): void {
    for (let i = 0; i < zone.boulders.length; i++) {
      const mesh = zone.boulders[i].mesh;
      if (!mesh) continue;
      const world = this.originManager.localToWorld({
        x: mesh.position.x,
        y: mesh.position.y,
        z: mesh.position.z,
      });
      zone.boulderPositions[i] = world;
    }
  }

  private syncAllBoulderWorldPositionsFromMeshes(): void {
    for (const zone of this.zones.values()) {
      if (zone.boulders.length > 0) {
        this.syncZoneBoulderWorldPositions(zone);
      }
    }
  }

  private disposeZoneBoulders(zone: RockfallZoneRuntime): void {
    for (const boulder of zone.boulders) {
      boulder.unregisterOrigin?.();
      boulder.body?.dispose();
      boulder.shape?.dispose();
      boulder.mesh?.dispose(false, false);
    }
    zone.boulders.length = 0;
    zone.crane?.dispose();
    zone.crane = undefined;
    zone.work = undefined;
  }
}
