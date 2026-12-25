import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { PerformanceGovernor } from '../../src/engine/PerformanceGovernor.ts';
import { FrameGenerationController } from '../../src/engine/FrameGeneration.ts';

const MS60 = 1000 / 60;
const live: Array<{ dispose: () => void }> = [];

function setup(baseline: number) {
  const nullEngine = new NullEngine();
  const scene = new Scene(nullEngine);
  // NullEngine ignores scaling changes, so the governor gets a tiny recorder.
  let scaling = baseline;
  const engine = {
    getHardwareScalingLevel: () => scaling,
    setHardwareScalingLevel: (v: number) => { scaling = v; },
  } as unknown as AbstractEngine;
  const gov = new PerformanceGovernor(engine, scene, 'webgl2');
  gov.setDynamicResolutionEnabled(true, { targetFrameMs: MS60 });
  let level = 0;
  const log: string[] = [];
  gov.onSustainedOverload = () => { if (level === 4) return false; level++; log.push(`down${level}@${engine.getHardwareScalingLevel().toFixed(2)}`); return true; };
  gov.onSustainedHeadroom = () => { if (level === 0) return false; level--; log.push(`up${level}`); return true; };
  live.push(gov, scene, nullEngine);
  const run = (ms: number, seconds: number) => {
    for (let t = 0; t < seconds * 1000; t += ms) gov.recordFrame(ms, 1, 1);
  };
  return { engine, gov, run, log, level: () => level };
}

afterEach(() => { while (live.length) live.shift()!.dispose(); });

describe('performance governor: holds 60 FPS without see-sawing', () => {
  it('gives up supersampling before it strips Cinematic effects', () => {
    const g = setup(2 / 3); // Cinematic on Retina: 1.5 rendered pixels per CSS pixel
    g.run(25, 2.2);
    expect(g.engine.getHardwareScalingLevel()).toBeGreaterThan(2 / 3);
    expect(g.log).toEqual([]);
    g.run(25, 8);
    expect(g.log[0]).toBe('down1@0.90'); // sharpness floor reached first
  });

  it('one loading hitch does not cost any quality', () => {
    const g = setup(1);
    g.run(MS60, 2);
    g.gov.recordFrame(900, 1, 1);
    g.run(MS60, 2);
    expect(g.level()).toBe(0);
    expect(g.engine.getHardwareScalingLevel()).toBe(1);
  });

  it('a burst of loading stalls costs no quality', () => {
    const g = setup(1);
    g.run(MS60, 3);
    for (let burst = 0; burst < 5; burst++) {
      for (const stall of [900, 250, 400, 120]) g.gov.recordFrame(stall, 1, 1);
      g.run(MS60, 2);
    }
    expect(g.log).toEqual([]);
    expect(g.engine.getHardwareScalingLevel()).toBe(1);
  });

  it('one dropped frame now and then does not block recovery', () => {
    const g = setup(1);
    g.run(26, 12);
    expect(g.level()).toBeGreaterThan(0);
    for (let i = 0; i < 90; i++) { g.run(MS60, 8); g.gov.recordFrame(33.4, 1, 1); }
    expect(g.level()).toBe(0);
    expect(g.engine.getHardwareScalingLevel()).toBe(1);
  });

  it('frequent hitches do not freeze the governor', () => {
    const g = setup(1);
    for (let i = 0; i < 100; i++) { for (let f = 0; f < 30; f++) g.gov.recordFrame(30, 1, 1); g.gov.recordFrame(120, 1, 1); }
    expect(g.level()).toBeGreaterThan(0);
  });

  it('keeps effects when the resolution step alone was enough', () => {
    const g = setup(2 / 3);
    for (let t = 0; t < 30_000;) {
      const ms = g.engine.getHardwareScalingLevel() >= 0.89 ? MS60 : 25;
      g.gov.recordFrame(ms, 1, 1);
      t += ms;
    }
    expect(g.log).toEqual([]);
  });

  it('does not keep swinging back to a level that only reaches 54 FPS', () => {
    const g = setup(1);
    for (let ms = 0; ms < 300_000;) {
      const frame = g.level() === 0 ? 18.5 : MS60;
      g.gov.recordFrame(frame, 1, 1);
      ms += frame;
    }
    expect(g.log.filter((l) => l.startsWith('up')).length).toBeLessThanOrEqual(5);
    expect(g.level()).toBe(1);
  });

  it('a machine that is slow on every frame still gets rescued', () => {
    const g = setup(1);
    g.run(180, 20);
    expect(g.level()).toBeGreaterThanOrEqual(3);
  });

  it('waits longer each time a restored effect turns out too expensive', () => {
    const g = setup(1);
    const restores = () => g.log.filter((l) => l.startsWith('up')).length;
    // The machine holds 60 only at level >= 2 (and any resolution).
    for (let t = 0; t < 180_000;) {
      const ms = g.level() >= 2 ? MS60 : 24;
      g.gov.recordFrame(ms, 1, 1);
      t += ms;
    }
    expect(restores()).toBeGreaterThanOrEqual(1);
    expect(restores()).toBeLessThanOrEqual(5); // was ~17: a visible hitch every 10 s
  });

  it('reports when there is nothing left to cut', () => {
    const g = setup(1);
    expect(g.gov.isResolutionExhausted()).toBe(false);
    g.run(30, 16);
    expect(g.gov.isResolutionExhausted()).toBe(true);
  });
});

describe('frame generation Auto is the last resort', () => {
  const drive = (c: FrameGenerationController, ms: number, seconds: number, canReduceQuality: boolean) => {
    for (let t = 0; t < seconds * 1000; t += ms) {
      c.nextFrame({ eligible: true, presentedIntervalMs: ms, nowMs: t, canReduceQuality });
    }
  };
  it('renders every frame for real while quality can still be reduced', () => {
    const c = new FrameGenerationController('auto');
    drive(c, 25, 10, true);
    expect(c.getTelemetry().generatedFrames).toBe(0);
  });
  it('still helps once every quality step is spent', () => {
    const c = new FrameGenerationController('auto');
    drive(c, 25, 5, false);
    expect(c.isActive()).toBe(true);
  });
});
