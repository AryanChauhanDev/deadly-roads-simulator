import type { GameEventMap } from '../engine/EventBus.ts';
import { WRECK_DELTA_V_MS } from '../physics/ComponentDamageSystem.ts';

/** Cargo and comfort losses were tuned on the push a truck of about this mass takes. */
const REFERENCE_MASS_KG = 10_000;

/**
 * What one crash does to the camera, the sound and the load, by the speed it took
 * off the vehicle. The raw push also grows with weight: it made every touch by a
 * loaded truck shake, sound and cost like a wreck.
 */
export function collisionFeedback(ev: Pick<GameEventMap['vehicle:collision'], 'deltaVMs' | 'crashMs'>): {
  shake: number;
  loudness: number;
  cargoImpulse: number;
} {
  return {
    shake: Math.min(1, ev.deltaVMs / WRECK_DELTA_V_MS),
    loudness: Math.min(1, ev.crashMs / WRECK_DELTA_V_MS),
    cargoImpulse: ev.deltaVMs * REFERENCE_MASS_KG,
  };
}
