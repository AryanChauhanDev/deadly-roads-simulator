import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { EventBus } from '../engine/EventBus.ts';
import aiConfigJson from '../schemas/data/ai_config.json' with { type: 'json' };
import {
  vec3Distance,
  vec3Normalize,
  vec3Sub,
  worldToLocal,
  type AIConfigSpec,
  type IRoadGraphQuery,
  type PedestrianSnapshot,
  type PedestrianState,
  type Vec3,
  type WildlifeSnapshot,
  type WildlifeSpecies,
  type WildlifeState,
} from '../schemas/index.ts';
import { roadEdgeM } from './PassingBayNegotiator.ts';
import { AIMeshFactory, type ArticulatedCreatureBundle } from './AIMeshFactory.ts';

export type GroundHeightFieldFn = (x: number, z: number) => number;

interface PedestrianAgent {
  id: string;
  nodeId: string;
  homePos: Vec3;
  worldPos: Vec3;
  yawRad: number;
  pitchRad: number;
  patrolOffset: Vec3;
  patrolPhase: number;
  state: PedestrianState;
  fleeDir: Vec3;
  fleeTimerS: number;
  bundle: ArticulatedCreatureBundle | null;
}

interface WildlifeAgent {
  id: string;
  species: WildlifeSpecies;
  homePos: Vec3;
  wallAwayDir: Vec3;
  worldPos: Vec3;
  yawRad: number;
  pitchRad: number;
  wanderPhase: number;
  state: WildlifeState;
  fleeTimerS: number;
  bundle: ArticulatedCreatureBundle | null;
}

/** Traffic stops for anyone on the road or this close to its edge; nobody rests inside it. */
export const ROADSIDE_CLEAR_M = 0.6;

const VILLAGE_NODE_IDS = ['node-baltal-depot', 'node-mid-shelter', 'node-summit-village'];
const JACKET_COLORS = ['#4a5240', '#5c4b3c', '#3d4854', '#6b5b49', '#4c4138', '#5e4439'];
const DEFAULT_CONFIG = aiConfigJson as AIConfigSpec;

export interface PedestrianWildlifeContext {
  playerWorldPos: Vec3;
  playerHornActive: boolean;
  aiWorldPositions: readonly Vec3[];
}

export class PedestrianAndWildlifeAI {
  private readonly scene: Scene | null;
  private readonly roadGraph: IRoadGraphQuery;
  private readonly config: AIConfigSpec;
  private readonly meshFactory: AIMeshFactory | null;
  private readonly pedestrians: PedestrianAgent[] = [];
  private readonly wildlife: WildlifeAgent[] = [];
  private originOffset: Vec3 = { x: 0, y: 0, z: 0 };
  private heightField: GroundHeightFieldFn | null = null;
  private unsubscribeRebase: (() => void) | null = null;
  private clockS = 0;
  private disposed = false;

  constructor(
    scene: Scene | null,
    roadGraph: IRoadGraphQuery,
    eventBus?: EventBus,
    config: AIConfigSpec = DEFAULT_CONFIG,
    initialOriginOffset?: Vec3,
    heightField?: GroundHeightFieldFn | null,
  ) {
    this.scene = scene;
    this.roadGraph = roadGraph;
    this.config = config;
    this.originOffset = initialOriginOffset ? { ...initialOriginOffset } : { x: 0, y: 0, z: 0 };
    this.heightField = heightField ?? null;
    this.meshFactory = this.scene ? new AIMeshFactory(this.scene) : null;

    if (eventBus) {
      this.unsubscribeRebase = eventBus.on('origin:rebase', (evt) => {
        this.setOriginOffset(evt.newOriginOffset);
      });
    }

    this.spawnPedestrians();
    this.spawnWildlife();
  }

  /** Attach terrain heightfield and immediately re-ground all pedestrians & wildlife. */
  public setHeightField(heightField: GroundHeightFieldFn | null): void {
    this.heightField = heightField;
    this.regroundAllAgents();
  }

  private sampleGroundY(x: number, z: number, fallbackY: number): number {
    if (!this.heightField) return fallbackY;
    const h = this.heightField(x, z);
    // Subtle 4 cm foot tuck keeps hooves/boots visibly planted on angled terrain.
    return Number.isFinite(h) ? h - 0.04 : fallbackY;
  }

