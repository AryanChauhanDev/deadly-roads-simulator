import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import type { Scene } from '@babylonjs/core/scene';
import type { PerformanceTelemetry, RendererBackend } from '../schemas/index.ts';

interface PerformanceMemoryLike {
  usedJSHeapSize?: number;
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
  private renderedVertices = 0;
  private renderedDrawCalls = 0;

  constructor(engine: AbstractEngine, scene: Scene, backend: RendererBackend) {
    this.engine = engine;
    this.scene = scene;
    this.backend = backend;
    this.instrumentation = new SceneInstrumentation(scene);
    this.instrumentation.captureFrameTime = false;
    this.instrumentation.captureRenderTime = true;
  }

  public recordFrame(frameMs: number, physicsStepMs: number, activeChunks: number): void {
    if (Number.isFinite(frameMs) && frameMs > 0) {
      this.frameWindowMs.push(frameMs);
      if (this.frameWindowMs.length > this.maxSamples) this.frameWindowMs.shift();
    }
    this.lastPhysicsStepMs = physicsStepMs;
    this.lastActiveChunks = activeChunks;
    // Babylon clears the active mesh list when streamed meshes are disposed.
    // Read both counters immediately after scene.render(), including zeroes.
    this.renderedDrawCalls = Math.round(this.instrumentation.drawCallsCounter.current);
    this.renderedVertices = 0;
    const activeMeshes = this.scene.getActiveMeshes();
    for (let i = 0; i < activeMeshes.length; i++) {
      this.renderedVertices += activeMeshes.data[i].getTotalVertices();
    }
  }

  public getTelemetry(): PerformanceTelemetry {
    const count = this.frameWindowMs.length;
    const avgFrameMs = count ? this.frameWindowMs.reduce((sum, ms) => sum + ms, 0) / count : 0;
    const fps = avgFrameMs ? Math.round(10000 / avgFrameMs) / 10 : 0;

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
      physicsStepMs: Math.round(this.lastPhysicsStepMs * 100) / 100,
      drawCalls: this.renderedDrawCalls,
      activeVertices: this.renderedVertices,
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
