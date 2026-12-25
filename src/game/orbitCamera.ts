/** Look-around limits and parked turntable for the orbit camera. */
export const ORBIT_SPIN_RAD_S = 0.35;
const RESUME_AFTER_DRAG_S = 3;
const PITCH_MIN = -1.15;
const PITCH_MAX = 2.2;

const wrap = (rad: number): number => Math.atan2(Math.sin(rad), Math.cos(rad));

export function dragOrbit(view: { yaw: number; pitch: number }, dxPx: number, dyPx: number) {
  return {
    yaw: wrap(view.yaw - dxPx * 0.0055),
    pitch: Math.max(PITCH_MIN, Math.min(PITCH_MAX, view.pitch + dyPx * 0.006)),
  };
}

export function stepOrbitSpin(
  yaw: number,
  dt: number,
  state: { speedKmh: number; idleS: number; reducedMotion: boolean },
): number {
  if (state.reducedMotion || state.speedKmh >= 1 || state.idleS < RESUME_AFTER_DRAG_S) return yaw;
  return wrap(yaw + ORBIT_SPIN_RAD_S * dt);
}
