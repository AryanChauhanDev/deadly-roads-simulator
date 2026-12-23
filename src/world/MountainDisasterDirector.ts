import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Scene } from '@babylonjs/core/scene';
import {
  vec3Add,
  vec3Distance,
  vec3Normalize,
  vec3Scale,
  type IRoadGraphQuery,
  type Vec3,
  type WeatherId,
} from '../schemas/index.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import { getExtremeMapById } from './ExtremeMaps100.ts';
import type { MountainHeightField } from './MountainHeightField.ts';

export type MountainDisasterKind = 'rockslide' | 'avalanche' | 'mudslide' | 'tremor';
export type MountainDisasterPhase = 'warning' | 'active' | 'aftermath';
export type DisasterRegionBiome = 'snow_alpine' | 'monsoon_tropical' | 'siberia_bog' | 'desert_canyon_high';

export interface ActiveDisasterSnapshot {
  id: string;
  kind: MountainDisasterKind;
  phase: MountainDisasterPhase;
  headline: string;
  advisory: string;
  segmentId: string;
  sNorm: number;
  centerWorldPos: Vec3;
  distanceAheadM: number;
  remainingS: number;
}

export interface DisasterPhysicsEffect {
  active: boolean;
  kind: MountainDisasterKind | null;
  frictionMultiplier: number;
  equivalentFluidDepthM: number;
  lateralPushMps: number;
  rumbleAmp: number;
  surfaceOverride: 'rock' | 'mud' | null;
  boulderHitImpulse: Vec3 | null;
}

export interface MountainDisasterUpdateInput {
  dt: number;
  playerWorldPos: Vec3;
  playerForward: Vec3;
  speedKmh: number;
  weather: WeatherId;
  autoSpawnEnabled: boolean;
}

export interface MountainDisasterUpdateResult {
  event: 'warning' | 'strike' | 'cleared' | null;
  survivedBonusCr: number;
}

const GRAVITY_MPS2 = 9.81;
const POOL_BOULDER_COUNT = 8;
const POOL_CLOUD_COUNT = 4;
const SURVIVOR_BONUS_CR = 180;
const BOULDER_HIT_COOLDOWN_S = 1.1;

const PHASE_TIMINGS: Readonly<
  Record<MountainDisasterKind, { warningS: number; activeS: number; aftermathS: number }>
> = {
  rockslide: { warningS: 2.4, activeS: 3.6, aftermathS: 15.0 },
  avalanche: { warningS: 2.5, activeS: 5.0, aftermathS: 15.0 },
  mudslide: { warningS: 2.4, activeS: 4.8, aftermathS: 16.0 },
  tremor: { warningS: 1.5, activeS: 4.2, aftermathS: 0.0 },
};

const NEUTRAL_PHYSICS_EFFECT: DisasterPhysicsEffect = Object.freeze({
  active: false,
  kind: null,
  frictionMultiplier: 1,
  equivalentFluidDepthM: 0,
  lateralPushMps: 0,
  rumbleAmp: 0,
  surfaceOverride: null,
  boulderHitImpulse: null,
});

