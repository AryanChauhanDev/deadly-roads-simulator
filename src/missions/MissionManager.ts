import type { EventBus } from '../engine/EventBus.ts';
import missionsJson from '../schemas/data/missions.json' with { type: 'json' };
import {
  computeMissionRating,
  createIdleMissionRuntimeState,
  vec3Distance,
  type IRoadGraphQuery,
  type MissionCatalogSpec,
  type MissionRating,
  type MissionRuntimeState,
  type MissionSpec,
  type PanicLevel,
  type RoadNode,
  type Vec3,
  type VehicleSpec,
  type VehicleTelemetry,
} from '../schemas/index.ts';

export const MISSIONS_CATALOG: MissionSpec[] = (missionsJson as MissionCatalogSpec).missions;

export function getMissionById(id: string): MissionSpec {
  const found = MISSIONS_CATALOG.find((m) => m.id === id);
  if (!found) {
    throw new Error(`Unknown mission id: ${id}`);
  }
  return found;
}

const DEFAULT_FALLBACK_MISSION: MissionSpec =
  MISSIONS_CATALOG.find((m) => m.type === 'free_roam') ?? MISSIONS_CATALOG[0];

const CARGO_FINISH_RADIUS_M = 28;
const CARGO_FINISH_MAX_SPEED_KMH = 8;
const PASSENGER_STOP_RADIUS_M = 24;
const PASSENGER_STOP_MAX_SPEED_KMH = 0.5;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function computeEarnedCredits(baseReward: number, rating: MissionRating): number {
  if (baseReward <= 0) return 0;
  switch (rating) {
    case 'S':
      return Math.round(baseReward * 1.25);
    case 'A':
      return Math.round(baseReward * 1.0);
    case 'B':
      return Math.round(baseReward * 0.8);
    case 'C':
      return Math.round(baseReward * 0.6);
  }
}

function computeImpactLossPct(collisionImpulse: number): number {
  if (collisionImpulse <= 0) return 0;
  const baseLoss =
    collisionImpulse >= 100
      ? clamp(collisionImpulse / 2200, 1.0, 26)
      : clamp(collisionImpulse * 0.25, 0.5, 18);
  return baseLoss;
}

/**
 * Manages active mission lifecycle for Heavy Cargo Hauls, Scheduled Passenger Coach runs,
 * and Himalayan Free Roam, evaluating cargo integrity, passenger comfort/panic, stop progress,
 * and final mission rating & credit rewards.
 */
export class MissionManager {
  private readonly roadGraph: IRoadGraphQuery;
  private readonly nodeById = new Map<string, RoadNode>();
  private readonly eventBus?: EventBus;

  private activeSpec: MissionSpec = DEFAULT_FALLBACK_MISSION;
  private state: MissionRuntimeState = createIdleMissionRuntimeState();
  private targetPassengerCapacity = 0;
  private prevSpeedKmh = 0;
  private hasPrevTelemetry = false;
  private collisionCooldownS = 0;
  private contactPeakLoss = 0;
  private emitTimerS = 0;

  constructor(roadGraph: IRoadGraphQuery, eventBus?: EventBus) {
    this.roadGraph = roadGraph;
    this.eventBus = eventBus;
    for (const node of roadGraph.getGraph().nodes) {
      this.nodeById.set(node.id, node);
    }
  }

  public startMission(missionId: string, vehicleSpec: VehicleSpec): MissionRuntimeState {
    const spec = getMissionById(missionId);
    this.activeSpec = spec;
    this.targetPassengerCapacity =
      spec.type === 'passenger'
        ? Math.min(
            spec.passengerCount,
            vehicleSpec.passengerCapacity > 0
              ? vehicleSpec.passengerCapacity
              : spec.passengerCount,
          )
        : 0;

    this.prevSpeedKmh = 0;
    this.hasPrevTelemetry = false;
    this.collisionCooldownS = 0;
    this.emitTimerS = 0;

    const initialStopIdx =
      spec.type === 'cargo' && spec.stopNodeIds.length > 1 ? 1 : 0;

    this.state = {
      missionId: spec.id,
      type: spec.type,
      status: 'active',
      currentStopIdx: initialStopIdx,
      stopsCompleted: 0,
      aboardPassengers: 0,
      riders: [],
      cargoIntegrityPct: 100,
      passengerComfortPct: 100,
      panicLevel: 'calm',
      elapsedS: 0,
      collisions: 0,
      recoveriesUsed: 0,
      earnedCredits: 0,
      rating: 'S',
      failureReason: null,
    };

    this.emitUpdate();
    return this.getState();
  }

