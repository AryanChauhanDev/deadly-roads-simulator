import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import '@babylonjs/core/Particles/particleSystemComponent';
import type { Scene } from '@babylonjs/core/scene';
import type { GraphicsPreset, LevelSpec, Vec3 } from '../schemas/index.ts';

/**
 * Camera-anchored snowfall & blowing-spindrift system (M11).
 *
 * Uses up to two lightweight Babylon ParticleSystems sharing one procedural
 * soft-radial snowflake DynamicTexture:
 *   1. Primary falling flakes anchored above/upwind of the active camera.
 *   2. Low-altitude blowing drift (spindrift) sweeping across the road shelf
 *      on Medium+ presets when wind or intensity is present.
 *
 * Safe under Babylon NullEngine / headless Node test runs: texture & GPU
 * particle setup degrades gracefully while keeping preset budgets, wind drift
 * vectors, enabled gating, and floating-origin rebase fully deterministic.
 */

export const SNOWFALL_PRESET_BUDGETS: Readonly<Record<GraphicsPreset, number>> = {
  Low: 320,
  Medium: 650,
  High: 1100,
  Ultra: 1750,
  Cinematic: 2400,
};

const PRESET_DRIFT_SCALE: Readonly<Record<GraphicsPreset, number>> = {
  Low: 0.72,
  Medium: 0.88,
  High: 1.0,
  Ultra: 1.12,
  Cinematic: 1.24,
};

const PRESET_SPINDRIFT_SHARE: Readonly<Record<GraphicsPreset, number>> = {
  Low: 0,
  Medium: 0.14,
  High: 0.2,
  Ultra: 0.24,
  Cinematic: 0.28,
};

