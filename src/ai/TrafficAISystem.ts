import { boxOverlapM, type FlatBox } from './boxOverlap.ts';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { PhysicsShapeBox } from '@babylonjs/core/Physics/v2/physicsShape';
import type { Scene } from '@babylonjs/core/scene';
import type { EventBus } from '../engine/EventBus.ts';
import aiConfigJson from '../schemas/data/ai_config.json' with { type: 'json' };
import {
  vec3Distance,
  vec3Dot,
  vec3Sub,
  worldToLocal,
  type AIAgentSnapshot,
  type AICollisionHull,
  type AIConfigSpec,
  type IAICollisionProbe,
  type IRoadGraphQuery,
  type RoadSample,
  type RoadSegment,
  type RockfallRuntimeState,
  type Vec3,
  type WeatherState,
} from '../schemas/index.ts';
import {
  AIMeshFactory,
  type AIFleetTemplate,
  type AIVehicleMeshBundle,
} from './AIMeshFactory.ts';
import {
  beginAiCliffTumble,
  computeBoundedAiPush,
  computeCliffEdgeDistM,
  createIdleTumbleState,
  DEFAULT_AI_TUMBLE_CONFIG,
  markTumbleRecycled,
  shouldTriggerCliffTumble,
  stepAiCliffTumble,
  type AiTumbleState,
  type TumbleHeightFieldFn,
} from './AiCliffTumble.ts';
import {
  createEmptyAiGlbSwapStats,
  type AiGlbAdapter,
  type AiGlbSwapStats,
} from './AiGlbAdapter.ts';
import { driveAnimatedBody, placeAnimatedBody } from '../physics/animatedBody.ts';
import { ROADSIDE_CLEAR_M } from './PedestrianAndWildlifeAI.ts';
import {
  PLAYER_YIELD_LATERAL_M,
  PassingBayNegotiator,
  computeCurveGradientSpeedMs,
  computeFollowSpeedMs,
  keepLeftOffsetM,
  maxSafeLateralOffsetM,
  roadEdgeM,
  wallSignFor,
  signedSegmentDistanceM,
  type NegotiableAgentState,
  type OncomingTarget,
} from './PassingBayNegotiator.ts';
import {
  RockfallReactionPlanner,
  type RockfallPlanAgent,
} from './RockfallReactionPlanner.ts';

export interface PlayerTrafficContext {
  worldPos: Vec3;
  speedMs: number;
  segmentId: string;
  sNorm: number;
  direction?: 1 | -1;
  lateralOffsetM?: number;
  inPassingBay?: boolean;
  lengthM?: number;
  widthM?: number;
  /** Nose direction. Defaults to the road direction. */
  forward?: Vec3;
  /** World velocity (m/s) + mass for momentum impact push (Aryan 2026-12-19). */
  velocityWorld?: Vec3;
  massKg?: number;
}

export interface PlayerImpactEvent {
  agentId: string;
  /** Closing speed along contact normal, m/s. */
  impactSpeedMs: number;
  /** Fraction of player speed to shed (0..0.6). */
  playerSpeedLossFrac: number;
  pushedOffCliff: boolean;
}

/** Pure impact math (unit-tested): bounded push velocity imparted to the AI. */
export function computeImpactPush(params: {
  playerMassKg: number;
  aiMassKg: number;
  relVelAlongNormalMs: number;
}): { aiDeltaVMs: number; playerSpeedLossFrac: number } {
  const push = computeBoundedAiPush(params);
  return {
    aiDeltaVMs: push.aiDeltaVMs,
    playerSpeedLossFrac: push.playerSpeedLossFrac,
  };
}

export function aiMassKg(role: string): number {
  // Low side-vehicle mass lets the player easily shove oncoming AI back
  // or off the mountain cliff edge while preserving bus > truck > tractor > car feel.
  return role === 'bus' ? 580 : role === 'truck' ? 420 : role === 'tractor' ? 260 : 160;
}

/**
 * M5 de-cluster (Aryan playtest: traffic too clustered, keep less).
 * Hard cap on simultaneous AI regardless of config/requested count, and a
 * minimum separation enforced at spawn and recycle so encounters stay
 * occasional and readable instead of platooned.
 */
export const MAX_ACTIVE_AI_AGENTS = 7;
export const MIN_AI_SEPARATION_M = 135;

export interface TrafficAISystemOptions {
  scene: Scene | null;
  roadGraph: IRoadGraphQuery;
  eventBus?: EventBus;
  config?: AIConfigSpec;
  rockfallPlanner?: RockfallReactionPlanner;
  negotiator?: PassingBayNegotiator;
  agentCount?: number;
  initialOriginOffset?: Vec3;
  onPlayerImpact?: (ev: PlayerImpactEvent) => void;
  /** Optional terrain heightField callback (world X, Z -> ground Y) for cliff tumble bounce damping. */
  heightField?: TumbleHeightFieldFn;
  /** Optional GLB fleet adapter for hot-swapping AI trucks/buses/tractors to real GLB models. */
  glbAdapter?: AiGlbAdapter;
}

export interface TrafficTumbleTelemetry {
  activeCount: number;
  totalTumbles: number;
  totalRecycledFromTumble: number;
}

interface InternalAIAgent extends NegotiableAgentState, RockfallPlanAgent {
  template: AIFleetTemplate;
  meshBundle: AIVehicleMeshBundle | null;
  physicsBody: PhysicsBody | null;
  physicsBodyId: string | null;
  worldPos: Vec3;
  forward: Vec3;
  rotationQuat: Quaternion;
  wheelSpinRad: number;
  steerAngleRad: number;
  /** Real-life nose heading yaw angle relative to road tangent during lane shifts / reversing. */
  headingYawRad: number;
  /** Smoothed vertical ground offset delta so road seams & dips never pop. */
  smoothedGroundY: number;
  routeIndex: number;
  startNodeId: string;
  /** Per-agent cruise variation so same-direction AI strings out, not platoons. */
  cruiseFactor: number;
  stuckS: number;
  farFromPlayerS: number;
  stateAgeS: number;
  /** Impact push state (road frame): lateral/longitudinal velocity, yaw. */
  pushLatVelMs: number;
  pushLongVelMs: number;
  pushYawRad: number;
  pushYawVelRadS: number;
  impactCooldownS: number;
  /** Parked against the wall behind another parked vehicle. */
  tuckedIn?: boolean;
  shuntForward?: boolean;
  /** Touching the player's body since the last step. */
  scraping?: boolean;
  tumble: AiTumbleState;
  lastEmittedState: string;
  lastClosestSample: RoadSample;
}

type SavedPose = Pick<
  InternalAIAgent,
  | 'segmentId' | 'sNorm' | 'direction' | 'routeIndex' | 'lateralOffsetM' | 'targetLateralOffsetM'
  | 'headingYawRad' | 'pushYawRad' | 'smoothedGroundY' | 'worldPos' | 'forward' | 'lastClosestSample' | 'rotationQuat'
>;

/** Bodies this close count as touching for an impact. */
const CONTACT_MARGIN_M = 0.12;
/** Two bodies already rubbing side by side may slide past each other this deep, not lock. */
const SCRAPE_M = 0.02;

const DEFAULT_AI_CONFIG = aiConfigJson as AIConfigSpec;

export class TrafficAISystem implements IAICollisionProbe {
  private readonly scene: Scene | null;
  private readonly roadGraph: IRoadGraphQuery;
  private readonly eventBus?: EventBus;
  private readonly config: AIConfigSpec;
  private readonly meshFactory: AIMeshFactory | null;
  private readonly negotiator: PassingBayNegotiator;
  private readonly onPlayerImpact?: (ev: PlayerImpactEvent) => void;
  private readonly rockfallPlanner: RockfallReactionPlanner;
  private readonly agents: InternalAIAgent[] = [];
  private readonly segmentById = new Map<string, RoadSegment>();

  private originOffset: Vec3;
  private heightField: TumbleHeightFieldFn | null;
  private glbAdapter: AiGlbAdapter | null = null;
  private totalTumblesStarted = 0;
  private totalTumblesRecycled = 0;
  private blinkClockS = 0;
  private recycleCooldownS = 0;
  private activeRockfalls: readonly RockfallRuntimeState[] = [];
  private forwardRoute: string[] = [];
  private reverseRoute: string[] = [];
  private unsubscribeRebase: (() => void) | null = null;
  private disposed = false;

  // Reusable scratch math objects (zero hot-loop GC)
  private readonly tmpRight = new Vector3();
  private readonly tmpUp = new Vector3();
  private readonly tmpForward = new Vector3();
  private readonly tmpBasis = new Matrix();
  private readonly tmpPos = new Vector3();
  private readonly tmpQuat = new Quaternion();
  private readonly tmpYawQuat = new Quaternion();
  private readonly tmpTargetQuat = new Quaternion();
  private currentUpdateDt = 1 / 60;

  constructor(options: TrafficAISystemOptions) {
    this.scene = options.scene;
    this.roadGraph = options.roadGraph;
    this.eventBus = options.eventBus;
    this.config = options.config ?? DEFAULT_AI_CONFIG;
    this.onPlayerImpact = options.onPlayerImpact;
    this.originOffset = options.initialOriginOffset
      ? { ...options.initialOriginOffset }
      : { x: 0, y: 0, z: 0 };
    this.heightField = options.heightField ?? null;

    this.meshFactory = this.scene ? new AIMeshFactory(this.scene) : null;
    if (options.glbAdapter) {
      this.glbAdapter = options.glbAdapter;
      this.meshFactory?.attachGlbAdapter(options.glbAdapter);
    }
    this.negotiator =
      options.negotiator ??
      new PassingBayNegotiator(
        this.config.conflictDetectionDistanceM,
        this.config.platoonFollowDistanceM,
      );
    this.rockfallPlanner =
      options.rockfallPlanner ??
      new RockfallReactionPlanner(this.roadGraph, [], this.eventBus);

    for (const seg of this.roadGraph.getGraph().segments) {
      this.segmentById.set(seg.id, seg);
    }

    if (this.eventBus) {
      this.unsubscribeRebase = this.eventBus.on('origin:rebase', (evt) => {
        this.setOriginOffset(evt.newOriginOffset);
      });
    }

    const desiredCount = Math.max(
      1,
      Math.min(
        MAX_ACTIVE_AI_AGENTS,
        options.agentCount ?? this.config.maxActiveTrafficAgents,
      ),
    );
    this.spawnInitialFleet(desiredCount);
  }

  public setOriginOffset(newOriginOffset: Vec3): void {
    this.originOffset = { ...newOriginOffset };
    for (const agent of this.agents) {
      this.syncVisualAndPhysics(agent, true);
    }
  }

  /** Attach (or detach) a runtime GLB fleet adapter for AI trucks/buses/tractors. */
  public attachGlbAdapter(adapter: AiGlbAdapter | null): void {
    if (this.disposed) return;
    this.glbAdapter = adapter;
    this.meshFactory?.attachGlbAdapter(adapter);
    if (!adapter) return;
    for (const agent of this.agents) {
      if (agent.meshBundle) {
        void adapter
          .requestSwapForBundle(agent.id, agent.template, agent.meshBundle)
          .catch(() => false);
      }
    }
  }

