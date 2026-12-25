import type { SurfaceType } from '../schemas/index.ts';

const SURFACE_SHAKE: Record<SurfaceType, number> = {
  tarmac: 0.12, mud: 0.32, water_crossing: 0.55, rock: 0.8, gravel: 0.5,
};
const REDUCED_SCALE = 0.2;

/** Camera shake amplitude in metres (at most about 4.5 cm in chase view). */
export function computeCameraShakeM(opts: {
  surface: SurfaceType;
  hazardRumble: number;
  speedKmh: number;
  impact: number;
  modeScale: number;
  reduced: boolean;
}): number {
  const surface = SURFACE_SHAKE[opts.surface] + opts.hazardRumble * 0.48;
  const amplitude = surface * Math.min(1, opts.speedKmh / 45) * 0.05 + opts.impact * 0.09;
  return amplitude * opts.modeScale * (opts.reduced ? REDUCED_SCALE : 1);
}
