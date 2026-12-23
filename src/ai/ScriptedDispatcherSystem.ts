import type { EventBus } from '../engine/EventBus.ts';
import {
  vec3Distance,
  type AIAgentSnapshot,
  type AlertSeverity,
  type AlertSpeaker,
  type DispatcherAlert,
  type IRoadGraphQuery,
  type RoadSegment,
  type RockfallRuntimeState,
  type RockfallZoneSpec,
  type Vec3,
  type VehicleTelemetry,
  type WeatherId,
  type WeatherState,
} from '../schemas/index.ts';

export interface DispatcherInput {
  dt: number;
  playerPose: {
    worldPos: Vec3;
    segmentId: string;
    sNorm: number;
  };
  vehicleTelemetry: Pick<
    VehicleTelemetry,
    'speedKmh' | 'cliffEdgeDistM' | 'brakeHeatPct' | 'airPressurePsi' | 'immobilized'
  >;
  weather: WeatherState;
  aiVehicles: readonly AIAgentSnapshot[];
  rockfalls: readonly RockfallRuntimeState[];
}

export class ScriptedDispatcherSystem {
  private readonly roadGraph: IRoadGraphQuery;
  private readonly eventBus: EventBus;
  private readonly segmentById = new Map<string, RoadSegment>();
  private readonly zoneById = new Map<string, RockfallZoneSpec>();
  private readonly lastTriggerTimeByKey = new Map<string, number>();
  private readonly recentAlerts: DispatcherAlert[] = [];

  private simTimeS = 0;
  private alertSeq = 1;
  private lastWeatherId: WeatherId | null = null;
  private readonly maxRecentAlerts = 25;

  constructor(
    roadGraph: IRoadGraphQuery,
    eventBus: EventBus,
    rockfallZones: readonly RockfallZoneSpec[] = [],
  ) {
    this.roadGraph = roadGraph;
    this.eventBus = eventBus;

    for (const seg of this.roadGraph.getGraph().segments) {
      this.segmentById.set(seg.id, seg);
    }
    for (const z of rockfallZones) {
      this.zoneById.set(z.id, z);
    }
  }

