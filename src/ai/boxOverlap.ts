import type { Vec3 } from '../schemas/index.ts';

/** A vehicle footprint seen from above. */
export interface FlatBox {
  pos: Vec3;
  forward: Vec3;
  halfLengthM: number;
  halfWidthM: number;
}

/**
 * Overlap depth of two footprints in metres (separating-axis test).
 * Positive = overlapping, negative = clear by at least that much on one axis.
 * Boxes more than 3 m apart in height never touch (stacked hairpins).
 */
export function boxOverlapM(a: FlatBox, b: FlatBox): number {
  if (Math.abs(a.pos.y - b.pos.y) > 3) return -Infinity;
  const al = Math.hypot(a.forward.x, a.forward.z) || 1;
  const bl = Math.hypot(b.forward.x, b.forward.z) || 1;
  const ax = a.forward.x / al, az = a.forward.z / al;
  const bx = b.forward.x / bl, bz = b.forward.z / bl;
  const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
  const cos = Math.abs(ax * bx + az * bz), sin = Math.abs(ax * bz - az * bx);
  return Math.min(
    a.halfLengthM + b.halfLengthM * cos + b.halfWidthM * sin - Math.abs(dx * ax + dz * az),
    a.halfWidthM + b.halfLengthM * sin + b.halfWidthM * cos - Math.abs(dx * az - dz * ax),
    b.halfLengthM + a.halfLengthM * cos + a.halfWidthM * sin - Math.abs(dx * bx + dz * bz),
    b.halfWidthM + a.halfLengthM * sin + a.halfWidthM * cos - Math.abs(dx * bz - dz * bx),
  );
}
