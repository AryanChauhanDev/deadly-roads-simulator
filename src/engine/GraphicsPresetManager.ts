import { softwareRaster } from '../engine/SoftwareRaster.ts';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import type { Scene } from '@babylonjs/core/scene';
import type { GraphicsPreset } from '../schemas/index.ts';
import type { EventBus } from './EventBus.ts';

export interface GraphicsPresetProfile {
  preset: GraphicsPreset;
  hardwareScalingLevel: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowCascadeCount: number;
  shadowMaxDistanceM: number;
  vegetationDensity: number;
  particleMultiplier: number;
  mirrorRttEnabled: boolean;
  mirrorWidth: number;
  mirrorHeight: number;
  mirrorStaggered: boolean;
  fxaaEnabled: boolean;
  bloomEnabled: boolean;
  acesToneMapping: boolean;
}

export const GRAPHICS_PRESET_PROFILES: Readonly<Record<GraphicsPreset, GraphicsPresetProfile>> = {
  Low: {
    preset: 'Low',
    hardwareScalingLevel: 1.5,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowCascadeCount: 1,
    shadowMaxDistanceM: 45,
    vegetationDensity: 0.25,
    particleMultiplier: 0.3,
    mirrorRttEnabled: false,
    mirrorWidth: 0,
    mirrorHeight: 0,
    mirrorStaggered: false,
    fxaaEnabled: false,
    bloomEnabled: false,
    acesToneMapping: false,
  },
  Medium: {
    preset: 'Medium',
    hardwareScalingLevel: 1.25,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowCascadeCount: 1,
    shadowMaxDistanceM: 60,
    vegetationDensity: 0.55,
    particleMultiplier: 0.6,
    mirrorRttEnabled: true,
    mirrorWidth: 256,
    mirrorHeight: 192,
    mirrorStaggered: true,
    fxaaEnabled: false,
    bloomEnabled: false,
    acesToneMapping: false,
  },
  High: {
    preset: 'High',
    hardwareScalingLevel: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowCascadeCount: 2,
    shadowMaxDistanceM: 100,
    vegetationDensity: 0.85,
    particleMultiplier: 0.85,
    mirrorRttEnabled: true,
    mirrorWidth: 384,
    mirrorHeight: 256,
    mirrorStaggered: false,
    fxaaEnabled: true,
    bloomEnabled: false,
    acesToneMapping: true,
  },
  Ultra: {
    preset: 'Ultra',
    hardwareScalingLevel: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowCascadeCount: 3,
    shadowMaxDistanceM: 140,
    vegetationDensity: 1.0,
    particleMultiplier: 1.0,
    mirrorRttEnabled: true,
    mirrorWidth: 512,
    mirrorHeight: 384,
    mirrorStaggered: false,
    fxaaEnabled: true,
    bloomEnabled: false,
    acesToneMapping: true,
  },
  Cinematic: {
    preset: 'Cinematic',
    hardwareScalingLevel: 0.85,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowCascadeCount: 4,
    shadowMaxDistanceM: 180,
    vegetationDensity: 1.2,
    particleMultiplier: 1.25,
    mirrorRttEnabled: true,
    mirrorWidth: 512,
    mirrorHeight: 384,
    mirrorStaggered: false,
    fxaaEnabled: true,
    bloomEnabled: true,
    acesToneMapping: true,
  },
};

export interface PresetApplyTargets {
  engine: AbstractEngine;
  scene: Scene;
  shadowGenerator?: ShadowGenerator | CascadedShadowGenerator | null;
}

export class GraphicsPresetManager {
  private activePreset: GraphicsPreset;
  private pipeline: DefaultRenderingPipeline | null = null;
  private readonly eventBus?: EventBus;

  constructor(initialPreset: GraphicsPreset = 'High', eventBus?: EventBus) {
    this.activePreset = initialPreset;
    this.eventBus = eventBus;
  }

  public getActivePreset(): GraphicsPreset {
    return this.activePreset;
  }

  public getProfile(preset: GraphicsPreset = this.activePreset): GraphicsPresetProfile {
    return GRAPHICS_PRESET_PROFILES[preset];
  }

  public applyPreset(preset: GraphicsPreset, targets?: PresetApplyTargets): GraphicsPresetProfile {
    this.activePreset = preset;
    const profile = GRAPHICS_PRESET_PROFILES[preset];

    if (targets) {
      const { engine, scene, shadowGenerator } = targets;
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const clampedScaling =
        preset === 'Cinematic' ? Math.max(0.5, profile.hardwareScalingLevel / Math.min(dpr, 2)) : profile.hardwareScalingLevel;

      engine.setHardwareScalingLevel(softwareRaster(engine) ? clampedScaling * 3 : clampedScaling);
      scene.shadowsEnabled = profile.shadowsEnabled;

      if (shadowGenerator) {
        if ('numCascades' in shadowGenerator && typeof shadowGenerator.numCascades === 'number') {
          shadowGenerator.numCascades = Math.max(2, profile.shadowCascadeCount);
          shadowGenerator.shadowMaxZ = profile.shadowMaxDistanceM;
        }
      }

      if (profile.fxaaEnabled || profile.bloomEnabled || profile.acesToneMapping) {
        if (!this.pipeline && scene.activeCamera) {
          this.pipeline = new DefaultRenderingPipeline(
            'deadly-roads-pipeline',
            true,
            scene,
            [scene.activeCamera],
          );
        }
        if (this.pipeline) {
          this.pipeline.fxaaEnabled = profile.fxaaEnabled;
          this.pipeline.bloomEnabled = profile.bloomEnabled;
          this.pipeline.bloomThreshold = 0.78;
          this.pipeline.bloomWeight = 0.28;
          this.pipeline.imageProcessingEnabled = true;
          this.pipeline.imageProcessing.toneMappingEnabled = profile.acesToneMapping;
        }
      } else if (this.pipeline) {
        this.pipeline.fxaaEnabled = false;
        this.pipeline.bloomEnabled = false;
        this.pipeline.imageProcessing.toneMappingEnabled = false;
      }
    }

    this.eventBus?.emit('settings:changed', { preset });
    return profile;
  }

  public dispose(): void {
    this.pipeline?.dispose();
    this.pipeline = null;
  }
}