export interface SnowfallSystemOptions {
  initialPreset?: GraphicsPreset;
  enabled?: boolean;
  /** Half-width/depth of the camera-anchored snowfall volume in metres. */
  emitterHalfExtentM?: number;
  /** Vertical spawn height above the camera in metres. */
  emitterHeightOffsetM?: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function isNullEngineScene(scene: Scene): boolean {
  const engine = scene.getEngine();
  if (!engine) return true;
  const ctorName = engine.constructor?.name ?? '';
  const className = typeof engine.getClassName === 'function' ? engine.getClassName() : '';
  const desc = (engine as { description?: string }).description ?? '';
  const name = engine.name ?? '';
  return (
    ctorName === 'NullEngine' ||
    className === 'NullEngine' ||
    /null/i.test(name) ||
    /null/i.test(desc)
  );
}

/**
 * Helper for integrators: returns true when a level should activate
 * SnowfallSystem (snow precipitation, winter season, or Snow Summit).
 */
export function shouldEnableSnowfall(
  level: Pick<LevelSpec, 'precipitation' | 'season' | 'id'>,
): boolean {
  return level.precipitation === 'snow' || level.season === 'winter' || level.id === 'snow-summit';
}

/**
 * Builds a 64x64 soft radial snowflake DynamicTexture with a subtle 6-spoke
 * ice-crystal highlight. Returns null safely under NullEngine / non-DOM envs.
 */
function createProceduralSnowflakeTexture(scene: Scene): DynamicTexture | null {
  if (typeof document === 'undefined' || isNullEngineScene(scene)) {
    return null;
  }
  let tex: DynamicTexture | null = null;
  try {
    tex = new DynamicTexture('m11-snowflake-radial-tex', 64, scene, false);
    const ctx = tex.getContext();
    if (!ctx) {
      tex.dispose();
      return null;
    }
    ctx.clearRect(0, 0, 64, 64);

    // Soft radial puff base
    const grad = ctx.createRadialGradient(32, 32, 1.5, 32, 32, 29);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    grad.addColorStop(0.32, 'rgba(242, 248, 255, 0.82)');
    grad.addColorStop(0.68, 'rgba(220, 236, 255, 0.28)');
    grad.addColorStop(1, 'rgba(210, 230, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, Math.PI * 2);
    ctx.fill();

    // Subtle 6-pointed crystalline shimmer in the core
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 1.6;
    for (let spoke = 0; spoke < 6; spoke++) {
      const ang = (spoke * Math.PI) / 3;
      const r = 16;
      ctx.beginPath();
      ctx.moveTo(32, 32);
      ctx.lineTo(32 + Math.cos(ang) * r, 32 + Math.sin(ang) * r);
      ctx.stroke();
    }

    tex.update(false);
    tex.hasAlpha = true;
    return tex;
  } catch {
    tex?.dispose();
    return null;
  }
}

export class SnowfallSystem {
  private readonly scene: Scene | null;
  private readonly emitterHalfExtentM: number;
  private readonly emitterHeightOffsetM: number;

  private flakeTexture: DynamicTexture | null = null;
  private primarySystem: ParticleSystem | null = null;
  private driftSystem: ParticleSystem | null = null;

  private enabled: boolean;
  private preset: GraphicsPreset;
  private intensity = 0;
  private activeFlakeBudget = 0;
  private elapsedS = 0;
  private disposed = false;
  private seededCameraPos: Vec3 | null = null;

  private emitterPosition: Vec3 = { x: 0, y: 14, z: 0 };
  private lastWindVec: Vec3 = { x: 0, y: 0, z: 0 };
  private driftVelocity: Vec3 = { x: 0, y: -1.8, z: 0 };

  constructor(scene: Scene | null, options: SnowfallSystemOptions = {}) {
    this.scene = scene;
    this.preset = options.initialPreset ?? 'High';
    this.enabled = options.enabled ?? true;
    this.emitterHalfExtentM = clamp(options.emitterHalfExtentM ?? 26, 8, 60);
    this.emitterHeightOffsetM = clamp(options.emitterHeightOffsetM ?? 14, 4, 32);

    if (this.scene) {
      this.initParticleSystems(this.scene);
    }
  }

  private initParticleSystems(scene: Scene): void {
    this.flakeTexture = createProceduralSnowflakeTexture(scene);
    // In NullEngine/Node headless tests skip GPU ParticleSystem creation if no texture/WebGL.
    if (!this.flakeTexture) {
      return;
    }

    const maxCapacity = SNOWFALL_PRESET_BUDGETS.Cinematic;
    const primary = new ParticleSystem('m11-snowfall-primary', maxCapacity, scene);
    primary.particleTexture = this.flakeTexture;
    primary.emitter = new Vector3(0, this.emitterHeightOffsetM, 0);
    // Span vertically from below camera eye-level up to overhead so newly
    // emitted flakes immediately populate the viewport on frame 1 and after teleports.
    primary.minEmitBox = new Vector3(
      -this.emitterHalfExtentM * 0.85,
      -(this.emitterHeightOffsetM + 3.0),
      -this.emitterHalfExtentM * 0.85,
    );
    primary.maxEmitBox = new Vector3(
      this.emitterHalfExtentM * 0.85,
      4.0,
      this.emitterHalfExtentM * 0.85,
    );
    primary.color1 = new Color4(1.0, 1.0, 1.0, 0.0);
    primary.color2 = new Color4(0.92, 0.96, 1.0, 0.0);
    primary.colorDead = new Color4(0.86, 0.93, 1.0, 0.0);
    primary.minSize = 0.14;
    primary.maxSize = 0.34;
    primary.minScaleX = 0.85;
    primary.maxScaleX = 1.2;
    primary.minScaleY = 0.85;
    primary.maxScaleY = 1.15;
    primary.minLifeTime = 2.6;
    primary.maxLifeTime = 5.0;
    primary.emitRate = 0;
    primary.gravity = new Vector3(0, -1.1, 0);
    primary.direction1 = new Vector3(-1.2, -1.8, -1.2);
    primary.direction2 = new Vector3(1.2, -2.8, 1.2);
    primary.minEmitPower = 0.7;
    primary.maxEmitPower = 1.35;
    primary.minAngularSpeed = -1.4;
    primary.maxAngularSpeed = 1.4;
    primary.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    primary.updateSpeed = 0.016;
    primary.preWarmCycles = this.enabled ? 24 : 0;
    primary.preWarmStepOffset = 2;
    primary.start();
    this.primarySystem = primary;

    // Secondary low-altitude blowing spindrift layer sweeping near the road surface.
    const driftCapacity = Math.round(maxCapacity * 0.35);
    const drift = new ParticleSystem('m11-snowfall-spindrift', driftCapacity, scene);
    drift.particleTexture = this.flakeTexture;
    drift.emitter = new Vector3(0, 1.6, 0);
    drift.minEmitBox = new Vector3(-this.emitterHalfExtentM * 0.65, -1.2, -this.emitterHalfExtentM * 0.65);
    drift.maxEmitBox = new Vector3(this.emitterHalfExtentM * 0.65, 3.2, this.emitterHalfExtentM * 0.65);
    drift.color1 = new Color4(0.98, 0.99, 1.0, 0.0);
    drift.color2 = new Color4(0.9, 0.95, 1.0, 0.0);
    drift.colorDead = new Color4(0.84, 0.91, 0.99, 0.0);
    drift.minSize = 0.16;
    drift.maxSize = 0.38;
    drift.minLifeTime = 1.2;
    drift.maxLifeTime = 2.4;
    drift.emitRate = 0;
    drift.gravity = new Vector3(0, -0.35, 0);
    drift.direction1 = new Vector3(-2.0, -0.35, -1.4);
    drift.direction2 = new Vector3(2.0, 0.45, 1.4);
    drift.minEmitPower = 0.9;
    drift.maxEmitPower = 1.6;
    drift.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    drift.updateSpeed = 0.016;
    drift.preWarmCycles = this.enabled ? 16 : 0;
    drift.preWarmStepOffset = 2;
    drift.start();
    this.driftSystem = drift;
  }

  public setEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.activeFlakeBudget = 0;
      this.silenceParticleSystems();
    } else {
      this.recomputeActiveBudget();
      this.syncParticleSystems();
    }
  }