function hashLevelId(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function classifyDisasterRegion(levelId: string): DisasterRegionBiome {
  const id = levelId.toLowerCase();
  const meta = getExtremeMapById(levelId);
  const region = (meta?.regionLabel ?? '').toLowerCase();
  const hay = `${id} ${region}`;

  // Legacy & explicit core level aliases first so classic routes preserve exact pools.
  if (id === 'snow-summit' || id === 'sach-pass' || id.startsWith('karakoram')) {
    return 'snow_alpine';
  }
  if (id === 'monsoon-valley' || id.includes('yungas') || id.includes('siberian') || id.includes('autumn-forest')) {
    return 'monsoon_tropical';
  }
  if (id === 'ladakh-pass' || id === 'desert-canyon' || id === 'spiti-gorge' || id === 'border-checkpoint' || id === 'night-ridge') {
    return 'desert_canyon_high';
  }

  // Siberia / permafrost / bog maps → mudslide + rockslide (check before winter/ice).
  if (
    /siberia|kolyma|yamal|bog|mud-plateau|deosai|deusai|ushguli|peat|taiga|thaw|pin-valley-mud|kunzum-mud|lachung-landslide/.test(
      hay,
    ) ||
    id.includes('siberia-mud-bog')
  ) {
    return 'siberia_bog';
  }

  // Monsoon / Yungas / Vietnam / Indonesia / Bhutan / Sikkim / Arunachal → mudslide + rockslide.
  // Keep explicit ice/blizzard winter passes (e.g. dochula-ice-bends, sela-pass-blizzard, bum-la, gurudongmar) snow_alpine below.
  if (
    /monsoon|yungas|vietnam|ha-giang|ma-pi-leng|sapa|o-quy-ho|indonesia|sumatra|java|kelok|bromo|thrumshing|sikkim|nathu-la|zuluk|lachen|arunachal|dibang|anini|bomdila|meghalaya|cherrapunji|sohra|trollstigen|waterfall|cloud|manang|munsiyari|kalamuni|kedarnath|tissa|milford|rogui|roghi|abra-malaga/.test(
      hay,
    ) &&
    !/ice|blizz|frost|frozen|glacier|snow/.test(id)
  ) {
    return 'monsoon_tropical';
  }

  // Desert / canyon / Spiti / Andes / Caucasus / Rockies (check before season==='winter' so winter deserts stay rockslide/tremor,
  // while explicitly keeping high winter glacier passes like Khardung La & Umling La in snow_alpine).
  if (
    /desert|canyon|spiti|salar|uyuni|atacama|askja|lava|canon-del-pato|cotahuasi|huascaran|caucasus|tusheti|abano|rockies|san-juan|million-dollar|black-bear|imogene|simien|sani-pass|skippers|mustang|dolpo|fairy-meadows|skardu|nujiang|guoliang|tanglang|chango|khab|turtuk|shyok|niti|dharchula|lipulekh|gangotri|babusar|transalpina|gata-loops|lysebotn|kalatop|chitkul|jalori|killar-kishtwar|darcha|ladakh/.test(
      hay,
    ) &&
    !/kicking-horse|ticlio|patagonia|khardung|umling/.test(id)
  ) {
    return 'desert_canyon_high';
  }

  // Snow / ice / glacier / Alps / Alaska / Iceland / Karakoram / winter high passes → avalanche + tremor.
  if (
    /snow|ice|glacier|frost|blizz|frozen|alps|alaska|iceland|karakoram|rohtang|baralacha|khardung|chang-la|pensi-la|shinku|umling|sinthan|peer-ki-gali|mana|gurudongmar|sela|bum-la|dochula|khunjerab|tanggula|everest|rongbuk|ticlio|patagonia|stelvio|gavia|grimsel|furka|grossglockner|dalton|atigun|denali|kicking-horse|westfjords/.test(
      hay,
    ) ||
    meta?.season === 'winter'
  ) {
    return 'snow_alpine';
  }

  if (meta?.season === 'monsoon') {
    return 'monsoon_tropical';
  }
  return 'desert_canyon_high';
}

export function getDisasterCadenceRange(
  levelId: string,
  weather: WeatherId,
  hasAutoSpawned: boolean,
): { minS: number; maxS: number } {
  const isWet = weather === 'rain' || weather === 'storm';
  if (!levelId.startsWith('exp-')) {
    const exact = hasAutoSpawned ? (isWet ? 28 : 40) : isWet ? 16 : 22;
    return { minS: exact, maxS: exact };
  }
  if (!hasAutoSpawned) {
    if (weather === 'storm') return { minS: 8.5, maxS: 13.5 };
    if (weather === 'rain') return { minS: 9.5, maxS: 15.0 };
    if (weather === 'fog') return { minS: 10.0, maxS: 16.0 };
    return { minS: 12.0, maxS: 19.0 };
  }
  if (weather === 'storm') return { minS: 13.0, maxS: 22.0 };
  if (weather === 'rain') return { minS: 15.0, maxS: 25.0 };
  if (weather === 'fog') return { minS: 16.0, maxS: 28.0 };
  return { minS: 20.0, maxS: 34.0 };
}

export function pickDisasterKindForLevel(
  levelId: string,
  weather: WeatherId,
  seq = 0,
): MountainDisasterKind {
  const isExp = levelId.startsWith('exp-');
  const biome = classifyDisasterRegion(levelId);
  const isRoughWeather = weather === 'storm' || weather === 'rain';

  let pool: readonly MountainDisasterKind[];
  if (!isExp) {
    if (biome === 'snow_alpine') {
      pool = ['avalanche', 'rockslide', 'tremor'];
    } else if (biome === 'monsoon_tropical' || biome === 'siberia_bog') {
      pool = ['mudslide', 'rockslide', 'tremor'];
    } else {
      pool = ['rockslide', 'tremor'];
    }
    const idx = ((Math.floor(seq) % pool.length) + pool.length) % pool.length;
    return pool[idx];
  }

  // Regional disaster weighting across all 88 exp-* extreme passes:
  // snow/ice/glacier/Alps/Alaska/Iceland/Karakoram → avalanche + tremor (plus rare rockslide)
  // monsoon/Yungas/Vietnam/Indonesia/Bhutan/Sikkim/Arunachal → mudslide + rockslide
  // Siberia/bog → mudslide + rockslide
  // desert/canyon/Spiti/Andes/Caucasus/Rockies → rockslide + tremor (storm adds mudslide surprise)
  if (biome === 'snow_alpine') {
    pool =
      isRoughWeather || weather === 'fog'
        ? ['avalanche', 'tremor', 'avalanche', 'avalanche', 'tremor']
        : ['avalanche', 'tremor', 'avalanche', 'tremor', 'rockslide'];
  } else if (biome === 'siberia_bog') {
    pool = isRoughWeather
      ? ['mudslide', 'mudslide', 'rockslide', 'mudslide', 'rockslide']
      : ['mudslide', 'rockslide', 'mudslide', 'rockslide'];
  } else if (biome === 'monsoon_tropical') {
    pool = isRoughWeather
      ? ['mudslide', 'mudslide', 'rockslide', 'mudslide', 'rockslide']
      : ['mudslide', 'rockslide', 'mudslide', 'rockslide', 'tremor'];
  } else {
    pool = isRoughWeather
      ? ['rockslide', 'tremor', 'rockslide', 'mudslide', 'tremor']
      : ['rockslide', 'tremor', 'rockslide', 'tremor', 'rockslide'];
  }

  const offset = hashLevelId(`${levelId}:disaster-seq`) % pool.length;
  const idx = (((Math.floor(seq) + offset) % pool.length) + pool.length) % pool.length;
  return pool[idx];
}

function getHeadlineAndAdvisory(
  kind: MountainDisasterKind,
  phase: MountainDisasterPhase,
): { headline: string; advisory: string } {
  if (kind === 'rockslide') {
    if (phase === 'warning') {
      return {
        headline: 'ROCKSLIDE WARNING',
        advisory: 'Loose boulders shifting on inner cliff wall ahead!',
      };
    }
    if (phase === 'active') {
      return {
        headline: 'ROCKSLIDE ACTIVE',
        advisory: 'Falling rock ahead — hold the center gap or brake hard!',
      };
    }
    return {
      headline: 'ROCKSLIDE DEBRIS',
      advisory: 'Boulders on shoulders — thread the center drivable gap.',
    };
  }
  if (kind === 'avalanche') {
    if (phase === 'warning') {
      return {
        headline: 'AVALANCHE WARNING',
        advisory: 'Snowpack fracturing high on the ridge ahead!',
      };
    }
    if (phase === 'active') {
      return {
        headline: 'AVALANCHE SURGE',
        advisory: 'Whiteout snow wall sweeping across toward the cliff drop!',
      };
    }
    return {
      headline: 'AVALANCHE SLUSH',
      advisory: 'Deep packed snow on deck — hold steady momentum.',
    };
  }
  if (kind === 'mudslide') {
    if (phase === 'warning') {
      return {
        headline: 'MUDSLIDE WARNING',
        advisory: 'Saturated earth slumping off the upper cut slope!',
      };
    }
    if (phase === 'active') {
      return {
        headline: 'MUDSLIDE WASH',
        advisory: 'Thick mud wave crossing — counter-steer against cliff push!',
      };
    }
    return {
      headline: 'MUDSLIDE SLIPWAY',
      advisory: 'Slick mud bed ahead — engage AWD or diff lock.',
    };
  }
  if (phase === 'warning') {
    return {
      headline: 'TREMOR WARNING',
      advisory: 'Ground shaking — loose cliff scree breaking free!',
    };
  }
  if (phase === 'active') {
    return {
      headline: 'SEISMIC TREMOR',
      advisory: 'Severe quake & falling scree — cut speed and stay centered!',
    };
  }
  return {
    headline: 'TREMOR CLEARED',
    advisory: 'Shaking subsided — proceed with caution.',
  };
}

function seededRand(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

interface DisasterBoulderState {
  active: boolean;
  overshoots: boolean;
  settled: boolean;
  bounced: boolean;
  released: boolean;
  delayS: number;
  radius: number;
  impactCooldownS: number;
  bounceCount: number;
  settledLatTargetM: number;
  startWorldPos: Vec3;
  worldPos: Vec3;
  targetWorldPos: Vec3;
  velocity: Vec3;
  rot: Vec3;
  angVel: Vec3;
  scaleBias: Vec3;
  hitCooldownS: number;
}

export interface MountainDisasterDirectorOptions {
  /** Optional PBR boulder material from ProceduralPBRMaterials so falling rocks match cliff rock. */
  boulderMaterial?: Material | null;
  /** Optional callback fired when a falling boulder strikes terrain/road with speed > 2.2 m/s. */
  onImpact?: (worldPos: Vec3, intensity: number) => void;
}

interface DisasterCloudState {
  active: boolean;
  alongOffsetM: number;
  startLatM: number;
  endLatM: number;
  baseHeightM: number;
  baseScale: number;
  worldPos: Vec3;
  scale: number;
  phaseOffset: number;
}

interface ActiveDisasterState {
  id: string;
  kind: MountainDisasterKind;
  phase: MountainDisasterPhase;
  segmentId: string;
  sNorm: number;
  centerWorldPos: Vec3;
  roadTangentXZ: Vec3;
  innerWallDirXZ: Vec3;
  cliffDirXZ: Vec3;
  triggerForwardXZ: Vec3;
  roadWidthM: number;
  phaseElapsedS: number;
  totalElapsedS: number;
  playerEnteredZone: boolean;
  bonusAwarded: boolean;
  pendingEvent: 'warning' | 'strike' | 'cleared' | null;
  boulders: DisasterBoulderState[];
  clouds: DisasterCloudState[];
}

/**
 * Sample terrain height + finite-difference surface normal.
 */
function sampleGroundHeightAndNormal(
  heightField: MountainHeightField | null,
  x: number,
  z: number,
  fallbackY: number,
): { y: number; nx: number; ny: number; nz: number } {
  if (!heightField) {
    return { y: fallbackY, nx: 0, ny: 1, nz: 0 };
  }
  const eps = 0.75;
  const y = heightField.sampleGroundHeight(x, z);
  const yL = heightField.sampleGroundHeight(x - eps, z);
  const yR = heightField.sampleGroundHeight(x + eps, z);
  const yD = heightField.sampleGroundHeight(x, z - eps);
  const yU = heightField.sampleGroundHeight(x, z + eps);
  const rawX = yL - yR;
  const rawY = 2 * eps;
  const rawZ = yD - yU;
  const len = Math.hypot(rawX, rawY, rawZ) || 1;
  return { y, nx: rawX / len, ny: rawY / len, nz: rawZ / len };
}

/**
 * Resolve the genuine upslope cliff wall direction by probing real terrain height
 * on both sides of the road centerline. Fixes valley/sky spawns on ridges and
 * segments where cliffSide is 'both' or 'none'.
 */
export function resolveUpslopeWallDirXZ(
  heightField: MountainHeightField | null,
  centerPos: Vec3,
  roadTangentXZ: Vec3,
  roadRightXZ: Vec3,
  cliffSide: 'left' | 'right' | 'both' | 'none',
  roadWidthM: number,
): { innerWallDirXZ: Vec3; hasRealWall: boolean } {
  const perpX = -roadTangentXZ.z;
  const perpZ = roadTangentXZ.x;
  const halfW = Math.max(2.1, roadWidthM * 0.5);

  if (heightField) {
    const probeDists = [halfW + 4.5, halfW + 9.0, halfW + 14.0];
    let posMaxRise = -Infinity;
    let negMaxRise = -Infinity;
    for (const d of probeDists) {
      posMaxRise = Math.max(
        posMaxRise,
        heightField.sampleGroundHeight(centerPos.x + perpX * d, centerPos.z + perpZ * d) - centerPos.y,
      );
      negMaxRise = Math.max(
        negMaxRise,
        heightField.sampleGroundHeight(centerPos.x - perpX * d, centerPos.z - perpZ * d) - centerPos.y,
      );
    }
    const bestRise = Math.max(posMaxRise, negMaxRise);
    if (bestRise >= 1.2) {
      const sign = posMaxRise >= negMaxRise ? 1 : -1;
      return {
        innerWallDirXZ: { x: perpX * sign, y: 0, z: perpZ * sign },
        hasRealWall: true,
      };
    }
  }

  const rawInnerX = cliffSide === 'left' ? roadRightXZ.x : -roadRightXZ.x;
  const rawInnerZ = cliffSide === 'left' ? roadRightXZ.z : -roadRightXZ.z;
  const innerSign = rawInnerX * perpX + rawInnerZ * perpZ >= 0 ? 1 : -1;
  return {
    innerWallDirXZ: { x: perpX * innerSign, y: 0, z: perpZ * innerSign },
    hasRealWall: heightField === null,
  };
}

/**
 * Deterministic fractured Himalayan rock displacement (planar cleavage cuts +
 * multi-octave crag noise + recomputed hard normals) so boulders read as
 * broken mountain slate/granite rather than lumpy spheres or geometric dice.
 */
export function displaceFracturedBoulderVertices(
  mesh: Mesh,
  seed: number,
  archetype: 0 | 1 | 2 = 0,
): void {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  const idx = mesh.getIndices();
  if (!pos || !idx) return;
  const displaced = new Float32Array(pos.length);
  const colors = new Float32Array((pos.length / 3) * 4);

  // Measure actual mesh base radius so cleavage cuts & noise scale identically
  // regardless of whether the caller created a unit sphere or a sized boulder.
  let maxRadius = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const r = Math.hypot(pos[i], pos[i + 1], pos[i + 2]);
    if (r > maxRadius) maxRadius = r;
  }
  const baseRadius = maxRadius > 1e-4 ? maxRadius : 1;
  const invBase = 1 / baseRadius;

  const rawAxes =
    archetype === 0
      ? [
          [0.0, 1.0, 0.14],
          [0.86, 0.25, -0.44],
          [-0.75, -0.2, 0.62],
        ]
      : archetype === 1
        ? [
            [0.92, 0.18, 0.34],
            [-0.45, 0.88, 0.12],
            [0.12, -0.35, -0.92],
          ]
        : [
            [0.65, 0.72, -0.22],
            [-0.82, 0.1, 0.56],
            [0.15, -0.96, 0.18],
          ];
  const cutAxes = rawAxes.map(([ax, ay, az]) => {
    const l = Math.hypot(ax, ay, az) || 1;
    return [ax / l, ay / l, az / l] as const;
  });
  const cutDist = archetype === 0 ? 0.68 : archetype === 1 ? 0.76 : 0.72;
  const ySquash = archetype === 0 ? 0.62 : archetype === 1 ? 0.86 : 0.78;
  const zStretch = archetype === 0 ? 1.18 : archetype === 1 ? 0.94 : 1.12;

  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i] * invBase;
    let y = pos[i + 1] * invBase;
    let z = pos[i + 2] * invBase;

    const n1 =
      Math.sin(x * 3.1 + seed * 1.7) *
      Math.cos(y * 3.9 - seed * 0.9) *
      Math.sin(z * 2.8 + seed * 1.3);
    const n2 = Math.cos((x * 1.4 - z * 1.7) * 4.7 + seed * 2.1) * 0.5;
    const strata = Math.sin(y * 7.8 + seed * 0.8) * 0.055;
    const factor = 0.88 + n1 * 0.20 + n2 * 0.12 + strata;
    x *= factor;
    y *= factor;
    z *= factor;

    for (const [ax, ay, az] of cutAxes) {
      const dot = x * ax + y * ay + z * az;
      if (dot > cutDist) {
        const push = (dot - cutDist) * 0.72;
        x -= ax * push;
        y -= ay * push;
        z -= az * push;
      }
    }

    displaced[i] = x * baseRadius;
    displaced[i + 1] = y * ySquash * baseRadius;
    displaced[i + 2] = z * zStretch * baseRadius;

    // Keep rock vertex colors natural granite/slate (avoid crushing to near-black silhouettes).
    const upBias = clamp(y * 0.5 + 0.5, 0, 1);
    const speckle = 0.94 + 0.10 * Math.sin(x * 9.3 + z * 8.1 + seed * 3.4);
    const shade = (0.86 + upBias * 0.18) * speckle;
    const ci = (i / 3) * 4;
    colors[ci] = clamp(shade * 1.03, 0, 1);
    colors[ci + 1] = clamp(shade * 0.98, 0, 1);
    colors[ci + 2] = clamp(shade * 0.92, 0, 1);
    colors[ci + 3] = 1;
  }

  mesh.setVerticesData(VertexBuffer.PositionKind, displaced, true);
  const normals = new Float32Array(displaced.length);
  VertexData.ComputeNormals(displaced, idx, normals);
  mesh.setVerticesData(VertexBuffer.NormalKind, normals, true);
  mesh.setVerticesData(VertexBuffer.ColorKind, colors, false);
  mesh.refreshBoundingInfo(true);
}

