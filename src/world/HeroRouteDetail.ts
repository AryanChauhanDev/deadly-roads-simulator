import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { CliffSide, PropSetId, SurfaceType, Vec3 } from '../schemas/index.ts';
import { fbm2D, type MountainHeightField } from './MountainHeightField.ts';
import type { ProceduralPBRMaterials } from './ProceduralPBRMaterials.ts';

/**
 * Hero-route roadside detail (Milestone 2 graphical fidelity).
 *
 * Everything here is visual-only thin instancing parented to a terrain chunk:
 * no colliders, no guardrails, no invisible walls. The retaining wall,
 * milestones and signage sit on the INNER (mountain-cut) side of the shelf,
 * beyond the shoulder, exactly where Himalayan BRO-style roads put them; the
 * cliff lip stays completely bare.
 *
 * Draw-call budget: one "masonry" thin-instance mesh per LOD0 chunk carries
 * wall blocks + milestones + sign posts/boards + flag poles (unit box scaled
 * per instance, per-instance color). Prayer-flag quads add one more mesh only
 * in chunks that contain a flag string.
 */

export interface RoadCenterlineSample {
  x: number;
  y: number;
  z: number;
  halfWidth: number;
  cliffSide: CliffSide;
  surface: SurfaceType;
  tangentX: number;
  tangentZ: number;
  rightX: number;
  rightZ: number;
  /** Cumulative arc length within this chunk scan (m). */
  arcM: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

/**
 * Recover the road centerline inside a chunk by scanning rows across the
 * corridor. The heightfield API only exposes distance-to-edge queries, so we
 * minimise distToRoadEdgeM along each row (coarse + refine). Rows are 6 m
 * apart; ~34 samples/chunk at a cost of roughly 1.1k surface queries, LOD0/1
 * only. Switchback legs far from the corridor spine are missed (the nearest
 * leg wins per row) — uniform prop scatter still covers those areas.
 */
export function scanRoadCenterline(
  heightField: MountainHeightField,
  minX: number,
  minZ: number,
  sizeM: number,
  rowStepM = 6,
): RoadCenterlineSample[] {
  const raw: Array<Omit<RoadCenterlineSample, 'tangentX' | 'tangentZ' | 'rightX' | 'rightZ' | 'arcM'>> = [];
  const rowStep = rowStepM;
  for (let wz = minZ + 3; wz < minZ + sizeM; wz += rowStep) {
    const corridorX = heightField.corridorStateAtZ(wz).x;
    let bestX = corridorX;
    let bestDist = Infinity;
    for (let dx = -84; dx <= 84; dx += 7) {
      const info = heightField.sampleSurfaceInfo(corridorX + dx, wz);
      if (info.distToRoadEdgeM < bestDist) {
        bestDist = info.distToRoadEdgeM;
        bestX = corridorX + dx;
      }
    }
    if (bestDist > 6) continue; // road not in this row / chunk
    for (let dx = -7; dx <= 7; dx += 1.75) {
      const info = heightField.sampleSurfaceInfo(bestX + dx, wz);
      if (info.distToRoadEdgeM < bestDist) {
        bestDist = info.distToRoadEdgeM;
        bestX = bestX + dx;
      }
    }
    if (bestDist > 0.35) continue; // never actually reached the shelf
    if (bestX < minX - 12 || bestX > minX + sizeM + 12) continue;
    const info = heightField.sampleSurfaceInfo(bestX, wz);
    const last = raw[raw.length - 1];
    if (last && Math.hypot(bestX - last.x, wz - last.z) < 4) continue;
    raw.push({
      x: bestX,
      y: info.roadY,
      z: wz,
      // distToRoadEdgeM is negative inside the road; at the centre it is
      // approximately -halfWidth (scan resolution ~1 m, clamped to schema).
      halfWidth: clamp(-bestDist, 1.4, 3.9),
      cliffSide: info.cliffSide,
      surface: info.surface,
    });
  }

  const samples: RoadCenterlineSample[] = [];
  let arc = 0;
  for (let i = 0; i < raw.length; i++) {
    const prev = raw[Math.max(0, i - 1)];
    const next = raw[Math.min(raw.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    if (i > 0) arc += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z);
    samples.push({
      ...raw[i],
      tangentX: tx,
      tangentZ: tz,
      // right = up x tangent (left-handed basis, matches RoadGraphSampler)
      rightX: tz,
      rightZ: -tx,
      arcM: arc,
    });
  }
  return samples;
}

/** Inner (mountain-cut) side sign along `right`; 0 when both sides drop. */
export function innerSideSign(cliffSide: CliffSide): number {
  if (cliffSide === 'right') return -1;
  if (cliffSide === 'left') return 1;
  if (cliffSide === 'none') return -1;
  return 0;
}

/**
 * Displaced-icosphere rock geometry: radial noise displacement + strata
 * vertex-color banding, flat shaded. One shared geometry per chunk prop mesh;
 * per-instance non-uniform scale/rotation/tint does the variety work.
 */
export function displacedRockMesh(
  scene: Scene,
  name: string,
  radius: number,
  subdivisions: number,
  seed: number,
): Mesh {
  const mesh = MeshBuilder.CreateIcoSphere(name, { radius, subdivisions }, scene);
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (pos) {
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i];
      const y = pos[i + 1];
      const z = pos[i + 2];
      const inv = 1 / Math.max(1e-5, Math.hypot(x, y, z));
      const dx = x * inv;
      const dy = y * inv;
      const dz = z * inv;
      const n =
        fbm2D(dx * 1.9 + seed, dy * 1.6 + dz * 1.4 - seed, 3) * 0.3 +
        fbm2D(dz * 3.4 - seed, dx * 3.1 + seed * 0.7, 2) * 0.14;
      const r = radius * (1 + n);
      // M6 grounding: placement puts the instance origin near the sampled
      // ground height, so a symmetric blob floats whenever the downhill
      // side falls away (the hovering boulder in the M6 driving shot).
      // Extend a tapered root below the origin and squash the crown, so
      // the visible rock always emerges from the slope instead of resting
      // on it. Ford rocks benefit the same way (root stays underwater).
      const below = dy < 0;
      const rootTaper = below ? 1 + dy * 0.34 : 1;
      pos[i] = dx * r * rootTaper;
      pos[i + 1] = dy * r * (below ? 1.42 : 0.78);
      pos[i + 2] = dz * r * rootTaper;
    }
    mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
  }
  mesh.convertToFlatShadedMesh();
  const flat = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (flat) {
    const colors = new Float32Array((flat.length / 3) * 4);
    for (let v = 0; v < flat.length / 3; v++) {
      const y = flat[v * 3 + 1] / Math.max(0.01, radius);
      const band = Math.sin(y * 5.2 + seed) * 0.5 + 0.5;
      // Stronger strata contrast + dark buried root: pale uniform rocks
      // read as floating styrofoam against the cut slope.
      const shade = 0.52 + band * 0.42 + clamp01(y * 0.5 + 0.5) * 0.3;
      colors[v * 4] = shade * (0.98 + band * 0.07);
      colors[v * 4 + 1] = shade * 0.97;
      colors[v * 4 + 2] = shade * (1.03 - band * 0.08);
      colors[v * 4 + 3] = 1;
    }
    mesh.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
  }
  return mesh;
}

// Prayer-flag material is shared across chunks (double-sided, instance-color
// driven). Cached per scene so chunk disposal never frees it under siblings.
const flagMaterialCache = new WeakMap<Scene, PBRMaterial>();
function flagMaterial(scene: Scene): PBRMaterial {
  let mat = flagMaterialCache.get(scene);
  if (!mat) {
    mat = new PBRMaterial('mat-prayer-flags', scene);
    mat.albedoColor = new Color3(1, 1, 1);
    mat.metallic = 0;
    mat.roughness = 0.92;
    mat.specularIntensity = 0.2;
    mat.backFaceCulling = false;
    flagMaterialCache.set(scene, mat);
  }
  return mat;
}

const FLAG_COLORS: ReadonlyArray<readonly [number, number, number]> = [
  [0.16, 0.32, 0.85], // blue
  [0.94, 0.93, 0.88], // white
  [0.82, 0.16, 0.12], // red
  [0.14, 0.55, 0.24], // green
  [0.95, 0.72, 0.1], // yellow
];

export interface RoadsideDetailResult {
  meshes: Mesh[];
  wallSegments: number;
  milestones: number;
  signs: number;
  flagStrings: number;
  flagQuads: number;
  /** Milestone 3 settlement / debris counts (visual only, no colliders). */
  houses: number;
  teaStalls: number;
  chortens: number;
  debrisPiles: number;
}

/**
 * Build retaining wall / milestones / signage / prayer flags for one LOD0
 * chunk from its scanned centerline. All instances are parented to the chunk
 * mesh in chunk-local coordinates (floating-origin safe).
 */
export interface RoadsideDetailOptions {
  /** Per-level prop flavour (M8): flags, settlement form, signage. */
  propSet?: PropSetId;
}

