import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { LevelPalette } from '../schemas/index.ts';

/**
 * Procedural PBR surface library for DEADLY ROADS (Milestone 2 fidelity pass).
 *
 * Architecture
 * ------------
 * - One shared bank of tileable noise fields (multi-octave fbm + Worley
 *   cellular) is generated once and reused by every surface set, with
 *   per-set sampling offsets to decorrelate them. The previous generator
 *   re-evaluated ~12 sin-hash noise calls per pixel per set (~1.6 s of
 *   startup for 4 sets in Node); the shared-field design builds 8 surface
 *   sets + water in a fraction of that (see `generationTimeMs`).
 * - Each set is a texture PAIR: albedo RGB with roughness packed into the
 *   alpha channel (bound as metallicTexture with
 *   useRoughnessFromMetallicTextureAlpha; material.metallic stays 0 so the
 *   albedo red channel never leaks into metalness), plus a tangent-space
 *   normal map converted from a painted height field with a Sobel kernel.
 * - Albedo textures are detail multipliers (mean luminance ~0.85-0.9,
 *   hue deviation baked in): terrain vertex colors carry the macro surface
 *   identity and must not be double-darkened.
 * - The terrain is ONE mesh with ONE material and world-planar UVs
 *   (u = wx/64, v = (wz + 0.5*wy)/64 in TerrainChunkBuilder), so road
 *   UVs do NOT span the road width and twin tyre tracks cannot be baked
 *   into a texture (they would stripe the cliffs; vertex colors already
 *   paint the wheel-polished rut bands). Instead, a material plugin
 *   (TerrainSplatPlugin below) blends gravel / cliff strata / scree / mud /
 *   alpine grass / snow detail sets per-pixel by slope + vertex-color
 *   identity inside the single terrain draw call. That is what stops the
 *   road and the cliff sharing one mottled texture.
 * - Wetness (setWetness) drives roughness/albedo/specular response plus
 *   clearcoat sheen and shader puddle patches on flat road areas.
 */

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** GLSL-style smoothstep; also supports reversed edges (edge0 > edge1). */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Fast deterministic integer lattice hash -> [0, 1). Replaces sin-hash. */
function hash2i(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const FIELD_SIZE = 512;

/**
 * Tileable value-noise fbm field in roughly [-1, 1]. Lattice coordinates
 * wrap at an integral cell count per octave, so the field is perfectly
 * periodic. Lattice values are precomputed per octave (the old code hashed
 * 4 corners per pixel per octave with Math.sin).
 */
function makeNoiseField(cells: number, octaves: number, seed: number): Float32Array {
  const size = FIELD_SIZE;
  const out = new Float32Array(size * size);
  let amp = 0.5;
  let c = cells;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const lat = new Float32Array(c * c);
    for (let j = 0; j < c; j++) {
      for (let i = 0; i < c; i++) lat[j * c + i] = hash2i(i, j, seed + o * 101);
    }
    const colI0 = new Int32Array(size);
    const colI1 = new Int32Array(size);
    const colU = new Float32Array(size);
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * c;
      const ix = Math.floor(gx);
      const fx = gx - ix;
      colI0[x] = ix % c;
      colI1[x] = (ix + 1) % c;
      colU[x] = fx * fx * (3 - 2 * fx);
    }
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * c;
      const iy = Math.floor(gy);
      const fy = gy - iy;
      const uy = fy * fy * (3 - 2 * fy);
      const row0 = (iy % c) * c;
      const row1 = ((iy + 1) % c) * c;
      const outRow = y * size;
      for (let x = 0; x < size; x++) {
        const ux = colU[x];
        const i0 = colI0[x];
        const i1 = colI1[x];
        const a = lat[row0 + i0];
        const b = lat[row0 + i1];
        const cc = lat[row1 + i0];
        const d = lat[row1 + i1];
        out[outRow + x] += ((a + (b - a) * ux + (cc - a) * uy + (a - b - cc + d) * ux * uy) * 2 - 1) * amp;
      }
    }
    norm += amp;
    amp *= 0.48;
    c *= 2;
  }
  const inv = 1 / norm;
  for (let i = 0; i < out.length; i++) out[i] *= inv;
  return out;
}

interface WorleyField {
  /** Distance to nearest feature point, in cell units (~0..0.75). */
  f1: Float32Array;
  /** F2 - F1: near zero on cell borders (gaps between stones/fragments). */
  edge: Float32Array;
  /** Per-cell random id in [0, 1) for per-stone tint variation. */
  id: Float32Array;
  size: number;
}

/** Tileable Worley cellular field (feature points jittered inside cells). */
function makeWorley(size: number, cells: number, seed: number): WorleyField {
  const f1 = new Float32Array(size * size);
  const edge = new Float32Array(size * size);
  const id = new Float32Array(size * size);
  const px = new Float32Array(cells * cells);
  const py = new Float32Array(cells * cells);
  const pr = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const k = j * cells + i;
      px[k] = i + 0.15 + 0.7 * hash2i(i, j, seed);
      py[k] = j + 0.15 + 0.7 * hash2i(i, j, seed + 7);
      pr[k] = hash2i(i, j, seed + 13);
    }
  }
  for (let y = 0; y < size; y++) {
    const gy = (y / size) * cells;
    const iy = Math.floor(gy);
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * cells;
      const ix = Math.floor(gx);
      let d1 = 1e9;
      let d2 = 1e9;
      let rid = 0;
      for (let j = -1; j <= 1; j++) {
        const cyRaw = iy + j;
        const cy = cyRaw < 0 ? cyRaw + cells : cyRaw >= cells ? cyRaw - cells : cyRaw;
        const yShift = cyRaw - cy;
        for (let i = -1; i <= 1; i++) {
          const cxRaw = ix + i;
          const cx = cxRaw < 0 ? cxRaw + cells : cxRaw >= cells ? cxRaw - cells : cxRaw;
          const xShift = cxRaw - cx;
          const k = cy * cells + cx;
          const dx = gx - (px[k] + xShift);
          const dy = gy - (py[k] + yShift);
          const d = dx * dx + dy * dy;
          if (d < d1) {
            d2 = d1;
            d1 = d;
            rid = pr[k];
          } else if (d < d2) {
            d2 = d;
          }
        }
      }
      const idx = y * size + x;
      const s1 = Math.sqrt(d1);
      f1[idx] = s1;
      edge[idx] = Math.sqrt(d2) - s1;
      id[idx] = rid;
    }
  }
  return { f1, edge, id, size };
}

/** Bilinear wrap upsample of a FIELD_SIZE field to `size` (hero set only). */
function upsampleField(field: Float32Array, size: number): Float32Array {
  const src = FIELD_SIZE;
  const out = new Float32Array(size * size);
  const colI0 = new Int32Array(size);
  const colI1 = new Int32Array(size);
  const colF = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const gx = (x / size) * src;
    const ix = Math.floor(gx);
    colI0[x] = ix % src;
    colI1[x] = (ix + 1) % src;
    colF[x] = gx - ix;
  }
  for (let y = 0; y < size; y++) {
    const gy = (y / size) * src;
    const iy = Math.floor(gy);
    const fy = gy - iy;
    const row0 = (iy % src) * src;
    const row1 = ((iy + 1) % src) * src;
    const outRow = y * size;
    for (let x = 0; x < size; x++) {
      const fx = colF[x];
      const a = field[row0 + colI0[x]];
      const b = field[row0 + colI1[x]];
      const c = field[row1 + colI0[x]];
      const d = field[row1 + colI1[x]];
      out[outRow + x] = a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    }
  }
  return out;
}

interface FieldBank {
  macro: Float32Array; // ~3 cells: large patches, kills tiling
  meso: Float32Array; // ~8 cells: surface shaping
  detail: Float32Array; // ~24 cells: aggregate / fracture scale
  micro: Float32Array; // ~64 cells: fine grain
  warp: Float32Array; // ~5 cells: domain warp for strata / streaks
  patch: Float32Array; // ~4 cells: crust / tar / lichen / puddle patches
  stone: WorleyField; // 512, 26 cells: embedded stones, mud clumps
  fine: WorleyField; // 512, 52 cells: aggregate chips, scree, tufts
  gravelStone: WorleyField; // 1024, 40 cells: hero road stones (~15 cm)
  grain: Float32Array; // per-pixel hash grain in [-0.5, 0.5], shared
}

function buildFieldBank(): FieldBank {
  return {
    macro: makeNoiseField(3, 3, 11),
    meso: makeNoiseField(8, 3, 23),
    detail: makeNoiseField(24, 3, 37),
    micro: makeNoiseField(64, 2, 41),
    warp: makeNoiseField(5, 3, 53),
    patch: makeNoiseField(4, 3, 67),
    stone: makeWorley(FIELD_SIZE, 26, 71),
    fine: makeWorley(FIELD_SIZE, 52, 83),
    gravelStone: makeWorley(1024, 40, 97),
    grain: (() => {
      const g = new Float32Array(FIELD_SIZE * FIELD_SIZE);
      for (let y = 0; y < FIELD_SIZE; y++) {
        for (let x = 0; x < FIELD_SIZE; x++) g[y * FIELD_SIZE + x] = hash2i(x, y, 909) - 0.5;
      }
      return g;
    })(),
  };
}

/** Per-pixel inputs handed to a surface painter. */
interface PaintContext {
  u: number;
  v: number;
  macro: number;
  meso: number;
  detail: number;
  micro: number;
  warp: number;
  patch: number;
  stoneF1: number;
  stoneEdge: number;
  stoneId: number;
  fineF1: number;
  fineEdge: number;
  fineId: number;
  /** Per-pixel hash grain in [-0.5, 0.5]; use sparingly (aliasing). */
  grain: number;
}

/** Painter output: albedo multiplier RGB, roughness, height (arbitrary units). */
interface PaintOut {
  r: number;
  g: number;
  b: number;
  rough: number;
  height: number;
}

type Painter = (c: PaintContext, out: PaintOut) => void;

/** Converts a height field into a tangent-space normal map (Sobel kernel). */
function heightToNormalMap(height: Float32Array, img: ImageData, size: number, strength: number): void {
  const data = img.data;
  const k = 0.125 * strength;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    const rowUp = (y === 0 ? size - 1 : y - 1) * size;
    const rowDown = (y === size - 1 ? 0 : y + 1) * size;
    for (let x = 0; x < size; x++) {
      const xm = x === 0 ? size - 1 : x - 1;
      const xp = x === size - 1 ? 0 : x + 1;
      // Sign convention preserved from the original generator (canvas y-down
      // vs UV v-up) so existing lighting direction does not flip.
      const dx =
        (height[rowUp + xm] + 2 * height[row + xm] + height[rowDown + xm] -
          (height[rowUp + xp] + 2 * height[row + xp] + height[rowDown + xp])) * k;
      const dy =
        (height[rowDown + xm] + 2 * height[rowDown + x] + height[rowDown + xp] -
          (height[rowUp + xm] + 2 * height[rowUp + x] + height[rowUp + xp])) * k;
      const inv = 127 / Math.hypot(dx, dy, 1);
      const i = 4 * (row + x);
      data[i] = 128 + dx * inv;
      data[i + 1] = 128 + dy * inv;
      data[i + 2] = 128 + inv;
      data[i + 3] = 255;
    }
  }
}