  public evaluate(input: DispatcherInput): DispatcherAlert[] {
    const safeDt = Math.max(0, input.dt);
    this.simTimeS += safeDt;

    const emittedNow: DispatcherAlert[] = [];
    const emitIfReady = (
      key: string,
      cooldownS: number,
      severity: AlertSeverity,
      speaker: AlertSpeaker,
      message: string,
    ) => {
      const prev = this.lastTriggerTimeByKey.get(key);
      if (prev !== undefined && this.simTimeS - prev < cooldownS) {
        return;
      }
      this.lastTriggerTimeByKey.set(key, this.simTimeS);
      const alert: DispatcherAlert = {
        id: `alert-${this.alertSeq++}`,
        severity,
        speaker,
        message,
        timestampMs: Date.now(),
      };
      const dupIdx = this.recentAlerts.findIndex((a) => a.message === message);
      if (dupIdx !== -1) {
        this.recentAlerts.splice(dupIdx, 1);
      }
      this.recentAlerts.unshift(alert);
      if (this.recentAlerts.length > this.maxRecentAlerts) {
        this.recentAlerts.length = this.maxRecentAlerts;
      }
      emittedNow.push(alert);
      this.eventBus.emit('dispatcher:alert', alert);
    };

    const seg = this.segmentById.get(input.playerPose.segmentId);

    // 1. Cliff-edge proximity (< 0.6 m)
    if (
      input.vehicleTelemetry.cliffEdgeDistM >= 0 &&
      input.vehicleTelemetry.cliffEdgeDistM < 0.6 &&
      !input.vehicleTelemetry.immobilized
    ) {
      emitIfReady(
        'cliff-edge-critical',
        6,
        'critical',
        'Co-Driver',
        `Cliff drop ${input.vehicleTelemetry.cliffEdgeDistM.toFixed(2)} m off outer tire — steer toward mountain wall!`,
      );
    }

    // 2. Brake overheating (> 70%)
    if (input.vehicleTelemetry.brakeHeatPct > 70) {
      const severe = input.vehicleTelemetry.brakeHeatPct > 85;
      emitIfReady(
        'brake-overheat',
        12,
        severe ? 'critical' : 'warn',
        'Co-Driver',
        `Brakes overheating (${Math.round(input.vehicleTelemetry.brakeHeatPct)}%) — engage exhaust retarder (B) and drop to low gear!`,
      );
    }

    // 3. Low air pressure (< 60 PSI)
    if (input.vehicleTelemetry.airPressurePsi < 60) {
      emitIfReady(
        'low-air-psi',
        10,
        'critical',
        'Co-Driver',
        `Low air tank pressure (${Math.round(input.vehicleTelemetry.airPressurePsi)} PSI) — hold throttle/idle to rebuild braking air!`,
      );
    }

    // 4. Blind hairpins / blind corner zones
    if (seg) {
      for (let i = 0; i < seg.blindCornerZones.length; i++) {
        const zone = seg.blindCornerZones[i];
        const distStartM = (zone.sStart - input.playerPose.sNorm) * seg.lengthM;
        const inside =
          input.playerPose.sNorm >= zone.sStart && input.playerPose.sNorm <= zone.sEnd;
        if (inside || (distStartM > 0 && distStartM <= 75)) {
          emitIfReady(
            `blind-corner-${seg.id}-${i}`,
            22,
            'warn',
            'Co-Driver',
            `Blind hairpin ahead on ${seg.name} — sound horn (H) and keep inside edge!`,
          );
          break;
        }
      }
    }

    // 5. Oncoming traffic conflicts
    for (const ai of input.aiVehicles) {
      const distM = vec3Distance(ai.worldPos, input.playerPose.worldPos);
      if (distM > 98) continue;

      if (
        ai.state === 'signaling_conflict' ||
        ai.state === 'reversing_to_bay' ||
        ai.state === 'yielding_to_bay' ||
        ai.state === 'waiting_in_bay'
      ) {
        const distLabel = `${Math.max(1, Math.round(distM))} m`;
        if (ai.state === 'waiting_in_bay') {
          emitIfReady(
            `traffic-bay-${ai.id}`,
            12,
            'info',
            'Dispatcher',
            `${ai.name} holding in passing bay (${distLabel}) — pass carefully.`,
          );
        } else if (ai.state === 'reversing_to_bay') {
          emitIfReady(
            `traffic-rev-${ai.id}`,
            10,
            'warn',
            'Dispatcher',
            `${ai.name} reversing to passing bay (${distLabel}) — give room to clear shelf.`,
          );
        } else {
          emitIfReady(
            `traffic-conflict-${ai.id}`,
            10,
            'warn',
            'Co-Driver',
            `Oncoming ${ai.name} ${distLabel} ahead on narrow lane — prepare to yield!`,
          );
        }
      }
    }

    // 6. Rockfall blockages & alternate route advisories
    for (const rf of input.rockfalls) {
      if (rf.status === 'falling' || rf.status === 'blocking') {
        const zone = this.zoneById.get(rf.id);
        const hasBypass = zone?.hasAlternateBypass ?? rf.segmentId === 'seg-main-02';
        if (hasBypass) {
          emitIfReady(
            `rockfall-${rf.id}`,
            25,
            'critical',
            'Dispatcher',
            `Rockfall blocking ${rf.segmentId} — divert via Old Ridge Bypass (seg-alt-ridge) at East Gorge Junction!`,
          );
        } else {
          emitIfReady(
            `rockfall-${rf.id}`,
            25,
            'critical',
            'Dispatcher',
            `Major landslide blocking ${rf.segmentId} with no bypass — hold clear of cliff shelf; mountain crew en route!`,
          );
        }
      } else if (rf.status === 'cleared') {
        const activeKey = `rockfall-${rf.id}`;
        if (this.lastTriggerTimeByKey.has(activeKey)) {
          emitIfReady(
            `rockfall-cleared-${rf.id}`,
            30,
            'info',
            'Dispatcher',
            `Road crew cleared debris on ${rf.segmentId} — single-lane passage reopened.`,
          );
        }
      }
    }

    // Check if any AI is requesting recovery due to dead-end blockage
    for (const ai of input.aiVehicles) {
      if (ai.state === 'requesting_recovery') {
        emitIfReady(
          `ai-recovery-${ai.id}`,
          20,
          'warn',
          'Dispatcher',
          `${ai.name} trapped by rockfall on ${ai.segmentId} and requesting recovery.`,
        );
      }
    }

    // 7. Weather deterioration
    if (this.lastWeatherId !== null && this.lastWeatherId !== input.weather.weather) {
      if (
        input.weather.weather === 'fog' ||
        input.weather.weather === 'rain' ||
        input.weather.weather === 'storm'
      ) {
        emitIfReady(
          `weather-${input.weather.weather}`,
          18,
          input.weather.weather === 'storm' ? 'critical' : 'warn',
          'Dispatcher',
          `Weather deteriorating (${input.weather.weather.toUpperCase()}): visibility ${Math.round(input.weather.visibilityM)} m, traction ${Math.round(input.weather.surfaceFrictionMultiplier * 100)}%.`,
        );
      }
    } else if (input.weather.visibilityM < 120) {
      emitIfReady(
        'low-visibility',
        35,
        'warn',
        'Co-Driver',
        `Low mountain visibility (${Math.round(input.weather.visibilityM)} m) — turn on headlights (F) and reduce speed.`,
      );
    }
    this.lastWeatherId = input.weather.weather;

    return emittedNow;
  }

  public getRecentAlerts(): DispatcherAlert[] {
    return this.recentAlerts.map((a) => ({ ...a }));
  }

  public clearHistory(): void {
    this.recentAlerts.length = 0;
    this.lastTriggerTimeByKey.clear();
    this.lastWeatherId = null;
  }
}