export class MountainDisasterDirector {
  private readonly scene: Scene | null;
  private readonly levelId: string;
  private readonly roadGraph: IRoadGraphQuery;
  private readonly originManager: FloatingOriginManager;
  private readonly heightField: MountainHeightField | null;
  private readonly sharedBoulderMat: Material | null;
  private readonly onImpact: ((worldPos: Vec3, intensity: number) => void) | null;

  private readonly boulderMeshes: Mesh[] = [];
  private readonly cloudMeshes: Mesh[] = [];
  private rockMat: PBRMaterial | StandardMaterial | null = null;
  private ownsRockMat = false;
  private rockAlbedoTex: DynamicTexture | null = null;
  private rockBumpTex: DynamicTexture | null = null;
  private snowIceMat: PBRMaterial | StandardMaterial | null = null;
  private mudMat: PBRMaterial | StandardMaterial | null = null;
  private cloudMat: StandardMaterial | null = null;
  private cloudTex: DynamicTexture | null = null;

  private activeDisaster: ActiveDisasterState | null = null;
  private readonly isExtremeExpMap: boolean;
  private sequenceCounter = 0;
  private autoSpawnElapsedS = 0;
  private hasAutoSpawned = false;
  private lastWeather: WeatherId = 'clear';
  private lastCadenceBucket = '';
  private nextAutoSpawnThresholdS = 22;
  private unsubOriginShift: (() => void) | null = null;
  private disposed = false;

  constructor(
    scene: Scene | null,
    levelId: string,
    roadGraph: IRoadGraphQuery,
    originManager: FloatingOriginManager,
    heightField: MountainHeightField | null = null,
    options: MountainDisasterDirectorOptions = {},
  ) {
    this.scene = scene;
    this.levelId = levelId;
    this.isExtremeExpMap = levelId.startsWith('exp-');
    this.roadGraph = roadGraph;
    this.originManager = originManager;
    this.heightField = heightField;
    this.sharedBoulderMat = options.boulderMaterial ?? null;
    this.onImpact = options.onImpact ?? null;
    this.nextAutoSpawnThresholdS = this.computeNextAutoSpawnThreshold('clear');

    if (this.scene && !this.isNullEngine(this.scene)) {
      this.initPooledVisuals(this.scene);
    }

    this.unsubOriginShift = this.originManager.onShift(() => {
      this.syncVisuals();
    });
  }

  private isNullEngine(scene: Scene): boolean {
    const engine = scene.getEngine();
    return (
      !engine ||
      /null/i.test(engine.name ?? '') ||
      /null/i.test(engine.constructor?.name ?? '')
    );
  }

