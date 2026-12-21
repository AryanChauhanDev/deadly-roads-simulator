import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import type { Scene } from '@babylonjs/core/scene';
import type { PerformanceTelemetry, RendererBackend } from '../schemas/index.ts';

interface PerformanceMemoryLike {
  usedJSHeapSize?: number;
}

const FRAME_BUDGET_MS = 1000 / 60;
const DOWNSCALE_HEADROOM_RATIO = 1.03;
const RESOLUTION_SAMPLE_WINDOW = 60;

export function percentileFrameTime(samples: readonly number[], percentile: number): number {
  if (samples.length === 0) return FRAME_BUDGET_MS;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.max(0, Math.min(sorted.length - 1, Math.ceil(sorted.length * percentile) - 1));
  return sorted[rank];
}

export function getResolutionAdjustmentDirection(
  averageFrameMs: number,
  p95FrameMs: number,
  targetFps: 30 | 60 = 60,
): -1 | 0 | 1 {
  const targetBudgetMs = 1000 / targetFps;
  const downscaleThresholdMs = targetBudgetMs * DOWNSCALE_HEADROOM_RATIO;
  const restoreThresholdMs = targetBudgetMs * 0.9;
  if (averageFrameMs > targetBudgetMs * 1.02 && p95FrameMs > downscaleThresholdMs) return 1;
  if (averageFrameMs < restoreThresholdMs && p95FrameMs < targetBudgetMs) return -1;
  return 0;
}

export class PerformanceGovernor {
  private readonly engine: AbstractEngine;
  private readonly scene: Scene;
  private readonly backend: RendererBackend;
  private readonly instrumentation: SceneInstrumentation;

  private readonly frameWindowMs: number[] = [];
  private readonly maxSamples = 60;
  private lastPhysicsStepMs = 0;
  private lastActiveChunks = 0;
  private resolutionBaseline = 1;
  private currentResolutionScale = 1;
  private framesSinceResolutionDecision = 0;
  private targetFps: 30 | 60 = 60;

  constructor(engine: AbstractEngine, scene: Scene, backend: RendererBackend) {
    this.engine = engine;
    this.scene = scene;
    this.backend = backend;
    this.instrumentation = new SceneInstrumentation(scene);
    this.instrumentation.captureFrameTime = false;
    this.instrumentation.captureRenderTime = true;
  }

  public recordFrame(frameMs: number, physicsStepMs: number, activeChunks: number): void {
    const safeMs = Number.isFinite(frameMs) && frameMs > 0 ? Math.min(frameMs, 250) : 16.67;
    this.frameWindowMs.push(safeMs);
    if (this.frameWindowMs.length > this.maxSamples) {
      this.frameWindowMs.shift();
    }
    this.lastPhysicsStepMs = physicsStepMs;
    this.lastActiveChunks = activeChunks;

    this.framesSinceResolutionDecision++;
    if (this.framesSinceResolutionDecision < RESOLUTION_SAMPLE_WINDOW || this.frameWindowMs.length < RESOLUTION_SAMPLE_WINDOW) {
      return;
    }
    this.framesSinceResolutionDecision = 0;

    const p95FrameMs = percentileFrameTime(this.frameWindowMs, 0.95);
    const averageFrameMs = this.frameWindowMs.reduce((sum, sample) => sum + sample, 0) / this.frameWindowMs.length;
    const direction = getResolutionAdjustmentDirection(averageFrameMs, p95FrameMs, this.targetFps);
    const scaleStep = Math.max(0.05, this.resolutionBaseline * 0.08);
    const maxResolutionScale = Math.min(3, this.resolutionBaseline * 1.5);
    const nextScale = direction > 0
      ? Math.min(maxResolutionScale, this.currentResolutionScale + scaleStep)
      : direction < 0
        ? Math.max(this.resolutionBaseline, this.currentResolutionScale - scaleStep)
        : this.currentResolutionScale;

    if (Math.abs(nextScale - this.currentResolutionScale) >= 0.02) {
      this.currentResolutionScale = nextScale;
      this.engine.setHardwareScalingLevel(nextScale);
    }
  }

  /** Set the selected graphics preset's native-resolution ceiling and reset adaptive scaling. */
  public setResolutionBaseline(hardwareScalingLevel: number): void {
    const safeLevel = Number.isFinite(hardwareScalingLevel)
      ? Math.max(0.35, Math.min(3, hardwareScalingLevel))
      : 1;
    this.resolutionBaseline = safeLevel;
    this.currentResolutionScale = safeLevel;
    this.framesSinceResolutionDecision = 0;
    this.frameWindowMs.length = 0;
    this.engine.setHardwareScalingLevel(safeLevel);
  }

  public setTargetFps(targetFps: 30 | 60): void {
    this.targetFps = targetFps;
    this.framesSinceResolutionDecision = 0;
    this.frameWindowMs.length = 0;
  }

  public getTelemetry(): PerformanceTelemetry {
    const count = this.frameWindowMs.length;
    const avgFrameMs =
      count > 0 ? this.frameWindowMs.reduce((acc, v) => acc + v, 0) / count : 16.67;
    const fps = Math.round((1000 / Math.max(1, avgFrameMs)) * 10) / 10;
    const p95FrameMs = percentileFrameTime(this.frameWindowMs, 0.95);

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
      frameTimeP95Ms: Math.round(p95FrameMs * 100) / 100,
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
    this.instrumentation.dispose();
  }
}
