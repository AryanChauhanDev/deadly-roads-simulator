import '@babylonjs/core/Meshes/thinInstanceMesh';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { LevelSpec, RoadSample, Vec3 } from '../schemas/index.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import { innerSideSign } from './HeroRouteDetail.ts';
import type { MountainHeightField } from './MountainHeightField.ts';
import type { ProceduralPBRMaterials } from './ProceduralPBRMaterials.ts';
import type { RoadGraphSampler } from './RoadGraphSampler.ts';

/**
 * Signature level props (M8 Track B): the structures that make each level
 * read as itself at driving distance — border checkpoint gate/watchtower/
 * barriers, desert water tank + ramadas, snow poles, monsoon waterfalls,
 * autumn split-rail fences, night delineators + lamps.
 *
 * Built once per boot as a handful of thin-instance meshes (boxes,
 * cylinders, cones, planes) under one root registered with the floating
 * origin manager. Visual only: nothing blocks the driving shelf (gate
 * barrier arms are raised, blocks sit beyond the shoulder), no colliders,
 * no guardrails. All designs are original; flags are plain pennants.
 */

export interface LevelPropsResult {
  root: TransformNode;
  meshes: Mesh[];
  instanceCount: number;
  dispose: () => void;
}

type Rgb = readonly [number, number, number];

class PropCollector {
  readonly boxes: Matrix[] = [];
  readonly boxColors: number[] = [];
  readonly cyls: Matrix[] = [];
  readonly cylColors: number[] = [];
  readonly cones: Matrix[] = [];
  readonly coneColors: number[] = [];
  readonly planes: Matrix[] = [];
  readonly planeColors: number[] = [];

  constructor(private readonly origin: Vec3) {}

  private push(list: Matrix[], colors: number[], m: Matrix, c: Rgb): void {
    list.push(m);
    colors.push(c[0], c[1], c[2], 1);
  }
  private compose(
    x: number, y: number, z: number,
    sx: number, sy: number, sz: number,
    yaw: number, tilt = 0, roll = 0,
  ): Matrix {
    return Matrix.Compose(
      new Vector3(sx, sy, sz),
      Quaternion.FromEulerAngles(tilt, yaw, roll),
      new Vector3(x - this.origin.x, y - this.origin.y, z - this.origin.z),
    );
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, c: Rgb, tilt = 0, roll = 0): void {
    this.push(this.boxes, this.boxColors, this.compose(x, y, z, sx, sy, sz, yaw, tilt, roll), c);
  }
  cyl(x: number, y: number, z: number, diameter: number, height: number, c: Rgb, yaw = 0, tilt = 0, roll = 0): void {
    this.push(this.cyls, this.cylColors, this.compose(x, y, z, diameter, height, diameter, yaw, tilt, roll), c);
  }
  cone(x: number, y: number, z: number, diameter: number, height: number, c: Rgb, yaw = 0): void {
    this.push(this.cones, this.coneColors, this.compose(x, y, z, diameter, height, diameter, yaw), c);
  }
  plane(x: number, y: number, z: number, w: number, h: number, yaw: number, c: Rgb, tilt = 0): void {
    this.push(this.planes, this.planeColors, this.compose(x, y, z, w, h, 1, yaw, tilt), c);
  }
  get count(): number {
    return this.boxes.length + this.cyls.length + this.cones.length + this.planes.length;
  }
}

const WHITE: Rgb = [2.0, 1.96, 1.88];
const RUST: Rgb = [1.75, 0.42, 0.24];
const TEAL: Rgb = [0.16, 0.85, 0.88];
const AMBER: Rgb = [1.95, 1.25, 0.32];
const TIMBER: Rgb = [0.62, 0.44, 0.28];
const DARK_TIMBER: Rgb = [0.42, 0.3, 0.19];
const CONCRETE: Rgb = [1.15, 1.12, 1.05];
const OLIVE: Rgb = [0.52, 0.58, 0.34];
const SANDBAG: Rgb = [0.95, 0.85, 0.62];