  public restoreMission(snapshot: MissionRuntimeState | null): void {
    this.prevSpeedKmh = 0;
    this.hasPrevTelemetry = false;
    this.collisionCooldownS = 0;
    this.emitTimerS = 0;

    if (!snapshot || !snapshot.missionId) {
      this.activeSpec = DEFAULT_FALLBACK_MISSION;
      this.state = createIdleMissionRuntimeState();
      return;
    }

    const found = MISSIONS_CATALOG.find((m) => m.id === snapshot.missionId);
    this.activeSpec = found ?? DEFAULT_FALLBACK_MISSION;
    this.targetPassengerCapacity =
      this.activeSpec.type === 'passenger' ? this.activeSpec.passengerCount : 0;
    this.state = { ...snapshot };
    this.emitUpdate();
  }

  public evacuate(): void {
    if (!this.state.aboardPassengers) return;
    this.state.evacuated = this.state.aboardPassengers;
    this.state.riders = [];
    this.state.aboardPassengers = 0;
    // Rescue completes the passenger transfer. The driver can recover
    // the empty bus and finish the route without a second boarding cycle.
    this.state.currentStopIdx = Math.max(0, this.activeSpec.stopNodeIds.length - 1);
    this.state.boardingSeconds = 0;
    this.emitUpdate();
  }

  public takeReward(): number {
    if (this.state.rewardPaid) return 0;
    const credits = this.state.earnedCredits;
    this.state.rewardPaid = true;
    return credits;
  }

  public recordRecovery(): void {
    if (this.state.status !== 'active') return;
    this.state.recoveriesUsed += 1;
    this.updateLiveRating();
    this.emitUpdate();
  }

  public getActiveSpec(): MissionSpec {
    return this.activeSpec;
  }

  public getState(): MissionRuntimeState {
    return { ...this.state };
  }

  public getDistanceToNextStopM(playerWorldPos: Vec3): number {
    const nodeId = this.getNextStopNodeId();
    if (!nodeId) return 0;
    const node = this.getNode(nodeId);
    if (!node) return 0;
    return vec3Distance(playerWorldPos, node.position);
  }

  public getNextStopName(): string {
    const nodeId = this.getNextStopNodeId();
    if (!nodeId) return this.activeSpec.title;
    return this.getNode(nodeId)?.name ?? nodeId;
  }

  public update(
    dtS: number,
    playerWorldPos: Vec3,
    telemetry: VehicleTelemetry,
    collisionImpulse: number,
  ): MissionRuntimeState {
    if (this.state.status !== 'active') {
      return this.getState();
    }

    const safeDt = Number.isFinite(dtS) ? clamp(dtS, 0, 0.25) : 0;
    this.state.elapsedS += safeDt;

    // Quiet solver steps count toward the contact window. Charge only
    // increases in peak severity so a light scrape cannot mask a hard hit.
    this.collisionCooldownS = Math.max(0, this.collisionCooldownS - safeDt);
    if (this.collisionCooldownS <= 1e-8) {
      this.collisionCooldownS = 0;
      this.contactPeakLoss = 0;
    }
    const previousPeak = this.contactPeakLoss;
    if (collisionImpulse >= 1) this.contactPeakLoss = Math.max(previousPeak, computeImpactLossPct(collisionImpulse));

    let stateChanged = false;
    const prevPanic = this.state.panicLevel;
    const prevRating = this.state.rating;

    if (collisionImpulse >= 1 && this.collisionCooldownS <= 0) {
      this.state.collisions += 1;
      this.collisionCooldownS = 0.25;
      stateChanged = true;
    }

    const speedDeltaPerS =
      this.hasPrevTelemetry && safeDt > 1e-4
        ? (this.prevSpeedKmh - telemetry.speedKmh) / safeDt
        : 0;
    const absJoltPerS = Math.abs(speedDeltaPerS);
    this.prevSpeedKmh = telemetry.speedKmh;
    this.hasPrevTelemetry = true;

    if (this.state.type === 'cargo') {
      stateChanged =
        this.updateCargoMission(
          safeDt,
          playerWorldPos,
          telemetry,
          this.contactPeakLoss - previousPeak,
          absJoltPerS,
        ) || stateChanged;
    } else if (this.state.type === 'passenger') {
      stateChanged =
        this.updatePassengerMission(
          safeDt,
          playerWorldPos,
          telemetry,
          this.contactPeakLoss - previousPeak,
          speedDeltaPerS,
        ) || stateChanged;
    }

    this.updateLiveRating();
    if (this.state.panicLevel !== prevPanic || this.state.rating !== prevRating) {
      stateChanged = true;
    }

    this.emitTimerS += safeDt;
    if (stateChanged || this.emitTimerS >= 0.5) {
      this.emitUpdate();
    }

    return this.getState();
  }

