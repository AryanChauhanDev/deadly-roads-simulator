import { describe, expect, it } from 'vitest';
import {
  ORBIT_SPIN_RAD_S, dragOrbit, stepOrbitSpin,
} from '../../src/game/orbitCamera.ts';

describe('360 degree orbit camera', () => {
  it('keeps turning past the old half-circle stop', () => {
    let view = { yaw: 0, pitch: 0 };
    let travelled = 0;
    for (let i = 0; i < 40; i++) {
      const next = dragOrbit(view, -40, 0);
      travelled += Math.atan2(Math.sin(next.yaw - view.yaw), Math.cos(next.yaw - view.yaw));
      view = next;
      expect(Math.abs(view.yaw)).toBeLessThanOrEqual(Math.PI);
    }
    expect(travelled).toBeGreaterThan(Math.PI * 2);
  });

  it('allows a wheel-level view and a top-down view', () => {
    expect(dragOrbit({ yaw: 0, pitch: 0 }, 0, -10000).pitch).toBeLessThanOrEqual(-1.1);
    expect(dragOrbit({ yaw: 0, pitch: 0 }, 0, 10000).pitch).toBeGreaterThanOrEqual(2);
  });

  it('circles the whole vehicle by itself when parked and left alone', () => {
    let yaw = 0;
    let travelled = 0;
    const seconds = (Math.PI * 2) / ORBIT_SPIN_RAD_S + 1;
    for (let t = 0; t < seconds; t += 0.1) {
      const next = stepOrbitSpin(yaw, 0.1, { speedKmh: 0, idleS: 10, reducedMotion: false });
      travelled += Math.atan2(Math.sin(next - yaw), Math.cos(next - yaw));
      yaw = next;
    }
    expect(travelled).toBeGreaterThan(Math.PI * 2);
  });

  it.each([
    ['driving', { speedKmh: 12, idleS: 10, reducedMotion: false }],
    ['just dragged', { speedKmh: 0, idleS: 1, reducedMotion: false }],
    ['reduced motion', { speedKmh: 0, idleS: 10, reducedMotion: true }],
  ])('does not spin while %s', (_name, state) => {
    expect(stepOrbitSpin(0.5, 0.1, state)).toBe(0.5);
  });
});