interface Ctx {
  level: LevelSpec;
  road: RoadGraphSampler;
  height: MountainHeightField;
  props: PropCollector;
  lamps: Array<{ pos: Vec3; color: Color3; intensity: number; range: number }>;
}

function groundY(ctx: Ctx, x: number, z: number, fallback: number): number {
  const info = ctx.height.sampleSurfaceInfo(x, z);
  return info.isRoad ? fallback : info.height;
}

/** Offset a road sample laterally (side: +1 right, -1 left). */
function offsetSample(s: RoadSample, side: number, dist: number, along = 0): { x: number; z: number } {
  return {
    x: s.worldPos.x + s.right.x * side * dist + s.tangent.x * along,
    z: s.worldPos.z + s.right.z * side * dist + s.tangent.z * along,
  };
}
function yawOf(s: RoadSample): number {
  return Math.atan2(s.tangent.x, s.tangent.z);
}
function innerSign(s: RoadSample): number {
  const inner = innerSideSign(s.cliffSide);
  return inner === 0 ? -1 : inner;
}

/** Striped checkpoint post: alternating rust/white bands. */
function stripedPost(ctx: Ctx, x: number, baseY: number, z: number, yaw: number, height: number, girth = 0.42): void {
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const h = height / bands;
    ctx.props.box(x, baseY + h * (i + 0.5), z, girth, h, girth, yaw, i % 2 === 0 ? RUST : WHITE);
  }
  ctx.props.box(x, baseY + height + 0.12, z, girth + 0.22, 0.24, girth + 0.22, yaw, CONCRETE);
}

/** Raised striped barrier arm pivoting from a post (never blocks the road). */
function raisedBarrierArm(ctx: Ctx, s: RoadSample, side: number): void {
  const yaw = yawOf(s);
  const pivot = offsetSample(s, side, s.widthM / 2 + 1.05);
  const baseY = groundY(ctx, pivot.x, pivot.z, s.worldPos.y);
  ctx.props.box(pivot.x, baseY + 0.55, pivot.z, 0.55, 1.1, 0.55, yaw, OLIVE);
  // Arm angled up ~62 degrees toward the road centre, striped segments.
  const armLen = s.widthM + 0.6;
  const ang = 1.08;
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6;
    const reach = Math.cos(ang) * armLen * t;
    const p = offsetSample(s, side, s.widthM / 2 + 1.05 - reach);
    ctx.props.box(
      p.x, baseY + 1.05 + Math.sin(ang) * armLen * t, p.z,
      armLen / 6, 0.16, 0.16, yaw + Math.PI / 2, i % 2 === 0 ? RUST : WHITE, 0, side * ang,
    );
  }
}