export function buildRoadsideDetail(
  scene: Scene,
  heightField: MountainHeightField,
  materials: ProceduralPBRMaterials,
  samples: readonly RoadCenterlineSample[],
  chunkCenter: Vec3,
  parent: Mesh,
  prefix: string,
  rng: () => number,
  options: RoadsideDetailOptions = {},
): RoadsideDetailResult {
  const propSet: PropSetId = options.propSet ?? 'himalayan';
  const levelFlagColors: ReadonlyArray<readonly [number, number, number]> | null =
    propSet === 'himalayan' || propSet === 'night' ? FLAG_COLORS
    : propSet === 'border' ? [[0.08, 0.45, 0.48], [0.95, 0.93, 0.88], [0.92, 0.55, 0.14], [0.55, 0.16, 0.12]]
    : propSet === 'autumn' ? [[0.85, 0.42, 0.12], [0.95, 0.72, 0.16], [0.62, 0.2, 0.1], [0.94, 0.9, 0.8]]
    : null; // desert / snow / monsoon: no flag strings
  const hasSettlement = propSet !== 'desert' && propSet !== 'snow';
  const hasChorten = propSet === 'himalayan' || propSet === 'night';
  const result: RoadsideDetailResult = {
    meshes: [],
    wallSegments: 0,
    milestones: 0,
    signs: 0,
    flagStrings: 0,
    flagQuads: 0,
    houses: 0,
    teaStalls: 0,
    chortens: 0,
    debrisPiles: 0,
  };
  if (samples.length < 2) return result;

  const boxMatrices: Matrix[] = [];
  const boxColors: number[] = [];
  const addBox = (
    wx: number,
    wy: number,
    wz: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    r: number,
    g: number,
    b: number,
    tilt = 0,
    roll = 0,
  ): void => {
    boxMatrices.push(
      Matrix.Compose(
        new Vector3(sx, sy, sz),
        Quaternion.FromEulerAngles(tilt, yaw, roll),
        new Vector3(wx - chunkCenter.x, wy - chunkCenter.y, wz - chunkCenter.z),
      ),
    );
    boxColors.push(r, g, b, 1);
  };

  // Unit-cylinder instances: firewood logs, prayer wheels, chimney pots.
  // Cone instances: chorten spires. Each list becomes at most one extra
  // thin-instance mesh, and only in chunks that contain a settlement.
  const cylMatrices: Matrix[] = [];
  const cylColors: number[] = [];
  const coneMatrices: Matrix[] = [];
  const coneColors: number[] = [];
  const addCyl = (
    wx: number, wy: number, wz: number,
    diameter: number, height: number,
    tilt: number, yaw: number, roll: number,
    r: number, g: number, b: number,
  ): void => {
    cylMatrices.push(
      Matrix.Compose(
        new Vector3(diameter, height, diameter),
        Quaternion.FromEulerAngles(tilt, yaw, roll),
        new Vector3(wx - chunkCenter.x, wy - chunkCenter.y, wz - chunkCenter.z),
      ),
    );
    cylColors.push(r, g, b, 1);
  };
  const addCone = (
    wx: number, wy: number, wz: number,
    diameter: number, height: number,
    r: number, g: number, b: number,
  ): void => {
    coneMatrices.push(
      Matrix.Compose(
        new Vector3(diameter, height, diameter),
        Quaternion.Identity(),
        new Vector3(wx - chunkCenter.x, wy - chunkCenter.y, wz - chunkCenter.z),
      ),
    );
    coneColors.push(r, g, b, 1);
  };

  // --- Stone retaining wall on the inner cut, following the shelf ---------
  // Interpolated every ~3.1 m between centerline samples. Segments are
  // skipped where the cut does not actually rise (pads, junctions) and in
  // occasional noise gaps so it reads as maintained-but-weathered masonry,
  // not a guardrail. It sits beyond the shoulder (halfWidth + 1.0 m).
  for (let i = 0; i + 1 < samples.length; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 0.5 || segLen > 26) continue; // scan discontinuity
    const steps = Math.max(1, Math.round(segLen / 3.1));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const cliffSide = t < 0.5 ? a.cliffSide : b.cliffSide;
      const inner = innerSideSign(cliffSide);
      if (inner === 0) continue;
      const cx = a.x + (b.x - a.x) * t;
      const cz = a.z + (b.z - a.z) * t;
      const cy = a.y + (b.y - a.y) * t;
      const halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * t;
      const rightX = a.rightX + (b.rightX - a.rightX) * t;
      const rightZ = a.rightZ + (b.rightZ - a.rightZ) * t;
      const arcHere = a.arcM + segLen * t;
      if (fbm2D(arcHere * 0.016, cx * 0.004, 2) > 0.62) continue; // weathered gap
      const offset = halfWidth + 1.12;
      const wx = cx + rightX * inner * offset;
      const wz = cz + rightZ * inner * offset;
      // Only where the mountain cut genuinely rises behind the shelf.
      const behind = heightField.sampleSurfaceInfo(
        wx + rightX * inner * 0.8,
        wz + rightZ * inner * 0.8,
      );
      if (behind.isRoad || behind.height < cy + 0.12 || behind.height > cy + 4.2) continue;
      const wallFront = heightField.sampleSurfaceInfo(
        wx - rightX * inner * 0.34,
        wz - rightZ * inner * 0.34,
      );
      if (wallFront.height > cy + 1.25 || wallFront.height < cy - 1.2) continue;
      const h = 1.05 + rng() * 0.45;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z) + (rng() - 0.5) * 0.03;
      const tone = 0.82 + rng() * 0.36;
      const warm = rng();
      // Anchor wall base below the lowest roadward terrain corner so steep
      // cuts and curves never expose a floating bottom edge.
      const wallBaseY = Math.min(cy - 0.65, wallFront.height - 0.55);
      const wallCapTopY = cy + h * 1.01 - 0.44;
      const wallSplitY = Math.max(wallBaseY + 0.4, cy + h * 0.57 - 0.44);
      const lowerH = Math.max(0.45, wallSplitY - wallBaseY);
      const upperH = Math.max(0.32, wallCapTopY - wallSplitY);
      addBox(
        wx,
        wallBaseY + lowerH * 0.5,
        wz,
        0.62,
        lowerH,
        3.28,
        yaw,
        tone * (0.92 + warm * 0.14),
        tone * (0.87 + warm * 0.04),
        tone * (0.8 - warm * 0.08),
        inner * 0.045, // battered back into the cut
      );
      const capTone = tone * (1.04 + rng() * 0.22);
      addBox(
        wx + rightX * inner * 0.13,
        wallSplitY + upperH * 0.5,
        wz + rightZ * inner * 0.13,
        0.5,
        upperH,
        3.18,
        yaw + (rng() - 0.5) * 0.02,
        capTone * (1.0 + warm * 0.12),
        capTone * (0.95 + warm * 0.03),
        capTone * (0.88 - warm * 0.07),
        inner * 0.045,
      );
      result.wallSegments++;
    }
  }

  // --- Milestones, signage, prayer flags at arc-length intervals ----------
  const flagMatrices: Matrix[] = [];
  const flagColors: number[] = [];
  let nextMilestone = 24;
  let nextSign = 62;
  // Most LOD0 chunks get a string (arc resets per chunk, so gate here
  // rather than spacing globally): flags mark passes/bends, not every bend.
  let nextFlags = levelFlagColors && rng() < 0.65 ? 120 + rng() * 120 : Number.POSITIVE_INFINITY;
  for (const s of samples) {
    const inner = innerSideSign(s.cliffSide);
    const yawTangent = Math.atan2(s.tangentX, s.tangentZ);

    if (s.arcM >= nextMilestone) {
      nextMilestone += 36;
      if (inner !== 0) { // A double-drop ridge has no safe inland side.
        const offset = s.halfWidth + 1.75;
        const wx = s.x + s.rightX * inner * offset;
        const wz = s.z + s.rightZ * inner * offset;
        const ground = heightField.sampleSurfaceInfo(wx, wz);
        // Ground on the sampled terrain and bury the foot deeply (>= 0.9 m) so
        // downhill corners stay anchored even on steep Himalayan cuts; reject
        // spots perched high above road level or far below the shelf.
        if (
          !ground.isRoad &&
          ground.distToRoadEdgeM > 1.1 &&
          ground.height > s.y - 1.4 &&
          ground.height < s.y + 1.65
        ) {
          const baseY = ground.height;
          // Whitewashed body + ochre-red cap (classic Himalayan km stone).
          addBox(wx, baseY + 0.04, wz, 0.46, 1.9, 0.46, yawTangent, 2.05, 2.0, 1.9);
          addBox(wx, baseY + 1.06, wz, 0.5, 0.22, 0.5, yawTangent, 1.85, 0.62, 0.3);
          result.milestones++;
        }
      }
    }

    if (s.arcM >= nextSign && inner !== 0) {
      nextSign += 118;
      const offset = s.halfWidth + 2.1;
      const wx = s.x + s.rightX * inner * offset;
      const wz = s.z + s.rightZ * inner * offset;
      const ground = heightField.sampleSurfaceInfo(wx, wz);
      if (!ground.isRoad && ground.distToRoadEdgeM > 1.2 && ground.height > s.y - 1.4 && ground.height < s.y + 1.65) {
        const baseY = ground.height;
        // Board faces the road; pale panel + dark stripe suggest painted
        // original signage without any texture/text dependency.
        const faceYaw = Math.atan2(-s.rightX * inner, -s.rightZ * inner);
        addBox(wx, baseY + 0.55, wz, 0.13, 3.1, 0.13, yawTangent, 0.72, 0.48, 0.3);
        addBox(wx, baseY + 1.95, wz, 1.55, 0.88, 0.09, faceYaw, 0.3, 0.85, 0.92);
        const px = wx - s.rightX * inner * 0.07;
        const pz = wz - s.rightZ * inner * 0.07;
        addBox(px, baseY + 2.02, pz, 1.34, 0.52, 0.05, faceYaw, 2.0, 1.96, 1.82);
        addBox(px, baseY + 1.66, pz, 1.34, 0.16, 0.05, faceYaw, 1.9, 0.95, 0.25);
        result.signs++;
      }
    }

    // Prayer-flag string at high/exposed stretches and periodically along
    // the route (passes, bends, shelters). Poles on the inner side only;
    // the string runs parallel to the road, never across the driving line.
    if (s.arcM >= nextFlags && inner !== 0 && result.flagStrings < 1) {
      nextFlags += 380;
      const offset = s.halfWidth + 2.4;
      const ax = s.x + s.rightX * inner * offset - s.tangentX * 5;
      const az = s.z + s.rightZ * inner * offset - s.tangentZ * 5;
      const bx = s.x + s.rightX * inner * offset + s.tangentX * 5;
      const bz = s.z + s.rightZ * inner * offset + s.tangentZ * 5;
      const ga = heightField.sampleSurfaceInfo(ax, az);
      const gb = heightField.sampleSurfaceInfo(bx, bz);
      if (
        !ga.isRoad && !gb.isRoad &&
        ga.height > s.y - 2.0 && ga.height < s.y + 2.2 &&
        gb.height > s.y - 2.0 && gb.height < s.y + 2.2
      ) {
        const topA = ga.height + 4.1;
        const topB = gb.height + 4.1;
        addBox(ax, topA - 2.1, az, 0.11, 4.3, 0.11, yawTangent, 0.66, 0.44, 0.28);
        addBox(bx, topB - 2.1, bz, 0.11, 4.3, 0.11, yawTangent, 0.66, 0.44, 0.28);
        const quads = 20;
        for (let q = 0; q < quads; q++) {
          const t = (q + 0.5) / quads;
          const sag = Math.sin(t * Math.PI) * 1.05;
          const fx = ax + (bx - ax) * t;
          const fz = az + (bz - az) * t;
          const fy = topA + (topB - topA) * t - sag - 0.16;
          const slope = Math.cos(t * Math.PI) * 0.32;
          flagMatrices.push(
            Matrix.Compose(
              new Vector3(1, 1, 1),
              Quaternion.FromEulerAngles(slope, yawTangent + Math.PI / 2 + (rng() - 0.5) * 0.35, (rng() - 0.5) * 0.3),
              new Vector3(fx - chunkCenter.x, fy - chunkCenter.y, fz - chunkCenter.z),
            ),
          );
          const c = (levelFlagColors ?? FLAG_COLORS)[q % (levelFlagColors ?? FLAG_COLORS).length];
          const fade = 0.82 + rng() * 0.3;
          flagColors.push(c[0] * fade, c[1] * fade, c[2] * fade, 1);
          result.flagQuads++;
        }
        result.flagStrings++;
      }
    }
  }

  // --- Delineator stones + inner-shoulder ground cover (M6) -------------
  // The driving shot read as bare dirt beside the shelf: uniform scatter
  // rarely lands where the driver looks. This strip follows the scanned
  // centerline on the INNER side only: whitewashed delineator stones at
  // the shoulder edge (BRO-style, black cap), and between them grass
  // tufts / shrubs / fallen stones grounded on sampled terrain height.
  // Everything stays beyond the road edge; the cliff lip stays bare.
  // Needs a continuous centerline, hence the sample-count gate.
  const coverTuftMatrices: Matrix[] = [];
  const coverTuftColors: number[] = [];
  const coverShrubMatrices: Matrix[] = [];
  const coverShrubColors: number[] = [];
  if (samples.length >= 8) {
    let nextDelineator = 6;
    let nextCover = 2;
    for (const s of samples) {
      const inner = innerSideSign(s.cliffSide);
      if (inner === 0) continue;
      const yawTangent = Math.atan2(s.tangentX, s.tangentZ);
      if (s.arcM >= nextDelineator) {
        nextDelineator += 11 + rng() * 5;
        const offset = s.halfWidth + 0.92;
        const wx = s.x + s.rightX * inner * offset;
        const wz = s.z + s.rightZ * inner * offset;
        const ground = heightField.sampleSurfaceInfo(wx, wz);
        if (
          !ground.isRoad &&
          ground.distToRoadEdgeM > 0.55 &&
          ground.height > s.y - 1.2 &&
          ground.height < s.y + 1.9
        ) {
          const baseY = ground.height;
          addBox(wx, baseY - 0.04, wz, 0.34, 1.36, 0.34, yawTangent, 1.95, 1.92, 1.82);
          addBox(wx, baseY + 0.70, wz, 0.37, 0.15, 0.37, yawTangent, 0.16, 0.16, 0.17);
        }
      }
      if (s.arcM >= nextCover) {
        nextCover += 2.3 + rng() * 2.1;
        const offset = s.halfWidth + 1.35 + Math.pow(rng(), 1.6) * 2.7;
        const along = (rng() - 0.5) * 5;
        const wx = s.x + s.rightX * inner * offset + s.tangentX * along;
        const wz = s.z + s.rightZ * inner * offset + s.tangentZ * along;
        const ground = heightField.sampleSurfaceInfo(wx, wz);
        if (
          ground.isRoad || ground.distToRoadEdgeM < 1.0 ||
          ground.height < s.y - 2.4 || ground.height > s.y + 3.6
        ) continue;
        const roll = rng();
        if (roll < 0.56) {
          const sc = 0.85 + rng() * 0.75;
          coverTuftMatrices.push(Matrix.Compose(
            new Vector3(sc, sc * (0.85 + rng() * 0.6), sc),
            Quaternion.FromEulerAngles((rng() - 0.5) * 0.16, rng() * Math.PI * 2, (rng() - 0.5) * 0.16),
            new Vector3(wx - chunkCenter.x, ground.height - 0.04 - chunkCenter.y, wz - chunkCenter.z),
          ));
          const tone = 0.75 + rng() * 0.55;
          const dry = rng();
          coverTuftColors.push(
            tone * (0.85 + dry * 0.75), tone * (1.0 + dry * 0.3), tone * (0.72 - dry * 0.18), 1,
          );
        } else if (roll < 0.84) {
          const sc = 0.42 + rng() * 0.45;
          coverShrubMatrices.push(Matrix.Compose(
            new Vector3(sc * (0.9 + rng() * 0.4), sc * (0.75 + rng() * 0.45), sc),
            Quaternion.FromEulerAngles(0, rng() * Math.PI * 2, 0),
            new Vector3(wx - chunkCenter.x, ground.height - 0.06 - chunkCenter.y, wz - chunkCenter.z),
          ));
          const tone = 0.6 + rng() * 0.5;
          const dry = rng();
          coverShrubColors.push(
            tone * (0.78 + dry * 0.4), tone * 1.0, tone * (0.8 - dry * 0.26), 1,
          );
        } else {
          const size = 0.24 + Math.pow(rng(), 1.4) * 0.55;
          const tone = 0.72 + rng() * 0.42;
          addBox(
            wx, ground.height + size * 0.14, wz,
            size * (0.85 + rng() * 0.5), size * 0.72, size,
            rng() * Math.PI, tone, tone * 0.95, tone * 0.88,
            (rng() - 0.5) * 0.55, (rng() - 0.5) * 0.55,
          );
        }
      }
    }
  }

  // --- Settlement cluster: original stone houses, tea stall, chorten ----
  // Inner (mountain) side only, set well back from the shelf on ground that
  // is genuinely near road level, so nothing floats on the cut or crowds
  // the cliff lip. ~40% of LOD0 chunks attempt a cluster; the ground gate
  // rejects most steep shelves, so villages appear at pads/benches only.
  // Local frame per sample: +X = right, +Z = tangent (yaw = yawTangent).
  const localXZ = (
    s: RoadCenterlineSample, cx: number, cz: number, lx: number, lz: number,
  ): [number, number] => [
    cx + s.rightX * lx + s.tangentX * lz,
    cz + s.rightZ * lx + s.tangentZ * lz,
  ];

  if (hasSettlement && rng() < 0.42) {
    const startIdx = Math.floor(rng() * samples.length);
    for (let attempt = 0; attempt < samples.length; attempt++) {
      const s = samples[(startIdx + attempt) % samples.length];
      const inner = innerSideSign(s.cliffSide);
      if (inner === 0) continue;
      const offset = s.halfWidth + 10.5;
      const cx = s.x + s.rightX * inner * offset;
      const cz = s.z + s.rightZ * inner * offset;
      const ground = heightField.sampleSurfaceInfo(cx, cz);
      if (ground.isRoad || ground.distToRoadEdgeM < 6.5) continue;
      if (Math.abs(ground.height - s.y) > 3.4) continue;
      const ahead = heightField.sampleSurfaceInfo(
        cx + s.tangentX * 14, cz + s.tangentZ * 14,
      );
      if (ahead.isRoad || Math.abs(ahead.height - ground.height) > 3.2) continue;

      const yaw = Math.atan2(s.tangentX, s.tangentZ);
      const houseCount = 2 + Math.floor(rng() * 3); // 2-4 houses
      let along = 0;
      for (let h = 0; h < houseCount; h++) {
        const depth = 4.6 + rng() * 1.8; // local X extent (toward road)
        const length = 5.6 + rng() * 2.6; // local Z extent (along road)
        const wallH = 2.7 + rng() * 0.9;
        const [hx, hz] = localXZ(s, cx, cz, inner * rng() * 2.4, along);
        const hg = heightField.sampleSurfaceInfo(hx, hz);
        along += length + 2.6 + rng() * 2.2;
        if (hg.isRoad || hg.distToRoadEdgeM < 5.5) continue;
        if (Math.abs(hg.height - s.y) > 4.2) continue;
        const baseY = hg.height - 0.35; // buried plinth, never floating
        const stoneTone = 0.78 + rng() * 0.3;
        const whitewash = rng() < 0.55;
        // Stone lower storey + (often) whitewashed upper band.
        addBox(hx, baseY + wallH * 0.32, hz, depth, wallH * 0.68, length, yaw,
          stoneTone * 1.02, stoneTone * 0.94, stoneTone * 0.84);
        addBox(hx, baseY + wallH * 0.82, hz, depth - 0.12, wallH * 0.38, length - 0.12, yaw,
          whitewash ? 2.0 : stoneTone * 1.05,
          whitewash ? 1.94 : stoneTone * 0.97,
          whitewash ? 1.8 : stoneTone * 0.88);
        // Slate roof: two sloped slabs + ridge cap, eaves overhanging.
        const roofY = baseY + wallH + 0.62;
        const slate = 0.32 + rng() * 0.14;
        for (const sideSign of [-1, 1]) {
          const [rx, rz] = localXZ(s, hx, hz, sideSign * depth * 0.26, 0);
          addBox(rx, roofY, rz, depth * 0.66, 0.14, length + 0.8, yaw,
            slate * 0.92, slate, slate * 1.18, 0, sideSign * 0.58);
        }
        addBox(hx, roofY + depth * 0.17, hz, 0.34, 0.16, length + 0.7, yaw,
          slate * 0.8, slate * 0.88, slate * 1.05);
        // Chimney with a wisp-dark cap.
        const [chx, chz] = localXZ(s, hx, hz, inner * depth * 0.18, length * 0.28);
        addBox(chx, roofY + depth * 0.24, chz, 0.42, 0.95, 0.42, yaw, 0.9, 0.78, 0.68);
        // Door + windows on the road-facing wall; some windows lamplit.
        const faceLx = -inner * (depth * 0.5 + 0.04);
        const [dx, dz] = localXZ(s, hx, hz, faceLx, -length * 0.22);
        addBox(dx, baseY + 1.05, dz, 0.1, 2.0, 0.92, yaw, 0.42, 0.28, 0.18);
        for (const wzOff of [length * 0.08, length * 0.34]) {
          const [wx2, wz2] = localXZ(s, hx, hz, faceLx, wzOff);
          const lit = rng() < 0.4;
          addBox(wx2, baseY + wallH * 0.62, wz2, 0.1, 0.78, 0.86, yaw,
            lit ? 2.3 : 0.14, lit ? 1.55 : 0.2, lit ? 0.62 : 0.3);
          // Painted timber lintel above each window.
          addBox(wx2, baseY + wallH * 0.62 + 0.48, wz2, 0.14, 0.14, 1.04, yaw,
            1.55, 0.52, 0.3);
        }
        // Firewood stack against the gable + a couple of crates.
        for (let log = 0; log < 9; log++) {
          const row = Math.floor(log / 3);
          const [lx2, lz2] = localXZ(
            s, hx, hz, -inner * (depth * 0.5 + 0.42), length * 0.5 - 0.5 + (log % 3) * 0.34,
          );
          addCyl(lx2, baseY + 0.22 + row * 0.3, lz2, 0.27, 1.15,
            Math.PI / 2, yaw, 0, 0.72 + rng() * 0.25, 0.5, 0.34);
        }
        const [crx, crz] = localXZ(s, hx, hz, -inner * (depth * 0.5 + 0.75), -length * 0.42);
        addBox(crx, baseY + 0.34, crz, 0.68, 0.68, 0.68, yaw + 0.2, 1.05, 0.8, 0.52);
        addBox(crx, baseY + 0.98, crz, 0.56, 0.56, 0.56, yaw - 0.15, 0.92, 0.68, 0.44);
        result.houses++;
      }

      // Tea stall nearer the shelf: counter, posts, bright canopy, bench.
      const stallOffset = s.halfWidth + 4.6;
      const stx = s.x + s.rightX * inner * stallOffset - s.tangentX * 6;
      const stz = s.z + s.rightZ * inner * stallOffset - s.tangentZ * 6;
      const sg = heightField.sampleSurfaceInfo(stx, stz);
      if (!sg.isRoad && sg.distToRoadEdgeM > 2.6 && Math.abs(sg.height - s.y) < 2.6) {
        const postOffsets: ReadonlyArray<readonly [number, number]> = [
          [-0.85, -1.7], [-0.85, 1.7], [0.85, -1.7], [0.85, 1.7],
        ];
        const postCoords = postOffsets.map(([px, pz]) => localXZ(s, stx, stz, px, pz));
        const postGrounds = postCoords.map(([wx2, wz2]) => heightField.sampleSurfaceInfo(wx2, wz2));
        const minCornerY = Math.min(sg.height, ...postGrounds.map((pg) => pg.height));
        const maxCornerY = Math.max(sg.height, ...postGrounds.map((pg) => pg.height));
        const allCornersClear =
          postGrounds.every((pg) => !pg.isRoad && pg.distToRoadEdgeM > 1.8) &&
          maxCornerY - minCornerY < 1.35;
        if (allCornersClear) {
          const baseY = sg.height - 0.12;
          const roofBaseY = baseY + 2.6;
          addBox(stx, baseY + 0.55, stz, 1.15, 1.1, 3.4, yaw, 0.95, 0.72, 0.48);
          addBox(stx, baseY + 1.14, stz, 1.35, 0.1, 3.6, yaw, 1.25, 0.95, 0.66);
          for (let pi = 0; pi < postCoords.length; pi++) {
            const [wx2, wz2] = postCoords[pi];
            const postFootY = Math.min(baseY, postGrounds[pi].height - 0.45);
            const postH = Math.max(0.2, roofBaseY - postFootY);
            addBox(wx2, postFootY + postH * 0.5, wz2, 0.12, postH, 0.12, yaw, 0.62, 0.44, 0.3);
          }
          const canopyColors: ReadonlyArray<readonly [number, number, number]> = [
            [1.7, 0.42, 0.3], [0.3, 0.85, 0.95], [1.85, 1.25, 0.3],
          ];
          const cc = canopyColors[Math.floor(rng() * canopyColors.length)];
          addBox(stx, baseY + 2.72, stz, 2.5, 0.1, 4.3, yaw, cc[0], cc[1], cc[2], 0, inner * 0.1);
          // Kettle-black drum, crates and a bench facing the road.
          const [drx, drz] = localXZ(s, stx, stz, inner * 1.15, 1.15);
          addCyl(drx, baseY + 0.46, drz, 0.58, 0.92, 0, yaw, 0, 0.3, 0.42, 0.62);
          const [bnx, bnz] = localXZ(s, stx, stz, -inner * 1.5, 0.2);
          addBox(bnx, baseY + 0.46, bnz, 0.42, 0.12, 2.6, yaw, 0.85, 0.62, 0.4);
          addBox(bnx, baseY + 0.2, bnz, 0.36, 0.4, 2.2, yaw, 0.6, 0.44, 0.3);
          // Hand-painted board on the counter front.
          const [sbx, sbz] = localXZ(s, stx, stz, -inner * 0.62, 0);
          addBox(sbx, baseY + 0.72, sbz, 0.07, 0.62, 2.5, yaw, 2.0, 1.9, 1.7);
          addBox(sbx - s.rightX * inner * 0.05, baseY + 0.86, sbz - s.rightZ * inner * 0.05,
            0.05, 0.2, 2.2, yaw, 1.8, 0.5, 0.28);
          result.teaStalls++;
        }
      }

      // Chorten + prayer-wheel row at the cluster edge (original forms).
      const [ctx2, ctz2] = localXZ(s, cx, cz, inner * 1.5, along + 3.2);
      const cg = heightField.sampleSurfaceInfo(ctx2, ctz2);
      if (hasChorten && !cg.isRoad && cg.distToRoadEdgeM > 5 && Math.abs(cg.height - s.y) < 4) {
        const baseY = cg.height - 0.25;
        let tierY = baseY;
        const tiers: Array<[number, number]> = [[2.5, 0.8], [1.95, 0.75], [1.45, 0.7], [1.0, 0.62]];
        for (const [w, h] of tiers) {
          addBox(ctx2, tierY + h * 0.5, ctz2, w, h, w, yaw, 2.02, 1.97, 1.86);
          tierY += h;
        }
        addBox(ctx2, tierY + 0.14, ctz2, 0.78, 0.28, 0.78, yaw, 1.75, 0.48, 0.3); // red band
        addCone(ctx2, tierY + 0.85, ctz2, 0.72, 1.15, 1.9, 1.45, 0.55); // gilded spire
        // Prayer wheels in a timber frame beside the chorten.
        for (let wheel = 0; wheel < 5; wheel++) {
          const [wx2, wz2] = localXZ(s, ctx2, ctz2, -inner * 2.3, -1.5 + wheel * 0.75);
          const wg = heightField.sampleSurfaceInfo(wx2, wz2);
          const wy = wg.height + 0.78;
          addCyl(wx2, wy, wz2, 0.46, 0.82, 0, yaw, 0, 1.65, 1.05, 0.42); // copper drum
          addBox(wx2, wy + 0.52, wz2, 0.62, 0.1, 0.62, yaw, 0.5, 0.34, 0.22);
          addBox(wx2, wy - 0.55, wz2, 0.14, 0.5, 0.14, yaw, 0.55, 0.4, 0.28);
        }
        result.chortens++;
      }
      break; // one settlement attempt per chunk
    }
  }

  // --- Landslide debris fan on the inner shoulder ------------------------
  // Scree slab + scattered blocks spilling from the cut toward (never onto)
  // the driving line: nearest block stays beyond halfWidth + 0.55 m.
  if (rng() < 0.65 && samples.length > 4) {
    const s = samples[Math.floor(rng() * samples.length)];
    const inner = innerSideSign(s.cliffSide);
    if (inner !== 0) {
      const yaw = Math.atan2(s.tangentX, s.tangentZ);
      const slabOffset = s.halfWidth + 2.3;
      const sx2 = s.x + s.rightX * inner * slabOffset;
      const sz2 = s.z + s.rightZ * inner * slabOffset;
      const sg = heightField.sampleSurfaceInfo(sx2, sz2);
      if (!sg.isRoad && sg.height > s.y - 2.2) {
        const baseY = sg.height;
        addBox(sx2, baseY + 0.16, sz2, 3.6, 0.5, 7.5, yaw + (rng() - 0.5) * 0.2,
          0.82, 0.76, 0.68, (rng() - 0.5) * 0.12, inner * 0.16);
        for (let i = 0; i < 22; i++) {
          const off = s.halfWidth + 0.6 + Math.pow(rng(), 1.4) * 3.4;
          const alongOff = (rng() - 0.5) * 8.5;
          const bx = s.x + s.rightX * inner * off + s.tangentX * alongOff;
          const bz = s.z + s.rightZ * inner * off + s.tangentZ * alongOff;
          const bg = heightField.sampleSurfaceInfo(bx, bz);
          if (bg.isRoad || bg.distToRoadEdgeM < 0.45 || bg.height < s.y - 2.2) continue;
          const size = 0.22 + Math.pow(rng(), 1.5) * 0.85;
          const tone = 0.7 + rng() * 0.45;
          addBox(bx, bg.height + size * 0.16, bz,
            size * (0.8 + rng() * 0.6), size * 0.75, size,
            rng() * Math.PI, tone, tone * 0.95, tone * 0.88,
            (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.7);
        }
        // Two larger fallen blocks against the cut.
        for (let i = 0; i < 2; i++) {
          const off = s.halfWidth + 2.6 + rng() * 1.4;
          const alongOff = (rng() - 0.5) * 6;
          const bx = s.x + s.rightX * inner * off + s.tangentX * alongOff;
          const bz = s.z + s.rightZ * inner * off + s.tangentZ * alongOff;
          const bg = heightField.sampleSurfaceInfo(bx, bz);
          if (bg.isRoad || bg.height < s.y - 1.6 || bg.height > s.y + 2.1) continue;
          const size = 1.1 + rng() * 0.9;
          addBox(bx, bg.height - size * 0.08, bz,
            size, size * 0.82, size * 1.15, rng() * Math.PI,
            0.86, 0.82, 0.76, (rng() - 0.5) * 0.32, (rng() - 0.5) * 0.32);
        }
        // Closure signage: striped A-board on the inner shoulder warning
        // of the debris ahead (visual only, never blocks the shelf).
        const signAlong = -7.5;
        const signOff = s.halfWidth + 1.35;
        const signX = s.x + s.rightX * inner * signOff + s.tangentX * signAlong;
        const signZ = s.z + s.rightZ * inner * signOff + s.tangentZ * signAlong;
        const signGround = heightField.sampleSurfaceInfo(signX, signZ);
        if (
          !signGround.isRoad &&
          signGround.distToRoadEdgeM > 0.7 &&
          signGround.height > s.y - 1.5 &&
          signGround.height < s.y + 1.55
        ) {
          const signBaseY = signGround.height;
          const faceYaw = Math.atan2(-s.tangentX, -s.tangentZ);
          addBox(signX, signBaseY + 0.62, signZ, 1.5, 1.05, 0.09, faceYaw,
            2.0, 1.95, 1.85, 0.14);
          for (let stripe = 0; stripe < 3; stripe++) {
            const stripeX = signX - s.tangentX * 0.08 + s.rightX * (stripe - 1) * 0.42;
            const stripeZ = signZ - s.tangentZ * 0.08 + s.rightZ * (stripe - 1) * 0.42;
            addBox(stripeX, signBaseY + 0.62, stripeZ, 0.3, 0.88, 0.06, faceYaw,
              1.9, 0.42, 0.26, 0.14, 0.0);
          }
          for (const legSide of [-0.6, 0.6]) {
            const legX = signX + s.rightX * legSide;
            const legZ = signZ + s.rightZ * legSide;
            addBox(legX, signBaseY + 0.08, legZ, 0.1, 1.35, 0.1, faceYaw, 0.55, 0.4, 0.28, -0.22);
          }
        }
        result.debrisPiles++;
      }
    }
  }

  // Ground-cover strip: two extra thin-instance meshes per LOD0 chunk,
  // neither casts shadows (canopy/boulder/masonry own the shadow budget).
  if (coverTuftMatrices.length > 0) {
    const tufts = grassTuftMesh(scene, `${prefix}_roadside_tufts`, rng() * 40);
    tufts.material = materials.shrubMaterial;
    for (const m of coverTuftMatrices) tufts.thinInstanceAdd(m);
    tufts.thinInstanceSetBuffer('color', new Float32Array(coverTuftColors), 4);
    tufts.parent = parent;
    tufts.isPickable = false;
    tufts.receiveShadows = true;
    tufts.metadata = { castShadow: false, heroRouteDetail: 'roadsideTufts' };
    tufts.thinInstanceRefreshBoundingInfo();
    result.meshes.push(tufts);
  }
  if (coverShrubMatrices.length > 0) {
    const shrubs = shrubMesh(scene, `${prefix}_roadside_shrubs`, rng() * 40);
    shrubs.material = materials.shrubMaterial;
    for (const m of coverShrubMatrices) shrubs.thinInstanceAdd(m);
    shrubs.thinInstanceSetBuffer('color', new Float32Array(coverShrubColors), 4);
    shrubs.parent = parent;
    shrubs.isPickable = false;
    shrubs.receiveShadows = true;
    shrubs.metadata = { castShadow: false, heroRouteDetail: 'roadsideShrubs' };
    shrubs.thinInstanceRefreshBoundingInfo();
    result.meshes.push(shrubs);
  }

  if (boxMatrices.length > 0) {
    const masonry = MeshBuilder.CreateBox(`${prefix}_roadside_masonry`, { size: 1 }, scene);
    masonry.material = materials.boulderMaterial;
    for (const m of boxMatrices) masonry.thinInstanceAdd(m);
    masonry.thinInstanceSetBuffer('color', new Float32Array(boxColors), 4);
    masonry.parent = parent;
    masonry.isPickable = false;
    masonry.receiveShadows = true;
    masonry.metadata = { castShadow: true, heroRouteDetail: 'masonry' };
    masonry.thinInstanceRefreshBoundingInfo();
    result.meshes.push(masonry);
  }

  if (flagMatrices.length > 0) {
    const flags = MeshBuilder.CreatePlane(
      `${prefix}_prayer_flags`,
      { width: 0.47, height: 0.37, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    flags.material = flagMaterial(scene);
    for (const m of flagMatrices) flags.thinInstanceAdd(m);
    flags.thinInstanceSetBuffer('color', new Float32Array(flagColors), 4);
    flags.parent = parent;
    flags.isPickable = false;
    flags.receiveShadows = false;
    flags.metadata = { castShadow: false, heroRouteDetail: 'prayerFlags' };
    flags.thinInstanceRefreshBoundingInfo();
    result.meshes.push(flags);
  }

  if (cylMatrices.length > 0) {
    const cyls = MeshBuilder.CreateCylinder(
      `${prefix}_settlement_cylinders`,
      { height: 1, diameter: 1, tessellation: 9 },
      scene,
    );
    cyls.material = materials.boulderMaterial;
    for (const m of cylMatrices) cyls.thinInstanceAdd(m);
    cyls.thinInstanceSetBuffer('color', new Float32Array(cylColors), 4);
    cyls.parent = parent;
    cyls.isPickable = false;
    cyls.receiveShadows = true;
    cyls.metadata = { castShadow: true, heroRouteDetail: 'settlementCylinders' };
    cyls.thinInstanceRefreshBoundingInfo();
    result.meshes.push(cyls);
  }

  if (coneMatrices.length > 0) {
    const cones = MeshBuilder.CreateCylinder(
      `${prefix}_chorten_spires`,
      { height: 1, diameterTop: 0.04, diameterBottom: 1, tessellation: 9 },
      scene,
    );
    cones.material = materials.boulderMaterial;
    for (const m of coneMatrices) cones.thinInstanceAdd(m);
    cones.thinInstanceSetBuffer('color', new Float32Array(coneColors), 4);
    cones.parent = parent;
    cones.isPickable = false;
    cones.receiveShadows = true;
    cones.metadata = { castShadow: true, heroRouteDetail: 'chortenSpires' };
    cones.thinInstanceRefreshBoundingInfo();
    result.meshes.push(cones);
  }

  return result;
}

/**
 * Water-crossing dressing: foam streaks across the ford + margin rocks.
 * Two thin-instance meshes per ford chunk (foam quads, rocks), grounded at
 * the water surface; rocks sit at the margins, never in the driving line.
 */
export function buildWaterCrossingDetail(
  scene: Scene,
  materials: ProceduralPBRMaterials,
  ford: {
    centerWorldPos: Vec3;
    tangent: Vec3;
    right: Vec3;
    widthM: number;
    lengthM: number;
    waterSurfaceY: number;
  },
  chunkCenter: Vec3,
  parent: Mesh,
  prefix: string,
  rng: () => number,
): Mesh[] {
  const meshes: Mesh[] = [];
  const yaw = Math.atan2(ford.tangent.x, ford.tangent.z);
  const horizLen = Math.max(1e-4, Math.hypot(ford.tangent.x, ford.tangent.z));
  const pitch = -Math.atan2(ford.tangent.y, horizLen);
  const slopePerM = ford.tangent.y / horizLen;
  const cx = ford.centerWorldPos.x;
  const cz = ford.centerWorldPos.z;
  const wy = ford.waterSurfaceY;

  // Foam: broken white streaks hugging the sloped crossing surface.
  const foamMatrices: Matrix[] = [];
  const foamColors: number[] = [];
  const streaks = 26;
  for (let i = 0; i < streaks; i++) {
    const along = (rng() - 0.5) * ford.lengthM * 0.88;
    const lat = (rng() - 0.5) * ford.widthM * 0.95;
    const fx = cx + (ford.tangent.x / horizLen) * along + ford.right.x * lat;
    const fz = cz + (ford.tangent.z / horizLen) * along + ford.right.z * lat;
    const fy = wy + along * slopePerM + 0.08;
    const len = 0.7 + rng() * 1.9;
    foamMatrices.push(
      Matrix.Compose(
        new Vector3(ford.widthM * (0.14 + rng() * 0.24), len, 1),
        Quaternion.FromEulerAngles(Math.PI / 2 + pitch, yaw + (rng() - 0.5) * 0.5, 0),
        new Vector3(fx - chunkCenter.x, fy - chunkCenter.y, fz - chunkCenter.z),
      ),
    );
    const bright = 1.4 + rng() * 0.5;
    foamColors.push(bright * 0.92, bright * 0.98, bright, 1);
  }
  // Bank foam lines along both margins.
  for (const sideSign of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const along = -ford.lengthM * 0.42 + (i / 6) * ford.lengthM * 0.84;
      const lat = sideSign * ford.widthM * (0.48 + rng() * 0.08);
      const fx = cx + (ford.tangent.x / horizLen) * along + ford.right.x * lat;
      const fz = cz + (ford.tangent.z / horizLen) * along + ford.right.z * lat;
      const fy = wy + along * slopePerM + 0.075;
      foamMatrices.push(
        Matrix.Compose(
          new Vector3(0.42 + rng() * 0.4, ford.lengthM * 0.14, 1),
          Quaternion.FromEulerAngles(Math.PI / 2 + pitch, yaw, 0),
          new Vector3(fx - chunkCenter.x, fy - chunkCenter.y, fz - chunkCenter.z),
        ),
      );
      foamColors.push(1.5, 1.6, 1.65, 1);
    }
  }
  const foam = MeshBuilder.CreatePlane(
    `${prefix}_ford_foam`,
    { width: 1, height: 1, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  foam.material = flagMaterial(scene);
  for (const m of foamMatrices) foam.thinInstanceAdd(m);
  foam.thinInstanceSetBuffer('color', new Float32Array(foamColors), 4);
  foam.parent = parent;
  foam.isPickable = false;
  foam.receiveShadows = false;
  foam.metadata = { castShadow: false, heroRouteDetail: 'fordFoam' };
  foam.thinInstanceRefreshBoundingInfo();
  meshes.push(foam);

  // Margin rocks breaking the surface, wet-dark at the waterline.
  const rockMatrices: Matrix[] = [];
  const rockColors: number[] = [];
  for (let i = 0; i < 18; i++) {
    const sideSign = rng() < 0.5 ? -1 : 1;
    const along = (rng() - 0.5) * ford.lengthM * 1.05;
    const lat = sideSign * ford.widthM * (0.52 + rng() * 0.38);
    const rx = cx + ford.tangent.x * along + ford.right.x * lat;
    const rz = cz + ford.tangent.z * along + ford.right.z * lat;
    const scale = 0.3 + Math.pow(rng(), 1.4) * 0.85;
    rockMatrices.push(
      Matrix.Compose(
        new Vector3(scale * (0.8 + rng() * 0.5), scale * 0.72, scale * (0.8 + rng() * 0.5)),
        Quaternion.FromEulerAngles(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6),
        new Vector3(rx - chunkCenter.x, wy + scale * 0.18 - chunkCenter.y, rz - chunkCenter.z),
      ),
    );
    const tone = 0.55 + rng() * 0.4;
    rockColors.push(tone * 0.92, tone * 0.97, tone * 1.02, 1);
  }
  const rocks = displacedRockMesh(scene, `${prefix}_ford_rocks`, 1, 1, rng() * 40);
  rocks.material = materials.wetRockMaterial;
  for (const m of rockMatrices) rocks.thinInstanceAdd(m);
  rocks.thinInstanceSetBuffer('color', new Float32Array(rockColors), 4);
  rocks.parent = parent;
  rocks.isPickable = false;
  rocks.receiveShadows = true;
  rocks.metadata = { castShadow: true, heroRouteDetail: 'fordRocks' };
  rocks.thinInstanceRefreshBoundingInfo();
  meshes.push(rocks);
  return meshes;
}

/**
 * Multi-tier drooping Himalayan deodar / pine canopy (M11 rebuild).
 * Six staggered, sweeping bough shelves with hanging distal branchlet tufts
 * around a dark inner core and wind-sculpted apical leader. Replaces flat
 * geometric cones with rich tiered conifer silhouettes, deep underside
 * shadowing, and cool-to-warm sunlit needle color banding — still ONE merged
 * ThinInstance template mesh per chunk (zero extra draw calls). Local Y spans
 * roughly -2.95..3.35 matching ProceduralPBRMaterials wind-sway expectations.
 */
export function pineCanopyMesh(scene: Scene, name: string, seed: number): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const phase = seed * 1.37;
  const SIDES = 9;
  // [shelf height, bough reach, droop scale] bottom to top: 6 staggered
  // Himalayan deodar tiers narrowing to a wind-bent leader.
  const TIERS: ReadonlyArray<readonly [number, number, number]> = [
    [-2.42, 2.72, 1.25],
    [-1.52, 2.38, 1.12],
    [-0.60, 1.98, 1.00],
    [0.32, 1.56, 0.88],
    [1.22, 1.14, 0.74],
    [2.04, 0.72, 0.58],
  ];
  type Pt = readonly [number, number, number];
  const pushTri = (a: Pt, b: Pt, c: Pt, shadeA: number, shadeB: number, shadeC: number): void => {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const inv = 1 / Math.max(1e-6, Math.hypot(nx, ny, nz));
    nx *= inv;
    ny *= inv;
    nz *= inv;
    const base = positions.length / 3;
    const pts: Array<readonly [Pt, number]> = [[a, shadeA], [b, shadeB], [c, shadeC]];
    for (const [pt, shade] of pts) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(nx, ny, nz);
      const warm = Math.max(0, shade - 0.58);
      const cool = Math.max(0, 0.44 - shade);
      colors.push(
        shade * (0.60 + warm * 0.62 - cool * 0.14),
        shade * (0.98 + warm * 0.06),
        shade * (0.76 + cool * 0.22 - warm * 0.30),
        1,
      );
      // Sample the dense inner conifer needle core so solid 3D tiers stay full
      // while outer radiating frond cards keep feathered alpha-cutout branch tips.
      uvs.push(
        0.5 + clamp(pt[0] * 0.036 + pt[2] * 0.022, -0.14, 0.14),
        0.46 + clamp((pt[1] + 2.95) / 6.3, 0, 1) * 0.24,
      );
    }
    indices.push(base, base + 1, base + 2);
  };
  const branchGap = (tier: number, side: number): number => {
    const h = Math.sin(seed * 12.9898 + tier * 78.233 + side * 37.719) * 43758.5453;
    const frac = h - Math.floor(h);
    return frac < 0.2 ? 0.46 + frac * 0.75 : 0.84 + frac * 0.38;
  };

  for (let tier = 0; tier < TIERS.length; tier++) {
    const [tierY, reach, droopScale] = TIERS[tier];
    // Wandering alpine wind-leaned axis per shelf so crowns never stack symmetrically.
    const axisX = Math.sin(phase + tier * 0.92) * 0.18 + tier * 0.045;
    const axisZ = Math.cos(phase * 0.8 + tier * 0.75) * 0.14;
    const rot = phase + tier * 0.79;
    const inner: Pt[] = [];
    const mid: Pt[] = [];
    const tip: Pt[] = [];
    const tipShade: number[] = [];
    for (let side = 0; side < SIDES; side++) {
      const ang = rot + (side / SIDES) * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const gap = branchGap(tier, side);
      const wobble = 1 + fbm2D(cosA * 1.9 + seed, sinA * 1.9 + tier * 2.3, 2) * 0.18;
      const tipR = reach * gap * wobble;
      const midR = tipR * 0.62;
      // Sweeping deodar droop: boughs bow down along mid-span then flare slightly at tips.
      const droop = (0.36 + 0.32 * (0.5 + 0.5 * Math.sin(ang * 2 - phase + tier))) * droopScale
        - (gap < 0.7 ? 0.22 : 0);
      inner.push([axisX + cosA * reach * 0.26, tierY + 0.44, axisZ + sinA * reach * 0.24]);
      mid.push([axisX + cosA * midR, tierY + 0.08 - droop * 0.45, axisZ + sinA * midR * 0.92]);
      tip.push([axisX + cosA * tipR, tierY - droop, axisZ + sinA * tipR * 0.91]);
      tipShade.push(0.58 + tier * 0.065 + fbm2D(cosA * 2.6 - seed, sinA * 2.6 + tier, 2) * 0.24);
    }
    for (let side = 0; side < SIDES; side++) {
      const next = (side + 1) % SIDES;
      // Lit upper bough shoulder (inner -> mid -> drooping tip)
      const midShadeS = 0.46 + tier * 0.05;
      pushTri(inner[side], inner[next], mid[side], 0.30, 0.30, midShadeS);
      pushTri(inner[next], mid[next], mid[side], 0.30, midShadeS, midShadeS);
      pushTri(mid[side], mid[next], tip[side], midShadeS, midShadeS, tipShade[side]);
      pushTri(mid[next], tip[next], tip[side], midShadeS, tipShade[next], tipShade[side]);
      // Deep shadowed underside back to inner trunk collar — creates strong horizontal shelf separation.
      const lowSide: Pt = [inner[side][0] * 0.78, tierY - 0.56 * droopScale, inner[side][2] * 0.78];
      const lowNext: Pt = [inner[next][0] * 0.78, tierY - 0.56 * droopScale, inner[next][2] * 0.78];
      pushTri(tip[side], tip[next], lowSide, 0.24, 0.24, 0.16);
      pushTri(tip[next], lowNext, lowSide, 0.24, 0.16, 0.16);
    }
  }

  // Dark inner heartwood/needle core filling gaps between bough whorls.
  const CORE_SIDES = 7;
  const coreRing = (y: number, r: number): Pt[] => {
    const ring: Pt[] = [];
    for (let side = 0; side < CORE_SIDES; side++) {
      const ang = phase * 0.5 + (side / CORE_SIDES) * Math.PI * 2;
      ring.push([Math.cos(ang) * r + y * 0.04, y, Math.sin(ang) * r * 0.92]);
    }
    return ring;
  };
  const coreLevels: Array<readonly [number, number]> = [
    [-2.85, 0.50], [-1.65, 0.44], [-0.45, 0.36], [0.75, 0.28], [2.05, 0.19],
  ];
  for (let level = 0; level + 1 < coreLevels.length; level++) {
    const lower = coreRing(coreLevels[level][0], coreLevels[level][1]);
    const upper = coreRing(coreLevels[level + 1][0], coreLevels[level + 1][1]);
    for (let side = 0; side < CORE_SIDES; side++) {
      const next = (side + 1) % CORE_SIDES;
      pushTri(lower[side], lower[next], upper[side], 0.18, 0.18, 0.24);
      pushTri(lower[next], upper[next], upper[side], 0.18, 0.24, 0.24);
    }
  }
  // Layer radiating botanical needle-branch frond cards mapped 0..1 onto the
  // 512x512 alpha-cutout conifer branch texture so silhouettes read feathery
  // from every angle instead of sharp geometric skirts (single merged mesh).
  const pushFrondCard = (
    rootPt: Pt,
    ang: number,
    length: number,
    halfWidth: number,
    droopRad: number,
    baseShade: number,
    tipShade: number,
  ): void => {
    const dirX = Math.cos(ang);
    const dirZ = Math.sin(ang);
    const perpX = -dirZ;
    const perpZ = dirX;
    const cosD = Math.cos(droopRad);
    const sinD = Math.sin(droopRad);
    const fwdX = dirX * cosD;
    const fwdY = -sinD;
    const fwdZ = dirZ * cosD;
    const nx = dirX * sinD;
    const ny = Math.max(0.2, cosD);
    const nz = dirZ * sinD;
    const nInv = 1 / Math.max(1e-5, Math.hypot(nx, ny, nz));

    const b = positions.length / 3;
    const pts: Array<readonly [number, number, number, number, number, number]> = [
      [rootPt[0] - perpX * halfWidth, rootPt[1], rootPt[2] - perpZ * halfWidth, 0, 0.05, baseShade],
      [rootPt[0] + perpX * halfWidth, rootPt[1], rootPt[2] + perpZ * halfWidth, 1, 0.05, baseShade],
      [
        rootPt[0] + fwdX * length - perpX * halfWidth * 0.92,
        rootPt[1] + fwdY * length,
        rootPt[2] + fwdZ * length - perpZ * halfWidth * 0.92,
        0,
        0.96,
        tipShade,
      ],
      [
        rootPt[0] + fwdX * length + perpX * halfWidth * 0.92,
        rootPt[1] + fwdY * length,
        rootPt[2] + fwdZ * length + perpZ * halfWidth * 0.92,
        1,
        0.96,
        tipShade,
      ],
    ];
    for (const [px, py, pz, u, v, sh] of pts) {
      positions.push(px, py, pz);
      normals.push(nx * nInv, ny * nInv, nz * nInv);
      colors.push(sh * 0.72, sh * 0.98, sh * 0.78, 1);
      uvs.push(u, v);
    }
    indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  };

  for (let tier = 0; tier < TIERS.length; tier++) {
    const [tierY, reach, droopScale] = TIERS[tier];
    const axisX = Math.sin(phase + tier * 0.92) * 0.16 + tier * 0.04;
    const axisZ = Math.cos(phase * 0.8 + tier * 0.75) * 0.12;
    const frondCount = Math.max(5, 8 - Math.floor(tier * 0.5));
    for (let f = 0; f < frondCount; f++) {
      const ang = phase + tier * 0.61 + (f / frondCount) * Math.PI * 2;
      const len = reach * (0.94 + branchGap(tier, f) * 0.24);
      const halfW = len * 0.44;
      const droopRad = 0.28 + 0.18 * droopScale;
      pushFrondCard(
        [axisX + Math.cos(ang) * 0.14, tierY + 0.18, axisZ + Math.sin(ang) * 0.14],
        ang,
        len,
        halfW,
        droopRad,
        0.34 + tier * 0.04,
        0.74 + tier * 0.045,
      );
    }
  }

  // Wind-bent terminal leader shoot above the top shelf.
  const leaderBase = coreRing(2.05, 0.28);
  const leaderTip: Pt = [0.38, 3.35, -0.09];
  for (let side = 0; side < CORE_SIDES; side++) {
    const next = (side + 1) % CORE_SIDES;
    pushTri(leaderBase[side], leaderBase[next], leaderTip, 0.54, 0.54, 0.98);
  }

  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.normals = normals;
  vertexData.colors = colors;
  vertexData.uvs = uvs;
  vertexData.indices = indices;
  const mesh = new Mesh(name, scene);
  vertexData.applyToMesh(mesh, false);
  return mesh;
}

/** Pine trunk with root flare, slight bend and bark-band vertex colors. */
export function pineTrunkMesh(scene: Scene, name: string, seed: number): Mesh {
  const height = 3.1;
  // M6: thicker, taller-reading trunk — in the before shots the canopy
  // sat on an invisible stick. Root flare below does the grounding.
  const trunk = MeshBuilder.CreateCylinder(
    name,
    { height, diameterTop: 0.24, diameterBottom: 0.64, tessellation: 8, subdivisions: 3 },
    scene,
  );
  const pos = trunk.getVerticesData(VertexBuffer.PositionKind);
  if (pos) {
    for (let i = 0; i < pos.length; i += 3) {
      const t = clamp01((pos[i + 1] + height / 2) / height);
      const flare = 1 + Math.pow(1 - t, 3) * 1.15; // root flare at base
      const ang = Math.atan2(pos[i + 2], pos[i]);
      const bark = 1 + fbm2D(Math.cos(ang) * 2.6 + seed, t * 3.2, 2) * 0.13;
      pos[i] = pos[i] * flare * bark + t * t * 0.3;
      pos[i + 2] = pos[i + 2] * flare * bark + t * t * 0.12;
    }
    trunk.updateVerticesData(VertexBuffer.PositionKind, pos);
  }
  trunk.convertToFlatShadedMesh();
  const flat = trunk.getVerticesData(VertexBuffer.PositionKind);
  if (flat) {
    const colors = new Float32Array((flat.length / 3) * 4);
    for (let v = 0; v < flat.length / 3; v++) {
      const x = flat[v * 3];
      const y = flat[v * 3 + 1];
      const z = flat[v * 3 + 2];
      const ang = Math.atan2(z, x);
      // Warm sunlit bark bands over dark fissures; bright enough to read
      // against the shadowed cut slope (albedo is a dark brown).
      const band = 0.85 + 0.65 * (Math.sin(ang * 7 + seed) * 0.5 + 0.5);
      const moss = clamp01(0.5 - (y + height / 2) / height) * 0.5;
      colors[v * 4] = band * (1.08 - moss * 0.3);
      colors[v * 4 + 1] = band * (0.94 + moss * 0.32);
      colors[v * 4 + 2] = band * (0.82 - moss * 0.12);
      colors[v * 4 + 3] = 1;
    }
    trunk.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
  }
  return trunk;
}

/**
 * Layered alpine juniper / rhododendron scrub (M11 rebuild).
 * Replaces the single displaced rock-blob with a multi-tiered splayed alpine
 * shrub: 4 overlapping radiating bough cushions + irregular outer foliage
 * sprays emerging from a dark grounded root collar. Still ONE merged mesh
 * per chunk for ThinInstancing (zero extra draw calls), with strong interior
 * shadow vs sunlit olive/ochre shoot-tip vertex colors.
 */
export function shrubMesh(scene: Scene, name: string, seed: number): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const phase = seed * 1.63;

  type Pt = readonly [number, number, number];
  const pushTri = (a: Pt, b: Pt, c: Pt, shadeA: number, shadeB: number, shadeC: number, dryBias = 0): void => {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const inv = 1 / Math.max(1e-6, Math.hypot(nx, ny, nz));
    nx *= inv;
    ny *= inv;
    nz *= inv;
    const base = positions.length / 3;
    const pts: Array<readonly [Pt, number]> = [[a, shadeA], [b, shadeB], [c, shadeC]];
    for (const [pt, shade] of pts) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(nx, ny, nz);
      const dry = clamp01(dryBias + fbm2D(pt[0] * 2.8 + seed, pt[2] * 2.8 - seed, 2) * 0.75 + 0.25);
      colors.push(
        shade * (0.54 + dry * 0.44),
        shade * (1.02 + dry * 0.08),
        shade * (0.60 - dry * 0.22),
        1,
      );
      uvs.push(
        0.5 + clamp(pt[0] * 0.11, -0.14, 0.14),
        0.46 + clamp01((pt[1] + 0.25) / 1.4) * 0.24,
      );
    }
    indices.push(base, base + 1, base + 2);
  };

  // Build 4 staggered alpine scrub bough cushions (broad low skirt, 2 offset mid
  // lobes, and an asymmetric top crown) so the shrub reads as layered foliage
  // rather than a round icosphere blob.
  const cushions: ReadonlyArray<{ ox: number; oy: number; oz: number; rx: number; ry: number; rz: number; dry: number }> = [
    { ox: 0, oy: 0.14, oz: 0, rx: 1.18, ry: 0.46, rz: 1.12, dry: 0.18 },
    { ox: Math.cos(phase) * 0.42, oy: 0.42, oz: Math.sin(phase) * 0.38, rx: 0.84, ry: 0.44, rz: 0.78, dry: 0.34 },
    { ox: Math.cos(phase + 2.25) * 0.46, oy: 0.36, oz: Math.sin(phase + 2.25) * 0.44, rx: 0.82, ry: 0.38, rz: 0.88, dry: 0.26 },
    { ox: Math.cos(phase + 4.3) * 0.24, oy: 0.68, oz: Math.sin(phase + 4.3) * 0.22, rx: 0.62, ry: 0.42, rz: 0.58, dry: 0.45 },
  ];

  const SIDES = 7;
  for (let ci = 0; ci < cushions.length; ci++) {
    const c = cushions[ci];
    const crown: Pt = [c.ox, c.oy + c.ry, c.oz];
    const root: Pt = [c.ox * 0.55, Math.min(-0.18, c.oy - c.ry * 0.75), c.oz * 0.55];
    const rim: Pt[] = [];
    const rimShade: number[] = [];
    for (let s = 0; s < SIDES; s++) {
      const ang = phase * 0.7 + ci * 1.1 + (s / SIDES) * Math.PI * 2;
      const spray = 0.78 + ((Math.sin(ang * 3 + seed + ci * 2.1) * 0.5 + 0.5) * 0.46);
      const lift = (Math.cos(ang * 2 - seed + ci) * 0.5 + 0.5) * 0.16;
      rim.push([
        c.ox + Math.cos(ang) * c.rx * spray,
        c.oy + lift,
        c.oz + Math.sin(ang) * c.rz * spray,
      ]);
      rimShade.push(0.58 + ci * 0.11 + lift * 0.75);
    }
    const topShade = 0.84 + ci * 0.09;
    for (let s = 0; s < SIDES; s++) {
      const next = (s + 1) % SIDES;
      // Lit upper foliage spray facets
      pushTri(rim[s], rim[next], crown, rimShade[s], rimShade[next], topShade, c.dry);
      // Shaded woody underside tapering cleanly into the ground (prevents slope floating)
      pushTri(rim[next], rim[s], root, rimShade[next] * 0.55, rimShade[s] * 0.55, 0.26, 0);
    }
  }

  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.normals = normals;
  vertexData.colors = colors;
  vertexData.uvs = uvs;
  vertexData.indices = indices;
  const mesh = new Mesh(name, scene);
  vertexData.applyToMesh(mesh, false);
  return mesh;
}