  private createSoftPlumeTexture(scene: Scene): DynamicTexture | null {
    if (typeof document === 'undefined' || this.isNullEngine(scene)) return null;
    try {
      const tex = new DynamicTexture('v0915-disaster-plume-tex', 128, scene, false);
      const ctx = tex.getContext();
      if (!ctx) {
        tex.dispose();
        return null;
      }
      ctx.clearRect(0, 0, 128, 128);
      // Multi-lobe organic dust/snow puff so clouds read as volumetric plumes, never solid spheres.
      const lobes = [
        [64, 66, 56, 0.52],
        [44, 70, 38, 0.34],
        [86, 68, 40, 0.36],
        [60, 48, 34, 0.32],
        [72, 82, 34, 0.28],
      ] as const;
      for (const [cx, cy, r, a] of lobes) {
        const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        grad.addColorStop(0, `rgba(255,255,255,${a})`);
        grad.addColorStop(0.55, `rgba(245,242,238,${a * 0.45})`);
        grad.addColorStop(1, 'rgba(240,238,235,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      tex.hasAlpha = true;
      tex.update(false);
      return tex;
    } catch {
      return null;
    }
  }

  private createRockTextures(scene: Scene): { albedo: DynamicTexture; bump: DynamicTexture } | null {
    if (typeof document === 'undefined' || this.isNullEngine(scene)) return null;
    try {
      const size = 128;
      const albedo = new DynamicTexture('v0916-boulder-albedo', size, scene, true);
      const aCtx = albedo.getContext() as unknown as CanvasRenderingContext2D | null;
      const bump = new DynamicTexture('v0916-boulder-bump', size, scene, true);
      const bCtx = bump.getContext() as unknown as CanvasRenderingContext2D | null;
      if (!aCtx || !bCtx) {
        albedo.dispose();
        bump.dispose();
        return null;
      }
      const rand = seededRand(91607);
      // Stratified Himalayan slate/granite base.
      aCtx.fillStyle = '#5a534b';
      aCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);
      // Rock bedding bands.
      for (let band = 0; band < 18; band++) {
        const y = rand() * size;
        const h = 2 + rand() * 8;
        const warm = rand() > 0.45;
        const alpha = 0.08 + rand() * 0.16;
        aCtx.fillStyle = warm ? `rgba(128,112,92,${alpha})` : `rgba(42,40,38,${alpha})`;
        aCtx.fillRect(0, y, size, h);
        bCtx.fillStyle = warm ? `rgba(210,210,210,${alpha * 1.4})` : `rgba(45,45,45,${alpha * 1.5})`;
        bCtx.fillRect(0, y, size, h);
      }
      // Fractures and mineral flecks.
      for (let i = 0; i < 16; i++) {
        const x0 = rand() * size;
        const y0 = rand() * size;
        const x1 = x0 + (rand() - 0.5) * 44;
        const y1 = y0 + (rand() - 0.5) * 24;
        aCtx.strokeStyle = 'rgba(28,25,22,0.45)';
        aCtx.lineWidth = 1 + rand() * 1.4;
        aCtx.beginPath();
        aCtx.moveTo(x0, y0);
        aCtx.lineTo(x1, y1);
        aCtx.stroke();
        bCtx.strokeStyle = 'rgba(20,20,20,0.65)';
        bCtx.lineWidth = 1.2 + rand() * 1.4;
        bCtx.beginPath();
        bCtx.moveTo(x0, y0);
        bCtx.lineTo(x1, y1);
        bCtx.stroke();
      }
      for (let i = 0; i < 240; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 0.8 + rand() * 2.2;
        const light = rand() > 0.5;
        aCtx.fillStyle = light ? 'rgba(165,152,136,0.2)' : 'rgba(34,32,30,0.24)';
        aCtx.beginPath();
        aCtx.arc(x, y, r, 0, Math.PI * 2);
        aCtx.fill();
        bCtx.fillStyle = light ? 'rgba(235,235,235,0.25)' : 'rgba(40,40,40,0.25)';
        bCtx.beginPath();
        bCtx.arc(x, y, r, 0, Math.PI * 2);
        bCtx.fill();
      }
      albedo.update(true);
      bump.update(true);
      return { albedo, bump };
    } catch {
      return null;
    }
  }

  private initPooledVisuals(scene: Scene): void {
    if (this.sharedBoulderMat) {
      this.rockMat = this.sharedBoulderMat as PBRMaterial;
      this.ownsRockMat = false;
    } else {
      const mat = new PBRMaterial('v0916-disaster-rock-mat', scene);
      mat.albedoColor = Color3.FromHexString('#968877');
      mat.metallic = 0.0;
      mat.roughness = 0.92;
      mat.environmentIntensity = 0.85;
      const tex = this.createRockTextures(scene);
      if (tex) {
        this.rockAlbedoTex = tex.albedo;
        this.rockBumpTex = tex.bump;
        mat.albedoTexture = tex.albedo;
        mat.bumpTexture = tex.bump;
        mat.bumpTexture.level = 0.75;
      }
      this.rockMat = mat;
      this.ownsRockMat = true;
    }

    const snowMat = new PBRMaterial('v0916-disaster-snow-mat', scene);
    snowMat.albedoColor = Color3.FromHexString('#cfd8e3');
    snowMat.metallic = 0.0;
    snowMat.roughness = 0.86;
    snowMat.environmentIntensity = 0.72;
    this.snowIceMat = snowMat;

    const mudMat = new PBRMaterial('v0916-disaster-mud-mat', scene);
    mudMat.albedoColor = Color3.FromHexString('#57402c');
    mudMat.metallic = 0.0;
    mudMat.roughness = 0.48;
    mudMat.environmentIntensity = 0.8;
    this.mudMat = mudMat;

    this.cloudTex = this.createSoftPlumeTexture(scene);
    this.cloudMat = new StandardMaterial('v0912-disaster-cloud-mat', scene);
    this.cloudMat.diffuseColor = new Color3(0.72, 0.68, 0.62);
    this.cloudMat.emissiveColor = new Color3(0.03, 0.025, 0.02);
    this.cloudMat.specularColor = Color3.Black();
    this.cloudMat.backFaceCulling = false;
    this.cloudMat.disableDepthWrite = true;
    this.cloudMat.alpha = 0.28;
    if (this.cloudTex) {
      this.cloudMat.diffuseTexture = this.cloudTex;
      this.cloudMat.useAlphaFromDiffuseTexture = true;
    }

    for (let i = 0; i < POOL_BOULDER_COUNT; i++) {
      const mesh = MeshBuilder.CreateIcoSphere(
        `v0912-disaster-boulder-${i}`,
        { radius: 0.96, subdivisions: 2, flat: true, updatable: true },
        scene,
      );
      displaceFracturedBoulderVertices(mesh, (i + 1) * 3.17, (i % 3) as 0 | 1 | 2);
      mesh.material = this.rockMat;
      mesh.receiveShadows = true;
      mesh.isPickable = false;
      mesh.isVisible = false;
      this.boulderMeshes.push(mesh);
    }

    for (let i = 0; i < POOL_CLOUD_COUNT; i++) {
      const mesh = MeshBuilder.CreatePlane(
        `v0912-disaster-cloud-${i}`,
        { width: 1.85, height: 1.25, sideOrientation: Mesh.DOUBLESIDE },
        scene,
      );
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
      mesh.material = this.cloudMat;
      mesh.isPickable = false;
      mesh.isVisible = false;
      this.cloudMeshes.push(mesh);
    }
  }

  private computeNextAutoSpawnThreshold(weather: WeatherId): number {
    const { minS, maxS } = getDisasterCadenceRange(this.levelId, weather, this.hasAutoSpawned);
    if (maxS <= minS) return minS;
    const rng = seededRand(hashLevelId(`${this.levelId}:cadence`) + this.sequenceCounter * 137 + 17);
    return minS + (maxS - minS) * rng();
  }

  public trigger(
    kindArg?: MountainDisasterKind,
    playerWorldPos?: Vec3,
    playerForward?: Vec3,
  ): ActiveDisasterSnapshot | null {
    return this.spawnDisaster(kindArg, playerWorldPos, playerForward, true);
  }

  private spawnDisaster(
    kindArg: MountainDisasterKind | undefined,
    playerWorldPos: Vec3 | undefined,
    playerForward: Vec3 | undefined,
    emitPendingWarning: boolean,
  ): ActiveDisasterSnapshot | null {
    if (this.disposed) return null;

    const seq = this.sequenceCounter++;
    const kind = kindArg ?? pickDisasterKindForLevel(this.levelId, this.lastWeather, seq);

    const pPos: Vec3 = playerWorldPos
      ? { ...playerWorldPos }
      : { ...this.roadGraph.sampleSegment(this.roadGraph.getGraph().segments[0]?.id ?? 'seg-main-01', 0.1).worldPos };
    const fwdXZ = vec3Normalize(
      {
        x: playerForward?.x ?? 0,
        y: 0,
        z: playerForward?.z ?? 1,
      },
      { x: 0, y: 0, z: 1 },
    );

    const leadRng = seededRand(hashLevelId(`${this.levelId}:lead`) + seq * 97 + 13);
    const leadDistM = this.isExtremeExpMap ? 26 + leadRng() * 12 : 30;
    const aheadWorldPos = vec3Add(pPos, vec3Scale(fwdXZ, leadDistM));
    const sample = this.roadGraph.findClosestSample(aheadWorldPos);

    const roadTangentXZ = vec3Normalize(
      { x: sample.tangent.x, y: 0, z: sample.tangent.z },
      fwdXZ,
    );
    const roadWidthM = Math.max(4.2, sample.widthM || 5.2);
    const halfW = roadWidthM * 0.5;
    const roadRightXZ = vec3Normalize(
      { x: sample.right.x, y: 0, z: sample.right.z },
      { x: -roadTangentXZ.z, y: 0, z: roadTangentXZ.x },
    );
    // Probe real terrain heights on BOTH sides of the road so boulders ALWAYS
    // break loose from an actual rising mountain cut wall — never from valley air.
    const { innerWallDirXZ, hasRealWall } = resolveUpslopeWallDirXZ(
      this.heightField,
      sample.worldPos,
      roadTangentXZ,
      roadRightXZ,
      sample.cliffSide,
      roadWidthM,
    );
    const cliffDirXZ = vec3Scale(innerWallDirXZ, -1);

    const rand = seededRand(seq * 7919 + kind.length * 131 + Math.round(sample.sNorm * 10000));

    const activeBoulderCount = kind === 'tremor' ? 6 : POOL_BOULDER_COUNT;
    const boulders: DisasterBoulderState[] = [];

    for (let i = 0; i < POOL_BOULDER_COUNT; i++) {
      const active = i < activeBoulderCount;
      const radius = 0.52 + rand() * 0.68; // 0.52..1.20 m realistic Himalayan scree/boulder range
      const overshoots = kind === 'tremor' ? true : i < 4;

      const alongOffset = (rand() - 0.5) * 14;
      let wallOffset = halfW + 3.2 + rand() * 4.8;
      let startX = sample.worldPos.x + roadTangentXZ.x * alongOffset + innerWallDirXZ.x * wallOffset;
      let startZ = sample.worldPos.z + roadTangentXZ.z * alongOffset + innerWallDirXZ.z * wallOffset;
      let startY = sample.worldPos.y + (hasRealWall ? 8.5 + rand() * 6.5 : radius * 0.45);

      if (this.heightField) {
        const roadCenterY = this.heightField.sampleGroundHeight(
          sample.worldPos.x + roadTangentXZ.x * alongOffset,
          sample.worldPos.z + roadTangentXZ.z * alongOffset,
        );
        if (hasRealWall) {
          // Walk outward along the inner rock wall until we find genuine rising slope face.
          let bestWallY = this.heightField.sampleGroundHeight(startX, startZ);
          if (bestWallY < roadCenterY + 2.4) {
            for (let step = 1; step <= 6; step++) {
              const probeOffset = wallOffset + step * 1.8;
              const px = sample.worldPos.x + roadTangentXZ.x * alongOffset + innerWallDirXZ.x * probeOffset;
              const pz = sample.worldPos.z + roadTangentXZ.z * alongOffset + innerWallDirXZ.z * probeOffset;
              const py = this.heightField.sampleGroundHeight(px, pz);
              if (py > bestWallY) {
                bestWallY = py;
                wallOffset = probeOffset;
                startX = px;
                startZ = pz;
              }
              if (bestWallY >= roadCenterY + 3.5) break;
            }
          }
          // Seat boulder right on the rising rock wall face (never floating out in thin sky).
          startY = bestWallY + radius * 0.42;
        } else {
          // No steep cliff wall on either side (ridge/plateau): keep scree seated directly
          // on the shoulder ground instead of floating 2.2 m in open air.
          wallOffset = halfW + 1.4 + rand() * 1.8;
          startX = sample.worldPos.x + roadTangentXZ.x * alongOffset + innerWallDirXZ.x * wallOffset;
          startZ = sample.worldPos.z + roadTangentXZ.z * alongOffset + innerWallDirXZ.z * wallOffset;
          startY = this.heightField.sampleGroundHeight(startX, startZ) + radius * 0.42;
        }
      }

      const startPos: Vec3 = { x: startX, y: startY, z: startZ };

      // Guarantee >= 3.1 m drivable gap between settled shoulder boulders
      // (inner edge of each shoulder boulder sits at least 1.62 m from centerline -> >= 3.24 m clear gap).
      const shoulderSideSign = i % 2 === 0 ? 1 : -1;
      const settledLatM = shoulderSideSign * Math.max(halfW * 0.84, 1.62 + radius);
      // Overshot boulders roll/bounce onto the road deck before tumbling over the outer valley drop.
      const bounceLatM = -halfW * (0.12 + rand() * 0.34);
      const targetLatM = overshoots ? bounceLatM : settledLatM;

      const targetAlong = alongOffset + (rand() - 0.5) * 2.6;
      const targetX = sample.worldPos.x + roadTangentXZ.x * targetAlong + innerWallDirXZ.x * targetLatM;
      const targetZ = sample.worldPos.z + roadTangentXZ.z * targetAlong + innerWallDirXZ.z * targetLatM;
      const targetGroundY = this.heightField
        ? this.heightField.sampleGroundHeight(targetX, targetZ)
        : sample.worldPos.y;
      const targetPos: Vec3 = {
        x: targetX,
        y: targetGroundY + radius * 0.54,
        z: targetZ,
      };

      // Realistic breakaway velocity: small push straight out/down off the rock wall
      // so gravity & real cliff normal drive the tumble (not a cannonball horizontal arc).
      const alongSpeed = (targetAlong - alongOffset) * (0.28 + rand() * 0.25);
      const outwardSpeed = this.heightField
        ? (overshoots ? 2.6 + rand() * 1.4 : 1.4 + rand() * 1.1)
        : (targetPos.x - startPos.x) * cliffDirXZ.x + (targetPos.z - startPos.z) * cliffDirXZ.z;
      const fallbackFlight = overshoots ? 0.9 + rand() * 0.25 : 1.25 + rand() * 0.3;
      const vx = this.heightField
        ? cliffDirXZ.x * outwardSpeed + roadTangentXZ.x * alongSpeed
        : (targetPos.x - startPos.x) / fallbackFlight;
      const vz = this.heightField
        ? cliffDirXZ.z * outwardSpeed + roadTangentXZ.z * alongSpeed
        : (targetPos.z - startPos.z) / fallbackFlight;
      const vy = this.heightField
        ? -0.8 - rand() * 0.9
        : (targetPos.y - startPos.y + 0.5 * GRAVITY_MPS2 * fallbackFlight * fallbackFlight) / fallbackFlight;

      boulders.push({
        active,
        overshoots,
        settled: false,
        bounced: false,
        released: false,
        delayS: i * 0.16 + rand() * 0.18,
        radius,
        impactCooldownS: 0,
        bounceCount: 0,
        settledLatTargetM: settledLatM,
        startWorldPos: { ...startPos },
        worldPos: { ...startPos },
        targetWorldPos: targetPos,
        velocity: { x: vx, y: vy, z: vz },
        rot: { x: rand() * Math.PI, y: rand() * Math.PI, z: rand() * Math.PI },
        angVel: {
          x: (rand() - 0.5) * 3.8,
          y: (rand() - 0.5) * 2.4,
          z: (rand() - 0.5) * 3.8,
        },
        scaleBias: {
          x: 0.90 + rand() * 0.28,
          y: 0.72 + rand() * 0.24,
          z: 0.90 + rand() * 0.28,
        },
        hitCooldownS: 0,
      });
    }

    const clouds: DisasterCloudState[] = [];
    for (let i = 0; i < POOL_CLOUD_COUNT; i++) {
      const alongOffsetM = (i - 1.5) * 5.2;
      const startLatM = kind === 'avalanche' ? 7.5 + i * 1.1 : kind === 'mudslide' ? 5.5 + i * 0.8 : 3.2 + i * 0.75;
      const endLatM = kind === 'avalanche' ? -8.5 - i * 1.1 : kind === 'mudslide' ? -6.0 - i * 0.8 : -3.4 - i * 0.65;
      // Avalanche snow wall & mudslide wash plumes read fuller and hug the slope closely.
      const baseScale =
        kind === 'avalanche'
          ? 2.8 + (i % 2) * 0.9
          : kind === 'mudslide'
            ? 1.9 + (i % 2) * 0.55
            : kind === 'tremor'
              ? 1.05 + (i % 2) * 0.25
              : 1.25 + (i % 2) * 0.35;
      const baseHeightM =
        kind === 'avalanche' ? 0.95 + (i % 2) * 0.35 : kind === 'mudslide' ? 0.48 + (i % 2) * 0.18 : 0.55 + (i % 2) * 0.2;
      const cx = sample.worldPos.x + roadTangentXZ.x * alongOffsetM + innerWallDirXZ.x * startLatM;
      const cz = sample.worldPos.z + roadTangentXZ.z * alongOffsetM + innerWallDirXZ.z * startLatM;
      const cy = (this.heightField ? this.heightField.sampleGroundHeight(cx, cz) : sample.worldPos.y) + baseHeightM;

      clouds.push({
        active: kind === 'tremor' ? i < 2 : true,
        alongOffsetM,
        startLatM,
        endLatM,
        baseHeightM,
        baseScale,
        worldPos: { x: cx, y: cy, z: cz },
        scale: baseScale * 0.3,
        phaseOffset: i * 0.12,
      });
    }

    this.activeDisaster = {
      id: `disaster-${kind}-${seq}`,
      kind,
      phase: 'warning',
      segmentId: sample.segmentId,
      sNorm: sample.sNorm,
      centerWorldPos: { ...sample.worldPos },
      roadTangentXZ,
      innerWallDirXZ,
      cliffDirXZ,
      triggerForwardXZ: fwdXZ,
      roadWidthM,
      phaseElapsedS: 0,
      totalElapsedS: 0,
      playerEnteredZone: false,
      bonusAwarded: false,
      pendingEvent: emitPendingWarning ? 'warning' : null,
      boulders,
      clouds,
    };

    this.applyMaterialThemeForKind(kind);
    this.syncVisuals();

    return this.getSnapshot(pPos);
  }

  private applyMaterialThemeForKind(kind: MountainDisasterKind): void {
    if (!this.scene || this.boulderMeshes.length === 0) return;

    const boulderMat =
      kind === 'avalanche'
        ? this.snowIceMat
        : kind === 'mudslide'
          ? this.mudMat
          : this.rockMat;

    if (boulderMat) {
      for (const mesh of this.boulderMeshes) {
        mesh.material = boulderMat;
      }
    }

    if (this.cloudMat) {
      if (kind === 'avalanche') {
        this.cloudMat.diffuseColor.set(0.88, 0.92, 0.96);
        this.cloudMat.emissiveColor.set(0.05, 0.06, 0.08);
        this.cloudMat.alpha = 0.34;
      } else if (kind === 'mudslide') {
        this.cloudMat.diffuseColor.set(0.32, 0.24, 0.16);
        this.cloudMat.emissiveColor.set(0, 0, 0);
        this.cloudMat.alpha = 0.28;
      } else if (kind === 'tremor') {
        this.cloudMat.diffuseColor.set(0.56, 0.5, 0.44);
        this.cloudMat.emissiveColor.set(0, 0, 0);
        this.cloudMat.alpha = 0.18;
      } else {
        this.cloudMat.diffuseColor.set(0.62, 0.57, 0.51);
        this.cloudMat.emissiveColor.set(0, 0, 0);
        this.cloudMat.alpha = 0.24;
      }
    }
  }

  public update(input: MountainDisasterUpdateInput): MountainDisasterUpdateResult {
    if (this.disposed) {
      return { event: null, survivedBonusCr: 0 };
    }

    const dt = Number.isFinite(input.dt) ? clamp(input.dt, 0, 0.25) : 0;
    this.lastWeather = input.weather;
    const cadenceBucket = `${this.hasAutoSpawned ? 1 : 0}:${input.weather}`;
    if (cadenceBucket !== this.lastCadenceBucket) {
      this.lastCadenceBucket = cadenceBucket;
      this.nextAutoSpawnThresholdS = this.computeNextAutoSpawnThreshold(input.weather);
    }

    let event: 'warning' | 'strike' | 'cleared' | null = null;
    let survivedBonusCr = 0;

    if (!this.activeDisaster) {
      if (input.autoSpawnEnabled && input.speedKmh > 7) {
        this.autoSpawnElapsedS += dt;
        const threshold = this.nextAutoSpawnThresholdS;
        if (this.autoSpawnElapsedS >= threshold) {
          this.autoSpawnElapsedS = 0;
          this.hasAutoSpawned = true;
          const kind = pickDisasterKindForLevel(
            this.levelId,
            input.weather,
            this.sequenceCounter,
          );
          this.lastCadenceBucket = `1:${input.weather}`;
          this.nextAutoSpawnThresholdS = this.computeNextAutoSpawnThreshold(input.weather);
          this.spawnDisaster(kind, input.playerWorldPos, input.playerForward, false);
          event = 'warning';
        }
      }
      return { event, survivedBonusCr };
    }

    const d = this.activeDisaster;
    if (d.pendingEvent) {
      event = d.pendingEvent;
      d.pendingEvent = null;
    }

    d.phaseElapsedS += dt;
    d.totalElapsedS += dt;

    for (const b of d.boulders) {
      if (b.hitCooldownS > 0) {
        b.hitCooldownS = Math.max(0, b.hitCooldownS - dt);
      }
    }

    // Survivor bonus evaluation (rockslide, avalanche, mudslide)
    if (
      d.kind !== 'tremor' &&
      !d.bonusAwarded &&
      (d.phase === 'active' || d.phase === 'aftermath')
    ) {
      const dx = input.playerWorldPos.x - d.centerWorldPos.x;
      const dz = input.playerWorldPos.z - d.centerWorldPos.z;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist <= 26) {
        d.playerEnteredZone = true;
      }
      if (d.playerEnteredZone) {
        const fwdXZ = vec3Normalize(
          { x: input.playerForward.x, y: 0, z: input.playerForward.z },
          d.triggerForwardXZ,
        );
        const alongFwd = dx * fwdXZ.x + dz * fwdXZ.z;
        if (alongFwd > 22) {
          d.bonusAwarded = true;
          survivedBonusCr = SURVIVOR_BONUS_CR;
        }
      }
    }

    this.stepVisualSim(d, dt);

    const timings = PHASE_TIMINGS[d.kind];
    if (d.phase === 'warning' && d.phaseElapsedS >= timings.warningS) {
      d.phase = 'active';
      d.phaseElapsedS = 0;
      event = 'strike';
    } else if (d.phase === 'active' && d.phaseElapsedS >= timings.activeS) {
      if (timings.aftermathS > 0) {
        d.phase = 'aftermath';
        d.phaseElapsedS = 0;
      } else {
        if (d.kind === 'tremor' && !d.bonusAwarded && input.speedKmh > 2) {
          d.bonusAwarded = true;
          survivedBonusCr = SURVIVOR_BONUS_CR;
        }
        this.clearDisaster();
        event = 'cleared';
        return { event, survivedBonusCr };
      }
    } else if (d.phase === 'aftermath' && d.phaseElapsedS >= timings.aftermathS) {
      this.clearDisaster();
      event = 'cleared';
      return { event, survivedBonusCr };
    }

    this.syncVisuals();
    return { event, survivedBonusCr };
  }