function watchtower(ctx: Ctx, s: RoadSample): void {
  const inner = innerSign(s);
  const yaw = yawOf(s);
  const c = offsetSample(s, inner, s.widthM / 2 + 10.5, 6);
  const baseY = groundY(ctx, c.x, c.z, s.worldPos.y);
  const legH = 6.4;
  for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]] as const) {
    const wx = c.x + s.right.x * lx + s.tangent.x * lz;
    const wz = c.z + s.right.z * lx + s.tangent.z * lz;
    const gy = groundY(ctx, wx, wz, baseY);
    ctx.props.box(wx, (gy + baseY + legH) / 2, wz, 0.3, legH + (baseY - gy) + 0.6, 0.3, yaw, DARK_TIMBER,
      lz * 0.045, -lx * 0.045);
  }
  // Cross braces on both axes + platform + parapet rim + cabin + roof eaves.
  ctx.props.box(c.x, baseY + legH * 0.45, c.z, 3.4, 0.18, 0.18, yaw, TIMBER, 0, 0.5);
  ctx.props.box(c.x, baseY + legH * 0.45, c.z, 3.4, 0.18, 0.18, yaw, TIMBER, 0, -0.5);
  ctx.props.box(c.x, baseY + legH * 0.45, c.z, 0.18, 0.18, 3.4, yaw, TIMBER, 0.5, 0);
  ctx.props.box(c.x, baseY + legH * 0.45, c.z, 0.18, 0.18, 3.4, yaw, TIMBER, -0.5, 0);
  ctx.props.box(c.x, baseY + legH + 0.12, c.z, 4.5, 0.24, 4.5, yaw, TIMBER);
  ctx.props.box(c.x, baseY + legH + 0.52, c.z, 4.35, 0.14, 4.35, yaw, DARK_TIMBER);
  ctx.props.box(c.x, baseY + legH + 1.25, c.z, 3.5, 2.0, 3.5, yaw, [1.55, 1.42, 1.2]);
  const face = offsetSample(s, inner, s.widthM / 2 + 10.5 - 1.78, 6);
  ctx.props.box(face.x, baseY + legH + 1.55, face.z, 3.0, 0.85, 0.1, yaw, [0.16, 0.24, 0.34]);
  ctx.props.box(c.x, baseY + legH + 2.32, c.z, 4.4, 0.18, 4.4, yaw, DARK_TIMBER);
  ctx.props.cone(c.x, baseY + legH + 3.15, c.z, 5.6, 1.75, [0.48, 0.3, 0.2], yaw + Math.PI / 4);
  // Flag pole + pennant on the roof.
  ctx.props.cyl(c.x, baseY + legH + 4.6, c.z, 0.09, 2.6, CONCRETE);
  ctx.props.plane(c.x + s.tangent.x * 0.75, baseY + legH + 5.55, c.z + s.tangent.z * 0.75,
    1.5, 0.85, yaw + Math.PI / 2, TEAL);
  ctx.lamps.push({
    pos: { x: c.x, y: baseY + legH + 1.6, z: c.z },
    color: new Color3(1, 0.82, 0.55), intensity: 26, range: 42,
  });
}

function checkpointGate(ctx: Ctx, segmentId: string, sNorm: number, full: boolean): void {
  const s = ctx.road.sampleSegment(segmentId, sNorm);
  const yaw = yawOf(s);
  for (const side of [-1, 1]) {
    const p = offsetSample(s, side, s.widthM / 2 + 1.35);
    stripedPost(ctx, p.x, groundY(ctx, p.x, p.z, s.worldPos.y) - 0.15, p.z, yaw, full ? 5.6 : 3.4);
  }
  if (full) {
    // Overhead beam + sign board + pennant row.
    const beamY = s.worldPos.y + 5.75;
    ctx.props.box(s.worldPos.x, beamY, s.worldPos.z, s.widthM + 3.4, 0.42, 0.42, yaw + Math.PI / 2, DARK_TIMBER);
    ctx.props.box(s.worldPos.x, beamY - 0.85, s.worldPos.z, Math.min(4.6, s.widthM + 1.6), 1.05, 0.12,
      yaw + Math.PI / 2, TEAL);
    ctx.props.box(
      s.worldPos.x - s.tangent.x * 0.09, beamY - 0.85, s.worldPos.z - s.tangent.z * 0.09,
      Math.min(4.2, s.widthM + 1.2), 0.62, 0.06, yaw + Math.PI / 2, WHITE,
    );
    const pennants: Rgb[] = [TEAL, WHITE, AMBER, RUST, TEAL, WHITE, AMBER];
    for (let i = 0; i < pennants.length; i++) {
      const t = (i / (pennants.length - 1) - 0.5) * (s.widthM + 2.6);
      const p = offsetSample(s, 1, t);
      ctx.props.plane(p.x, beamY - 0.55, p.z, 0.52, 0.66, yaw + Math.PI / 2, pennants[i]);
    }
    watchtower(ctx, s);
    // Sandbag rows + striped blocks flanking the approach (off-shelf).
    const inner = innerSign(s);
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 7; i++) {
        const p = offsetSample(s, inner, s.widthM / 2 + 2.6 + row * 0.42, -6 + i * 0.95);
        ctx.props.box(p.x, groundY(ctx, p.x, p.z, s.worldPos.y) + 0.18 + row * 0.3, p.z,
          0.9, 0.32, 0.44, yaw, SANDBAG);
      }
    }
    for (const along of [-11, 11]) {
      const p = offsetSample(s, -inner, s.widthM / 2 + 1.15, along);
      const gy = groundY(ctx, p.x, p.z, s.worldPos.y);
      ctx.props.box(p.x, gy + 0.42, p.z, 1.7, 0.84, 0.6, yaw, CONCRETE);
      ctx.props.box(p.x, gy + 0.68, p.z, 1.74, 0.3, 0.64, yaw, RUST);
    }
    // Guard hut with lit window on the inner side.
    const hut = offsetSample(s, inner, s.widthM / 2 + 5.2, -4);
    const hutY = groundY(ctx, hut.x, hut.z, s.worldPos.y);
    ctx.props.box(hut.x, hutY + 1.35, hut.z, 3.4, 2.7, 4.2, yaw, [1.6, 1.48, 1.26]);
    ctx.props.box(hut.x, hutY + 2.95, hut.z, 3.9, 0.22, 4.7, yaw, OLIVE, 0, inner * 0.1);
    const win = offsetSample(s, inner, s.widthM / 2 + 3.45, -4);
    ctx.props.box(win.x, hutY + 1.7, win.z, 0.1, 0.9, 2.2, yaw, [2.3, 1.6, 0.7]);
    ctx.lamps.push({
      pos: { x: hut.x, y: hutY + 3.4, z: hut.z },
      color: new Color3(1, 0.85, 0.6), intensity: 30, range: 46,
    });
  }
  raisedBarrierArm(ctx, s, innerSign(s));
}

