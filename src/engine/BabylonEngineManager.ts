import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Engine } from '@babylonjs/core/Engines/engine';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Scene } from '@babylonjs/core/scene';
import type { RendererBackend } from '../schemas/index.ts';

export interface BabylonEngineInitOptions {
  forceWebGL2?: boolean;
  antialias?: boolean;
}

export class BabylonEngineManager {
  public readonly engine: AbstractEngine;
  public readonly scene: Scene;
  public readonly backend: RendererBackend;
  private readonly resizeHandler: () => void;
  private disposed = false;

  private constructor(engine: AbstractEngine, scene: Scene, backend: RendererBackend) {
    this.engine = engine;
    this.scene = scene;
    this.backend = backend;

    this.resizeHandler = () => {
      if (!this.disposed) {
        this.engine.resize();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.resizeHandler, { passive: true });
    }
  }

  public static async create(
    canvas: HTMLCanvasElement,
    options: BabylonEngineInitOptions = {},
  ): Promise<BabylonEngineManager> {
    const antialias = options.antialias ?? true;
    const rendererParam =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('renderer')
        : null;
    // Select the renderer before creating the scene so every material/shader uses one backend.
    // WebGPU stays available for explicit validation, but currently fails a fragment-input
    // pipeline limit in this game scene on tested Chromium, so use the verified WebGL2 path by
    // default until that pipeline is fixed. A query override must never silently hide the issue.
    const tryWebGPU = !options.forceWebGL2 && rendererParam === 'webgpu';

    let engine: AbstractEngine | null = null;
    let backend: RendererBackend = 'webgl2';

    if (tryWebGPU && typeof navigator !== 'undefined' && 'gpu' in navigator) {
      try {
        const supported = await WebGPUEngine.IsSupportedAsync;
        if (supported) {
          const webgpu = new WebGPUEngine(canvas, {
            antialias,
            powerPreference: 'high-performance',
            adaptToDeviceRatio: true,
          });
          await webgpu.initAsync();
          engine = webgpu;
          backend = 'webgpu';
        }
      } catch (err) {
        console.warn('[BabylonEngineManager] WebGPU initialization failed, falling back to WebGL2:', err);
        engine = null;
      }
    }

    if (!engine) {
      engine = new Engine(canvas, antialias, {
        preserveDrawingBuffer: false,
        stencil: true,
        powerPreference: 'high-performance',
        antialias,
        adaptToDeviceRatio: true,
      });
      backend = 'webgl2';
    }

    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.05, 0.07, 0.1, 1.0);
    scene.useRightHandedSystem = false;

    return new BabylonEngineManager(engine, scene, backend);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.resizeHandler);
    }
    this.scene.dispose();
    this.engine.dispose();
  }
}