  private stepVisualSim(d: ActiveDisasterState, dt: number): void {
    const timings = PHASE_TIMINGS[d.kind];
    const halfW = d.roadWidthM * 0.5;

    if (d.phase === 'warning') {
      const jitter = Math.sin(d.totalElapsedS * 26) * 0.07;
      for (let i = 0; i < d.boulders.length; i++) {
        const b = d.boulders[i];
        if (!b.active) continue;
        const t = clamp(d.phaseElapsedS / Math.max(0.1, timings.warningS), 0, 1);
        // Cling right against the real rock face with subtle loosening creep.
        const creepM = t * 0.42;
        const bx = b.startWorldPos.x + d.cliffDirXZ.x * creepM + jitter * (i % 2 === 0 ? 1 : -1) * d.roadTangentXZ.x;
        const bz = b.startWorldPos.z + d.cliffDirXZ.z * creepM + jitter * (i % 2 === 0 ? 1 : -1) * d.roadTangentXZ.z;
        const groundY = this.heightField
          ? this.heightField.sampleGroundHeight(bx, bz)
          : b.startWorldPos.y - b.radius * 0.42 - t * 0.35;
        b.worldPos.x = bx;
        b.worldPos.y = groundY + b.radius * 0.42;
        b.worldPos.z = bz;
        b.rot.x += jitter * 0.25 * dt * 10;
      }
      for (const c of d.clouds) {
        const cx = d.centerWorldPos.x + d.roadTangentXZ.x * c.alongOffsetM + d.innerWallDirXZ.x * c.startLatM;
        const cz = d.centerWorldPos.z + d.roadTangentXZ.z * c.alongOffsetM + d.innerWallDirXZ.z * c.startLatM;
        const groundY = this.heightField ? this.heightField.sampleGroundHeight(cx, cz) : d.centerWorldPos.y;
        c.worldPos.x = cx;
        c.worldPos.y = groundY + c.baseHeightM;
        c.worldPos.z = cz;
        c.scale = c.baseScale * 0.35;
      }
      return;
    }

    if (d.phase === 'active') {
      for (const b of d.boulders) {
        if (!b.active || b.settled) continue;
        if (b.impactCooldownS > 0) {
          b.impactCooldownS = Math.max(0, b.impactCooldownS - dt);
        }
        if (!b.released) {
          if (d.phaseElapsedS >= b.delayS) {
            b.released = true;
          } else {
            continue;
          }
        }

        b.velocity.y -= GRAVITY_MPS2 * dt;
        b.worldPos.x += b.velocity.x * dt;
        b.worldPos.y += b.velocity.y * dt;
        b.worldPos.z += b.velocity.z * dt;

        const relX = b.worldPos.x - d.centerWorldPos.x;
        const relZ = b.worldPos.z - d.centerWorldPos.z;
        const latOnInner = relX * d.innerWallDirXZ.x + relZ * d.innerWallDirXZ.z;
        const isPastCliffEdge = latOnInner < -(halfW + 0.9);

        const ground = sampleGroundHeightAndNormal(
          this.heightField,
          b.worldPos.x,
          b.worldPos.z,
          d.centerWorldPos.y,
        );
        const embedHeight = b.radius * 0.56;
        const floorY = ground.y + embedHeight;

        if (!isPastCliffEdge || !b.overshoots) {
          if (b.worldPos.y <= floorY) {
            b.worldPos.y = floorY;
            const vn =
              b.velocity.x * ground.nx +
              b.velocity.y * ground.ny +
              b.velocity.z * ground.nz;

            if (vn < 0) {
              const impactSpeed = -vn;
              if (impactSpeed > 2.2 && b.impactCooldownS <= 0 && this.onImpact) {
                b.impactCooldownS = 0.28;
                this.onImpact(
                  { x: b.worldPos.x, y: ground.y + 0.15, z: b.worldPos.z },
                  clamp(impactSpeed / 12, 0.35, 1.4),
                );
              }
              b.bounced = true;
              b.bounceCount++;
              const restitution = b.overshoots ? 0.36 : Math.max(0.14, 0.32 - b.bounceCount * 0.08);
              // Reflect velocity off the REAL terrain surface normal.
              b.velocity.x -= (1 + restitution) * vn * ground.nx;
              b.velocity.y -= (1 + restitution) * vn * ground.ny;
              b.velocity.z -= (1 + restitution) * vn * ground.nz;

              // Tangential rock-on-rock friction / energy dissipation.
              const tangDamp = b.overshoots ? 0.88 : 0.62;
              const vNewN =
                b.velocity.x * ground.nx +
                b.velocity.y * ground.ny +
                b.velocity.z * ground.nz;
              const tx = b.velocity.x - vNewN * ground.nx;
              const ty = b.velocity.y - vNewN * ground.ny;
              const tz = b.velocity.z - vNewN * ground.nz;
              b.velocity.x = vNewN * ground.nx + tx * tangDamp;
              b.velocity.y = vNewN * ground.ny + ty * tangDamp;
              b.velocity.z = vNewN * ground.nz + tz * tangDamp;

              if (b.overshoots && b.bounceCount === 1) {
                // Keep overshooting rocks carrying cleanly over the valley drop edge.
                b.velocity.x += d.cliffDirXZ.x * 2.4;
                b.velocity.z += d.cliffDirXZ.z * 2.4;
              }
            }

            // Rolling deceleration on flat road/shoulder for non-overshooting boulders.
            if (!b.overshoots) {
              const horizSpeed = Math.hypot(b.velocity.x, b.velocity.z);
              const rollFriction = Math.exp(-2.8 * dt);
              b.velocity.x *= rollFriction;
              b.velocity.z *= rollFriction;

              // Gentle lateral check on road deck so shoulder rocks naturally come to rest
              // outside the >= 3.1m center drivable gap without teleporting.
              if (Math.abs(latOnInner) < 1.62 + b.radius && b.bounced) {
                const desiredSign = b.settledLatTargetM >= 0 ? 1 : -1;
                b.velocity.x += d.innerWallDirXZ.x * desiredSign * 4.5 * dt;
                b.velocity.z += d.innerWallDirXZ.z * desiredSign * 4.5 * dt;
              }

              if (horizSpeed < 0.5 && b.bounceCount >= 2 && Math.abs(b.velocity.y) < 1.1) {
                b.settled = true;
                // Keep the boulder grounded right where it rolled — no sudden teleport snap.
                // If still slightly inside the center lane, bias only its target metadata
                // and nudge gently via rolling force on earlier frames.
                const settleY = this.heightField
                  ? this.heightField.sampleGroundHeight(b.worldPos.x, b.worldPos.z)
                  : d.centerWorldPos.y;
                b.worldPos.y = settleY + b.radius * 0.50;
                if (Math.abs(latOnInner) >= 1.62 + b.radius) {
                  b.targetWorldPos.x = b.worldPos.x;
                  b.targetWorldPos.y = b.worldPos.y;
                  b.targetWorldPos.z = b.worldPos.z;
                }
                b.velocity.x = 0;
                b.velocity.y = 0;
                b.velocity.z = 0;
                b.angVel.x = 0;
                b.angVel.y = 0;
                b.angVel.z = 0;
              }
            }

            // Couple tumbling spin to actual rolling velocity over ground (v / r).
            const invR = 1 / Math.max(0.25, b.radius);
            b.angVel.x = b.velocity.z * invR;
            b.angVel.z = -b.velocity.x * invR;
            b.angVel.y *= 0.96;
          }
        } else if (b.overshoots && b.worldPos.y < d.centerWorldPos.y - 45) {
          b.active = false;
        }

        b.rot.x += b.angVel.x * dt;
        b.rot.y += b.angVel.y * dt;
        b.rot.z += b.angVel.z * dt;
      }

      const activeT = clamp(d.phaseElapsedS / Math.max(0.1, timings.activeS), 0, 1);
      for (const c of d.clouds) {
        const localT = clamp((activeT - c.phaseOffset * 0.4) / (1 - c.phaseOffset * 0.4), 0, 1);
        const eased = 1 - Math.pow(1 - localT, 2);
        const lat = c.startLatM + (c.endLatM - c.startLatM) * eased;
        const cx = d.centerWorldPos.x + d.roadTangentXZ.x * c.alongOffsetM + d.innerWallDirXZ.x * lat;
        const cz = d.centerWorldPos.z + d.roadTangentXZ.z * c.alongOffsetM + d.innerWallDirXZ.z * lat;
        const groundY = this.heightField ? this.heightField.sampleGroundHeight(cx, cz) : d.centerWorldPos.y;
        c.worldPos.x = cx;
        c.worldPos.y = groundY + c.baseHeightM + Math.sin(localT * Math.PI) * 0.25;
        c.worldPos.z = cz;
        c.scale = c.baseScale * (0.7 + Math.sin(localT * Math.PI) * 0.45);
      }
      return;
    }

    // Aftermath: let moving shoulder boulders settle naturally right where they rest
    // on real terrain (never teleporting to targetWorldPos) & fade dust plumes.
    for (const b of d.boulders) {
      if (!b.active) continue;
      if (b.overshoots) {
        b.active = false;
      } else if (!b.settled) {
        const settleGroundY = this.heightField
          ? this.heightField.sampleGroundHeight(b.worldPos.x, b.worldPos.z)
          : d.centerWorldPos.y;
        const floorY = settleGroundY + b.radius * 0.50;
        if (b.worldPos.y > floorY) {
          b.velocity.y -= GRAVITY_MPS2 * dt;
          b.worldPos.x += b.velocity.x * dt;
          b.worldPos.y = Math.max(floorY, b.worldPos.y + b.velocity.y * dt);
          b.worldPos.z += b.velocity.z * dt;
          b.velocity.x *= Math.exp(-3.2 * dt);
          b.velocity.z *= Math.exp(-3.2 * dt);
        } else {
          b.settled = true;
          b.worldPos.y = floorY;
          b.velocity.x = 0;
          b.velocity.y = 0;
          b.velocity.z = 0;
          b.angVel.x = 0;
          b.angVel.y = 0;
          b.angVel.z = 0;
        }
      }
    }

    const fade = 1 - clamp(d.phaseElapsedS / Math.max(0.1, timings.aftermathS), 0, 1);
    for (const c of d.clouds) {
      const groundY = this.heightField
        ? this.heightField.sampleGroundHeight(c.worldPos.x, c.worldPos.z)
        : d.centerWorldPos.y;
      c.scale = c.baseScale * (0.24 + 0.48 * fade);
      c.worldPos.y = groundY + c.baseHeightM * (0.55 + 0.45 * fade);
    }
    if (this.cloudMat) {
      this.cloudMat.alpha = (d.kind === 'avalanche' ? 0.36 : 0.26) * fade;
    }
  }