function edgePosts(
  ctx: Ctx,
  spacingM: number,
  make: (s: RoadSample, side: number) => void,
): void {
  for (const segId of ['seg-main-01', 'seg-main-02', 'seg-main-03', 'seg-main-04', 'seg-main-05']) {
    const len = ctx.road.getSegmentActualLengthM(segId);
    const count = Math.floor(len / spacingM);
    for (let i = 1; i < count; i++) {
      const s = ctx.road.sampleSegment(segId, i / count);
      make(s, -1);
      make(s, 1);
    }
  }
}

function buildBorder(ctx: Ctx): void {
  checkpointGate(ctx, 'seg-main-03', 0.5, true);
  checkpointGate(ctx, 'seg-main-01', 0.86, false);
  checkpointGate(ctx, 'seg-main-05', 0.42, false);
}

function buildDesert(ctx: Ctx): void {
  // Water tank on a timber stand at the shelter node + ramada shades.
  const shelter = ctx.road.sampleSegment('seg-main-03', 0.92);
  const inner = innerSign(shelter);
  const tank = offsetSample(shelter, inner, shelter.widthM / 2 + 8.5);
  const tankY = groundY(ctx, tank.x, tank.z, shelter.worldPos.y);
  for (const [lx, lz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]] as const) {
    ctx.props.box(tank.x + lx, tankY + 2.2, tank.z + lz, 0.28, 4.6, 0.28, 0, DARK_TIMBER);
  }
  // Cross-bracing and timber deck platform under the desert water tank
  ctx.props.box(tank.x, tankY + 2.1, tank.z, 3.2, 0.16, 0.16, 0, TIMBER, 0, 0.56);
  ctx.props.box(tank.x, tankY + 2.1, tank.z, 3.2, 0.16, 0.16, 0, TIMBER, 0, -0.56);
  ctx.props.box(tank.x, tankY + 4.48, tank.z, 3.9, 0.24, 3.9, 0, TIMBER);
  ctx.props.cyl(tank.x, tankY + 6.1, tank.z, 3.6, 3.2, [1.5, 1.42, 1.3]);
  ctx.props.cone(tank.x, tankY + 8.35, tank.z, 4.1, 1.3, RUST);
  for (const [segId, sNorm] of [['seg-main-01', 0.4], ['seg-main-02', 0.55], ['seg-main-04', 0.45]] as const) {
    const s = ctx.road.sampleSegment(segId, sNorm);
    const side = innerSign(s);
    const c = offsetSample(s, side, s.widthM / 2 + 5.5);
    const gy = groundY(ctx, c.x, c.z, s.worldPos.y);
    const yaw = yawOf(s);
    for (const [lx, lz] of [[-2, -2.4], [2, -2.4], [-2, 2.4], [2, 2.4]] as const) {
      const wx = c.x + s.right.x * lx + s.tangent.x * lz;
      const wz = c.z + s.right.z * lx + s.tangent.z * lz;
      ctx.props.box(wx, gy + 1.35, wz, 0.16, 2.7, 0.16, yaw, TIMBER);
    }
    ctx.props.box(c.x, gy + 2.85, c.z, 5.2, 0.14, 6.2, yaw, [1.7, 1.35, 0.85], 0, side * 0.08);
    ctx.props.box(c.x, gy + 0.5, c.z, 1.1, 1.0, 3.4, yaw, [0.95, 0.72, 0.48]);
  }
  // Route marker posts with amber reflectors.
  edgePosts(ctx, 95, (s, side) => {
    if (side < 0) return;
    const p = offsetSample(s, side, s.widthM / 2 + 1.1);
    const gy = groundY(ctx, p.x, p.z, s.worldPos.y);
    if (gy < s.worldPos.y - 2.5) return;
    ctx.props.box(p.x, gy + 0.55, p.z, 0.16, 1.1, 0.16, yawOf(s), CONCRETE);
    ctx.props.box(p.x, gy + 1.02, p.z, 0.2, 0.24, 0.2, yawOf(s), AMBER);
  });
}