  private updateCargoMission(
    dtS: number,
    playerWorldPos: Vec3,
    telemetry: VehicleTelemetry,
    impactLossPct: number,
    absJoltPerS: number,
  ): boolean {
    const fragility = clamp(this.activeSpec.cargoFragility, 0, 1);
    const weightFactor = 0.45 + fragility;

    if (impactLossPct > 0) {
      const loss = impactLossPct * weightFactor;
      this.state.cargoIntegrityPct = clamp(this.state.cargoIntegrityPct - loss, 0, 100);
    }

    // Severe longitudinal jolts, steep pitch/roll, or rough off-road drops chip cargo integrity
    let joltRatePerS = 0;
    if (absJoltPerS > 28) {
      joltRatePerS += (absJoltPerS - 28) * 0.14;
    }
    if (Math.abs(telemetry.rollDeg) > 18) {
      joltRatePerS += (Math.abs(telemetry.rollDeg) - 18) * 0.35;
    }
    if (Math.abs(telemetry.pitchDeg) > 20) {
      joltRatePerS += (Math.abs(telemetry.pitchDeg) - 20) * 0.3;
    }
    if (joltRatePerS > 0 && dtS > 0) {
      this.state.cargoIntegrityPct = clamp(
        this.state.cargoIntegrityPct - joltRatePerS * dtS * weightFactor,
        0,
        100,
      );
    }

    const destNode = this.getNode(this.activeSpec.destinationNodeId);
    if (destNode) {
      const dist = vec3Distance(playerWorldPos, destNode.position);
      if (
        dist <= CARGO_FINISH_RADIUS_M &&
        Math.abs(telemetry.speedKmh) < CARGO_FINISH_MAX_SPEED_KMH
      ) {
        this.completeMission(this.state.cargoIntegrityPct);
        return true;
      }
    }

    return false;
  }

  private updatePassengerMission(
    dtS: number,
    playerWorldPos: Vec3,
    telemetry: VehicleTelemetry,
    impactLossPct: number,
    decelKmhPerS: number,
  ): boolean {
    let stressApplied = false;

    if (impactLossPct > 0) {
      const impactLoss = impactLossPct * 1.1;
      this.state.passengerComfortPct = clamp(
        this.state.passengerComfortPct - impactLoss,
        0,
        100,
      );
      stressApplied = true;
    }

    let stressRatePerS = 0;

    // Harsh braking / sudden deceleration
    if (
      (telemetry.brake > 0.72 && Math.abs(telemetry.speedKmh) > 12) ||
      decelKmhPerS > 22
    ) {
      stressRatePerS += Math.max(6, (decelKmhPerS - 18) * 0.45);
      stressApplied = true;
    }

    // Sharp roll or pitch tilt on mountain hairpins
    if (Math.abs(telemetry.rollDeg) > 14) {
      stressRatePerS += (Math.abs(telemetry.rollDeg) - 14) * 0.75;
      stressApplied = true;
    }
    if (Math.abs(telemetry.pitchDeg) > 18) {
      stressRatePerS += (Math.abs(telemetry.pitchDeg) - 18) * 0.65;
      stressApplied = true;
    }

    // Cliff-edge proximity frightens passengers
    if (telemetry.cliffEdgeDistM < 0.75 && Math.abs(telemetry.speedKmh) > 2) {
      const edgeDanger = 0.75 - Math.max(0, telemetry.cliffEdgeDistM);
      stressRatePerS += Math.max(3.5, edgeDanger * 15);
      stressApplied = true;
    }

    if (stressRatePerS > 0 && dtS > 0) {
      this.state.passengerComfortPct = clamp(
        this.state.passengerComfortPct - stressRatePerS * dtS,
        0,
        100,
      );
    } else if (!stressApplied && !telemetry.immobilized && dtS > 0) {
      // Gentle comfort recovery during calm, controlled driving
      this.state.passengerComfortPct = clamp(
        this.state.passengerComfortPct + 0.8 * dtS,
        0,
        100,
      );
    }

    this.state.panicLevel = this.evaluatePanicLevel(telemetry);

    // Sequential stop progression
    const stops =
      this.activeSpec.stopNodeIds.length > 0
        ? this.activeSpec.stopNodeIds
        : [this.activeSpec.destinationNodeId];

    if (this.state.currentStopIdx < stops.length) {
      const targetNodeId = stops[this.state.currentStopIdx];
      const stopNode = this.getNode(targetNodeId);
      if (stopNode) {
        const dist = vec3Distance(playerWorldPos, stopNode.position);
        const stopped = Math.abs(telemetry.speedKmh) < PASSENGER_STOP_MAX_SPEED_KMH;
        if (dist <= PASSENGER_STOP_RADIUS_M && stopped && telemetry.doorsOpen) {
          const idx = this.state.currentStopIdx;
          const final = idx === stops.length - 1;
          const riders = this.state.riders ?? Array.from({length: this.state.aboardPassengers},
            (_,seat) => ({ticket: 'legacy-' + seat, seat, destination: stops[stops.length-1], luggageKg: 0}));
          this.state.boardingSeconds = (this.state.boardingSeconds ?? 0) + dtS;
          if (this.state.boardingSeconds < 0.75) return false;
          this.state.boardingSeconds -= 0.75;
          const leaving = riders.find(r => final || r.destination === targetNodeId);
          if (leaving) {
            this.state.riders = riders.filter(r => r !== leaving);
          } else if (!final && riders.length < this.targetPassengerCapacity) {
            let seat = 0;
            while (riders.some(r => r.seat === seat)) seat++;
            const destination = stops[idx + 1 + seat % (stops.length - idx - 1)];
            const ticket = {ticket: targetNodeId + '-' + seat, seat, destination, luggageKg: 3 + seat % 12};
            this.state.riders = [...riders, ticket];
          } else this.state.riders = riders;
          this.state.aboardPassengers = this.state.riders.length;
          if (final ? this.state.aboardPassengers > 0 : this.state.aboardPassengers < this.targetPassengerCapacity) return true;
          this.state.stopsCompleted += 1;
          this.state.boardingSeconds = 0;
          if (final) {
            this.completeMission(this.state.passengerComfortPct);
            return true;
          }
          this.state.currentStopIdx += 1;
          return true;
        }
      }
    }

    return false;
  }