  /** Set or clear terrain heightField callback used for gorge slope bounce damping during tumbles. */
  public setHeightField(heightField: TumbleHeightFieldFn | null): void {
    this.heightField = heightField;
  }

  public getTumblingCount(): number {
    let count = 0;
    for (const agent of this.agents) {
      if (agent.tumble.active) count += 1;
    }
    return count;
  }

  public getTumbleTelemetry(): TrafficTumbleTelemetry {
    return {
      activeCount: this.getTumblingCount(),
      totalTumbles: this.totalTumblesStarted,
      totalRecycledFromTumble: this.totalTumblesRecycled,
    };
  }

  public getAgentTumbleState(agentId: string): Readonly<AiTumbleState> | null {
    const agent = this.agents.find((a) => a.id === agentId);
    if (!agent) return null;
    const t = agent.tumble;
    return {
      ...t,
      pos: { ...t.pos },
      vel: { ...t.vel },
      rot: { ...t.rot },
      angVel: { ...t.angVel },
    };
  }

  public getGlbSwapStats(): AiGlbSwapStats {
    return this.glbAdapter ? this.glbAdapter.getStats() : createEmptyAiGlbSwapStats();
  }

  public update(
    dt: number,
    player: PlayerTrafficContext,
    weather: WeatherState,
    rockfalls: readonly RockfallRuntimeState[],
    hazards: readonly Vec3[] = [],
  ): void {
    if (this.disposed) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    if (safeDt <= 0) return;
    this.currentUpdateDt = safeDt;

    this.blinkClockS += safeDt;
    this.recycleCooldownS = Math.max(0, this.recycleCooldownS - safeDt);
    this.activeRockfalls = rockfalls;
    this.rockfallPlanner.syncRockfalls(rockfalls);

    const playerSample = this.roadGraph.sampleSegment(
      player.segmentId,
      Math.min(1, Math.max(0, player.sNorm)),
    );
    const playerLateralOffsetM =
      player.lateralOffsetM ??
      vec3Dot(vec3Sub(player.worldPos, playerSample.worldPos), playerSample.right);
    const playerInPassingBay =
      player.inPassingBay ??
      (playerSample.isPassingBay || Math.abs(playerLateralOffsetM) >= PLAYER_YIELD_LATERAL_M);

    const weatherSpeedMult = this.computeWeatherSpeedMultiplier(weather);
    const isDarkOrLowVis =
      weather.timeOfDayHours < 6.5 ||
      weather.timeOfDayHours >= 18.5 ||
      weather.visibilityM < 250;

    const noseSign = player.direction ?? 1;
    const playerBox: FlatBox = {
      pos: player.worldPos,
      forward: player.forward ?? {
        x: playerSample.tangent.x * noseSign,
        y: playerSample.tangent.y * noseSign,
        z: playerSample.tangent.z * noseSign,
      },
      halfLengthM: (player.lengthM ?? 8) * 0.5,
      halfWidthM: (player.widthM ?? 2.5) * 0.5,
    };

    for (const agent of this.agents) {
      const seg = this.segmentById.get(agent.segmentId);
      if (!seg) continue;

      agent.stateAgeS += safeDt;
      agent.impactCooldownS = Math.max(0, agent.impactCooldownS - safeDt);

      // --- Active cliff-fall & rigid-body tumble state machine (M12) ---
      if (agent.tumble.active) {
        agent.tumble = stepAiCliffTumble(
          agent.tumble,
          safeDt,
          this.heightField ?? undefined,
        );
        agent.speedMs = 0;
        agent.worldPos = { ...agent.tumble.pos };
        this.syncVisualAndPhysics(agent, false);
        this.animateVehicleMesh(agent, safeDt, isDarkOrLowVis);

        if (agent.tumble.readyToRecycle) {
          agent.tumble = markTumbleRecycled(agent.tumble);
          this.totalTumblesRecycled += 1;
          const recycled = this.recycleNearPlayer(agent, player, true);
          if (!recycled) {
            this.forceFallbackRecycle(agent, player);
          }
          this.recycleCooldownS = 22;
        }
        continue;
      }

      const distToPlayerM = vec3Distance(agent.worldPos, player.worldPos);
      const before = distToPlayerM < 30 ? this.savePose(agent) : null;
      agent.farFromPlayerS = distToPlayerM > 1200 ? agent.farFromPlayerS + safeDt : 0;
      if (agent.farFromPlayerS > 18 && this.recycleCooldownS <= 0) {
        if (this.recycleNearPlayer(agent, player)) { this.recycleCooldownS = 22; continue; }
      }
      const sample = this.roadGraph.sampleSegment(agent.segmentId, agent.sNorm);
      agent.lastClosestSample = sample;
      // Compute true laterally-offset world position (not stale centerline) before distance/hazard checks.
      agent.worldPos = {
        x: sample.worldPos.x + sample.right.x * agent.lateralOffsetM,
        y: sample.worldPos.y + sample.right.y * agent.lateralOffsetM,
        z: sample.worldPos.z + sample.right.z * agent.lateralOffsetM,
      };

      // --- Player impact push / cliff lip transition ---
      this.applyPlayerImpact(agent, sample, player, playerBox);
      if (Math.abs(agent.pushLatVelMs) > 0.02 || Math.abs(agent.pushLongVelMs) > 0.02) {
        agent.lateralOffsetM += agent.pushLatVelMs * safeDt;
        agent.pushYawRad += agent.pushYawVelRadS * safeDt;
        const fric = Math.exp(-1.1 * safeDt);
        agent.pushLatVelMs *= fric; agent.pushLongVelMs *= fric; agent.pushYawVelRadS *= fric;
        agent.pushYawRad *= Math.exp(-0.45 * safeDt);

        // Check cliff lip transition (cliffEdgeDistM < -0.6 triggers rigid-body tumble).
        const cliffCheck = computeCliffEdgeDistM({
          lateralOffsetM: agent.lateralOffsetM,
          roadWidthM: sample.widthM,
          shelfOffsetM: sample.shelfOffsetM,
          cliffSide: sample.cliffSide,
        });
        if (shouldTriggerCliffTumble(cliffCheck.cliffEdgeDistM)) {
          const launchWorldPos: Vec3 = {
            x: sample.worldPos.x + sample.right.x * agent.lateralOffsetM,
            y: sample.worldPos.y + sample.right.y * agent.lateralOffsetM,
            z: sample.worldPos.z + sample.right.z * agent.lateralOffsetM,
          };
          const alongRoadVelMs = (agent.speedMs + agent.pushLongVelMs) * agent.direction;
          const initialVelWorld: Vec3 = {
            x: sample.tangent.x * alongRoadVelMs + sample.right.x * agent.pushLatVelMs,
            y: sample.tangent.y * alongRoadVelMs + sample.right.y * agent.pushLatVelMs,
            z: sample.tangent.z * alongRoadVelMs + sample.right.z * agent.pushLatVelMs,
          };
          const outwardDirWorld: Vec3 = {
            x: sample.right.x * cliffCheck.cliffSign,
            y: 0,
            z: sample.right.z * cliffCheck.cliffSign,
          };
          agent.tumble = beginAiCliffTumble({
            worldPos: launchWorldPos,
            initialVelWorld,
            cliffSign: cliffCheck.cliffSign,
            initialYawRad: agent.pushYawRad,
            initialYawVelRadS: agent.pushYawVelRadS,
            outwardDirWorld,
          });
          agent.speedMs = 0;
          agent.worldPos = { ...agent.tumble.pos };
          this.totalTumblesStarted += 1;
          this.syncVisualAndPhysics(agent, false);
          this.animateVehicleMesh(agent, safeDt, isDarkOrLowVis);
          continue;
        }

        // Wall side: stop at the wall, never clip into the mountain.
        const wallLimit = roadEdgeM(sample, agent.lateralOffsetM) + 0.55;
        const onCliffSide =
          sample.cliffSide === 'both' ||
          (sample.cliffSide === 'right' && agent.lateralOffsetM > 0) ||
          (sample.cliffSide === 'left' && agent.lateralOffsetM < 0);
        if (Math.abs(agent.lateralOffsetM) > wallLimit && !onCliffSide) {
          agent.lateralOffsetM = Math.sign(agent.lateralOffsetM) * wallLimit;
          agent.pushLatVelMs = 0;
        }
      }
      const baseCruiseMs =
        (agent.template.maxCruiseKmh / 3.6) * weatherSpeedMult * agent.cruiseFactor;
      agent.maxCruiseMs = this.curveGradientCap(agent, seg, sample, baseCruiseMs);

      const curveSpanS = 8 / seg.lengthM;
      const s0 = Math.max(0, Math.min(1 - 2 * curveSpanS, agent.sNorm - curveSpanS));
      const turnA = this.roadGraph.sampleSegment(seg.id, s0).tangent;
      const turnB = this.roadGraph.sampleSegment(seg.id, s0 + 2 * curveSpanS).tangent;
      agent.atRouteStart = agent.routeIndex === 0;
      agent.roadCurvature = Math.abs(turnA.x * turnB.z - turnA.z * turnB.x) / 16;

      // Record spline history before advancing
      this.negotiator.recordHistory(agent);

      // Same-direction peers on the same segment for platoon & trailing checks
      const sameDirPeers = this.collectSameDirectionPeers(agent, seg);
      const hasTrailingBehind = sameDirPeers.some(
        (p) => p.gapAheadM < 0 && Math.abs(p.gapAheadM) < 42,
      );

      // 1. Check rockfall reaction planner first
      const rockfallDecision = this.rockfallPlanner.planAgentReaction(
        agent,
        seg,
        hasTrailingBehind,
        safeDt,
      );

      const prevState = agent.state;
      let targetSpeedMs = agent.maxCruiseMs;
      let targetLat = 0;
      let reversing = false;
      let braking = false;
      let hazardLights = false;
      let flashingHeadlights = false;
      let hornActive = false;

      if (rockfallDecision.handled) {
        agent.state = rockfallDecision.nextState;
        agent.hasAlternateRoute = rockfallDecision.hasAlternateRoute;
        targetSpeedMs = rockfallDecision.targetSpeedMs;
        targetLat = rockfallDecision.targetLateralOffsetM;
        reversing = rockfallDecision.reversing;
        braking = rockfallDecision.braking;
        hazardLights = rockfallDecision.hazardLights;
        flashingHeadlights = rockfallDecision.flashingHeadlights;
        agent.targetBayId = rockfallDecision.targetBayId;

        if (rockfallDecision.updatedRoute) {
          this.applyUpdatedRoute(agent, rockfallDecision.updatedRoute);
        }
      } else {
        agent.hasAlternateRoute = rockfallDecision.hasAlternateRoute;

        // 2. Single-lane passing-bay negotiation against oncoming player or oncoming AI
        const { oncoming, approachDistM } = this.findClosestOncoming(
          agent,
          seg,
          player,
          playerLateralOffsetM,
          playerInPassingBay,
        );

        const conflictDecision = this.negotiator.negotiateAgent(
          agent,
          sample,
          seg,
          oncoming,
          approachDistM,
          safeDt,
        );

        agent.state =
          rockfallDecision.nextState === 'rerouting_rockfall' &&
          conflictDecision.nextState === 'cruising'
            ? 'rerouting_rockfall'
            : conflictDecision.nextState;

        targetSpeedMs = conflictDecision.targetSpeedMs;
        targetLat = conflictDecision.targetLateralOffsetM;
        agent.targetBayId = conflictDecision.targetBayId;
        agent.targetBaySNorm = conflictDecision.targetBaySNorm;
        agent.targetBaySegmentId = conflictDecision.targetBaySegmentId;
        agent.targetBayWidthM = conflictDecision.targetBayWidthM;
        agent.targetBaySide = conflictDecision.targetBaySide;
        reversing = conflictDecision.reversing;
        braking = conflictDecision.braking;
        hazardLights = conflictDecision.hazardLights;
        flashingHeadlights = conflictDecision.flashingHeadlights;
        hornActive = conflictDecision.hornActive;
      }

      // 3. Apply >= 30 m AI-vs-AI platoon spacing (M5 de-cluster)
      const forwardPeers = sameDirPeers.filter((p) => p.gapAheadM > 0);
      if (!reversing && forwardPeers.length > 0) {
        const platoon = this.negotiator.applyPlatoonSpacing(
          agent,
          forwardPeers,
          targetSpeedMs,
        );
        targetSpeedMs = platoon.cappedSpeedMs;
        if (platoon.braking) braking = true;
      }

      // 3b. Same-direction player following (was missing: AI rammed/clipped a slower player ahead)
      if (!reversing) {
        const follow = this.playerFollowGap(agent, seg, player);
        if (follow) {
          const f = computeFollowSpeedMs({
            gapM: follow.gapM,
            leadSpeedMs: Math.max(0, player.speedMs),
            desiredMs: targetSpeedMs,
            minGapM: 6,
          });
          if (f.speedMs < targetSpeedMs) { targetSpeedMs = f.speedMs; }
          if (f.braking) braking = true;
          if (follow.gapM < 14 && Math.abs(player.speedMs) < 0.3) hornActive = agent.conflictAgeS < 0.6;
        }
        // Cross-junction same-direction AI lead (next segment)
        const lead = this.crossJunctionLead(agent, seg);
        if (lead) {
          const f = computeFollowSpeedMs({ gapM: lead.gapM, leadSpeedMs: Math.max(0, lead.speedMs), desiredMs: targetSpeedMs, minGapM: 6 });
          if (f.speedMs < targetSpeedMs) targetSpeedMs = f.speedMs;
          if (f.braking) braking = true;
        }
        // Pedestrian / wildlife hazard ahead: only brake for creatures ACTUALLY on or near the road lane
        // (ignores animals safely up on rock ledges or down embankments).
        for (const hz of hazards) {
          const dx = hz.x - agent.worldPos.x;
          const dy = hz.y - agent.worldPos.y;
          const dz = hz.z - agent.worldPos.z;
          if (Math.abs(dy) > 2.2) continue;
          const d = Math.hypot(dx, dz);
          if (d < 28 && d > 0.01) {
            // Measured where the creature stands: on a bend, this vehicle's own
            // cross-section would put a roadside villager in the lane for good.
            const there = this.roadGraph.findClosestSample(hz);
            const roadLat =
              (hz.x - there.worldPos.x) * there.right.x +
              (hz.z - there.worldPos.z) * there.right.z;
            if (Math.abs(roadLat) > roadEdgeM(there, roadLat) + ROADSIDE_CLEAR_M) continue;
            const aheadDot = (dx * agent.forward.x + dz * agent.forward.z) / d;
            if (aheadDot > 0.62) {
              const cap = d < 11 ? 0 : Math.min(targetSpeedMs, 1.4 + (d - 11) * 0.24);
              if (cap < targetSpeedMs) { targetSpeedMs = cap; braking = true; }
              if (d < 18) hornActive = true;
            }
          }
        }
      }

      // Deadlock escape: waiting in bay >30 s while oncoming is stopped far away -> creep out slowly
      const playerClose = distToPlayerM < 60;
      if (agent.state === 'waiting_in_bay' && agent.stateAgeS > 30 && targetSpeedMs === 0 && !playerClose) {
        targetSpeedMs = 1.6; braking = false; hazardLights = true;
      }

      // Parked short and crooked, nose in the lane: roll back and forth to pull right in.
      if (
        agent.state === 'waiting_in_bay' && targetSpeedMs === 0 && agent.targetBaySNorm !== null &&
        (Math.abs(targetLat - agent.lateralOffsetM) > 0.15 || Math.abs(agent.headingYawRad) > 0.12)
      ) {
        const pastBayM = signedSegmentDistanceM(seg.lengthM, agent.targetBaySNorm, agent.sNorm, agent.direction);
        const clearAhead = distToPlayerM - ((agent.lengthM + (player.lengthM ?? 8.2)) * 0.5) > 3;
        if (pastBayM < -5) agent.shuntForward = true;
        if (pastBayM > 5 || !clearAhead) agent.shuntForward = false;
        if (agent.shuntForward || pastBayM > -6) {
          targetSpeedMs = 0.6;
          reversing = !agent.shuntForward;
          braking = false;
        }
      }

      // Keep-left cruising line (India) instead of dead-centre of the single lane
      if (agent.state === 'cruising' && targetLat === 0) {
        targetLat = keepLeftOffsetM(agent.direction, sample.widthM, agent.widthM, sample.shelfOffsetM);
      }

      // Prevent reversing AI from backing into another vehicle behind it
      let tuckedIn = false;
      if (reversing) {
        const behindPeer = sameDirPeers.find(
          (p) =>
            p.gapAheadM < 0 &&
            Math.abs(p.gapAheadM) < (agent.lengthM + p.agent.lengthM) * 0.5 + 8,
        );
        if (behindPeer) {
          behindPeer.agent.makeRoomS = 2;
          targetSpeedMs = 0;
          braking = true;
          // The one behind is parked for good: tuck in to the wall behind it, so
          // a queue leaves the lane open instead of filling it.
          if (behindPeer.agent.state === 'waiting_in_bay' || behindPeer.agent.tuckedIn) {
            const wall = wallSignFor(sample.cliffSide);
            targetLat = wall * maxSafeLateralOffsetM({
              roadWidthM: sample.widthM, shelfOffsetM: sample.shelfOffsetM, vehicleWidthM: agent.widthM, sideSign: wall, cliffSide: sample.cliffSide,
            });
            const roomM = Math.abs(behindPeer.gapAheadM) - (agent.lengthM + behindPeer.agent.lengthM) * 0.5 - 1.5;
            tuckedIn = Math.abs(targetLat - agent.lateralOffsetM) < 0.15;
            // Out of room to swing over: shunt forward and back like any driver.
            const aheadM = Math.min(...sameDirPeers.filter((p) => p.gapAheadM > 0)
              .map((p) => p.gapAheadM - (agent.lengthM + p.agent.lengthM) * 0.5), distToPlayerM - 14);
            if (roomM <= 0.2) agent.shuntForward = true;
            if (roomM >= 4 || aheadM < 1) agent.shuntForward = false;
            if (!tuckedIn && (agent.shuntForward || roomM > 0.2)) {
              targetSpeedMs = agent.shuntForward ? 0.6 : Math.min(1, 0.3 + roomM * 0.3);
              reversing = !agent.shuntForward;
              braking = false;
            }
          }
        }
      }
      agent.tuckedIn = tuckedIn;

      // Brake for the player's body itself, so contact is never what stops the AI.
      if (before && targetSpeedMs > 0) {
        const box = this.agentBox(agent);
        const flat = Math.hypot(box.forward.x, box.forward.z) || 1;
        const reachM = 1 + agent.speedMs ** 2 / (2 * 4.8);
        const along = ((reversing ? -1 : 1) * reachM * 0.5) / flat;
        const path: FlatBox = {
          ...box,
          pos: { x: box.pos.x + box.forward.x * along, y: box.pos.y, z: box.pos.z + box.forward.z * along },
          halfLengthM: box.halfLengthM + reachM * 0.5,
        };
        const now = boxOverlapM(box, playerBox);
        const ahead = boxOverlapM(path, playerBox);
        if (ahead > (now > 0 ? SCRAPE_M : 0) && ahead > now) {
          targetSpeedMs = 0;
          braking = true;
          // Held by the player's body in this direction: after a while, back out.
          agent.blockedS = (agent.blockedS ?? 0) + safeDt;
          if (agent.blockedS > 6 && !reversing) agent.makeRoomS = 2;
        } else agent.blockedS = 0;
      } else if (!before) agent.blockedS = 0;

      if (agent.state !== prevState) agent.stateAgeS = 0;
      // Stuck detection: barely moving while trying to cruise/signal (or
      // deadlocked reversing/waiting), far from player -> recycle spaced out
      if (
        Math.abs(agent.speedMs) < 0.25 &&
        (agent.state === 'cruising' ||
          agent.state === 'signaling_conflict' ||
          agent.state === 'reversing_to_bay' ||
          agent.state === 'waiting_in_bay')
      ) {
        agent.stuckS += safeDt;
        if (agent.stuckS > 30 && distToPlayerM > 420 && this.recycleCooldownS <= 0) {
          if (this.recycleNearPlayer(agent, player)) { this.recycleCooldownS = 22; continue; }
          agent.stuckS = 0;
        }
      } else agent.stuckS = 0;

      // Update scalar kinematics smoothly
      const signedTargetSpeed = reversing ? -Math.abs(targetSpeedMs) : Math.max(0, targetSpeedMs);
      const accelRate = braking ? 4.8 : reversing ? 1.2 : agent.template.role === 'car' ? 2.6 : 1.7;
      agent.speedMs = this.approachNumber(agent.speedMs, signedTargetSpeed, accelRate, safeDt);
      agent.reversing = agent.speedMs < -0.15;
      agent.braking = braking || (Math.abs(signedTargetSpeed) < Math.abs(agent.speedMs) - 0.5);
      agent.hazardLights = hazardLights;
      agent.flashingHeadlights = flashingHeadlights;
      agent.hornActive = hornActive;
      agent.targetLateralOffsetM = targetLat;

      // TRUE bicycle-model Ackermann steering (ZERO magic sideways sliding!):
      // 1. Pick a target nose heading angle pointing smoothly toward targetLateralOffsetM.
      // 2. Steer the visible front wheels (steerAngleRad) to turn the body onto that heading.
      // 3. Advance lateral position ONLY from sin(headingYawRad) * signedSpeed * dt.
      const latDiff = agent.targetLateralOffsetM - agent.lateralOffsetM;
      const absSpeed = Math.abs(agent.speedMs);
      const wheelbaseM = Math.max(2.6, agent.lengthM * 0.62);
      const travelSign = agent.speedMs >= 0 ? 1 : -1;

      if (absSpeed > 0.08) {
        // Desired nose yaw relative to road travel direction.
        // Multiply by agent.direction so oncoming traffic (-Z) turns its nose toward world +X/-X accurately.
        const desiredHeadingRad = Math.max(
          -0.36,
          Math.min(0.36, latDiff * 0.34 * travelSign * agent.direction),
        );
        const headingErr = desiredHeadingRad - agent.headingYawRad;
        // Front wheels crank smoothly up to ±30° (0.52 rad) proportional to heading error.
        const targetSteerRad = Math.max(
          -0.52,
          Math.min(0.52, headingErr * 2.2 * travelSign),
        );
        agent.steerAngleRad +=
          (targetSteerRad - agent.steerAngleRad) * (1 - Math.exp(-10 * safeDt));

        // Integrate yaw angle via kinematic bicycle model (turn rate scales with real speed).
        const yawRateRadS = (agent.speedMs / wheelbaseM) * Math.tan(agent.steerAngleRad);
        agent.headingYawRad = Math.max(
          -0.42,
          Math.min(0.42, agent.headingYawRad + yawRateRadS * safeDt),
        );

        // Lateral displacement strictly comes from actual steered motion along the arc.
        const latDelta = Math.sin(agent.headingYawRad) * agent.speedMs * agent.direction * safeDt;
        const maxLatDelta = Math.abs(latDiff) + 0.04;
        if (Math.sign(latDelta) === Math.sign(latDiff) && Math.abs(latDelta) > maxLatDelta) {
          agent.lateralOffsetM = agent.targetLateralOffsetM;
          agent.headingYawRad *= Math.exp(-8 * safeDt);
        } else {
          agent.lateralOffsetM += latDelta;
        }
      } else {
        // Stationary: zero lateral slide; relax wheels subtly when stopped.
        agent.steerAngleRad *= Math.exp(-3.5 * safeDt);
      }

      // Advance along spline (positive = travel direction, negative = smooth spline reversing)
      const deltaMeters = (agent.speedMs + agent.pushLongVelMs) * safeDt;
      this.advanceAgentAlongRoute(agent, deltaMeters);

      // Update world pose, mesh, lights, and Havok ANIMATED body
      const updatedSample = this.roadGraph.sampleSegment(agent.segmentId, agent.sNorm);
      agent.lastClosestSample = updatedSample;
      // Keep non-pushed cruising/passing AI tires firmly on the road shelf (never overhanging cliff abyss),
      // measured where it now is: the next road can be narrower than the last.
      if (Math.abs(agent.pushLatVelMs) <= 0.05) {
        const halfVeh = agent.widthM * 0.5;
        if (updatedSample.cliffSide === 'right') {
          const maxValleyLat = Math.max(0, roadEdgeM(updatedSample, 1) - halfVeh + 0.08);
          if (agent.lateralOffsetM > maxValleyLat) {
            agent.lateralOffsetM = maxValleyLat;
            agent.headingYawRad = Math.min(0, agent.headingYawRad);
          }
        } else if (updatedSample.cliffSide === 'left') {
          const maxValleyLat = Math.max(0, roadEdgeM(updatedSample, -1) - halfVeh + 0.08);
          if (agent.lateralOffsetM < -maxValleyLat) {
            agent.lateralOffsetM = -maxValleyLat;
            agent.headingYawRad = Math.max(0, agent.headingYawRad);
          }
        }
      }
      this.updatePose(agent, false, distToPlayerM);
      if (before) this.stopAtPlayer(agent, before, playerBox);
      this.applyPose(agent, false);
      if (distToPlayerM <= 280) {
        this.animateVehicleMesh(agent, safeDt, isDarkOrLowVis);
      }
    }
  }