function buildSnow(ctx: Ctx): void {
  // Orange-tipped snow poles marking both shelf edges through the white.
  edgePosts(ctx, 52, (s, side) => {
    const p = offsetSample(s, side, s.widthM / 2 + 0.95);
    const gy = groundY(ctx, p.x, p.z, s.worldPos.y);
    if (gy < s.worldPos.y - 3) return;
    ctx.props.cyl(p.x, gy + 1.15, p.z, 0.11, 2.5, [1.9, 0.62, 0.14]);
    ctx.props.box(p.x, gy + 2.28, p.z, 0.3, 0.34, 0.06, yawOf(s) + Math.PI / 2, WHITE);
  });
  // Refuge hut with steep snow-shedding roof at the shelter.
  const s = ctx.road.sampleSegment('seg-main-03', 0.9);
  const inner = innerSign(s);
  const hut = offsetSample(s, inner, s.widthM / 2 + 7.5);
  const hy = groundY(ctx, hut.x, hut.z, s.worldPos.y);
  const yaw = yawOf(s);
  ctx.props.box(hut.x, hy + 1.5, hut.z, 4.6, 3.0, 6.0, yaw, [0.72, 0.5, 0.34]);
  // Stone plinth + timber ridge beam + stovepipe chimney on the snow refuge hut
  ctx.props.box(hut.x, hy + 0.32, hut.z, 5.1, 0.72, 6.5, yaw, CONCRETE);
  ctx.props.box(hut.x, hy + 4.86, hut.z, 0.24, 0.28, 7.0, yaw, DARK_TIMBER);
  ctx.props.cyl(hut.x + s.tangent.x * 1.4, hy + 5.1, hut.z + s.tangent.z * 1.4, 0.26, 1.65, [0.32, 0.34, 0.38]);
  for (const sideSign of [-1, 1]) {
    const p = offsetSample(s, inner, s.widthM / 2 + 7.5 + sideSign * 1.35);
    ctx.props.box(p.x, hy + 3.85, p.z, 3.1, 0.18, 6.8, yaw, [1.85, 1.9, 1.98], 0, sideSign * 0.72);
  }
  const win = offsetSample(s, inner, s.widthM / 2 + 5.15);
  ctx.props.box(win.x, hy + 1.8, win.z, 0.1, 0.9, 2.4, yaw, [2.4, 1.7, 0.75]);
  ctx.lamps.push({
    pos: { x: hut.x, y: hy + 3.2, z: hut.z },
    color: new Color3(1, 0.84, 0.58), intensity: 26, range: 44,
  });
}