  private evaluatePanicLevel(telemetry: VehicleTelemetry): PanicLevel {
    const comfort = this.state.passengerComfortPct;
    if (
      comfort < 45 ||
      (telemetry.cliffEdgeDistM < 0.4 && Math.abs(telemetry.speedKmh) > 8) ||
      Math.abs(telemetry.rollDeg) > 22
    ) {
      return 'terrified';
    }
    if (
      comfort < 78 ||
      telemetry.cliffEdgeDistM < 0.75 ||
      Math.abs(telemetry.rollDeg) > 14 ||
      Math.abs(telemetry.pitchDeg) > 18
    ) {
      return 'nervous';
    }
    return 'calm';
  }

  private completeMission(qualityPct: number): void {
    const rating = computeMissionRating(
      this.state.elapsedS,
      this.activeSpec.parTimeS,
      qualityPct,
      this.state.recoveriesUsed,
      this.state.collisions,
    );
    this.state.status = 'completed';
    this.state.rating = rating;
    const lostLoad = (this.state.type === 'cargo' && this.state.cargoIntegrityPct <= 0)
      || (this.state.evacuated ?? 0) > 0;
    this.state.earnedCredits = lostLoad ? 0 : computeEarnedCredits(
      this.activeSpec.rewardCredits,
      rating,
    );
    if (this.state.type === 'cargo') {
      this.state.stopsCompleted = Math.max(
        this.state.stopsCompleted,
        this.activeSpec.stopNodeIds.length || 1,
      );
    }
  }

  private updateLiveRating(): void {
    if (this.state.status !== 'active') return;
    const qualityPct =
      this.state.type === 'cargo'
        ? this.state.cargoIntegrityPct
        : this.state.type === 'passenger'
          ? this.state.passengerComfortPct
          : 100;
    this.state.rating = computeMissionRating(
      this.state.elapsedS,
      this.activeSpec.parTimeS,
      qualityPct,
      this.state.recoveriesUsed,
      this.state.collisions,
    );
  }

  private getNode(nodeId: string): RoadNode | undefined {
    const cached = this.nodeById.get(nodeId);
    if (cached) return cached;
    const found = this.roadGraph.getGraph().nodes.find((n) => n.id === nodeId);
    if (found) {
      this.nodeById.set(nodeId, found);
    }
    return found;
  }

  private getNextStopNodeId(): string | null {
    if (this.state.type === 'passenger' && this.activeSpec.stopNodeIds.length > 0) {
      const idx = clamp(
        this.state.currentStopIdx,
        0,
        this.activeSpec.stopNodeIds.length - 1,
      );
      return this.activeSpec.stopNodeIds[idx];
    }
    return this.activeSpec.destinationNodeId || null;
  }

  private emitUpdate(): void {
    this.emitTimerS = 0;
    this.eventBus?.emit('mission:updated', this.getState());
  }
}
