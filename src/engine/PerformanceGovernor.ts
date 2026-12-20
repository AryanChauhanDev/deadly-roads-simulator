import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import type { Scene } from '@babylonjs/core/scene';
import type { PerformanceTelemetry, RendererBackend } from '../schemas/index.ts';
import { summarizeFramePacing } from './frameTiming.ts';

interface PerformanceMemoryLike {
  usedJSHeapSize?: number;
}

export interface DynamicResolutionOptions {
  /**
   * Target frame interval in ms. Must match the display/frame cap: 16.67
   * for 60 fps, 33.33 when a 30 fps mode caps rendering (otherwise the
   * governor would chase an unreachable target and stay downscaled).
   */
  targetFrameMs?: number;
  /**
   * Hard ceiling for hardwareScalingLevel while downscaling (higher =
   * lower resolution). Defaults to min(2.0, baseline * 1.75).
   */
  maxHardwareScalingLevel?: number;
}

export interface DynamicResolutionState {
  enabled: boolean;
  /** Preset hardwareScalingLevel the governor may never go below (sharper). */
  baselineHardwareScalingLevel: number;
  currentHardwareScalingLevel: number;
  emaFrameMs: number;
  targetFrameMs: number;
}

const DYNAMIC_RESOLUTION_WARMUP_FRAMES = 3;
const DYNAMIC_RESOLUTION_DOWNSCALE_COOLDOWN_S = 0.8;
const DYNAMIC_RESOLUTION_UPSCALE_COOLDOWN_S = 2.5;
/**
 * Sharpness floor (2026-12-19 blur fix): the old governor could crush
 * Medium on a Retina Mac to hardwareScaling 2.5 = 0.4 effective pixels per
 * CSS pixel (5x upscale to native) — the "very blurry" report. Resolution
 * is now the LAST lever: max scaling is baseline*1.35, and never past an
 * absolute effective-ratio floor of 0.8 for presets that start at >=1.0
 * effective (scaling <= 1.25), or 0.6 for Low (scaling <= 1.67).
 */
export function sharpnessFloorMaxScaling(baseline: number): number {
  const b = Number.isFinite(baseline) && baseline > 0 ? baseline : 1;
  const absoluteCap = b <= 1 ? 1.25 : 1.67;
  return Math.max(b, Math.min(b * 1.35, absoluteCap));
}
/** Sustained overload before resolution may step (post/mirror/shadow ladder goes first). */
const LADDER_FIRST_DELAY_S = 3.2;

export class PerformanceGovernor {
  private readonly engine: AbstractEngine;
  private readonly scene: Scene;
  private readonly backend: RendererBackend;
  private readonly instrumentation: SceneInstrumentation;

  private readonly frameWindowMs: number[] = [];
  private readonly maxSamples = 120;
  private sumFrameMs = 0;
  private nextFrameIndex = 0;
  private skipNextFrame = false;
  private readonly onVisibilityChange = () => this.resetFrameWindow(true);

  private resetFrameWindow(skipNextFrame = false): void {
    this.frameWindowMs.length = 0;
    this.sumFrameMs = 0;
    this.nextFrameIndex = 0;
    this.skipNextFrame = skipNextFrame;
  }
  private lastPhysicsStepMs = 0;
  private lastActiveChunks = 0;

  // Dynamic resolution is opt-in and off by default; nothing below runs
  // until setDynamicResolutionEnabled(true) is called.
  private dynamicResolutionEnabled = false;
  private dynamicBaselineScaling = 1;
  private dynamicMaxScaling = 2;
  private dynamicMaxScalingRatio = 1.25;
  private dynamicMaxScalingCap = 1.25;
  private dynamicLastAppliedScaling = 1;
  private dynamicTargetFrameMs = 1000 / 60;
  // Presented-frame pacing target (the FPS lock). Separate from the
  // dynamic-resolution target: with frame generation active, presented
  // frames arrive at the 60 FPS lock while real renders get a 33.3 ms
  // budget, and pacing telemetry must keep reporting against the lock.
  private pacingTargetFrameMs = 1000 / 60;
  private dynamicEmaFrameMs = 1000 / 60;
  private dynamicWarmupFrames = 0;
  private dynamicCooldownS = 0;
  /** Fired (throttled) while EMA stays >30% over budget: step post ladder down. */
  public onSustainedOverload: (() => void) | null = null;
  /** Fired (throttled) while EMA is comfortably under budget: step ladder up. */
  public onSustainedHeadroom: (() => void) | null = null;
  private overloadCooldownS = 0;
  private headroomS = 0;
  private overloadSustainedS = 0;