/**
 * Grass tuft (M6): 5 crossed tapered blade cards with outward bend.
 * Taller/wider and far brighter than M5 (straw tips up to ~2.4x
 * multiplier over the dark shrub albedo) so roadside cover reads at
 * driving distance instead of disappearing. 40 triangles, double-sided
 * material, local origin at ground, height ~0.85 m.
 */
export function grassTuftMesh(scene: Scene, name: string, seed: number): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cards = 5;
  const rows = 3;
  const height = 0.85;
  for (let card = 0; card < cards; card++) {
    const ang = (card / cards) * Math.PI + seed * 0.37;
    const dirX = Math.cos(ang);
    const dirZ = Math.sin(ang);
    const bend = 0.16 + ((card * 29 + Math.floor(seed * 10)) % 10) * 0.02;
    const cardH = height * (0.82 + ((card * 17 + Math.floor(seed * 7)) % 10) * 0.035);
    const base = positions.length / 3;
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const halfW = 0.42 * (1 - t * 0.8) * (1 - t * t * 0.25);
      const y = t * cardH;
      const lean = bend * t * t;
      for (const sideSign of [-1, 1]) {
        positions.push(
          dirX * sideSign * halfW + dirZ * lean,
          y,
          dirZ * sideSign * halfW - dirX * lean,
        );
        normals.push(0, 1, 0); // soft sky-lit cards, no harsh facets
        const shade = 0.35 + t * 0.55;
        colors.push(shade * (0.72 + t * 0.3), shade * 0.92, shade * (0.5 - t * 0.1), 1);
        uvs.push(sideSign * 0.5 + 0.5, t);
      }
    }
    for (let row = 0; row < rows; row++) {
      const a = base + row * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.normals = normals;
  vertexData.colors = colors;
  vertexData.uvs = uvs;
  vertexData.indices = indices;
  const mesh = new Mesh(name, scene);
  vertexData.applyToMesh(mesh, false);
  return mesh;
}