  public isEnabled(): boolean {
    return this.enabled && !this.disposed;
  }

  public getCurrentPreset(): GraphicsPreset {
    return this.preset;
  }

  public getPresetMaxBudget(preset: GraphicsPreset = this.preset): number {
    return SNOWFALL_PRESET_BUDGETS[preset] ?? SNOWFALL_PRESET_BUDGETS.High;
  }

  public getActiveFlakeBudget(): number {
    if (this.disposed || !this.enabled) return 0;
    return this.activeFlakeBudget;
  }

  public getDriftVelocity(): Vec3 {
    return { ...this.driftVelocity };
  }

  public getEmitterPosition(): Vec3 {
    return { ...this.emitterPosition };
  }

  public getLastIntensity(): number {
    return this.intensity;
  }

  public getLastWindVec(): Vec3 {
    return { ...this.lastWindVec };
  }

  /**
   * Updates camera-anchored snowfall emitters, drift velocity, and flake budget.
   * `cameraPos` is in LOCAL Babylon scene coordinates (floating-origin relative).
   */
  public update(
    dt: number,
    cameraPos: Vec3,
    intensity: number,
    windVec: Vec3 = { x: 0, y: 0, z: 0 },
    preset?: GraphicsPreset,
  ): void {
    if (this.disposed) return;
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    this.elapsedS += safeDt;

    if (preset && preset in SNOWFALL_PRESET_BUDGETS) {
      this.preset = preset;
    }

    this.intensity = Number.isFinite(intensity) ? clamp01(intensity) : 0;
    const wx = Number.isFinite(windVec.x) ? windVec.x : 0;
    const wy = Number.isFinite(windVec.y) ? windVec.y : 0;
    const wz = Number.isFinite(windVec.z) ? windVec.z : 0;
    this.lastWindVec = { x: wx, y: wy, z: wz };

    // Natural alpine wind-gust swirl layered onto the base wind vector.
    const driftScale = PRESET_DRIFT_SCALE[this.preset];
    const gustPhase = this.elapsedS * 0.72;
    const gustMag = 0.35 + this.intensity * 0.65;
    const gustX = Math.sin(gustPhase) * gustMag * 0.6;
    const gustZ = Math.cos(gustPhase * 0.83 + 1.1) * gustMag * 0.5;
    const fallSpeed = -(1.45 + this.intensity * 1.25) + wy * 0.35;

    this.driftVelocity = {
      x: wx * driftScale + gustX,
      y: Math.min(-0.45, fallSpeed),
      z: wz * driftScale + gustZ,
    };

    // Anchor volume upwind of the camera so falling flakes sweep into view.
    const upwindLeadS = 0.85;
    const cx = Number.isFinite(cameraPos.x) ? cameraPos.x : 0;
    const cy = Number.isFinite(cameraPos.y) ? cameraPos.y : 0;
    const cz = Number.isFinite(cameraPos.z) ? cameraPos.z : 0;
    this.emitterPosition = {
      x: cx - clamp(wx * upwindLeadS, -12, 12),
      y: cy + this.emitterHeightOffsetM,
      z: cz - clamp(wz * upwindLeadS, -12, 12),
    };

    this.recomputeActiveBudget();
    const shouldBurst =
      this.enabled &&
      this.activeFlakeBudget > 0 &&
      (this.seededCameraPos === null ||
        Math.hypot(
          cx - this.seededCameraPos.x,
          cy - this.seededCameraPos.y,
          cz - this.seededCameraPos.z,
        ) > 22);
    this.syncParticleSystems(shouldBurst);
    if (shouldBurst) {
      this.seededCameraPos = { x: cx, y: cy, z: cz };
    }
  }

