import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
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
import type { MountainHeightField } from './MountainHeightField.ts';

export type MountainDisasterKind = 'rockslide' | 'avalanche' | 'mudslide' | 'tremor';
export type MountainDisasterPhase = 'warning' | 'active' | 'aftermath';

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

export function pickDisasterKindForLevel(
  levelId: string,
  _weather: WeatherId,
  seq = 0,
): MountainDisasterKind {
  const id = levelId.toLowerCase();
  let pool: readonly MountainDisasterKind[];
  if (id.includes('snow-summit') || id.includes('sach-pass') || id.includes('karakoram')) {
    pool = ['avalanche', 'rockslide', 'tremor'];
  } else if (
    id.includes('monsoon-valley') ||
    id.includes('yungas') ||
    id.includes('siberian') ||
    id.includes('autumn-forest')
  ) {
    pool = ['mudslide', 'rockslide', 'tremor'];
  } else {
    pool = ['rockslide', 'tremor'];
  }
  const idx = ((Math.floor(seq) % pool.length) + pool.length) % pool.length;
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
  delayS: number;
  released: boolean;
  radius: number;
  startWorldPos: Vec3;
  worldPos: Vec3;
  targetWorldPos: Vec3;
  velocity: Vec3;
  rot: Vec3;
  angVel: Vec3;
  scaleBias: Vec3;
  hitCooldownS: number;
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

export class MountainDisasterDirector {
  private readonly scene: Scene | null;
  private readonly levelId: string;
  private readonly roadGraph: IRoadGraphQuery;
  private readonly originManager: FloatingOriginManager;
  private readonly heightField: MountainHeightField | null;

  private readonly boulderMeshes: Mesh[] = [];
  private readonly cloudMeshes: Mesh[] = [];
  private rockMat: StandardMaterial | null = null;
  private snowIceMat: StandardMaterial | null = null;
  private mudMat: StandardMaterial | null = null;
  private cloudMat: StandardMaterial | null = null;

  private activeDisaster: ActiveDisasterState | null = null;
  private sequenceCounter = 0;
  private autoSpawnElapsedS = 0;
  private hasAutoSpawned = false;
  private unsubOriginShift: (() => void) | null = null;
  private disposed = false;

  constructor(
    scene: Scene | null,
    levelId: string,
    roadGraph: IRoadGraphQuery,
    originManager: FloatingOriginManager,
    heightField: MountainHeightField | null = null,
  ) {
    this.scene = scene;
    this.levelId = levelId;
    this.roadGraph = roadGraph;
    this.originManager = originManager;
    this.heightField = heightField;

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

  private initPooledVisuals(scene: Scene): void {
    this.rockMat = new StandardMaterial('v0912-disaster-rock-mat', scene);
    this.rockMat.diffuseColor = Color3.FromHexString('#5f5850');
    this.rockMat.specularColor = new Color3(0.14, 0.13, 0.11);
    this.rockMat.emissiveColor = new Color3(0.05, 0.045, 0.04);

    this.snowIceMat = new StandardMaterial('v0912-disaster-snow-mat', scene);
    this.snowIceMat.diffuseColor = Color3.FromHexString('#eef4fb');
    this.snowIceMat.specularColor = new Color3(0.45, 0.5, 0.58);
    this.snowIceMat.emissiveColor = new Color3(0.18, 0.22, 0.28);

    this.mudMat = new StandardMaterial('v0912-disaster-mud-mat', scene);
    this.mudMat.diffuseColor = Color3.FromHexString('#3f2f21');
    this.mudMat.specularColor = new Color3(0.28, 0.22, 0.16);
    this.mudMat.emissiveColor = new Color3(0.04, 0.028, 0.018);

    this.cloudMat = new StandardMaterial('v0912-disaster-cloud-mat', scene);
    this.cloudMat.diffuseColor = new Color3(0.84, 0.85, 0.86);
    this.cloudMat.emissiveColor = new Color3(0.22, 0.23, 0.24);
    this.cloudMat.specularColor = Color3.Black();
    this.cloudMat.alpha = 0.5;

    for (let i = 0; i < POOL_BOULDER_COUNT; i++) {
      const mesh = MeshBuilder.CreatePolyhedron(
        `v0912-disaster-boulder-${i}`,
        { type: i % 2 === 0 ? 1 : 2, size: 1 },
        scene,
      );
      mesh.material = this.rockMat;
      mesh.isPickable = false;
      mesh.isVisible = false;
      this.boulderMeshes.push(mesh);
    }

    for (let i = 0; i < POOL_CLOUD_COUNT; i++) {
      const mesh = MeshBuilder.CreateSphere(
        `v0912-disaster-cloud-${i}`,
        { diameter: 2, segments: 6 },
        scene,
      );
      mesh.material = this.cloudMat;
      mesh.isPickable = false;
      mesh.isVisible = false;
      this.cloudMeshes.push(mesh);
    }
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
    const kind = kindArg ?? pickDisasterKindForLevel(this.levelId, 'clear', seq);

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

    const aheadWorldPos = vec3Add(pPos, vec3Scale(fwdXZ, 30));
    const sample = this.roadGraph.findClosestSample(aheadWorldPos);

    const roadTangentXZ = vec3Normalize(
      { x: sample.tangent.x, y: 0, z: sample.tangent.z },
      fwdXZ,
    );
    // Guarantee innerWallDirXZ is strictly orthogonal to roadTangentXZ in the XZ plane
    // so slope/bank cannot shrink the settled shoulder drivable gap.
    const perpX = -roadTangentXZ.z;
    const perpZ = roadTangentXZ.x;
    const rawInnerX = sample.cliffSide === 'left' ? sample.right.x : -sample.right.x;
    const rawInnerZ = sample.cliffSide === 'left' ? sample.right.z : -sample.right.z;
    const innerSign = rawInnerX * perpX + rawInnerZ * perpZ >= 0 ? 1 : -1;
    const innerWallDirXZ: Vec3 = { x: perpX * innerSign, y: 0, z: perpZ * innerSign };
    const cliffDirXZ = vec3Scale(innerWallDirXZ, -1);

    const roadWidthM = Math.max(4.2, sample.widthM || 5.2);
    const halfW = roadWidthM * 0.5;
    const rand = seededRand(seq * 7919 + kind.length * 131 + Math.round(sample.sNorm * 10000));

    const activeBoulderCount = kind === 'tremor' ? 6 : POOL_BOULDER_COUNT;
    const boulders: DisasterBoulderState[] = [];

    for (let i = 0; i < POOL_BOULDER_COUNT; i++) {
      const active = i < activeBoulderCount;
      const radius = 0.6 + rand() * 0.8; // 0.6..1.4 m
      const overshoots = kind === 'tremor' ? true : i < 4;

      const alongOffset = (rand() - 0.5) * 14;
      const wallOffset = 6.0 + rand() * 5.0;
      const dropHeight = 14.0 + rand() * 7.0; // +14..21 m up the inner wall

      const startPos: Vec3 = {
        x: sample.worldPos.x + roadTangentXZ.x * alongOffset + innerWallDirXZ.x * wallOffset,
        y: sample.worldPos.y + dropHeight,
        z: sample.worldPos.z + roadTangentXZ.z * alongOffset + innerWallDirXZ.z * wallOffset,
      };

      // Guarantee >= 3.1 m drivable gap between settled shoulder boulders
      // (inner edge of each shoulder boulder sits at least 1.62 m from centerline -> >= 3.24 m clear gap).
      const shoulderSideSign = i % 2 === 0 ? 1 : -1;
      const settledLatM = shoulderSideSign * Math.max(halfW * 0.84, 1.62 + radius);
      // Overshot boulders arc to bounce on the road deck before plunging off the outer cliff edge.
      const bounceLatM = -halfW * (0.1 + rand() * 0.35);
      const targetLatM = overshoots ? bounceLatM : settledLatM;

      const targetAlong = alongOffset + (rand() - 0.5) * 2.4;
      const targetPos: Vec3 = {
        x: sample.worldPos.x + roadTangentXZ.x * targetAlong + innerWallDirXZ.x * targetLatM,
        y: sample.worldPos.y + radius * 0.72,
        z: sample.worldPos.z + roadTangentXZ.z * targetAlong + innerWallDirXZ.z * targetLatM,
      };

      const flightTime = overshoots ? 0.9 + rand() * 0.25 : 1.25 + rand() * 0.3;
      const vx = (targetPos.x - startPos.x) / flightTime;
      const vz = (targetPos.z - startPos.z) / flightTime;
      const vy = (targetPos.y - startPos.y + 0.5 * GRAVITY_MPS2 * flightTime * flightTime) / flightTime;

      boulders.push({
        active,
        overshoots,
        settled: false,
        bounced: false,
        delayS: i * 0.14 + rand() * 0.16,
        released: false,
        radius,
        startWorldPos: { ...startPos },
        worldPos: { ...startPos },
        targetWorldPos: targetPos,
        velocity: { x: vx, y: vy, z: vz },
        rot: { x: rand() * Math.PI, y: rand() * Math.PI, z: rand() * Math.PI },
        angVel: {
          x: (rand() - 0.5) * 6.5,
          y: (rand() - 0.5) * 5.0,
          z: (rand() - 0.5) * 6.5,
        },
        scaleBias: {
          x: 0.92 + rand() * 0.24,
          y: 0.78 + rand() * 0.22,
          z: 0.92 + rand() * 0.24,
        },
        hitCooldownS: 0,
      });
    }

    const clouds: DisasterCloudState[] = [];
    for (let i = 0; i < POOL_CLOUD_COUNT; i++) {
      const alongOffsetM = (i - 1.5) * 6.2;
      const startLatM = kind === 'avalanche' ? 11 + i * 1.4 : kind === 'mudslide' ? 8 + i * 1.2 : 4.5 + i * 1.1;
      const endLatM = kind === 'avalanche' ? -13 - i * 1.5 : kind === 'mudslide' ? -9 - i * 1.2 : -5.5 - i;
      const baseScale =
        kind === 'avalanche'
          ? 3.4 + (i % 2) * 1.0
          : kind === 'mudslide'
            ? 2.6 + (i % 2) * 0.8
            : 2.3 + (i % 2) * 0.7;
      const baseHeightM =
        kind === 'avalanche' ? 1.7 + (i % 2) * 0.7 : kind === 'mudslide' ? 0.95 + (i % 2) * 0.45 : 1.45 + (i % 2) * 0.55;

      clouds.push({
        active: true,
        alongOffsetM,
        startLatM,
        endLatM,
        baseHeightM,
        baseScale,
        worldPos: {
          x: sample.worldPos.x + roadTangentXZ.x * alongOffsetM + innerWallDirXZ.x * startLatM,
          y: sample.worldPos.y + baseHeightM + 4.5,
          z: sample.worldPos.z + roadTangentXZ.z * alongOffsetM + innerWallDirXZ.z * startLatM,
        },
        scale: baseScale * 0.55,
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
        this.cloudMat.diffuseColor.set(0.92, 0.95, 0.98);
        this.cloudMat.emissiveColor.set(0.14, 0.17, 0.21);
        this.cloudMat.alpha = 0.5;
      } else if (kind === 'mudslide') {
        this.cloudMat.diffuseColor.set(0.28, 0.21, 0.14);
        this.cloudMat.emissiveColor.set(0.01, 0.008, 0.005);
        this.cloudMat.alpha = 0.42;
      } else {
        this.cloudMat.diffuseColor.set(0.68, 0.64, 0.58);
        this.cloudMat.emissiveColor.set(0.04, 0.035, 0.03);
        this.cloudMat.alpha = 0.44;
      }
    }
  }

  public update(input: MountainDisasterUpdateInput): MountainDisasterUpdateResult {
    if (this.disposed) {
      return { event: null, survivedBonusCr: 0 };
    }

    const dt = Number.isFinite(input.dt) ? clamp(input.dt, 0, 0.25) : 0;
    const isWet = input.weather === 'rain' || input.weather === 'storm';

    let event: 'warning' | 'strike' | 'cleared' | null = null;
    let survivedBonusCr = 0;

    if (!this.activeDisaster) {
      if (input.autoSpawnEnabled && input.speedKmh > 7) {
        this.autoSpawnElapsedS += dt;
        const threshold = this.hasAutoSpawned ? (isWet ? 28 : 40) : isWet ? 16 : 22;
        if (this.autoSpawnElapsedS >= threshold) {
          this.autoSpawnElapsedS = 0;
          this.hasAutoSpawned = true;
          const kind = pickDisasterKindForLevel(
            this.levelId,
            input.weather,
            this.sequenceCounter,
          );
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
      const jitter = Math.sin(d.totalElapsedS * 28) * 0.14;
      for (let i = 0; i < d.boulders.length; i++) {
        const b = d.boulders[i];
        if (!b.active) continue;
        const t = d.phaseElapsedS / Math.max(0.1, timings.warningS);
        b.worldPos.x = b.startWorldPos.x + d.cliffDirXZ.x * (t * 0.7) + jitter * (i % 2 === 0 ? 1 : -1);
        b.worldPos.y = b.startWorldPos.y - t * 0.8 + Math.sin(d.totalElapsedS * 16 + i) * 0.08;
        b.worldPos.z = b.startWorldPos.z + d.cliffDirXZ.z * (t * 0.7);
      }
      for (const c of d.clouds) {
        const lat = c.startLatM;
        c.worldPos.x = d.centerWorldPos.x + d.roadTangentXZ.x * c.alongOffsetM + d.innerWallDirXZ.x * lat;
        c.worldPos.y = d.centerWorldPos.y + c.baseHeightM + 4.5 - (d.phaseElapsedS / Math.max(0.1, timings.warningS)) * 1.8;
        c.worldPos.z = d.centerWorldPos.z + d.roadTangentXZ.z * c.alongOffsetM + d.innerWallDirXZ.z * lat;
        c.scale = c.baseScale * (0.45 + 0.25 * (d.phaseElapsedS / Math.max(0.1, timings.warningS)));
      }
      return;
    }

    if (d.phase === 'active') {
      for (const b of d.boulders) {
        if (!b.active || b.settled) continue;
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
        b.rot.x += b.angVel.x * dt;
        b.rot.y += b.angVel.y * dt;
        b.rot.z += b.angVel.z * dt;

        const relX = b.worldPos.x - d.centerWorldPos.x;
        const relZ = b.worldPos.z - d.centerWorldPos.z;
        const latOnInner = relX * d.innerWallDirXZ.x + relZ * d.innerWallDirXZ.z;
        const isPastCliffEdge = latOnInner < -(halfW + 0.9);

        if (!isPastCliffEdge) {
          const sampleY = this.heightField
            ? this.heightField.sampleGroundHeight(b.worldPos.x, b.worldPos.z)
            : d.centerWorldPos.y;
          const roadFloorY = Math.max(d.centerWorldPos.y, sampleY) + b.radius * 0.72;

          if (b.worldPos.y <= roadFloorY) {
            b.worldPos.y = roadFloorY;
            if (!b.bounced) {
              b.bounced = true;
              b.velocity.y = Math.max(2.1, Math.abs(b.velocity.y) * 0.34);
              if (b.overshoots) {
                // Ensure strong kick off the cliff edge into the valley
                b.velocity.x += d.cliffDirXZ.x * 3.2;
                b.velocity.z += d.cliffDirXZ.z * 3.2;
              } else {
                b.velocity.x *= 0.42;
                b.velocity.z *= 0.42;
              }
            } else if (!b.overshoots) {
              b.settled = true;
              b.worldPos.x = b.targetWorldPos.x;
              b.worldPos.y = roadFloorY;
              b.worldPos.z = b.targetWorldPos.z;
              b.velocity.x = 0;
              b.velocity.y = 0;
              b.velocity.z = 0;
            }
          }
        } else if (b.overshoots && b.worldPos.y < d.centerWorldPos.y - 45) {
          b.active = false;
        }
      }

      const activeT = clamp(d.phaseElapsedS / Math.max(0.1, timings.activeS), 0, 1);
      for (const c of d.clouds) {
        const localT = clamp((activeT - c.phaseOffset * 0.4) / (1 - c.phaseOffset * 0.4), 0, 1);
        const eased = 1 - Math.pow(1 - localT, 2);
        const lat = c.startLatM + (c.endLatM - c.startLatM) * eased;
        c.worldPos.x = d.centerWorldPos.x + d.roadTangentXZ.x * c.alongOffsetM + d.innerWallDirXZ.x * lat;
        c.worldPos.y = d.centerWorldPos.y + c.baseHeightM + Math.sin(localT * Math.PI) * 1.4;
        c.worldPos.z = d.centerWorldPos.z + d.roadTangentXZ.z * c.alongOffsetM + d.innerWallDirXZ.z * lat;
        c.scale = c.baseScale * (0.85 + Math.sin(localT * Math.PI) * 0.45);
      }
      return;
    }

    // Aftermath: settle shoulder boulders & gently dissipate clouds
    for (const b of d.boulders) {
      if (!b.active) continue;
      if (b.overshoots) {
        b.active = false;
      } else if (!b.settled) {
        b.settled = true;
        b.worldPos.x = b.targetWorldPos.x;
        b.worldPos.y = d.centerWorldPos.y + b.radius * 0.72;
        b.worldPos.z = b.targetWorldPos.z;
        b.velocity.x = 0;
        b.velocity.y = 0;
        b.velocity.z = 0;
      }
    }

    const fade = 1 - clamp(d.phaseElapsedS / Math.max(0.1, timings.aftermathS), 0, 1);
    for (const c of d.clouds) {
      c.scale = c.baseScale * (0.28 + 0.52 * fade);
      c.worldPos.y = d.centerWorldPos.y + c.baseHeightM * (0.65 + 0.35 * fade);
    }
    if (this.cloudMat) {
      this.cloudMat.alpha = (d.kind === 'avalanche' ? 0.5 : 0.42) * fade;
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
      if (!c || !c.active || c.scale <= 0.05) {
        mesh.isVisible = false;
        continue;
      }
      const local = this.originManager.worldToLocal(c.worldPos);
      mesh.isVisible = true;
      mesh.position.set(local.x, local.y, local.z);
      mesh.scaling.set(c.scale * 1.65, c.scale * 0.54, c.scale * 1.25);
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

    this.rockMat?.dispose();
    this.rockMat = null;
    this.snowIceMat?.dispose();
    this.snowIceMat = null;
    this.mudMat?.dispose();
    this.mudMat = null;
    this.cloudMat?.dispose();
    this.cloudMat = null;
    this.activeDisaster = null;
  }
}