interface TexturePair {
  /** Albedo RGB, roughness in alpha (procedural) or factor (CC0 jpg). */
  albedo: Texture;
  /** Tangent-space normal map. */
  bump: Texture;
  /** Optional dedicated CC0 roughness map (grayscale in green channel). */
  rough?: Texture;
}

export type SurfaceMaterialKey =
  | 'schistRock'
  | 'gravel'
  | 'wetMud'
  | 'alpineGrass'
  | 'asphalt'
  | 'wetRock'
  | 'scree'
  | 'snow';

/**
 * Surface painters. Each designs albedo detail + roughness + height so the
 * surfaces read distinctly at driving distance and close-up, without the
 * high-contrast mottling ("leopard spots") of the previous generator:
 * albedo contrast is mostly carried by real features (stones, strata,
 * cracks, tufts) with crevice AO, not by blotchy noise amplitude.
 */
const PAINTERS: Record<SurfaceMaterialKey, Painter> = {
  // Mountain gravel road: compacted fines, embedded stones with per-stone
  // tint, pale dust settling in patches, dark soil in the gaps.
  gravel: (c, out) => {
    const stoneMask = smoothstep(0.46, 0.16, c.stoneF1);
    const gap = smoothstep(0.09, 0.015, c.stoneEdge);
    const dust = smoothstep(0.05, 0.5, c.macro);
    const soil = smoothstep(0.1, 0.55, -c.macro - c.patch * 0.4);
    const fines = 0.76 + c.detail * 0.13 + c.micro * 0.07 + dust * 0.16 - soil * 0.14;
    // Per-stone luminance: wide spread (dark basalt .. pale quartz) so the
    // aggregate still reads after mip averaging at chase-camera distance.
    let stoneLum = 0.62 + ((c.stoneId * 7.13) % 1) * 0.42;
    if (c.stoneId < 0.14) stoneLum = 0.5;
    else if (c.stoneId > 0.88) stoneLum = 1.05;
    stoneLum += c.micro * 0.05;
    let lum = mix(fines, stoneLum, stoneMask * 0.78);
    lum *= 1 - gap * 0.3; // shadowed soil between stones
    lum += c.grain * 0.045;
    const warm = c.stoneId * stoneMask + 0.5 * (1 - stoneMask);
    out.r = lum * (1.04 + warm * 0.09 + dust * 0.03);
    out.g = lum * (0.99 + dust * 0.01);
    out.b = lum * (0.88 - warm * 0.1 - dust * 0.03);
    // Worn stone tops polish smoother than the fines/dust between them.
    out.rough = clamp(mix(0.97, 0.72, stoneMask) + gap * 0.03 - dust * 0.02, 0.66, 1);
    const dome = Math.max(0, 1 - c.stoneF1 * 1.7);
    out.height = dome * dome * 1.25 * stoneMask + c.detail * 0.22 + c.micro * 0.09 - gap * 0.65;
  },

  // Asphalt: dark bitumen, pale/dark aggregate chips, thin cracks, glossy
  // patched tar seams and oil stains.
  asphalt: (c, out) => {
    const chipMask = smoothstep(0.48, 0.18, c.fineF1);
    const chipLum = 0.5 + ((c.fineId * 5.71) % 1) * 0.48;
    const base = 0.5 + c.detail * 0.07 + c.micro * 0.05 + c.macro * 0.04;
    let lum = mix(base, chipLum, chipMask * 0.82);
    const crackLine = 1 - Math.abs(c.meso * 0.9 + c.detail * 0.35);
    const crack = smoothstep(0.93, 0.995, crackLine);
    lum *= 1 - crack * 0.55;
    const tar = smoothstep(0.22, 0.48, c.patch) * smoothstep(0.1, -0.3, c.warp);
    lum = mix(lum, 0.36 + c.micro * 0.03, tar * 0.85);
    const oil = smoothstep(0.25, 0.6, -c.macro);
    lum *= 1 - oil * 0.28;
    lum += c.grain * 0.03;
    out.r = lum * 0.98;
    out.g = lum;
    out.b = lum * 1.05;
    out.rough = clamp(0.9 - chipMask * 0.1 - tar * 0.42 - oil * 0.32 + crack * 0.06, 0.34, 0.98);
    const dome = Math.max(0, 1 - c.fineF1 * 1.8);
    out.height = dome * 0.4 * chipMask + c.micro * 0.1 - crack * 0.55 - tar * 0.08;
  },

  // Wet mud: churned clumps, smeared wet sheen, dry cracked crust patches,
  // and near-mirror puddle blobs in the low patches.
  wetMud: (c, out) => {
    const clumpMask = smoothstep(0.5, 0.18, c.stoneF1);
    const gap = smoothstep(0.1, 0.02, c.stoneEdge);
    const crust = smoothstep(0.12, 0.45, c.patch);
    const puddle = smoothstep(0.2, 0.52, -c.patch + c.macro * 0.35) * (1 - crust);
    const smear = Math.sin((c.u * 2 + c.v * 11 + c.warp * 2.2) * Math.PI * 2) * 0.5 + 0.5;
    let lum = 0.68 + c.meso * 0.1 + c.detail * 0.06 + smear * 0.04;
    lum = mix(lum, 0.6 + ((c.stoneId * 3.7) % 1) * 0.22, clumpMask * 0.55);
    lum *= 1 - gap * 0.2;
    lum = mix(lum, 0.92 + c.micro * 0.05, crust * 0.8); // pale dry crust
    const crustCrack = crust * smoothstep(0.9, 0.99, 1 - Math.abs(c.detail));
    lum *= 1 - crustCrack * 0.4;
    lum = mix(lum, 0.34, puddle * 0.85); // dark water film
    out.r = lum * 1.07;
    out.g = lum * (0.9 + crust * 0.06);
    out.b = lum * (0.72 + crust * 0.14 + puddle * 0.18);
    out.rough = clamp(
      mix(mix(0.44, 0.58, clumpMask), 0.96, crust) - puddle * 0.5 + gap * 0.08,
      0.06,
      1,
    );
    const dome = Math.max(0, 1 - c.stoneF1 * 1.6);
    out.height =
      mix(dome * dome * 0.42 + c.meso * 0.22 - gap * 0.18, 0.05, puddle) - crustCrack * 0.3;
  },

  // Cliff schist: wavy sedimentary strata (warm ochre / cool grey bands at
  // LOW albedo contrast), fracture joints, dust in recesses, sparse lichen.
  // Deliberately no blotchy mottling.
  schistRock: (c, out) => {
    const phase = c.v * 7 + c.warp * 0.85 + c.meso * 0.22;
    const band = Math.sin(phase * Math.PI * 2);
    const bandSoft = band * 0.5 + 0.5;
    // Hard bedding-plane shadow line at each band boundary: the strata
    // cue that survives at 50-200 m, where smooth sine bands mip away.
    const frac0 = phase - Math.floor(phase);
    const bedding = smoothstep(0.86, 0.99, frac0) * smoothstep(1.0, 0.985, frac0 + 0.001)
      + smoothstep(0.04, 0.0, frac0);
    const joint = smoothstep(0.9, 0.99, 1 - Math.abs(c.detail * 0.8 + c.warp * 0.45));
    const joint2 = smoothstep(0.92, 0.995, 1 - Math.abs(c.meso * 0.7 - c.detail * 0.4));
    const dust = smoothstep(0.15, 0.55, -c.detail) * 0.55 + smoothstep(0.2, 0.6, c.macro) * 0.3;
    const rustBed = smoothstep(0.55, 0.9, band) * smoothstep(0.0, 0.45, c.patch);
    let lum = 0.8 + band * 0.11 + c.detail * 0.075 + c.micro * 0.035 + c.macro * 0.06;
    lum = mix(lum, 0.98, clamp01(dust) * 0.5); // pale scree dust in recesses
    lum *= 1 - joint * 0.42 - joint2 * 0.3;
    lum *= 1 - clamp01(bedding) * 0.34;
    out.r = lum * (0.97 + bandSoft * 0.16 + rustBed * 0.22);
    out.g = lum * (0.98 + bandSoft * 0.03 + rustBed * 0.02);
    out.b = lum * (1.0 - bandSoft * 0.17 - rustBed * 0.16);
    const lichen =
      smoothstep(0.4, 0.62, c.patch) * smoothstep(0.75, 0.25, Math.abs(band)) * 0.45;
    out.r = mix(out.r, 0.58, lichen);
    out.g = mix(out.g, 0.72, lichen);
    out.b = mix(out.b, 0.44, lichen);
    out.rough = clamp(0.92 - bandSoft * 0.07 + clamp01(dust) * 0.07 + joint * 0.04, 0.78, 1);
    // Sawtooth strata ledges + fracture grooves.
    const ledge = (Math.floor(phase) + smoothstep(0.72, 1, frac0)) / 7;
    out.height =
      ledge * 0.95 + c.detail * 0.26 + c.micro * 0.07 - joint * 0.65 - joint2 * 0.4
      - clamp01(bedding) * 0.3;
  },

  // Wet rock (fords, seepage faces): darker strata, glossy wet patches,
  // faint algae tint in the wet recesses.
  wetRock: (c, out) => {
    const phase = c.v * 6 + c.warp * 0.8 + c.meso * 0.2;
    const band = Math.sin(phase * Math.PI * 2);
    const joint = smoothstep(0.92, 0.995, 1 - Math.abs(c.detail * 0.85 + c.warp * 0.4));
    const wet = smoothstep(-0.08, 0.42, c.patch + c.meso * 0.3);
    let lum = 0.76 + band * 0.035 + c.detail * 0.04 + c.micro * 0.02;
    lum *= 1 - wet * 0.25;
    lum *= 1 - joint * 0.34;
    out.r = lum * (1.0 + band * 0.03);
    out.g = lum * (0.99 + wet * 0.05);
    out.b = lum * (0.97 + wet * 0.04);
    const algae = wet * smoothstep(0.2, 0.55, -c.detail) * 0.2;
    out.r = mix(out.r, 0.42, algae);
    out.g = mix(out.g, 0.58, algae);
    out.b = mix(out.b, 0.4, algae);
    out.rough = clamp(mix(0.74, 0.26, wet) + joint * 0.1, 0.2, 0.9);
    const frac = phase - Math.floor(phase);
    const ledge = (Math.floor(phase) + smoothstep(0.72, 1, frac)) / 6;
    out.height = ledge * 0.7 + c.detail * 0.16 - joint * 0.5;
  },

  // Scree / talus: angular fragments with flat tops, shadowed gaps, pale
  // dust fines settled between them.
  scree: (c, out) => {
    const fragMask = smoothstep(0.54, 0.2, c.stoneF1);
    const gap = smoothstep(0.1, 0.015, c.stoneEdge);
    const bigMask = smoothstep(0.46, 0.18, c.fineF1);
    const fines = 0.72 + c.detail * 0.1 + c.macro * 0.08;
    let fragLum = 0.56 + ((c.stoneId * 6.31) % 1) * 0.52;
    if (c.stoneId > 0.86) fragLum = 0.48; // occasional rusty fragment
    let lum = mix(fines, fragLum, fragMask * 0.95);
    lum = mix(lum, 0.66 + ((c.fineId * 4.3) % 1) * 0.4, bigMask * 0.5);
    lum *= 1 - gap * 0.55;
    lum += c.grain * 0.04;
    const warm = c.stoneId;
    out.r = lum * (1.0 + warm * 0.1);
    out.g = lum * 0.99;
    out.b = lum * (0.95 - warm * 0.12);
    out.rough = clamp(mix(0.98, 0.86, fragMask) + gap * 0.02, 0.8, 1);
    const flatTop = clamp01(Math.max(0, 1 - c.stoneF1 * 1.9) * 1.9);
    out.height = flatTop * 0.85 + bigMask * 0.3 + c.micro * 0.05 - gap * 0.5;
  },

  // Alpine grass/scrub ground: tuft clumps, blade speckle, dry straw
  // patches, dark soil gaps, rare pale flower specks.
  alpineGrass: (c, out) => {
    const tuftMask = smoothstep(0.52, 0.16, c.fineF1);
    const gap = smoothstep(0.11, 0.02, c.fineEdge);
    const dry = smoothstep(0.02, 0.48, c.patch + c.macro * 0.3);
    const blade = c.micro * 0.2 + c.grain * 0.14;
    let r = 0.62 + c.meso * 0.09 + blade * 0.5;
    let g = 0.84 + c.meso * 0.07 + blade;
    let b = 0.4 + blade * 0.35;
    const tuftShade = 0.66 + ((c.fineId * 5.13) % 1) * 0.52;
    r = mix(r, r * tuftShade, tuftMask);
    g = mix(g, g * tuftShade, tuftMask);
    b = mix(b, b * tuftShade, tuftMask);
    r = mix(r, 1.02, dry * 0.55); // dry straw
    g = mix(g, 0.86, dry * 0.55);
    b = mix(b, 0.48, dry * 0.55);
    r = mix(r, 0.36, gap * 0.85); // dark soil between tufts
    g = mix(g, 0.28, gap * 0.85);
    b = mix(b, 0.18, gap * 0.85);
    if (c.grain > 0.4965 && dry < 0.4) {
      r = mix(r, 1.0, 0.65);
      g = mix(g, 0.95, 0.65);
      b = mix(b, 0.72, 0.65);
    }
    out.r = r;
    out.g = g;
    out.b = b;
    out.rough = 0.98;
    const dome = Math.max(0, 1 - c.fineF1 * 1.7);
    out.height = dome * dome * 0.85 + c.micro * 0.18 - gap * 0.35;
  },

  // Snow: soft drifts, subtle sastrugi streaks, blue hollow shading and
  // sparse sparkle glints (bright + low roughness points).
  snow: (c, out) => {
    const sastrugi = Math.sin((c.u * 2 + c.v * 9 + c.warp * 2.4) * Math.PI * 2) * 0.5 + 0.5;
    const hollow = smoothstep(0.1, 0.55, -c.macro);
    let lum = 0.96 + c.macro * 0.035 + (sastrugi - 0.5) * 0.045 + c.micro * 0.012;
    out.r = lum * (0.94 - hollow * 0.05);
    out.g = lum * (0.97 - hollow * 0.02);
    out.b = lum * (1.02 + hollow * 0.03);
    out.rough = 0.58 + (sastrugi - 0.5) * 0.05 + hollow * 0.06;
    if (c.grain > 0.484) {
      out.r = 1;
      out.g = 1;
      out.b = 1;
      out.rough = 0.16;
    }
    out.height = c.macro * 0.32 + (sastrugi - 0.5) * 0.08 + c.micro * 0.035;
  },
};