function buildMonsoon(ctx: Ctx): void {
  // Waterfalls sheeting off the inner cut wall + foam pools at their feet.
  const falls: Array<[string, number, number]> = [
    ['seg-main-01', 0.34, 15], ['seg-main-02', 0.3, 19], ['seg-main-02', 0.72, 13],
    ['seg-main-03', 0.42, 21], ['seg-main-04', 0.58, 16],
  ];
  for (const [segId, sNorm, fallH] of falls) {
    const s = ctx.road.sampleSegment(segId, sNorm);
    const inner = innerSign(s);
    const top = offsetSample(s, inner, s.widthM / 2 + 7.5);
    const topY = groundY(ctx, top.x, top.z, s.worldPos.y + fallH);
    const sheetH = Math.max(7, Math.min(fallH + 6, topY - s.worldPos.y + 5));
    const mid = offsetSample(s, inner, s.widthM / 2 + 4.6);
    ctx.props.plane(mid.x, s.worldPos.y + sheetH / 2 - 0.4, mid.z,
      2.6 + (fallH % 3) * 0.7, sheetH, yawOf(s) + Math.PI / 2, [1.02, 1.18, 1.24], inner * 0.16);
    const pool = offsetSample(s, inner, s.widthM / 2 + 2.6);
    ctx.props.cyl(pool.x, groundY(ctx, pool.x, pool.z, s.worldPos.y) + 0.1, pool.z,
      4.6, 0.18, [1.5, 1.65, 1.66]);
  }
}

function buildAutumn(ctx: Ctx): void {
  // Split-rail fences along inner-side stretches + leaf drifts at edges.
  for (const [segId, from, to] of [
    ['seg-main-01', 0.15, 0.55], ['seg-main-02', 0.2, 0.7],
    ['seg-main-03', 0.25, 0.75], ['seg-main-04', 0.3, 0.8],
  ] as const) {
    const len = ctx.road.getSegmentActualLengthM(segId);
    const posts = Math.floor(((to - from) * len) / 3.4);
    let prev: { x: number; y: number; z: number } | null = null;
    for (let i = 0; i <= posts; i++) {
      const s = ctx.road.sampleSegment(segId, from + (to - from) * (i / posts));
      const inner = innerSign(s);
      const p = offsetSample(s, inner, s.widthM / 2 + 1.7);
      const gy = groundY(ctx, p.x, p.z, s.worldPos.y);
      if (gy < s.worldPos.y - 2.2 || gy > s.worldPos.y + 3.2) { prev = null; continue; }
      ctx.props.box(p.x, gy + 0.55, p.z, 0.16, 1.25, 0.16, yawOf(s), DARK_TIMBER, 0, (i % 3 - 1) * 0.05);
      if (prev) {
        const mx = (prev.x + p.x) / 2;
        const mz = (prev.z + p.z) / 2;
        const my = (prev.y + gy) / 2;
        const railYaw = Math.atan2(p.x - prev.x, p.z - prev.z);
        const railLen = Math.hypot(p.x - prev.x, p.z - prev.z) + 0.25;
        for (const h of [0.55, 0.95]) {
          ctx.props.box(mx, my + h, mz, 0.09, 0.13, railLen, railYaw, TIMBER);
        }
      }
      prev = { x: p.x, y: gy, z: p.z };
    }
  }
  edgePosts(ctx, 68, (s, side) => {
    const p = offsetSample(s, side, s.widthM / 2 + 0.85);
    const gy = groundY(ctx, p.x, p.z, s.worldPos.y);
    if (gy < s.worldPos.y - 1.6) return;
    ctx.props.cyl(p.x, gy + 0.12, p.z, 1.7, 0.26, [1.75, 0.85, 0.3]);
  });
}

