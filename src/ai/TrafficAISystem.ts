import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsMotionType, PhysicsPrestepType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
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
  PassingBayNegotiator,
  sharedBaySlot,
  computeBayLateralOffset,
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
}

export interface TrafficAISystemOptions {
  scene: Scene | null;
  roadGraph: IRoadGraphQuery;
  eventBus?: EventBus;
  config?: AIConfigSpec;
  rockfallPlanner?: RockfallReactionPlanner;
  negotiator?: PassingBayNegotiator;
  agentCount?: number;
  initialOriginOffset?: Vec3;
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
  routeIndex: number;
  startNodeId: string;
  lastEmittedState: string;
  lastClosestSample: RoadSample;
}

const DEFAULT_AI_CONFIG = aiConfigJson as AIConfigSpec;

export class TrafficAISystem implements IAICollisionProbe {
  private readonly scene: Scene | null;
  private readonly roadGraph: IRoadGraphQuery;
  private readonly eventBus?: EventBus;
  private readonly config: AIConfigSpec;
  private readonly meshFactory: AIMeshFactory | null;
  private readonly negotiator: PassingBayNegotiator;
  private readonly rockfallPlanner: RockfallReactionPlanner;
  private readonly agents: InternalAIAgent[] = [];
  private readonly segmentById = new Map<string, RoadSegment>();

  private originOffset: Vec3;
  private blinkClockS = 0;
  private unsubscribeRebase: (() => void) | null = null;
  private disposed = false;

  // Reusable scratch math objects (zero hot-loop GC)
  private readonly tmpRight = new Vector3();
  private readonly tmpUp = new Vector3();
  private readonly tmpForward = new Vector3();
  private readonly tmpBasis = new Matrix();
  private readonly tmpPos = new Vector3();
  private readonly tmpQuat = new Quaternion();