interface SurfaceSetSpec {
  size: number;
  /**
   * Texture repeat scale against terrain world-planar UVs (uv = world/64,
   * so repeat metres = 64 / uvScale). If TerrainChunkBuilder changes its
   * UV divisor, rescale these proportionally; splat layer ratios follow.
   */
  uvScale: number;
  normalStrength: number;
  /** Sampling offset into the shared field bank, decorrelates the sets. */
  offsetU: number;
  offsetV: number;
  seed: number;
}

const SURFACE_SETS: Record<SurfaceMaterialKey, SurfaceSetSpec> = {
  // Hero road surface at 1024 (5.3 m repeat -> ~5 mm/px, stones stay crisp
  // in chase/cabin views); everything else 512.
  // M6: larger repeats (features big enough to read at gameplay distance)
  // and stronger normals; macro breakup in the splat shader hides tiling.
  gravel: { size: 1024, uvScale: 6.5, normalStrength: 0.65, offsetU: 0, offsetV: 0, seed: 101 },
  schistRock: { size: 512, uvScale: 2.6, normalStrength: 1.05, offsetU: 0.31, offsetV: 0.17, seed: 202 },
  wetMud: { size: 512, uvScale: 11, normalStrength: 2.2, offsetU: 0.57, offsetV: 0.43, seed: 303 },
  alpineGrass: { size: 512, uvScale: 12, normalStrength: 1.5, offsetU: 0.13, offsetV: 0.71, seed: 404 },
  asphalt: { size: 512, uvScale: 8, normalStrength: 1.7, offsetU: 0.83, offsetV: 0.29, seed: 505 },
  wetRock: { size: 512, uvScale: 2.8, normalStrength: 1.2, offsetU: 0.47, offsetV: 0.89, seed: 606 },
  scree: { size: 512, uvScale: 8, normalStrength: 1.7, offsetU: 0.67, offsetV: 0.07, seed: 707 },
  snow: { size: 512, uvScale: 7, normalStrength: 1.0, offsetU: 0.23, offsetV: 0.53, seed: 808 },
};

interface SplatLayer {
  albedo: Texture;
  bump: Texture;
  /** Layer UV = gravel UV * ratio (ratio of the sets' uvScales). */
  uvRatio: number;
  offsetU: number;
  offsetV: number;
}

/**
 * Per-pixel terrain splatting inside the single terrain material/draw call.
 *
 * Weights come from slope (geometric normal) + vertex-color identity painted
 * by TerrainChunkBuilder (warm bright = gravel road, dark warm = mud,
 * grey steep = cliff, grey mid-slope = scree/talus, green = alpine grass,
 * bright blue-white = snow). The blended detail replaces the base gravel
 * detail via a ratio against the gravel texel, so material albedoColor
 * (wetness darkening) and vertex colors keep working unchanged. A
 * large-scale (~140 m) breakup sample shifts thresholds/tint so the 4-9 m
 * detail repeats do not read as tiling, and wetness grows reflective
 * puddle patches on flat road areas.
 *
 * GLSL only: on the opt-in WebGPU path the plugin is incompatible and the
 * terrain falls back to the base gravel detail (previous behaviour).
 * Sampler budget: base albedo/bump/metallic + 6 layers (snow albedo only;
 * its normal is too subtle to spend a unit on) = 14, leaving room for
 * shadow + environment within the 16-unit WebGL2 minimum.
 */
class TerrainSplatPlugin extends MaterialPluginBase {
  public wetness = 0;
  private readonly layers: Record<'rock' | 'scree' | 'mud' | 'grass' | 'snow' | 'asphalt', SplatLayer>;
  private readonly layerList: SplatLayer[];
  // MaterialPluginBase registration inside super() calls getCustomCode()
  // before constructor body runs, so layers are captured via a super()
  // argument evaluation and read back there.
  private static pendingLayers: Record<'rock' | 'scree' | 'mud' | 'grass' | 'snow' | 'asphalt', SplatLayer> | null = null;

  private static capture(
    layers: Record<'rock' | 'scree' | 'mud' | 'grass' | 'snow' | 'asphalt', SplatLayer>,
  ): boolean {
    TerrainSplatPlugin.pendingLayers = layers;
    return true;
  }

  constructor(material: PBRMaterial, layers: Record<'rock' | 'scree' | 'mud' | 'grass' | 'snow' | 'asphalt', SplatLayer>) {
    super(material, 'DeadlyRoadsTerrainSplat', 200, {}, true, TerrainSplatPlugin.capture(layers));
    this.layers = layers;
    this.layerList = [layers.rock, layers.scree, layers.mud, layers.grass, layers.snow, layers.asphalt];
    this.doNotSerialize = true;
  }

  public override getSamplers(samplers: string[]): void {
    samplers.push(
      'drRockAlbedoSampler', 'drRockNormalSampler',
      'drScreeAlbedoSampler', 'drScreeNormalSampler',
      'drMudAlbedoSampler', 'drMudNormalSampler',
      'drGrassAlbedoSampler', 'drGrassNormalSampler',
      'drSnowAlbedoSampler',
      'drAsphaltAlbedoSampler', 'drAsphaltNormalSampler',
    );
  }

  public override getUniforms(): { externalUniforms: string[] } {
    return { externalUniforms: ['drWetness'] };
  }

  public override isReadyForSubMesh(): boolean {
    return this.layerList.every((l) => l.albedo.isReady() && l.bump.isReady());
  }

  public override bindForSubMesh(uniformBuffer: UniformBuffer): void {
    uniformBuffer.setTexture('drRockAlbedoSampler', this.layers.rock.albedo);
    uniformBuffer.setTexture('drRockNormalSampler', this.layers.rock.bump);
    uniformBuffer.setTexture('drScreeAlbedoSampler', this.layers.scree.albedo);
    uniformBuffer.setTexture('drScreeNormalSampler', this.layers.scree.bump);
    uniformBuffer.setTexture('drMudAlbedoSampler', this.layers.mud.albedo);
    uniformBuffer.setTexture('drMudNormalSampler', this.layers.mud.bump);
    uniformBuffer.setTexture('drGrassAlbedoSampler', this.layers.grass.albedo);
    uniformBuffer.setTexture('drGrassNormalSampler', this.layers.grass.bump);
    uniformBuffer.setTexture('drSnowAlbedoSampler', this.layers.snow.albedo);
    uniformBuffer.setTexture('drAsphaltAlbedoSampler', this.layers.asphalt.albedo);
    uniformBuffer.setTexture('drAsphaltNormalSampler', this.layers.asphalt.bump);
  }

  public override hardBindForSubMesh(
    _uniformBuffer: UniformBuffer,
    _scene: Scene,
    _engine: AbstractEngine,
    subMesh: SubMesh,
  ): void {
    subMesh.effect?.setFloat('drWetness', this.wetness);
  }

  public override hasTexture(texture: BaseTexture): boolean {
    return this.layerList.some((l) => l.albedo === texture || l.bump === texture);
  }

  public override getActiveTextures(activeTextures: BaseTexture[]): void {
    for (const l of this.layerList) activeTextures.push(l.albedo, l.bump);
  }