interface ShadowCasterSink {
  addShadowCaster?: (mesh: Mesh, includeDescendants?: boolean) => unknown;
  removeShadowCaster?: (mesh: Mesh, includeDescendants?: boolean) => unknown;
}

/**
 * Register prop meshes as shadow casters on whatever shadow generators the
 * scene lights currently own (preset-gated upstream: no generator / shadows
 * disabled => no-op). Returns an unregister function for chunk disposal.
 * Note: if the graphics preset recreates the generator later, SkyAndDayNight
 * only re-registers casters it knows about, so chunk props need the parent
 * wiring (metadata.castShadow) to survive preset switches.
 */
export function registerPropShadowCasters(scene: Scene, meshes: readonly Mesh[]): () => void {
  const casters = meshes.filter(
    (m) => (m.metadata as { castShadow?: boolean } | null)?.castShadow === true,
  );
  if (casters.length === 0 || !scene.shadowsEnabled) return () => undefined;
  const sinks = new Set<ShadowCasterSink>();
  for (const light of scene.lights) {
    const gen = light.getShadowGenerator() as ShadowCasterSink | null;
    if (gen) sinks.add(gen);
    const gens = light.getShadowGenerators();
    if (gens) {
      for (const g of gens.values()) {
        if (g) sinks.add(g as ShadowCasterSink);
      }
    }
  }
  for (const sink of sinks) {
    for (const mesh of casters) sink.addShadowCaster?.(mesh, false);
  }
  return () => {
    for (const sink of sinks) {
      for (const mesh of casters) sink.removeShadowCaster?.(mesh, false);
    }
  };
}