  private computeTerrainPitch(x: number, z: number, yawRad: number, fallbackY: number): number {
    if (!this.heightField) return 0;
    const step = 0.6;
    const fx = Math.sin(yawRad);
    const fz = Math.cos(yawRad);
    const yFront = this.sampleGroundY(x + fx * step, z + fz * step, fallbackY);
    const yBack = this.sampleGroundY(x - fx * step, z - fz * step, fallbackY);
    const pitch = -Math.atan2(yFront - yBack, step * 2);
    return Math.max(-0.32, Math.min(0.32, Number.isFinite(pitch) ? pitch : 0));
  }

  private isSafeStep(
    curX: number,
    curY: number,
    curZ: number,
    nextX: number,
    nextZ: number,
    homeY: number,
    maxSlope = 0.72,
    maxTotalRiseM = 3.2,
  ): boolean {
    if (!this.heightField) return true;
    const nextY = this.heightField(nextX, nextZ);
    if (!Number.isFinite(nextY)) return false;
    const horiz = Math.hypot(nextX - curX, nextZ - curZ);
    if (horiz > 1e-4 && Math.abs(nextY - curY) / horiz > maxSlope) return false;
    if (nextY - homeY > maxTotalRiseM || nextY - homeY < -maxTotalRiseM) return false;
    return true;
  }

  /** Sideways step off the road when standing in traffic's way, else null. */
  private wayOffRoad(x: number, y: number, z: number, home: Vec3): Vec3 | null {
    const s = this.roadGraph.findClosestSample({ x, y, z });
    const lat = (x - s.worldPos.x) * s.right.x + (z - s.worldPos.z) * s.right.z;
    if (Math.abs(lat) >= roadEdgeM(s, lat) + ROADSIDE_CLEAR_M + 0.1) return null;
    const homeLat = (home.x - s.worldPos.x) * s.right.x + (home.z - s.worldPos.z) * s.right.z;
    const side = Math.sign(homeLat) || 1;
    return { x: s.right.x * side, y: 0, z: s.right.z * side };
  }

  private regroundAllAgents(): void {
    if (!this.heightField) return;
    for (const p of this.pedestrians) {
      const sample = this.roadGraph.findClosestSample(p.homePos);
      const safeSide = sample.cliffSide === 'left' ? 1 : sample.cliffSide === 'right' ? -1 : 0;
      if (safeSide !== 0) {
        const dx = p.homePos.x - sample.worldPos.x;
        const dz = p.homePos.z - sample.worldPos.z;
        const lat = dx * sample.right.x + dz * sample.right.z;
        if (Math.sign(lat) !== safeSide) {
          const offset = safeSide * (roadEdgeM(sample, safeSide) + 1.5);
          p.homePos.x = sample.worldPos.x + sample.right.x * offset;
          p.homePos.z = sample.worldPos.z + sample.right.z * offset;
          p.worldPos.x = p.homePos.x;
          p.worldPos.z = p.homePos.z;
        }
      }
      p.homePos.y = this.sampleGroundY(p.homePos.x, p.homePos.z, sample.worldPos.y);
      p.worldPos.y = this.sampleGroundY(p.worldPos.x, p.worldPos.z, p.homePos.y);
      p.pitchRad = this.computeTerrainPitch(p.worldPos.x, p.worldPos.z, p.yawRad, p.worldPos.y);
      this.syncBundleTransform(p.bundle, p.worldPos, p.yawRad, 0);
    }

    for (const w of this.wildlife) {
      const sample = this.roadGraph.findClosestSample(w.homePos);
      const grounded = this.pickWalkableWildlifeSpot(sample, w.species);
      w.homePos = grounded.pos;
      w.wallAwayDir = grounded.awayDir;
      w.worldPos = { ...grounded.pos };
      w.pitchRad = this.computeTerrainPitch(w.worldPos.x, w.worldPos.z, w.yawRad, w.worldPos.y);
      this.syncBundleTransform(w.bundle, w.worldPos, w.yawRad, w.pitchRad);
    }
  }