  public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType !== 'fragment') return null;
    const L = this.layers ?? TerrainSplatPlugin.pendingLayers;
    if (!L) return null;
    const uv = (layer: SplatLayer) =>
      `drUv * ${layer.uvRatio.toFixed(4)} + vec2(${layer.offsetU.toFixed(3)}, ${layer.offsetV.toFixed(3)})`;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
uniform sampler2D drRockAlbedoSampler;
uniform sampler2D drRockNormalSampler;
uniform sampler2D drScreeAlbedoSampler;
uniform sampler2D drScreeNormalSampler;
uniform sampler2D drMudAlbedoSampler;
uniform sampler2D drMudNormalSampler;
uniform sampler2D drGrassAlbedoSampler;
uniform sampler2D drGrassNormalSampler;
uniform sampler2D drSnowAlbedoSampler;
uniform sampler2D drAsphaltAlbedoSampler;
uniform sampler2D drAsphaltNormalSampler;
uniform float drWetness;
float drRoughRatio = 1.0;
`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
#ifdef ALBEDO
{
  vec2 drUv = vAlbedoUV;
  vec3 drVc = vec3(0.45, 0.44, 0.42);
  #ifdef VERTEXCOLOR
    drVc = vColor.rgb;
  #endif
  float drLum = dot(drVc, vec3(0.299, 0.587, 0.114));
  float drWarm = drVc.r - drVc.b;
  // drSlope = 1 - cos(face angle): 20deg=0.06, 30deg=0.13, 45deg=0.29,
  // 60deg=0.5. M6 thresholds are calibrated to that (the old 0.28-0.58
  // rock ramp gave a 45deg cliff almost no rock layer, so scree+gravel
  // detail washed every slope pale beige).
  float drSlope = 1.0 - clamp(geometricNormalW.y, 0.0, 1.0);
  // Two-scale breakup (~140 m + ~55 m, second from the rock set) shifts
  // thresholds and tint so the 5-12 m detail repeats never read as tiling.
  float drMacro = texture2D(albedoSampler, drUv * 0.043 + vec2(0.37, 0.71)).r;
  float drMacro2 = texture2D(drRockAlbedoSampler, drUv * 0.11 + vec2(0.13, 0.57)).g;
  float drBreak = (drMacro - 0.82) * 2.3 + (drMacro2 - 0.8) * 1.4;

  // Note: no reversed-edge smoothstep (undefined behaviour in GLSL ES).
  float wSnow = smoothstep(0.5, 0.72, drLum) * smoothstep(-0.02, 0.06, drVc.b - drVc.r)
    * (1.0 - smoothstep(0.3, 0.62, drSlope)) * 3.2;
  float wGrass = smoothstep(0.09, 0.17, drVc.g - drVc.b) * (1.0 - smoothstep(0.16, 0.3, drWarm))
    * (1.0 - smoothstep(0.24, 0.5, drSlope)) * 2.4;
  float wMud = smoothstep(0.15, 0.27, drWarm) * (1.0 - smoothstep(0.44, 0.6, drLum + drBreak * 0.25))
    * (1.0 - smoothstep(0.12, 0.34, drSlope))
    * (1.0 - smoothstep(0.1, 0.16, drVc.g - drVc.b) * 0.7) * 2.4;
  float wGravel = smoothstep(0.12, 0.24, drWarm) * smoothstep(0.38, 0.56, drLum)
    * (1.0 - smoothstep(0.1, 0.3, drSlope)) * 2.4
    + 0.22 * (1.0 - smoothstep(0.04, 0.16, drSlope)) * smoothstep(0.04, 0.12, drWarm) + 0.03;
  float wScree = smoothstep(0.05, 0.2, drSlope + drBreak * 0.12) * (1.0 - smoothstep(0.34, 0.6, drSlope))
    * (1.0 - smoothstep(0.55, 0.75, drLum))
    * (1.0 - smoothstep(0.05, 0.17, drWarm)) * 1.9
    + 0.3 * (1.0 - smoothstep(0.05, 0.18, drSlope)) * (1.0 - smoothstep(0.05, 0.14, drWarm))
    * smoothstep(0.3, 0.45, drLum);
  float wRock = smoothstep(0.13, 0.34, drSlope + drBreak * 0.1) * 3.8
    + (1.0 - smoothstep(0.04, 0.14, drWarm)) * smoothstep(0.08, 0.3, drSlope) * 0.9;
  // Tarmac: dark neutral, dead flat, g <= r (ford beds are teal, g > r).
  // Tarmac vertex color after the road warm-boost is ~(0.34,0.31,0.28):
  // warm ~0.065, dead flat. Gate slope hard so neutral scree slopes
  // (also dark + low-warm) never pick up the asphalt layer.
  float wAsphalt = (1.0 - smoothstep(0.07, 0.15, abs(drWarm - 0.05)))
    * (1.0 - smoothstep(0.38, 0.5, drLum)) * (1.0 - smoothstep(0.02, 0.08, drSlope))
    * (1.0 - smoothstep(0.0, 0.03, drVc.g - drVc.r)) * 3.2;

  float drWsum = wSnow + wGrass + wMud + wGravel + wScree + wRock + wAsphalt + 1e-4;
  wSnow /= drWsum; wGrass /= drWsum; wMud /= drWsum;
  wGravel /= drWsum; wScree /= drWsum; wRock /= drWsum; wAsphalt /= drWsum;

  vec4 drGravelTex = texture2D(albedoSampler, drUv);
  vec4 drRockTex = texture2D(drRockAlbedoSampler, ${uv(L.rock)});
  vec4 drScreeTex = texture2D(drScreeAlbedoSampler, ${uv(L.scree)});
  vec4 drMudTex = texture2D(drMudAlbedoSampler, ${uv(L.mud)});
  vec4 drGrassTex = texture2D(drGrassAlbedoSampler, ${uv(L.grass)});
  vec4 drSnowTex = texture2D(drSnowAlbedoSampler, ${uv(L.snow)});
  vec4 drAsphaltTex = texture2D(drAsphaltAlbedoSampler, ${uv(L.asphalt)});

  // Re-expose dark CC0 photogrammetry JPG carriers so cliffs, forest turf,
  // and gravel roads read bright, crisp, and sunlit instead of muddy brown.
  vec3 drGravelLift = clamp(drGravelTex.rgb * 1.24 + vec3(0.04, 0.038, 0.034), 0.0, 1.0);
  vec3 drRockLift = clamp(drRockTex.rgb * 1.95 + vec3(0.095, 0.10, 0.115), 0.0, 1.0);
  vec3 drMudLift = clamp(drMudTex.rgb * 1.42 + vec3(0.03, 0.024, 0.018), 0.0, 1.0);
  vec3 drGrassLift = clamp(drGrassTex.rgb * 1.62 + vec3(0.04, 0.058, 0.036), 0.0, 1.0);

  vec4 drDetail = vec4(drGravelLift, drGravelTex.a) * wGravel
    + vec4(drRockLift, drRockTex.a) * wRock
    + drScreeTex * wScree
    + vec4(drMudLift, drMudTex.a) * wMud
    + vec4(drGrassLift, drGrassTex.a) * wGrass
    + drSnowTex * wSnow
    + drAsphaltTex * wAsphalt;
  drDetail.rgb *= 0.96 + drBreak * 0.44;
  // Photorealistic cliff schist/granite lift: crisp sunlit ridge highlights.
  float drRockSun = clamp(geometricNormalW.y * 0.65 + 0.35, 0.40, 1.0);
  drDetail.rgb = mix(drDetail.rgb, drDetail.rgb * (1.14 + drRockSun * 0.16) + vec3(0.04, 0.044, 0.052), wRock * 0.72);
  // Crisp sunlit alpine snow: keep snow luminous with cool blue-white micro-sheen.
  drDetail.rgb = mix(drDetail.rgb, max(drDetail.rgb * 1.15, vec3(0.84, 0.89, 0.96)), wSnow * 0.62);
  drDetail.a = mix(drDetail.a, 0.48, wSnow * 0.55);
  // Natural desaturated micro-contrast (avoids cartoon oversaturation while
  // keeping photogrammetry detail crisp at driving distance).
  float drDetailLum = dot(drDetail.rgb, vec3(0.299, 0.587, 0.114));
  drDetail.rgb = mix(vec3(drDetailLum), drDetail.rgb, 1.08);

  // Puddles & wet-road sheen: reflective patches grow on flat road with wetness.
  float drFlat = 1.0 - smoothstep(0.03, 0.15, drSlope);
  float drPuddle = smoothstep(0.32, 0.82, drWetness) * drFlat * (wGravel + wMud + wAsphalt)
    * smoothstep(0.26, 0.58, (0.94 - drMacro) * 1.95 + wMud * 0.48);
  drDetail.rgb *= 1.0 - drPuddle * 0.26;
  drDetail.a = mix(drDetail.a, 0.045, drPuddle * 0.94);

  vec2 drNormalXY = vec2(0.0);
  #ifdef BUMP
    drNormalXY = (texture2D(bumpSampler, drUv).xy * 2.0 - 1.0) * wGravel
      + (texture2D(drRockNormalSampler, ${uv(L.rock)}).xy * 2.0 - 1.0) * wRock * 1.18
      + (texture2D(drScreeNormalSampler, ${uv(L.scree)}).xy * 2.0 - 1.0) * wScree
      + (texture2D(drMudNormalSampler, ${uv(L.mud)}).xy * 2.0 - 1.0) * wMud * 1.12
      + (texture2D(drGrassNormalSampler, ${uv(L.grass)}).xy * 2.0 - 1.0) * wGrass
      + (texture2D(drAsphaltNormalSampler, ${uv(L.asphalt)}).xy * 2.0 - 1.0) * wAsphalt;
    drNormalXY *= mix(1.08, 0.18, drPuddle);
  #endif
  // Crisp crevice AO: darken tight fractures without muddying sunlit rock faces.
  drDetail.rgb *= 1.0 - clamp(length(drNormalXY), 0.0, 1.0) * 0.16 * (1.0 - drPuddle);

  surfaceAlbedo *= drDetail.rgb / max(drGravelTex.rgb, vec3(0.25));
  drRoughRatio = drDetail.a / max(drGravelTex.a, 0.2);

  #ifdef BUMP
    vec3 drTS = normalize(vec3(drNormalXY, 1.0));
    mat3 drTBN = cotangent_frame(geometricNormalW, vPositionW, drUv, vec2(1.0, 1.0));
    normalW = normalize(drTBN * drTS);
  #endif
}
#endif
`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `
metallicRoughness.g = clamp(metallicRoughness.g * drRoughRatio, 0.03, 1.0);
`,
    };
  }
}


/**
 * Cheap vertex wind sway for foliage (Milestone 3). Displacement is weighted
 * by local height (trunk base / shrub root stays planted, crown/tips move),
 * phase-varied by vertex color so instances don't sway in lockstep.
 * GLSL only, mirroring TerrainSplatPlugin: on WebGPU the plugin is skipped
 * and foliage is static (previous behaviour). Shadow depth passes do not
 * sway; amplitude is centimetres, so shadow mismatch is invisible.
 */