/**
 * Saguaro-style desert cactus (M8 desert level): ribbed main column with
 * two bent arms, built as one merged vertex-colored mesh for thin
 * instancing. Local origin at ground, ~3.4 m tall at scale 1.
 */
export function cactusMesh(scene: Scene, name: string, seed: number): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const phase = seed * 1.91;
  const addColumn = (
    cx: number, cy: number, cz: number,
    radius: number, height: number, tiltZ: number,
  ): void => {
    const SIDES = 9;
    const RINGS = 4;
    const base = positions.length / 3;
    for (let ring = 0; ring <= RINGS; ring++) {
      const v = ring / RINGS;
      const y = cy + v * height;
      const taper = 1 - Math.pow(Math.max(0, v - 0.82) / 0.18, 2) * 0.55;
      const bendX = Math.sin(v * Math.PI * 0.5) * tiltZ * height * 0.22;
      for (let side = 0; side < SIDES; side++) {
        const ang = phase + (side / SIDES) * Math.PI * 2;
        const rib = 1 + Math.sin(ang * 9) * 0.07;
        const rx = Math.cos(ang) * radius * rib * taper;
        const rz = Math.sin(ang) * radius * rib * taper;
        positions.push(cx + rx + bendX, y, cz + rz);
        normals.push(Math.cos(ang), 0.25, Math.sin(ang));
        const shade = 0.55 + v * 0.4 + Math.sin(ang * 9) * 0.08;
        colors.push(shade * 0.62, shade * 1.05, shade * 0.58, 1);
        uvs.push(side / SIDES, v);
      }
    }
    for (let ring = 0; ring < RINGS; ring++) {
      for (let side = 0; side < SIDES; side++) {
        const a = base + ring * SIDES + side;
        const b = base + ring * SIDES + ((side + 1) % SIDES);
        const c = a + SIDES;
        const d = b + SIDES;
        indices.push(a, c, b, b, c, d);
      }
    }
    // Crown cap.
    const capIdx = positions.length / 3;
    positions.push(cx + Math.sin(Math.PI * 0.5) * tiltZ * height * 0.22, cy + height + radius * 0.35, cz);
    normals.push(0, 1, 0);
    colors.push(0.72, 1.18, 0.66, 1);
    uvs.push(0.5, 1);
    const topRing = base + RINGS * SIDES;
    for (let side = 0; side < SIDES; side++) {
      indices.push(topRing + side, capIdx, topRing + ((side + 1) % SIDES));
    }
  };
  addColumn(0, -0.25, 0, 0.34, 3.55, 0.06);
  // Arms: short horizontal stub implied by an offset, upward column.
  addColumn(0.52, 1.55, 0.08, 0.21, 1.5, 0.12);
  addColumn(-0.5, 1.95, -0.06, 0.19, 1.25, -0.1);
  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.normals = normals;
  vertexData.colors = colors;
  vertexData.uvs = uvs;
  vertexData.indices = indices;
  const mesh = new Mesh(name, scene);
  vertexData.applyToMesh(mesh, false);
  return mesh;
}