function buildNight(ctx: Ctx): void {
  // Reflective delineators both edges + lamp posts at nodes.
  edgePosts(ctx, 46, (s, side) => {
    const p = offsetSample(s, side, s.widthM / 2 + 0.9);
    const gy = groundY(ctx, p.x, p.z, s.worldPos.y);
    if (gy < s.worldPos.y - 2.6) return;
    ctx.props.box(p.x, gy + 0.45, p.z, 0.13, 0.95, 0.13, yawOf(s), [0.85, 0.88, 0.92]);
    ctx.props.box(p.x, gy + 0.88, p.z, 0.19, 0.22, 0.19, yawOf(s),
      side > 0 ? [2.6, 0.5, 0.35] : [2.5, 2.45, 2.3]);
  });
  for (const [segId, sNorm] of [
    ['seg-main-01', 0.03], ['seg-main-03', 0.95], ['seg-main-05', 0.96],
  ] as const) {
    const s = ctx.road.sampleSegment(segId, sNorm);
    const inner = innerSign(s);
    const p = offsetSample(s, inner, s.widthM / 2 + 2.2);
    const gy = groundY(ctx, p.x, p.z, s.worldPos.y);
    ctx.props.cyl(p.x, gy + 2.6, p.z, 0.16, 5.4, [0.4, 0.44, 0.5]);
    const arm = offsetSample(s, inner, s.widthM / 2 + 1.15);
    ctx.props.box(arm.x, gy + 5.25, arm.z, 2.2, 0.14, 0.14, yawOf(s) + Math.PI / 2, [0.4, 0.44, 0.5]);
    const head = offsetSample(s, inner, s.widthM / 2 + 0.25);
    ctx.props.box(head.x, gy + 5.12, head.z, 0.55, 0.18, 0.34, yawOf(s), [2.7, 2.25, 1.45]);
    ctx.lamps.push({
      pos: { x: head.x, y: gy + 5.0, z: head.z },
      color: new Color3(1, 0.86, 0.62), intensity: 42, range: 58,
    });
  }
}

function buildHimalayan(ctx: Ctx): void {
  // Stacked mani-stone roadside cairns & wooden pass-marker poles on the
  // inner mountain shoulder only (zero cliff barriers, complements HeroRouteDetail).
  const cairnSpots: Array<[string, number]> = [
    ['seg-main-01', 0.24],
    ['seg-main-02', 0.58],
    ['seg-main-03', 0.42],
    ['seg-main-04', 0.66],
    ['seg-main-05', 0.72],
  ];
  for (const [segId, sNorm] of cairnSpots) {
    if (!ctx.road.getSegment(segId)) continue;
    const s = ctx.road.sampleSegment(segId, sNorm);
    const inner = innerSign(s);
    const p = offsetSample(s, inner, s.widthM / 2 + 2.35);
    const gy = groundY(ctx, p.x, p.z, s.worldPos.y);
    if (gy < s.worldPos.y - 2.0) continue;
    const yaw = yawOf(s);
    // 3-tier stacked alpine stone cairn + prayer pole
    ctx.props.box(p.x, gy + 0.28, p.z, 1.15, 0.56, 1.15, yaw, CONCRETE);
    ctx.props.box(p.x, gy + 0.76, p.z, 0.82, 0.44, 0.82, yaw + 0.25, [1.05, 1.0, 0.92]);
    ctx.props.box(p.x, gy + 1.16, p.z, 0.48, 0.36, 0.48, yaw - 0.18, WHITE);
    ctx.props.cyl(p.x, gy + 2.25, p.z, 0.08, 2.5, DARK_TIMBER);
    ctx.props.plane(
      p.x + s.tangent.x * 0.46, gy + 3.12, p.z + s.tangent.z * 0.46,
      0.85, 0.46, yaw + Math.PI / 2, AMBER,
    );
  }
}