  private pickWalkableWildlifeSpot(
    sample: ReturnType<IRoadGraphQuery['sampleSegment']>,
    species: WildlifeSpecies,
  ): { pos: Vec3; awayDir: Vec3 } {
    // Strictly prefer the inner mountain-wall side; never place wildlife out
    // over a sheer cliff dropoff where legs dangle above the abyss.
    const preferredSigns: Array<1 | -1> =
      sample.cliffSide === 'left'
        ? [1]
        : sample.cliffSide === 'right'
          ? [-1]
          : [-1, 1];
    const offsets = species === 'yak' ? [2.6, 4.0, 5.5, 1.8] : [2.4, 3.8, 5.2, 6.8, 1.6];

    let bestPos: Vec3 | null = null;
    let bestDir: Vec3 | null = null;
    let bestScore = Infinity;

    for (const sign of preferredSigns) {
      for (const extra of offsets) {
        const dist = roadEdgeM(sample, sign) + extra;
        const x = sample.worldPos.x + sample.right.x * sign * dist;
        const z = sample.worldPos.z + sample.right.z * sign * dist;
        const y = this.sampleGroundY(x, z, sample.worldPos.y);
        const relY = y - sample.worldPos.y;
        // Avoid sheer cliff drops or towering rock faces so animals never float or clip inside cliffs.
        if (this.heightField && (relY < -1.2 || relY > 4.2)) continue;

        const score = Math.abs(relY) + (sign === preferredSigns[0] ? 0 : 3);
        if (score < bestScore) {
          bestScore = score;
          bestPos = { x, y, z };
          bestDir = { x: sample.right.x * sign, y: 0, z: sample.right.z * sign };
        }
      }
      if (bestPos && preferredSigns[0] === sign) break;
    }

    if (!bestPos || !bestDir) {
      // Safe fallback right on the inner road shoulder terrace, exactly terrain-grounded.
      const sign = preferredSigns[0];
      const dist = roadEdgeM(sample, sign) + 1.15;
      const x = sample.worldPos.x + sample.right.x * sign * dist;
      const z = sample.worldPos.z + sample.right.z * sign * dist;
      bestPos = { x, y: this.sampleGroundY(x, z, sample.worldPos.y), z };
      bestDir = { x: sample.right.x * sign, y: 0, z: sample.right.z * sign };
    }

    return { pos: bestPos, awayDir: bestDir };
  }

  public setOriginOffset(newOriginOffset: Vec3): void {
    this.originOffset = { ...newOriginOffset };
    for (const p of this.pedestrians) {
      this.syncBundleTransform(p.bundle, p.worldPos, p.yawRad, 0);
    }
    for (const w of this.wildlife) {
      this.syncBundleTransform(w.bundle, w.worldPos, w.yawRad, w.pitchRad);
    }
  }

