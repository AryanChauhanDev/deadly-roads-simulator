import { describe, expect, it } from 'vitest';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import {
  getResolutionAdjustmentDirection,
  percentileFrameTime,
  PerformanceGovernor,
} from '../../src/engine/PerformanceGovernor.ts';

describe('adaptive rendering resolution decisions', () => {
  it('reports p95 from a bounded frame-time sample without mutating it', () => {
    const samples = [16, 12, 28, 14, 18];

    expect(percentileFrameTime(samples, 0.95)).toBe(28);
    expect(samples).toEqual([16, 12, 28, 14, 18]);
  });

  it('lowers render resolution only after sustained frame times exceed the 60 FPS budget', () => {
    expect(getResolutionAdjustmentDirection(22, 22)).toBe(1);
    expect(getResolutionAdjustmentDirection(16.9, 17.7)).toBe(0);
    expect(getResolutionAdjustmentDirection(14, 15)).toBe(-1);
    expect(getResolutionAdjustmentDirection(33.3, 34, 30)).toBe(0);
    expect(getResolutionAdjustmentDirection(34.1, 36, 30)).toBe(1);
  });

  it('raises the Babylon scaling level after a sustained frame-time miss', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const scalingLevels: number[] = [];
    const scaleTarget = {
      setHardwareScalingLevel: (level: number) => scalingLevels.push(level),
      getHardwareScalingLevel: () => scalingLevels.at(-1) ?? 1,
    } as unknown as AbstractEngine;
    const governor = new PerformanceGovernor(scaleTarget, scene, 'webgl2');
    governor.setResolutionBaseline(1);

    try {
      for (let i = 0; i < 60; i++) governor.recordFrame(22, 0, 0);
      expect(scaleTarget.getHardwareScalingLevel()).toBeGreaterThan(1);
    } finally {
      governor.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
