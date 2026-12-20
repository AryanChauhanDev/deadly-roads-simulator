import type { MobileFpsMode } from '../schemas/index.ts';

export const FIXED_DT = 1 / 120;
/**
 * Hard cap on 120 Hz physics substeps per rendered frame. Was 4, which
 * silently dilated simulation time below 30 FPS (at 15 FPS the vehicle
 * moved at half real speed — on a phone GAS felt dead). 12 keeps the sim
 * in real time down to 10 FPS (rawDt is clamped to 0.1 s); a normal
 * 60 FPS frame still runs exactly 2 substeps, so desktop behaviour and
 * deterministic stepping are unchanged.
 */
export const MAX_SUBSTEPS_PER_FRAME = 12;

/** Substeps needed to keep sim time == real time for one frame. */
export function substepsForFrame(rawDtS: number): number {
  const clamped = Math.min(0.1, Math.max(0, rawDtS));
  return Math.min(MAX_SUBSTEPS_PER_FRAME, Math.ceil(clamped / FIXED_DT));
}

export type FixedTickCallback = (fixedDt: number) => void;
export type FrameRenderCallback = (
  frameMs: number,
  physicsStepMs: number,
  interpolationAlpha?: number,
) => void;

export class FixedTimestepLoop {
  private running = false;
  private rafId: number | null = null;
  private lastRafTimeMs = 0;
  private lastRenderTimeMs = 0;
  private nextCappedRenderTimeMs = 0;
  private accumulatorS = 0;
  private mobileFpsMode: MobileFpsMode = 60;
  private tickFn: FixedTickCallback | null = null;
  private renderFn: FrameRenderCallback | null = null;

  constructor(initialFpsMode: MobileFpsMode = 60) {
    this.mobileFpsMode = initialFpsMode;
  }

  public setMobileFpsMode(mode: MobileFpsMode): void {
    if (this.mobileFpsMode !== mode) this.nextCappedRenderTimeMs = 0;
    this.mobileFpsMode = mode;
  }

  public getMobileFpsMode(): MobileFpsMode {
    return this.mobileFpsMode;
  }

  public isRunning(): boolean {
    return this.running;
  }

  /**
   * Fractional remainder `[0, 1]` between the last completed 120 Hz physics
   * step and the next one. Pass to `PoseSmoother.sampleInterpolated(alpha, ...)`
   * to eliminate alternating 1-vs-2 substep visual jitter on 60/120 Hz displays.
   */
  public getInterpolationAlpha(): number {
    return Math.min(1, Math.max(0, this.accumulatorS / FIXED_DT));
  }

  public start(tickFn: FixedTickCallback, renderFn: FrameRenderCallback): void {
    if (this.running) return;
    this.tickFn = tickFn;
    this.renderFn = renderFn;
    this.running = true;
    this.lastRafTimeMs = performance.now();
    this.lastRenderTimeMs = this.lastRafTimeMs;
    this.nextCappedRenderTimeMs = 0;
    this.accumulatorS = 0;

    const step = (nowMs: number) => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(step);

      const targetIntervalMs = 1000 / this.mobileFpsMode;
      // On 60 Hz macOS ProMotion / iOS Safari displays, rAF timestamps can
      // jitter by ±1-2 ms; a 2.0 ms early tolerance prevents skipping a native
      // 60 Hz frame while still holding 60 FPS cap cleanly on 75/120/144 Hz.
      const earlyToleranceMs = this.mobileFpsMode === 60 ? 2.0 : 0.5;
      if (this.nextCappedRenderTimeMs === 0) {
        this.nextCappedRenderTimeMs = this.lastRenderTimeMs + targetIntervalMs;
      }
      if (nowMs < this.nextCappedRenderTimeMs - earlyToleranceMs) return;
      // Carry the deadline across refreshes, rather than lowering the cap
      // on displays whose refresh rate is not divisible by the selected FPS.
      // Drop missed deadlines after a stall without rendering a catch-up burst.
      const intervals = Math.max(
        1,
        Math.floor((nowMs - this.nextCappedRenderTimeMs + earlyToleranceMs) / targetIntervalMs) + 1,
      );
      this.nextCappedRenderTimeMs += intervals * targetIntervalMs;

      const rawDtS = Math.min(0.1, Math.max(0, (nowMs - this.lastRafTimeMs) / 1000));
      this.lastRafTimeMs = nowMs;
      const frameIntervalMs = nowMs - this.lastRenderTimeMs;
      this.lastRenderTimeMs = nowMs;

      this.accumulatorS += rawDtS;

      const physicsStartMs = performance.now();
      let substeps = 0;
      while (this.accumulatorS >= FIXED_DT && substeps < MAX_SUBSTEPS_PER_FRAME) {
        this.tickFn?.(FIXED_DT);
        this.accumulatorS -= FIXED_DT;
        substeps++;
      }
      if (substeps === MAX_SUBSTEPS_PER_FRAME && this.accumulatorS > FIXED_DT) {
        this.accumulatorS = 0;
      }
      const physicsStepMs = performance.now() - physicsStartMs;
      const alpha = this.getInterpolationAlpha();

      this.renderFn?.(frameIntervalMs > 0 ? frameIntervalMs : 16.67, physicsStepMs, alpha);
    };

    this.rafId = requestAnimationFrame(step);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public stepDeterministic(
    seconds: number,
    tickFn?: FixedTickCallback,
    renderFn?: FrameRenderCallback,
  ): number {
    const activeTick = tickFn ?? this.tickFn;
    const activeRender = renderFn ?? this.renderFn;
    const ticks = Math.max(0, Math.round(seconds / FIXED_DT));
    const physicsStartMs = performance.now();
    for (let i = 0; i < ticks; i++) {
      activeTick?.(FIXED_DT);
    }
    const physicsStepMs = performance.now() - physicsStartMs;
    activeRender?.(16.67, physicsStepMs, this.getInterpolationAlpha());
    return ticks;
  }
}
