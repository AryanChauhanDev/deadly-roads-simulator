import { walkCycle } from './MountainWalker.ts';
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
import { AIMeshFactory, type ArticulatedCreatureBundle } from './AIMeshFactory.ts';

interface PedestrianAgent {
  id: string;
  nodeId: string;
  homePos: Vec3;
  worldPos: Vec3;
  yawRad: number;
  patrolOffset: Vec3;
  patrolPhase: number;
  footingRetryS: number;
  lastFooting: Vec3;
  stridePhase: number;
  swing: number;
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
  wanderPhase: number;
  state: WildlifeState;
  fleeTimerS: number;
  bundle: ArticulatedCreatureBundle | null;
}

const VILLAGE_NODE_IDS = ['node-baltal-depot', 'node-mid-shelter', 'node-summit-village'];
const JACKET_COLORS = ['#954733', '#ac712b', '#335975', '#456451', '#554752', '#826039'];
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
  private unsubscribeRebase: (() => void) | null = null;
  private clockS = 0;
  private disposed = false;

  constructor(
    scene: Scene | null,
    roadGraph: IRoadGraphQuery,
    eventBus?: EventBus,
    config: AIConfigSpec = DEFAULT_CONFIG,
    initialOriginOffset?: Vec3,
    private readonly groundHeight?: (x: number, z: number) => number,
  ) {
    this.scene = scene;
    this.roadGraph = roadGraph;
    this.config = config;
    this.originOffset = initialOriginOffset ? { ...initialOriginOffset } : { x: 0, y: 0, z: 0 };
    this.meshFactory = this.scene ? new AIMeshFactory(this.scene) : null;

    if (eventBus) {
      this.unsubscribeRebase = eventBus.on('origin:rebase', (evt) => {
        this.setOriginOffset(evt.newOriginOffset);
      });
    }

    this.spawnPedestrians();
    this.spawnWildlife();
  }

  public setOriginOffset(newOriginOffset: Vec3): void {
    this.originOffset = { ...newOriginOffset };
    for (const p of this.pedestrians) {
      this.syncBundleTransform(p.bundle, p.worldPos, p.yawRad);
    }
    for (const w of this.wildlife) {
      this.syncBundleTransform(w.bundle, w.worldPos, w.yawRad);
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

      const oldX = p.worldPos.x, oldZ = p.worldPos.z;
      if (p.footingRetryS > 0) {
        p.footingRetryS = Math.max(0, p.footingRetryS - safeDt);
        p.state = 'idle';
      } else if (p.state === 'fleeing') {
        const speedMs = 2.9;
        const distFromHome = vec3Distance(p.worldPos, p.homePos);
        if (distFromHome < 12) {
          p.worldPos.x += p.fleeDir.x * speedMs * safeDt;
          p.worldPos.z += p.fleeDir.z * speedMs * safeDt;
        }
        p.yawRad = Math.atan2(p.fleeDir.x, p.fleeDir.z);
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
          p.worldPos.x += (dx / dist) * step;
          p.worldPos.z += (dz / dist) * step;
          p.yawRad = Math.atan2(dx, dz);
        }
      }

      // Probe by distance, not every fixed tick. Stop at steep drops instead
      // of walking off a shelf at the village's original elevation.
      const footing = p.lastFooting;
      const span = Math.hypot(p.worldPos.x - footing.x, p.worldPos.z - footing.z);
      if (this.groundHeight && span >= (playerDist < 70 ? 0.12 : 0.6)) {
        const height = this.groundHeight(p.worldPos.x, p.worldPos.z);
        if (Math.abs(height - footing.y) > span * 0.8 + 0.06) {
          p.worldPos.x = oldX;
          p.worldPos.z = oldZ;
          p.footingRetryS = 0.5;
          p.patrolPhase = Math.PI - p.patrolPhase;
          p.fleeTimerS = 0;
          p.state = 'idle';
        } else {
          footing.x = p.worldPos.x;
          footing.z = p.worldPos.z;
          footing.y = height;
        }
      }
      p.worldPos.y += (footing.y - p.worldPos.y) * (1 - Math.exp(-20 * safeDt));
      const travelled = Math.hypot(p.worldPos.x - oldX, p.worldPos.z - oldZ);
      const stride = p.state === 'fleeing' ? 1.86 : 1.16;
      p.stridePhase = (p.stridePhase + travelled * 2 * Math.PI / stride) % (2 * Math.PI);
      const target = Math.min(0.55, travelled / safeDt * 0.29);
      p.swing += (target - p.swing) * (1 - Math.exp(-12 * safeDt));
      if (p.bundle) walkCycle(p.bundle, p.stridePhase, p.swing);
      this.syncBundleTransform(p.bundle, p.worldPos, p.yawRad);
    }

    // Update Himalayan wildlife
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
        const distFromHome = vec3Distance(w.worldPos, w.homePos);
        if (distFromHome < 16) {
          const fleeSpeed = w.species === 'mountain_goat' ? 4.2 : 3.2;
          w.worldPos.x += w.wallAwayDir.x * fleeSpeed * safeDt;
          w.worldPos.y += 0.35 * fleeSpeed * safeDt;
          w.worldPos.z += w.wallAwayDir.z * fleeSpeed * safeDt;
        }
        w.yawRad = Math.atan2(w.wallAwayDir.x, w.wallAwayDir.z);
        this.animateLimbs(w.bundle, this.clockS * 11, 0.55);
      } else {
        w.wanderPhase += safeDt * 0.35;
        const moving = Math.sin(w.wanderPhase) > 0.15;
        w.state = moving ? 'walking' : 'idle';
        const wanderRadius = 2.6;
        const targetX = w.homePos.x + Math.cos(w.wanderPhase * 0.7) * wanderRadius;
        const targetZ = w.homePos.z + Math.sin(w.wanderPhase * 0.7) * wanderRadius;
        const dx = targetX - w.worldPos.x;
        const dz = targetZ - w.worldPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.05) {
          const step = Math.min(dist, 0.85 * safeDt);
          w.worldPos.x += (dx / dist) * step;
          w.worldPos.z += (dz / dist) * step;
          // Gently relax elevation back to homePos.y
          w.worldPos.y += (w.homePos.y - w.worldPos.y) * Math.min(1, safeDt * 1.5);
          w.yawRad = Math.atan2(dx, dz);
        }
        this.animateLimbs(w.bundle, this.clockS * 3.8, moving ? 0.28 : 0.03);
      }

      this.syncBundleTransform(w.bundle, w.worldPos, w.yawRad);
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
        const sideSign = i % 2 === 0 ? -1 : 1;
        // Place along village road shoulders (outside main driving lane)
        const latOffset = sideSign * (sample.widthM * 0.5 + 1.9 + (i % 2) * 0.8);
        const alongOffset = (i - (perVillage - 1) * 0.5) * 4.5;
        const homePos: Vec3 = {
          x: node.position.x + sample.right.x * latOffset + sample.tangent.x * alongOffset,
          y: node.position.y,
          z: node.position.z + sample.right.z * latOffset + sample.tangent.z * alongOffset,
        };

        if (this.groundHeight) homePos.y = this.groundHeight(homePos.x, homePos.z);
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
          patrolOffset: {
            x: sample.tangent.x * 3.5,
            y: 0,
            z: sample.tangent.z * 3.5,
          },
          footingRetryS: 0,
          lastFooting: { ...homePos },
          swing: 0, stridePhase: counter * 1.5,
          patrolPhase: counter * 1.15,
          state: 'walking',
          fleeDir: { x: sideSign * sample.right.x, y: 0, z: sideSign * sample.right.z },
          fleeTimerS: 0,
          bundle,
        };

        this.syncBundleTransform(agent.bundle, agent.worldPos, agent.yawRad);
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

      // Place on the inner mountain wall / alpine meadow side away from sheer cliff
      const wallSign = sample.cliffSide === 'right' ? -1 : 1;
      const offsetDist = sample.widthM * 0.5 + (species === 'yak' ? 6.5 : 5.0);
      const elevationGain = species === 'mountain_goat' ? 1.8 : 0.6;
      const homePos: Vec3 = {
        x: sample.worldPos.x + sample.right.x * wallSign * offsetDist,
        y: sample.worldPos.y + elevationGain,
        z: sample.worldPos.z + sample.right.z * wallSign * offsetDist,
      };
      const wallAwayDir = vec3Normalize(
        vec3Sub(homePos, sample.worldPos),
        { x: sample.right.x * wallSign, y: 0, z: sample.right.z * wallSign },
      );

      const id = `wild-${String(i + 1).padStart(2, '0')}`;
      const bundle = this.meshFactory
        ? this.meshFactory.createWildlifeMesh(id, species)
        : null;

      const agent: WildlifeAgent = {
        id,
        species,
        homePos: { ...homePos },
        wallAwayDir: { x: wallAwayDir.x, y: 0, z: wallAwayDir.z },
        worldPos: { ...homePos },
        yawRad: i * 0.9,
        wanderPhase: i * 1.4,
        state: 'idle',
        fleeTimerS: 0,
        bundle,
      };

      this.syncBundleTransform(agent.bundle, agent.worldPos, agent.yawRad);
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
  ): void {
    if (!bundle) return;
    const local = worldToLocal(worldPos, this.originOffset);
    bundle.root.position.set(local.x, local.y, local.z);
    if (!bundle.root.rotationQuaternion) {
      bundle.root.rotationQuaternion = new Quaternion();
    }
    Quaternion.FromEulerAnglesToRef(0, yawRad, 0, bundle.root.rotationQuaternion);
  }
}
