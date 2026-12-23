import '@babylonjs/core/Meshes/thinInstanceMesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { LevelId, RoadSample, SurfaceType, Vec3 } from '../schemas/index.ts';
import { buildProceduralHazardsForLevel, getExtremeMapById } from './ExtremeMaps100.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import { innerSideSign } from './HeroRouteDetail.ts';
import type { MountainHeightField } from './MountainHeightField.ts';
import { displaceFracturedBoulderVertices } from './MountainDisasterDirector.ts';
import type { RoadGraphSampler } from './RoadGraphSampler.ts';

/**
 * Tactical off-road hazard set-pieces & winch anchor system (v0.9.9).
 *
 * Designed after proven hardcore off-road references:
 *   - 'black_ice_sheet'     (SnowRunner Imandra): glossy low-friction ice slab
 *                           flush across the shelf; AWD + Diff-Lock recover grip.
 *   - 'boulder_chicane'     (BeamNG / Expeditions): alternating landslide rock
 *                           piles pinching left then right while leaving a weaving
 *                           >= 3.0 m clean slalom channel.
 *   - 'cliff_washout_pinch' (ETS2 Kirkenes / Yungas): eroded outer cliff lip with
 *                           broken timber cribbing below the lip and inner hazard
 *                           chevrons; outer third pulls toward the abyss.
 *   - 'corduroy_mud_trap'   (SnowRunner Taymyr / MudRunner): deep mire trench
 *                           crossed by an inner timber corduroy log track rewarding
 *                           precise line choice or 4L + Diff-Lock crawling.
 *   - 'ridge_gale_saddle'   (Alaskan / SnowRunner ridges): tall wind poles with
 *                           whipping amber pennants and sinusoidal crosswind gusts.
 *
 * Visual geometry is thin-instanced (<= 5 batched meshes, `isPickable = false`,
 * ZERO cliff guardrails/safety walls, NullEngine-safe fallback).
 */

export type TacticalHazardKind =
  | 'black_ice_sheet'
  | 'boulder_chicane'
  | 'cliff_washout_pinch'
  | 'corduroy_mud_trap'
  | 'ridge_gale_saddle';

export interface TacticalHazardPlacement {
  id: string;
  kind: TacticalHazardKind;
  name: string;
  segmentId: string;
  sNorm: number;
  lengthM: number;
  /** 1 (punishing) .. 1.5 (extreme) intensity scalar. */
  severity?: number;
}

export interface TacticalHazardInfo {
  id: string;
  kind: TacticalHazardKind;
  name: string;
  segmentId: string;
  sStart: number;
  sEnd: number;
  sNorm: number;
  worldPos: Vec3;
  tangent: Vec3;
  right: Vec3;
  cliffSide: RoadSample['cliffSide'];
  lengthM: number;
  widthM: number;
  severity: number;
  advisory: string;
  hasCliffGuardrail: false;
}

export interface WinchAnchorPoint {
  id: string;
  hazardId: string;
  label: string;
  worldPos: Vec3;
  side: 'left' | 'right';
}

export interface DrivetrainFlags {
  awd: boolean;
  diffLock: boolean;
  lowRange: boolean;
}

export interface TacticalHazardQueryResult {
  active: boolean;
  hazardId: string | null;
  kind: TacticalHazardKind | null;
  name: string | null;
  advisory: string | null;
  /** True when the player is riding the rewarded tactical line (corduroy logs, clean chicane slot, inner wall). */
  inCleanLine: boolean;
  /** Multiplies weather surfaceFrictionMultiplier (<= 1.0). */
  frictionMultiplier: number;
  /** Equivalent viscous fluid depth fed into hydrodynamic drag (0 = dry). */
  equivalentFluidDepthM: number;
  /** Added crosswind / camber pull in m/s (positive = +right). */
  lateralGustMps: number;
  /** Camera/chassis suspension rumble intensity multiplier (0..1.2). */
  rumbleAmp: number;
  /** Optional surface override ('mud' | 'rock') for tyres, dust & audio. */
  surfaceOverride: SurfaceType | null;
}

export const HAZARD_ADVISORIES: Readonly<Record<TacticalHazardKind, string>> = {
  black_ice_sheet: 'BLACK ICE SHEET — Ease throttle & engage AWD + LOCK',
  boulder_chicane: 'LANDSLIDE BOULDER CHICANE — Weave clean channel',
  cliff_washout_pinch: 'CLIFF WASHOUT PINCH — Hug inner mountain wall',
  corduroy_mud_trap: 'CORDUROY MUD TRAP — Ride inner logs or use 4L + LOCK',
  ridge_gale_saddle: 'EXPOSED GALE SADDLE — Counter-steer crosswind gusts',
};