class WindSwayPlugin extends MaterialPluginBase {
  public time = 0;
  public strength = 1;
  private readonly amplitude: number;
  private readonly baseY: number;
  private readonly spanY: number;

  constructor(material: PBRMaterial, amplitude: number, baseY: number, spanY: number) {
    super(material, 'DeadlyRoadsWindSway', 210, {}, true);
    this.amplitude = amplitude;
    this.baseY = baseY;
    this.spanY = spanY;
    this.doNotSerialize = true;
  }

  public override getUniforms(): { externalUniforms: string[] } {
    return { externalUniforms: ['drWindTime', 'drWindAmp', 'drWindBaseY', 'drWindSpanY'] };
  }

  public override isReadyForSubMesh(): boolean {
    return true;
  }

  public override hardBindForSubMesh(
    _uniformBuffer: UniformBuffer,
    _scene: Scene,
    _engine: AbstractEngine,
    subMesh: SubMesh,
  ): void {
    const effect = subMesh.effect;
    if (!effect) return;
    effect.setFloat('drWindTime', this.time);
    effect.setFloat('drWindAmp', this.amplitude * this.strength);
    effect.setFloat('drWindBaseY', this.baseY);
    effect.setFloat('drWindSpanY', this.spanY);
  }

  public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType !== 'vertex') return null;
    return {
      CUSTOM_VERTEX_DEFINITIONS: `
uniform float drWindTime;
uniform float drWindAmp;
uniform float drWindBaseY;
uniform float drWindSpanY;
`,
      CUSTOM_VERTEX_UPDATE_POSITION: `
{
  float drWindW = clamp((positionUpdated.y - drWindBaseY) / drWindSpanY, 0.0, 1.0);
  drWindW *= drWindW;
  float drPhase = 0.0;
  #ifdef VERTEXCOLOR
    drPhase = colorUpdated.r * 23.0 + colorUpdated.g * 11.0;
  #endif
  float drGust = 0.65 + 0.35 * sin(drWindTime * 0.37 + drPhase * 0.31);
  float drSway = sin(drWindTime * 1.7 + drPhase + positionUpdated.y * 0.55)
    + 0.55 * sin(drWindTime * 3.13 + drPhase * 1.71);
  positionUpdated.x += drSway * drWindAmp * drWindW * drGust;
  positionUpdated.z += cos(drWindTime * 1.31 + drPhase) * drWindAmp * 0.62 * drWindW * drGust;
}
`,
    };
  }
}

/**
 * Generates procedural PBR materials for the Himalayan terrain and props:
 * gravel road, asphalt, wet mud, cliff schist, wet rock, scree, alpine
 * grass, snow, animated water crossings, foliage and boulders, with
 * real-time wetness response. Original procedural assets only.
 *
 * Notes for maintainers:
 * - Effective roughness = material.roughness x roughness packed in the
 *   albedo texture alpha; values below are tuned as a product.
 * - Texture pairs are shared between materials (terrain/gravel, schist/
 *   boulder) and bump strength lives on the texture (`texture.level`), so
 *   materials sharing a pair must agree on bump level.
 * - terrainMaterial carries the TerrainSplatPlugin; the standalone surface
 *   materials (asphalt, wetRock, scree, snow, ...) are ready for future
 *   road-ribbon/ford meshes without changing terrain draw calls.
 */
export class ProceduralPBRMaterials {
  public readonly terrainMaterial: PBRMaterial;
  public readonly schistRockMaterial: PBRMaterial;
  public readonly gravelMaterial: PBRMaterial;
  public readonly wetMudMaterial: PBRMaterial;
  public readonly alpineGrassMaterial: PBRMaterial;
  public readonly asphaltMaterial: PBRMaterial;
  public readonly wetRockMaterial: PBRMaterial;
  public readonly screeMaterial: PBRMaterial;
  public readonly snowMaterial: PBRMaterial;
  public readonly waterCrossingMaterial: PBRMaterial;
  public readonly pineTrunkMaterial: PBRMaterial;
  public readonly pineFoliageMaterial: PBRMaterial;
  public readonly shrubMaterial: PBRMaterial;
  public readonly boulderMaterial: PBRMaterial;
  public readonly timberMaterial: PBRMaterial;
  public readonly steelMaterial: PBRMaterial;
  /** Wall-clock time spent generating all procedural textures (ms). */
  public readonly generationTimeMs: number;

  private readonly textures: Texture[] = [];
  private readonly materials: PBRMaterial[] = [];
  private readonly waterAlbedo: DynamicTexture;
  private readonly waterBump: DynamicTexture;
  private readonly splatPlugin: TerrainSplatPlugin;
  private readonly windPlugins: WindSwayPlugin[] = [];
  private windTime = 0;
  private wetness = 0;
  private baseFoliageRgb: [number, number, number] = [0.68, 0.78, 0.64];
  private baseShrubRgb: [number, number, number] = [0.54, 0.62, 0.44];
  private baseTrunkRgb: [number, number, number] = [0.56, 0.46, 0.38];
  private baseBoulderRgb: [number, number, number] = [0.4, 0.38, 0.35];