  /** Shifts local emitter coordinates on floating-origin rebase. */
  public rebase(delta: Vec3): void {
    if (this.disposed) return;
    const dx = Number.isFinite(delta.x) ? delta.x : 0;
    const dy = Number.isFinite(delta.y) ? delta.y : 0;
    const dz = Number.isFinite(delta.z) ? delta.z : 0;

    this.emitterPosition = {
      x: this.emitterPosition.x - dx,
      y: this.emitterPosition.y - dy,
      z: this.emitterPosition.z - dz,
    };

    if (this.primarySystem && this.primarySystem.emitter instanceof Vector3) {
      this.primarySystem.emitter.x -= dx;
      this.primarySystem.emitter.y -= dy;
      this.primarySystem.emitter.z -= dz;
    }
    if (this.driftSystem && this.driftSystem.emitter instanceof Vector3) {
      this.driftSystem.emitter.x -= dx;
      this.driftSystem.emitter.y -= dy;
      this.driftSystem.emitter.z -= dz;
    }
  }

  private recomputeActiveBudget(): void {
    if (!this.enabled || this.intensity <= 0.005) {
      this.activeFlakeBudget = 0;
      return;
    }
    const maxBudget = SNOWFALL_PRESET_BUDGETS[this.preset];
    // Minimum gentle flurry floor when intensity > 0.005, scaling linearly to full preset budget.
    const scaled = Math.round(maxBudget * (0.12 + 0.88 * this.intensity));
    this.activeFlakeBudget = clamp(scaled, 1, maxBudget);
  }

  private silenceParticleSystems(): void {
    if (this.primarySystem) {
      this.primarySystem.emitRate = 0;
      this.primarySystem.color1.a = 0;
      this.primarySystem.color2.a = 0;
    }
    if (this.driftSystem) {
      this.driftSystem.emitRate = 0;
      this.driftSystem.color1.a = 0;
      this.driftSystem.color2.a = 0;
    }
  }

