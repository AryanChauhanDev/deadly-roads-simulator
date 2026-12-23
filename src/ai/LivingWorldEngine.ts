import type { Scene } from '@babylonjs/core/scene';
import type { EventBus } from '../engine/EventBus.ts';
import aiConfigJson from '../schemas/data/ai_config.json' with { type: 'json' };
import weatherPresetsJson from '../schemas/data/weather_presets.json' with { type: 'json' };
import type {
  AIAgentSnapshot,
  AICollisionHull,
  AIConfigSpec,
  DispatcherAlert,
  IAICollisionProbe,
  IRoadGraphQuery,
  PedestrianSnapshot,
  RockfallRuntimeState,
  RockfallZoneSpec,
  Vec3,
  VehicleTelemetry,
  WeatherCatalogSpec,
  WeatherState,
  WildlifeSnapshot,
} from '../schemas/index.ts';
import { PassingBayNegotiator } from './PassingBayNegotiator.ts';
import { PedestrianAndWildlifeAI } from './PedestrianAndWildlifeAI.ts';
import { RockfallReactionPlanner } from './RockfallReactionPlanner.ts';
import { ScriptedDispatcherSystem } from './ScriptedDispatcherSystem.ts';
import { TrafficAISystem, type PlayerTrafficContext } from './TrafficAISystem.ts';

export interface LivingWorldEngineOptions {
  groundHeight?: (x: number, z: number) => number;
  scene: Scene | null;
  roadGraph: IRoadGraphQuery;
  eventBus: EventBus;
  config?: AIConfigSpec;
  rockfallZones?: readonly RockfallZoneSpec[];
  trafficCount?: number;
  initialOriginOffset?: Vec3;
}

export interface LivingWorldUpdateContext {
  dt: number;
  playerPose: {
    worldPos: Vec3;
    segmentId: string;
    sNorm: number;
    direction?: 1 | -1;
    lateralOffsetM?: number;
    inPassingBay?: boolean;
    lengthM?: number;
  };
  vehicleTelemetry: Pick<
    VehicleTelemetry,
    | 'speedKmh'
    | 'hornActive'
    | 'cliffEdgeDistM'
    | 'brakeHeatPct'
    | 'airPressurePsi'
    | 'immobilized'
  >;
  weather: WeatherState;
  rockfalls: readonly RockfallRuntimeState[];
}

export interface LivingWorldSnapshots {
  aiVehicles: AIAgentSnapshot[];
  pedestrians: PedestrianSnapshot[];
  wildlife: WildlifeSnapshot[];
  recentAlerts: DispatcherAlert[];
}

const DEFAULT_AI_CONFIG = aiConfigJson as AIConfigSpec;
const DEFAULT_WEATHER_CATALOG = weatherPresetsJson as WeatherCatalogSpec;

export class LivingWorldEngine implements IAICollisionProbe {
  public readonly negotiator: PassingBayNegotiator;
  public readonly rockfallPlanner: RockfallReactionPlanner;
  public readonly trafficAI: TrafficAISystem;
  public readonly pedestrianAndWildlife: PedestrianAndWildlifeAI;
  public readonly dispatcher: ScriptedDispatcherSystem;

  constructor(options: LivingWorldEngineOptions) {
    const config = options.config ?? DEFAULT_AI_CONFIG;
    const rockfallZones = options.rockfallZones ?? DEFAULT_WEATHER_CATALOG.rockfallZones;

    this.negotiator = new PassingBayNegotiator(
      config.conflictDetectionDistanceM,
      config.platoonFollowDistanceM,
    );
    this.rockfallPlanner = new RockfallReactionPlanner(
      options.roadGraph,
      rockfallZones,
      options.eventBus,
    );
    this.trafficAI = new TrafficAISystem({
      scene: options.scene,
      roadGraph: options.roadGraph,
      eventBus: options.eventBus,
      config,
      rockfallPlanner: this.rockfallPlanner,
      negotiator: this.negotiator,
      agentCount: options.trafficCount,
      initialOriginOffset: options.initialOriginOffset,
    });
    this.pedestrianAndWildlife = new PedestrianAndWildlifeAI(
      options.scene,
      options.roadGraph,
      options.eventBus,
      config,
      options.initialOriginOffset,
      options.groundHeight,
    );
    this.dispatcher = new ScriptedDispatcherSystem(
      options.roadGraph,
      options.eventBus,
      rockfallZones,
    );
  }

  public setOriginOffset(newOriginOffset: Vec3): void {
    this.trafficAI.setOriginOffset(newOriginOffset);
    this.pedestrianAndWildlife.setOriginOffset(newOriginOffset);
  }

  public update(ctx: LivingWorldUpdateContext): LivingWorldSnapshots {
    const playerTraffic: PlayerTrafficContext = {
      worldPos: ctx.playerPose.worldPos,
      speedMs: ctx.vehicleTelemetry.speedKmh / 3.6,
      segmentId: ctx.playerPose.segmentId,
      sNorm: ctx.playerPose.sNorm,
      direction: ctx.playerPose.direction,
      lateralOffsetM: ctx.playerPose.lateralOffsetM,
      inPassingBay: ctx.playerPose.inPassingBay,
      lengthM: ctx.playerPose.lengthM,
    };

    this.trafficAI.update(ctx.dt, playerTraffic, ctx.weather, ctx.rockfalls);
    const aiVehicles = this.trafficAI.getSnapshots();

    this.pedestrianAndWildlife.update(ctx.dt, {
      playerWorldPos: ctx.playerPose.worldPos,
      playerHornActive: ctx.vehicleTelemetry.hornActive,
      aiWorldPositions: aiVehicles.map((a) => a.worldPos),
    });

    this.dispatcher.evaluate({
      dt: ctx.dt,
      playerPose: {
        worldPos: ctx.playerPose.worldPos,
        segmentId: ctx.playerPose.segmentId,
        sNorm: ctx.playerPose.sNorm,
      },
      vehicleTelemetry: ctx.vehicleTelemetry,
      weather: ctx.weather,
      aiVehicles,
      rockfalls: ctx.rockfalls,
    });

    return {
      aiVehicles,
      pedestrians: this.pedestrianAndWildlife.getPedestrianSnapshots(),
      wildlife: this.pedestrianAndWildlife.getWildlifeSnapshots(),
      recentAlerts: this.dispatcher.getRecentAlerts(),
    };
  }

  public getSnapshots(): LivingWorldSnapshots {
    return {
      aiVehicles: this.trafficAI.getSnapshots(),
      pedestrians: this.pedestrianAndWildlife.getPedestrianSnapshots(),
      wildlife: this.pedestrianAndWildlife.getWildlifeSnapshots(),
      recentAlerts: this.dispatcher.getRecentAlerts(),
    };
  }

  public getAIVehicles(): AIAgentSnapshot[] {
    return this.trafficAI.getSnapshots();
  }

  public getPedestrians(): PedestrianSnapshot[] {
    return this.pedestrianAndWildlife.getPedestrianSnapshots();
  }

  public getWildlife(): WildlifeSnapshot[] {
    return this.pedestrianAndWildlife.getWildlifeSnapshots();
  }

  public getRecentAlerts(): DispatcherAlert[] {
    return this.dispatcher.getRecentAlerts();
  }

  public getActiveHulls(): readonly AICollisionHull[] {
    return this.trafficAI.getActiveHulls();
  }

  public dispose(): void {
    this.trafficAI.dispose();
    this.pedestrianAndWildlife.dispose();
    this.dispatcher.clearHistory();
  }
}