  constructor(scene: Scene) {
    const t0 = performance.now();
    const bank = buildFieldBank();
    const sets = {} as Record<SurfaceMaterialKey, TexturePair>;
    for (const kind of Object.keys(SURFACE_SETS) as SurfaceMaterialKey[]) {
      sets[kind] = this.createSurfaceTexturePair(scene, kind, bank);
    }
    // CC0 photogrammetry PBR (Poly Haven, CC0 — see docs/OPEN_SOURCE_REFERENCES.md Entry 247):
    // real cliff rock, mud, alpine snow, forest floor, weathered timber, rusted steel,
    // gravel, and tree bark replace flat procedural textures. Self-hosted 512px JPEGs
    // with automatic procedural fallback if loading is unavailable.
    const cc0Cliff = this.createCc0TexturePair512(scene, 'cliff', SURFACE_SETS.schistRock.uvScale, sets.schistRock);
    const cc0Mud = this.createCc0TexturePair512(scene, 'mud', SURFACE_SETS.wetMud.uvScale, sets.wetMud);
    const cc0Snow = this.createCc0TexturePair512(scene, 'snow', SURFACE_SETS.snow.uvScale, sets.snow);
    const cc0Forest = this.createCc0TexturePair512(scene, 'forest', SURFACE_SETS.alpineGrass.uvScale, sets.alpineGrass);
    const cc0Timber = this.createCc0TexturePair512(scene, 'timber', 2.4, sets.schistRock);
    const cc0Steel = this.createCc0TexturePair512(scene, 'steel', 2.4, sets.asphalt);
    const cc0Gravel = this.createCc0TexturePair(scene, 'gravelly_sand', SURFACE_SETS.gravel.uvScale);
    const cc0Bark = this.createCc0TexturePair(scene, 'tree_bark_03', 2.2);
    sets.schistRock = cc0Cliff;
    sets.wetMud = cc0Mud;
    sets.snow = cc0Snow;
    sets.alpineGrass = cc0Forest;
    sets.gravel = cc0Gravel;
    const botanicalConifer = this.createBotanicalConiferTextures(scene);
    const waterTextures = this.createWaterCrossingTextures(scene, bank);
    this.waterAlbedo = waterTextures.albedo;
    this.waterBump = waterTextures.bump;
    this.generationTimeMs = performance.now() - t0;

    // Master terrain material: gravel detail as the base layer, splat plugin
    // blends rock/scree/mud/grass/snow detail by slope + vertex color.
    this.terrainMaterial = this.buildPbrMaterial(
      scene, 'mat-himalayan-terrain', sets.gravel,
      new Color3(0.96, 0.96, 0.96), 0.92, 0.85, 0.5,
    );
    this.terrainMaterial.clearCoat.isEnabled = true;
    this.terrainMaterial.clearCoat.intensity = 0;
    this.terrainMaterial.clearCoat.roughness = 0.16;

    const gravelScale = SURFACE_SETS.gravel.uvScale;
    const layer = (kind: SurfaceMaterialKey, offsetU: number, offsetV: number): SplatLayer => ({
      albedo: sets[kind].albedo,
      bump: sets[kind].bump,
      uvRatio: SURFACE_SETS[kind].uvScale / gravelScale,
      offsetU,
      offsetV,
    });
    this.splatPlugin = new TerrainSplatPlugin(this.terrainMaterial, {
      rock: layer('schistRock', 0.19, 0.41),
      scree: layer('scree', 0.53, 0.11),
      mud: layer('wetMud', 0.71, 0.29),
      grass: layer('alpineGrass', 0.07, 0.83),
      snow: layer('snow', 0.37, 0.61),
      asphalt: layer('asphalt', 0.61, 0.47),
    });

    this.schistRockMaterial = this.buildPbrMaterial(
      scene, 'mat-schist-rock', sets.schistRock,
      new Color3(0.56, 0.55, 0.53), 0.9, 0.95, 0.44,
    );

    this.gravelMaterial = this.buildPbrMaterial(
      scene, 'mat-road-gravel', sets.gravel,
      new Color3(0.58, 0.5, 0.4), 0.9, 0.85, 0.5,
    );
    this.gravelMaterial.clearCoat.isEnabled = true;
    this.gravelMaterial.clearCoat.intensity = 0;
    this.gravelMaterial.clearCoat.roughness = 0.2;

    // Mud texture roughness already averages ~0.45 (puddles ~0.06), so the
    // material factor stays high; clearcoat sells the wet film.
    this.wetMudMaterial = this.buildPbrMaterial(
      scene, 'mat-road-wet-mud', sets.wetMud,
      new Color3(0.44, 0.34, 0.25), 0.85, 0.6, 0.8,
    );
    this.wetMudMaterial.clearCoat.isEnabled = true;
    this.wetMudMaterial.clearCoat.intensity = 0.35;
    this.wetMudMaterial.clearCoat.roughness = 0.12;

    this.alpineGrassMaterial = this.buildPbrMaterial(
      scene, 'mat-alpine-grass', sets.alpineGrass,
      new Color3(0.4, 0.48, 0.34), 0.98, 0.75, 0.32,
    );
    this.alpineGrassMaterial.sheen.isEnabled = true;
    this.alpineGrassMaterial.sheen.intensity = 0.25;
    this.alpineGrassMaterial.sheen.color = new Color3(0.45, 0.55, 0.3);
    this.alpineGrassMaterial.sheen.roughness = 0.6;

    this.asphaltMaterial = this.buildPbrMaterial(
      scene, 'mat-road-asphalt', sets.asphalt,
      new Color3(0.3, 0.3, 0.32), 0.92, 0.45, 0.55,
    );
    this.asphaltMaterial.clearCoat.isEnabled = true;
    this.asphaltMaterial.clearCoat.intensity = 0.08;
    this.asphaltMaterial.clearCoat.roughness = 0.14;

    this.wetRockMaterial = this.buildPbrMaterial(
      scene, 'mat-wet-rock', sets.wetRock,
      new Color3(0.4, 0.39, 0.37), 0.8, 0.65, 0.75,
    );
    this.wetRockMaterial.clearCoat.isEnabled = true;
    this.wetRockMaterial.clearCoat.intensity = 0.4;
    this.wetRockMaterial.clearCoat.roughness = 0.1;

    this.screeMaterial = this.buildPbrMaterial(
      scene, 'mat-scree', sets.scree,
      new Color3(0.48, 0.44, 0.38), 0.96, 0.95, 0.38,
    );

    this.snowMaterial = this.buildPbrMaterial(
      scene, 'mat-snow', sets.snow,
      new Color3(0.92, 0.95, 1.0), 0.85, 0.35, 0.7,
    );
    this.snowMaterial.sheen.isEnabled = true;
    this.snowMaterial.sheen.intensity = 0.3;
    this.snowMaterial.sheen.color = new Color3(0.8, 0.88, 1.0);
    this.snowMaterial.sheen.roughness = 0.5;

    // Animated shallow water-crossing stream. Water is a dielectric:
    // metallic 0 + low roughness + full specular gives sun glint.
    this.waterCrossingMaterial = new PBRMaterial('mat-water-crossing', scene);
    this.waterCrossingMaterial.albedoTexture = this.waterAlbedo;
    this.waterCrossingMaterial.bumpTexture = this.waterBump;
    this.waterCrossingMaterial.bumpTexture.level = 0.75;
    this.waterCrossingMaterial.albedoColor = new Color3(0.72, 0.88, 0.94);
    this.waterCrossingMaterial.metallic = 0.0;
    this.waterCrossingMaterial.roughness = 0.08;
    this.waterCrossingMaterial.specularIntensity = 1.15;
    this.waterCrossingMaterial.alpha = 0.74;
    this.waterCrossingMaterial.maxSimultaneousLights = 6;
    this.waterCrossingMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.waterCrossingMaterial.backFaceCulling = false;
    this.materials.push(this.waterCrossingMaterial);

    // Vegetation & boulders for ThinInstances and rockfalls. Trunks/foliage
    // borrow surface normal+roughness detail (no albedo) so they stop
    // reading as flat-shaded plastic; per-instance color variation is
    // applied in TerrainChunkBuilder, and a soft sheen lobe fakes the
    // bright rim real conifer foliage shows against the sun.
    this.pineTrunkMaterial = new PBRMaterial('mat-pine-trunk', scene);
    this.pineTrunkMaterial.albedoTexture = cc0Bark.albedo;
    this.pineTrunkMaterial.albedoColor = new Color3(0.72, 0.62, 0.52);
    this.pineTrunkMaterial.bumpTexture = cc0Bark.bump;
    this.pineTrunkMaterial.metallicTexture = cc0Bark.albedo;
    this.pineTrunkMaterial.useRoughnessFromMetallicTextureAlpha = true;
    this.pineTrunkMaterial.useRoughnessFromMetallicTextureGreen = false;
    this.pineTrunkMaterial.useMetallnessFromMetallicTextureBlue = false;
    this.pineTrunkMaterial.metallic = 0.0;
    this.pineTrunkMaterial.roughness = 0.98;
    this.pineTrunkMaterial.specularIntensity = 0.25;
    this.pineTrunkMaterial.maxSimultaneousLights = 6;
    this.materials.push(this.pineTrunkMaterial);

    // Botanical alpha-cutout conifer foliage (Himalayan deodar / spruce):
    // 512x512 individual needle-branch alpha-cutout texture + tangent normal map
    // kills flat solid-green polygon silhouettes while staying single-pass ALPHATEST.
    this.pineFoliageMaterial = new PBRMaterial('mat-pine-foliage', scene);
    this.pineFoliageMaterial.albedoTexture = botanicalConifer.albedo;
    this.pineFoliageMaterial.useAlphaFromAlbedoTexture = true;
    this.pineFoliageMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    this.pineFoliageMaterial.alphaCutOff = 0.42;
    this.pineFoliageMaterial.backFaceCulling = false;
    this.pineFoliageMaterial.albedoColor = new Color3(0.88, 0.96, 0.82);
    // Canopy local Y spans roughly -3.3..3.3 (see pineCanopyMesh).
    this.windPlugins.push(new WindSwayPlugin(this.pineFoliageMaterial, 0.055, -3.3, 6.6));
    this.pineFoliageMaterial.bumpTexture = botanicalConifer.bump;
    this.pineFoliageMaterial.bumpTexture.level = 0.85;
    this.pineFoliageMaterial.metallic = 0.0;
    this.pineFoliageMaterial.roughness = 0.84;
    this.pineFoliageMaterial.specularIntensity = 0.32;
    this.pineFoliageMaterial.sheen.isEnabled = true;
    this.pineFoliageMaterial.sheen.intensity = 0.38;
    this.pineFoliageMaterial.sheen.color = new Color3(0.42, 0.54, 0.34);
    this.pineFoliageMaterial.sheen.roughness = 0.58;
    this.pineFoliageMaterial.maxSimultaneousLights = 6;
    this.materials.push(this.pineFoliageMaterial);

    this.shrubMaterial = new PBRMaterial('mat-alpine-shrub', scene);
    this.shrubMaterial.albedoTexture = botanicalConifer.albedo;
    this.shrubMaterial.useAlphaFromAlbedoTexture = true;
    this.shrubMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    this.shrubMaterial.alphaCutOff = 0.38;
    this.shrubMaterial.albedoColor = new Color3(0.58, 0.66, 0.46);
    this.shrubMaterial.bumpTexture = botanicalConifer.bump;
    this.shrubMaterial.bumpTexture.level = 0.78;
    this.shrubMaterial.metallic = 0.0;
    this.shrubMaterial.roughness = 0.88;
    this.shrubMaterial.specularIntensity = 0.28;
    this.shrubMaterial.sheen.isEnabled = true;
    this.shrubMaterial.sheen.intensity = 0.28;
    this.shrubMaterial.sheen.color = new Color3(0.45, 0.52, 0.3);
    this.shrubMaterial.sheen.roughness = 0.62;
    // Double-sided: grass-tuft & scrub bough cards share this material.
    this.shrubMaterial.backFaceCulling = false;
    this.shrubMaterial.maxSimultaneousLights = 6;
    // Shrub/tuft local Y spans roughly -0.7..0.7 / 0..0.62.
    this.windPlugins.push(new WindSwayPlugin(this.shrubMaterial, 0.035, -0.4, 1.1));
    this.materials.push(this.shrubMaterial);

    this.boulderMaterial = this.buildPbrMaterial(
      scene, 'mat-rockfall-boulder', sets.schistRock,
      new Color3(0.54, 0.52, 0.49), 0.88, 0.95, 0.42,
    );

    this.timberMaterial = this.buildPbrMaterial(
      scene, 'mat-cc0-timber', cc0Timber,
      new Color3(0.84, 0.78, 0.7), 0.86, 0.85, 0.28,
    );
    this.steelMaterial = this.buildPbrMaterial(
      scene, 'mat-cc0-steel', cc0Steel,
      new Color3(0.76, 0.72, 0.68), 0.68, 0.85, 0.62,
    );
    this.steelMaterial.metallic = 0.62;
  }

  public getWetness(): number {
    return this.wetness;
  }

  /**
   * Per-level material palette (M8): vegetation, trunk, boulder and water
   * albedos follow the level (desert sandstone, autumn copper foliage,
   * monsoon deep green…). Terrain/road identity rides vertex colors in
   * TerrainChunkBuilder; this covers the shared prop materials.
   */
  public applyLevelPalette(palette: LevelPalette): void {
    const set = (mat: PBRMaterial, rgb: readonly [number, number, number]) =>
      mat.albedoColor.set(rgb[0], rgb[1], rgb[2]);
    // Lift botanical foliage tint gently so the rich needle branch texture
    // retains natural olive/spruce depth without crushing to black or neon.
    this.baseFoliageRgb = [
      clamp(palette.foliageAlbedo[0] * 1.65 + 0.36, 0.38, 0.98),
      clamp(palette.foliageAlbedo[1] * 1.52 + 0.34, 0.42, 0.98),
      clamp(palette.foliageAlbedo[2] * 1.55 + 0.30, 0.32, 0.94),
    ];
    this.baseShrubRgb = [
      clamp(palette.shrubAlbedo[0] * 1.45 + 0.24, 0.24, 0.92),
      clamp(palette.shrubAlbedo[1] * 1.35 + 0.22, 0.26, 0.92),
      clamp(palette.shrubAlbedo[2] * 1.4 + 0.2, 0.2, 0.88),
    ];
    this.baseTrunkRgb = [palette.trunkAlbedo[0], palette.trunkAlbedo[1], palette.trunkAlbedo[2]];
    this.baseBoulderRgb = [palette.boulderAlbedo[0], palette.boulderAlbedo[1], palette.boulderAlbedo[2]];
    this.pineFoliageMaterial.albedoColor.set(...this.baseFoliageRgb);
    this.pineFoliageMaterial.sheen.color.set(
      palette.foliageAlbedo[0], palette.foliageAlbedo[1], palette.foliageAlbedo[2],
    );
    this.shrubMaterial.albedoColor.set(...this.baseShrubRgb);
    set(this.pineTrunkMaterial, palette.trunkAlbedo);
    set(this.boulderMaterial, palette.boulderAlbedo);
    set(this.waterCrossingMaterial, palette.waterAlbedo);
    set(this.screeMaterial, palette.shoulderOuter);
    set(this.snowMaterial, palette.snow);
    if (this.wetness > 0) {
      this.setWetness(this.wetness, true);
    }
  }