  public update(dt: number, ctx: PedestrianWildlifeContext): void {
    if (this.disposed) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    if (safeDt <= 0) return;
    this.clockS += safeDt;

    const hornRadiusM = 46;
    const vehicleReactRadiusM = 20;

    // Update village pedestrians
    for (const p of this.pedestrians) {
      const playerDist = vec3Distance(p.worldPos, ctx.playerWorldPos);
      let threatPos: Vec3 | null = null;
      let bestDist = Infinity;

      if (
        (ctx.playerHornActive && playerDist <= hornRadiusM) ||
        playerDist <= vehicleReactRadiusM
      ) {
        threatPos = ctx.playerWorldPos;
        bestDist = playerDist;
      }

      for (const aiPos of ctx.aiWorldPositions) {
        const d = vec3Distance(p.worldPos, aiPos);
        if (d <= vehicleReactRadiusM && d < bestDist) {
          bestDist = d;
          threatPos = aiPos;
        }
      }

      if (threatPos) {
        p.state = 'fleeing';
        p.fleeTimerS = 2.4;
        const away = vec3Normalize(
          {
            x: p.worldPos.x - threatPos.x,
            y: 0,
            z: p.worldPos.z - threatPos.z,
          },
          { x: 1, y: 0, z: 0 },
        );
        p.fleeDir = away;
      } else if (p.fleeTimerS > 0) {
        p.fleeTimerS = Math.max(0, p.fleeTimerS - safeDt);
        if (p.fleeTimerS <= 0) {
          p.state = 'walking';
        }
      }

      if (p.state === 'fleeing') {
        const speedMs = 2.6;
        const distFromHome = vec3Distance(p.worldPos, p.homePos);
        const offRoad = this.wayOffRoad(p.worldPos.x, p.worldPos.y, p.worldPos.z, p.homePos);
        if (offRoad) p.fleeDir = offRoad;
        if (offRoad || distFromHome < 10) {
          const nextX = p.worldPos.x + p.fleeDir.x * speedMs * safeDt;
          const nextZ = p.worldPos.z + p.fleeDir.z * speedMs * safeDt;
          if ((offRoad || !this.wayOffRoad(nextX, p.worldPos.y, nextZ, p.homePos)) && this.isSafeStep(p.worldPos.x, p.worldPos.y, p.worldPos.z, nextX, nextZ, p.homePos.y, 0.55, 1.8)) {
            p.worldPos.x = nextX;
            p.worldPos.z = nextZ;
          }
        }
        p.worldPos.y = this.sampleGroundY(p.worldPos.x, p.worldPos.z, p.homePos.y);
        p.yawRad = Math.atan2(p.fleeDir.x, p.fleeDir.z);
        this.animateLimbs(p.bundle, this.clockS * 9.5, 0.55);
      } else {
        p.patrolPhase += safeDt * 0.48;
        const cycle = Math.sin(p.patrolPhase);
        const moving = Math.abs(Math.cos(p.patrolPhase)) > 0.25;
        p.state = moving ? 'walking' : 'idle';
        const targetX = p.homePos.x + p.patrolOffset.x * cycle;
        const targetZ = p.homePos.z + p.patrolOffset.z * cycle;
        const dx = targetX - p.worldPos.x;
        const dz = targetZ - p.worldPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.05) {
          const step = Math.min(dist, 1.15 * safeDt);
          const nextX = p.worldPos.x + (dx / dist) * step;
          const nextZ = p.worldPos.z + (dz / dist) * step;
          if (this.isSafeStep(p.worldPos.x, p.worldPos.y, p.worldPos.z, nextX, nextZ, p.homePos.y, 0.55, 1.8)) {
            p.worldPos.x = nextX;
            p.worldPos.z = nextZ;
          }
          p.yawRad = Math.atan2(dx, dz);
        }
        p.worldPos.y = this.sampleGroundY(p.worldPos.x, p.worldPos.z, p.homePos.y);
        this.animateLimbs(p.bundle, this.clockS * 4.2, moving ? 0.32 : 0.02);
      }

      this.syncBundleTransform(p.bundle, p.worldPos, p.yawRad, 0);
    }