export const LEVEL_TACTICAL_HAZARDS: Readonly<Record<LevelId, readonly TacticalHazardPlacement[]>> = {
  'himalayan-pass': [
    { id: 'him-hz-01', kind: 'boulder_chicane', name: 'Zoji Scree Chicane', segmentId: 'seg-main-01', sNorm: 0.24, lengthM: 46, severity: 1.1 },
    { id: 'him-hz-02', kind: 'cliff_washout_pinch', name: 'Baltal Cliff Washout', segmentId: 'seg-main-02', sNorm: 0.31, lengthM: 42, severity: 1.2 },
    { id: 'him-hz-03', kind: 'corduroy_mud_trap', name: 'Monsoon Corduroy Mire', segmentId: 'seg-main-03', sNorm: 0.56, lengthM: 44, severity: 1.15 },
    { id: 'him-hz-04', kind: 'ridge_gale_saddle', name: 'Summit Saddle Gale', segmentId: 'seg-main-05', sNorm: 0.66, lengthM: 54, severity: 1.2 },
    { id: 'him-hz-05', kind: 'boulder_chicane', name: 'Bypass Scree Slalom', segmentId: 'seg-alt-ridge', sNorm: 0.52, lengthM: 44, severity: 1.15 },
  ],
  'border-checkpoint': [
    { id: 'brd-hz-01', kind: 'boulder_chicane', name: 'Kargil Rockfall Chicane', segmentId: 'seg-main-01', sNorm: 0.28, lengthM: 44, severity: 1.2 },
    { id: 'brd-hz-02', kind: 'cliff_washout_pinch', name: 'Picket Ledge Washout', segmentId: 'seg-main-02', sNorm: 0.62, lengthM: 44, severity: 1.3 },
    { id: 'brd-hz-03', kind: 'corduroy_mud_trap', name: 'Convoy Mud Corduroy', segmentId: 'seg-main-03', sNorm: 0.42, lengthM: 42, severity: 1.18 },
    { id: 'brd-hz-04', kind: 'ridge_gale_saddle', name: 'Frontier Ridge Gust', segmentId: 'seg-main-04', sNorm: 0.72, lengthM: 52, severity: 1.25 },
  ],
  'desert-canyon': [
    { id: 'des-hz-01', kind: 'boulder_chicane', name: 'Slot-Canyon Boulder Slalom', segmentId: 'seg-main-01', sNorm: 0.30, lengthM: 46, severity: 1.1 },
    { id: 'des-hz-02', kind: 'cliff_washout_pinch', name: 'Arroyo Rim Washout', segmentId: 'seg-main-02', sNorm: 0.64, lengthM: 44, severity: 1.15 },
    { id: 'des-hz-03', kind: 'corduroy_mud_trap', name: 'Flash-Silt Corduroy Crossing', segmentId: 'seg-main-03', sNorm: 0.48, lengthM: 40, severity: 1.05 },
    { id: 'des-hz-04', kind: 'ridge_gale_saddle', name: 'Mesa Crosswind Blast', segmentId: 'seg-main-05', sNorm: 0.58, lengthM: 56, severity: 1.15 },
  ],
  'snow-summit': [
    { id: 'snw-hz-01', kind: 'black_ice_sheet', name: 'Khardung Black-Ice Hairpin', segmentId: 'seg-main-01', sNorm: 0.26, lengthM: 48, severity: 1.25 },
    { id: 'snw-hz-02', kind: 'cliff_washout_pinch', name: 'Glacier Cornice Washout', segmentId: 'seg-main-02', sNorm: 0.66, lengthM: 44, severity: 1.28 },
    { id: 'snw-hz-03', kind: 'ridge_gale_saddle', name: 'Whiteout Gale Saddle', segmentId: 'seg-main-03', sNorm: 0.48, lengthM: 56, severity: 1.32 },
    { id: 'snw-hz-04', kind: 'black_ice_sheet', name: 'Changthang Ice-Slab Sheet', segmentId: 'seg-main-05', sNorm: 0.44, lengthM: 50, severity: 1.3 },
  ],
  'monsoon-valley': [
    { id: 'mon-hz-01', kind: 'boulder_chicane', name: 'Ghat Landslide Chicane', segmentId: 'seg-main-01', sNorm: 0.22, lengthM: 46, severity: 1.15 },
    { id: 'mon-hz-02', kind: 'cliff_washout_pinch', name: 'Torrent Lip Washout', segmentId: 'seg-main-02', sNorm: 0.46, lengthM: 44, severity: 1.22 },
    { id: 'mon-hz-03', kind: 'corduroy_mud_trap', name: 'Laterite Corduroy Bog', segmentId: 'seg-main-03', sNorm: 0.34, lengthM: 46, severity: 1.25 },
    { id: 'mon-hz-04', kind: 'ridge_gale_saddle', name: 'Escarpment Storm Gust', segmentId: 'seg-main-04', sNorm: 0.72, lengthM: 52, severity: 1.2 },
    { id: 'mon-hz-05', kind: 'corduroy_mud_trap', name: 'Cloudburst Mire Trap', segmentId: 'seg-main-05', sNorm: 0.62, lengthM: 44, severity: 1.22 },
  ],
  'autumn-forest': [
    { id: 'aut-hz-01', kind: 'corduroy_mud_trap', name: 'Kumaon Timber Corduroy Bog', segmentId: 'seg-main-01', sNorm: 0.32, lengthM: 44, severity: 1.1 },
    { id: 'aut-hz-02', kind: 'boulder_chicane', name: 'Slate Scree Chicane', segmentId: 'seg-main-02', sNorm: 0.48, lengthM: 46, severity: 1.12 },
    { id: 'aut-hz-03', kind: 'cliff_washout_pinch', name: 'Gorge Rim Washout', segmentId: 'seg-main-04', sNorm: 0.64, lengthM: 42, severity: 1.18 },
    { id: 'aut-hz-04', kind: 'ridge_gale_saddle', name: 'Deodar Saddle Gust', segmentId: 'seg-main-05', sNorm: 0.52, lengthM: 52, severity: 1.15 },
  ],
  'night-ridge': [
    { id: 'ngt-hz-01', kind: 'black_ice_sheet', name: 'Pir Panjal Black-Ice Shelf', segmentId: 'seg-main-01', sNorm: 0.29, lengthM: 46, severity: 1.22 },
    { id: 'ngt-hz-02', kind: 'cliff_washout_pinch', name: 'Moonlit Cliff Washout', segmentId: 'seg-main-02', sNorm: 0.54, lengthM: 42, severity: 1.25 },
    { id: 'ngt-hz-03', kind: 'boulder_chicane', name: 'Midnight Boulder Chicane', segmentId: 'seg-main-03', sNorm: 0.44, lengthM: 46, severity: 1.2 },
    { id: 'ngt-hz-04', kind: 'ridge_gale_saddle', name: 'Ridge Gale Corridor', segmentId: 'seg-main-05', sNorm: 0.64, lengthM: 54, severity: 1.26 },
  ],
  'sach-pass': [
    { id: 'sac-hz-01', kind: 'black_ice_sheet', name: 'Satrundi Black-Ice Switchback', segmentId: 'seg-main-01', sNorm: 0.25, lengthM: 48, severity: 1.35 },
    { id: 'sac-hz-02', kind: 'boulder_chicane', name: 'Bagotu Boulder Chicane', segmentId: 'seg-main-02', sNorm: 0.66, lengthM: 46, severity: 1.32 },
    { id: 'sac-hz-03', kind: 'cliff_washout_pinch', name: 'Pangi Cornice Washout', segmentId: 'seg-main-03', sNorm: 0.36, lengthM: 44, severity: 1.36 },
    { id: 'sac-hz-04', kind: 'ridge_gale_saddle', name: '4420m Blizzard Gale Saddle', segmentId: 'seg-main-04', sNorm: 0.72, lengthM: 58, severity: 1.4 },
    { id: 'sac-hz-05', kind: 'corduroy_mud_trap', name: 'Glacial Slush Corduroy', segmentId: 'seg-main-05', sNorm: 0.48, lengthM: 44, severity: 1.28 },
  ],
  'yungas-death-road': [
    { id: 'yun-hz-01', kind: 'cliff_washout_pinch', name: 'Coroico Abyss Washout', segmentId: 'seg-main-01', sNorm: 0.26, lengthM: 46, severity: 1.38 },
    { id: 'yun-hz-02', kind: 'corduroy_mud_trap', name: 'San Juan Mud Corduroy Trap', segmentId: 'seg-main-02', sNorm: 0.34, lengthM: 46, severity: 1.32 },
    { id: 'yun-hz-03', kind: 'boulder_chicane', name: 'Cloud-Forest Boulder Chicane', segmentId: 'seg-main-03', sNorm: 0.62, lengthM: 46, severity: 1.3 },
    { id: 'yun-hz-04', kind: 'cliff_washout_pinch', name: 'Yolosa Cliff Pinch', segmentId: 'seg-main-04', sNorm: 0.68, lengthM: 44, severity: 1.4 },
    { id: 'yun-hz-05', kind: 'ridge_gale_saddle', name: 'Mist Gorge Gust', segmentId: 'seg-main-05', sNorm: 0.56, lengthM: 54, severity: 1.28 },
  ],
  'spiti-gorge': [
    { id: 'spi-hz-01', kind: 'boulder_chicane', name: 'Chicham Shale Chicane', segmentId: 'seg-main-01', sNorm: 0.27, lengthM: 46, severity: 1.25 },
    { id: 'spi-hz-02', kind: 'cliff_washout_pinch', name: 'Spiti Overhang Washout', segmentId: 'seg-main-02', sNorm: 0.62, lengthM: 44, severity: 1.3 },
    { id: 'spi-hz-03', kind: 'boulder_chicane', name: 'Kaza Scree Slalom', segmentId: 'seg-main-03', sNorm: 0.64, lengthM: 46, severity: 1.25 },
    { id: 'spi-hz-04', kind: 'ridge_gale_saddle', name: 'Losar Gale Saddle', segmentId: 'seg-main-04', sNorm: 0.74, lengthM: 56, severity: 1.32 },
  ],
  'karakoram-glacier': [
    { id: 'kar-hz-01', kind: 'black_ice_sheet', name: 'Hunza Black-Ice Hairpin', segmentId: 'seg-main-01', sNorm: 0.24, lengthM: 48, severity: 1.36 },
    { id: 'kar-hz-02', kind: 'boulder_chicane', name: 'Moraine Boulder Chicane', segmentId: 'seg-main-02', sNorm: 0.34, lengthM: 46, severity: 1.3 },
    { id: 'kar-hz-03', kind: 'cliff_washout_pinch', name: 'Passu Cliff Washout', segmentId: 'seg-main-03', sNorm: 0.38, lengthM: 44, severity: 1.38 },
    { id: 'kar-hz-04', kind: 'ridge_gale_saddle', name: 'Khunjerab Jet-Stream Saddle', segmentId: 'seg-main-04', sNorm: 0.78, lengthM: 58, severity: 1.42 },
    { id: 'kar-hz-05', kind: 'black_ice_sheet', name: 'Baltoro Ice Glaze', segmentId: 'seg-main-05', sNorm: 0.48, lengthM: 48, severity: 1.34 },
  ],
  'siberia-mud-bog': [
    { id: 'sib-hz-01', kind: 'corduroy_mud_trap', name: 'Kolyma Corduroy Peat Trap', segmentId: 'seg-main-01', sNorm: 0.24, lengthM: 48, severity: 1.4 },
    { id: 'sib-hz-02', kind: 'black_ice_sheet', name: 'Permafrost Black-Ice Patch', segmentId: 'seg-main-02', sNorm: 0.36, lengthM: 46, severity: 1.28 },
    { id: 'sib-hz-03', kind: 'corduroy_mud_trap', name: 'Aldan Axle-Mire Corduroy', segmentId: 'seg-main-03', sNorm: 0.66, lengthM: 48, severity: 1.42 },
    { id: 'sib-hz-04', kind: 'cliff_washout_pinch', name: 'Taiga Washout Shelf', segmentId: 'seg-main-04', sNorm: 0.62, lengthM: 44, severity: 1.24 },
    { id: 'sib-hz-05', kind: 'boulder_chicane', name: 'Yakutsk Bog Chicane', segmentId: 'seg-main-05', sNorm: 0.62, lengthM: 46, severity: 1.26 },
  ],
};

