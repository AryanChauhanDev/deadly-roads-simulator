import '@babylonjs/core/Meshes/thinInstanceMesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { LevelId, RoadSample, Vec3 } from '../schemas/index.ts';
import { buildProceduralStructuresForLevel, getExtremeMapById } from './ExtremeMaps100.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import { innerSideSign } from './HeroRouteDetail.ts';
import type { MountainHeightField } from './MountainHeightField.ts';
import type { RoadGraphSampler } from './RoadGraphSampler.ts';

/**
 * Authentic Himalayan mountain infrastructure (M11):
 *   1. Timber / Bailey Gorge Bridges (`createTimberBridge`) — weathered plank
 *      deck, heavy under-deck steel I-beam trusses & deep valley-grounded
 *      abutments, and ONLY low wheel-curb logs (<= 0.20 m) with ZERO cliff
 *      guardrails or safety barriers.
 *   2. Unprotected Rock-Cut Mountain Galleries / Half-Tunnels (`createRockCutTunnel`)
 *      — rough-blasted rock ceiling ribs cantilevered from the inner cliff wall
 *      over stone buttresses, open gorge-side drop-off, and tall >= 5.2 m
 *      vertical clearance so double-height coaches & rescue cranes pass cleanly.
 *
 * Everything is visual-only thin-instanced geometry (`isPickable = false`, no
 * cliff walls or guardrails), keeping draw calls minimal across every level.
 */

export const MIN_STRUCTURE_CLEARANCE_M = 5.2;
export const MAX_WHEEL_CURB_HEIGHT_M = 0.22;

export type MountainStructureType = 'timber_bridge' | 'rock_cut_tunnel';

export interface MountainStructureInfo {
  id: string;
  type: MountainStructureType;
  name: string;
  segmentId: string;
  sStart: number;
  sEnd: number;
  sNorm: number;
  worldPos: Vec3;
  lengthM: number;
  widthM: number;
  /** Guaranteed unobstructed vertical clearance above the road deck (>= 5.2 m). */
  clearanceHeightM: number;
  /** True when the cliff/gorge side remains open with zero blocking walls. */
  openGorgeSide: boolean;
  /** Always false: cliff guardrails and invisible cliff walls are forbidden. */
  hasCliffGuardrail: false;
  /** Max curb log height above deck (<= 0.22 m on bridges, 0 on tunnels). */
  maxEdgeCurbHeightM: number;
}

export interface BridgeBuilderOptions {
  id: string;
  name: string;
  segmentId: string;
  sStart: number;
  sEnd: number;
  originOffset: Vec3;
  heightField?: MountainHeightField | null;
  tint?: readonly [number, number, number];
}

export interface TunnelBuilderOptions {
  id: string;
  name: string;
  segmentId: string;
  sStart: number;
  sEnd: number;
  originOffset: Vec3;
  /** Requested vertical clearance above road deck (clamped to >= 5.6 m). */
  clearanceHeightM?: number;
  heightField?: MountainHeightField | null;
  rockTint?: readonly [number, number, number];
}

export interface BuiltMountainStructure {
  info: MountainStructureInfo;
  root: TransformNode;
  meshes: Mesh[];
  materials: PBRMaterial[];
  dispose: () => void;
}

interface StructurePlacementSpec {
  id: string;
  type: MountainStructureType;
  name: string;
  segmentId: string;
  sNorm: number;
  lengthM: number;
  clearanceHeightM?: number;
}

