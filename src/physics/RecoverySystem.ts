import type { EventBus } from '../engine/EventBus.ts';
import type {
  IRoadGraphQuery,
  RoadSample,
  Vec3,
  VehicleTelemetry,
} from '../schemas/index.ts';
import type { HeavyVehiclePhysics } from './HeavyVehiclePhysics.ts';

export type ImmobilizedReason =
  | 'overturned'
  | 'off_road_cliff'
  | 'engine_destroyed'
  | 'out_of_fuel';

export interface RecoveryStatus {
  responder?: string;
  immobilized: boolean;
  reason: ImmobilizedReason | null;
  overturnedTimerS: number;
  cliffStuckTimerS: number;
  mechanicalStuckTimerS: number;
}

export interface RecoveryActionResult {
  success: boolean;
  mode: 'winch' | 'tow';
  targetPos: Vec3;
  targetSegmentId: string;
  targetSNorm: number;
  deductedCredits: number;
  unpaidDebtCredits: number;
}

export class RecoverySystem {
  private readonly eventBus?: EventBus;
  private immobilized = false;
  private reason: ImmobilizedReason | null = null;
  private overturnedTimerS = 0;
  private cliffStuckTimerS = 0;
  private mechanicalStuckTimerS = 0;

  constructor(eventBus?: EventBus) {
    this.eventBus = eventBus;
  }

  public getStatus(): RecoveryStatus {
    return {
      immobilized: this.immobilized,
      reason: this.reason,
      overturnedTimerS: this.overturnedTimerS,
      cliffStuckTimerS: this.cliffStuckTimerS,
      mechanicalStuckTimerS: this.mechanicalStuckTimerS,
    };
  }

  public resetStatus(): void {
    this.immobilized = false;
    this.reason = null;
    this.overturnedTimerS = 0;
    this.cliffStuckTimerS = 0;
    this.mechanicalStuckTimerS = 0;
  }

  public update(
    dt: number,
    telemetry: VehicleTelemetry,
    worldPos: Vec3,
    roadSample: RoadSample,
    physics?: HeavyVehiclePhysics,
  ): RecoveryStatus {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    const lowSpeed = telemetry.speedKmh < 3.2;

    // 1. Overturned check (roll or pitch > 72 deg)
    const isFlipped = Math.abs(telemetry.rollDeg) > 72 || Math.abs(telemetry.pitchDeg) > 72;
    if (isFlipped && lowSpeed) {
      this.overturnedTimerS += safeDt;
    } else if (!isFlipped) {
      this.overturnedTimerS = Math.max(0, this.overturnedTimerS - safeDt * 2);
    }

    // 2. Cliff fall / off-road drop check (strictly NO auto-reset)
    const verticalDropBelowRoad = roadSample.worldPos.y - worldPos.y;
    const isOffCliff =
      telemetry.cliffEdgeDistM < -3.5 &&
      (verticalDropBelowRoad > 4.5 || lowSpeed);
    if (isOffCliff) {
      this.cliffStuckTimerS += safeDt;
    } else if (telemetry.cliffEdgeDistM >= -1.5) {
      this.cliffStuckTimerS = Math.max(0, this.cliffStuckTimerS - safeDt * 2);
    }

    // 3. Engine destroyed or out of fuel.
    // With outer-only damage the engine can never immobilize the vehicle.
    const engineDead =
      Boolean(physics?.damageSystem.internalDamageOn) &&
      (telemetry.damage.components.engine ?? 1) <= 0.02;
    const outOfFuel = telemetry.fuelPct <= 0.01;
    if ((engineDead || outOfFuel) && telemetry.speedKmh < 1.5) {
      this.mechanicalStuckTimerS += safeDt;
    } else {
      this.mechanicalStuckTimerS = Math.max(0, this.mechanicalStuckTimerS - safeDt * 2);
    }

    let nextReason: ImmobilizedReason | null = null;
    if (this.overturnedTimerS >= 1.4) {
      nextReason = 'overturned';
    } else if (this.cliffStuckTimerS >= 1.8) {
      nextReason = 'off_road_cliff';
    } else if (this.mechanicalStuckTimerS >= 1.0) {
      nextReason = engineDead ? 'engine_destroyed' : 'out_of_fuel';
    }

    if (nextReason && !this.immobilized) {
      this.immobilized = true;
      this.reason = nextReason;
      physics?.setImmobilized(true);
      this.eventBus?.emit('vehicle:immobilized', {
        reason: nextReason,
        worldPos: { ...worldPos },
      });
    } else if (nextReason) {
      this.reason = nextReason;
    }

    return this.getStatus();
  }

  public winchToNearestRoad(
    physics: HeavyVehiclePhysics,
    roadQuery: IRoadGraphQuery,
    originOffset: Vec3,
    availableCredits: number,
    winchFee: number,
  ): RecoveryActionResult {
    const curWorld = physics.getWorldPosition(originOffset);
    const closest = roadQuery.findClosestSample(
      curWorld,
      physics.lastRoadSample?.segmentId,
    );

    // Preserve damage & fuel persistently; only upright and reposition onto road
    physics.placeAlongRoadSample(closest, originOffset, 0);
    physics.park();
    this.resetStatus();

    const safeAvail = Math.max(0, availableCredits);
    const fee = Math.max(0, winchFee);
    const deductedCredits = Math.min(safeAvail, fee);
    const unpaidDebtCredits = Math.max(0, fee - deductedCredits);

    return {
      success: true,
      mode: 'winch',
      targetPos: { ...closest.worldPos },
      targetSegmentId: closest.segmentId,
      targetSNorm: closest.sNorm,
      deductedCredits,
      unpaidDebtCredits,
    };
  }

  public towToGarage(
    physics: HeavyVehiclePhysics,
    roadQuery: IRoadGraphQuery,
    originOffset: Vec3,
    availableCredits: number,
    towFee: number,
    garageNodeId = 'node-baltal-depot',
  ): RecoveryActionResult {
    const connected = roadQuery.getConnectedSegments(garageNodeId);
    const graph = roadQuery.getGraph();
    const targetSeg = connected[0] ?? graph.segments[0];
    const sNorm = targetSeg.toNodeId === garageNodeId ? 0.98 : 0.02;
    const sample = roadQuery.sampleSegment(targetSeg.id, sNorm);

    // Preserve damage & fuel persistently until repaired/refueled in Garage
    physics.placeAlongRoadSample(sample, originOffset, 0);
    physics.park();
    this.resetStatus();

    const safeAvail = Math.max(0, availableCredits);
    const fee = Math.max(0, towFee);
    const deductedCredits = Math.min(safeAvail, fee);
    const unpaidDebtCredits = Math.max(0, fee - deductedCredits);

    return {
      success: true,
      mode: 'tow',
      targetPos: { ...sample.worldPos },
      targetSegmentId: sample.segmentId,
      targetSNorm: sample.sNorm,
      deductedCredits,
      unpaidDebtCredits,
    };
  }
}