  public queryPhysicsEffectAt(playerWorldPos: Vec3): DisasterPhysicsEffect {
    const d = this.activeDisaster;
    if (!d) return { ...NEUTRAL_PHYSICS_EFFECT };

    const isTremor = d.kind === 'tremor';
    const zoneActive = isTremor
      ? d.phase === 'active'
      : d.phase === 'active' || d.phase === 'aftermath';

    if (!zoneActive) {
      return { ...NEUTRAL_PHYSICS_EFFECT };
    }

    let active = false;
    let frictionMultiplier = 1;
    let equivalentFluidDepthM = 0;
    let lateralPushMps = 0;
    let rumbleAmp = 0;
    let surfaceOverride: 'rock' | 'mud' | null = null;
    let boulderHitImpulse: Vec3 | null = null;

    const distToCenter = vec3Distance(playerWorldPos, d.centerWorldPos);
    const zoneRadiusM = isTremor ? 60 : 20;

    if (distToCenter <= zoneRadiusM) {
      active = true;
      if (d.kind === 'avalanche') {
        frictionMultiplier = 0.62;
        equivalentFluidDepthM = 0.34;
        lateralPushMps = 5.5;
        rumbleAmp = 0.8;
      } else if (d.kind === 'mudslide') {
        surfaceOverride = 'mud';
        equivalentFluidDepthM = 0.38;
        frictionMultiplier = 0.66;
        lateralPushMps = 3.5;
        rumbleAmp = 0.72;
      } else if (d.kind === 'rockslide') {
        surfaceOverride = 'rock';
        frictionMultiplier = 0.85;
        rumbleAmp = 0.7;
      } else {
        frictionMultiplier = 0.8;
        rumbleAmp = 0.92;
      }
    }

    // Boulder collision impulse check (active or settled boulders near vehicle)
    for (const b of d.boulders) {
      if (!b.active || b.hitCooldownS > 0) continue;
      const dx = playerWorldPos.x - b.worldPos.x;
      const dy = playerWorldPos.y - b.worldPos.y;
      const dz = playerWorldPos.z - b.worldPos.z;
      const horizDist = Math.hypot(dx, dz);
      if (Math.abs(dy) > b.radius + 2.6) continue;
      if (horizDist < b.radius + 1.15) {
        b.hitCooldownS = BOULDER_HIT_COOLDOWN_S;
        let nx = d.cliffDirXZ.x;
        let nz = d.cliffDirXZ.z;
        if (horizDist > 1e-4) {
          nx = dx / horizDist;
          nz = dz / horizDist;
        }
        const t = clamp((b.radius - 0.6) / 0.8, 0, 1);
        const speed = 3.2 + t * 1.6; // 3.2..4.8 m/s
        boulderHitImpulse = { x: nx * speed, y: 0, z: nz * speed };
        active = true;
        break;
      }
    }

    if (!active) {
      return { ...NEUTRAL_PHYSICS_EFFECT };
    }

    // Stronger storm/fog escalation on exp-* extreme passes (capped so always controllable).
    if (this.isExtremeExpMap) {
      if (this.lastWeather === 'storm') {
        frictionMultiplier = clamp(frictionMultiplier * 0.88, 0.42, 1);
        lateralPushMps *= 1.18;
        equivalentFluidDepthM *= 1.12;
        rumbleAmp = Math.min(1, rumbleAmp * 1.12);
      } else if (this.lastWeather === 'fog') {
        frictionMultiplier = clamp(frictionMultiplier * 0.94, 0.42, 1);
        lateralPushMps *= 1.08;
        rumbleAmp = Math.min(1, rumbleAmp * 1.06);
      } else if (this.lastWeather === 'rain') {
        frictionMultiplier = clamp(frictionMultiplier * 0.93, 0.42, 1);
        equivalentFluidDepthM *= 1.1;
      }
    }

    return {
      active,
      kind: d.kind,
      frictionMultiplier,
      equivalentFluidDepthM,
      lateralPushMps,
      rumbleAmp,
      surfaceOverride,
      boulderHitImpulse,
    };
  }