  /**
   * Dynamically updates road/terrain wetness [0..1] in response to
   * rain/storm weather: reduces roughness, raises specular + clearcoat
   * response, darkens albedo (wet surfaces absorb more light), and grows
   * shader puddle patches on flat road. Called from the weather system
   * potentially every frame, so unchanged values early-out.
   */
  public setWetness(wetness: number, force = false): void {
    const w = clamp(wetness, 0, 1);
    if (!force && Math.abs(w - this.wetness) < 0.002) return;
    this.wetness = w;
    this.splatPlugin.wetness = w;

    const terrainTone = 0.96 - w * 0.26; // 0.96 -> 0.70
    this.terrainMaterial.roughness = 0.92 - w * 0.5; // 0.92 dry -> 0.42 wet
    this.terrainMaterial.albedoColor.set(terrainTone, terrainTone, terrainTone);
    this.terrainMaterial.specularIntensity = 0.5 + w * 0.55;
    this.terrainMaterial.clearCoat.intensity = w * 0.55;
    this.terrainMaterial.clearCoat.roughness = 0.16 - w * 0.08;

    this.gravelMaterial.roughness = 0.9 - w * 0.46;
    const gTone = 1 - w * 0.28;
    this.gravelMaterial.albedoColor.set(0.58 * gTone, 0.5 * gTone, 0.4 * gTone);
    this.gravelMaterial.specularIntensity = 0.5 + w * 0.55;
    this.gravelMaterial.clearCoat.intensity = w * 0.5;

    this.asphaltMaterial.roughness = 0.92 - w * 0.52; // wet asphalt goes glossy
    const aTone = 1 - w * 0.32;
    this.asphaltMaterial.albedoColor.set(0.3 * aTone, 0.3 * aTone, 0.32 * aTone);
    this.asphaltMaterial.specularIntensity = 0.55 + w * 0.6;
    this.asphaltMaterial.clearCoat.intensity = 0.08 + w * 0.62;
    this.asphaltMaterial.clearCoat.roughness = 0.14 - w * 0.07;

    this.schistRockMaterial.roughness = 0.92 - w * 0.46;
    const sTone = 1 - w * 0.27;
    this.schistRockMaterial.albedoColor.set(0.42 * sTone, 0.4 * sTone, 0.37 * sTone);
    this.schistRockMaterial.specularIntensity = 0.42 + w * 0.5;

    this.wetRockMaterial.roughness = 0.8 - w * 0.34;
    const wrTone = 1 - w * 0.2;
    this.wetRockMaterial.albedoColor.set(0.4 * wrTone, 0.39 * wrTone, 0.37 * wrTone);
    this.wetRockMaterial.clearCoat.intensity = 0.4 + w * 0.45;

    this.screeMaterial.roughness = 0.96 - w * 0.4;
    const scTone = 1 - w * 0.24;
    this.screeMaterial.albedoColor.set(0.48 * scTone, 0.44 * scTone, 0.38 * scTone);

    this.wetMudMaterial.roughness = 0.85 - w * 0.36; // puddles go near-mirror
    const mTone = 1 - w * 0.3;
    this.wetMudMaterial.albedoColor.set(0.44 * mTone, 0.34 * mTone, 0.25 * mTone);
    this.wetMudMaterial.specularIntensity = 0.8 + w * 0.4;
    this.wetMudMaterial.clearCoat.intensity = 0.35 + w * 0.5;
    this.wetMudMaterial.clearCoat.roughness = 0.12 - w * 0.05;

    this.alpineGrassMaterial.roughness = 0.98 - w * 0.34;
    const grTone = 1 - w * 0.22;
    this.alpineGrassMaterial.albedoColor.set(0.4 * grTone, 0.48 * grTone, 0.34 * grTone);

    // Wet snow turns to darker, glossier slush.
    this.snowMaterial.roughness = 0.85 - w * 0.38;
    const snTone = 1 - w * 0.16;
    this.snowMaterial.albedoColor.set(0.92 * snTone, 0.95 * snTone, 1.0 * snTone);
    this.snowMaterial.specularIntensity = 0.7 + w * 0.35;

    this.boulderMaterial.roughness = 0.9 - w * 0.45;
    const bTone = 1 - w * 0.26;
    this.boulderMaterial.albedoColor.set(
      this.baseBoulderRgb[0] * bTone,
      this.baseBoulderRgb[1] * bTone,
      this.baseBoulderRgb[2] * bTone,
    );

    // Rain-darkened vegetation (preserves active level palette tints).
    const vegTone = 1 - w * 0.2;
    this.pineFoliageMaterial.albedoColor.set(
      this.baseFoliageRgb[0] * vegTone,
      this.baseFoliageRgb[1] * vegTone,
      this.baseFoliageRgb[2] * vegTone,
    );
    this.shrubMaterial.albedoColor.set(
      this.baseShrubRgb[0] * vegTone,
      this.baseShrubRgb[1] * vegTone,
      this.baseShrubRgb[2] * vegTone,
    );
    const tTone = 1 - w * 0.28;
    this.pineTrunkMaterial.albedoColor.set(
      this.baseTrunkRgb[0] * tTone,
      this.baseTrunkRgb[1] * tTone,
      this.baseTrunkRgb[2] * tTone,
    );
    this.pineTrunkMaterial.roughness = 0.96 - w * 0.32;

    this.waterCrossingMaterial.roughness = 0.08 - w * 0.04;
    this.waterCrossingMaterial.alpha = 0.74 + w * 0.1;
  }

  /** Wind sway strength 0..1.5 (weather/preset driven; default 1). */
  public setWindStrength(strength: number): void {
    const s = clamp(strength, 0, 1.5);
    for (const plugin of this.windPlugins) plugin.strength = s;
  }

  public updateWaterAnimation(dtS: number): void {
    const safeDt = Math.max(0, Math.min(0.2, dtS));
    this.windTime += safeDt;
    for (const plugin of this.windPlugins) plugin.time = this.windTime;
    this.waterAlbedo.uOffset = (this.waterAlbedo.uOffset + safeDt * 0.45) % 1;
    this.waterAlbedo.vOffset = (this.waterAlbedo.vOffset + safeDt * 0.14) % 1;
    this.waterBump.uOffset = (this.waterBump.uOffset + safeDt * 0.52) % 1;
    this.waterBump.vOffset = (this.waterBump.vOffset - safeDt * 0.12) % 1;
  }

  public dispose(): void {
    for (const mat of this.materials) {
      mat.dispose(false, false);
    }
    this.materials.length = 0;
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.length = 0;
  }

  private buildPbrMaterial(
    scene: Scene,
    name: string,
    tex: TexturePair,
    albedoColor: Color3,
    roughness: number,
    bumpLevel: number,
    specularIntensity: number,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = tex.albedo;
    mat.bumpTexture = tex.bump;
    mat.bumpTexture.level = bumpLevel;
    // Roughness: dedicated CC0 roughness map (green channel) when available,
    // otherwise packed in procedural albedo alpha. Metallic factor stays 0 so
    // color channels never leak into metalness.
    if (tex.rough) {
      mat.metallicTexture = tex.rough;
      mat.useRoughnessFromMetallicTextureAlpha = false;
      mat.useRoughnessFromMetallicTextureGreen = true;
      mat.useMetallnessFromMetallicTextureBlue = false;
    } else {
      mat.metallicTexture = tex.albedo;
      mat.useRoughnessFromMetallicTextureAlpha = true;
      mat.useRoughnessFromMetallicTextureGreen = false;
      mat.useMetallnessFromMetallicTextureBlue = false;
    }
    mat.albedoColor = albedoColor;
    mat.metallic = 0.0;
    mat.roughness = roughness;
    mat.specularIntensity = specularIntensity;
    mat.maxSimultaneousLights = 6;
    // Ready for the sky system's environment texture when present.
    mat.environmentIntensity = 0.85;
    this.materials.push(mat);
    return mat;
  }

  private createCc0TexturePair512(
    scene: Scene,
    prefix: string,
    uvScale: number,
    fallback: TexturePair,
  ): TexturePair {
    try {
      const base = `${import.meta.env.BASE_URL}textures/cc0/`;
      const albedo = new Texture(`${base}${prefix}_diff_512.jpg`, scene);
      const bump = new Texture(`${base}${prefix}_nor_512.jpg`, scene);
      const rough = new Texture(`${base}${prefix}_rough_512.jpg`, scene);
      for (const tex of [albedo, bump, rough]) {
        tex.wrapU = Texture.WRAP_ADDRESSMODE;
        tex.wrapV = Texture.WRAP_ADDRESSMODE;
        tex.uScale = uvScale;
        tex.vScale = uvScale;
        tex.anisotropicFilteringLevel = 16;
        this.textures.push(tex);
      }
      return { albedo, bump, rough };
    } catch {
      return fallback;
    }
  }