  constructor(engine: AbstractEngine, scene: Scene, backend: RendererBackend) {
    this.engine = engine;
    this.scene = scene;
    this.backend = backend;
    this.instrumentation = new SceneInstrumentation(scene);
    this.instrumentation.captureFrameTime = false;
    this.instrumentation.captureRenderTime = true;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  /**
   * @param frameMs presented-frame interval (drives FPS/pacing telemetry)
   * @param renderedFrameMs interval between real scene renders, when it
   * differs from the presented interval (frame generation). Dynamic
   * resolution judges load by this, so it targets the rendered budget
   * instead of fighting frame generation back to native 60.
   */
  public recordFrame(
    frameMs: number,
    physicsStepMs: number,
    activeChunks: number,
    renderedFrameMs?: number,
  ): void {
    this.lastPhysicsStepMs = physicsStepMs;
    this.lastActiveChunks = activeChunks;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (this.skipNextFrame) {
      this.skipNextFrame = false;
      return;
    }
    if (!Number.isFinite(frameMs) || frameMs <= 0) return;
    // Keep true hitches in telemetry; only the scaling controller sees a
    // bounded sample, so an isolated stall cannot poison its EMA.
    const expired = this.frameWindowMs[this.nextFrameIndex] ?? 0;
    this.frameWindowMs[this.nextFrameIndex] = frameMs;
    this.sumFrameMs += frameMs - expired;
    this.nextFrameIndex = (this.nextFrameIndex + 1) % this.maxSamples;

    if (this.dynamicResolutionEnabled && renderedFrameMs !== -1) {
      const loadMs =
        renderedFrameMs !== undefined && Number.isFinite(renderedFrameMs) && renderedFrameMs > 0
          ? renderedFrameMs
          : frameMs;
      this.updateDynamicResolution(Math.min(loadMs, 250));
    }
  }

  /**
   * Enable/disable dynamic resolution. When enabling, the engine's current
   * hardwareScalingLevel (i.e. the active graphics preset's) becomes the
   * baseline: the governor only ever downscales from there under sustained
   * load and recovers back toward it, never sharper than the preset.
   * Disabling restores the baseline resolution.
   */
  public setDynamicResolutionEnabled(
    enabled: boolean,
    options: DynamicResolutionOptions = {},
  ): void {
    if (enabled) {
      this.dynamicTargetFrameMs =
        options.targetFrameMs !== undefined &&
        Number.isFinite(options.targetFrameMs) &&
        options.targetFrameMs > 0
          ? options.targetFrameMs
          : 1000 / 60;
      this.setDynamicResolutionBaseline(this.engine.getHardwareScalingLevel(), options);
      this.dynamicResolutionEnabled = true;
      return;
    }

    const wasEnabled = this.dynamicResolutionEnabled;
    this.dynamicResolutionEnabled = false;
    if (wasEnabled && this.engine.getHardwareScalingLevel() !== this.dynamicBaselineScaling) {
      this.engine.setHardwareScalingLevel(this.dynamicBaselineScaling);
    }
  }

  /**
   * Record a new preset baseline after GraphicsPresetManager.applyPreset
   * changed the hardware scaling. Resets the EMA/cooldown so the governor
   * re-measures at the new resolution instead of reacting to stale frames.
   * Does not change the engine's current scaling.
   */
  public setDynamicResolutionBaseline(
    baselineHardwareScalingLevel: number,
    options: DynamicResolutionOptions = {},
  ): void {
    const baseline =
      Number.isFinite(baselineHardwareScalingLevel) && baselineHardwareScalingLevel > 0
        ? baselineHardwareScalingLevel
        : 1;
    this.dynamicBaselineScaling = baseline;
    if (
      options.maxHardwareScalingLevel !== undefined &&
      Number.isFinite(options.maxHardwareScalingLevel)
    ) {
      const max = Math.max(baseline, options.maxHardwareScalingLevel);
      this.dynamicMaxScalingRatio = max / baseline;
      this.dynamicMaxScalingCap = max;
    } else {
      const cap = sharpnessFloorMaxScaling(baseline);
      this.dynamicMaxScalingRatio = cap / baseline;
      this.dynamicMaxScalingCap = cap;
    }
    this.dynamicMaxScaling = Math.max(
      baseline,
      Math.min(this.dynamicMaxScalingCap, baseline * this.dynamicMaxScalingRatio),
    );
    this.dynamicLastAppliedScaling = this.engine.getHardwareScalingLevel();
    if (
      options.targetFrameMs !== undefined &&
      Number.isFinite(options.targetFrameMs) &&
      options.targetFrameMs > 0
    ) {
      this.dynamicTargetFrameMs = options.targetFrameMs;
    }
    this.resetFrameWindow();
    this.dynamicEmaFrameMs = this.dynamicTargetFrameMs;
    this.dynamicWarmupFrames = DYNAMIC_RESOLUTION_WARMUP_FRAMES;
    this.dynamicCooldownS = 0;
  }

  /**
   * Retarget dynamic resolution without touching the preset baseline
   * (frame generation toggling between a 16.7 ms native budget and a
   * 33.3 ms rendered budget). Resets the EMA/warmup so the governor
   * re-measures under the new budget instead of reacting to stale frames.
   */
  public setDynamicResolutionTargetMs(targetFrameMs: number): void {
    if (!Number.isFinite(targetFrameMs) || targetFrameMs <= 0) return;
    if (Math.abs(targetFrameMs - this.dynamicTargetFrameMs) < 0.01) return;
    this.dynamicTargetFrameMs = targetFrameMs;
    this.dynamicEmaFrameMs = targetFrameMs;
    this.dynamicWarmupFrames = DYNAMIC_RESOLUTION_WARMUP_FRAMES;
    this.dynamicCooldownS = 0;
  }

  /** Presented-frame pacing target for telemetry (1000 / FPS lock). */
  public setPacingTargetMs(targetFrameMs: number): void {
    if (Number.isFinite(targetFrameMs) && targetFrameMs > 0) {
      this.pacingTargetFrameMs = targetFrameMs;
    }
  }

  public getDynamicResolutionState(): DynamicResolutionState {
    return {
      enabled: this.dynamicResolutionEnabled,
      baselineHardwareScalingLevel: this.dynamicBaselineScaling,
      currentHardwareScalingLevel: this.engine.getHardwareScalingLevel(),
      emaFrameMs: Math.round(this.dynamicEmaFrameMs * 100) / 100,
      targetFrameMs: this.dynamicTargetFrameMs,
    };
  }

  private updateDynamicResolution(frameMs: number): void {
    // If something else changed the scaling (GraphicsPresetManager.applyPreset
    // on a preset switch), adopt it as the new baseline instead of fighting
    // the preset manager back toward the stale one.
    const applied = this.engine.getHardwareScalingLevel();
    if (Math.abs(applied - this.dynamicLastAppliedScaling) > 1e-4) {
      this.dynamicBaselineScaling = applied;
      this.dynamicMaxScaling = Math.max(
        applied,
        Math.min(this.dynamicMaxScalingCap, applied * this.dynamicMaxScalingRatio),
      );
      this.dynamicLastAppliedScaling = applied;
      this.dynamicEmaFrameMs = this.dynamicTargetFrameMs;
      this.dynamicWarmupFrames = DYNAMIC_RESOLUTION_WARMUP_FRAMES;
      this.dynamicCooldownS = 0;
      return;
    }

    // EMA over ~24 frames; frameMs is the rAF interval, so at a vsync cap
    // it cannot drop below the target — the upscale threshold therefore sits
    // just above target, with a wide hysteresis band (1.12 vs 1.02) and longer
    // cooldown than downscaling to prevent resolution oscillation.
    this.dynamicEmaFrameMs += (frameMs - this.dynamicEmaFrameMs) * 0.12;
    this.dynamicCooldownS = Math.max(0, this.dynamicCooldownS - frameMs / 1000);

    this.overloadCooldownS = Math.max(0, this.overloadCooldownS - frameMs / 1000);
    if (this.dynamicEmaFrameMs > this.dynamicTargetFrameMs * 1.15) {
      this.headroomS = 0;
      this.overloadSustainedS += frameMs / 1000;
      if (this.overloadCooldownS <= 0 && this.onSustainedOverload) {
        this.onSustainedOverload();
        this.overloadCooldownS = 0.8;
      }
    } else if (this.dynamicEmaFrameMs < this.dynamicTargetFrameMs * 1.02) {
      this.overloadSustainedS = 0;
      this.headroomS += frameMs / 1000;
      if (this.headroomS > 10 && this.onSustainedHeadroom) {
        this.onSustainedHeadroom();
        this.headroomS = 0;
      }
    } else {
      this.headroomS = 0;
      this.overloadSustainedS = Math.max(0, this.overloadSustainedS - frameMs / 1000);
    }

    if (this.dynamicWarmupFrames > 0) {
      this.dynamicWarmupFrames--;
      return;
    }
    if (this.dynamicCooldownS > 0) return;

    const current = this.engine.getHardwareScalingLevel();
    const downscaleThreshold = this.dynamicTargetFrameMs * 1.12;
    const upscaleThreshold = this.dynamicTargetFrameMs * 1.02;

    const severe = this.dynamicEmaFrameMs > this.dynamicTargetFrameMs * 2.2;
    if (
      this.dynamicEmaFrameMs > downscaleThreshold &&
      current < this.dynamicMaxScaling &&
      (severe || this.overloadSustainedS >= LADDER_FIRST_DELAY_S)
    ) {
      // Ladder-first: mirror rate -> SSAO/cascades -> bloom/foliage/casters ->
      // mirrors off get 3.2 s to rescue frame time before a single resolution
      // step; severe overload (>2.2x budget) may step immediately, but only
      // gently and never past the sharpness floor above.
      const step = severe ? 1.12 : this.dynamicEmaFrameMs > this.dynamicTargetFrameMs * 1.25 ? 1.08 : 1.05;
      const next = Math.min(this.dynamicMaxScaling, current * step);
      this.dynamicLastAppliedScaling = next;
      this.engine.setHardwareScalingLevel(next);
      this.dynamicCooldownS = DYNAMIC_RESOLUTION_DOWNSCALE_COOLDOWN_S;
    } else if (
      this.dynamicEmaFrameMs < upscaleThreshold &&
      current > this.dynamicBaselineScaling
    ) {
      const next = Math.max(this.dynamicBaselineScaling, current / 1.08);
      this.dynamicLastAppliedScaling = next;
      this.engine.setHardwareScalingLevel(next);
      this.dynamicCooldownS = DYNAMIC_RESOLUTION_UPSCALE_COOLDOWN_S;
    }
  }

  public getTelemetry(): PerformanceTelemetry {
    const count = this.frameWindowMs.length;
    const avgFrameMs = count > 0 ? this.sumFrameMs / count : 0;
    const fps = avgFrameMs > 0 ? Math.round((1000 / Math.max(1, avgFrameMs)) * 10) / 10 : 0;

    let activeVertices = 0;
    const activeMeshes = this.scene.getActiveMeshes();
    for (let i = 0; i < activeMeshes.length; i++) {
      const mesh = activeMeshes.data[i];
      if (mesh && typeof mesh.getTotalVertices === 'function') {
        activeVertices += mesh.getTotalVertices();
      }
    }

    const perfWithMem =
      typeof performance !== 'undefined'
        ? (performance as Performance & { memory?: PerformanceMemoryLike })
        : undefined;
    const usedBytes = perfWithMem?.memory?.usedJSHeapSize;
    const jsHeapUsedMb =
      typeof usedBytes === 'number' ? Math.round((usedBytes / (1024 * 1024)) * 10) / 10 : null;

    return {
      rendererBackend: this.backend,
      fps,
      frameMs: Math.round(avgFrameMs * 100) / 100,
      framePacing: summarizeFramePacing(this.frameWindowMs, this.pacingTargetFrameMs),
      physicsStepMs: Math.round(this.lastPhysicsStepMs * 100) / 100,
      drawCalls: Math.round(this.instrumentation.drawCallsCounter.current),
      activeVertices,
      activeChunks: this.lastActiveChunks,
      dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      hardwareScaling: this.engine.getHardwareScalingLevel(),
      jsHeapUsedMb,
    };
  }

  public dispose(): void {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.instrumentation.dispose();
  }
}