    // Update Himalayan wildlife (strictly terrain-grounded — never levitates into the sky!)
    for (const w of this.wildlife) {
      const playerDist = vec3Distance(w.worldPos, ctx.playerWorldPos);
      let startled =
        (ctx.playerHornActive && playerDist <= hornRadiusM + 8) ||
        playerDist <= vehicleReactRadiusM + 4;

      if (!startled) {
        for (const aiPos of ctx.aiWorldPositions) {
          if (vec3Distance(w.worldPos, aiPos) <= vehicleReactRadiusM) {
            startled = true;
            break;
          }
        }
      }

      if (startled) {
        w.state = 'fleeing';
        w.fleeTimerS = 3.2;
      } else if (w.fleeTimerS > 0) {
        w.fleeTimerS = Math.max(0, w.fleeTimerS - safeDt);
        if (w.fleeTimerS <= 0) {
          w.state = 'idle';
        }
      }

      if (w.state === 'fleeing') {
        const distFromHome = Math.hypot(w.worldPos.x - w.homePos.x, w.worldPos.z - w.homePos.z);
        const offRoad = this.wayOffRoad(w.worldPos.x, w.worldPos.y, w.worldPos.z, w.homePos);
        const flee = offRoad ?? w.wallAwayDir;
        const clear = (x: number, z: number) => offRoad !== null || !this.wayOffRoad(x, w.worldPos.y, z, w.homePos);
        if (offRoad || distFromHome < 12) {
          const fleeSpeed = w.species === 'mountain_goat' ? 3.8 : 2.9;
          const nextX = w.worldPos.x + flee.x * fleeSpeed * safeDt;
          const nextZ = w.worldPos.z + flee.z * fleeSpeed * safeDt;
          // Move only over walkable ground; never run off sheer cliffs or straight up rock walls.
          if (clear(nextX, nextZ) && this.isSafeStep(w.worldPos.x, w.worldPos.y, w.worldPos.z, nextX, nextZ, w.homePos.y, 0.72, 3.2)) {
            w.worldPos.x = nextX;
            w.worldPos.z = nextZ;
            w.yawRad = Math.atan2(flee.x, flee.z);
          } else {
            // Deflect parallel to slope contour along the ridge instead of climbing cliffs or flying.
            const tx = -flee.z;
            const tz = flee.x;
            const altX = w.worldPos.x + tx * fleeSpeed * safeDt;
            const altZ = w.worldPos.z + tz * fleeSpeed * safeDt;
            if (clear(altX, altZ) && this.isSafeStep(w.worldPos.x, w.worldPos.y, w.worldPos.z, altX, altZ, w.homePos.y, 0.72, 3.2)) {
              w.worldPos.x = altX;
              w.worldPos.z = altZ;
              w.yawRad = Math.atan2(tx, tz);
            }
          }
        }
        w.worldPos.y = this.sampleGroundY(w.worldPos.x, w.worldPos.z, w.homePos.y);
        w.pitchRad = this.computeTerrainPitch(w.worldPos.x, w.worldPos.z, w.yawRad, w.worldPos.y);
        this.animateLimbs(w.bundle, this.clockS * 11, 0.55);
      } else {
        w.wanderPhase += safeDt * 0.35;
        const moving = Math.sin(w.wanderPhase) > 0.15;
        w.state = moving ? 'walking' : 'idle';
        const wanderRadius = 2.2;
        const targetX = w.homePos.x + Math.cos(w.wanderPhase * 0.7) * wanderRadius;
        const targetZ = w.homePos.z + Math.sin(w.wanderPhase * 0.7) * wanderRadius;
        const dx = targetX - w.worldPos.x;
        const dz = targetZ - w.worldPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.05) {
          const step = Math.min(dist, 0.85 * safeDt);
          const nextX = w.worldPos.x + (dx / dist) * step;
          const nextZ = w.worldPos.z + (dz / dist) * step;
          // Grazing stays off the road; one already on it may walk home.
          const ontoRoad =
            this.wayOffRoad(nextX, w.worldPos.y, nextZ, w.homePos) !== null &&
            this.wayOffRoad(w.worldPos.x, w.worldPos.y, w.worldPos.z, w.homePos) === null;
          if (!ontoRoad && this.isSafeStep(w.worldPos.x, w.worldPos.y, w.worldPos.z, nextX, nextZ, w.homePos.y, 0.65, 2.4)) {
            w.worldPos.x = nextX;
            w.worldPos.z = nextZ;
          }
          w.yawRad = Math.atan2(dx, dz);
        }
        w.worldPos.y = this.sampleGroundY(w.worldPos.x, w.worldPos.z, w.homePos.y);
        w.pitchRad = this.computeTerrainPitch(w.worldPos.x, w.worldPos.z, w.yawRad, w.worldPos.y);
        this.animateLimbs(w.bundle, this.clockS * 3.8, moving ? 0.28 : 0.03);
      }