  private syncParticleSystems(burstSeed = false): void {
    if (!this.enabled || this.activeFlakeBudget <= 0) {
      this.silenceParticleSystems();
      return;
    }

    const driftShare = PRESET_SPINDRIFT_SHARE[this.preset];
    const primaryBudget = Math.round(this.activeFlakeBudget * (1 - driftShare));
    const driftBudget = this.activeFlakeBudget - primaryBudget;

    if (this.primarySystem) {
      if (this.primarySystem.emitter instanceof Vector3) {
        this.primarySystem.emitter.set(
          this.emitterPosition.x,
          this.emitterPosition.y,
          this.emitterPosition.z,
        );
      }
      // Avg lifetime ~3.8 s -> emitRate = budget / avgLifeTime keeps live count within budget.
      this.primarySystem.emitRate = Math.max(1, Math.round(primaryBudget / 3.6));
      const alpha = clamp(0.56 + this.intensity * 0.39, 0.56, 0.95);
      this.primarySystem.color1.a = alpha;
      this.primarySystem.color2.a = alpha * 0.85;
      this.primarySystem.gravity.set(
        this.driftVelocity.x * 0.45,
        -0.9 - this.intensity * 0.55,
        this.driftVelocity.z * 0.45,
      );
      const spread = 0.85 + this.intensity * 0.75;
      this.primarySystem.direction1.set(
        this.driftVelocity.x - spread,
        this.driftVelocity.y - 0.6,
        this.driftVelocity.z - spread,
      );
      this.primarySystem.direction2.set(
        this.driftVelocity.x + spread,
        this.driftVelocity.y + 0.45,
        this.driftVelocity.z + spread,
      );
      if (burstSeed) {
        for (let i = 0; i < 20; i++) {
          this.primarySystem.animate(true);
        }
      }
    }

    if (this.driftSystem) {
      if (this.driftSystem.emitter instanceof Vector3) {
        this.driftSystem.emitter.set(
          this.emitterPosition.x,
          this.emitterPosition.y - this.emitterHeightOffsetM + 1.4,
          this.emitterPosition.z,
        );
      }
      const windSpeed = Math.hypot(this.lastWindVec.x, this.lastWindVec.z);
      const driftActive = driftBudget > 0 && (windSpeed > 0.35 || this.intensity > 0.25);
      if (driftActive) {
        this.driftSystem.emitRate = Math.max(1, Math.round(driftBudget / 1.6));
        const alpha = clamp(0.38 + this.intensity * 0.42, 0.38, 0.8);
        this.driftSystem.color1.a = alpha;
        this.driftSystem.color2.a = alpha * 0.8;
        this.driftSystem.direction1.set(
          this.driftVelocity.x * 1.45 - 0.8,
          -0.35,
          this.driftVelocity.z * 1.45 - 0.8,
        );
        this.driftSystem.direction2.set(
          this.driftVelocity.x * 1.75 + 0.8,
          0.55,
          this.driftVelocity.z * 1.75 + 0.8,
        );
        if (burstSeed) {
          for (let i = 0; i < 12; i++) {
            this.driftSystem.animate(true);
          }
        }
      } else {
        this.driftSystem.emitRate = 0;
        this.driftSystem.color1.a = 0;
        this.driftSystem.color2.a = 0;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;
    this.activeFlakeBudget = 0;

    if (this.primarySystem) {
      this.primarySystem.stop();
      this.primarySystem.dispose(false);
      this.primarySystem = null;
    }
    if (this.driftSystem) {
      this.driftSystem.stop();
      this.driftSystem.dispose(false);
      this.driftSystem = null;
    }
    if (this.flakeTexture) {
      this.flakeTexture.dispose();
      this.flakeTexture = null;
    }
  }
}