type Rgb = readonly [number, number, number];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function isNullEngineScene(scene: Scene): boolean {
  const engine = scene.getEngine();
  if (!engine) return true;
  const ctorName = engine.constructor?.name ?? '';
  const className = typeof engine.getClassName === 'function' ? engine.getClassName() : '';
  const name = engine.name ?? '';
  return ctorName === 'NullEngine' || className === 'NullEngine' || /null/i.test(name);
}

function yawOf(sample: RoadSample): number {
  return Math.atan2(sample.tangent.x, sample.tangent.z);
}

function pitchOf(sample: RoadSample): number {
  const horiz = Math.max(1e-4, Math.hypot(sample.tangent.x, sample.tangent.z));
  return -Math.atan2(sample.tangent.y, horiz);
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

function composeLocal(
  wx: number,
  wy: number,
  wz: number,
  origin: Vec3,
  sx: number,
  sy: number,
  sz: number,
  yaw: number,
  pitch = 0,
  roll = 0,
): Matrix {
  return Matrix.Compose(
    new Vector3(sx, sy, sz),
    Quaternion.FromEulerAngles(pitch, yaw, roll),
    new Vector3(wx - origin.x, wy - origin.y, wz - origin.z),
  );
}

function applyCc0Set(mat: PBRMaterial, scene: Scene, prefix: 'cliff' | 'timber' | 'snow', uvScale: number): void {
  if (isNullEngineScene(scene)) return;
  try {
    const base = `${import.meta.env.BASE_URL}textures/cc0/`;
    const diff = new Texture(`${base}${prefix}_diff_512.jpg`, scene);
    const nor = new Texture(`${base}${prefix}_nor_512.jpg`, scene);
    for (const tex of [diff, nor]) {
      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = uvScale;
      tex.vScale = uvScale;
      tex.anisotropicFilteringLevel = 8;
    }
    mat.albedoTexture = diff;
    mat.bumpTexture = nor;
    mat.bumpTexture.level = prefix === 'cliff' ? 0.85 : 0.6;
  } catch {
    // Headless / offline fallback: keep solid PBR material.
  }
}

/**
 * Generates deterministic yet unpredictable, biome-authentic tactical hazard
 * combinations for exp-* extreme maps (including black_ice_sheet on snow/ice
 * and permafrost routes), tougher severities (1.20–1.55), and jittered segment
 * placement while keeping every hazard navigable.
 */
export function buildEnhancedExtremeHazards(
  levelId: string,
  baseSpecs: readonly TacticalHazardPlacement[],
): TacticalHazardPlacement[] {
  if (!levelId.startsWith('exp-')) {
    return baseSpecs.map((s) => ({ ...s }));
  }

  const id = levelId.toLowerCase();
  const meta = getExtremeMapById(levelId);
  const hay = `${id} ${(meta?.regionLabel ?? '').toLowerCase()}`;
  const rng = seededRand(hashString(`${levelId}:tac-v2`));

  const isBog =
    /siberia|kolyma|yamal|bog|peat|permafrost|mud-plateau|deosai|deusai|ushguli|thaw|pin-valley|kunzum-mud/.test(
      hay,
    );
  const isSnow =
    !isBog &&
    !/desert|salar|uyuni|atacama|askja|lava/.test(id) &&
    (meta?.season === 'winter' ||
      /snow|ice|glacier|frost|blizz|frozen|alps|alaska|iceland|karakoram|rohtang|baralacha|khardung|chang-la|umling|sela|bum-la|dochula|khunjerab|tanggula|everest|rongbuk|stelvio|gavia|furka|grossglockner|atigun|denali|westfjords/.test(
        hay,
      ));
  const isMonsoon =
    !isSnow &&
    !isBog &&
    (meta?.season === 'monsoon' ||
      /monsoon|yungas|vietnam|ha-giang|ma-pi-leng|sapa|indonesia|kelok|bromo|thrumshing|sikkim|arunachal|dibang|meghalaya|cherrapunji|trollstigen|waterfall|cloud|milford/.test(
        hay,
      ));

  const kindDeck: TacticalHazardKind[] = isSnow
    ? ['black_ice_sheet', 'black_ice_sheet', 'ridge_gale_saddle', 'cliff_washout_pinch', 'boulder_chicane', 'ridge_gale_saddle']
    : isBog
      ? ['corduroy_mud_trap', 'corduroy_mud_trap', 'black_ice_sheet', 'cliff_washout_pinch', 'boulder_chicane', 'ridge_gale_saddle']
      : isMonsoon
        ? ['corduroy_mud_trap', 'cliff_washout_pinch', 'boulder_chicane', 'cliff_washout_pinch', 'ridge_gale_saddle', 'corduroy_mud_trap']
        : ['boulder_chicane', 'cliff_washout_pinch', 'ridge_gale_saddle', 'boulder_chicane', 'corduroy_mud_trap', 'cliff_washout_pinch'];

  // Deterministic Fisher-Yates shuffle seeded per map ID so every pass feels unexpected.
  for (let i = kindDeck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = kindDeck[i];
    kindDeck[i] = kindDeck[j];
    kindDeck[j] = tmp;
  }

  const slotPool = [
    'seg-main-01',
    'seg-main-02',
    'seg-main-03',
    'seg-main-04',
    'seg-main-05',
    'seg-alt-ridge',
  ];
  const isVeryLongOrExtreme =
    (meta?.route.lengthScale ?? 1) >= 1.35 || /impossible/i.test(meta?.environment ?? '');
  const count = isVeryLongOrExtreme ? 6 : 5;
  const chosenSegments = slotPool.slice(0, count);
  // Rotate starting segment offset slightly for extra unpredictability
  const segRot = Math.floor(rng() * chosenSegments.length);

  const labelMap: Readonly<Record<TacticalHazardKind, string>> = {
    black_ice_sheet: 'Black-Ice Shelf',
    boulder_chicane: 'Rockfall Chicane',
    cliff_washout_pinch: 'Cliff Washout',
    corduroy_mud_trap: 'Corduroy Mire',
    ridge_gale_saddle: 'Gale Saddle',
  };

  const titlePrefix = meta?.name ?? levelId;
  const out: TacticalHazardPlacement[] = [];
  for (let i = 0; i < count; i++) {
    const kind = kindDeck[i % kindDeck.length];
    const segId = chosenSegments[(i + segRot) % chosenSegments.length];
    const sNorm = Math.round((0.20 + rng() * 0.56) * 100) / 100;
    const baseLen = kind === 'ridge_gale_saddle' ? 48 + rng() * 18 : 38 + rng() * 20;
    const minSev = isVeryLongOrExtreme ? 1.28 : 1.2;
    const severity = Math.round(clamp(minSev + rng() * (1.55 - minSev), 1.2, 1.55) * 100) / 100;
    out.push({
      id: `${levelId}-tac-${i + 1}`,
      kind,
      name: `${titlePrefix} ${labelMap[kind]}`,
      segmentId: segId,
      sNorm,
      lengthM: Math.round(baseLen),
      severity,
    });
  }
  return out;
}

export class TacticalHazardsSystem {
  private root: TransformNode | null = null;
  private meshes: Mesh[] = [];
  private materials: PBRMaterial[] = [];
  private hazards: TacticalHazardInfo[] = [];
  private anchors: WinchAnchorPoint[] = [];
  private levelId: LevelId | null = null;
  private animTimeS = 0;
  private disposed = false;

  public buildForLevel(
    scene: Scene,
    roadGraph: RoadGraphSampler,
    levelId: LevelId,
    originManager: FloatingOriginManager,
    heightField?: MountainHeightField | null,
  ): readonly TacticalHazardInfo[] {
    this.clearBuilt();
    this.disposed = false;
    this.levelId = levelId;
    const origin = originManager.getOriginOffset();
    const root = new TransformNode(`v099-tactical-hazards-${levelId}`, scene);
    this.root = root;

    const rawSpecs =
      LEVEL_TACTICAL_HAZARDS[levelId] ??
      buildProceduralHazardsForLevel(levelId) ??
      LEVEL_TACTICAL_HAZARDS['himalayan-pass'];
    const specs = buildEnhancedExtremeHazards(levelId, rawSpecs);

    const rockMatrices: Matrix[] = [];
    const rockColors: number[] = [];
    const boulderMatrices: Matrix[] = [];
    const boulderColors: number[] = [];
    const timberMatrices: Matrix[] = [];
    const timberColors: number[] = [];
    const iceMatrices: Matrix[] = [];
    const iceColors: number[] = [];
    const signMatrices: Matrix[] = [];
    const signColors: number[] = [];

    const push = (
      mList: Matrix[],
      cList: number[],
      wx: number,
      wy: number,
      wz: number,
      sx: number,
      sy: number,
      sz: number,
      yaw: number,
      pitch: number,
      roll: number,
      col: Rgb,
    ): void => {
      mList.push(composeLocal(wx, wy, wz, origin, sx, sy, sz, yaw, pitch, roll));
      cList.push(col[0], col[1], col[2], 1);
    };

    const addAnchorBollard = (
      hazardId: string,
      label: string,
      sample: RoadSample,
      sideSign: 1 | -1,
      idx: number,
    ): void => {
      const dist = sample.widthM * 0.5 + 0.55;
      const wx = sample.worldPos.x + sample.right.x * sideSign * dist;
      const wy = sample.worldPos.y;
      const wz = sample.worldPos.z + sample.right.z * sideSign * dist;
      const groundY = heightField ? heightField.sampleGroundHeight(wx, wz) : wy;
      // Bury post deeply past the lower of road Y or hillside Y so it never floats.
      const baseY = Math.min(wy - 0.55, groundY - 0.45);
      const topY = Math.max(wy + 1.05, groundY + 0.85);
      const postH = Math.max(1.2, topY - baseY);
      const yaw = yawOf(sample);

      // Sturdy steel/timber winch bollard + glowing amber top cap (visible anchor cue)
      push(timberMatrices, timberColors, wx, baseY + postH * 0.5, wz, 0.24, postH, 0.24, yaw, 0, 0, [0.42, 0.34, 0.26]);
      push(signMatrices, signColors, wx, topY + 0.08, wz, 0.28, 0.20, 0.28, yaw, 0, 0, [1.45, 0.90, 0.22]);

      this.anchors.push({
        id: `anchor-${hazardId}-${idx}`,
        hazardId,
        label,
        worldPos: { x: wx, y: topY - 0.08, z: wz },
        side: sideSign >= 0 ? 'right' : 'left',
      });
    };

    for (const spec of specs) {
      if (!roadGraph.getSegment(spec.segmentId)) continue;
      const segLen = Math.max(1, roadGraph.getSegmentActualLengthM(spec.segmentId));
      const halfSpanS = clamp((spec.lengthM * 0.5) / segLen, 0.0005, 0.14);
      const sStart = clamp(spec.sNorm - halfSpanS, 0.06, 0.92);
      const sEnd = clamp(spec.sNorm + halfSpanS, sStart + 0.001, 0.96);
      const centerS = (sStart + sEnd) * 0.5;
      const center = roadGraph.sampleSegment(spec.segmentId, centerS);
      const innerRaw = innerSideSign(center.cliffSide);
      const innerSign: 1 | -1 = innerRaw === 0 ? -1 : (innerRaw >= 0 ? 1 : -1);
      const outerSign: 1 | -1 = (innerSign * -1) as 1 | -1;
      const rand = seededRand(hashString(spec.id));
      const severity = spec.severity ?? 1.15;

      this.hazards.push({
        id: spec.id,
        kind: spec.kind,
        name: spec.name,
        segmentId: spec.segmentId,
        sStart,
        sEnd,
        sNorm: centerS,
        worldPos: { ...center.worldPos },
        tangent: { ...center.tangent },
        right: { ...center.right },
        cliffSide: center.cliffSide,
        lengthM: spec.lengthM,
        widthM: center.widthM,
        severity,
        advisory: HAZARD_ADVISORIES[spec.kind],
        hasCliffGuardrail: false,
      });

      // Winch anchor bollards placed on the firm inner wall along every set-piece
      for (const [ai, frac] of [[0, 0.18], [1, 0.65], [2, 0.98]] as const) {
        const sPos = sStart + (sEnd - sStart) * frac;
        const aSample = roadGraph.sampleSegment(spec.segmentId, clamp(sPos, 0.02, 0.98));
        addAnchorBollard(spec.id, `${spec.name} Anchor`, aSample, innerSign, ai);
      }

      if (spec.kind === 'black_ice_sheet') {
        const slabs = 10;
        for (let i = 0; i < slabs; i++) {
          const frac = (i + 0.5) / slabs;
          const s = roadGraph.sampleSegment(spec.segmentId, sStart + (sEnd - sStart) * frac);
          const yaw = yawOf(s);
          const pitch = pitchOf(s);
          const slabW = s.widthM * (0.78 + rand() * 0.18);
          const slabL = (spec.lengthM / slabs) * 1.08;
          const lat = (rand() - 0.5) * 0.4;
          push(
            iceMatrices,
            iceColors,
            s.worldPos.x + s.right.x * lat,
            s.worldPos.y + 0.022,
            s.worldPos.z + s.right.z * lat,
            slabW,
            0.036,
            slabL,
            yaw + (rand() - 0.5) * 0.06,
            pitch,
            0,
            [0.64, 0.82, 0.98],
          );
          // Blue-white frost warning marker stakes on the inner wall (zero cliff rail!)
          if (i % 3 === 0) {
            const mx = s.worldPos.x + s.right.x * innerSign * (s.widthM * 0.5 + 0.42);
            const mz = s.worldPos.z + s.right.z * innerSign * (s.widthM * 0.5 + 0.42);
            push(signMatrices, signColors, mx, s.worldPos.y + 0.72, mz, 0.14, 1.35, 0.14, yaw, 0, 0, [0.46, 0.88, 1.25]);
          }
        }
      } else if (spec.kind === 'boulder_chicane') {
        // Two alternating rockfall encroachment lobes leaving >= 3.0 m weaving slot
        const lobes: Array<{ fracStart: number; fracEnd: number; side: 1 | -1 }> = [
          { fracStart: 0.08, fracEnd: 0.44, side: innerSign },
          { fracStart: 0.56, fracEnd: 0.92, side: outerSign },
        ];
        for (const lobe of lobes) {
          for (let k = 0; k < 5; k++) {
            const frac = lobe.fracStart + ((lobe.fracEnd - lobe.fracStart) * (k + 0.5)) / 5;
            const s = roadGraph.sampleSegment(spec.segmentId, sStart + (sEnd - sStart) * frac);
            const yaw = yawOf(s) + rand() * 3.14;
            const halfW = s.widthM * 0.5;
            const isNarrow = s.widthM < 4.2;
            const boulderRadius = isNarrow ? 0.36 + rand() * 0.24 : 0.42 + rand() * 0.34;
            // Effective boulder half-width in X (CreateIcoSphere radius 0.52 * scaleX).
            const effHalfW = 0.52 * boulderRadius * 1.45;
            // Guarantee a physically navigable weaving slot even on ultra-narrow 2.8–3.3 m ledges.
            const maxEncroach = clamp((s.widthM - 2.65) * 0.55, 0.28, 0.95);
            const lat = isNarrow
              ? lobe.side * (halfW + effHalfW - maxEncroach * (0.72 + rand() * 0.28))
              : lobe.side * (halfW - 0.55 - rand() * 0.32);
            push(
              boulderMatrices,
              boulderColors,
              s.worldPos.x + s.right.x * lat,
              s.worldPos.y + boulderRadius * 0.26,
              s.worldPos.z + s.right.z * lat,
              boulderRadius * 1.45,
              boulderRadius * 0.92,
              boulderRadius * 1.32,
              yaw,
              (rand() - 0.5) * 0.25,
              (rand() - 0.5) * 0.25,
              [0.62 + rand() * 0.16, 0.57 + rand() * 0.14, 0.52 + rand() * 0.12],
            );
          }
          const midFrac = (lobe.fracStart + lobe.fracEnd) * 0.5;
          const sm = roadGraph.sampleSegment(spec.segmentId, sStart + (sEnd - sStart) * midFrac);
          const wx = sm.worldPos.x + sm.right.x * innerSign * (sm.widthM * 0.5 + 0.6);
          const wz = sm.worldPos.z + sm.right.z * innerSign * (sm.widthM * 0.5 + 0.6);
          const gY = heightField ? heightField.sampleGroundHeight(wx, wz) : sm.worldPos.y;
          const baseY = Math.min(sm.worldPos.y - 0.45, gY - 0.45);
          const boardY = Math.max(sm.worldPos.y + 0.85, gY + 0.72);
          const postH = Math.max(1.0, boardY - baseY);
          push(timberMatrices, timberColors, wx, baseY + postH * 0.5, wz, 0.11, postH, 0.11, yawOf(sm), 0, 0, [0.42, 0.34, 0.26]);
          push(signMatrices, signColors, wx, boardY, wz, 0.55, 0.38, 0.08, yawOf(sm), 0, 0, [1.5, 0.72, 0.16]);
        }
      } else if (spec.kind === 'cliff_washout_pinch') {
        // Broken timber cribbing hanging UNDER the outer cliff lip (no rail above deck!) + inner chevrons
        const steps = 8;
        for (let i = 0; i < steps; i++) {
          const frac = (i + 0.5) / steps;
          const s = roadGraph.sampleSegment(spec.segmentId, sStart + (sEnd - sStart) * frac);
          const yaw = yawOf(s);
          const pitch = pitchOf(s);
          const lipLat = outerSign * (s.widthM * 0.5 + 0.18);
          const lx = s.worldPos.x + s.right.x * lipLat;
          const lz = s.worldPos.z + s.right.z * lipLat;
          // Sub-deck angled shoring timber (below road surface so zero guardrail)
          push(
            timberMatrices,
            timberColors,
            lx,
            s.worldPos.y - 0.42,
            lz,
            0.26,
            1.15,
            0.26,
            yaw,
            pitch,
            outerSign * 0.38,
            [0.52, 0.38, 0.25],
          );
          // Loose dark gravel/scree mound encroaching lightly along the outer washout lip
          if (i % 2 === 0) {
            const scLat = outerSign * Math.max(0.45, s.widthM * 0.5 - 0.38);
            const scWidth = Math.min(0.92, Math.max(0.58, s.widthM * 0.2));
            push(
              rockMatrices,
              rockColors,
              s.worldPos.x + s.right.x * scLat,
              s.worldPos.y + 0.06,
              s.worldPos.z + s.right.z * scLat,
              scWidth,
              0.16,
              2.2,
              yaw,
              pitch,
              outerSign * -0.14,
              [0.44, 0.36, 0.28],
            );
          }
          // Inner-wall red/amber washout chevron board (with grounded timber post)
          if (i === 1 || i === 4 || i === 7) {
            const cx = s.worldPos.x + s.right.x * innerSign * (s.widthM * 0.5 + 0.52);
            const cz = s.worldPos.z + s.right.z * innerSign * (s.widthM * 0.5 + 0.52);
            const gY = heightField ? heightField.sampleGroundHeight(cx, cz) : s.worldPos.y;
            const baseY = Math.min(s.worldPos.y - 0.45, gY - 0.45);
            const boardY = Math.max(s.worldPos.y + 0.92, gY + 0.78);
            const postH = Math.max(1.0, boardY - baseY);
            push(timberMatrices, timberColors, cx, baseY + postH * 0.5, cz, 0.11, postH, 0.11, yaw, 0, 0, [0.42, 0.34, 0.26]);
            push(signMatrices, signColors, cx, boardY, cz, 0.62, 0.44, 0.08, yaw, 0, 0, [1.55, 0.24, 0.16]);
          }
        }
      } else if (spec.kind === 'corduroy_mud_trap') {
        // Transverse weathered timber corduroy logs along inner lane (scaled cleanly for narrow 2.8–3.3 m ledges)
        const logCount = Math.max(16, Math.floor(spec.lengthM / 1.15));
        for (let i = 0; i < logCount; i++) {
          const frac = (i + 0.5) / logCount;
          const s = roadGraph.sampleSegment(spec.segmentId, sStart + (sEnd - sStart) * frac);
          const yaw = yawOf(s);
          const pitch = pitchOf(s);
          const logWidth = s.widthM < 4.2 ? clamp(s.widthM * 0.48, 1.25, 1.78) : 1.78;
          const innerLaneLat =
            s.widthM < 4.2
              ? innerSign * Math.max(0.28, s.widthM * 0.5 - logWidth * 0.58)
              : innerSign * (s.widthM * 0.5 - 1.12);
          const tone = 0.72 + rand() * 0.32;
          push(
            timberMatrices,
            timberColors,
            s.worldPos.x + s.right.x * innerLaneLat,
            s.worldPos.y + 0.032,
            s.worldPos.z + s.right.z * innerLaneLat,
            logWidth,
            0.095,
            0.28,
            yaw + (rand() - 0.5) * 0.08,
            pitch,
            (rand() - 0.5) * 0.04,
            [tone * 0.62, tone * 0.46, tone * 0.3],
          );
          // Dark wet mire berm along outer side visually contrasting with timber track
          if (i % 3 === 0) {
            const mireLat = outerSign * (s.widthM * 0.22);
            push(
              rockMatrices,
              rockColors,
              s.worldPos.x + s.right.x * mireLat,
              s.worldPos.y + 0.015,
              s.worldPos.z + s.right.z * mireLat,
              s.widthM * 0.48,
              0.04,
              3.4,
              yaw,
              pitch,
              0,
              [0.24, 0.17, 0.12],
            );
          }
        }
      } else if (spec.kind === 'ridge_gale_saddle') {
        // Tall inner-wall wind poles with amber/crimson warning flags (zero cliff walls)
        const poles = 5;
        for (let i = 0; i < poles; i++) {
          const frac = (i + 0.5) / poles;
          const s = roadGraph.sampleSegment(spec.segmentId, sStart + (sEnd - sStart) * frac);
          const yaw = yawOf(s);
          const px = s.worldPos.x + s.right.x * innerSign * (s.widthM * 0.5 + 0.75);
          const pz = s.worldPos.z + s.right.z * innerSign * (s.widthM * 0.5 + 0.75);
          push(timberMatrices, timberColors, px, s.worldPos.y + 2.35, pz, 0.14, 4.7, 0.14, yaw, 0, 0, [0.46, 0.36, 0.26]);
          // Horizontal pennant whipping outward across the ridge wind direction
          push(
            signMatrices,
            signColors,
            px + s.right.x * outerSign * 0.68,
            s.worldPos.y + 4.25,
            pz + s.right.z * outerSign * 0.68,
            1.35,
            0.34,
            0.05,
            yaw,
            0,
            0.08 * outerSign,
            i % 2 === 0 ? [1.6, 0.78, 0.12] : [1.45, 0.22, 0.18],
          );
        }
      }
    }

    const finalize = (
      name: string,
      matrices: Matrix[],
      colors: number[],
      mat: PBRMaterial,
      castShadow: boolean,
    ): void => {
      if (matrices.length === 0) {
        mat.dispose();
        return;
      }
      const mesh = MeshBuilder.CreateBox(name, { size: 1 }, scene);
      mesh.material = mat;
      for (const m of matrices) mesh.thinInstanceAdd(m);
      mesh.thinInstanceSetBuffer('color', new Float32Array(colors), 4);
      mesh.parent = root;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      mesh.metadata = { castShadow, tacticalHazard: name };
      mesh.thinInstanceRefreshBoundingInfo();
      this.meshes.push(mesh);
      this.materials.push(mat);
    };

    if (rockMatrices.length > 0 || boulderMatrices.length > 0) {
      const rockMat = new PBRMaterial(`v099-hz-rock-${levelId}`, scene);
      rockMat.albedoColor = Color3.White();
      rockMat.roughness = 0.92;
      rockMat.metallic = 0.04;
      rockMat.maxSimultaneousLights = 6;
      applyCc0Set(rockMat, scene, 'cliff', 1.4);
      if (rockMatrices.length > 0) {
        finalize('v099-hz-rocks', rockMatrices, rockColors, rockMat, true);
      } else {
        this.materials.push(rockMat);
      }
      if (boulderMatrices.length > 0) {
        const boulderMesh = MeshBuilder.CreateIcoSphere(
          'v099-hz-boulders',
          { radius: 0.52, subdivisions: 2, flat: true },
          scene,
        );
        displaceFracturedBoulderVertices(boulderMesh, 7319, 1);
        boulderMesh.material = rockMat;
        for (const m of boulderMatrices) boulderMesh.thinInstanceAdd(m);
        boulderMesh.thinInstanceSetBuffer('color', new Float32Array(boulderColors), 4);
        boulderMesh.parent = root;
        boulderMesh.isPickable = false;
        boulderMesh.receiveShadows = true;
        boulderMesh.metadata = { castShadow: true, tacticalHazard: 'v099-hz-boulders' };
        boulderMesh.thinInstanceRefreshBoundingInfo();
        this.meshes.push(boulderMesh);
      }
    }

    const timberMat = new PBRMaterial(`v099-hz-timber-${levelId}`, scene);
    timberMat.albedoColor = Color3.White();
    timberMat.roughness = 0.88;
    timberMat.metallic = 0.06;
    timberMat.maxSimultaneousLights = 6;
    applyCc0Set(timberMat, scene, 'timber', 1.6);
    finalize('v099-hz-timber', timberMatrices, timberColors, timberMat, true);

    const iceMat = new PBRMaterial(`v099-hz-ice-${levelId}`, scene);
    iceMat.albedoColor = new Color3(0.78, 0.9, 1.0);
    iceMat.roughness = 0.09;
    iceMat.metallic = 0.14;
    iceMat.alpha = 0.72;
    iceMat.specularIntensity = 1.0;
    iceMat.maxSimultaneousLights = 6;
    finalize('v099-hz-ice', iceMatrices, iceColors, iceMat, false);

    const signMat = new PBRMaterial(`v099-hz-sign-${levelId}`, scene);
    signMat.albedoColor = Color3.White();
    signMat.emissiveColor = new Color3(0.32, 0.2, 0.05);
    signMat.roughness = 0.45;
    signMat.metallic = 0.25;
    signMat.maxSimultaneousLights = 6;
    finalize('v099-hz-signs', signMatrices, signColors, signMat, false);

    return this.getHazards();
  }

  public update(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    this.animTimeS += Math.min(0.1, dt);
  }

  public getLevelId(): LevelId | null {
    return this.levelId;
  }

  public getHazards(): TacticalHazardInfo[] {
    return this.hazards.map((h) => ({ ...h, worldPos: { ...h.worldPos }, tangent: { ...h.tangent }, right: { ...h.right } }));
  }

  public getWinchAnchors(): WinchAnchorPoint[] {
    return this.anchors.map((a) => ({ ...a, worldPos: { ...a.worldPos } }));
  }

  /**
   * Finds the strongest winch anchor ahead of the player within `maxRangeM`
   * (SnowRunner-style quick-winch target selection).
   */
  public findBestWinchAnchor(
    playerWorldPos: Vec3,
    forwardDir: Vec3,
    maxRangeM = 28,
  ): WinchAnchorPoint | null {
    let best: WinchAnchorPoint | null = null;
    let bestScore = -Infinity;
    const fLen = Math.hypot(forwardDir.x, forwardDir.z) || 1;
    const fx = forwardDir.x / fLen;
    const fz = forwardDir.z / fLen;

    for (const anchor of this.anchors) {
      const dx = anchor.worldPos.x - playerWorldPos.x;
      const dy = anchor.worldPos.y - playerWorldPos.y;
      const dz = anchor.worldPos.z - playerWorldPos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 3.2 || dist > maxRangeM) continue;
      const horiz = Math.hypot(dx, dz) || 1;
      const dot = (dx / horiz) * fx + (dz / horiz) * fz;
      if (dot < 0.25) continue;
      const score = dot * 1.4 - dist / maxRangeM;
      if (score > bestScore) {
        bestScore = score;
        best = anchor;
      }
    }
    return best ? { ...best, worldPos: { ...best.worldPos } } : null;
  }

  /**
   * Evaluates the physical driving effect of any active tactical set-piece at
   * `worldPos`, given signed lateral offset from road centerline (`+` right)
   * and current drivetrain locks.
   */
  public queryAt(
    worldPos: Vec3,
    signedLateralM: number,
    flags: DrivetrainFlags = { awd: false, diffLock: false, lowRange: false },
  ): TacticalHazardQueryResult {
    const dry: TacticalHazardQueryResult = {
      active: false,
      hazardId: null,
      kind: null,
      name: null,
      advisory: null,
      inCleanLine: true,
      frictionMultiplier: 1.0,
      equivalentFluidDepthM: 0,
      lateralGustMps: 0,
      rumbleAmp: 0,
      surfaceOverride: null,
    };
    if (this.disposed || this.hazards.length === 0) return dry;

    for (const h of this.hazards) {
      const dx = worldPos.x - h.worldPos.x;
      const dy = worldPos.y - h.worldPos.y;
      const dz = worldPos.z - h.worldPos.z;
      // Elevation guard for stacked switchbacks
      if (Math.abs(dy) > 9.5) continue;
      const along = dx * h.tangent.x + dz * h.tangent.z;
      const halfLen = h.lengthM * 0.5;
      if (Math.abs(along) > halfLen + 1.5) continue;
      const lat = Math.abs(signedLateralM);
      if (lat > h.widthM * 0.5 + 2.4) continue;

      const progress = clamp((along + halfLen) / Math.max(1, h.lengthM), 0, 1);
      const innerRaw = innerSideSign(h.cliffSide);
      const innerSign: 1 | -1 = innerRaw === 0 ? -1 : (innerRaw >= 0 ? 1 : -1);
      const outerSign: 1 | -1 = (innerSign * -1) as 1 | -1;
      // Positive means toward inner mountain wall; negative means toward cliff lip
      const innerBias = signedLateralM * innerSign;

      if (h.kind === 'black_ice_sheet') {
        let mu = 0.40;
        if (flags.awd) mu += 0.14;
        if (flags.diffLock) mu += 0.08;
        const isExp = Boolean(this.levelId?.startsWith('exp-'));
        const sevCap = isExp ? 1.32 : 1.18;
        const muFloor = isExp ? 0.30 : 0.34;
        return {
          active: true,
          hazardId: h.id,
          kind: h.kind,
          name: h.name,
          advisory: h.advisory,
          inCleanLine: flags.awd && flags.diffLock,
          frictionMultiplier: clamp(mu / Math.max(0.9, Math.min(sevCap, h.severity * 0.85)), muFloor, 0.72),
          equivalentFluidDepthM: 0,
          lateralGustMps: 0,
          rumbleAmp: 0.14,
          surfaceOverride: null,
        };
      }

      if (h.kind === 'boulder_chicane') {
        const lobeSide: 1 | -1 = progress < 0.5 ? innerSign : outerSign;
        const onEncroachedSide = signedLateralM * lobeSide > h.widthM * 0.18;
        return {
          active: true,
          hazardId: h.id,
          kind: h.kind,
          name: h.name,
          advisory: h.advisory,
          inCleanLine: !onEncroachedSide,
          frictionMultiplier: onEncroachedSide ? 0.62 : 0.94,
          equivalentFluidDepthM: onEncroachedSide ? 0.28 * h.severity : 0,
          lateralGustMps: 0,
          rumbleAmp: onEncroachedSide ? 1.0 : 0.42,
          surfaceOverride: onEncroachedSide ? 'rock' : null,
        };
      }

      if (h.kind === 'cliff_washout_pinch') {
        const onOuterLip = innerBias < -h.widthM * 0.14;
        const pullSign = outerSign;
        return {
          active: true,
          hazardId: h.id,
          kind: h.kind,
          name: h.name,
          advisory: h.advisory,
          inCleanLine: !onOuterLip,
          frictionMultiplier: onOuterLip ? 0.52 : 0.94,
          equivalentFluidDepthM: onOuterLip ? 0.14 : 0,
          lateralGustMps: onOuterLip ? pullSign * 9.5 * h.severity : 0,
          rumbleAmp: onOuterLip ? 0.86 : 0.28,
          surfaceOverride: onOuterLip ? 'gravel' : null,
        };
      }

      if (h.kind === 'corduroy_mud_trap') {
        const onCorduroyLogs = innerBias >= h.widthM * 0.08 && innerBias <= h.widthM * 0.55;
        return {
          active: true,
          hazardId: h.id,
          kind: h.kind,
          name: h.name,
          advisory: h.advisory,
          inCleanLine: onCorduroyLogs,
          frictionMultiplier: onCorduroyLogs ? 0.88 : 0.56,
          equivalentFluidDepthM: onCorduroyLogs ? 0.10 : 0.40 * h.severity,
          lateralGustMps: 0,
          rumbleAmp: onCorduroyLogs ? 0.78 : 0.58,
          surfaceOverride: 'mud',
        };
      }

      if (h.kind === 'ridge_gale_saddle') {
        const gustWave = 0.65 + 0.35 * Math.sin(this.animTimeS * 1.45 + hashString(h.id) * 0.01);
        const gustMps = (16 + 10 * gustWave) * h.severity * outerSign;
        return {
          active: true,
          hazardId: h.id,
          kind: h.kind,
          name: h.name,
          advisory: h.advisory,
          inCleanLine: true,
          frictionMultiplier: 0.92,
          equivalentFluidDepthM: 0,
          lateralGustMps: gustMps,
          rumbleAmp: 0.45 * gustWave,
          surfaceOverride: null,
        };
      }
    }
    return dry;
  }

  public rebase(delta: Vec3): void {
    if (this.disposed || !this.root) return;
    this.root.position.x -= Number.isFinite(delta.x) ? delta.x : 0;
    this.root.position.y -= Number.isFinite(delta.y) ? delta.y : 0;
    this.root.position.z -= Number.isFinite(delta.z) ? delta.z : 0;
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
      mat.dispose();
    }
    this.materials = [];
    if (this.root) {
      this.root.dispose(false, true);
      this.root = null;
    }
    this.hazards = [];
    this.anchors = [];
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearBuilt();
    this.levelId = null;
  }
}
