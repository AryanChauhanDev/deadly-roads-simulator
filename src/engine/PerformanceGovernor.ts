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
/** Overload must last this long before anything is cut: a hitch is not a trend. */
const OVERLOAD_CONFIRM_S = 0.4;
/**
 * Longer frames are stalls (shader compiles, chunk loads), not render cost.
 * They used to read as overload, and every step taken in answer compiled more
 * shaders, so Cinematic lost all its effects within seconds of loading.
 */
const STALL_FRAME_MS = 100;
/** This many stalls in a row means the machine really is that slow. */
const STALL_RUN_IS_LOAD = 8;
/** Time after a stall or a quality change during which load is not judged. */
const SETTLE_S = 1.2;
/**
 * At a vsync cap the frame interval cannot show how much headroom there is,
 * so quality can only be restored by trying. A try that brings the overload
 * back within this window failed, and doubles the wait before the next one.
 */
const RECOVERY_VERDICT_S = 8;
const RECOVERY_WAIT_MIN_S = 10;
const RECOVERY_WAIT_MAX_S = 240;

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
  /**
   * Fired while EMA stays over budget: step the effect ladder down. Return
   * false when no step was left, so resolution goes next.
   */
  public onSustainedOverload: (() => boolean | void) | null = null;
  /**
   * Fired while EMA stays under budget: step the ladder up. Return false when
   * no effect was left to restore, so resolution recovers instead.
   */
  public onSustainedHeadroom: (() => boolean | void) | null = null;
  private settleS = 0;
  private stallRun = 0;
  private headroomS = 0;
  private overloadSustainedS = 0;
  private recoveryWaitS = RECOVERY_WAIT_MIN_S;
  private sinceRecoveryS = Infinity;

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
    this.overloadSustainedS = 0;
    this.headroomS = 0;
    this.settleS = SETTLE_S;
    this.recoveryWaitS = RECOVERY_WAIT_MIN_S;
    this.sinceRecoveryS = Infinity;
  }

  /** True once resolution already sits at the sharpness floor. */
  public isResolutionExhausted(): boolean {
    return this.engine.getHardwareScalingLevel() >= this.dynamicMaxScaling - 1e-3;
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

    // EMA over ~24 frames; a single stall counts as three slow frames at most.
    const dtS = frameMs / 1000;
    const target = this.dynamicTargetFrameMs;
    this.sinceRecoveryS += dtS;
    this.stallRun = frameMs > STALL_FRAME_MS ? this.stallRun + 1 : 0;
    if (this.stallRun > 0 && this.stallRun < STALL_RUN_IS_LOAD) {
      return;
    }
    this.dynamicEmaFrameMs += (Math.min(frameMs, target * 3) - this.dynamicEmaFrameMs) * 0.12;
    this.dynamicCooldownS = Math.max(0, this.dynamicCooldownS - dtS);
    if (this.settleS > 0) {
      this.settleS -= dtS;
      return;
    }

    if (this.dynamicEmaFrameMs > target * 1.07) {
      this.overloadSustainedS += dtS;
    } else if (this.dynamicEmaFrameMs < target * 1.03) {
      this.overloadSustainedS = 0;
      this.headroomS += dtS;
    } else {
      this.overloadSustainedS = Math.max(0, this.overloadSustainedS - dtS);
    }

    if (this.dynamicWarmupFrames > 0) {
      this.dynamicWarmupFrames--;
      return;
    }

    const current = this.engine.getHardwareScalingLevel();
    if (this.overloadSustainedS >= OVERLOAD_CONFIRM_S) {
      this.headroomS = 0;
      if (this.sinceRecoveryS < RECOVERY_VERDICT_S) {
        this.recoveryWaitS = Math.min(RECOVERY_WAIT_MAX_S, this.recoveryWaitS * 2);
        this.sinceRecoveryS = Infinity;
      }
      // Rendering more pixels than the CSS size is the cheapest thing to give
      // up, so supersampled presets shrink first and keep their effects.
      // Presets at 1:1 step effects first; resolution follows once those are
      // spent, or at once under severe load.
      const load = this.dynamicEmaFrameMs / target;
      const canShrink = !this.isResolutionExhausted();
      const supersampling = this.dynamicBaselineScaling < 1 && canShrink;
      const ladderStepped =
        !supersampling && this.onSustainedOverload !== null && this.onSustainedOverload() !== false;
      if (ladderStepped) {
        this.settleS = SETTLE_S;
        this.overloadSustainedS = 0;
      }
      if (canShrink && this.dynamicCooldownS <= 0 && (!ladderStepped || load > 2.2)) {
        // Cost follows pixel count, i.e. the square of the scaling level.
        const step = Math.min(1.25, Math.max(1.05, Math.sqrt(load)));
        this.applyScaling(Math.min(this.dynamicMaxScaling, current * step));
        this.settleS = SETTLE_S;
        this.overloadSustainedS = 0;
        this.dynamicCooldownS = DYNAMIC_RESOLUTION_DOWNSCALE_COOLDOWN_S;
      }
    } else if (
      this.sinceRecoveryS >= RECOVERY_VERDICT_S &&
      this.sinceRecoveryS < Infinity &&
      this.dynamicEmaFrameMs <= target * 1.03
    ) {
      this.recoveryWaitS = RECOVERY_WAIT_MIN_S; // the last restore held
      this.sinceRecoveryS = Infinity;
    } else if (this.headroomS >= this.recoveryWaitS) {
      this.headroomS = 0;
      if (this.onSustainedHeadroom && this.onSustainedHeadroom() !== false) {
        this.settleS = SETTLE_S;
        this.sinceRecoveryS = 0;
      } else if (current > this.dynamicBaselineScaling) {
        this.applyScaling(Math.max(this.dynamicBaselineScaling, current / 1.12));
        this.sinceRecoveryS = 0;
      }
    }
  }

  private applyScaling(level: number): void {
    this.dynamicLastAppliedScaling = level;
    this.engine.setHardwareScalingLevel(level);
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