export function buildLevelProps(
  scene: Scene,
  level: LevelSpec,
  road: RoadGraphSampler,
  height: MountainHeightField,
  materials: ProceduralPBRMaterials,
  originManager: FloatingOriginManager,
): LevelPropsResult {
  const root = new TransformNode(`level-props-${level.id}`, scene);
  const ctx: Ctx = {
    level, road, height,
    props: new PropCollector(originManager.getOriginOffset()),
    lamps: [],
  };
  switch (level.props) {
    case 'border': buildBorder(ctx); break;
    case 'desert': buildDesert(ctx); break;
    case 'snow': buildSnow(ctx); break;
    case 'monsoon': buildMonsoon(ctx); break;
    case 'autumn': buildAutumn(ctx); break;
    case 'night': buildNight(ctx); break;
    case 'himalayan': buildHimalayan(ctx); break;
  }

  const meshes: Mesh[] = [];
  const finish = (
    mesh: Mesh, matrices: Matrix[], colors: number[], castShadow: boolean,
  ): void => {
    if (matrices.length === 0) { mesh.dispose(); return; }
    for (const m of matrices) mesh.thinInstanceAdd(m);
    mesh.thinInstanceSetBuffer('color', new Float32Array(colors), 4);
    mesh.parent = root;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.metadata = { castShadow, heroRouteDetail: mesh.name };
    mesh.thinInstanceRefreshBoundingInfo();
    meshes.push(mesh);
  };

  const boxMesh = MeshBuilder.CreateBox('level-prop-boxes', { size: 1 }, scene);
  boxMesh.material = materials.boulderMaterial;
  finish(boxMesh, ctx.props.boxes, ctx.props.boxColors, false); // whole-route mesh: no shadow-map draw

  const cylMesh = MeshBuilder.CreateCylinder(
    'level-prop-cylinders', { height: 1, diameter: 1, tessellation: 10 }, scene,
  );
  cylMesh.material = materials.boulderMaterial;
  finish(cylMesh, ctx.props.cyls, ctx.props.cylColors, false);

  const coneMesh = MeshBuilder.CreateCylinder(
    'level-prop-cones', { height: 1, diameterTop: 0.04, diameterBottom: 1, tessellation: 4 }, scene,
  );
  coneMesh.material = materials.boulderMaterial;
  finish(coneMesh, ctx.props.cones, ctx.props.coneColors, false);

  if (ctx.props.planes.length > 0) {
    const planeMesh = MeshBuilder.CreatePlane(
      'level-prop-planes', { width: 1, height: 1, sideOrientation: Mesh.DOUBLESIDE }, scene,
    );
    const planeMat = new PBRMaterial('mat-level-prop-planes', scene);
    planeMat.albedoColor = new Color3(1, 1, 1);
    planeMat.metallic = 0;
    planeMat.roughness = level.props === 'monsoon' ? 0.18 : 0.9;
    planeMat.specularIntensity = level.props === 'monsoon' ? 1.1 : 0.2;
    planeMat.backFaceCulling = false;
    if (level.props === 'monsoon') {
      planeMat.alpha = 0.4;
      planeMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    }
    planeMesh.material = planeMat;
    finish(planeMesh, ctx.props.planes, ctx.props.planeColors, false);
  }

  // A few real point lights at signature structures (lamps/huts), parented
  // to the root so floating-origin rebases carry them.
  const origin = originManager.getOriginOffset();
  const lights: PointLight[] = ctx.lamps.slice(0, 4).map((lamp, i) => {
    const light = new PointLight(`level-prop-lamp-${i}`, new Vector3(
      lamp.pos.x - origin.x, lamp.pos.y - origin.y, lamp.pos.z - origin.z,
    ), scene);
    light.diffuse = lamp.color;
    light.intensity = lamp.intensity;
    light.range = lamp.range;
    light.parent = root;
    return light;
  });

  const unregister = originManager.registerStaticChunk(root);
  return {
    root,
    meshes,
    instanceCount: ctx.props.count,
    dispose: () => {
      unregister();
      for (const light of lights) light.dispose();
      root.dispose(false, true);
    },
  };
}
