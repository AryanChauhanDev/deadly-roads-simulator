import type {
  DispatcherAlert,
  GraphicsPreset,
  MissionRuntimeState,
  MobileFpsMode,
  Vec3,
} from '../schemas/index.ts';

export interface GameEventMap {
  'origin:rebase': {
    shiftDelta: Vec3;
    newOriginOffset: Vec3;
    rebaseCount: number;
  };
  'vehicle:collision': {
    worldPos: Vec3;
    localPos: Vec3;
    localNormal: Vec3;
    impulse: number;
    /** Speed the crash took off the vehicle (m/s). */
    deltaVMs: number;
    /** The energy the bodywork absorbed, as the speed at which the empty vehicle would hit a wall (m/s). */
    crashMs: number;
    otherTag: string;
  };
  'vehicle:immobilized': {
    reason: 'overturned' | 'off_road_cliff' | 'engine_destroyed' | 'out_of_fuel';
    worldPos: Vec3;
  };
  'rockfall:triggered': {
    zoneId: string;
    segmentId: string;
  };
  'rockfall:cleared': {
    zoneId: string;
    segmentId: string;
  };
  'dispatcher:alert': DispatcherAlert;
  'mission:updated': MissionRuntimeState;
  'ai:recovery_requested': {
    agentId: string;
    segmentId: string;
    worldPos: Vec3;
  };
  'settings:changed': {
    preset?: GraphicsPreset;
    mobileFpsMode?: MobileFpsMode;
  };
}

export type GameEventName = keyof GameEventMap;
export type EventHandler<K extends GameEventName> = (payload: GameEventMap[K]) => void;

export class EventBus {
  private readonly listeners = new Map<GameEventName, Set<EventHandler<GameEventName>>>();

  public on<K extends GameEventName>(event: K, handler: EventHandler<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = handler as EventHandler<GameEventName>;
    set.add(wrapped);
    return () => {
      this.off(event, handler);
    };
  }

  public once<K extends GameEventName>(event: K, handler: EventHandler<K>): () => void {
    const unsubscribe = this.on(event, (payload) => {
      unsubscribe();
      handler(payload);
    });
    return unsubscribe;
  }

  public off<K extends GameEventName>(event: K, handler: EventHandler<K>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as EventHandler<GameEventName>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  public emit<K extends GameEventName>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    for (const handler of [...set]) {
      handler(payload);
    }
  }

  public clear(): void {
    this.listeners.clear();
  }
}
