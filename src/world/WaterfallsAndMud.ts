import '@babylonjs/core/Meshes/thinInstanceMesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { LevelId, RoadSample, Vec3 } from '../schemas/index.ts';
import {
  buildProceduralMudZonesForLevel,
  buildProceduralWaterfallsForLevel,
  getExtremeMapById,
} from './ExtremeMaps100.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import { innerSideSign } from './HeroRouteDetail.ts';
import type { MountainHeightField } from './MountainHeightField.ts';
import type { RoadGraphSampler } from './RoadGraphSampler.ts';

/**
 * Cliffside waterfalls & interactive mud/snow rut zones (M11).
 *
 * - Cliffside Waterfalls (`monsoon-valley`, `himalayan-pass`): multi-layer
 *   curved cascading water ribbons hugging the inner mountain cut wall with
 *   animated scrolling foam UVs, foaming drainage pools, and rising misty
 *   base spray — all batched into <= 3 draw calls with safe NullEngine fallback.
 * - Interactive Mud / Snow-Slush Rut Patches: road-surface sunken rut & sheen
 *   strips along the road spline + `getMudDragAt(worldPos)` data-driven query
 *   returning `{ inMud, depthM, dragMultiplier }` without modifying `src/physics/*`.
 */

export type WaterMudFeatureKind = 'waterfall' | 'mud_patch' | 'snow_rut';

export interface WaterfallFeatureInfo {
  id: string;
  kind: 'waterfall';
  name: string;
  segmentId: string;
  sNorm: number;
  worldPos: Vec3;
  heightM: number;
  widthM: number;
  wallSide: 'left' | 'right';
}

export interface MudRutZoneInfo {
  id: string;
  kind: 'mud_patch' | 'snow_rut';
  name: string;
  segmentId: string;
  sStart: number;
  sEnd: number;
  sNorm: number;
  worldPos: Vec3;
  tangent: Vec3;
  right: Vec3;
  lengthM: number;
  widthM: number;
  maxDepthM: number;
  maxDragMultiplier: number;
}

export type WaterMudFeatureInfo = WaterfallFeatureInfo | MudRutZoneInfo;

export interface MudDragQueryResult {
  inMud: boolean;
  depthM: number;
  dragMultiplier: number;
  kind?: 'mud_patch' | 'snow_rut';
  zoneId?: string | null;
}

interface WaterfallPlacementSpec {
  id: string;
  name: string;
  segmentId: string;
  sNorm: number;
  heightM: number;
  widthM: number;
}