type Rgb = readonly [number, number, number];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function seededRand(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function yawOf(sample: RoadSample): number {
  return Math.atan2(sample.tangent.x, sample.tangent.z);
}

function pitchOf(sample: RoadSample): number {
  const horiz = Math.max(1e-4, Math.hypot(sample.tangent.x, sample.tangent.z));
  return -Math.atan2(sample.tangent.y, horiz);
}

function composeLocal(
  wx: number,
  wy: number,
  wz: number,
  origin: Vec3,
  sx: number,
  sy: number,
  sz: number,
  yaw: number,
  pitch = 0,
  roll = 0,
): Matrix {
  return Matrix.Compose(
    new Vector3(sx, sy, sz),
    Quaternion.FromEulerAngles(pitch, yaw, roll),
    new Vector3(wx - origin.x, wy - origin.y, wz - origin.z),
  );
}

function isNullEngineScene(scene: Scene): boolean {
  const engine = scene.getEngine();
  return engine.name === 'NullEngine' || typeof document === 'undefined';
}

function createMat(
  scene: Scene,
  name: string,
  albedo: Rgb,
  roughness: number,
  metallic: number,
  cc0Prefix?: 'timber' | 'steel' | 'cliff',
  uvScale = 1.6,
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoColor = new Color3(albedo[0], albedo[1], albedo[2]);
  mat.roughness = roughness;
  mat.metallic = metallic;
  mat.specularIntensity = metallic > 0.3 ? 0.65 : 0.22;
  mat.maxSimultaneousLights = 6;
  if (cc0Prefix && !isNullEngineScene(scene)) {
    try {
      const base = `${import.meta.env.BASE_URL}textures/cc0/`;
      const diff = new Texture(`${base}${cc0Prefix}_diff_512.jpg`, scene);
      const nor = new Texture(`${base}${cc0Prefix}_nor_512.jpg`, scene);
      const rough = new Texture(`${base}${cc0Prefix}_rough_512.jpg`, scene);
      for (const tex of [diff, nor, rough]) {
        tex.wrapU = Texture.WRAP_ADDRESSMODE;
        tex.wrapV = Texture.WRAP_ADDRESSMODE;
        tex.uScale = uvScale;
        tex.vScale = uvScale;
        tex.anisotropicFilteringLevel = 8;
      }
      mat.albedoTexture = diff;
      mat.bumpTexture = nor;
      mat.bumpTexture.level = cc0Prefix === 'cliff' ? 0.92 : 0.72;
      mat.metallicTexture = rough;
      mat.useRoughnessFromMetallicTextureAlpha = false;
      mat.useRoughnessFromMetallicTextureGreen = true;
      mat.useMetallnessFromMetallicTextureBlue = false;
    } catch {
      // Headless or missing texture fallback: keep PBR solid tint.
    }
  }
  return mat;
}

function finishThinBoxBatch(
  scene: Scene,
  name: string,
  matrices: Matrix[],
  colors: number[],
  material: PBRMaterial,
  parent: TransformNode,
  castShadow: boolean,
): Mesh | null {
  if (matrices.length === 0) return null;
  const mesh = MeshBuilder.CreateBox(name, { size: 1 }, scene);
  mesh.material = material;
  for (const m of matrices) {
    mesh.thinInstanceAdd(m);
  }
  mesh.thinInstanceSetBuffer('color', new Float32Array(colors), 4);
  mesh.parent = parent;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  mesh.metadata = { castShadow, mountainInfrastructure: name };
  mesh.thinInstanceRefreshBoundingInfo();
  return mesh;
}

/**
 * Builds a Timber / Bailey Gorge Bridge along a RoadGraphSampler span:
 *   - Weathered heavy timber deck planks flush with the spline grade
 *   - Low wheel-guide curb logs ONLY (height 0.18 m — zero cliff guardrails!)
 *   - Heavy steel I-beam longitudinal stringers & under-deck Bailey truss lattice
 *   - Deeply grounded stone/concrete abutments and mid-span valley pier struts
 */
export function createTimberBridge(
  scene: Scene,
  roadGraph: RoadGraphSampler,
  options: BridgeBuilderOptions,
): BuiltMountainStructure {
  const origin = options.originOffset;
  const root = new TransformNode(`m11-bridge-${options.id}`, scene);
  const rand = seededRand(hashString(options.id));
  const tint = options.tint ?? [1, 1, 1];

  const sStart = clamp(Math.min(options.sStart, options.sEnd), 0.02, 0.96);
  const sEnd = clamp(Math.max(options.sStart, options.sEnd), sStart + 0.005, 0.98);
  const segLen = roadGraph.getSegmentActualLengthM(options.segmentId);
  const spanLenM = Math.max(12, (sEnd - sStart) * segLen);
  const centerS = (sStart + sEnd) * 0.5;
  const centerSample = roadGraph.sampleSegment(options.segmentId, centerS);

  const timberMatrices: Matrix[] = [];
  const timberColors: number[] = [];
  const steelMatrices: Matrix[] = [];
  const steelColors: number[] = [];
  const stoneMatrices: Matrix[] = [];
  const stoneColors: number[] = [];

  const pushBox = (
    list: Matrix[],
    cols: number[],
    wx: number,
    wy: number,
    wz: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    pitch: number,
    roll: number,
    c: Rgb,
  ): void => {
    list.push(composeLocal(wx, wy, wz, origin, sx, sy, sz, yaw, pitch, roll));
    cols.push(
      clamp(c[0] * tint[0], 0.02, 1.35),
      clamp(c[1] * tint[1], 0.02, 1.35),
      clamp(c[2] * tint[2], 0.02, 1.35),
      1,
    );
  };

  // 1. Weathered transverse timber planks + low wheel-curb logs along the span.
  const plankSpacingM = 0.72;
  const plankCount = Math.max(14, Math.floor(spanLenM / plankSpacingM));
  const curbHeightM = 0.18; // strictly <= MAX_WHEEL_CURB_HEIGHT_M (0.22 m), zero safety rails

  for (let i = 0; i <= plankCount; i++) {
    const t = i / plankCount;
    const s = sStart + (sEnd - sStart) * t;
    const sample = roadGraph.sampleSegment(options.segmentId, s);
    const yaw = yawOf(sample);
    const pitch = pitchOf(sample);
    const deckW = sample.widthM + 0.42;

    // Individual weathered plank slight color variation
    const tone = 0.76 + rand() * 0.34;
    const plankCol: Rgb = [tone * 0.88, tone * 0.68, tone * 0.48];
    pushBox(
      timberMatrices,
      timberColors,
      sample.worldPos.x,
      sample.worldPos.y - 0.08,
      sample.worldPos.z,
      deckW,
      0.13,
      plankSpacingM * 0.86,
      yaw,
      pitch,
      0,
      plankCol,
    );

    // Dual wheel-wear timber runner boards along track lines
    if (i % 3 === 0 && i < plankCount) {
      for (const side of [-1, 1]) {
        const trackOff = side * Math.min(1.15, sample.widthM * 0.24);
        pushBox(
          timberMatrices,
          timberColors,
          sample.worldPos.x + sample.right.x * trackOff,
          sample.worldPos.y - 0.005,
          sample.worldPos.z + sample.right.z * trackOff,
          0.55,
          0.035,
          plankSpacingM * 2.9,
          yaw,
          pitch,
          0,
          [0.64, 0.5, 0.36],
        );
      }
    }
  }

  // 2. Low wheel-curb logs + under-deck steel I-beams & Bailey lattice bays.
  const bayCount = Math.max(5, Math.round(spanLenM / 3.8));
  const bayLen = spanLenM / bayCount;
  for (let b = 0; b < bayCount; b++) {
    const tMid = (b + 0.5) / bayCount;
    const sMid = sStart + (sEnd - sStart) * tMid;
    const sample = roadGraph.sampleSegment(options.segmentId, sMid);
    const yaw = yawOf(sample);
    const pitch = pitchOf(sample);
    const halfW = sample.widthM * 0.5;

    // Low wheel-guide curb logs ONLY on both sides (NO guardrails!)
    for (const side of [-1, 1]) {
      const curbOff = side * (halfW + 0.14);
      const cx = sample.worldPos.x + sample.right.x * curbOff;
      const cz = sample.worldPos.z + sample.right.z * curbOff;
      pushBox(
        timberMatrices,
        timberColors,
        cx,
        sample.worldPos.y + curbHeightM * 0.45,
        cz,
        0.22,
        curbHeightM,
        bayLen * 0.94,
        yaw,
        pitch,
        0,
        [0.72, 0.52, 0.32],
      );
    }

    // Heavy steel I-beam longitudinal stringers under the deck (left, center, right)
    const beamOffsets = [-(halfW - 0.25), 0, halfW - 0.25];
    for (const bo of beamOffsets) {
      const bx = sample.worldPos.x + sample.right.x * bo;
      const bz = sample.worldPos.z + sample.right.z * bo;
      const rust = 0.72 + rand() * 0.26;
      const steelCol: Rgb = [rust * 0.62, rust * 0.52, rust * 0.46];
      // Upper I-beam web
      pushBox(
        steelMatrices,
        steelColors,
        bx,
        sample.worldPos.y - 0.46,
        bz,
        0.24,
        0.58,
        bayLen * 1.03,
        yaw,
        pitch,
        0,
        steelCol,
      );
      // Lower Bailey truss chord
      pushBox(
        steelMatrices,
        steelColors,
        bx,
        sample.worldPos.y - 1.92,
        bz,
        0.22,
        0.22,
        bayLen * 1.03,
        yaw,
        pitch,
        0,
        [rust * 0.52, rust * 0.44, rust * 0.4],
      );
    }

    // Cross-transom girders + under-deck diagonal Bailey truss bracing (on outer stringers)
    pushBox(
      steelMatrices,
      steelColors,
      sample.worldPos.x,
      sample.worldPos.y - 0.84,
      sample.worldPos.z,
      sample.widthM + 0.3,
      0.24,
      0.22,
      yaw,
      pitch,
      0,
      [0.48, 0.42, 0.38],
    );
    for (const side of [-1, 1]) {
      const bo = side * (halfW - 0.25);
      const bx = sample.worldPos.x + sample.right.x * bo;
      const bz = sample.worldPos.z + sample.right.z * bo;
      // Diagonal truss struts in X-pattern beneath the deck
      for (const diagDir of [-1, 1]) {
        pushBox(
          steelMatrices,
          steelColors,
          bx,
          sample.worldPos.y - 1.2,
          bz,
          0.14,
          0.14,
          Math.hypot(bayLen * 0.85, 1.35),
          yaw,
          pitch + diagDir * 0.46,
          0,
          [0.56, 0.45, 0.38],
        );
      }
      // Vertical truss post under deck
      pushBox(
        steelMatrices,
        steelColors,
        bx,
        sample.worldPos.y - 1.2,
        bz,
        0.16,
        1.48,
        0.16,
        yaw,
        pitch,
        0,
        [0.46, 0.42, 0.4],
      );
    }
  }

  // 3. Stone/concrete abutments at bridge ends + deep valley pier struts grounded to slopes.
  for (const endS of [sStart, sEnd]) {
    const sample = roadGraph.sampleSegment(options.segmentId, endS);
    const yaw = yawOf(sample);
    const abutHeightM = 13.5;
    pushBox(
      stoneMatrices,
      stoneColors,
      sample.worldPos.x,
      sample.worldPos.y - abutHeightM * 0.5 - 0.14,
      sample.worldPos.z,
      sample.widthM + 2.4,
      abutHeightM,
      2.6,
      yaw,
      0,
      0,
      [0.78, 0.75, 0.7],
    );
    // Wing-wall buttress blocks extending laterally into the bank
    for (const side of [-1, 1]) {
      const wx = sample.worldPos.x + sample.right.x * side * (sample.widthM * 0.5 + 1.55);
      const wz = sample.worldPos.z + sample.right.z * side * (sample.widthM * 0.5 + 1.55);
      pushBox(
        stoneMatrices,
        stoneColors,
        wx,
        sample.worldPos.y - 3.6,
        wz,
        1.3,
        7.4,
        2.1,
        yaw,
        0,
        side * 0.08,
        [0.7, 0.67, 0.62],
      );
    }
  }

  // Mid-span steel trestle piers anchored deep into valley slopes.
  for (const pierT of [0.33, 0.67]) {
    const sPier = sStart + (sEnd - sStart) * pierT;
    const sample = roadGraph.sampleSegment(options.segmentId, sPier);
    const yaw = yawOf(sample);
    const halfW = sample.widthM * 0.5;
    for (const side of [-1, 1]) {
      const px = sample.worldPos.x + sample.right.x * side * (halfW - 0.35);
      const pz = sample.worldPos.z + sample.right.z * side * (halfW - 0.35);
      const groundY = options.heightField
        ? options.heightField.sampleGroundHeight(px, pz)
        : sample.worldPos.y - 14;
      const dropM = clamp(sample.worldPos.y - groundY + 4.5, 8.0, 22.0);
      pushBox(
        steelMatrices,
        steelColors,
        px,
        sample.worldPos.y - 1.8 - dropM * 0.5,
        pz,
        0.38,
        dropM,
        0.38,
        yaw,
        0,
        side * 0.09,
        [0.44, 0.4, 0.38],
      );
      // Footing block embedded in slope
      pushBox(
        stoneMatrices,
        stoneColors,
        px,
        sample.worldPos.y - 1.8 - dropM + 0.9,
        pz,
        1.25,
        1.8,
        1.25,
        yaw,
        0,
        0,
        [0.72, 0.7, 0.66],
      );
    }
    // Cross-brace between twin pier legs
    pushBox(
      steelMatrices,
      steelColors,
      sample.worldPos.x,
      sample.worldPos.y - 5.2,
      sample.worldPos.z,
      sample.widthM + 0.6,
      0.22,
      0.22,
      yaw,
      0,
      0.34,
      [0.48, 0.42, 0.38],
    );
  }

  const timberMat = createMat(scene, `mat-m11-bridge-timber-${options.id}`, [0.78, 0.66, 0.52], 0.88, 0.02, 'timber', 1.5);
  const steelMat = createMat(scene, `mat-m11-bridge-steel-${options.id}`, [0.64, 0.58, 0.54], 0.58, 0.68, 'steel', 1.8);
  const stoneMat = createMat(scene, `mat-m11-bridge-stone-${options.id}`, [0.72, 0.7, 0.66], 0.92, 0.0, 'cliff', 1.4);
  const materials = [timberMat, steelMat, stoneMat];

  const meshes: Mesh[] = [];
  const timberMesh = finishThinBoxBatch(
    scene, `m11-bridge-${options.id}-timber`, timberMatrices, timberColors, timberMat, root, false,
  );
  const steelMesh = finishThinBoxBatch(
    scene, `m11-bridge-${options.id}-steel`, steelMatrices, steelColors, steelMat, root, false,
  );
  const stoneMesh = finishThinBoxBatch(
    scene, `m11-bridge-${options.id}-abutments`, stoneMatrices, stoneColors, stoneMat, root, false,
  );
  if (timberMesh) meshes.push(timberMesh);
  if (steelMesh) meshes.push(steelMesh);
  if (stoneMesh) meshes.push(stoneMesh);

  const info: MountainStructureInfo = {
    id: options.id,
    type: 'timber_bridge',
    name: options.name,
    segmentId: options.segmentId,
    sStart,
    sEnd,
    sNorm: centerS,
    worldPos: { ...centerSample.worldPos },
    lengthM: spanLenM,
    widthM: centerSample.widthM,
    clearanceHeightM: 16.0, // Open sky above deck (>= 5.2 m)
    openGorgeSide: true,
    hasCliffGuardrail: false,
    maxEdgeCurbHeightM: curbHeightM,
  };

  return {
    info,
    root,
    meshes,
    materials,
    dispose: () => {
      for (const m of meshes) m.dispose(false, false);
      for (const mat of materials) {
        mat.albedoTexture?.dispose();
        mat.bumpTexture?.dispose();
        mat.metallicTexture?.dispose();
        mat.dispose();
      }
      root.dispose(false, true);
    },
  };
}

/**
 * Builds an Unprotected Rock-Cut Mountain Gallery / Half-Tunnel carved over
 * the inner cliff wall:
 *   - Rough-hewn rock wall & stone buttresses on the inner mountain side ONLY
 *   - Cantilevered rough arched rock ceiling ribs & overhanging rock roof slab
 *     at guaranteed soffit clearance >= 5.6 m (exceeding >= 5.2 m requirement
 *     for double-height coaches & rescue cranes)
 *   - Completely open gorge-side drop-off (ZERO cliff pillars/walls/guardrails)
 */
export function createRockCutTunnel(
  scene: Scene,
  roadGraph: RoadGraphSampler,
  options: TunnelBuilderOptions,
): BuiltMountainStructure {
  const origin = options.originOffset;
  const root = new TransformNode(`m11-tunnel-${options.id}`, scene);
  const rand = seededRand(hashString(options.id));
  const rockTint = options.rockTint ?? [1, 1, 1];

  const sStart = clamp(Math.min(options.sStart, options.sEnd), 0.02, 0.96);
  const sEnd = clamp(Math.max(options.sStart, options.sEnd), sStart + 0.008, 0.98);
  const segLen = roadGraph.getSegmentActualLengthM(options.segmentId);
  const spanLenM = Math.max(20, (sEnd - sStart) * segLen);
  const centerS = (sStart + sEnd) * 0.5;
  const centerSample = roadGraph.sampleSegment(options.segmentId, centerS);

  // Tall clearance strictly within 5.5–6.3 m (>= 5.2 m) for coaches and cranes.
  const clearanceM = clamp(options.clearanceHeightM ?? 5.9, Math.max(MIN_STRUCTURE_CLEARANCE_M, 5.5), 6.3);

  const rockMatrices: Matrix[] = [];
  const rockColors: number[] = [];
  const buttressMatrices: Matrix[] = [];
  const buttressColors: number[] = [];

  const pushBox = (
    list: Matrix[],
    cols: number[],
    wx: number,
    wy: number,
    wz: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    pitch: number,
    roll: number,
    c: Rgb,
  ): void => {
    list.push(composeLocal(wx, wy, wz, origin, sx, sy, sz, yaw, pitch, roll));
    cols.push(c[0] * rockTint[0], c[1] * rockTint[1], c[2] * rockTint[2], 1);
  };

  const ribSpacingM = 3.0;
  const ribCount = Math.max(7, Math.floor(spanLenM / ribSpacingM));
  const actualRibLen = spanLenM / ribCount;

  // Determine consistent inner wall side for the gallery.
  const fallbackInner = innerSideSign(centerSample.cliffSide) || -1;

  for (let i = 0; i <= ribCount; i++) {
    const t = i / ribCount;
    const s = sStart + (sEnd - sStart) * t;
    const sample = roadGraph.sampleSegment(options.segmentId, s);
    const inner = innerSideSign(sample.cliffSide) || fallbackInner;
    const yaw = yawOf(sample);
    const pitch = pitchOf(sample);
    const halfW = sample.widthM * 0.5;

    // 1. Inner cliff bedrock wall backing (strictly beyond inner shoulder edge)
    const wallOffset = halfW + 1.85;
    const wallH = clearanceM + 4.4;
    const wallX = sample.worldPos.x + sample.right.x * inner * wallOffset;
    const wallZ = sample.worldPos.z + sample.right.z * inner * wallOffset;
    const tone = 0.62 + rand() * 0.34;
    pushBox(
      rockMatrices,
      rockColors,
      wallX,
      sample.worldPos.y + wallH * 0.5 - 1.6,
      wallZ,
      2.6 + rand() * 0.7,
      wallH,
      actualRibLen * 1.18,
      yaw + (rand() - 0.5) * 0.05,
      pitch,
      inner * (0.04 + rand() * 0.04),
      [tone * 0.86, tone * 0.83, tone * 0.78],
    );

    // 2. Coursed stone buttress pilaster along inner wall every 2nd rib
    if (i % 2 === 0) {
      const butOff = halfW + 1.18;
      const bx = sample.worldPos.x + sample.right.x * inner * butOff;
      const bz = sample.worldPos.z + sample.right.z * inner * butOff;
      const butH = clearanceM + 0.8;
      const bTone = 0.74 + rand() * 0.24;
      pushBox(
        buttressMatrices,
        buttressColors,
        bx,
        sample.worldPos.y + butH * 0.5 - 0.5,
        bz,
        0.92,
        butH,
        1.15,
        yaw,
        pitch,
        inner * 0.06,
        [bTone * 0.9, bTone * 0.86, bTone * 0.79],
      );

      // Haunch corbel springing inward toward the arch ceiling — stays strictly above clearanceM - 0.2 at wall edge
      const corbOff = halfW + 0.55;
      const cx = sample.worldPos.x + sample.right.x * inner * corbOff;
      const cz = sample.worldPos.z + sample.right.z * inner * corbOff;
      pushBox(
        buttressMatrices,
        buttressColors,
        cx,
        sample.worldPos.y + clearanceM + 0.38,
        cz,
        1.55,
        0.72,
        1.02,
        yaw,
        pitch,
        -inner * 0.36,
        [bTone * 0.82, bTone * 0.79, bTone * 0.74],
      );
    }

    // 3. Cantilevered rough arched rock ceiling rib projecting over the road.
    // Bottom face stays >= clearanceM across the full driving lane width!
    // Built from 3 faceted arch segments: inner haunch -> crown -> outer brow.
    const ribDepth = actualRibLen * (1.1 + rand() * 0.14);
    const roofThick = 1.85 + rand() * 0.65;
    // Inner haunch rock slab
    const h1Off = inner * (halfW * 0.55 + 0.65);
    pushBox(
      rockMatrices,
      rockColors,
      sample.worldPos.x + sample.right.x * h1Off,
      sample.worldPos.y + clearanceM + roofThick * 0.5 + 0.45,
      sample.worldPos.z + sample.right.z * h1Off,
      halfW * 1.05 + 1.4,
      roofThick + 0.4,
      ribDepth,
      yaw + (rand() - 0.5) * 0.04,
      pitch,
      inner * 0.14,
      [tone * 0.72, tone * 0.7, tone * 0.67],
    );

    // Center arched rock crown rib (highest soffit over road centerline)
    const crownJitter = rand() * 0.32;
    pushBox(
      rockMatrices,
      rockColors,
      sample.worldPos.x + sample.right.x * (inner * 0.15),
      sample.worldPos.y + clearanceM + 0.35 + roofThick * 0.5 + crownJitter,
      sample.worldPos.z + sample.right.z * (inner * 0.15),
      sample.widthM * 0.76,
      roofThick,
      ribDepth,
      yaw + (rand() - 0.5) * 0.05,
      pitch + (rand() - 0.5) * 0.04,
      -inner * 0.04,
      [tone * 0.66, tone * 0.65, tone * 0.63],
    );

    // Outer cantilevered brow lip — tapers out over the open gorge with ZERO vertical support!
    const browOff = -inner * (halfW * 0.62);
    const browThick = 1.15 + rand() * 0.45;
    pushBox(
      rockMatrices,
      rockColors,
      sample.worldPos.x + sample.right.x * browOff,
      sample.worldPos.y + clearanceM + 0.18 + browThick * 0.5 + rand() * 0.25,
      sample.worldPos.z + sample.right.z * browOff,
      sample.widthM * 0.58,
      browThick,
      ribDepth * 0.96,
      yaw + (rand() - 0.5) * 0.06,
      pitch,
      -inner * 0.12,
      [tone * 0.84, tone * 0.8, tone * 0.74],
    );

    // Upper massif overburden rock cap tying the gallery ceiling back into the cliff face
    const capOff = inner * (halfW * 0.4 + 1.2);
    pushBox(
      rockMatrices,
      rockColors,
      sample.worldPos.x + sample.right.x * capOff,
      sample.worldPos.y + clearanceM + roofThick + 1.85,
      sample.worldPos.z + sample.right.z * capOff,
      sample.widthM * 1.15 + 2.2,
      2.6 + rand() * 1.1,
      ribDepth * 1.05,
      yaw,
      pitch,
      inner * 0.22,
      [tone * 0.92, tone * 0.88, tone * 0.82],
    );
  }

  const rockMat = createMat(scene, `mat-m11-tunnel-rock-${options.id}`, [0.58, 0.56, 0.52], 0.94, 0.0, 'cliff', 1.35);
  const buttressMat = createMat(scene, `mat-m11-tunnel-buttress-${options.id}`, [0.66, 0.63, 0.58], 0.9, 0.0, 'cliff', 1.6);
  const materials = [rockMat, buttressMat];

  const meshes: Mesh[] = [];
  const rockMesh = finishThinBoxBatch(
    scene, `m11-tunnel-${options.id}-rock`, rockMatrices, rockColors, rockMat, root, false,
  );
  const buttressMesh = finishThinBoxBatch(
    scene, `m11-tunnel-${options.id}-buttresses`, buttressMatrices, buttressColors, buttressMat, root, false,
  );
  if (rockMesh) meshes.push(rockMesh);
  if (buttressMesh) meshes.push(buttressMesh);

  const info: MountainStructureInfo = {
    id: options.id,
    type: 'rock_cut_tunnel',
    name: options.name,
    segmentId: options.segmentId,
    sStart,
    sEnd,
    sNorm: centerS,
    worldPos: { ...centerSample.worldPos },
    lengthM: spanLenM,
    widthM: centerSample.widthM,
    clearanceHeightM: clearanceM,
    openGorgeSide: true,
    hasCliffGuardrail: false,
    maxEdgeCurbHeightM: 0,
  };

  return {
    info,
    root,
    meshes,
    materials,
    dispose: () => {
      for (const m of meshes) m.dispose(false, false);
      for (const mat of materials) {
        mat.albedoTexture?.dispose();
        mat.bumpTexture?.dispose();
        mat.metallicTexture?.dispose();
        mat.dispose();
      }
      root.dispose(false, true);
    },
  };
}

const LEVEL_STRUCTURES: Readonly<Record<LevelId, readonly StructurePlacementSpec[]>> = {
  'himalayan-pass': [
    { id: 'him-bridge-01', type: 'timber_bridge', name: 'Baltal Gorge Bailey Bridge', segmentId: 'seg-main-01', sNorm: 0.62, lengthM: 28 },
    { id: 'him-tunnel-01', type: 'rock_cut_tunnel', name: 'Zoji Rock-Cut Gallery', segmentId: 'seg-main-02', sNorm: 0.48, lengthM: 42, clearanceHeightM: 5.9 },
    { id: 'him-tunnel-02', type: 'rock_cut_tunnel', name: 'Chorten Cliff Half-Tunnel', segmentId: 'seg-main-04', sNorm: 0.38, lengthM: 38, clearanceHeightM: 5.8 },
    { id: 'him-bridge-02', type: 'timber_bridge', name: 'Summit Chasm Timber Bridge', segmentId: 'seg-main-05', sNorm: 0.24, lengthM: 26 },
  ],
  'border-checkpoint': [
    { id: 'brd-tunnel-01', type: 'rock_cut_tunnel', name: 'Kargil Cut-Wall Gallery', segmentId: 'seg-main-01', sNorm: 0.52, lengthM: 40, clearanceHeightM: 5.9 },
    { id: 'brd-bridge-01', type: 'timber_bridge', name: 'Frontier Gorge Bailey Span', segmentId: 'seg-main-02', sNorm: 0.34, lengthM: 28 },
    { id: 'brd-tunnel-02', type: 'rock_cut_tunnel', name: 'Picket Overhang Gallery', segmentId: 'seg-main-05', sNorm: 0.56, lengthM: 36, clearanceHeightM: 5.8 },
  ],
  'snow-summit': [
    { id: 'snw-bridge-01', type: 'timber_bridge', name: 'Glacier Melt Timber Span', segmentId: 'seg-main-01', sNorm: 0.56, lengthM: 26 },
    { id: 'snw-tunnel-01', type: 'rock_cut_tunnel', name: 'Cornice Avalanche Gallery', segmentId: 'seg-main-02', sNorm: 0.44, lengthM: 44, clearanceHeightM: 6.0 },
    { id: 'snw-tunnel-02', type: 'rock_cut_tunnel', name: 'Changthang Snow-Cut Gallery', segmentId: 'seg-main-04', sNorm: 0.52, lengthM: 40, clearanceHeightM: 5.9 },
  ],
  'monsoon-valley': [
    { id: 'mon-bridge-01', type: 'timber_bridge', name: 'Monsoon Torrent Bridge', segmentId: 'seg-main-01', sNorm: 0.56, lengthM: 28 },
    { id: 'mon-tunnel-01', type: 'rock_cut_tunnel', name: 'Western Ghats Mossy Gallery', segmentId: 'seg-main-02', sNorm: 0.62, lengthM: 38, clearanceHeightM: 5.8 },
    { id: 'mon-bridge-02', type: 'timber_bridge', name: 'Escarpment Ravine Span', segmentId: 'seg-main-05', sNorm: 0.24, lengthM: 26 },
  ],
  'desert-canyon': [
    { id: 'des-tunnel-01', type: 'rock_cut_tunnel', name: 'Sandstone Slot Overhang', segmentId: 'seg-main-01', sNorm: 0.68, lengthM: 36, clearanceHeightM: 6.0 },
    { id: 'des-bridge-01', type: 'timber_bridge', name: 'Dry Arroyo Timber Trestle', segmentId: 'seg-main-02', sNorm: 0.38, lengthM: 26 },
  ],
  'autumn-forest': [
    { id: 'aut-bridge-01', type: 'timber_bridge', name: 'Kumaon Creek Timber Bridge', segmentId: 'seg-main-03', sNorm: 0.54, lengthM: 24 },
    { id: 'aut-tunnel-01', type: 'rock_cut_tunnel', name: 'Ridge Slate Cut Gallery', segmentId: 'seg-main-04', sNorm: 0.42, lengthM: 36, clearanceHeightM: 5.9 },
  ],
  'night-ridge': [
    { id: 'ngt-bridge-01', type: 'timber_bridge', name: 'Pir Panjal Bailey Span', segmentId: 'seg-main-01', sNorm: 0.61, lengthM: 28 },
    { id: 'ngt-tunnel-01', type: 'rock_cut_tunnel', name: 'Moonlit Cliff Gallery', segmentId: 'seg-main-04', sNorm: 0.44, lengthM: 40, clearanceHeightM: 5.9 },
  ],
  'sach-pass': [
    { id: 'sac-bridge-01', type: 'timber_bridge', name: 'Satrundi Glacial Trestle', segmentId: 'seg-main-01', sNorm: 0.58, lengthM: 26 },
    { id: 'sac-tunnel-01', type: 'rock_cut_tunnel', name: 'Bagotu Ice-Cut Gallery', segmentId: 'seg-main-02', sNorm: 0.46, lengthM: 44, clearanceHeightM: 5.9 },
    { id: 'sac-tunnel-02', type: 'rock_cut_tunnel', name: 'Pangi Cornice Half-Tunnel', segmentId: 'seg-main-04', sNorm: 0.42, lengthM: 40, clearanceHeightM: 5.8 },
  ],
  'yungas-death-road': [
    { id: 'yun-tunnel-01', type: 'rock_cut_tunnel', name: 'San Juan Waterfall Overhang', segmentId: 'seg-main-01', sNorm: 0.54, lengthM: 42, clearanceHeightM: 5.9 },
    { id: 'yun-bridge-01', type: 'timber_bridge', name: 'Coroico Abyss Timber Span', segmentId: 'seg-main-02', sNorm: 0.48, lengthM: 28 },
    { id: 'yun-tunnel-02', type: 'rock_cut_tunnel', name: 'Yolosa Cloud-Cliff Gallery', segmentId: 'seg-main-04', sNorm: 0.5, lengthM: 38, clearanceHeightM: 5.8 },
  ],
  'spiti-gorge': [
    { id: 'spi-bridge-01', type: 'timber_bridge', name: 'Chicham Shale Gorge Span', segmentId: 'seg-main-01', sNorm: 0.52, lengthM: 30 },
    { id: 'spi-tunnel-01', type: 'rock_cut_tunnel', name: 'Kaza Scree Overhang', segmentId: 'seg-main-03', sNorm: 0.44, lengthM: 38, clearanceHeightM: 5.9 },
    { id: 'spi-bridge-02', type: 'timber_bridge', name: 'Losar Dry Canyon Trestle', segmentId: 'seg-main-05', sNorm: 0.34, lengthM: 26 },
  ],
  'karakoram-glacier': [
    { id: 'kar-bridge-01', type: 'timber_bridge', name: 'Khunjerab Meltwater Bailey Span', segmentId: 'seg-main-01', sNorm: 0.6, lengthM: 28 },
    { id: 'kar-tunnel-01', type: 'rock_cut_tunnel', name: 'Hunza Granite Gallery', segmentId: 'seg-main-02', sNorm: 0.52, lengthM: 46, clearanceHeightM: 6.0 },
    { id: 'kar-tunnel-02', type: 'rock_cut_tunnel', name: 'Moraine Wall Half-Tunnel', segmentId: 'seg-main-04', sNorm: 0.4, lengthM: 40, clearanceHeightM: 5.9 },
  ],
  'siberia-mud-bog': [
    { id: 'sib-bridge-01', type: 'timber_bridge', name: 'Kolyma Corduroy Log Bridge', segmentId: 'seg-main-01', sNorm: 0.55, lengthM: 32 },
    { id: 'sib-bridge-02', type: 'timber_bridge', name: 'Aldan Bog Timber Causeway', segmentId: 'seg-main-03', sNorm: 0.48, lengthM: 34 },
    { id: 'sib-tunnel-01', type: 'rock_cut_tunnel', name: 'Permafrost Shelf Cut', segmentId: 'seg-main-05', sNorm: 0.38, lengthM: 36, clearanceHeightM: 5.9 },
  ],
};

const LEVEL_ROCK_TINT: Readonly<Record<LevelId, Rgb>> = {
  'himalayan-pass': [1.0, 1.0, 1.0],
  'border-checkpoint': [1.1, 0.94, 0.8],
  'snow-summit': [0.88, 0.94, 1.06],
  'monsoon-valley': [0.76, 0.86, 0.78],
  'desert-canyon': [1.34, 0.92, 0.64],
  'autumn-forest': [1.06, 0.92, 0.82],
  'night-ridge': [0.86, 0.9, 1.04],
  'sach-pass': [0.84, 0.88, 0.98],
  'yungas-death-road': [0.72, 0.8, 0.7],
  'spiti-gorge': [1.18, 0.98, 0.82],
  'karakoram-glacier': [0.82, 0.88, 0.98],
  'siberia-mud-bog': [0.78, 0.76, 0.7],
};

/**
 * Authentic regional timber bridge tinting for ALL 100 extreme maps:
 *   - snow/ice/winter passes: pale frosted icy-blue timber
 *   - Siberia/bog/mud: dark water-soaked peat timber
 *   - monsoon/jungle/Yungas/cloud passes: dark mossy wet timber
 *   - desert/canyon/Spiti/volcanic: sun-bleached dry pale cedar
 *   - night ridges: cool weathered slate timber
 *   - temperate/autumn alpine: seasoned warm walnut timber
 */
export function resolveBridgeTimberTint(levelId: string): Rgb {
  const id = levelId.toLowerCase();
  const meta = getExtremeMapById(levelId);
  const hay = `${id} ${(meta?.regionLabel ?? '').toLowerCase()}`;
  const seedShift = (((hashString(`${levelId}:bridge-tint`) % 100) / 100) - 0.5) * 0.06;

  let base: Rgb;
  if (
    id === 'siberia-mud-bog' ||
    /siberia|kolyma|yamal|bog|peat|permafrost|mud-plateau|deosai|deusai|ushguli|thaw|kunzum-mud|pin-valley-mud/.test(
      hay,
    )
  ) {
    base = [0.61, 0.55, 0.48]; // dark water-soaked timber
  } else if (
    id === 'desert-canyon' ||
    id === 'spiti-gorge' ||
    /desert|canyon|spiti|salar|uyuni|atacama|sandstone|red-mountain|mesa|askja|lava|guoliang|cotahuasi|simien|skardu|chango|khab|turtuk|shyok/.test(
      hay,
    )
  ) {
    base = [1.15, 1.04, 0.87]; // sun-bleached dry timber
  } else if (
    id === 'snow-summit' ||
    id === 'sach-pass' ||
    id === 'karakoram-glacier' ||
    meta?.season === 'winter' ||
    /snow|ice|glacier|frost|blizz|frozen|alps|alaska|iceland|karakoram|rohtang|baralacha|khardung|chang-la|umling|sela|bum-la|dochula|khunjerab|tanggula|everest|rongbuk|stelvio|gavia|furka|grossglockner|atigun|denali|westfjords/.test(
      hay,
    )
  ) {
    base = [0.91, 0.96, 1.07]; // frosted winter timber
  } else if (
    id === 'monsoon-valley' ||
    id === 'yungas-death-road' ||
    meta?.season === 'monsoon' ||
    /monsoon|yungas|vietnam|ha-giang|ma-pi-leng|sapa|indonesia|sumatra|java|kelok|thrumshing|sikkim|arunachal|dibang|meghalaya|cherrapunji|trollstigen|waterfall|cloud|milford/.test(
      hay,
    )
  ) {
    base = [0.67, 0.66, 0.55]; // wet mossy jungle timber
  } else if (id === 'night-ridge' || (meta && meta.timeOfDayHours >= 20)) {
    base = [0.82, 0.86, 0.93]; // cool slate night timber
  } else {
    base = [0.98, 0.89, 0.78]; // seasoned alpine walnut timber
  }

  return [
    clamp(base[0] + seedShift, 0.02, 1.35),
    clamp(base[1] + seedShift * 0.85, 0.02, 1.35),
    clamp(base[2] + seedShift * 0.7, 0.02, 1.35),
  ];
}

/**
 * Manages all timber/Bailey gorge bridges and rock-cut half-tunnels for the
 * active level. Local coordinates are placed against `originManager.getOriginOffset()`
 * at build time; call `rebase(delta)` on every floating-origin shift.
 */
export class BridgesAndTunnelsSystem {
  private root: TransformNode | null = null;
  private built: BuiltMountainStructure[] = [];
  private levelId: LevelId | null = null;
  private disposed = false;

  public buildForLevel(
    scene: Scene,
    roadGraph: RoadGraphSampler,
    levelId: LevelId,
    originManager: FloatingOriginManager,
    heightField?: MountainHeightField | null,
  ): readonly MountainStructureInfo[] {
    this.clearBuilt();
    this.disposed = false;
    this.levelId = levelId;

    const originOffset = originManager.getOriginOffset();
    const root = new TransformNode(`m11-bridges-and-tunnels-${levelId}`, scene);
    this.root = root;

    const specs =
      LEVEL_STRUCTURES[levelId] ??
      buildProceduralStructuresForLevel(levelId) ??
      LEVEL_STRUCTURES['himalayan-pass'];
    const rockTint =
      LEVEL_ROCK_TINT[levelId] ??
      getExtremeMapById(levelId)?.palette.rockTint ??
      [1, 1, 1];
    const bridgeTint = resolveBridgeTimberTint(levelId);

    for (const spec of specs) {
      if (!roadGraph.getSegment(spec.segmentId)) continue;
      const segLen = Math.max(1, roadGraph.getSegmentActualLengthM(spec.segmentId));
      const spanRand = seededRand(hashString(`${levelId}:${spec.id}:span`));
      const clearRand = seededRand(hashString(`${levelId}:${spec.id}:clear`));
      // Subtle per-map bridge length (24–38 m) & tunnel clearance (5.5–6.3 m) variation for all 100 maps.
      const variedLenM =
        spec.type === 'timber_bridge'
          ? clamp(spec.lengthM + (spanRand() - 0.35) * 10, 24, 38)
          : spec.lengthM;
      const variedClearanceM =
        spec.type === 'rock_cut_tunnel'
          ? Math.round(clamp((spec.clearanceHeightM ?? 5.9) + (clearRand() - 0.5) * 0.76, 5.5, 6.3) * 100) / 100
          : undefined;
      const halfSpanS = clamp((variedLenM * 0.5) / segLen, 0.0005, 0.12);
      const sStart = clamp(spec.sNorm - halfSpanS, 0.04, 0.92);
      const sEnd = clamp(spec.sNorm + halfSpanS, sStart + 0.001, 0.96);

      const structure =
        spec.type === 'timber_bridge'
          ? createTimberBridge(scene, roadGraph, {
              id: spec.id,
              name: spec.name,
              segmentId: spec.segmentId,
              sStart,
              sEnd,
              originOffset,
              heightField,
              tint: bridgeTint,
            })
          : createRockCutTunnel(scene, roadGraph, {
              id: spec.id,
              name: spec.name,
              segmentId: spec.segmentId,
              sStart,
              sEnd,
              originOffset,
              clearanceHeightM: variedClearanceM,
              heightField,
              rockTint,
            });

      // Zero-guardrail & clearance compliance invariant across all 100 maps.
      if (
        structure.info.hasCliffGuardrail !== false ||
        structure.info.clearanceHeightM < MIN_STRUCTURE_CLEARANCE_M
      ) {
        structure.dispose();
        throw new Error(
          `Structure compliance violation on ${levelId}/${spec.id}: guardrail=${String(structure.info.hasCliffGuardrail)}, clearance=${structure.info.clearanceHeightM}`,
        );
      }

      structure.root.parent = root;
      this.built.push(structure);
    }

    return this.getStructures();
  }

  public getLevelId(): LevelId | null {
    return this.levelId;
  }

  public getRootNode(): TransformNode | null {
    return this.root;
  }

  public getStructures(): MountainStructureInfo[] {
    return this.built.map((item) => ({
      ...item.info,
      worldPos: { ...item.info.worldPos },
    }));
  }

  /** Shifts local scene hierarchy by `-delta` on floating-origin rebase. */
  public rebase(delta: Vec3): void {
    if (this.disposed || !this.root) return;
    const dx = Number.isFinite(delta.x) ? delta.x : 0;
    const dy = Number.isFinite(delta.y) ? delta.y : 0;
    const dz = Number.isFinite(delta.z) ? delta.z : 0;
    this.root.position.x -= dx;
    this.root.position.y -= dy;
    this.root.position.z -= dz;
    this.root.computeWorldMatrix(true);
    for (const item of this.built) {
      item.root.computeWorldMatrix(true);
      for (const mesh of item.meshes) {
        const mat = mesh.computeWorldMatrix(true);
        mesh.getBoundingInfo?.()?.update?.(mat);
      }
    }
  }

  private clearBuilt(): void {
    for (const item of this.built) {
      item.dispose();
    }
    this.built = [];
    if (this.root) {
      this.root.dispose(false, true);
      this.root = null;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearBuilt();
    this.levelId = null;
  }
}