  constructor(options: TrafficAISystemOptions) {
    this.scene = options.scene;
    this.roadGraph = options.roadGraph;
    this.eventBus = options.eventBus;
    this.config = options.config ?? DEFAULT_AI_CONFIG;
    this.originOffset = options.initialOriginOffset
      ? { ...options.initialOriginOffset }
      : { x: 0, y: 0, z: 0 };

    this.meshFactory = this.scene ? new AIMeshFactory(this.scene) : null;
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
      6,
      Math.min(12, options.agentCount ?? this.config.maxActiveTrafficAgents),
    );
    this.spawnInitialFleet(desiredCount);
  }

  public setOriginOffset(newOriginOffset: Vec3): void {
    this.originOffset = { ...newOriginOffset };
    for (const agent of this.agents) {
      this.syncVisualAndPhysics(agent, true);
    }
  }

  public update(
    dt: number,
    player: PlayerTrafficContext,
    weather: WeatherState,
    rockfalls: readonly RockfallRuntimeState[],
  ): void {
    if (this.disposed) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    if (safeDt <= 0) return;

    this.blinkClockS += safeDt;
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
      (playerSample.isPassingBay && Math.abs(playerLateralOffsetM) >= 1.6);

    const weatherSpeedMult = this.computeWeatherSpeedMultiplier(weather);
    const isDarkOrLowVis =
      weather.timeOfDayHours < 6.5 ||
      weather.timeOfDayHours >= 18.5 ||
      weather.visibilityM < 250;

    for (const agent of this.agents) {
      const seg = this.segmentById.get(agent.segmentId);
      if (!seg) continue;

      const sample = this.roadGraph.sampleSegment(agent.segmentId, agent.sNorm);
      agent.lastClosestSample = sample;
      agent.worldPos = { ...sample.worldPos };
      agent.maxCruiseMs = (agent.template.maxCruiseKmh / 3.6) * weatherSpeedMult;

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

      // A shared turnout is a low-speed parking manoeuvre. Keep normal
      // platoon spacing everywhere else, including undersized turnouts.
      // A stopped follower can block a reversing leader before the follower
      // itself detects the oncoming vehicle. Join only if both fit.
      if (!rockfallDecision.handled && agent.state === 'cruising' && !agent.targetBayId) {
        const leader = sameDirPeers.find(p => p.gapAheadM > 0 && p.gapAheadM < 30 &&
          p.agent.state === 'reversing_to_bay')?.agent;
        const turnout = leader && seg.passingBays.find(b => b.id === leader.targetBayId);
        if (turnout && sharedBaySlot(turnout, agent, this.agents) !== null) {
          const distance = signedSegmentDistanceM(seg.lengthM, agent.sNorm, turnout.sNorm, agent.direction);
          // A follower already on the standing area may need to back
          // farther than the midpoint to leave room for the queue.
          if (distance <= turnout.lengthM * 0.3 && distance >= -turnout.lengthM) {
            agent.targetBayId = turnout.id;
            agent.targetBaySNorm = turnout.sNorm;
            agent.targetBaySegmentId = seg.id;
            agent.targetBayWidthM = turnout.bayWidthM;
            agent.targetBaySide = turnout.side;
            agent.state = 'reversing_to_bay';
          }
        }
      }
      const bay = !rockfallDecision.handled && agent.targetBayId &&
        (agent.state === 'reversing_to_bay' || agent.state === 'waiting_in_bay')
        ? seg.passingBays.find(b => b.id === agent.targetBayId) : undefined;
      const slot = bay ? sharedBaySlot(bay, agent, this.agents) : null;
      if (bay && slot !== null) {
        agent.targetBaySNorm = bay.sNorm + slot / seg.lengthM;
        const remaining = (agent.sNorm - agent.targetBaySNorm) * seg.lengthM * agent.direction;
        if (remaining > 0.25) {
          reversing = true;
          agent.state = 'reversing_to_bay';
          targetSpeedMs = Math.min(3.8, remaining * 1.2);
          braking = true;
          hazardLights = true;
        } else {
          agent.state = 'waiting_in_bay';
          reversing = false;
          targetSpeedMs = 0;
          braking = true;
        }
        if (sample.activeBayId === bay.id) {
          targetLat = computeBayLateralOffset(sample, bay.side, bay.bayWidthM, agent.widthM);
        }
      }

      // 3. Apply >= 18 m AI-vs-AI platoon spacing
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

      // Prevent reversing AI from backing into another vehicle behind it
      if (reversing) {
        const behindPeer = sameDirPeers.find(
          (p) =>
            p.gapAheadM < 0 &&
            Math.abs(p.gapAheadM) < (agent.lengthM + p.agent.lengthM) * 0.5 +
              (slot !== null && p.agent.targetBayId === agent.targetBayId
                ? 0.8 + agent.speedMs ** 2 / (2 * 9.5) : 8),
        );
        if (behindPeer) {
          targetSpeedMs = 0;
          braking = true;
        }
      }

      // Same-heading traffic follows the player instead of negotiating
      // an oncoming pass. Keep bumper clearance even when backing up.
      if (player.segmentId === agent.segmentId && player.direction === agent.direction &&
          !playerInPassingBay) {
        const gap = signedSegmentDistanceM(seg.lengthM, agent.sNorm, player.sNorm, agent.direction);
        const clearance = Math.abs(gap) - (agent.lengthM + (player.lengthM ?? 8.2)) / 2;
        if (reversing ? gap < 0 : gap > 0) {
          const buffer = reversing ? 3 : this.config.platoonFollowDistanceM;
          const safeSpeed = Math.max(0, (clearance - buffer) / 1.5);
          if (targetSpeedMs > safeSpeed) {
            targetSpeedMs = safeSpeed;
            braking = true;
          }
        }
      }

      // Update scalar kinematics smoothly
      const signedTargetSpeed = reversing ? -Math.abs(targetSpeedMs) : Math.max(0, targetSpeedMs);
      const accelRate = braking ? 9.5 : 4.2;
      agent.speedMs = this.approachNumber(agent.speedMs, signedTargetSpeed, accelRate, safeDt);
      agent.reversing = agent.speedMs < -0.15;
      agent.braking = braking || (Math.abs(signedTargetSpeed) < Math.abs(agent.speedMs) - 0.5);
      agent.hazardLights = hazardLights;
      agent.flashingHeadlights = flashingHeadlights;
      agent.hornActive = hornActive;
      agent.targetLateralOffsetM = targetLat;

      // Smooth lateral steering into/out of passing bays
      const latDiff = agent.targetLateralOffsetM - agent.lateralOffsetM;
      const latStep = Math.min(Math.abs(latDiff), 2.4 * safeDt);
      agent.lateralOffsetM += Math.sign(latDiff) * latStep;
      agent.steerAngleRad = Math.max(-0.42, Math.min(0.42, latDiff * 0.32));

      // Advance along spline (positive = travel direction, negative = smooth spline reversing)
      const deltaMeters = agent.speedMs * safeDt;
      this.advanceAgentAlongRoute(agent, deltaMeters);

      // Update world pose, mesh, lights, and Havok ANIMATED body
      const updatedSample = this.roadGraph.sampleSegment(agent.segmentId, agent.sNorm);
      agent.lastClosestSample = updatedSample;
      this.syncVisualAndPhysics(agent, false);
      this.animateVehicleMesh(agent, safeDt, isDarkOrLowVis);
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
      forward: { ...a.forward },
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

    const templates = this.config.fleetTemplates;
    if (templates.length === 0) return;

    // Distribute vehicles deterministically across both directions and multiple segments
    for (let i = 0; i < desiredCount; i++) {
      const template = templates[i % templates.length];
      const isReverse = i % 2 === 0;
      const baseRoute = isReverse ? [...reverseRoute] : [...forwardRoute];
      const startNodeId = isReverse ? lastNodeId : firstNodeId;
      const targetNodeId = isReverse ? firstNodeId : lastNodeId;

      const routeIdx = Math.min(
        baseRoute.length - 1,
        Math.floor((i / desiredCount) * baseRoute.length),
      );
      const segId = baseRoute[routeIdx];
      const seg = this.segmentById.get(segId) ?? graph.segments[0];
      const direction = this.computeDirectionOnSegment(seg, baseRoute, routeIdx, targetNodeId);

      // Avoid spawning right on top of Baltal Depot start pad (sNorm < 0.12 on seg-main-01)
      let sNorm = 0.28 + ((i * 0.19) % 0.56);
      if (seg.id === 'seg-main-01' && sNorm < 0.25) {
        sNorm = 0.42;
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
          physicsBody.disablePreStep = false;
          physicsBody.setPrestepType(PhysicsPrestepType.ACTION);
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
        hasAlternateRoute: true,
        recoveryRequestedForZoneId: null,
        blockedWaitS: 0,
        blockedTargetSNorm: null,
        reversingToUpstreamForBypass: false,
        bypassRoute: null,
        lastEmittedState: 'cruising',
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
        agent.routeIndex = nextIdx;
        agent.segmentId = nextSeg.id;
        agent.direction = nextSeg.fromNodeId === reachedNodeId ? 1 : -1;
        agent.sNorm = agent.direction === 1 ? 0 : 1;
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
      if (other.id === agent.id) continue;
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

    // 1. Check player if on same segment or adjacent within conflict window
    if (player.segmentId === agent.segmentId) {
      const dist = signedSegmentDistanceM(
        seg.lengthM,
        agent.sNorm,
        player.sNorm,
        agent.direction,
      );
      if (player.direction !== agent.direction &&
          dist >= -(agent.lengthM + (player.lengthM ?? 8.2)) * 0.5 - 3 && dist <= this.config.conflictDetectionDistanceM + 15) {
        bestDistM = dist;
        bestTarget = {
          id: 'player',
          isPlayer: true,
          segmentId: player.segmentId,
          sNorm: player.sNorm,
          direction: player.direction ?? (agent.direction === 1 ? -1 : 1),
          speedMs: player.speedMs,
          lateralOffsetM: playerLateralOffsetM,
          inPassingBay: playerInPassingBay,
          lengthM: player.lengthM ?? 8.2,
        };
      }
    } else {
      // Cross-junction lookahead if player is just across the node ahead of agent
      const distToNodeM =
        agent.direction === 1
          ? (1 - agent.sNorm) * seg.lengthM
          : agent.sNorm * seg.lengthM;
      const playerSeg = this.segmentById.get(player.segmentId);
      const aheadNodeId = agent.direction === 1 ? seg.toNodeId : seg.fromNodeId;
      if (
        playerSeg &&
        (player.direction === undefined ||
          (player.direction === 1 ? playerSeg.toNodeId : playerSeg.fromNodeId) === aheadNodeId) &&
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
            direction: player.direction ?? (agent.direction === 1 ? -1 : 1),
            speedMs: player.speedMs,
            lateralOffsetM: playerLateralOffsetM,
            inPassingBay: playerInPassingBay,
            lengthM: player.lengthM ?? 8.2,
          };
        }
      }
    }

    // 2. Check oncoming AI vehicles on the same segment
    for (const other of this.agents) {
      if (other.id === agent.id) continue;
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
            other.lastClosestSample.isPassingBay &&
            Math.abs(other.lateralOffsetM) >= 1.6,
          isYieldingOrReversing:
            other.state === 'yielding_to_bay' ||
            other.state === 'reversing_to_bay' ||
            other.state === 'waiting_in_bay',
          lengthM: other.lengthM,
        };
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

  private syncVisualAndPhysics(agent: InternalAIAgent, teleport: boolean): void {
    const sample = agent.lastClosestSample;
    const worldX = sample.worldPos.x + sample.right.x * agent.lateralOffsetM;
    const worldY = sample.worldPos.y + sample.right.y * agent.lateralOffsetM;
    const worldZ = sample.worldPos.z + sample.right.z * agent.lateralOffsetM;

    agent.worldPos = { x: worldX, y: worldY, z: worldZ };
    agent.forward = {
      x: sample.tangent.x * agent.direction,
      y: sample.tangent.y * agent.direction,
      z: sample.tangent.z * agent.direction,
    };

    // Orthonormal basis in Babylon left-handed space (+X right, +Y up, +Z forward)
    this.tmpForward.set(agent.forward.x, agent.forward.y, agent.forward.z).normalize();
    this.tmpUp.set(sample.normal.x, sample.normal.y, sample.normal.z).normalize();
    Vector3.CrossToRef(this.tmpUp, this.tmpForward, this.tmpRight);
    if (this.tmpRight.lengthSquared() < 1e-6) {
      this.tmpRight.set(1, 0, 0);
    } else {
      this.tmpRight.normalize();
    }
    Vector3.CrossToRef(this.tmpForward, this.tmpRight, this.tmpUp);
    this.tmpUp.normalize();

    Matrix.FromXYZAxesToRef(this.tmpRight, this.tmpUp, this.tmpForward, this.tmpBasis);
    Quaternion.FromRotationMatrixToRef(this.tmpBasis, this.tmpQuat);
    agent.rotationQuat.copyFrom(this.tmpQuat);

    const local = worldToLocal(agent.worldPos, this.originOffset);
    this.tmpPos.set(local.x, local.y, local.z);

    if (agent.meshBundle) {
      agent.meshBundle.root.position.copyFrom(this.tmpPos);
      if (!agent.meshBundle.root.rotationQuaternion) {
        agent.meshBundle.root.rotationQuaternion = new Quaternion();
      }
      agent.meshBundle.root.rotationQuaternion.copyFrom(this.tmpQuat);
    }

    if (agent.physicsBody) {
      if (teleport) {
        agent.physicsBody.setPrestepType(PhysicsPrestepType.TELEPORT);
        agent.physicsBody.disablePreStep = false;
      } else {
        agent.physicsBody.setPrestepType(PhysicsPrestepType.ACTION);
        agent.physicsBody.disablePreStep = false;
        agent.physicsBody.setTargetTransform(this.tmpPos, this.tmpQuat);
      }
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
