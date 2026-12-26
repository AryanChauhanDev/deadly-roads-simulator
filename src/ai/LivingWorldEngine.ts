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
import { TrafficAISystem, type PlayerImpactEvent, type PlayerTrafficContext } from './TrafficAISystem.ts';

export interface LivingWorldEngineOptions {
  scene: Scene | null;
  roadGraph: IRoadGraphQuery;
  eventBus: EventBus;
  config?: AIConfigSpec;
  rockfallZones?: readonly RockfallZoneSpec[];
  trafficCount?: number;
  /** Scales pedestrians-per-village + wildlife count (phones: 0.5). */
  ambientLifeScale?: number;
  initialOriginOffset?: Vec3;
  /** Optional terrain heightfield callback so vehicles, villagers & wildlife stay grounded. */
  heightField?: (x: number, z: number) => number;
  onPlayerImpact?: (ev: PlayerImpactEvent) => void;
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
    widthM?: number;
    forward?: Vec3;
    velocityWorld?: Vec3;
    massKg?: number;
  };
  vehicleTelemetry: Pick<
    VehicleTelemetry,
    | 'speedKmh'
    | 'hornActive'
    | 'cliffEdgeDistM'
    | 'brakeHeatPct'
    | 'airPressurePsi'
    | 'immobilized'
  > & { gear?: number };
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
    const baseConfig = options.config ?? DEFAULT_AI_CONFIG;
    const scale = options.ambientLifeScale ?? 1;
    const config: AIConfigSpec = scale === 1 ? baseConfig : {
      ...baseConfig,
      pedestriansPerVillage: Math.max(1, Math.round(baseConfig.pedestriansPerVillage * scale)),
      wildlifeCount: Math.max(2, Math.round(baseConfig.wildlifeCount * scale)),
    };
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
      heightField: options.heightField,
      onPlayerImpact: options.onPlayerImpact,
    });
    this.pedestrianAndWildlife = new PedestrianAndWildlifeAI(
      options.scene,
      options.roadGraph,
      options.eventBus,
      config,
      options.initialOriginOffset,
      options.heightField,
    );
    this.dispatcher = new ScriptedDispatcherSystem(
      options.roadGraph,
      options.eventBus,
      rockfallZones,
    );
  }

  /** Attach terrain heightfield to both traffic AI and pedestrians/wildlife. */
  public setHeightField(heightField: ((x: number, z: number) => number) | null): void {
    this.trafficAI.setHeightField(heightField);
    this.pedestrianAndWildlife.setHeightField(heightField);
  }

  public setOriginOffset(newOriginOffset: Vec3): void {
    this.trafficAI.setOriginOffset(newOriginOffset);
    this.pedestrianAndWildlife.setOriginOffset(newOriginOffset);
  }

  public update(ctx: LivingWorldUpdateContext): LivingWorldSnapshots {
    const playerTraffic: PlayerTrafficContext = {
      worldPos: ctx.playerPose.worldPos,
      speedMs: (ctx.vehicleTelemetry.speedKmh / 3.6) * (ctx.vehicleTelemetry.gear === -1 ? -1 : 1),
      segmentId: ctx.playerPose.segmentId,
      sNorm: ctx.playerPose.sNorm,
      direction: ctx.playerPose.direction,
      lateralOffsetM: ctx.playerPose.lateralOffsetM,
      inPassingBay: ctx.playerPose.inPassingBay,
      lengthM: ctx.playerPose.lengthM,
      widthM: ctx.playerPose.widthM,
      forward: ctx.playerPose.forward,
      velocityWorld: ctx.playerPose.velocityWorld,
      massKg: ctx.playerPose.massKg,
    };

    const hazards = [
      ...this.pedestrianAndWildlife.getPedestrianSnapshots().map((p) => p.position),
      ...this.pedestrianAndWildlife.getWildlifeSnapshots().map((w) => w.position),
    ];
    this.trafficAI.update(ctx.dt, playerTraffic, ctx.weather, ctx.rockfalls, hazards);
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