  public getSnapshots(): AIAgentSnapshot[] {
    return this.agents.map((a) => ({
      id: a.id,
      role: a.template.role,
      name: a.template.name,
      segmentId: a.segmentId,
      sNorm: a.sNorm,
      direction: a.direction,
      speedKmh: Math.round(Math.abs(a.speedMs) * 3.6 * 10) / 10,
      state: a.state,
      targetBayId: a.targetBayId,
      hasAlternateRoute: a.hasAlternateRoute,
      braking: a.braking,
      hazardLights: a.hazardLights,
      flashingHeadlights: a.flashingHeadlights,
      hornActive: a.hornActive,
      worldPos: { ...a.worldPos },
    }));
  }

  public getActiveHulls(): readonly AICollisionHull[] {
    return this.agents.map((a) => ({
      id: a.id,
      role: a.template.role,
      worldPos: { ...a.worldPos },
      forward: this.agentBox(a).forward,
      halfExtents: {
        x: a.widthM * 0.5,
        y: a.template.heightM * 0.5,
        z: a.lengthM * 0.5,
      },
      physicsBodyId: a.physicsBodyId,
    }));
  }

  public getAgentCount(): number {
    return this.agents.length;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeRebase?.();
    this.unsubscribeRebase = null;
    this.meshFactory?.attachGlbAdapter(null);
    this.glbAdapter = null;
    for (const agent of this.agents) {
      agent.physicsBody?.dispose();
      agent.meshBundle?.dispose();
    }
    this.agents.length = 0;
  }

