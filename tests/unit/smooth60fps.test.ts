import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { FixedTimestepLoop } from '../../src/engine/FixedTimestepLoop.ts';
import { CameraSpringSmoother, PoseSmoother } from '../../src/engine/PoseSmoother.ts';

describe('v0.9.7 smooth 60 FPS pose interpolation & camera spring', () => {
  it('interpolates linearly in position and shortest-arc slerp in rotation with zero NaN', () => {
    const smoother = new PoseSmoother();
    const outPos = new Vector3();
    const outRot = new Quaternion();

    expect(smoother.isInitialized()).toBe(false);
    expect(smoother.sampleInterpolated(0.5, outPos, outRot)).toBe(false);

    smoother.captureStep({ x: 0, y: 10, z: 0 }, { x: 0, y: 0, z: 0, w: 1 });
    // Opposite-hemisphere equivalent quaternion should take shortest arc
    const q90 = Quaternion.FromEulerAngles(0, Math.PI * 0.5, 0);
    smoother.captureStep({ x: 10, y: 10, z: 20 }, { x: -q90.x, y: -q90.y, z: -q90.z, w: -q90.w });

    expect(smoother.sampleInterpolated(0.5, outPos, outRot)).toBe(true);
    expect(outPos.x).toBeCloseTo(5, 4);
    expect(outPos.y).toBeCloseTo(10, 4);
    expect(outPos.z).toBeCloseTo(10, 4);
    expect(Number.isFinite(outRot.w)).toBe(true);
    expect(Math.hypot(outRot.x, outRot.y, outRot.z, outRot.w)).toBeCloseTo(1, 5);
    const euler = outRot.toEulerAngles();
    expect(Math.abs(euler.y)).toBeCloseTo(Math.PI * 0.25, 2);

    // Non-finite inputs must be ignored safely
    smoother.captureStep({ x: Number.NaN, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 });
    smoother.sampleInterpolated(1, outPos, outRot);
    expect(outPos.x).toBeCloseTo(10, 4);
  });

  it('shifts both interpolation endpoints cleanly on floating-origin rebase', () => {
    const smoother = new PoseSmoother();
    const outPos = new Vector3();
    const outRot = new Quaternion();
    smoother.snap({ x: 500, y: 100, z: 250 }, { x: 0, y: 0, z: 0, w: 1 });
    smoother.captureStep({ x: 502, y: 100, z: 254 }, { x: 0, y: 0, z: 0, w: 1 });
    smoother.shift({ x: -500, y: 0, z: -250 });

    smoother.sampleInterpolated(0.5, outPos, outRot);
    expect(outPos.x).toBeCloseTo(1, 4);
    expect(outPos.z).toBeCloseTo(2, 4);
  });

  it('produces identical CameraSpringSmoother convergence across 30, 60, and 120 Hz', () => {
    const simulate = (hz: number) => {
      const spring = new CameraSpringSmoother({ posStiffness: 12, targetStiffness: 18 });
      const pos = new Vector3();
      const target = new Vector3();
      spring.snap({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 });
      const dt = 1 / hz;
      for (let i = 0; i < hz; i++) {
        spring.update({ x: 20, y: 5, z: -10 }, { x: 20, y: 2, z: 0 }, dt, pos, target);
      }
      return { pos: pos.clone(), target: target.clone() };
    };

    const r30 = simulate(30);
    const r60 = simulate(60);
    const r120 = simulate(120);

    expect(r30.pos.x).toBeCloseTo(r60.pos.x, 3);
    expect(r60.pos.x).toBeCloseTo(r120.pos.x, 3);
    expect(r30.target.z).toBeCloseTo(r120.target.z, 3);
  });

  it('exposes bounded interpolationAlpha in FixedTimestepLoop', () => {
    const loop = new FixedTimestepLoop(60);
    const alpha = loop.getInterpolationAlpha();
    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThanOrEqual(1);
  });
});
