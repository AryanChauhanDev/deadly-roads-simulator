import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';

// Keep the CSS viewport, input coordinates and physics identical on CPU WebGL.
export function softwareRaster(engine: AbstractEngine): boolean {
  const gl = engine as AbstractEngine & { getGlInfo?: () => { renderer: string } };
  return /swiftshader|llvmpipe/i.test(gl.getGlInfo?.().renderer ?? '');
}