interface MudPlacementSpec {
  id: string;
  kind: 'mud_patch' | 'snow_rut';
  name: string;
  segmentId: string;
  sNorm: number;
  lengthM: number;
  maxDepthM: number;
  maxDragMultiplier: number;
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

/**
 * Detects snow/ice/glacier passes across all 100 maps so they render crisp
 * icy-blue slush ruts rather than brown wet mud patches.
 */
export function isSnowIcePass(levelId: string): boolean {
  if (levelId === 'snow-summit' || levelId === 'sach-pass' || levelId === 'karakoram-glacier') {
    return true;
  }
  const id = levelId.toLowerCase();
  if (/desert|salar|uyuni|atacama|askja|lava|pin-valley-mud|kunzum-mud/.test(id)) {
    return false;
  }
  const meta = getExtremeMapById(levelId);
  if (meta?.season === 'winter') {
    return !/siberia-mud-bog|kolyma|yamal/.test(id);
  }
  return /snow|ice|glacier|frost|blizz|frozen|umling|khunjerab|sela|bum-la|atigun|baralacha|mana|ticlio|westfjords|dochula|gurudongmar|pensi-la|shinku|chang-la|rohtang|khardung|denali|kicking-horse/.test(
    id,
  );
}

const MAX_PASSABLE_DRAG_MULTIPLIER = 2.35;

/**
 * Enhances procedural mud/snow-rut specs on exp-* extreme passes with deeper,
 * longer, per-map surprise stretches (capped at drag 2.35 so 4L + Diff Lock
 * can always crawl through).
 */
function enhanceExtremeMudSpecs(
  levelId: string,
  baseSpecs: readonly MudPlacementSpec[],
): MudPlacementSpec[] {
  if (!levelId.startsWith('exp-')) {
    return baseSpecs.map((s) => ({ ...s }));
  }
  const id = levelId.toLowerCase();
  const meta = getExtremeMapById(levelId);
  const snowPass = isSnowIcePass(levelId);
  const isBog =
    /mud|bog|kolyma|yamal|deosai|deusai|ushguli|thaw|permafrost|peat|pin-valley|kunzum-mud|lachung/.test(
      id,
    );
  const isMonsoon =
    /monsoon|yungas|waterfall|cloud|deluge|ma-pi-leng|o-quy-ho|thrumshing|cherrapunji|dibang|kelok|sapa|manang|munsiyari|milford|trollstigen/.test(
      id,
    ) ||
    meta?.weather === 'storm' ||
    meta?.weather === 'rain';
  const isDeepSnow =
    snowPass &&
    (meta?.weather === 'storm' ||
      meta?.weather === 'fog' ||
      /blizz|glacier|ice|shelf|umling|khunjerab|sela|atigun|baralacha|mana|ticlio|westfjords/.test(id));

  const enhanced: MudPlacementSpec[] = baseSpecs.map((spec) => {
    const rng = seededRand(hashString(`${levelId}:${spec.id}:v2`));
    const sShift = (rng() - 0.5) * 0.14;
    const effectiveKind: 'mud_patch' | 'snow_rut' = snowPass ? 'snow_rut' : spec.kind;

    let lengthM: number;
    let maxDepthM: number;
    let maxDragMultiplier: number;

    if (isBog) {
      lengthM = 40 + rng() * 18;
      maxDepthM = 0.34 + rng() * 0.1;
      maxDragMultiplier = 2.16 + rng() * 0.19;
    } else if (isMonsoon) {
      lengthM = 34 + rng() * 16;
      maxDepthM = 0.29 + rng() * 0.1;
      maxDragMultiplier = 2.0 + rng() * 0.3;
    } else if (isDeepSnow) {
      lengthM = 32 + rng() * 16;
      maxDepthM = 0.28 + rng() * 0.1;
      maxDragMultiplier = 1.96 + rng() * 0.3;
    } else {
      lengthM = 28 + rng() * 14;
      maxDepthM = 0.23 + rng() * 0.1;
      maxDragMultiplier = 1.82 + rng() * 0.32;
    }

    return {
      ...spec,
      kind: effectiveKind,
      sNorm: Math.round(clamp(spec.sNorm + sShift, 0.16, 0.84) * 100) / 100,
      lengthM: Math.round(lengthM * 10) / 10,
      maxDepthM: Math.round(maxDepthM * 100) / 100,
      maxDragMultiplier: Math.round(Math.min(MAX_PASSABLE_DRAG_MULTIPLIER, maxDragMultiplier) * 100) / 100,
    };
  });

  // Add a surprise summit-approach bog/slush stretch on the hardest extreme passes.
  if ((isBog || isMonsoon || isDeepSnow) && enhanced.length < 5) {
    const rng = seededRand(hashString(`${levelId}:summit-mud`));
    const effectiveKind: 'mud_patch' | 'snow_rut' = snowPass ? 'snow_rut' : 'mud_patch';
    enhanced.push({
      id: `${levelId}-mud-summit`,
      kind: effectiveKind,
      name: `${meta?.name ?? levelId} Summit ${snowPass ? 'Slush Trap' : 'Mire Ambush'}`,
      segmentId: 'seg-main-05',
      sNorm: Math.round((0.36 + rng() * 0.26) * 100) / 100,
      lengthM: Math.round((isBog ? 44 : 36) + rng() * 12),
      maxDepthM: Math.round(((isBog ? 0.36 : 0.31) + rng() * 0.08) * 100) / 100,
      maxDragMultiplier: Math.round(Math.min(MAX_PASSABLE_DRAG_MULTIPLIER, (isBog ? 2.22 : 2.08) + rng() * 0.13) * 100) / 100,
    });
  }

  return enhanced;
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

function yawOf(sample: RoadSample): number {
  return Math.atan2(sample.tangent.x, sample.tangent.z);
}

function pitchOf(sample: RoadSample): number {
  const horiz = Math.max(1e-4, Math.hypot(sample.tangent.x, sample.tangent.z));
  return -Math.atan2(sample.tangent.y, horiz);
}

/**
 * Generates a tileable vertical-streaked waterfall foam DynamicTexture.
 * Returns null safely under Babylon NullEngine or headless Node.
 */
function createWaterfallFoamTexture(scene: Scene): DynamicTexture | null {
  if (typeof document === 'undefined' || isNullEngineScene(scene)) {
    return null;
  }
  let tex: DynamicTexture | null = null;
  try {
    tex = new DynamicTexture('m11-waterfall-foam-tex', { width: 128, height: 256 }, scene, true);
    const ctx = tex.getContext();
    if (!ctx) {
      tex.dispose();
      return null;
    }
    ctx.clearRect(0, 0, 128, 256);

    // Translucent cyan-white base veil
    const baseGrad = ctx.createLinearGradient(0, 0, 128, 0);
    baseGrad.addColorStop(0, 'rgba(200, 232, 240, 0.05)');
    baseGrad.addColorStop(0.2, 'rgba(218, 242, 248, 0.56)');
    baseGrad.addColorStop(0.5, 'rgba(244, 252, 255, 0.82)');
    baseGrad.addColorStop(0.8, 'rgba(218, 242, 248, 0.56)');
    baseGrad.addColorStop(1, 'rgba(200, 232, 240, 0.05)');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 128, 256);

    // Vertical frothy cascade ribbons (deterministic pattern so it tiles seamlessly)
    for (let i = 0; i < 34; i++) {
      const x = ((i * 37 + 13) % 108) + 10;
      const y = (i * 53) % 256;
      const w = 3 + (i % 5) * 2.2;
      const h = 42 + (i % 7) * 18;
      const alpha = 0.28 + (i % 4) * 0.14;
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
      ctx.fillRect(x, y, w, h);
      if (y + h > 256) {
        ctx.fillRect(x, y - 256, w, h);
      }
    }

    tex.update(true);
    tex.hasAlpha = true;
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    return tex;
  } catch {
    tex?.dispose();
    return null;
  }
}

/**
 * Soft radial mist plume texture for waterfall base spray.
 */
function createMistSprayTexture(scene: Scene): DynamicTexture | null {
  if (typeof document === 'undefined' || isNullEngineScene(scene)) {
    return null;
  }
  let tex: DynamicTexture | null = null;
  try {
    tex = new DynamicTexture('m11-waterfall-mist-tex', 64, scene, false);
    const ctx = tex.getContext();
    if (!ctx) {
      tex.dispose();
      return null;
    }
    ctx.clearRect(0, 0, 64, 64);
    const grad = ctx.createRadialGradient(32, 34, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(236, 246, 250, 0.72)');
    grad.addColorStop(0.45, 'rgba(215, 234, 242, 0.36)');
    grad.addColorStop(1, 'rgba(205, 226, 238, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, Math.PI * 2);
    ctx.fill();
    tex.update(false);
    tex.hasAlpha = true;
    return tex;
  } catch {
    tex?.dispose();
    return null;
  }
}

const LEVEL_WATERFALLS: Readonly<Partial<Record<LevelId, readonly WaterfallPlacementSpec[]>>> = {
  'monsoon-valley': [
    { id: 'wf-mon-01', name: 'Ghats Upper Cascade', segmentId: 'seg-main-01', sNorm: 0.36, heightM: 18, widthM: 3.4 },
    { id: 'wf-mon-02', name: 'Twin Monsoon Falls', segmentId: 'seg-main-02', sNorm: 0.28, heightM: 22, widthM: 4.2 },
    { id: 'wf-mon-03', name: 'Fern Cut Spillway', segmentId: 'seg-main-02', sNorm: 0.74, heightM: 16, widthM: 2.9 },
    { id: 'wf-mon-04', name: 'Shelter Cliff Torrent', segmentId: 'seg-main-03', sNorm: 0.44, heightM: 24, widthM: 4.6 },
    { id: 'wf-mon-05', name: 'Escarpment Veil Falls', segmentId: 'seg-main-04', sNorm: 0.56, heightM: 19, widthM: 3.6 },
  ],
  'himalayan-pass': [
    { id: 'wf-him-01', name: 'Baltal Snowmelt Cascade', segmentId: 'seg-main-01', sNorm: 0.42, heightM: 17, widthM: 2.8 },
    { id: 'wf-him-02', name: 'Zoji Glacier Spill', segmentId: 'seg-main-02', sNorm: 0.66, heightM: 21, widthM: 3.2 },
    { id: 'wf-him-03', name: 'Chorten Spring Falls', segmentId: 'seg-main-03', sNorm: 0.54, heightM: 15, widthM: 2.6 },
  ],
  'yungas-death-road': [
    { id: 'wf-yun-01', name: 'San Juan Road-Shower Falls', segmentId: 'seg-main-01', sNorm: 0.48, heightM: 24, widthM: 4.4 },
    { id: 'wf-yun-02', name: 'Cloud Abyss Curtain', segmentId: 'seg-main-02', sNorm: 0.62, heightM: 26, widthM: 4.8 },
    { id: 'wf-yun-03', name: 'Yolosa Jungle Spillway', segmentId: 'seg-main-03', sNorm: 0.36, heightM: 20, widthM: 3.8 },
    { id: 'wf-yun-04', name: 'Coroico Veil Cascade', segmentId: 'seg-main-04', sNorm: 0.58, heightM: 22, widthM: 4.0 },
  ],
  'sach-pass': [
    { id: 'wf-sac-01', name: 'Satrundi Glacial Cascade', segmentId: 'seg-main-01', sNorm: 0.44, heightM: 18, widthM: 2.9 },
    { id: 'wf-sac-02', name: 'Bagotu Meltwater Curtain', segmentId: 'seg-main-03', sNorm: 0.52, heightM: 21, widthM: 3.4 },
  ],
  'karakoram-glacier': [
    { id: 'wf-kar-01', name: 'Passu Serac Runoff', segmentId: 'seg-main-02', sNorm: 0.38, heightM: 20, widthM: 3.1 },
    { id: 'wf-kar-02', name: 'Khunjerab Ice-Melt Spill', segmentId: 'seg-main-04', sNorm: 0.64, heightM: 18, widthM: 2.8 },
  ],
};

const LEVEL_MUD_ZONES: Readonly<Record<LevelId, readonly MudPlacementSpec[]>> = {
  'monsoon-valley': [
    { id: 'mud-mon-01', kind: 'mud_patch', name: 'Valley Mire Ruts', segmentId: 'seg-main-01', sNorm: 0.72, lengthM: 34, maxDepthM: 0.32, maxDragMultiplier: 2.1 },
    { id: 'mud-mon-02', kind: 'mud_patch', name: 'Waterfall Washout', segmentId: 'seg-main-02', sNorm: 0.3, lengthM: 38, maxDepthM: 0.34, maxDragMultiplier: 2.15 },
    { id: 'mud-mon-03', kind: 'mud_patch', name: 'Shelter Clay Bog', segmentId: 'seg-main-03', sNorm: 0.46, lengthM: 32, maxDepthM: 0.28, maxDragMultiplier: 1.95 },
    { id: 'mud-mon-04', kind: 'mud_patch', name: 'Switchback Slurry', segmentId: 'seg-main-04', sNorm: 0.55, lengthM: 36, maxDepthM: 0.31, maxDragMultiplier: 2.05 },
  ],
  'himalayan-pass': [
    { id: 'mud-him-01', kind: 'mud_patch', name: 'Lower Meltwater Ruts', segmentId: 'seg-main-01', sNorm: 0.44, lengthM: 26, maxDepthM: 0.22, maxDragMultiplier: 1.72 },
    { id: 'mud-him-02', kind: 'mud_patch', name: 'Monsoon Mud Climb Trench', segmentId: 'seg-main-03', sNorm: 0.36, lengthM: 36, maxDepthM: 0.29, maxDragMultiplier: 1.98 },
    { id: 'mud-him-03', kind: 'mud_patch', name: 'Chorten Thaw Slush', segmentId: 'seg-main-03', sNorm: 0.74, lengthM: 28, maxDepthM: 0.24, maxDragMultiplier: 1.8 },
  ],
  'snow-summit': [
    { id: 'rut-snw-01', kind: 'snow_rut', name: 'Snowline Slush Trench', segmentId: 'seg-main-01', sNorm: 0.38, lengthM: 32, maxDepthM: 0.28, maxDragMultiplier: 1.92 },
    { id: 'rut-snw-02', kind: 'snow_rut', name: 'Cornice Drift Ruts', segmentId: 'seg-main-02', sNorm: 0.62, lengthM: 36, maxDepthM: 0.32, maxDragMultiplier: 2.08 },
    { id: 'rut-snw-03', kind: 'snow_rut', name: 'Whiteout Deep Tracks', segmentId: 'seg-main-04', sNorm: 0.42, lengthM: 34, maxDepthM: 0.3, maxDragMultiplier: 2.0 },
  ],
  'border-checkpoint': [
    { id: 'mud-brd-01', kind: 'mud_patch', name: 'Checkpoint Convoy Ruts', segmentId: 'seg-main-03', sNorm: 0.58, lengthM: 32, maxDepthM: 0.28, maxDragMultiplier: 1.92 },
    { id: 'mud-brd-02', kind: 'mud_patch', name: 'Kargil Thaw Slurry', segmentId: 'seg-main-01', sNorm: 0.44, lengthM: 30, maxDepthM: 0.26, maxDragMultiplier: 1.88 },
    { id: 'mud-brd-03', kind: 'mud_patch', name: 'Picket Clay Trench', segmentId: 'seg-main-04', sNorm: 0.38, lengthM: 34, maxDepthM: 0.29, maxDragMultiplier: 1.96 },
  ],
  'autumn-forest': [
    { id: 'mud-aut-01', kind: 'mud_patch', name: 'Glade Leaf-Mud Ruts', segmentId: 'seg-main-03', sNorm: 0.56, lengthM: 32, maxDepthM: 0.26, maxDragMultiplier: 1.86 },
    { id: 'mud-aut-02', kind: 'mud_patch', name: 'Pine Creek Seepage', segmentId: 'seg-main-01', sNorm: 0.48, lengthM: 28, maxDepthM: 0.24, maxDragMultiplier: 1.8 },
    { id: 'mud-aut-03', kind: 'mud_patch', name: 'Timber Haul Bog', segmentId: 'seg-main-04', sNorm: 0.42, lengthM: 34, maxDepthM: 0.28, maxDragMultiplier: 1.94 },
  ],
  'night-ridge': [
    { id: 'mud-ngt-01', kind: 'mud_patch', name: 'Ford Runout Ruts', segmentId: 'seg-main-01', sNorm: 0.66, lengthM: 30, maxDepthM: 0.26, maxDragMultiplier: 1.86 },
    { id: 'mud-ngt-02', kind: 'mud_patch', name: 'Moonlit Mire Shelf', segmentId: 'seg-main-02', sNorm: 0.36, lengthM: 32, maxDepthM: 0.27, maxDragMultiplier: 1.9 },
    { id: 'mud-ngt-03', kind: 'mud_patch', name: 'Shadow Creek Slush', segmentId: 'seg-main-04', sNorm: 0.58, lengthM: 30, maxDepthM: 0.25, maxDragMultiplier: 1.84 },
  ],
  'desert-canyon': [
    { id: 'mud-des-01', kind: 'mud_patch', name: 'Dry Wash Soft Silt', segmentId: 'seg-main-02', sNorm: 0.52, lengthM: 30, maxDepthM: 0.22, maxDragMultiplier: 1.72 },
    { id: 'mud-des-02', kind: 'mud_patch', name: 'Arroyo Sand Trap', segmentId: 'seg-main-01', sNorm: 0.46, lengthM: 28, maxDepthM: 0.2, maxDragMultiplier: 1.66 },
    { id: 'mud-des-03', kind: 'mud_patch', name: 'Red Mesa Silt Dip', segmentId: 'seg-main-04', sNorm: 0.54, lengthM: 30, maxDepthM: 0.22, maxDragMultiplier: 1.74 },
  ],
  'sach-pass': [
    { id: 'rut-sac-01', kind: 'snow_rut', name: 'Satrundi Melt Slush Trench', segmentId: 'seg-main-01', sNorm: 0.46, lengthM: 34, maxDepthM: 0.3, maxDragMultiplier: 2.02 },
    { id: 'rut-sac-02', kind: 'snow_rut', name: 'Bagotu Cornice Ruts', segmentId: 'seg-main-03', sNorm: 0.5, lengthM: 38, maxDepthM: 0.33, maxDragMultiplier: 2.12 },
    { id: 'rut-sac-03', kind: 'snow_rut', name: 'Pangi Black-Ice Slush', segmentId: 'seg-main-04', sNorm: 0.56, lengthM: 30, maxDepthM: 0.28, maxDragMultiplier: 1.98 },
  ],
  'yungas-death-road': [
    { id: 'mud-yun-01', kind: 'mud_patch', name: 'San Juan Waterfall Washout', segmentId: 'seg-main-01', sNorm: 0.5, lengthM: 36, maxDepthM: 0.31, maxDragMultiplier: 2.06 },
    { id: 'mud-yun-02', kind: 'mud_patch', name: 'Coroico Clay Rut Shelf', segmentId: 'seg-main-02', sNorm: 0.64, lengthM: 38, maxDepthM: 0.33, maxDragMultiplier: 2.14 },
    { id: 'mud-yun-03', kind: 'mud_patch', name: 'Cloud-Mist Mud Trench', segmentId: 'seg-main-03', sNorm: 0.4, lengthM: 34, maxDepthM: 0.3, maxDragMultiplier: 2.0 },
  ],
  'spiti-gorge': [
    { id: 'mud-spi-01', kind: 'mud_patch', name: 'Kaza Flash-Silt Crossing', segmentId: 'seg-main-02', sNorm: 0.44, lengthM: 32, maxDepthM: 0.26, maxDragMultiplier: 1.88 },
    { id: 'mud-spi-02', kind: 'mud_patch', name: 'Losar Loose Shale Trench', segmentId: 'seg-main-04', sNorm: 0.52, lengthM: 34, maxDepthM: 0.28, maxDragMultiplier: 1.94 },
    { id: 'mud-spi-03', kind: 'mud_patch', name: 'Chicham Glacial Seepage', segmentId: 'seg-main-01', sNorm: 0.46, lengthM: 30, maxDepthM: 0.25, maxDragMultiplier: 1.85 },
  ],
  'karakoram-glacier': [
    { id: 'rut-kar-01', kind: 'snow_rut', name: 'Hunza Glacier Moraine Ruts', segmentId: 'seg-main-01', sNorm: 0.42, lengthM: 34, maxDepthM: 0.3, maxDragMultiplier: 2.04 },
    { id: 'rut-kar-02', kind: 'snow_rut', name: 'Khunjerab Drift Trench', segmentId: 'seg-main-03', sNorm: 0.54, lengthM: 38, maxDepthM: 0.34, maxDragMultiplier: 2.15 },
    { id: 'rut-kar-03', kind: 'snow_rut', name: 'Passu Ice-Slush Track', segmentId: 'seg-main-04', sNorm: 0.62, lengthM: 32, maxDepthM: 0.29, maxDragMultiplier: 1.96 },
  ],
  'siberia-mud-bog': [
    { id: 'mud-sib-01', kind: 'mud_patch', name: 'Kolyma Deep Peat Mire', segmentId: 'seg-main-01', sNorm: 0.38, lengthM: 42, maxDepthM: 0.38, maxDragMultiplier: 2.28 },
    { id: 'mud-sib-02', kind: 'mud_patch', name: 'Taiga Permafrost Trench', segmentId: 'seg-main-02', sNorm: 0.5, lengthM: 44, maxDepthM: 0.4, maxDragMultiplier: 2.34 },
    { id: 'mud-sib-03', kind: 'mud_patch', name: 'Aldan Bog Axle-Trap', segmentId: 'seg-main-03', sNorm: 0.46, lengthM: 42, maxDepthM: 0.38, maxDragMultiplier: 2.3 },
    { id: 'mud-sib-04', kind: 'mud_patch', name: 'Yakutsk Thaw Slurry', segmentId: 'seg-main-04', sNorm: 0.54, lengthM: 40, maxDepthM: 0.36, maxDragMultiplier: 2.24 },
  ],
};

/**
 * Appends a curved, multi-layered vertical waterfall ribbon (primary sheet +
 * bright inner core) into shared vertex arrays so every waterfall in the level
 * renders in a single draw call with animated UV scroll.
 */
function appendWaterfallRibbons(
  positions: number[],
  normals: number[],
  uvs: number[],
  colors: number[],
  indices: number[],
  baseWorldPos: Vec3,
  sample: RoadSample,
  innerSign: number,
  origin: Vec3,
  heightM: number,
  widthM: number,
): void {
  const pushLayer = (
    layerWidth: number,
    outwardOffset: number,
    topPullBack: number,
    colorBright: number,
    uTile: number,
  ): void => {
    const rows = 8;
    const cols = 3;
    const baseVertex = positions.length / 3;
    // Normal faces away from inner wall toward the road (-innerSign * sample.right).
    const outX = -innerSign * sample.right.x;
    const outZ = -innerSign * sample.right.z;

    for (let r = 0; r <= rows; r++) {
      const vFrac = r / rows; // 0 = top crest, 1 = splash base
      // Parabolic cascade arc bowing out slightly from cliff face as water drops
      const arcOut = outwardOffset + Math.sin(vFrac * Math.PI * 0.72) * 1.15 - (1 - vFrac) * topPullBack;
      const wy = baseWorldPos.y + (1 - vFrac) * heightM;
      for (let c = 0; c <= cols; c++) {
        const uFrac = c / cols;
        const along = (uFrac - 0.5) * layerWidth;
        // Slight concave pillow toward edges so the sheet reads rounded
        const edgePinch = Math.sin(uFrac * Math.PI) * 0.28;
        const wx = baseWorldPos.x + sample.tangent.x * along + outX * (arcOut + edgePinch);
        const wz = baseWorldPos.z + sample.tangent.z * along + outZ * (arcOut + edgePinch);

        positions.push(wx - origin.x, wy - origin.y, wz - origin.z);
        normals.push(outX, 0.24, outZ);
        uvs.push(uFrac * uTile, vFrac * (heightM / 6.5));

        // Bright whitewater at crest and splash foot, cooler translucent blue mid-fall
        const foamBoost = vFrac < 0.14 || vFrac > 0.82 ? 1.12 : 0.94;
        colors.push(
          clamp(0.76 * colorBright * foamBoost, 0, 1.3),
          clamp(0.9 * colorBright * foamBoost, 0, 1.3),
          clamp(0.96 * colorBright * foamBoost, 0, 1.3),
          1,
        );
      }
    }

    const stride = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = baseVertex + r * stride + c;
        const b = a + 1;
        const d = a + stride;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }
  };

  // Outer translucent cascading veil
  pushLayer(widthM, 0.2, 1.1, 0.96, 1.0);
  // Inner frothy core plume slightly proud of the veil
  pushLayer(widthM * 0.58, 0.48, 0.9, 1.12, 1.4);
}

export class WaterfallsAndMudSystem {
  private root: TransformNode | null = null;
  private levelId: LevelId | null = null;
  private waterfalls: WaterfallFeatureInfo[] = [];
  private mudZones: MudRutZoneInfo[] = [];

  private meshes: Mesh[] = [];
  private materials: PBRMaterial[] = [];
  private foamTexture: DynamicTexture | null = null;
  private mistTexture: DynamicTexture | null = null;
  private waterfallMat: PBRMaterial | null = null;
  private mistMat: PBRMaterial | null = null;
  private mistMesh: Mesh | null = null;
  private usingSnowSlushMat = false;

  private animTimeS = 0;
  private uvScrollV = 0;
  private disposed = false;

  public buildForLevel(
    scene: Scene,
    roadGraph: RoadGraphSampler,
    levelId: LevelId,
    originManager: FloatingOriginManager,
    heightField?: MountainHeightField | null,
  ): readonly WaterMudFeatureInfo[] {
    this.clearBuilt();
    this.disposed = false;
    this.levelId = levelId;
    this.animTimeS = 0;
    this.uvScrollV = 0;

    const origin = originManager.getOriginOffset();
    const root = new TransformNode(`m11-waterfalls-mud-${levelId}`, scene);
    this.root = root;

    this.buildWaterfalls(scene, roadGraph, levelId, origin, root, heightField ?? null);
    this.buildMudZones(scene, roadGraph, levelId, origin, root);

    return this.getFeatures();
  }

  private buildWaterfalls(
    scene: Scene,
    roadGraph: RoadGraphSampler,
    levelId: LevelId,
    origin: Vec3,
    root: TransformNode,
    heightField: MountainHeightField | null,
  ): void {
    const specs = LEVEL_WATERFALLS[levelId] ?? buildProceduralWaterfallsForLevel(levelId);
    if (!specs || specs.length === 0) return;

    const ribbonPos: number[] = [];
    const ribbonNorm: number[] = [];
    const ribbonUvs: number[] = [];
    const ribbonCols: number[] = [];
    const ribbonIdx: number[] = [];

    const poolMatrices: Matrix[] = [];
    const poolColors: number[] = [];
    const mistMatrices: Matrix[] = [];
    const mistColors: number[] = [];

    for (const spec of specs) {
      if (!roadGraph.getSegment(spec.segmentId)) continue;
      const sample = roadGraph.sampleSegment(spec.segmentId, clamp(spec.sNorm, 0.05, 0.95));
      const inner = innerSideSign(sample.cliffSide) || -1;
      const wallOffset = sample.widthM * 0.5 + 3.4;

      const baseX = sample.worldPos.x + sample.right.x * inner * wallOffset;
      const baseZ = sample.worldPos.z + sample.right.z * inner * wallOffset;
      const sampledBaseY = heightField
        ? Math.max(sample.worldPos.y - 0.25, heightField.sampleGroundHeight(baseX, baseZ))
        : sample.worldPos.y;
      const basePos: Vec3 = { x: baseX, y: sampledBaseY, z: baseZ };

      appendWaterfallRibbons(
        ribbonPos,
        ribbonNorm,
        ribbonUvs,
        ribbonCols,
        ribbonIdx,
        basePos,
        sample,
        inner,
        origin,
        spec.heightM,
        spec.widthM,
      );

      // Foaming drainage pool at the foot of the inner cliff wall (strictly off-road)
      const poolOffset = sample.widthM * 0.5 + 2.35;
      const poolX = sample.worldPos.x + sample.right.x * inner * poolOffset;
      const poolZ = sample.worldPos.z + sample.right.z * inner * poolOffset;
      const poolY = sample.worldPos.y + 0.06;
      poolMatrices.push(
        Matrix.Compose(
          new Vector3(spec.widthM * 1.45, 0.16, spec.widthM * 1.15),
          Quaternion.FromEulerAngles(0, yawOf(sample), 0),
          new Vector3(poolX - origin.x, poolY - origin.y, poolZ - origin.z),
        ),
      );
      poolColors.push(0.86, 0.94, 0.98, 1);

      // Layered misty base spray billboards hugging the waterfall foot on the wall side
      const yaw = yawOf(sample) + Math.PI / 2;
      for (let m = 0; m < 3; m++) {
        const along = (m - 1) * (spec.widthM * 0.42);
        const mx = poolX + sample.tangent.x * along - sample.right.x * inner * (0.25 + m * 0.12);
        const mz = poolZ + sample.tangent.z * along - sample.right.z * inner * (0.25 + m * 0.12);
        const my = poolY + 1.45 + (m % 2) * 0.55;
        const size = spec.widthM * (0.95 + (m % 2) * 0.35);
        mistMatrices.push(
          Matrix.Compose(
            new Vector3(size, size * 0.85, 1),
            Quaternion.FromEulerAngles(0, yaw + (m - 1) * 0.22, 0),
            new Vector3(mx - origin.x, my - origin.y, mz - origin.z),
          ),
        );
        mistColors.push(0.92, 0.97, 1.0, 1);
      }

      this.waterfalls.push({
        id: spec.id,
        kind: 'waterfall',
        name: spec.name,
        segmentId: spec.segmentId,
        sNorm: spec.sNorm,
        worldPos: basePos,
        heightM: spec.heightM,
        widthM: spec.widthM,
        wallSide: inner < 0 ? 'left' : 'right',
      });
    }

    if (ribbonPos.length === 0) return;

    // 1. Batched waterfall ribbon mesh (1 draw call for all waterfalls)
    this.foamTexture = createWaterfallFoamTexture(scene);
    const waterfallMat = new PBRMaterial(`mat-m11-waterfalls-${levelId}`, scene);
    waterfallMat.albedoColor = new Color3(0.76, 0.87, 0.94);
    waterfallMat.emissiveColor = new Color3(0.05, 0.08, 0.11);
    waterfallMat.roughness = 0.14;
    waterfallMat.metallic = 0.04;
    waterfallMat.specularIntensity = 0.95;
    waterfallMat.alpha = 0.68;
    waterfallMat.maxSimultaneousLights = 6;
    waterfallMat.backFaceCulling = false;
    waterfallMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    if (this.foamTexture) {
      waterfallMat.albedoTexture = this.foamTexture;
      waterfallMat.useAlphaFromAlbedoTexture = true;
    }
    this.waterfallMat = waterfallMat;
    this.materials.push(waterfallMat);

    const ribbonMesh = new Mesh(`m11-waterfalls-ribbons-${levelId}`, scene);
    const vd = new VertexData();
    vd.positions = ribbonPos;
    vd.normals = ribbonNorm;
    vd.uvs = ribbonUvs;
    vd.colors = ribbonCols;
    vd.indices = ribbonIdx;
    vd.applyToMesh(ribbonMesh, false);
    ribbonMesh.material = waterfallMat;
    ribbonMesh.parent = root;
    ribbonMesh.isPickable = false;
    ribbonMesh.receiveShadows = false;
    ribbonMesh.metadata = { castShadow: false, worldRealism: 'waterfalls' };
    this.meshes.push(ribbonMesh);

    // 2. Foaming splash pools (1 draw call)
    if (poolMatrices.length > 0) {
      const poolMat = new PBRMaterial(`mat-m11-waterfall-pools-${levelId}`, scene);
      poolMat.albedoColor = new Color3(0.58, 0.74, 0.8);
      poolMat.roughness = 0.14;
      poolMat.metallic = 0.06;
      poolMat.alpha = 0.74;
      poolMat.maxSimultaneousLights = 6;
      poolMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      this.materials.push(poolMat);

      const poolMesh = MeshBuilder.CreateCylinder(
        `m11-waterfall-pools-${levelId}`,
        { height: 1, diameter: 1, tessellation: 12 },
        scene,
      );
      poolMesh.material = poolMat;
      for (const m of poolMatrices) poolMesh.thinInstanceAdd(m);
      poolMesh.thinInstanceSetBuffer('color', new Float32Array(poolColors), 4);
      poolMesh.parent = root;
      poolMesh.isPickable = false;
      poolMesh.receiveShadows = true;
      poolMesh.thinInstanceRefreshBoundingInfo();
      this.meshes.push(poolMesh);
    }

    // 3. Misty base spray cards (1 draw call)
    if (mistMatrices.length > 0) {
      this.mistTexture = createMistSprayTexture(scene);
      const mistMat = new PBRMaterial(`mat-m11-waterfall-mist-${levelId}`, scene);
      mistMat.albedoColor = new Color3(0.86, 0.93, 0.97);
      mistMat.emissiveColor = new Color3(0.08, 0.11, 0.13);
      mistMat.roughness = 0.95;
      mistMat.metallic = 0;
      mistMat.alpha = 0.36;
      mistMat.maxSimultaneousLights = 6;
      mistMat.backFaceCulling = false;
      mistMat.disableDepthWrite = true;
      mistMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      if (this.mistTexture) {
        mistMat.albedoTexture = this.mistTexture;
        mistMat.useAlphaFromAlbedoTexture = true;
      }
      this.mistMat = mistMat;
      this.materials.push(mistMat);

      const mistMesh = MeshBuilder.CreatePlane(
        `m11-waterfall-mist-${levelId}`,
        { width: 1, height: 1, sideOrientation: Mesh.DOUBLESIDE },
        scene,
      );
      mistMesh.material = mistMat;
      for (const m of mistMatrices) mistMesh.thinInstanceAdd(m);
      mistMesh.thinInstanceSetBuffer('color', new Float32Array(mistColors), 4);
      mistMesh.parent = root;
      mistMesh.isPickable = false;
      mistMesh.receiveShadows = false;
      mistMesh.thinInstanceRefreshBoundingInfo();
      this.mistMesh = mistMesh;
      this.meshes.push(mistMesh);
    }
  }

  private buildMudZones(
    scene: Scene,
    roadGraph: RoadGraphSampler,
    levelId: LevelId,
    origin: Vec3,
    root: TransformNode,
  ): void {
    const rawSpecs = LEVEL_MUD_ZONES[levelId] ?? buildProceduralMudZonesForLevel(levelId);
    if (!rawSpecs || rawSpecs.length === 0) return;
    const specs = enhanceExtremeMudSpecs(levelId, rawSpecs);
    const isExp = levelId.startsWith('exp-');
    const snowCount = specs.filter((s) => s.kind === 'snow_rut').length;
    const isSnowLevel = isSnowIcePass(levelId) || snowCount >= specs.length - snowCount;
    this.usingSnowSlushMat = isSnowLevel;

    const patchMatrices: Matrix[] = [];
    const patchColors: number[] = [];

    for (const spec of specs) {
      if (!roadGraph.getSegment(spec.segmentId)) continue;
      const segLen = Math.max(1, roadGraph.getSegmentActualLengthM(spec.segmentId));
      const halfSpanS = clamp((spec.lengthM * 0.5) / segLen, 0.0005, 0.16);
      const sStart = clamp(spec.sNorm - halfSpanS, 0.04, 0.92);
      const sEnd = clamp(spec.sNorm + halfSpanS, sStart + 0.001, 0.96);
      const centerS = (sStart + sEnd) * 0.5;
      const centerSample = roadGraph.sampleSegment(spec.segmentId, centerS);
      const actualLen = Math.max(8, (sEnd - sStart) * segLen);
      const patchWidth = Math.max(2.5, centerSample.widthM * 0.84);

      const isSnow = spec.kind === 'snow_rut' || isSnowLevel;
      const baseColor: readonly [number, number, number] = isSnow
        ? [0.62, 0.8, 0.96]
        : [0.27, 0.19, 0.12];
      const bermColor: readonly [number, number, number] = isSnow
        ? [0.84, 0.93, 1.0]
        : [0.36, 0.25, 0.16];

      const stripCount = Math.max(4, Math.round(actualLen / 4.2));
      const stripLen = actualLen / stripCount;
      const stripRng = seededRand(hashString(`${levelId}:${spec.id}:strips`));

      for (let i = 0; i < stripCount; i++) {
        const t = (i + 0.5) / stripCount;
        const s = sStart + (sEnd - sStart) * t;
        const sample = roadGraph.sampleSegment(spec.segmentId, s);
        const yaw = yawOf(sample);
        const pitch = pitchOf(sample);
        const widthFactor = isExp ? 0.78 + stripRng() * 0.12 : 0.82;
        const w = Math.max(2.4, sample.widthM * widthFactor);

        // Churned wet mud / crisp icy-blue slush surface sheet hugging the road crown
        patchMatrices.push(
          Matrix.Compose(
            new Vector3(w, 0.04, stripLen * 1.04),
            Quaternion.FromEulerAngles(pitch, yaw, 0),
            new Vector3(
              sample.worldPos.x - origin.x,
              sample.worldPos.y + 0.025 - origin.y,
              sample.worldPos.z - origin.z,
            ),
          ),
        );
        patchColors.push(baseColor[0], baseColor[1], baseColor[2], 1);

        // Raised churned mud/slush center crown + outer rut berms flanking the twin wheel tracks
        for (const ridgeOffset of [-w * 0.42, 0, w * 0.42]) {
          const rx = sample.worldPos.x + sample.right.x * ridgeOffset;
          const rz = sample.worldPos.z + sample.right.z * ridgeOffset;
          patchMatrices.push(
            Matrix.Compose(
              new Vector3(0.42, 0.09, stripLen * 0.96),
              Quaternion.FromEulerAngles(pitch, yaw, 0),
              new Vector3(rx - origin.x, sample.worldPos.y + 0.045 - origin.y, rz - origin.z),
            ),
          );
          patchColors.push(bermColor[0], bermColor[1], bermColor[2], 1);
        }
      }

      this.mudZones.push({
        id: spec.id,
        kind: isSnow ? 'snow_rut' : 'mud_patch',
        name: spec.name,
        segmentId: spec.segmentId,
        sStart,
        sEnd,
        sNorm: centerS,
        worldPos: { ...centerSample.worldPos },
        tangent: { ...centerSample.tangent },
        right: { ...centerSample.right },
        lengthM: actualLen,
        widthM: patchWidth,
        maxDepthM: spec.maxDepthM,
        maxDragMultiplier: Math.min(MAX_PASSABLE_DRAG_MULTIPLIER, spec.maxDragMultiplier),
      });
    }

    if (patchMatrices.length === 0) return;

    const rutMat = new PBRMaterial(`mat-m11-mud-ruts-${levelId}`, scene);
    rutMat.albedoColor = isSnowLevel ? new Color3(0.74, 0.87, 0.98) : new Color3(0.56, 0.44, 0.32);
    rutMat.roughness = isSnowLevel ? 0.34 : 0.24; // crisp icy slush vs wet glistening mud sheen
    rutMat.metallic = 0.02;
    rutMat.specularIntensity = isSnowLevel ? 0.65 : 0.85;
    rutMat.maxSimultaneousLights = 6;
    if (!isNullEngineScene(scene)) {
      try {
        const prefix = isSnowLevel ? 'snow' : 'mud';
        const base = `${import.meta.env.BASE_URL}textures/cc0/`;
        const diff = new Texture(`${base}${prefix}_diff_512.jpg`, scene);
        const nor = new Texture(`${base}${prefix}_nor_512.jpg`, scene);
        const rough = new Texture(`${base}${prefix}_rough_512.jpg`, scene);
        for (const tex of [diff, nor, rough]) {
          tex.wrapU = Texture.WRAP_ADDRESSMODE;
          tex.wrapV = Texture.WRAP_ADDRESSMODE;
          tex.uScale = 2.0;
          tex.vScale = 2.0;
          tex.anisotropicFilteringLevel = 8;
        }
        rutMat.albedoTexture = diff;
        rutMat.bumpTexture = nor;
        rutMat.bumpTexture.level = isSnowLevel ? 0.72 : 0.9;
        rutMat.metallicTexture = rough;
        rutMat.useRoughnessFromMetallicTextureAlpha = false;
        rutMat.useRoughnessFromMetallicTextureGreen = true;
        rutMat.useMetallnessFromMetallicTextureBlue = false;
      } catch {
        // Fallback to tinted PBR without texture
      }
    }
    this.materials.push(rutMat);

    const rutMesh = MeshBuilder.CreateBox(`m11-mud-rut-patches-${levelId}`, { size: 1 }, scene);
    rutMesh.material = rutMat;
    for (const m of patchMatrices) rutMesh.thinInstanceAdd(m);
    rutMesh.thinInstanceSetBuffer('color', new Float32Array(patchColors), 4);
    rutMesh.parent = root;
    rutMesh.isPickable = false;
    rutMesh.receiveShadows = true;
    rutMesh.metadata = { castShadow: false, worldRealism: 'mudRuts' };
    rutMesh.thinInstanceRefreshBoundingInfo();
    this.meshes.push(rutMesh);
  }

  /**
   * Advances waterfall UV cascade scrolling and misty base-spray pulsing.
   * Safe under Babylon NullEngine / headless tests.
   */
  public update(dt: number): void {
    if (this.disposed) return;
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    this.animTimeS += safeDt;

    // Scroll waterfall foam downward continuously
    this.uvScrollV = (this.uvScrollV - safeDt * 1.45) % 1;
    if (this.foamTexture) {
      this.foamTexture.vOffset = this.uvScrollV;
    }
    if (this.waterfallMat) {
      this.waterfallMat.alpha = 0.74 + Math.sin(this.animTimeS * 3.1) * 0.06;
    }
    if (this.mistMat) {
      this.mistMat.alpha = 0.36 + (Math.sin(this.animTimeS * 2.3) * 0.5 + 0.5) * 0.18;
    }
    if (this.mistMesh) {
      // Gentle vertical mist billow without moving the root world anchor
      this.mistMesh.position.y = Math.sin(this.animTimeS * 1.9) * 0.16;
    }
  }

  /**
   * Data-driven mud/snow-rut drag query in WORLD coordinates (floating-origin
   * invariant). Integrator/gameplay systems can sample this per wheel or chassis
   * without touching `src/physics/*`.
   */
  public getMudDragAt(worldPos: Vec3): MudDragQueryResult {
    if (this.disposed || this.mudZones.length === 0) {
      return { inMud: false, depthM: 0, dragMultiplier: 1.0, zoneId: null };
    }

    let best: MudDragQueryResult = { inMud: false, depthM: 0, dragMultiplier: 1.0, zoneId: null };

    for (const zone of this.mudZones) {
      const dx = worldPos.x - zone.worldPos.x;
      const dy = worldPos.y - zone.worldPos.y;
      const dz = worldPos.z - zone.worldPos.z;
      // Guard against stacked switchbacks directly above/below the mud patch
      if (Math.abs(dy) > 4.5) continue;

      const along = dx * zone.tangent.x + dz * zone.tangent.z;
      const across = dx * zone.right.x + dz * zone.right.z;
      const halfL = zone.lengthM * 0.5;
      const halfW = zone.widthM * 0.5;

      if (Math.abs(along) <= halfL && Math.abs(across) <= halfW) {
        const uAlong = 1 - Math.abs(along) / Math.max(0.01, halfL);
        const uAcross = 1 - Math.abs(across) / Math.max(0.01, halfW);
        // Smooth plateau inside the ruts tapering cleanly at entry/exit
        const weight = clamp(Math.min(1, uAlong * 2.2) * Math.min(1, uAcross * 1.8), 0, 1);
        const depthM = zone.maxDepthM * (0.35 + 0.65 * weight);
        const dragMultiplier = 1 + (zone.maxDragMultiplier - 1) * (0.4 + 0.6 * weight);
        if (!best.inMud || dragMultiplier > best.dragMultiplier) {
          best = {
            inMud: true,
            depthM,
            dragMultiplier,
            kind: zone.kind,
            zoneId: zone.id,
          };
        }
      }
    }

    return best;
  }

  public getLevelId(): LevelId | null {
    return this.levelId;
  }

  public getRootNode(): TransformNode | null {
    return this.root;
  }

  public getAnimationPhase(): { animTimeS: number; uvScrollV: number } {
    return { animTimeS: this.animTimeS, uvScrollV: this.uvScrollV };
  }

  public getWaterfalls(): WaterfallFeatureInfo[] {
    return this.waterfalls.map((wf) => ({ ...wf, worldPos: { ...wf.worldPos } }));
  }

  public getMudZones(): MudRutZoneInfo[] {
    return this.mudZones.map((mz) => ({
      ...mz,
      worldPos: { ...mz.worldPos },
      tangent: { ...mz.tangent },
      right: { ...mz.right },
    }));
  }

  public getFeatures(): WaterMudFeatureInfo[] {
    return [...this.getWaterfalls(), ...this.getMudZones()];
  }

  public isUsingSnowSlushMaterial(): boolean {
    return this.usingSnowSlushMat;
  }

  /** Shifts local mesh root by `-delta` on floating-origin rebase. */
  public rebase(delta: Vec3): void {
    if (this.disposed || !this.root) return;
    const dx = Number.isFinite(delta.x) ? delta.x : 0;
    const dy = Number.isFinite(delta.y) ? delta.y : 0;
    const dz = Number.isFinite(delta.z) ? delta.z : 0;
    this.root.position.x -= dx;
    this.root.position.y -= dy;
    this.root.position.z -= dz;
    this.root.computeWorldMatrix(true);
    for (const mesh of this.meshes) {
      const mat = mesh.computeWorldMatrix(true);
      mesh.getBoundingInfo?.()?.update?.(mat);
    }
  }

  private clearBuilt(): void {
    for (const m of this.meshes) m.dispose(false, false);
    this.meshes = [];
    for (const mat of this.materials) {
      mat.albedoTexture?.dispose();
      mat.bumpTexture?.dispose();
      mat.metallicTexture?.dispose();
      mat.dispose();
    }
    this.materials = [];
    this.foamTexture?.dispose();
    this.foamTexture = null;
    this.mistTexture?.dispose();
    this.mistTexture = null;
    this.waterfallMat = null;
    this.mistMat = null;
    this.mistMesh = null;
    this.usingSnowSlushMat = false;
    this.waterfalls = [];
    this.mudZones = [];
    if (this.root) {
      this.root.dispose(false, true);
      this.root = null;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearBuilt();
    this.levelId = null;
  }
}