  public getSnapshot(playerWorldPos?: Vec3): ActiveDisasterSnapshot | null {
    const d = this.activeDisaster;
    if (!d) return null;

    const { headline, advisory } = getHeadlineAndAdvisory(d.kind, d.phase);
    const timings = PHASE_TIMINGS[d.kind];
    const phaseDuration =
      d.phase === 'warning'
        ? timings.warningS
        : d.phase === 'active'
          ? timings.activeS
          : timings.aftermathS;

    let distanceAheadM = 0;
    if (playerWorldPos) {
      const dx = d.centerWorldPos.x - playerWorldPos.x;
      const dz = d.centerWorldPos.z - playerWorldPos.z;
      distanceAheadM = dx * d.triggerForwardXZ.x + dz * d.triggerForwardXZ.z;
    }

    return {
      id: d.id,
      kind: d.kind,
      phase: d.phase,
      headline,
      advisory,
      segmentId: d.segmentId,
      sNorm: d.sNorm,
      centerWorldPos: { ...d.centerWorldPos },
      distanceAheadM,
      remainingS: Math.max(0, phaseDuration - d.phaseElapsedS),
    };
  }

  public clearDisaster(): void {
    this.activeDisaster = null;
    for (const mesh of this.boulderMeshes) {
      mesh.isVisible = false;
    }
    for (const mesh of this.cloudMeshes) {
      mesh.isVisible = false;
    }
  }