/**
 * Multi-cluster broadleaf canopy (M11 rebuild for monsoon/autumn levels):
 * Fuses 4 asymmetric foliage bough domes with deep interior shade clefts
 * and dappled sunlit outer leaves — breaks up the single-ball silhouette
 * while keeping ONE ThinInstance template mesh per chunk.
 */
export function broadleafCanopyMesh(scene: Scene, name: string, seed: number): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const phase = seed * 1.47;

  type Pt = readonly [number, number, number];
  const pushTri = (a: Pt, b: Pt, c: Pt, shadeA: number, shadeB: number, shadeC: number): void => {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const inv = 1 / Math.max(1e-6, Math.hypot(nx, ny, nz));
    nx *= inv;
    ny *= inv;
    nz *= inv;
    const base = positions.length / 3;
    const pts: Array<readonly [Pt, number]> = [[a, shadeA], [b, shadeB], [c, shadeC]];
    for (const [pt, shade] of pts) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(nx, ny, nz);
      const warm = clamp01(fbm2D(pt[0] * 0.72 + seed, pt[2] * 0.72 - seed, 2) * 1.4 + 0.42);
      colors.push(
        shade * (0.72 + warm * 0.56),
        shade * (0.95 + warm * 0.14),
        shade * (0.60 - warm * 0.24),
        1,
      );
      uvs.push(0.5 + pt[0] * 0.18, clamp01((pt[1] + 1.4) / 3.8));
    }
    indices.push(base, base + 1, base + 2);
  };

  const lobes: ReadonlyArray<{ ox: number; oy: number; oz: number; rx: number; ry: number; rz: number }> = [
    { ox: 0, oy: 0.42, oz: 0, rx: 2.35, ry: 1.55, rz: 2.15 },
    { ox: Math.cos(phase) * 1.38, oy: -0.04, oz: Math.sin(phase) * 1.25, rx: 1.75, ry: 1.15, rz: 1.65 },
    { ox: Math.cos(phase + 2.1) * 1.42, oy: 0.12, oz: Math.sin(phase + 2.1) * 1.32, rx: 1.68, ry: 1.22, rz: 1.58 },
    { ox: Math.cos(phase + 4.2) * 1.22, oy: -0.18, oz: Math.sin(phase + 4.2) * 1.18, rx: 1.62, ry: 1.04, rz: 1.55 },
  ];

  const SIDES = 8;
  for (let li = 0; li < lobes.length; li++) {
    const l = lobes[li];
    const upperRing: Pt[] = [];
    const lowerRing: Pt[] = [];
    const upperShade: number[] = [];
    const top: Pt = [l.ox, l.oy + l.ry, l.oz];
    const bottom: Pt = [l.ox * 0.65, l.oy - l.ry * 0.62, l.oz * 0.65];

    for (let s = 0; s < SIDES; s++) {
      const ang = phase * 0.6 + li * 0.9 + (s / SIDES) * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const n = 1 + fbm2D(cosA * 1.6 + seed + li, sinA * 1.6 - seed, 2) * 0.24;
      upperRing.push([
        l.ox + cosA * l.rx * 0.74 * n,
        l.oy + l.ry * 0.56,
        l.oz + sinA * l.rz * 0.74 * n,
      ]);
      lowerRing.push([
        l.ox + cosA * l.rx * n,
        l.oy - l.ry * 0.14 + Math.sin(ang * 2 + seed) * 0.14,
        l.oz + sinA * l.rz * n,
      ]);
      upperShade.push(0.76 + (l.oy > 0.1 ? 0.14 : 0.04) + Math.max(0, sinA) * 0.12);
    }

    const topShade = 0.96 + (li === 0 ? 0.14 : 0.04);
    for (let s = 0; s < SIDES; s++) {
      const next = (s + 1) % SIDES;
      pushTri(upperRing[s], upperRing[next], top, upperShade[s], upperShade[next], topShade);
      pushTri(lowerRing[s], lowerRing[next], upperRing[s], 0.56, 0.56, upperShade[s]);
      pushTri(lowerRing[next], upperRing[next], upperRing[s], 0.56, upperShade[next], upperShade[s]);
      pushTri(lowerRing[next], lowerRing[s], bottom, 0.42, 0.42, 0.26);
    }
  }

  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.normals = normals;
  vertexData.colors = colors;
  vertexData.uvs = uvs;
  vertexData.indices = indices;
  const mesh = new Mesh(name, scene);
  vertexData.applyToMesh(mesh, false);
  return mesh;
}