      this.syncBundleTransform(w.bundle, w.worldPos, w.yawRad, w.pitchRad);
    }
  }

  public getPedestrianSnapshots(): PedestrianSnapshot[] {
    return this.pedestrians.map((p) => ({
      id: p.id,
      nodeId: p.nodeId,
      position: { ...p.worldPos },
      state: p.state,
    }));
  }

  public getWildlifeSnapshots(): WildlifeSnapshot[] {
    return this.wildlife.map((w) => ({
      id: w.id,
      species: w.species,
      position: { ...w.worldPos },
      state: w.state,
    }));
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeRebase?.();
    this.unsubscribeRebase = null;
    for (const p of this.pedestrians) p.bundle?.dispose();
    for (const w of this.wildlife) w.bundle?.dispose();
    this.pedestrians.length = 0;
    this.wildlife.length = 0;
  }

  private spawnPedestrians(): void {
    const graph = this.roadGraph.getGraph();
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
    const perVillage = Math.max(1, this.config.pedestriansPerVillage);

    let counter = 1;
    for (const nodeId of VILLAGE_NODE_IDS) {
      const node = nodeById.get(nodeId);
      if (!node) continue;
      const sample = this.roadGraph.findClosestSample(node.position);

      for (let i = 0; i < perVillage; i++) {
        const id = `ped-${String(counter).padStart(2, '0')}`;
        const sideSign = sample.cliffSide === 'left' ? 1 : sample.cliffSide === 'right' ? -1 : (i % 2 === 0 ? -1 : 1);
        // Place along safe village road shoulders (wall/flat side, never hanging off cliff)
        const latOffset = sideSign * (roadEdgeM(sample, sideSign) + 1.5 + (i % 2) * 0.6);
        const alongOffset = (i - (perVillage - 1) * 0.5) * 4.5;
        const px = node.position.x + sample.right.x * latOffset + sample.tangent.x * alongOffset;
        const pz = node.position.z + sample.right.z * latOffset + sample.tangent.z * alongOffset;
        const homePos: Vec3 = {
          x: px,
          y: this.sampleGroundY(px, pz, node.position.y),
          z: pz,
        };

        const jacket = JACKET_COLORS[(counter - 1) % JACKET_COLORS.length];
        const bundle = this.meshFactory
          ? this.meshFactory.createPedestrianMesh(id, jacket)
          : null;

        const agent: PedestrianAgent = {
          id,
          nodeId,
          homePos: { ...homePos },
          worldPos: { ...homePos },
          yawRad: Math.atan2(sample.tangent.x, sample.tangent.z),
          pitchRad: 0,
          patrolOffset: {
            x: sample.tangent.x * 3.5,
            y: 0,
            z: sample.tangent.z * 3.5,
          },
          patrolPhase: counter * 1.15,
          state: 'walking',
          fleeDir: { x: sideSign * sample.right.x, y: 0, z: sideSign * sample.right.z },
          fleeTimerS: 0,
          bundle,
        };

        this.syncBundleTransform(agent.bundle, agent.worldPos, agent.yawRad, 0);
        this.pedestrians.push(agent);
        counter++;
      }
    }
  }

  private spawnWildlife(): void {
    const graph = this.roadGraph.getGraph();
    if (graph.segments.length === 0) return;

    const total = Math.max(4, this.config.wildlifeCount);
    const speciesRotation: WildlifeSpecies[] = ['mountain_goat', 'yak', 'mountain_goat', 'snow_dog'];

    for (let i = 0; i < total; i++) {
      const seg = graph.segments[i % graph.segments.length];
      const sNorm = 0.2 + ((i * 0.23) % 0.62);
      const sample = this.roadGraph.sampleSegment(seg.id, sNorm);
      const species = speciesRotation[i % speciesRotation.length];

      // Place on a genuinely walkable inner mountain terrace (exact terrain height, zero floating)
      const grounded = this.pickWalkableWildlifeSpot(sample, species);
      const homePos: Vec3 = grounded.pos;
      const wallAwayDir = vec3Normalize(
        vec3Sub(homePos, sample.worldPos),
        grounded.awayDir,
      );

      const id = `wild-${String(i + 1).padStart(2, '0')}`;
      const bundle = this.meshFactory
        ? this.meshFactory.createWildlifeMesh(id, species)
        : null;

      const yawRad = i * 0.9;
      const pitchRad = this.computeTerrainPitch(homePos.x, homePos.z, yawRad, homePos.y);
      const agent: WildlifeAgent = {
        id,
        species,
        homePos: { ...homePos },
        wallAwayDir: { x: wallAwayDir.x, y: 0, z: wallAwayDir.z },
        worldPos: { ...homePos },
        yawRad,
        pitchRad,
        wanderPhase: i * 1.4,
        state: 'idle',
        fleeTimerS: 0,
        bundle,
      };

      this.syncBundleTransform(agent.bundle, agent.worldPos, agent.yawRad, agent.pitchRad);
      this.wildlife.push(agent);
    }
  }

  private animateLimbs(
    bundle: ArticulatedCreatureBundle | null,
    phase: number,
    amplitudeRad: number,
  ): void {
    if (!bundle) return;
    for (let i = 0; i < bundle.limbs.length; i++) {
      const sign = i % 2 === 0 ? 1 : -1;
      bundle.limbs[i].rotation.x = Math.sin(phase) * amplitudeRad * sign;
    }
  }

  private syncBundleTransform(
    bundle: ArticulatedCreatureBundle | null,
    worldPos: Vec3,
    yawRad: number,
    pitchRad = 0,
  ): void {
    if (!bundle) return;
    const local = worldToLocal(worldPos, this.originOffset);
    bundle.root.position.set(local.x, local.y, local.z);
    if (!bundle.root.rotationQuaternion) {
      bundle.root.rotationQuaternion = new Quaternion();
    }
    Quaternion.FromEulerAnglesToRef(pitchRad, yawRad, 0, bundle.root.rotationQuaternion);
  }
}