  public rebase(_shiftDelta: Vec3): void {
    this.syncVisuals();
  }

  private syncVisuals(): void {
    if (this.boulderMeshes.length === 0 && this.cloudMeshes.length === 0) return;

    const d = this.activeDisaster;
    if (!d) {
      for (const mesh of this.boulderMeshes) mesh.isVisible = false;
      for (const mesh of this.cloudMeshes) mesh.isVisible = false;
      return;
    }

    for (let i = 0; i < this.boulderMeshes.length; i++) {
      const mesh = this.boulderMeshes[i];
      const b = d.boulders[i];
      if (!b || !b.active) {
        mesh.isVisible = false;
        continue;
      }
      const local = this.originManager.worldToLocal(b.worldPos);
      mesh.isVisible = true;
      mesh.position.set(local.x, local.y, local.z);
      mesh.rotation.set(b.rot.x, b.rot.y, b.rot.z);
      mesh.scaling.set(
        b.radius * b.scaleBias.x,
        b.radius * b.scaleBias.y,
        b.radius * b.scaleBias.z,
      );
    }

    for (let i = 0; i < this.cloudMeshes.length; i++) {
      const mesh = this.cloudMeshes[i];
      const c = d.clouds[i];
      // Hide soft dust plumes during warning phase so nothing floats mid-air before scree impacts.
      if (!c || !c.active || d.phase === 'warning' || c.scale <= 0.05) {
        mesh.isVisible = false;
        continue;
      }
      const local = this.originManager.worldToLocal(c.worldPos);
      mesh.isVisible = true;
      mesh.position.set(local.x, local.y, local.z);
      mesh.scaling.set(c.scale * 1.15, c.scale * 0.92, 1);
    }
  }

  public getDebugMeshCounts(): { boulders: number; clouds: number; total: number } {
    return {
      boulders: this.boulderMeshes.length,
      clouds: this.cloudMeshes.length,
      total: this.boulderMeshes.length + this.cloudMeshes.length,
    };
  }

  public getSettledShoulderGapM(): number | null {
    const d = this.activeDisaster;
    if (!d) return null;
    const settled = d.boulders.filter((b) => b.active && !b.overshoots);
    if (settled.length < 2) return null;

    let minPosEdge = Infinity;
    let maxNegEdge = -Infinity;
    for (const b of settled) {
      const relX = b.targetWorldPos.x - d.centerWorldPos.x;
      const relZ = b.targetWorldPos.z - d.centerWorldPos.z;
      const lat = relX * d.innerWallDirXZ.x + relZ * d.innerWallDirXZ.z;
      if (lat > 0) {
        minPosEdge = Math.min(minPosEdge, lat - b.radius);
      } else {
        maxNegEdge = Math.max(maxNegEdge, lat + b.radius);
      }
    }
    if (!Number.isFinite(minPosEdge) || !Number.isFinite(maxNegEdge)) return null;
    return minPosEdge - maxNegEdge;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.unsubOriginShift?.();
    this.unsubOriginShift = null;

    for (const mesh of this.boulderMeshes) {
      mesh.dispose(false, false);
    }
    this.boulderMeshes.length = 0;

    for (const mesh of this.cloudMeshes) {
      mesh.dispose(false, false);
    }
    this.cloudMeshes.length = 0;

    if (this.ownsRockMat) {
      this.rockMat?.dispose();
    }
    this.rockMat = null;
    this.rockAlbedoTex?.dispose();
    this.rockAlbedoTex = null;
    this.rockBumpTex?.dispose();
    this.rockBumpTex = null;
    this.snowIceMat?.dispose();
    this.snowIceMat = null;
    this.mudMat?.dispose();
    this.mudMat = null;
    this.cloudMat?.dispose();
    this.cloudMat = null;
    this.cloudTex?.dispose();
    this.cloudTex = null;
    this.activeDisaster = null;
  }
}