  private spawnInitialFleet(desiredCount: number): void {
    const graph = this.roadGraph.getGraph();
    if (graph.nodes.length < 2 || graph.segments.length === 0) return;

    const firstNodeId = graph.nodes[0].id;
    const lastNodeId = graph.nodes[graph.nodes.length - 1].id;
    const blockedEmpty = new Set<string>();

    const forwardRoute =
      this.roadGraph.findShortestRoute(graph.segments[0].id, lastNodeId, blockedEmpty) ??
      graph.segments.filter((s) => !s.isAlternateRoute).map((s) => s.id);

    const lastSeg = graph.segments[graph.segments.length - 1];
    const reverseRoute =
      this.roadGraph.findShortestRoute(lastSeg.id, firstNodeId, blockedEmpty) ??
      [...forwardRoute].reverse();

    this.forwardRoute = forwardRoute;
    this.reverseRoute = reverseRoute;
    const templates = this.config.fleetTemplates;
    if (templates.length === 0) return;

    // M5 de-cluster: distribute deterministically by route arc length so
    // agents start >1 km apart along the road (alternating directions),
    // never bunched on neighbouring segments.
    const routeArc: Array<{ segId: string; startM: number; lengthM: number }> = [];
    let totalRouteM = 0;
    for (const segId of forwardRoute) {
      const seg = this.segmentById.get(segId);
      if (!seg) continue;
      routeArc.push({ segId, startM: totalRouteM, lengthM: seg.lengthM });
      totalRouteM += seg.lengthM;
    }

    for (let i = 0; i < desiredCount; i++) {
      const template = templates[i % templates.length];
      const isReverse = i % 2 === 0;
      const baseRoute = isReverse ? [...reverseRoute] : [...forwardRoute];
      const startNodeId = isReverse ? lastNodeId : firstNodeId;
      const targetNodeId = isReverse ? firstNodeId : lastNodeId;

      const slotArcM = ((i + 0.5) / desiredCount) * totalRouteM;
      const slot =
        routeArc.find((r) => slotArcM < r.startM + r.lengthM) ??
        routeArc[routeArc.length - 1];
      const seg = this.segmentById.get(slot.segId) ?? graph.segments[0];
      const routeIdx = Math.max(0, baseRoute.indexOf(seg.id));
      const direction = this.computeDirectionOnSegment(seg, baseRoute, routeIdx, targetNodeId);

      let sNorm = Math.min(
        0.94,
        Math.max(0.06, (slotArcM - slot.startM) / Math.max(1, slot.lengthM)),
      );
      // Avoid spawning right on top of Baltal Depot start pad
      if (seg.id === 'seg-main-01' && sNorm < 0.36) {
        sNorm = 0.48;
      }

      // Enforce minimum separation from already-placed agents (along-road
      // on the same segment, Euclidean across switchbacks).
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = this.roadGraph.sampleSegment(seg.id, sNorm).worldPos;
        const tooClose = this.agents.some((placed) => {
          if (
            placed.segmentId === seg.id &&
            Math.abs(placed.sNorm - sNorm) * seg.lengthM < MIN_AI_SEPARATION_M
          ) {
            return true;
          }
          return vec3Distance(placed.worldPos, candidate) < MIN_AI_SEPARATION_M * 0.75;
        });
        if (!tooClose) break;
        sNorm = Math.min(0.94, sNorm + (MIN_AI_SEPARATION_M + 30) / seg.lengthM);
      }
      const id = `ai-${String(i + 1).padStart(2, '0')}`;
      const sample = this.roadGraph.sampleSegment(seg.id, sNorm);
      const maxCruiseMs = template.maxCruiseKmh / 3.6;

      let meshBundle: AIVehicleMeshBundle | null = null;
      let physicsBody: PhysicsBody | null = null;
      let physicsBodyId: string | null = null;

      if (this.scene && this.meshFactory) {
        meshBundle = this.meshFactory.createVehicleMesh(id, template);
        if (this.scene.getPhysicsEngine()) {
          physicsBody = new PhysicsBody(
            meshBundle.root,
            PhysicsMotionType.ANIMATED,
            false,
            this.scene,
          );
          const shape = new PhysicsShapeBox(
            new Vector3(0, template.heightM * 0.5, 0),
            Quaternion.Identity(),
            new Vector3(template.widthM, template.heightM, template.lengthM),
            this.scene,
          );
          physicsBody.shape = shape;
          physicsBodyId = `havok-${id}`;
        }
      }

      const agent: InternalAIAgent = {
        id,
        template,
        meshBundle,
        physicsBody,
        physicsBodyId,
        segmentId: seg.id,
        sNorm,
        direction,
        lengthM: template.lengthM,
        widthM: template.widthM,
        speedMs: maxCruiseMs * 0.8,
        maxCruiseMs,
        lateralOffsetM: 0,
        targetLateralOffsetM: 0,
        state: 'cruising',
        targetBayId: null,
        targetBaySNorm: null,
        targetBaySegmentId: null,
        targetBayWidthM: sample.widthM,
        targetBaySide: 'wall',
        braking: false,
        hazardLights: false,
        flashingHeadlights: false,
        hornActive: false,
        reversing: false,
        conflictAgeS: 0,
        clearWaitS: 0,
        standoffS: 0,
        splineHistory: [{ segmentId: seg.id, sNorm }],
        targetNodeId,
        startNodeId,
        routeSegmentIds: baseRoute,
        routeIndex: routeIdx,
        worldPos: { ...sample.worldPos },
        forward: {
          x: sample.tangent.x * direction,
          y: sample.tangent.y * direction,
          z: sample.tangent.z * direction,
        },
        rotationQuat: Quaternion.Identity(),
        wheelSpinRad: 0,
        steerAngleRad: 0,
        headingYawRad: 0,
        smoothedGroundY: sample.worldPos.y,
        hasAlternateRoute: true,
        recoveryRequestedForZoneId: null,
        blockedWaitS: 0,
        blockedTargetSNorm: null,
        reversingToUpstreamForBypass: false,
        bypassRoute: null,
        lastEmittedState: 'cruising',
        cruiseFactor: 0.88 + ((i * 37) % 5) * 0.03,
        stuckS: 0,
        pushLatVelMs: 0, pushLongVelMs: 0, pushYawRad: 0, pushYawVelRadS: 0,
        impactCooldownS: 0, tumble: createIdleTumbleState(),
        farFromPlayerS: 0,
        stateAgeS: 0,
        lastClosestSample: sample,
      };

      this.syncVisualAndPhysics(agent, true);
      this.agents.push(agent);
    }
  }

  private computeDirectionOnSegment(
    seg: RoadSegment,
    route: string[],
    routeIdx: number,
    targetNodeId: string,
  ): 1 | -1 {
    if (routeIdx + 1 < route.length) {
      const nextSeg = this.segmentById.get(route[routeIdx + 1]);
      if (nextSeg) {
        if (seg.toNodeId === nextSeg.fromNodeId || seg.toNodeId === nextSeg.toNodeId) {
          return 1;
        }
        if (seg.fromNodeId === nextSeg.fromNodeId || seg.fromNodeId === nextSeg.toNodeId) {
          return -1;
        }
      }
    }
    if (seg.toNodeId === targetNodeId) return 1;
    if (seg.fromNodeId === targetNodeId) return -1;
    if (routeIdx > 0) {
      const prevSeg = this.segmentById.get(route[routeIdx - 1]);
      if (prevSeg) {
        if (seg.fromNodeId === prevSeg.fromNodeId || seg.fromNodeId === prevSeg.toNodeId) {
          return 1;
        }
        return -1;
      }
    }
    return 1;
  }

  private applyUpdatedRoute(agent: InternalAIAgent, newRoute: string[]): void {
    if (newRoute.length === 0) return;

    if (agent.reversingToUpstreamForBypass && newRoute[0] !== agent.segmentId) {
      const targetSegId = newRoute[0];
      const nextSeg = this.segmentById.get(targetSegId);
      const currSeg = this.segmentById.get(agent.segmentId);
      if (nextSeg && currSeg) {
        const sharedNodeId =
          agent.direction === 1 ? currSeg.fromNodeId : currSeg.toNodeId;
        if (nextSeg.fromNodeId !== sharedNodeId && nextSeg.toNodeId !== sharedNodeId) return;
        agent.routeSegmentIds = newRoute;
        agent.routeIndex = 0;
        agent.segmentId = nextSeg.id;
        agent.direction = nextSeg.fromNodeId === sharedNodeId ? 1 : -1;
        agent.sNorm = agent.direction === 1 ? 0 : 1;
        agent.reversingToUpstreamForBypass = false;
        agent.bypassRoute = null;
        return;
      }
    }

    const idx = newRoute.indexOf(agent.segmentId);
    if (idx >= 0) {
      agent.routeSegmentIds = newRoute;
      agent.routeIndex = idx;
      const seg = this.segmentById.get(agent.segmentId);
      if (seg) {
        agent.direction = this.computeDirectionOnSegment(
          seg,
          newRoute,
          idx,
          agent.targetNodeId,
        );
      }
    }
  }

  private advanceAgentAlongRoute(agent: InternalAIAgent, deltaMeters: number): void {
    const seg = this.segmentById.get(agent.segmentId);
    if (!seg || seg.lengthM <= 1) return;

    const deltaSNorm = (deltaMeters * agent.direction) / seg.lengthM;
    const closure = this.rockfallPlanner.getActiveBlockageOnSegment(agent.segmentId);
    if (closure) {
      const gap = closure.sNorm - agent.sNorm;
      if (gap * deltaSNorm > 0 && Math.abs(gap) <= Math.abs(deltaSNorm) + 12 / seg.lengthM) {
        agent.speedMs = 0;
        return;
      }
    }
    agent.sNorm += deltaSNorm;
    if (agent.reversingToUpstreamForBypass && deltaMeters < 0) {
      agent.sNorm = Math.max(0,Math.min(1,agent.sNorm));
      return;
    }

    // Handle reversing across upstream junction if reversing past boundary
    if (deltaMeters < 0) {
      if (agent.direction === 1 && agent.sNorm < 0) {
        if (agent.routeIndex > 0) {
          const prevSegId = agent.routeSegmentIds[agent.routeIndex - 1];
          const prevSeg = this.segmentById.get(prevSegId);
          if (prevSeg) {
            agent.routeIndex -= 1;
            agent.targetBaySNorm = null; // was a place on the old segment
            agent.segmentId = prevSeg.id;
            agent.direction = prevSeg.toNodeId === seg.fromNodeId ? 1 : -1;
            agent.sNorm = agent.direction === 1 ? 1 : 0;
          } else {
            agent.sNorm = 0;
          }
        } else {
          agent.sNorm = 0;
        }
      } else if (agent.direction === -1 && agent.sNorm > 1) {
        if (agent.routeIndex > 0) {
          const prevSegId = agent.routeSegmentIds[agent.routeIndex - 1];
          const prevSeg = this.segmentById.get(prevSegId);
          if (prevSeg) {
            agent.routeIndex -= 1;
            agent.targetBaySNorm = null; // was a place on the old segment
            agent.segmentId = prevSeg.id;
            agent.direction = prevSeg.toNodeId === seg.toNodeId ? 1 : -1;
            agent.sNorm = agent.direction === 1 ? 1 : 0;
          } else {
            agent.sNorm = 1;
          }
        } else {
          agent.sNorm = 1;
        }
      }
      return;
    }

    // Forward progression onto next segment in route
    if (agent.direction === 1 && agent.sNorm >= 1) {
      this.transitionToNextSegment(agent, seg.toNodeId);
    } else if (agent.direction === -1 && agent.sNorm <= 0) {
      this.transitionToNextSegment(agent, seg.fromNodeId);
    }
  }

  private transitionToNextSegment(agent: InternalAIAgent, reachedNodeId: string): void {
    const nextIdx = agent.routeIndex + 1;
    if (nextIdx < agent.routeSegmentIds.length) {
      const nextSegId = agent.routeSegmentIds[nextIdx];
      const nextSeg = this.segmentById.get(nextSegId);
      if (nextSeg) {
        const oldRight = agent.lastClosestSample.right;
        agent.routeIndex = nextIdx;
        agent.segmentId = nextSeg.id;
        agent.direction = nextSeg.fromNodeId === reachedNodeId ? 1 : -1;
        agent.sNorm = agent.direction === 1 ? 0 : 1;
        // Preserve real-world lateral side when tangent/right flips across segment join (zero sideways pop!).
        const newSample = this.roadGraph.sampleSegment(agent.segmentId, agent.sNorm);
        const rightDot = oldRight.x * newSample.right.x + oldRight.z * newSample.right.z;
        if (rightDot < 0) {
          agent.lateralOffsetM = -agent.lateralOffsetM;
          agent.targetLateralOffsetM = -agent.targetLateralOffsetM;
        }
        return;
      }
    }

    // Reached destination terminal: reverse route and return cleanly
    const oldStart = agent.startNodeId;
    const oldTarget = agent.targetNodeId;
    agent.startNodeId = oldTarget;
    agent.targetNodeId = oldStart;
    agent.routeSegmentIds = [...agent.routeSegmentIds].reverse();
    agent.routeIndex = 0;
    const seg = this.segmentById.get(agent.routeSegmentIds[0]);
    if (seg) {
      agent.segmentId = seg.id;
      agent.direction = seg.fromNodeId === agent.startNodeId ? 1 : -1;
      agent.sNorm = agent.direction === 1 ? 0 : 1;
    }
  }

  private collectSameDirectionPeers(
    agent: InternalAIAgent,
    seg: RoadSegment,
  ): Array<{ agent: InternalAIAgent; gapAheadM: number }> {
    const peers: Array<{ agent: InternalAIAgent; gapAheadM: number }> = [];
    for (const other of this.agents) {
      if (other.id === agent.id || other.tumble.active) continue;
      if (other.segmentId !== agent.segmentId || other.direction !== agent.direction) continue;
      const gapAheadM = signedSegmentDistanceM(
        seg.lengthM,
        agent.sNorm,
        other.sNorm,
        agent.direction,
      );
      peers.push({ agent: other, gapAheadM });
    }
    return peers;
  }

  private findClosestOncoming(
    agent: InternalAIAgent,
    seg: RoadSegment,
    player: PlayerTrafficContext,
    playerLateralOffsetM: number,
    playerInPassingBay: boolean,
  ): { oncoming: OncomingTarget | null; approachDistM: number } {
    let bestTarget: OncomingTarget | null = null;
    let bestDistM = Infinity;

    const playerDir = player.direction ?? (agent.direction === 1 ? -1 : 1);
    const playerOncoming = playerDir !== agent.direction;
    // 1. Check player if on same segment or adjacent within conflict window
    if (playerOncoming && player.segmentId === agent.segmentId) {
      const dist = signedSegmentDistanceM(
        seg.lengthM,
        agent.sNorm,
        player.sNorm,
        agent.direction,
      );
      if (dist >= -agent.lengthM && dist <= this.config.conflictDetectionDistanceM + 15) {
        bestDistM = dist;
        bestTarget = {
          id: 'player',
          isPlayer: true,
          segmentId: player.segmentId,
          sNorm: player.sNorm,
          direction: playerDir,
          speedMs: player.speedMs,
          lateralOffsetM: playerLateralOffsetM,
          inPassingBay: playerInPassingBay,
          lengthM: player.lengthM ?? 8.2,
          widthM: player.widthM ?? 2.5,
        };
      }
    } else if (playerOncoming) {
      // Cross-junction lookahead if player is just across the node ahead of agent
      const distToNodeM =
        agent.direction === 1
          ? (1 - agent.sNorm) * seg.lengthM
          : agent.sNorm * seg.lengthM;
      const playerSeg = this.segmentById.get(player.segmentId);
      const aheadNodeId = agent.direction === 1 ? seg.toNodeId : seg.fromNodeId;
      if (
        playerSeg &&
        distToNodeM <= this.config.conflictDetectionDistanceM &&
        (playerSeg.fromNodeId === aheadNodeId || playerSeg.toNodeId === aheadNodeId)
      ) {
        const playerDistToNodeM =
          playerSeg.fromNodeId === aheadNodeId
            ? player.sNorm * playerSeg.lengthM
            : (1 - player.sNorm) * playerSeg.lengthM;
        const combinedDist = distToNodeM + playerDistToNodeM;
        if (combinedDist <= this.config.conflictDetectionDistanceM) {
          bestDistM = combinedDist;
          bestTarget = {
            id: 'player',
            isPlayer: true,
            segmentId: player.segmentId,
            sNorm: player.sNorm,
            direction: playerDir,
            speedMs: player.speedMs,
            lateralOffsetM: playerLateralOffsetM,
            inPassingBay: playerInPassingBay,
            lengthM: player.lengthM ?? 8.2,
          widthM: player.widthM ?? 2.5,
          };
        }
      }
    }

    // 2. Check oncoming AI vehicles on the same segment
    for (const other of this.agents) {
      if (other.id === agent.id || other.tumble.active) continue;
      if (other.segmentId !== agent.segmentId || other.direction === agent.direction) continue;
      const dist = signedSegmentDistanceM(
        seg.lengthM,
        agent.sNorm,
        other.sNorm,
        agent.direction,
      );
      if (
        dist >= -agent.lengthM &&
        dist <= this.config.conflictDetectionDistanceM + 10 &&
        dist < bestDistM
      ) {
        bestDistM = dist;
        bestTarget = {
          id: other.id,
          isPlayer: false,
          segmentId: other.segmentId,
          sNorm: other.sNorm,
          direction: other.direction,
          speedMs: other.speedMs,
          lateralOffsetM: other.lateralOffsetM,
          inPassingBay:
            other.state === 'waiting_in_bay' ||
            other.lastClosestSample.isPassingBay ||
            Math.abs(other.lateralOffsetM) >= PLAYER_YIELD_LATERAL_M,
          isYieldingOrReversing:
            other.state === 'yielding_to_bay' ||
            other.state === 'reversing_to_bay' ||
            other.state === 'waiting_in_bay',
          lengthM: other.lengthM,
          widthM: other.widthM,
        };
      }
    }

    // 3. Oncoming AI just across the junction ahead (was missing: head-on clipping at segment joins)
    {
      const aheadNodeId = agent.direction === 1 ? seg.toNodeId : seg.fromNodeId;
      const distToNodeM = agent.direction === 1 ? (1 - agent.sNorm) * seg.lengthM : agent.sNorm * seg.lengthM;
      if (distToNodeM <= this.config.conflictDetectionDistanceM) {
        for (const other of this.agents) {
          if (other.id === agent.id || other.tumble.active || other.segmentId === agent.segmentId) continue;
          const oSeg = this.segmentById.get(other.segmentId);
          if (!oSeg || (oSeg.fromNodeId !== aheadNodeId && oSeg.toNodeId !== aheadNodeId)) continue;
          const towardNode = other.direction === 1 ? oSeg.toNodeId === aheadNodeId : oSeg.fromNodeId === aheadNodeId;
          if (!towardNode) continue;
          const otherDistToNodeM = other.direction === 1 ? (1 - other.sNorm) * oSeg.lengthM : other.sNorm * oSeg.lengthM;
          const combined = distToNodeM + otherDistToNodeM;
          if (combined <= this.config.conflictDetectionDistanceM && combined < bestDistM) {
            bestDistM = combined;
            bestTarget = {
              id: other.id, isPlayer: false, segmentId: other.segmentId, sNorm: other.sNorm,
              direction: other.direction, speedMs: other.speedMs, lateralOffsetM: other.lateralOffsetM,
              inPassingBay: other.state === 'waiting_in_bay' || Math.abs(other.lateralOffsetM) >= PLAYER_YIELD_LATERAL_M,
              isYieldingOrReversing: other.state === 'yielding_to_bay' || other.state === 'reversing_to_bay' || other.state === 'waiting_in_bay',
              lengthM: other.lengthM,
              widthM: other.widthM,
            };
          }
        }
      }
    }

    // Also include world-space distance guard for multi-segment curves
    if (bestTarget && bestTarget.isPlayer) {
      const euclidDist = vec3Distance(agent.worldPos, player.worldPos);
      if (euclidDist > this.config.conflictDetectionDistanceM * 1.35 && bestDistM > 0) {
        // Long switchbacks can be further by spline than Euclidean; keep spline distance
      }
    }

    return { oncoming: bestTarget, approachDistM: bestDistM };
  }


  private curveGradientCap(agent: InternalAIAgent, seg: RoadSegment, sample: RoadSample, cruiseMs: number): number {
    const lookM = 20;
    const aheadSNorm = Math.min(1, Math.max(0, agent.sNorm + (lookM / seg.lengthM) * agent.direction));
    const ahead = this.roadGraph.sampleSegment(agent.segmentId, aheadSNorm);
    const dot = Math.min(1, Math.max(-1,
      sample.tangent.x * ahead.tangent.x + sample.tangent.y * ahead.tangent.y + sample.tangent.z * ahead.tangent.z));
    const angle = Math.acos(dot);
    return computeCurveGradientSpeedMs({
      cruiseMs, tangentAngleRad: angle, lookaheadM: lookM,
      gradientPctAlongTravel: sample.gradientPct * agent.direction,
    });
  }

  /** Bumper gap to a same-direction player ahead (same segment or just across junction), else null. */
  private playerFollowGap(agent: InternalAIAgent, seg: RoadSegment, player: PlayerTrafficContext): { gapM: number } | null {
    const playerDir = player.direction ?? (agent.direction === 1 ? -1 : 1);
    if (playerDir !== agent.direction) return null;
    const halfLens = (agent.lengthM + (player.lengthM ?? 8.2)) * 0.5;
    if (player.segmentId === agent.segmentId) {
      const dist = signedSegmentDistanceM(seg.lengthM, agent.sNorm, player.sNorm, agent.direction);
      if (dist > -halfLens && dist < 90) return { gapM: Math.max(0, dist - halfLens) };
      return null;
    }
    const aheadNodeId = agent.direction === 1 ? seg.toNodeId : seg.fromNodeId;
    const pSeg = this.segmentById.get(player.segmentId);
    if (!pSeg || (pSeg.fromNodeId !== aheadNodeId && pSeg.toNodeId !== aheadNodeId)) return null;
    const distToNodeM = agent.direction === 1 ? (1 - agent.sNorm) * seg.lengthM : agent.sNorm * seg.lengthM;
    const playerFromNodeM = pSeg.fromNodeId === aheadNodeId ? player.sNorm * pSeg.lengthM : (1 - player.sNorm) * pSeg.lengthM;
    const dist = distToNodeM + playerFromNodeM;
    if (dist < 90) return { gapM: Math.max(0, dist - halfLens) };
    return null;
  }

  /** Same-direction AI lead just across the junction ahead. */
  private crossJunctionLead(agent: InternalAIAgent, seg: RoadSegment): { gapM: number; speedMs: number } | null {
    const aheadNodeId = agent.direction === 1 ? seg.toNodeId : seg.fromNodeId;
    const distToNodeM = agent.direction === 1 ? (1 - agent.sNorm) * seg.lengthM : agent.sNorm * seg.lengthM;
    if (distToNodeM > 70) return null;
    let best: { gapM: number; speedMs: number } | null = null;
    for (const other of this.agents) {
      if (other.id === agent.id || other.tumble.active || other.segmentId === agent.segmentId) continue;
      const oSeg = this.segmentById.get(other.segmentId);
      if (!oSeg || (oSeg.fromNodeId !== aheadNodeId && oSeg.toNodeId !== aheadNodeId)) continue;
      const awayFromNode = other.direction === 1 ? oSeg.fromNodeId === aheadNodeId : oSeg.toNodeId === aheadNodeId;
      if (!awayFromNode) continue;
      const otherFromNodeM = other.direction === 1 ? other.sNorm * oSeg.lengthM : (1 - other.sNorm) * oSeg.lengthM;
      const gapM = Math.max(0, distToNodeM + otherFromNodeM - (agent.lengthM + other.lengthM) * 0.5);
      if (gapM < 70 && (!best || gapM < best.gapM)) best = { gapM, speedMs: other.speedMs };
    }
    return best;
  }


  /**
   * Player-AI impact: footprints touch -> momentum push in road frame.
   * AI is shoved back/sideways with yaw; if the shove carries it past
   * the cliff lip the update loop drops it off the side and recycles.
   */
  private applyPlayerImpact(
    agent: InternalAIAgent,
    sample: RoadSample,
    player: PlayerTrafficContext,
    playerBox: FlatBox,
  ): void {
    if (agent.impactCooldownS > 0 || agent.tumble.active) return;
    // World space, not road distance: at a fork the two can touch on different segments.
    const overlapM = boxOverlapM(this.agentBox(agent), playerBox);
    if (overlapM < -CONTACT_MARGIN_M) return;
    const gap = vec3Sub(agent.worldPos, player.worldPos);
    const longGapM = vec3Dot(gap, sample.tangent); // + = AI ahead in +s
    const latGapM = vec3Dot(gap, sample.right);
    const halfLen = ((player.lengthM ?? 8) + agent.lengthM) * 0.5;
    const halfWid = ((player.widthM ?? 2.5) + agent.widthM) * 0.5;

    // Contact normal in road frame (dominant penetration axis).
    const penLong = halfLen - Math.abs(longGapM);
    const penLat = halfWid - Math.abs(latGapM);
    const playerVel = player.velocityWorld ?? { x: 0, y: 0, z: 0 };
    const playerLongVel = vec3Dot(playerVel, sample.tangent);
    const playerLatVel = vec3Dot(playerVel, sample.right);
    const aiLongVel = agent.speedMs * agent.direction + agent.pushLongVelMs * agent.direction;
    let normalLong = 0, normalLat = 0, closing = 0, existingAlongNormal = 0;
    if (penLong < penLat) {
      normalLong = Math.sign(longGapM) || 1;
      closing = (playerLongVel - aiLongVel) * normalLong;
      existingAlongNormal = agent.pushLongVelMs * agent.direction * normalLong;
    } else {
      normalLat = Math.sign(latGapM) || 1;
      closing = (playerLatVel - agent.pushLatVelMs) * normalLat;
      existingAlongNormal = agent.pushLatVelMs * normalLat;
    }
    const maxPushSpeed = DEFAULT_AI_TUMBLE_CONFIG.maxCumulativeSpeedMs;
    if (closing < 0.15) {
      // Gentle resting contact: resolve true overlap only, zero idle sideways drift/jitter.
      if (overlapM > 0.06) {
        agent.lateralOffsetM += (Math.sign(latGapM) || 1) * Math.min(0.14, overlapM * 0.45);
      }
      return;
    }
    const push = computeBoundedAiPush({
      playerMassKg: player.massKg ?? 11000,
      aiMassKg: aiMassKg(agent.template.role),
      relVelAlongNormalMs: closing,
      lateralContactOffsetM: latGapM,
      existingSpeedMs: existingAlongNormal,
    });
    agent.pushLongVelMs = Math.max(
      -maxPushSpeed,
      Math.min(maxPushSpeed, agent.pushLongVelMs + (normalLong * push.aiDeltaVMs) / agent.direction),
    );
    agent.pushLatVelMs = Math.max(
      -maxPushSpeed,
      Math.min(maxPushSpeed, agent.pushLatVelMs + normalLat * push.aiDeltaVMs),
    );
    // Off-centre hit -> bounded yaw skid.
    agent.pushYawVelRadS = Math.max(
      -2.4,
      Math.min(2.4, agent.pushYawVelRadS + push.yawSpinRadS * (normalLong !== 0 ? 1 : -0.6)),
    );
    agent.speedMs *= 0.35;
    agent.impactCooldownS = 0.9;
    const projectedCliff = computeCliffEdgeDistM({
      lateralOffsetM: agent.lateralOffsetM + agent.pushLatVelMs * 0.8,
      roadWidthM: sample.widthM,
      shelfOffsetM: sample.shelfOffsetM,
      cliffSide: sample.cliffSide,
    });
    this.onPlayerImpact?.({
      agentId: agent.id,
      impactSpeedMs: closing,
      playerSpeedLossFrac: push.playerSpeedLossFrac,
      pushedOffCliff:
        projectedCliff.cliffSign !== 0 &&
        Math.sign(agent.pushLatVelMs) === projectedCliff.cliffSign &&
        projectedCliff.cliffEdgeDistM < 0,
    });
  }

  private isNearActiveRockfall(worldPos: Vec3): boolean {
    for (const rf of this.activeRockfalls) {
      if (rf.status !== 'falling' && rf.status !== 'blocking') continue;
      for (const bp of rf.boulderPositions) {
        if (vec3Distance(worldPos, bp) < 42) return true;
      }
    }
    return false;
  }

  private isSpawnSlotClear(
    agentId: string,
    segId: string,
    sNorm: number,
    segLengthM: number,
    candidatePos: Vec3,
    minPlayerDistM: number,
    playerWorldPos: Vec3,
  ): boolean {
    if (vec3Distance(candidatePos, playerWorldPos) < minPlayerDistM) return false;
    if (this.isNearActiveRockfall(candidatePos)) return false;
    for (const other of this.agents) {
      if (other.id === agentId) continue;
      if (
        other.segmentId === segId &&
        Math.abs(other.sNorm - sNorm) * segLengthM < MIN_AI_SEPARATION_M
      ) {
        return false;
      }
      if (vec3Distance(other.worldPos, candidatePos) < MIN_AI_SEPARATION_M * 0.78) {
        return false;
      }
    }
    return true;
  }

  /**
   * Respawn a far/stuck agent cleanly out of sight — preferring adjacent mountain
   * segments behind the ridge so traffic never pops into view right ahead of the player.
   */
  private recycleNearPlayer(agent: InternalAIAgent, player: PlayerTrafficContext, force = false): boolean {
    const pSeg = this.segmentById.get(player.segmentId);
    if (!pSeg) return false;
    const playerDir = player.direction ?? 1;
    const idx = this.agents.indexOf(agent);
    const oncoming = idx % 2 === 0;
    const dir = (oncoming ? -playerDir : playerDir) as 1 | -1;
    const route = dir === 1 ? this.forwardRoute : this.reverseRoute;
    const routeIdx = route.indexOf(player.segmentId);
    if (routeIdx < 0) return false;

    let targetSegId = player.segmentId;
    let targetRouteIdx = routeIdx;
    let sNorm = -1;

    // 1. Prefer an adjacent route segment around the bend (invisible to player camera).
    const adjIndices = oncoming ? [routeIdx - 1, routeIdx + 1] : [routeIdx + 1, routeIdx - 1];
    for (const adjIdx of adjIndices) {
      if (adjIdx < 0 || adjIdx >= route.length) continue;
      const adjSegId = route[adjIdx];
      const adjSeg = this.segmentById.get(adjSegId);
      if (!adjSeg) continue;
      const probes = [0.22 + (idx % 3) * 0.12, 0.55 + (idx % 2) * 0.12, 0.78, 0.35];
      for (const candS of probes) {
        const clampedS = Math.min(0.92, Math.max(0.08, candS));
        const pos = this.roadGraph.sampleSegment(adjSegId, clampedS).worldPos;
        if (
          this.isSpawnSlotClear(agent.id, adjSegId, clampedS, adjSeg.lengthM, pos, 360, player.worldPos)
        ) {
          targetSegId = adjSegId;
          targetRouteIdx = adjIdx;
          sNorm = clampedS;
          break;
        }
      }
      if (sNorm >= 0) break;
    }

    // 2. Fall back to player's own segment only if far beyond sight on BOTH spline & Euclidean axes.
    if (sNorm < 0) {
      const offsetM = 440 + (idx % 5) * 110;
      const signed = oncoming ? offsetM * playerDir : -offsetM * playerDir;
      let candS = player.sNorm + signed / pSeg.lengthM;
      if (candS < 0.04 || candS > 0.96) {
        if (!force) return false;
        candS = player.sNorm < 0.5 ? 0.93 : 0.07;
      }
      const candPos = this.roadGraph.sampleSegment(player.segmentId, candS).worldPos;
      if (!force && Math.abs(candS - player.sNorm) * pSeg.lengthM < 440) return false;
      if (
        !this.isSpawnSlotClear(
          agent.id,
          player.segmentId,
          candS,
          pSeg.lengthM,
          candPos,
          force ? 280 : 340,
          player.worldPos,
        )
      ) {
        return false;
      }
      sNorm = candS;
    }

    agent.segmentId = targetSegId;
    agent.sNorm = sNorm;
    agent.direction = dir;
    agent.routeSegmentIds = [...route];
    agent.routeIndex = targetRouteIdx;
    agent.targetNodeId = dir === 1 ? this.roadGraph.getGraph().nodes.at(-1)!.id : this.roadGraph.getGraph().nodes[0].id;
    agent.state = 'cruising';
    agent.stateAgeS = 0; agent.stuckS = 0; agent.farFromPlayerS = 0;
    agent.conflictAgeS = 0; agent.clearWaitS = 0; agent.standoffS = 0; agent.makeRoomS = 0; agent.blockedS = 0;
    agent.targetBayId = null; agent.targetBaySNorm = null; agent.targetBaySegmentId = null;
    agent.reversing = false; agent.braking = false; agent.hazardLights = false;
    agent.speedMs = (agent.template.maxCruiseKmh / 3.6) * 0.7;
    agent.pushLatVelMs = 0; agent.pushLongVelMs = 0; agent.pushYawRad = 0;
    agent.pushYawVelRadS = 0; agent.headingYawRad = 0; agent.tumble = createIdleTumbleState();
    const sample = this.roadGraph.sampleSegment(agent.segmentId, agent.sNorm);
    agent.lastClosestSample = sample;
    agent.smoothedGroundY = sample.worldPos.y;
    agent.lateralOffsetM = keepLeftOffsetM(dir, sample.widthM, agent.widthM, sample.shelfOffsetM);
    agent.targetLateralOffsetM = agent.lateralOffsetM;
    agent.splineHistory = [{ segmentId: agent.segmentId, sNorm: agent.sNorm }];
    this.syncVisualAndPhysics(agent, true);
    return true;
  }

  /**
   * Guaranteed fallback respawn for tumbled wrecks when adjacent slots are full:
   * picks the farthest clear out-of-sight slot across non-player route segments.
   */
  private forceFallbackRecycle(agent: InternalAIAgent, player: PlayerTrafficContext): void {
    const graph = this.roadGraph.getGraph();
    const route = agent.direction === 1 ? this.forwardRoute : this.reverseRoute;
    const candidates = route.filter((id) => id !== player.segmentId);
    const searchSegIds = candidates.length > 0 ? candidates : [route[0] ?? player.segmentId];
    const probeSNorms = [0.85, 0.15, 0.65, 0.35, 0.5];

    let bestSeg = this.segmentById.get(searchSegIds[0]) ?? graph.segments[0];
    let bestSNorm = player.sNorm < 0.5 ? 0.92 : 0.08;
    let bestDist = -1;

    for (const segId of searchSegIds) {
      const seg = this.segmentById.get(segId);
      if (!seg) continue;
      for (const s of probeSNorms) {
        const pos = this.roadGraph.sampleSegment(seg.id, s).worldPos;
        const dPlayer = vec3Distance(pos, player.worldPos);
        if (dPlayer <= bestDist) continue;
        if (this.isNearActiveRockfall(pos)) continue;
        const clear = this.agents.every(
          (other) =>
            other.id === agent.id ||
            vec3Distance(other.worldPos, pos) >= MIN_AI_SEPARATION_M * 0.6,
        );
        if (clear) {
          bestSeg = seg;
          bestSNorm = s;
          bestDist = dPlayer;
        }
      }
    }

    if (!bestSeg) return;
    const routeIdx = Math.max(0, route.indexOf(bestSeg.id));
    agent.segmentId = bestSeg.id;
    agent.sNorm = bestSNorm;
    agent.routeSegmentIds = [...route];
    agent.routeIndex = routeIdx;
    agent.state = 'cruising';
    agent.stateAgeS = 0; agent.stuckS = 0; agent.farFromPlayerS = 0;
    agent.conflictAgeS = 0; agent.clearWaitS = 0; agent.standoffS = 0; agent.makeRoomS = 0; agent.blockedS = 0;
    agent.targetBayId = null; agent.targetBaySNorm = null; agent.targetBaySegmentId = null;
    agent.reversing = false; agent.braking = false; agent.hazardLights = false;
    agent.speedMs = (agent.template.maxCruiseKmh / 3.6) * 0.7;
    agent.pushLatVelMs = 0; agent.pushLongVelMs = 0; agent.pushYawRad = 0;
    agent.pushYawVelRadS = 0; agent.headingYawRad = 0; agent.tumble = createIdleTumbleState();
    const sample = this.roadGraph.sampleSegment(agent.segmentId, agent.sNorm);
    agent.lastClosestSample = sample;
    agent.smoothedGroundY = sample.worldPos.y;
    agent.lateralOffsetM = keepLeftOffsetM(agent.direction, sample.widthM, agent.widthM, sample.shelfOffsetM);
    agent.targetLateralOffsetM = agent.lateralOffsetM;
    agent.splineHistory = [{ segmentId: agent.segmentId, sNorm: agent.sNorm }];
    this.syncVisualAndPhysics(agent, true);
  }

  private computeWeatherSpeedMultiplier(weather: WeatherState): number {
    let mult = 1.0;
    if (weather.visibilityM < 300) {
      const visRatio = Math.max(0.15, Math.min(1, weather.visibilityM / 300));
      mult *= 1 - (1 - visRatio) * (1 - this.config.visibilitySlowdownFactor);
    }
    const isNight = weather.timeOfDayHours < 6.5 || weather.timeOfDayHours >= 18.5;
    if (isNight) {
      mult *= 0.84;
    }
    if (weather.surfaceFrictionMultiplier < 0.9) {
      mult *= 0.72 + 0.28 * weather.surfaceFrictionMultiplier;
    }
    return Math.max(0.38, Math.min(1.0, mult));
  }

  private sampleClampedRoadGroundY(x: number, z: number, refRoadY: number): number {
    if (!this.heightField) return refRoadY;
    const h = this.heightField(x, z);
    if (!Number.isFinite(h)) return refRoadY;
    // Clamp strictly to roadbed range so tires hug ford dips & berms without climbing vertical rock walls.
    return Math.max(refRoadY - 0.65, Math.min(refRoadY + 0.35, h));
  }

  private syncVisualAndPhysics(agent: InternalAIAgent, teleport: boolean, distToPlayerM = 0): void {
    this.updatePose(agent, teleport, distToPlayerM);
    this.applyPose(agent, teleport);
  }

  /** Footprint as drawn and as Havok sees it (includes steering and skid yaw). */
  private agentBox(agent: InternalAIAgent): FlatBox {
    const q = agent.rotationQuat;
    return {
      pos: agent.worldPos,
      forward: { x: 2 * (q.x * q.z + q.w * q.y), y: 0, z: 1 - 2 * (q.x * q.x + q.y * q.y) },
      halfLengthM: agent.lengthM * 0.5,
      halfWidthM: agent.widthM * 0.5,
    };
  }

  private savePose(agent: InternalAIAgent): SavedPose {
    return {
      segmentId: agent.segmentId,
      sNorm: agent.sNorm,
      direction: agent.direction,
      routeIndex: agent.routeIndex,
      lateralOffsetM: agent.lateralOffsetM,
      targetLateralOffsetM: agent.targetLateralOffsetM,
      headingYawRad: agent.headingYawRad,
      pushYawRad: agent.pushYawRad,
      smoothedGroundY: agent.smoothedGroundY,
      worldPos: agent.worldPos,
      forward: agent.forward,
      lastClosestSample: agent.lastClosestSample,
      rotationQuat: agent.rotationQuat.clone(),
    };
  }

  /**
   * AI bodies are ANIMATED, so Havok lets them move through or under the
   * player. A step that would push deeper into the player is not taken.
   */
  private stopAtPlayer(agent: InternalAIAgent, before: SavedPose, playerBox: FlatBox): void {
    const after = boxOverlapM(this.agentBox(agent), playerBox);
    if (after <= 0) {
      agent.scraping = false;
      return;
    }
    const touching = agent.scraping === true;
    agent.scraping = true;
    if (touching && after <= SCRAPE_M) return;
    const { rotationQuat, ...pose } = before;
    const now = this.savePose(agent);
    Object.assign(agent, pose);
    agent.rotationQuat.copyFrom(rotationQuat);
    if (after <= boxOverlapM(this.agentBox(agent), playerBox)) {
      // Already touching and moving apart: allow it.
      const { rotationQuat: movedQuat, ...moved } = now;
      Object.assign(agent, moved);
      agent.rotationQuat.copyFrom(movedQuat);
      return;
    }
    agent.speedMs = 0;
    agent.pushLatVelMs = 0;
    agent.pushLongVelMs = 0;
    agent.pushYawVelRadS = 0;
    agent.braking = true;
  }

  private updatePose(agent: InternalAIAgent, teleport: boolean, distToPlayerM: number): void {
    const sample = agent.lastClosestSample;
    let groundNormalX = sample.normal.x;
    let groundNormalY = sample.normal.y;
    let groundNormalZ = sample.normal.z;

    if (agent.tumble.active) {
      agent.worldPos = { ...agent.tumble.pos };
    } else {
      const worldX = sample.worldPos.x + sample.right.x * agent.lateralOffsetM;
      const worldZ = sample.worldPos.z + sample.right.z * agent.lateralOffsetM;
      const baseRoadY = sample.worldPos.y + sample.right.y * agent.lateralOffsetM;

      let targetGroundY = baseRoadY;
      // Distant AI (> 240 m) skips 4-wheel raycast lookups to keep mobile/WebGL2 smooth.
      if (this.heightField && (teleport || distToPlayerM <= 240)) {
        const fx = sample.tangent.x * agent.direction;
        const fz = sample.tangent.z * agent.direction;
        const rx = sample.right.x * agent.direction;
        const rz = sample.right.z * agent.direction;
        const halfWheelbase = Math.max(1.2, agent.lengthM * 0.32);
        const halfTrack = Math.max(0.65, agent.widthM * 0.38);

        // 4-wheel ground contact plane: eliminates hovering over crests, sags, ford dips & slopes!
        const yFL = this.sampleClampedRoadGroundY(worldX + fx * halfWheelbase - rx * halfTrack, worldZ + fz * halfWheelbase - rz * halfTrack, baseRoadY);
        const yFR = this.sampleClampedRoadGroundY(worldX + fx * halfWheelbase + rx * halfTrack, worldZ + fz * halfWheelbase + rz * halfTrack, baseRoadY);
        const yRL = this.sampleClampedRoadGroundY(worldX - fx * halfWheelbase - rx * halfTrack, worldZ - fz * halfWheelbase - rz * halfTrack, baseRoadY);
        const yRR = this.sampleClampedRoadGroundY(worldX - fx * halfWheelbase + rx * halfTrack, worldZ - fz * halfWheelbase + rz * halfTrack, baseRoadY);

        targetGroundY = (yFL + yFR + yRL + yRR) * 0.25 - 0.02;

        // Compute chassis pitch & roll normal from the 4 contact points.
        const pitchSlope = ((yFL + yFR) - (yRL + yRR)) * 0.5 / Math.max(1, halfWheelbase * 2);
        const rollSlope = ((yFR + yRR) - (yFL + yRL)) * 0.5 / Math.max(0.6, halfTrack * 2);
        const nX = -fx * pitchSlope - rx * rollSlope;
        const nY = 1.0;
        const nZ = -fz * pitchSlope - rz * rollSlope;
        const nLen = Math.hypot(nX, nY, nZ) || 1;
        groundNormalX = nX / nLen;
        groundNormalY = nY / nLen;
        groundNormalZ = nZ / nLen;
      }

      if (teleport || !Number.isFinite(agent.smoothedGroundY) || Math.abs(targetGroundY - agent.smoothedGroundY) > 6) {
        agent.smoothedGroundY = targetGroundY;
      } else {
        agent.smoothedGroundY += (targetGroundY - agent.smoothedGroundY) * (1 - Math.exp(-14 * this.currentUpdateDt));
      }
      agent.worldPos = { x: worldX, y: agent.smoothedGroundY, z: worldZ };
    }
    agent.forward = {
      x: sample.tangent.x * agent.direction,
      y: sample.tangent.y * agent.direction,
      z: sample.tangent.z * agent.direction,
    };

    // Orthonormal basis in Babylon left-handed space (+X right, +Y up, +Z forward)
    this.tmpForward.set(agent.forward.x, agent.forward.y, agent.forward.z).normalize();
    this.tmpUp.set(groundNormalX, groundNormalY, groundNormalZ).normalize();
    Vector3.CrossToRef(this.tmpUp, this.tmpForward, this.tmpRight);
    if (this.tmpRight.lengthSquared() < 1e-6) {
      this.tmpRight.set(1, 0, 0);
    } else {
      this.tmpRight.normalize();
    }
    Vector3.CrossToRef(this.tmpForward, this.tmpRight, this.tmpUp);
    this.tmpUp.normalize();

    Matrix.FromXYZAxesToRef(this.tmpRight, this.tmpUp, this.tmpForward, this.tmpBasis);
    Quaternion.FromRotationMatrixToRef(this.tmpBasis, this.tmpTargetQuat);
    if (agent.tumble.active) {
      const tumbleQ = Quaternion.RotationYawPitchRoll(
        agent.tumble.rot.yaw,
        agent.tumble.rot.pitch,
        agent.tumble.rot.roll,
      );
      this.tmpTargetQuat.copyFrom(this.tmpTargetQuat.multiply(tumbleQ));
      agent.rotationQuat.copyFrom(this.tmpTargetQuat);
    } else {
      const yawOffset = agent.pushYawRad + agent.headingYawRad;
      if (Math.abs(yawOffset) > 1e-4) {
        Quaternion.RotationAxisToRef(this.tmpUp, yawOffset, this.tmpYawQuat);
        this.tmpYawQuat.multiplyToRef(this.tmpTargetQuat, this.tmpTargetQuat);
      }
      if (teleport) {
        agent.rotationQuat.copyFrom(this.tmpTargetQuat);
      } else {
        // Smooth angular slerp so vehicles turn gracefully through hairpins & segment joins.
        const slerpAlpha = 1 - Math.exp(-8.5 * this.currentUpdateDt);
        Quaternion.SlerpToRef(agent.rotationQuat, this.tmpTargetQuat, slerpAlpha, agent.rotationQuat);
      }
    }
  }

  private applyPose(agent: InternalAIAgent, teleport: boolean): void {
    this.tmpQuat.copyFrom(agent.rotationQuat);

    const local = worldToLocal(agent.worldPos, this.originOffset);
    this.tmpPos.set(local.x, local.y, local.z);

    if (agent.physicsBody) {
      // The body carries the mesh along as physics steps.
      if (teleport) placeAnimatedBody(agent.physicsBody, this.tmpPos, this.tmpQuat);
      else driveAnimatedBody(agent.physicsBody, this.tmpPos, this.tmpQuat, this.currentUpdateDt);
    } else if (agent.meshBundle) {
      agent.meshBundle.root.position.copyFrom(this.tmpPos);
      if (!agent.meshBundle.root.rotationQuaternion) {
        agent.meshBundle.root.rotationQuaternion = new Quaternion();
      }
      agent.meshBundle.root.rotationQuaternion.copyFrom(this.tmpQuat);
    }
  }

  private animateVehicleMesh(
    agent: InternalAIAgent,
    dt: number,
    isDarkOrLowVis: boolean,
  ): void {
    const bundle = agent.meshBundle;
    if (!bundle) return;

    const wheelRadius = Math.max(0.25, bundle.wheelRadiusM);
    agent.wheelSpinRad += (agent.speedMs * dt) / wheelRadius;
    for (const wheel of bundle.wheelPivots) {
      wheel.rotation.x = agent.wheelSpinRad;
    }
    for (const steerPivot of bundle.frontSteerPivots) {
      steerPivot.rotation.y = agent.steerAngleRad;
    }

    const flashPulse = Math.floor(this.blinkClockS * 6.0) % 2 === 0;
    const hazardPulse = Math.floor(this.blinkClockS * 2.4) % 2 === 0;

    // Headlights
    const hlOn = isDarkOrLowVis || (agent.flashingHeadlights && flashPulse);
    const hlEmissive = agent.flashingHeadlights && flashPulse ? 2.6 : isDarkOrLowVis ? 1.4 : 0.06;
    for (const mat of bundle.headlightMaterials) {
      mat.emissiveColor.set(hlOn ? hlEmissive : 0.05, hlOn ? hlEmissive * 0.94 : 0.05, hlOn ? hlEmissive * 0.78 : 0.04);
    }

    // Brake lights
    const brakeIntensity = agent.braking ? 2.2 : isDarkOrLowVis ? 0.35 : 0.06;
    for (const mat of bundle.brakeLightMaterials) {
      mat.emissiveColor.set(brakeIntensity, brakeIntensity * 0.08, brakeIntensity * 0.05);
    }

    // Reverse lights
    const revIntensity = agent.reversing ? 2.0 : 0.02;
    for (const mat of bundle.reverseLightMaterials) {
      mat.emissiveColor.set(revIntensity, revIntensity, revIntensity * 0.96);
    }

    // Hazard lights
    const hazOn = agent.hazardLights && hazardPulse;
    const hazIntensity = hazOn ? 2.4 : 0.04;
    for (const mat of bundle.hazardLightMaterials) {
      mat.emissiveColor.set(hazIntensity, hazIntensity * 0.52, 0.02);
    }
  }

  private approachNumber(
    current: number,
    target: number,
    rate: number,
    dt: number,
  ): number {
    const diff = target - current;
    const step = rate * dt;
    if (Math.abs(diff) <= step) return target;
    return current + Math.sign(diff) * step;
  }
}