  /**
   * Generates a 512x512 procedural botanical Himalayan deodar / spruce needle
   * branch alpha-cutout texture + matching tangent-space normal map.
   * Safe under Babylon NullEngine (returns alpha-flagged DynamicTextures).
   */
  private createBotanicalConiferTextures(scene: Scene): TexturePair {
    const size = 512;
    const albedo = new DynamicTexture('tex-botanical-conifer-albedo', { width: size, height: size }, scene, true);
    const bump = new DynamicTexture('tex-botanical-conifer-bump', { width: size, height: size }, scene, true);
    const aCtx = albedo.getContext() as unknown as CanvasRenderingContext2D | null;
    const bCtx = bump.getContext() as unknown as CanvasRenderingContext2D | null;

    if (aCtx && bCtx) {
      aCtx.clearRect(0, 0, size, size);

      // Soft dense inner core around the bough spine so solid 3D canopy UVs
      // never punch swiss-cheese holes while outer frond margins remain feathered.
      const coreGrad = aCtx.createRadialGradient(
        size * 0.5, size * 0.58, size * 0.04,
        size * 0.5, size * 0.58, size * 0.28,
      );
      coreGrad.addColorStop(0, 'rgba(34, 58, 38, 1.0)');
      coreGrad.addColorStop(0.7, 'rgba(32, 56, 36, 0.96)');
      coreGrad.addColorStop(1, 'rgba(28, 48, 32, 0.0)');
      aCtx.fillStyle = coreGrad;
      aCtx.beginPath();
      aCtx.ellipse(size * 0.5, size * 0.58, size * 0.24, size * 0.34, 0, 0, Math.PI * 2);
      aCtx.fill();

      // Deterministic PRNG for organic needle placement
      let s = 48271;
      const rand = (): number => {
        s = (Math.imul(s, 1664525) + 1013904223) | 0;
        return ((s >>> 0) % 100000) / 100000;
      };

      const drawNeedleCluster = (
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        needleCount: number,
        maxLen: number,
        depthShade: number,
      ): void => {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const baseAng = Math.atan2(dy, dx);

        // Woody twig spine
        aCtx.strokeStyle = `rgba(${Math.round(76 * depthShade)}, ${Math.round(54 * depthShade)}, ${Math.round(36 * depthShade)}, 0.96)`;
        aCtx.lineWidth = Math.max(1.8, maxLen * 0.11);
        aCtx.lineCap = 'round';
        aCtx.beginPath();
        aCtx.moveTo(x0, y0);
        aCtx.lineTo(x1, y1);
        aCtx.stroke();

        // Radiating individual conifer needles along both sides of the twig
        for (let i = 0; i < needleCount; i++) {
          const t = 0.05 + (i / Math.max(1, needleCount - 1)) * 0.94;
          const px = x0 + dx * t + (rand() - 0.5) * 3.5;
          const py = y0 + dy * t + (rand() - 0.5) * 3.5;
          const side = i % 2 === 0 ? 1 : -1;
          // Taper needle length toward distal tip
          const taper = 0.52 + 0.48 * Math.sin(t * Math.PI * 0.85 + 0.2);
          const len = maxLen * taper * (0.72 + rand() * 0.52);
          const spread = (0.48 + rand() * 0.58) * side;
          const ang = baseAng + spread;
          const nx = px + Math.cos(ang) * len;
          const ny = py + Math.sin(ang) * len;
          // Slight natural curve on each needle
          const cx = (px + nx) * 0.5 + Math.cos(ang + side * 0.35) * len * 0.14;
          const cy = (py + ny) * 0.5 + Math.sin(ang + side * 0.35) * len * 0.14;

          // Natural Himalayan deodar palette: deep blue-spruce base -> olive-sage sunlit tips
          const tipLift = t * 0.28 + rand() * 0.24;
          const r = clamp(Math.round((34 + tipLift * 68) * depthShade), 18, 138);
          const g = clamp(Math.round((62 + tipLift * 76) * depthShade), 34, 162);
          const b = clamp(Math.round((42 + tipLift * 34 - t * 8) * depthShade), 22, 112);

          aCtx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.98)`;
          aCtx.lineWidth = 1.65 + rand() * 1.35;
          aCtx.beginPath();
          aCtx.moveTo(px, py);
          aCtx.quadraticCurveTo(cx, cy, nx, ny);
          aCtx.stroke();
        }
      };

      // 1. Deep shadow back-layer lateral branchlets (gives volume & depth)
      const pairs = 7;
      for (let p = 0; p < pairs; p++) {
        const t = 0.12 + (p / (pairs - 1)) * 0.76;
        const cy = size * (0.92 - t * 0.78);
        const span = size * (0.44 * (1 - t * 0.62));
        for (const side of [-1, 1]) {
          const bx1 = size * 0.5 + side * span * (0.85 + rand() * 0.24);
          const by1 = cy - span * (0.28 + rand() * 0.22);
          drawNeedleCluster(size * 0.5, cy, bx1, by1, 46, 36 * (1 - t * 0.32), 0.72);
        }
      }

      // 2. Main central bough spine
      drawNeedleCluster(size * 0.5, size * 0.96, size * 0.5, size * 0.08, 120, 40, 0.94);

      // 3. Sunlit foreground lateral shoots + secondary sub-twigs
      for (let p = 0; p < pairs; p++) {
        const t = 0.1 + (p / (pairs - 1)) * 0.8;
        const cy = size * (0.9 - t * 0.78);
        const span = size * (0.46 * (1 - t * 0.64));
        for (const side of [-1, 1]) {
          const bx1 = size * 0.5 + side * span * (0.88 + rand() * 0.2);
          const by1 = cy - span * (0.34 + rand() * 0.18);
          drawNeedleCluster(size * 0.5, cy, bx1, by1, 58, 34 * (1 - t * 0.3), 1.04 + t * 0.12);
          // Secondary forked shoot off each lower/mid bough
          if (p < 5) {
            const mx = size * 0.5 + (bx1 - size * 0.5) * 0.52;
            const my = cy + (by1 - cy) * 0.52;
            const fx = mx + side * span * 0.32;
            const fy = my - span * 0.34;
            drawNeedleCluster(mx, my, fx, fy, 30, 24, 1.08);
          }
        }
      }

      // Build tangent-space normal map from painted needle luminance + alpha relief
      const aImg = aCtx.getImageData(0, 0, size, size);
      const bImg = bCtx.createImageData(size, size);
      const height = new Float32Array(size * size);
      for (let i = 0; i < size * size; i++) {
        const idx = i * 4;
        const alpha = aImg.data[idx + 3] / 255;
        const lum = (aImg.data[idx] * 0.299 + aImg.data[idx + 1] * 0.587 + aImg.data[idx + 2] * 0.114) / 255;
        height[i] = alpha * (0.4 + lum * 0.9);
      }
      heightToNormalMap(height, bImg, size, 1.45);
      bCtx.putImageData(bImg, 0, 0);
    }

    albedo.hasAlpha = true;
    for (const tex of [albedo, bump]) {
      tex.update(true);
      tex.wrapU = Texture.CLAMP_ADDRESSMODE;
      tex.wrapV = Texture.CLAMP_ADDRESSMODE;
      tex.anisotropicFilteringLevel = 8;
      this.textures.push(tex);
    }
    return { albedo, bump };
  }

  private createCc0TexturePair(scene: Scene, name: string, uvScale: number): TexturePair {
    const base = `${import.meta.env.BASE_URL}textures/cc0/`;
    const albedo = new Texture(`${base}${name}_diff_1k.jpg`, scene);
    const bump = new Texture(`${base}${name}_nor_gl_1k.jpg`, scene);
    for (const tex of [albedo, bump]) {
      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = uvScale;
      tex.vScale = uvScale;
      tex.anisotropicFilteringLevel = 16;
      this.textures.push(tex);
    }
    return { albedo, bump };
  }

  private createSurfaceTexturePair(
    scene: Scene,
    kind: SurfaceMaterialKey,
    bank: FieldBank,
  ): TexturePair {
    const spec = SURFACE_SETS[kind];
    const size = spec.size;
    const albedo = new DynamicTexture(`tex-${kind}-albedo`, { width: size, height: size }, scene, true);
    const bump = new DynamicTexture(`tex-${kind}-bump`, { width: size, height: size }, scene, true);
    const aCtx = albedo.getContext() as unknown as CanvasRenderingContext2D | null;
    const bCtx = bump.getContext() as unknown as CanvasRenderingContext2D | null;

    if (aCtx && bCtx) {
      const aImg = aCtx.createImageData(size, size);
      const bImg = bCtx.createImageData(size, size);
      const height = new Float32Array(size * size);
      const painter = PAINTERS[kind];
      const ctx: PaintContext = {
        u: 0, v: 0, macro: 0, meso: 0, detail: 0, micro: 0, warp: 0, patch: 0,
        stoneF1: 0, stoneEdge: 0, stoneId: 0, fineF1: 0, fineEdge: 0, fineId: 0, grain: 0,
      };
      const out: PaintOut = { r: 0, g: 0, b: 0, rough: 1, height: 0 };
      const direct = size === FIELD_SIZE;
      const ox = Math.round(spec.offsetU * FIELD_SIZE);
      const oy = Math.round(spec.offsetV * FIELD_SIZE);
      // Hero-size set: upsample shared fields once, then index directly.
      const up = direct
        ? null
        : {
            macro: upsampleField(bank.macro, size),
            meso: upsampleField(bank.meso, size),
            detail: upsampleField(bank.detail, size),
            micro: upsampleField(bank.micro, size),
            warp: upsampleField(bank.warp, size),
            patch: upsampleField(bank.patch, size),
          };

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const v = y / size;
          ctx.u = u;
          ctx.v = v;
          if (direct) {
            const fx = (x + ox) % FIELD_SIZE;
            const fy = (y + oy) % FIELD_SIZE;
            const fi = fy * FIELD_SIZE + fx;
            ctx.macro = bank.macro[fi];
            ctx.meso = bank.meso[fi];
            ctx.detail = bank.detail[fi];
            ctx.micro = bank.micro[fi];
            ctx.warp = bank.warp[fi];
            ctx.patch = bank.patch[fi];
            ctx.stoneF1 = bank.stone.f1[fi];
            ctx.stoneEdge = bank.stone.edge[fi];
            ctx.stoneId = bank.stone.id[fi];
            ctx.fineF1 = bank.fine.f1[fi];
            ctx.fineEdge = bank.fine.edge[fi];
            ctx.fineId = bank.fine.id[fi];
            ctx.grain = bank.grain[fi];
          } else if (up) {
            const wi = y * size + x;
            ctx.macro = up.macro[wi];
            ctx.meso = up.meso[wi];
            ctx.detail = up.detail[wi];
            ctx.micro = up.micro[wi];
            ctx.warp = up.warp[wi];
            ctx.patch = up.patch[wi];
            ctx.grain = hash2i(x, y, spec.seed) - 0.5;
            ctx.stoneF1 = bank.gravelStone.f1[wi];
            ctx.stoneEdge = bank.gravelStone.edge[wi];
            ctx.stoneId = bank.gravelStone.id[wi];
            ctx.fineF1 = 0.5;
            ctx.fineEdge = 0.25;
            ctx.fineId = 0.5;
          }
          painter(ctx, out);
          const idx = (y * size + x) * 4;
          aImg.data[idx] = clamp(out.r, 0, 1) * 255;
          aImg.data[idx + 1] = clamp(out.g, 0, 1) * 255;
          aImg.data[idx + 2] = clamp(out.b, 0, 1) * 255;
          aImg.data[idx + 3] = clamp01(out.rough) * 255;
          height[y * size + x] = out.height;
        }
      }

      heightToNormalMap(height, bImg, size, spec.normalStrength);
      aCtx.putImageData(aImg, 0, 0);
      bCtx.putImageData(bImg, 0, 0);
    }

    for (const tex of [albedo, bump]) {
      tex.update(true);
      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = spec.uvScale;
      tex.vScale = spec.uvScale;
      // Road/terrain surfaces are viewed at grazing angles; max anisotropy
      // (engine clamps to hardware caps) keeps detail from smearing.
      tex.anisotropicFilteringLevel = 16;
      this.textures.push(tex);
    }
    return { albedo, bump };
  }

  private createWaterCrossingTextures(
    scene: Scene,
    bank: FieldBank,
  ): { albedo: DynamicTexture; bump: DynamicTexture } {
    const size = FIELD_SIZE;
    const albedo = new DynamicTexture('tex-water-albedo', { width: size, height: size }, scene, true);
    const bump = new DynamicTexture('tex-water-bump', { width: size, height: size }, scene, true);
    const aCtx = albedo.getContext() as unknown as CanvasRenderingContext2D | null;
    const bCtx = bump.getContext() as unknown as CanvasRenderingContext2D | null;

    if (aCtx && bCtx) {
      const aImg = aCtx.createImageData(size, size);
      const bImg = bCtx.createImageData(size, size);
      const height = new Float32Array(size * size);

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const v = y / size;
          const idx = (y * size + x) * 4;
          const fi = y * size + x;
          // Two crossing ripple trains warped by fbm + foam on crests.
          // Integral frequencies keep the scrolling texture seamless.
          const ripple =
            Math.sin((u * 6 + v * 2 + bank.warp[fi] * 1.5) * Math.PI * 2) * 0.38 +
            Math.sin((u * -3 + v * 7 + bank.meso[fi] * 1.2) * Math.PI * 2) * 0.22 +
            bank.detail[fi] * 0.42;
          const foam = smoothstep(0.58, 0.92, ripple);
          const deep = smoothstep(0.05, 0.55, -ripple);
          aImg.data[idx] = clamp(104 - deep * 36 + foam * 126, 0, 255);
          aImg.data[idx + 1] = clamp(158 - deep * 42 + foam * 86, 0, 255);
          aImg.data[idx + 2] = clamp(184 - deep * 36 + foam * 64, 0, 255);
          aImg.data[idx + 3] = 255;
          height[fi] = ripple;
        }
      }

      heightToNormalMap(height, bImg, size, 1.15);
      aCtx.putImageData(aImg, 0, 0);
      bCtx.putImageData(bImg, 0, 0);
    }

    for (const tex of [albedo, bump]) {
      tex.update(true);
      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = 3;
      tex.vScale = 4;
      tex.anisotropicFilteringLevel = 8;
      this.textures.push(tex);
    }
    return { albedo, bump };
  }
}
