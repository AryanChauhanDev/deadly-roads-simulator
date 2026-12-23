import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Vec3 } from '../schemas/index.ts';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// The first few turns get the sculpted batch; the rest of the route keeps the
// existing silhouettes at every LOD. Distance is measured from the graph's
// actual start, not a hardcoded scene position.
export function useOpeningPineCanopy(
  lod: number,
  chunkCenter: Vec3,
  routeStart: Readonly<Vec3> | null,
): boolean {
  return lod === 0 && routeStart !== null &&
    Math.hypot(chunkCenter.x - routeStart.x, chunkCenter.z - routeStart.z) <= 720;
}

const SIDES = 8;
// M11: Sculpted multi-tier drooping Himalayan deodar (Cedrus deodara) crown.
// Preserves the exact closed 9-ring / 74-vertex / 144-triangle manifold budget
// while exaggerating sweeping lower bough skirts, deep shadowed inner whorls
// (~3.4:1 skirt-to-notch ratio), wind-bent crown lean, and deep conifer
// blue-green to sunlit-tip vertex color stratification.
const CROWN_PROFILE = [
  [-2.68, 0.38, 0.12, 0.24],
  [-2.36, 2.74, 0.58, 0.48],
  [-1.48, 0.72, 0.18, 0.62],
  [-1.12, 2.34, 0.52, 0.56],
  [-0.26, 0.58, 0.15, 0.72],
  [0.12, 1.84, 0.42, 0.64],
  [0.92, 0.46, 0.12, 0.80],
  [1.26, 1.28, 0.34, 0.74],
  [2.02, 0.32, 0.10, 0.92],
] as const;

/** Indexed, closed, branch-layered deodar crown. Exact 74 vertices / 144 triangles. */
export function buildOpeningPineCanopy(seed: number): VertexData {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const phase = (((seed >>> 0) % 1009) / 1009) * Math.PI * 2;
  // Deterministic per-side branch break-up: uneven missing/short boughs +
  // protruding windward limbs so no silhouette reads as a symmetric cone.
  const branchGap = (ring: number, side: number): number => {
    const h = Math.sin(seed * 0.617 + ring * 12.9898 + side * 78.233) * 43758.5453;
    const frac = h - Math.floor(h);
    return frac < 0.2 ? 0.46 + frac * 0.8 : 0.84 + frac * 0.38;
  };
  const vertex = (
    x: number, y: number, z: number, shade: number,
    nx: number, ny: number, nz: number,
    uCoord?: number, vCoord?: number,
  ) => {
    positions.push(x, y, z);
    // Map closed manifold vertices into the dense opaque conifer needle core
    // so alpha-cutout frond textures never punch holes through solid bough tiers.
    const radialU = uCoord ?? clamp01(0.5 + Math.max(-0.14, Math.min(0.14, x * 0.038 + z * 0.026)));
    const radialV = vCoord ?? clamp01(0.46 + ((y + 2.84) / 6.2) * 0.24);
    uvs.push(radialU, radialV);
    // Natural Himalayan deodar needle shading: deep shadowed inner whorls
    // contrasting with sunlit olive-spruce bough tips (no neon cartoon green).
    const warm = Math.max(0, shade - 0.58);
    const coolDepth = Math.max(0, 0.45 - shade);
    colors.push(
      shade * (0.76 + warm * 0.34 - coolDepth * 0.1),
      shade * (0.92 + warm * 0.08),
      shade * (0.74 + coolDepth * 0.16 - warm * 0.22),
      1,
    );
    const inv = 1 / Math.max(1e-5, Math.hypot(nx, ny, nz));
    normals.push(nx * inv, ny * inv, nz * inv);
  };
  for (let ring = 0; ring < CROWN_PROFILE.length; ring++) {
    const [height, reach, irregularity, shade] = CROWN_PROFILE[ring];
    const skirt = ring % 2 === 1;
    // Wandering alpine wind-leaned crown axis: shelves step asymmetrically.
    const axisX = Math.sin(phase + ring * 0.92) * 0.19 + ring * 0.052;
    const axisZ = Math.cos(phase * 0.82 + ring * 0.74) * 0.15;
    for (let side = 0; side < SIDES; side++) {
      const angle = side * (2 * Math.PI / SIDES) + ring * 0.46 + phase * 0.3;
      const swing = Math.cos(angle * 3 + phase + ring * 0.53);
      const fold = Math.sin(angle * 2 - phase * 0.72 + ring * 0.91);
      const gap = skirt ? branchGap(ring, side) : 1;
      const radius = (reach + irregularity * (swing * 0.82 + fold * 0.42)) * gap;
      // Lower bough skirts droop heavily with subtle upturned distal tips;
      // inner whorls tuck high to carve crisp horizontal shadow tiers.
      const lowerWeight = 1 - ring / CROWN_PROFILE.length;
      const droop = skirt
        ? -(0.34 + 0.16 * lowerWeight) - 0.24 * (0.5 + 0.5 * fold) + (gap < 0.7 ? 0.22 : 0)
        : 0.14 * fold + 0.08;
      const y = height + droop + (skirt ? 0.11 : 0.06) * swing;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      // Crisp banded normals: drooping undersides catch cool sky bounce while
      // upper inner-whorl shoulders catch direct sun.
      vertex(
        axisX + cosA * radius,
        y,
        axisZ + sinA * radius * 0.91,
        shade * (1 + fold * 0.15 + swing * 0.09),
        cosA * (skirt ? 0.88 : 0.52),
        skirt ? -0.66 : 0.82,
        sinA * (skirt ? 0.88 : 0.52),
      );
    }
  }
  const bottom = positions.length / 3;
  vertex(0, -2.84, 0, 0.18, 0, -1, 0);
  const top = positions.length / 3;
  vertex(0.46, 3.34, -0.11, 1.0, 0.24, 0.96, -0.1);
  for (let side = 0; side < SIDES; side++) {
    const next = (side + 1) % SIDES;
    indices.push(bottom, next, side);
    for (let ring = 0; ring < CROWN_PROFILE.length - 1; ring++) {
      const lower = ring * SIDES;
      const upper = lower + SIDES;
      indices.push(lower + side, lower + next, upper + side);
      indices.push(lower + next, upper + next, upper + side);
    }
    const highest = (CROWN_PROFILE.length - 1) * SIDES;
    indices.push(top, highest + side, highest + next);
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = uvs;
  data.colors = colors;
  return data;
}
