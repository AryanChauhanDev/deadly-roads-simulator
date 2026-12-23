import { expect, it } from 'vitest';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { softwareRaster } from '../../src/engine/SoftwareRaster';

it('keeps hardware and unidentified devices at the requested quality', () => {
  const detect = (renderer: string) => softwareRaster({getGlInfo: () => ({renderer})} as unknown as AbstractEngine);
  expect(detect('ANGLE (Google, Vulkan SwiftShader Device (Subzero))')).toBe(true);
  expect(detect('llvmpipe (LLVM)')).toBe(true);
  expect(detect('ANGLE (Apple, Apple M3, Metal)')).toBe(false);
  expect(softwareRaster({} as AbstractEngine)).toBe(false);
});
