import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Light } from '@babylonjs/core/Lights/light';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Material } from '@babylonjs/core/Materials/material';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { AxleSpec, DamageComponentId, VehicleSpec } from '../schemas/index.ts';
import {
  type BinnacleDialSpec,
  type TelltaleState,
  dialNeedleAngle,
  drawSixDialBinnacle,
  drawTelltaleStrip,
  formatCabReadout,
  registerExtendedDashboard,
  telltaleStateKey,
} from './dashboardInstruments.ts';
import type {
  DashboardGauges,
  DeformablePart,
  MirrorUnit,
  WheelAssembly,
  WindshieldCrackOverlay,
} from './VehicleMeshTypes.ts';

export interface SharedVehicleMaterials {
  primaryMat: PBRMaterial;
  accentMat: PBRMaterial;
  chassisSteelMat: PBRMaterial;
  chromeMat: PBRMaterial;
  darkSteelMat: PBRMaterial;
  rubberMat: PBRMaterial;
  /** Tyre tread/sidewall rubber (dust-speckled); rubberMat stays plain for mudflaps/wipers. */
  tyreMat: PBRMaterial;
  alloyRimMat: PBRMaterial;
  glassMat: PBRMaterial;
  /** Ultra-clear single-layer glass used in cab/passenger views to avoid double-wall haze. */
  interiorGlassMat: PBRMaterial;
  interiorTrimMat: PBRMaterial;
  /** Grained matte charcoal vinyl/leather for dash cowl, steering rim, door cards. */
  dashVinylMat: PBRMaterial;
  /** Brushed weathered gunmetal/aluminum for switch fascia, bezels, spokes, shifter plate. */
  brushedMetalMat: PBRMaterial;
  /** Dark ribbed rubber for floor mats, pedals, and shifter bellows/boot. */
  ribbedRubberMat: PBRMaterial;
  seatFabricMat: PBRMaterial;
  crateWoodMat: PBRMaterial;
  /** Warm off-white two-tone paint (roof cap / coach stripe), dust-washed. */
  creamMat: PBRMaterial;
  /** Near-black panel-gap / rubber-seal material for seams and outlines. */
  panelGapMat: PBRMaterial;
  /** Transparent mud-splatter decal material (alpha texture, depth-write off). */
  mudMat: PBRMaterial;
  /** Olive canvas tarpaulin for covered cargo. */
  tarpMat: PBRMaterial;
  /** Dark webbing cargo straps. */
  strapMat: PBRMaterial;
  /** Perforated dark mesh for grilles / radiator / engine louvers. */
  grilleMat: PBRMaterial;
  /** Perforated heat-shield steel for exhaust stacks. */
  heatShieldMat: PBRMaterial;
  /** Pale headliner / ceiling panel material. */
  headlinerMat: PBRMaterial;
  /** Reflector bowl material behind headlight lenses. */
  reflectorMat: PBRMaterial;
  headlightMat: StandardMaterial;
  brakeMat: StandardMaterial;
  reverseMat: StandardMaterial;
  leftSignalMat: StandardMaterial;
  rightSignalMat: StandardMaterial;
  markerMat: StandardMaterial;
}

export function hexToColor3(hex: string, fallback = new Color3(0.85, 0.47, 0.02)): Color3 {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length !== 6) return fallback;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return new Color3(r / 255, g / 255, b / 255);
}

/** Weathered fleet-paint tone: desaturate toward warm grey-brown. Shared by
 * initial build and garage re-paint so colors match. */
export function mutedPaintColor(hex: string, mixAmt: number, darken: number): Color3 {
  const c = hexToColor3(hex);
  const grey = (c.r + c.g + c.b) / 3;
  return new Color3(
    (c.r + (grey * 0.96 - c.r) * mixAmt) * darken,
    (c.g + (grey * 0.9 - c.g) * mixAmt) * darken,
    (c.b + (grey * 0.8 - c.b) * mixAmt) * darken,
  );
}

export function createPbrMaterial(
  scene: Scene,
  name: string,
  hex: string,
  metallic: number,
  roughness: number,
  alpha = 1.0,
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoColor = hexToColor3(hex);
  mat.metallic = metallic;
  mat.roughness = roughness;
  // No scene.environmentTexture exists yet (sky system owns that); these values
  // are tuned to look right with direct+hemispheric light today and to pick up
  // image-based lighting sensibly if/when an environment texture is added.
  mat.environmentIntensity = 0.85;
  if (alpha < 1.0) {
    mat.alpha = alpha;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  }
  return mat;
}

export function createEmissiveMaterial(
  scene: Scene,
  name: string,
  diffuse: Color3,
  emissive: Color3,
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = diffuse;
  mat.emissiveColor = emissive;
  // Lamp lenses: keep a tight sun glint, not a broad plastic sheen. Emissive
  // values are animated by VehicleAnimationController (up to 1.0, above the
  // Ultra bloom threshold of 0.78), so no extra intensity is baked in here.
  mat.specularColor = new Color3(0.18, 0.18, 0.18);
  mat.specularPower = 48;
  return mat;
}

/** Deterministic PRNG so procedural vehicle textures are identical every load. */
function seededRng(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

function makeCanvasTexture(
  scene: Scene,
  name: string,
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat = 1,
): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
  if (ctx) draw(ctx, size);
  tex.update(true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = repeat;
  tex.vScale = repeat;
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

/** Converts the grayscale height drawn on a texture into a tangent-space normal map. */
function heightTextureToNormal(tex: DynamicTexture, size: number, strengthZ = 160): void {
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, size, size);
  const heights = img.data.slice();
  const height = (x: number, y: number) =>
    heights[4 * ((((y + size) % size) * size) + ((x + size) % size))];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x);
      const dx = height(x - 1, y) - height(x + 1, y);
      const dy = height(x, y + 1) - height(x, y - 1);
      const k = 127 / Math.hypot(dx, dy, strengthZ);
      img.data[i] = 128 + dx * k;
      img.data[i + 1] = 128 + dy * k;
      img.data[i + 2] = 128 + strengthZ * k;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  tex.update(true);
}

/**
 * Shared dust/grime breakup for painted and steel surfaces: one roughness
 * multiplier map (green channel) + matching subtle normal map, generated once
 * per vehicle bundle at 256px and reused by every body material. Flat-color
 * PBR panels are the biggest "toy model" tell; this gives paint orange-peel /
 * dust patchiness and stops large bus/truck panels reading as CG primitives.
 * Blotches are drawn wrapped (9 offsets) so the texture tiles seamlessly.
 */
function createGrimeMaps(
  scene: Scene,
  prefix: string,
): { roughness: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const blotches: Array<{ x: number; y: number; r: number; a: number }> = [];
  const rng = seededRng(0xdead10);
  for (let i = 0; i < 90; i++) {
    blotches.push({ x: rng() * size, y: rng() * size, r: 12 + rng() * 52, a: 0.05 + rng() * 0.16 });
  }
  const speckle: Array<{ x: number; y: number; r: number; a: number }> = [];
  for (let i = 0; i < 1400; i++) {
    speckle.push({ x: rng() * size, y: rng() * size, r: 0.6 + rng() * 1.8, a: 0.08 + rng() * 0.3 });
  }
  const drawWrapped = (
    ctx: CanvasRenderingContext2D,
    fill: (a: number) => string,
    items: typeof blotches,
  ) => {
    for (const b of items) {
      ctx.fillStyle = fill(b.a);
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.beginPath();
          ctx.arc(b.x + ox, b.y + oy, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };

  const roughness = makeCanvasTexture(scene, `${prefix}-grime-rough`, size, (ctx) => {
    // Base multiplier ~0.78; dust patches push toward 1.0 (fully rough).
    ctx.fillStyle = 'rgb(0,199,0)';
    ctx.fillRect(0, 0, size, size);
    drawWrapped(ctx, (a) => `rgba(0,255,0,${a})`, blotches);
    drawWrapped(ctx, (a) => `rgba(0,255,0,${a * 0.7})`, speckle);
  }, 2);

  const normal = makeCanvasTexture(scene, `${prefix}-grime-normal`, size, (ctx) => {
    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(0, 0, size, size);
    drawWrapped(ctx, (a) => `rgba(168,168,168,${a})`, blotches);
    drawWrapped(ctx, (a) => `rgba(190,190,190,${a})`, speckle);
  }, 2);
  heightTextureToNormal(normal, size, 220);
  normal.level = 0.22;

  return { roughness, normal };
}

function applyGrime(mat: PBRMaterial, maps: { roughness: DynamicTexture; normal: DynamicTexture }): void {
  mat.metallicTexture = maps.roughness;
  mat.useRoughnessFromMetallicTextureGreen = true;
  mat.useRoughnessFromMetallicTextureAlpha = false;
  mat.useMetallnessFromMetallicTextureBlue = false;
  // Bump strength lives on the shared texture, not the material, so all grime
  // users share one level (set in createGrimeMaps) instead of overwriting it.
  mat.bumpTexture = maps.normal;
}

/**
 * Painted-steel wheel face: ventilation holes, hub ring and lug seats drawn
 * radially. Cylinder cap UVs map the circular face into the texture, so this
 * reads as a real Himalayan truck/bus steel rim instead of a blank disc.
 * (The cylinder's side wall samples the texture edge and is hidden by the tyre.)
 */
function createRimFaceMaps(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const drawFace = (ctx: CanvasRenderingContext2D, palette: {
    base: string; ring: string; hole: string; hub: string; lug: string;
  }) => {
    const c = size / 2;
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = palette.ring;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.98, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.base;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.86, 0, Math.PI * 2);
    ctx.fill();
    // Ventilation holes
    ctx.fillStyle = palette.hole;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * c * 0.62, c + Math.sin(a) * c * 0.62, c * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hub + lug seats
    ctx.fillStyle = palette.hub;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.lug;
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * c * 0.24, c + Math.sin(a) * c * 0.24, c * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-rim-face`, size, (ctx) => {
    drawFace(ctx, {
      base: '#8d99a6', ring: '#aeb9c4', hole: '#14181d', hub: '#7c8794', lug: '#3a424c',
    });
    // Dust wash over the painted steel
    const rng = seededRng(0x71e5);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(122,102,78,${0.05 + rng() * 0.16})`;
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 1 + rng() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const normal = makeCanvasTexture(scene, `${prefix}-rim-normal`, size, (ctx) => {
    drawFace(ctx, {
      base: 'rgb(140,140,140)', ring: 'rgb(170,170,170)', hole: 'rgb(40,40,40)',
      hub: 'rgb(185,185,185)', lug: 'rgb(70,70,70)',
    });
  });
  heightTextureToNormal(normal, size, 110);
  return { albedo, normal };
}

/** Wooden cargo crate planks with grain, gaps and nail heads. */
function createCrateMaps(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const planks = 4;
  const drawPlanks = (ctx: CanvasRenderingContext2D, heightOnly: boolean) => {
    const rng = seededRng(0xc4a7e);
    const ph = size / planks;
    for (let p = 0; p < planks; p++) {
      const tone = 0.88 + rng() * 0.24;
      ctx.fillStyle = heightOnly
        ? `rgb(${Math.round(140 * tone)},${Math.round(140 * tone)},${Math.round(140 * tone)})`
        : `rgb(${Math.round(146 * tone)},${Math.round(102 * tone)},${Math.round(62 * tone)})`;
      ctx.fillRect(0, p * ph, size, ph);
      // Grain streaks
      for (let gLine = 0; gLine < 26; gLine++) {
        const gy = p * ph + rng() * ph;
        ctx.strokeStyle = heightOnly
          ? `rgba(90,90,90,${0.15 + rng() * 0.3})`
          : `rgba(92,60,32,${0.14 + rng() * 0.3})`;
        ctx.lineWidth = 0.8 + rng() * 1.6;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(size * 0.33, gy + (rng() - 0.5) * 5, size * 0.66, gy + (rng() - 0.5) * 5, size, gy);
        ctx.stroke();
      }
      // Plank gap shadow + nails
      ctx.fillStyle = heightOnly ? 'rgb(30,30,30)' : 'rgba(38,24,14,0.9)';
      ctx.fillRect(0, (p + 1) * ph - 2, size, 2);
      ctx.fillStyle = heightOnly ? 'rgb(200,200,200)' : '#4a4f55';
      for (const nx of [14, size - 14]) {
        ctx.beginPath();
        ctx.arc(nx, p * ph + ph / 2, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-crate-wood`, size, (ctx) => drawPlanks(ctx, false));
  const normal = makeCanvasTexture(scene, `${prefix}-crate-normal`, size, (ctx) => drawPlanks(ctx, true));
  heightTextureToNormal(normal, size, 130);
  return { albedo, normal };
}

/**
 * Near-white dust wash multiplied over paint albedo (albedoColor carries the
 * actual paint hue, so this dirties any customization color): tan/grey
 * blotches, rain streaks and stone-chip speckle. This is what stops large
 * flat panels reading as toy plastic under a raking Himalayan sun.
 */
function createPaintDustTexture(scene: Scene, prefix: string): DynamicTexture {
  const size = 256;
  const rng = seededRng(0xd057);
  return makeCanvasTexture(scene, `${prefix}-paint-dust`, size, (ctx) => {
    ctx.fillStyle = '#f4f1ec';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 110; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 10 + rng() * 58;
      const warm = rng() > 0.4;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const grad = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          const tone = warm ? '168,138,102' : '128,130,134';
          grad.addColorStop(0, `rgba(${tone},${0.05 + rng() * 0.13})`);
          grad.addColorStop(1, `rgba(${tone},0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Vertical rain/dust streaks
    for (let i = 0; i < 46; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 24 + rng() * 90;
      ctx.strokeStyle = `rgba(110,92,70,${0.05 + rng() * 0.12})`;
      ctx.lineWidth = 1 + rng() * 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() - 0.5) * 4, y + len);
      ctx.stroke();
    }
    // Stone chips
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(70,64,58,${0.15 + rng() * 0.35})`;
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 0.5 + rng() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/**
 * Tyre albedo+bump designed for the lathe tyre UVs: U wraps the circumference
 * (repeated), V runs bead -> sidewall -> shoulder -> tread band -> shoulder
 * -> sidewall -> bead. Chevron tread blocks live only in the central V band;
 * sidewalls get raised rings, wear bars and dust-caked lettering-like ticks.
 */
function createTyreMaps(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const draw = (ctx: CanvasRenderingContext2D, heightOnly: boolean) => {
    const rng = seededRng(0x7e12);
    ctx.fillStyle = heightOnly ? 'rgb(120,120,120)' : '#26231f';
    ctx.fillRect(0, 0, size, size);
    // V bands (canvas y is flipped vs V, but the profile is symmetric)
    const treadTop = size * 0.3;
    const treadBot = size * 0.7;
    // Sidewall rings + ticks
    for (const bandY of [size * 0.1, size * 0.2, size * 0.8, size * 0.9]) {
      ctx.fillStyle = heightOnly ? 'rgb(175,175,175)' : '#2e2b26';
      ctx.fillRect(0, bandY, size, 3);
    }
    ctx.fillStyle = heightOnly ? 'rgb(185,185,185)' : '#3a362f';
    for (let i = 0; i < 16; i++) {
      const x = (i / 16) * size;
      ctx.fillRect(x, size * 0.13, 7, size * 0.045);
      ctx.fillRect(x, size * 0.825, 7, size * 0.045);
    }
    // Chevron tread blocks: two angled rows meeting at the center rib
    const blockW = size / 4;
    for (let i = -1; i < 5; i++) {
      const x = i * blockW;
      for (const flip of [0, 1]) {
        const y0 = flip === 0 ? treadTop : size / 2;
        const y1 = flip === 0 ? size / 2 : treadBot;
        ctx.fillStyle = heightOnly ? 'rgb(215,215,215)' : '#322e28';
        ctx.beginPath();
        ctx.moveTo(x + 3, flip === 0 ? y1 - 4 : y0 + 4);
        ctx.lineTo(x + blockW * 0.55, flip === 0 ? y0 + 5 : y1 - 5);
        ctx.lineTo(x + blockW - 3, flip === 0 ? y0 + 5 : y1 - 5);
        ctx.lineTo(x + blockW * 0.45, flip === 0 ? y1 - 4 : y0 + 4);
        ctx.closePath();
        ctx.fill();
        // Sipes
        ctx.strokeStyle = heightOnly ? 'rgb(70,70,70)' : '#171512';
        ctx.lineWidth = 2;
        for (let sLine = 1; sLine <= 2; sLine++) {
          const t = sLine / 3;
          ctx.beginPath();
          ctx.moveTo(x + blockW * (0.15 + t * 0.3), flip === 0 ? y1 - 6 : y0 + 6);
          ctx.lineTo(x + blockW * (0.45 + t * 0.3), flip === 0 ? y0 + 7 : y1 - 7);
          ctx.stroke();
        }
      }
    }
    // Center rib + shoulder grooves
    ctx.fillStyle = heightOnly ? 'rgb(60,60,60)' : '#14120f';
    ctx.fillRect(0, size / 2 - 2, size, 4);
    ctx.fillRect(0, treadTop - 2, size, 4);
    ctx.fillRect(0, treadBot - 2, size, 4);
    if (!heightOnly) {
      // Pale road dust caked into tread and sidewall
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `rgba(154,128,96,${0.05 + rng() * 0.22})`;
        ctx.beginPath();
        ctx.arc(rng() * size, rng() * size, 0.6 + rng() * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-tyre-albedo`, size, (ctx) => draw(ctx, false), 7);
  albedo.vScale = 1;
  const normal = makeCanvasTexture(scene, `${prefix}-tyre-normal`, size, (ctx) => draw(ctx, true), 7);
  normal.vScale = 1;
  heightTextureToNormal(normal, size, 90);
  return { albedo, normal };
}

/** Mud splatter decal: dense at the bottom edge, thrown droplets above. */
function createMudSplatterTexture(scene: Scene, prefix: string): DynamicTexture {
  const size = 256;
  const rng = seededRng(0x9d15);
  const tex = makeCanvasTexture(scene, `${prefix}-mud-splatter`, size, (ctx) => {
    ctx.clearRect(0, 0, size, size);
    for (let i = 0; i < 1500; i++) {
      // Bias toward the bottom (canvas bottom = decal bottom)
      const yNorm = Math.pow(rng(), 0.45);
      const x = rng() * size;
      const y = size - yNorm * size;
      const r = (1 - yNorm) * 7 + rng() * 3;
      const tone = 52 + Math.floor(rng() * 40);
      ctx.fillStyle = `rgba(${tone + 18},${tone},${Math.floor(tone * 0.62)},${0.25 + (1 - yNorm) * 0.65})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r * (0.7 + rng() * 0.9), r * (0.45 + rng() * 0.6), rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Thrown streaks arcing upward
    for (let i = 0; i < 60; i++) {
      const x = rng() * size;
      const y = size - rng() * size * 0.55;
      ctx.strokeStyle = `rgba(74,56,38,${0.25 + rng() * 0.4})`;
      ctx.lineWidth = 1 + rng() * 2.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (rng() - 0.5) * 30, y - 18 - rng() * 30, x + (rng() - 0.5) * 55, y - 34 - rng() * 44);
      ctx.stroke();
    }
  });
  tex.hasAlpha = true;
  tex.wrapU = Texture.CLAMP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  return tex;
}

/** Perforated mesh / heat-shield: dark holes in a staggered grid + bump. */
function createPerforatedMaps(
  scene: Scene,
  prefix: string,
  id: string,
  base: string,
  hole: string,
  pitch: number,
  holeR: number,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const draw = (ctx: CanvasRenderingContext2D, heightOnly: boolean) => {
    ctx.fillStyle = heightOnly ? 'rgb(165,165,165)' : base;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = heightOnly ? 'rgb(25,25,25)' : hole;
    let row = 0;
    for (let y = pitch / 2; y < size + pitch; y += pitch, row++) {
      for (let x = pitch / 2 + (row % 2) * pitch * 0.5; x < size + pitch; x += pitch) {
        ctx.beginPath();
        ctx.arc(x % size, y % size, holeR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!heightOnly) {
      const rng = seededRng(0x9e47);
      for (let i = 0; i < 320; i++) {
        ctx.fillStyle = `rgba(140,116,86,${0.04 + rng() * 0.14})`;
        ctx.beginPath();
        ctx.arc(rng() * size, rng() * size, 1 + rng() * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-${id}`, size, (ctx) => draw(ctx, false), 3);
  const normal = makeCanvasTexture(scene, `${prefix}-${id}-normal`, size, (ctx) => draw(ctx, true), 3);
  heightTextureToNormal(normal, size, 80);
  return { albedo, normal };
}

/** Coach/truck seat fabric: woven heavy-duty diamond pattern + weave normal bump. */
function createSeatFabricMaps(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const draw = (ctx: CanvasRenderingContext2D, heightOnly: boolean) => {
    ctx.fillStyle = heightOnly ? 'rgb(122,122,122)' : '#33404f';
    ctx.fillRect(0, 0, size, size);
    const step = 32;
    for (let y = 0; y < size / step; y++) {
      for (let x = 0; x < size / step; x++) {
        const cx = x * step + step / 2;
        const cy = y * step + step / 2;
        ctx.strokeStyle = heightOnly
          ? 'rgb(168,168,168)'
          : (x + y) % 2 === 0
            ? 'rgba(176,116,72,0.55)'
            : 'rgba(120,150,168,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - step * 0.38);
        ctx.lineTo(cx + step * 0.38, cy);
        ctx.lineTo(cx, cy + step * 0.38);
        ctx.lineTo(cx - step * 0.38, cy);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = heightOnly ? 'rgb(190,190,190)' : 'rgba(210,190,160,0.35)';
        ctx.beginPath();
        ctx.arc(cx, cy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const rng = seededRng(0x5ea7);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = heightOnly
        ? `rgba(85,85,85,${0.15 + rng() * 0.25})`
        : `rgba(0,0,0,${0.04 + rng() * 0.1})`;
      ctx.fillRect(rng() * size, rng() * size, 1.8, 1.2);
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-seat-fabric`, size, (ctx) => draw(ctx, false), 2);
  const normal = makeCanvasTexture(scene, `${prefix}-seat-fabric-normal`, size, (ctx) => draw(ctx, true), 2);
  heightTextureToNormal(normal, size, 150);
  normal.level = 0.45;
  return { albedo, normal };
}

/** Grained matte charcoal vinyl/leather for upper dash cowl, steering rim, door cards. */
function createDashVinylMaps(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const draw = (ctx: CanvasRenderingContext2D, heightOnly: boolean) => {
    const rng = seededRng(0xda54);
    ctx.fillStyle = heightOnly ? 'rgb(120,120,120)' : '#252930';
    ctx.fillRect(0, 0, size, size);
    // Fine pebble grain (leather/vinyl emboss)
    for (let i = 0; i < 3200; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 1.0 + rng() * 2.2;
      if (heightOnly) {
        const h = 105 + Math.floor(rng() * 75);
        ctx.fillStyle = `rgb(${h},${h},${h})`;
      } else {
        const v = 30 + Math.floor(rng() * 18);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      }
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!heightOnly) {
      // Subtle sun-fade & dust micro-variation so dash never looks like flat plastic
      for (let i = 0; i < 45; i++) {
        ctx.fillStyle = `rgba(110,104,95,${0.03 + rng() * 0.06})`;
        ctx.beginPath();
        ctx.arc(rng() * size, rng() * size, 12 + rng() * 34, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-dash-vinyl`, size, (ctx) => draw(ctx, false), 4);
  const normal = makeCanvasTexture(scene, `${prefix}-dash-vinyl-normal`, size, (ctx) => draw(ctx, true), 4);
  heightTextureToNormal(normal, size, 145);
  normal.level = 0.55;
  return { albedo, normal };
}

/** Brushed weathered gunmetal/aluminum for switch fascia, bezels, spokes, shifter plate. */
function createBrushedMetalMaps(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const draw = (ctx: CanvasRenderingContext2D, heightOnly: boolean) => {
    const rng = seededRng(0xb405);
    ctx.fillStyle = heightOnly ? 'rgb(128,128,128)' : '#525963';
    ctx.fillRect(0, 0, size, size);
    // Horizontal brushed metal grain streaks
    for (let i = 0; i < 650; i++) {
      const y = rng() * size;
      const bright = rng() > 0.45;
      ctx.strokeStyle = heightOnly
        ? bright ? 'rgba(170,170,170,0.35)' : 'rgba(90,90,90,0.35)'
        : bright ? 'rgba(165,175,188,0.18)' : 'rgba(28,32,38,0.22)';
      ctx.lineWidth = 0.7 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + (rng() - 0.5) * 1.5);
      ctx.stroke();
    }
    if (!heightOnly) {
      // Subtle oil/finger wear smudges around controls
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = `rgba(30,34,40,${0.05 + rng() * 0.08})`;
        ctx.beginPath();
        ctx.arc(rng() * size, rng() * size, 10 + rng() * 28, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-brushed-metal`, size, (ctx) => draw(ctx, false), 2);
  const normal = makeCanvasTexture(scene, `${prefix}-brushed-metal-normal`, size, (ctx) => draw(ctx, true), 2);
  heightTextureToNormal(normal, size, 190);
  normal.level = 0.35;
  return { albedo, normal };
}

/** Dark ribbed rubber for floor mats, pedals, and shifter boot. */
function createRibbedRubberMaps(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; normal: DynamicTexture } {
  const size = 256;
  const draw = (ctx: CanvasRenderingContext2D, heightOnly: boolean) => {
    const rng = seededRng(0x41bb);
    ctx.fillStyle = heightOnly ? 'rgb(75,75,75)' : '#1a1d21';
    ctx.fillRect(0, 0, size, size);
    const pitch = 16;
    for (let y = 0; y < size; y += pitch) {
      ctx.fillStyle = heightOnly ? 'rgb(195,195,195)' : '#282c31';
      ctx.fillRect(0, y + 3, size, pitch * 0.5);
      ctx.fillStyle = heightOnly ? 'rgb(45,45,45)' : '#101215';
      ctx.fillRect(0, y, size, 3);
    }
    if (!heightOnly) {
      // Light boot dust in rubber grooves
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = `rgba(128,112,88,${0.04 + rng() * 0.12})`;
        ctx.beginPath();
        ctx.arc(rng() * size, rng() * size, 0.8 + rng() * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  const albedo = makeCanvasTexture(scene, `${prefix}-ribbed-rubber`, size, (ctx) => draw(ctx, false), 3);
  const normal = makeCanvasTexture(scene, `${prefix}-ribbed-rubber-normal`, size, (ctx) => draw(ctx, true), 3);
  heightTextureToNormal(normal, size, 100);
  normal.level = 0.72;
  return { albedo, normal };
}

/** Olive tarpaulin canvas with seams, patches and dust. */
function createTarpTexture(scene: Scene, prefix: string): DynamicTexture {
  const size = 256;
  const rng = seededRng(0x7a99);
  return makeCanvasTexture(scene, `${prefix}-tarp`, size, (ctx) => {
    ctx.fillStyle = '#5c6148';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(${86 + rng() * 40},${90 + rng() * 36},${62 + rng() * 26},${0.1 + rng() * 0.2})`;
      ctx.beginPath();
      ctx.ellipse(rng() * size, rng() * size, 14 + rng() * 46, 8 + rng() * 26, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Stitched seams
    ctx.strokeStyle = 'rgba(38,40,28,0.75)';
    ctx.lineWidth = 2;
    for (const p of [0, size / 3, (2 * size) / 3]) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(196,188,158,0.5)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    for (const p of [4, size / 3 + 4, (2 * size) / 3 + 4]) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Dust wash
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(158,132,98,${0.04 + rng() * 0.16})`;
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 1 + rng() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function createSharedVehicleMaterials(
  scene: Scene,
  prefix: string,
  primaryHex: string,
  accentHex: string,
): SharedVehicleMaterials {
  const grime = createGrimeMaps(scene, prefix);
  const rim = createRimFaceMaps(scene, prefix);
  const crate = createCrateMaps(scene, prefix);
  const paintDust = createPaintDustTexture(scene, prefix);
  const tyre = createTyreMaps(scene, prefix);
  const grilleMaps = createPerforatedMaps(scene, prefix, 'grille-mesh', '#23272e', '#05070a', 14, 4.6);
  const shieldMaps = createPerforatedMaps(scene, prefix, 'heat-shield', '#6d7278', '#191c20', 22, 5.2);

  // Art-directed paint tone: the schema colors (#d97706 truck / #f59e0b bus)
  // render as flat toy-yellow at full saturation. Mixing toward warm grey-
  // brown and darkening slightly gives weathered Himalayan fleet paint;
  // the cream two-tone panels + dark accent band do the rest. (A later
  // customization re-paint uses the same mutedPaintColor via the animation controller.)
  const mutedPaint = mutedPaintColor;

  // Automotive paint is a dielectric with a clearcoat layer, NOT a metal.
  // The old metallic 0.35/0.28 with no environment texture rendered dark and
  // muddy (metals get almost no diffuse light). Low metallic + clearcoat
  // gives saturated color in shade and a sharp sun/sky highlight on top.
  // Paint color itself is swapped via albedoColor by the animation controller,
  // which composes correctly with the clearcoat and grime maps.
  const primaryMat = createPbrMaterial(scene, `${prefix}-primary`, primaryHex, 0.08, 0.42);
  primaryMat.albedoColor = mutedPaint(primaryHex, 0.3, 0.9);
  primaryMat.albedoTexture = paintDust;
  primaryMat.clearCoat.isEnabled = true;
  primaryMat.clearCoat.intensity = 0.85;
  primaryMat.clearCoat.roughness = 0.14;
  primaryMat.specularIntensity = 1.0;
  applyGrime(primaryMat, grime);

  // Accent panels (bumpers, bed, pillars) are painted steel: more worn,
  // weaker clearcoat, stronger grime bump.
  const accentMat = createPbrMaterial(scene, `${prefix}-accent`, accentHex, 0.12, 0.56);
  accentMat.albedoColor = mutedPaint(accentHex, 0.12, 1.12);
  accentMat.albedoTexture = paintDust;
  accentMat.clearCoat.isEnabled = true;
  accentMat.clearCoat.intensity = 0.45;
  accentMat.clearCoat.roughness = 0.3;
  accentMat.specularIntensity = 0.85;
  applyGrime(accentMat, grime);

  const chassisSteelMat = createPbrMaterial(scene, `${prefix}-chassis`, '#22262e', 0.55, 0.72);
  chassisSteelMat.specularIntensity = 0.55;
  applyGrime(chassisSteelMat, grime);

  // Chrome without an env map goes black except for direct glints; slightly
  // lower metallic + lighter albedo keeps trim readable in shade.
  const chromeMat = createPbrMaterial(scene, `${prefix}-chrome`, '#d7dee8', 0.88, 0.2);
  chromeMat.specularIntensity = 1.1;
  chromeMat.environmentIntensity = 1.0;

  const darkSteelMat = createPbrMaterial(scene, `${prefix}-dark-steel`, '#2e343e', 0.6, 0.58);
  darkSteelMat.specularIntensity = 0.7;
  applyGrime(darkSteelMat, grime);

  const rubberMat = createPbrMaterial(scene, `${prefix}-rubber`, '#1a1c1f', 0.0, 0.94);
  rubberMat.specularIntensity = 0.3;
  applyGrime(rubberMat, grime);

  // Tyres pick up pale road dust in the tread; a lighter, browner rubber with
  // stronger bump reads as used off-road rubber instead of fresh showroom black.
  const tyreMat = createPbrMaterial(scene, `${prefix}-tyre`, '#ffffff', 0.0, 0.96);
  tyreMat.albedoTexture = tyre.albedo;
  tyreMat.specularIntensity = 0.28;
  applyGrime(tyreMat, grime);
  // Keep the tread/sidewall normal instead of the shared grime bump.
  tyreMat.bumpTexture = tyre.normal;
  tyreMat.bumpTexture.level = 0.85;

  const alloyRimMat = createPbrMaterial(scene, `${prefix}-rim`, '#e8edf2', 0.55, 0.46);
  alloyRimMat.albedoTexture = rim.albedo;
  alloyRimMat.bumpTexture = rim.normal;
  alloyRimMat.bumpTexture.level = 0.55;
  alloyRimMat.specularIntensity = 0.8;
  // Grime roughness variation, but keep the rim-face normal (vent holes)
  // instead of the shared grime bump.
  applyGrime(alloyRimMat, grime);
  alloyRimMat.bumpTexture = rim.normal;
  alloyRimMat.bumpTexture.level = 0.55;

  // Glass: dielectric, near-mirror roughness, strong specular so the
  // windshield catches sky/sun streaks; slight blue-green automotive tint.
  const glassMat = createPbrMaterial(scene, `${prefix}-glass`, '#2b4356', 0.0, 0.06, 0.4);
  glassMat.specularIntensity = 1.25;
  glassMat.environmentIntensity = 1.0;
  glassMat.clearCoat.isEnabled = true;
  glassMat.clearCoat.intensity = 0.6;
  glassMat.clearCoat.roughness = 0.05;

  const interiorGlassMat = createPbrMaterial(scene, `${prefix}-interior-glass`, '#e8f4ff', 0.0, 0.08, 0.035);
  interiorGlassMat.specularIntensity = 0.18;
  interiorGlassMat.environmentIntensity = 0.10;
  interiorGlassMat.backFaceCulling = true;
  interiorGlassMat.clearCoat.isEnabled = false;

  const interiorTrimMat = createPbrMaterial(scene, `${prefix}-interior`, '#323842', 0.06, 0.80);
  interiorTrimMat.specularIntensity = 0.4;
  interiorTrimMat.emissiveColor = new Color3(0.03, 0.033, 0.038);
  applyGrime(interiorTrimMat, grime);

  const dashVinylMaps = createDashVinylMaps(scene, prefix);
  const dashVinylMat = createPbrMaterial(scene, `${prefix}-dash-vinyl-mat`, '#7c828c', 0.04, 0.72);
  dashVinylMat.albedoTexture = dashVinylMaps.albedo;
  dashVinylMat.bumpTexture = dashVinylMaps.normal;
  dashVinylMat.specularIntensity = 0.48;
  dashVinylMat.emissiveColor = new Color3(0.055, 0.058, 0.064);
  dashVinylMat.sheen.isEnabled = true;
  dashVinylMat.sheen.intensity = 0.28;
  dashVinylMat.sheen.color = new Color3(0.42, 0.45, 0.50);
  dashVinylMat.sheen.roughness = 0.58;

  const brushedMaps = createBrushedMetalMaps(scene, prefix);
  const brushedMetalMat = createPbrMaterial(scene, `${prefix}-brushed-metal-mat`, '#b2bcc6', 0.36, 0.42);
  brushedMetalMat.albedoTexture = brushedMaps.albedo;
  brushedMetalMat.bumpTexture = brushedMaps.normal;
  brushedMetalMat.specularIntensity = 0.95;
  brushedMetalMat.emissiveColor = new Color3(0.075, 0.08, 0.09);

  const ribbedMaps = createRibbedRubberMaps(scene, prefix);
  const ribbedRubberMat = createPbrMaterial(scene, `${prefix}-ribbed-rubber-mat`, '#484d54', 0.0, 0.90);
  ribbedRubberMat.albedoTexture = ribbedMaps.albedo;
  ribbedRubberMat.bumpTexture = ribbedMaps.normal;
  ribbedRubberMat.specularIntensity = 0.28;
  ribbedRubberMat.emissiveColor = new Color3(0.032, 0.034, 0.038);

  const seatMaps = createSeatFabricMaps(scene, prefix);
  const seatFabricMat = createPbrMaterial(scene, `${prefix}-seat`, '#ffffff', 0.0, 0.94);
  seatFabricMat.albedoTexture = seatMaps.albedo;
  seatFabricMat.bumpTexture = seatMaps.normal;
  seatFabricMat.specularIntensity = 0.25;
  seatFabricMat.sheen.isEnabled = true;
  seatFabricMat.sheen.intensity = 0.4;
  seatFabricMat.sheen.color = new Color3(0.36, 0.42, 0.51);
  seatFabricMat.sheen.roughness = 0.55;

  const crateWoodMat = createPbrMaterial(scene, `${prefix}-crate`, '#ffffff', 0.0, 0.86);
  crateWoodMat.albedoTexture = crate.albedo;
  crateWoodMat.bumpTexture = crate.normal;
  crateWoodMat.bumpTexture.level = 0.5;
  crateWoodMat.specularIntensity = 0.3;

  // Two-tone cream: roof caps and the coach waist stripe. Dust-washed like
  // the primary paint so it reads as aged fleet livery, not fresh plastic.
  const creamMat = createPbrMaterial(scene, `${prefix}-cream`, '#ddd3bc', 0.06, 0.5);
  creamMat.albedoTexture = paintDust;
  creamMat.clearCoat.isEnabled = true;
  creamMat.clearCoat.intensity = 0.55;
  creamMat.clearCoat.roughness = 0.22;
  applyGrime(creamMat, grime);

  const panelGapMat = createPbrMaterial(scene, `${prefix}-panel-gap`, '#0c0e11', 0.0, 0.9);
  panelGapMat.specularIntensity = 0.2;

  const mudMat = createPbrMaterial(scene, `${prefix}-mud`, '#ffffff', 0.0, 0.98);
  mudMat.albedoTexture = createMudSplatterTexture(scene, prefix);
  mudMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  mudMat.useAlphaFromAlbedoTexture = true;
  mudMat.specularIntensity = 0.12;
  mudMat.backFaceCulling = false;
  mudMat.disableDepthWrite = true;

  const tarpMat = createPbrMaterial(scene, `${prefix}-tarp-mat`, '#ffffff', 0.0, 0.92);
  tarpMat.albedoTexture = createTarpTexture(scene, prefix);
  tarpMat.specularIntensity = 0.22;
  applyGrime(tarpMat, grime);

  const strapMat = createPbrMaterial(scene, `${prefix}-strap`, '#2b2f26', 0.0, 0.88);
  strapMat.specularIntensity = 0.25;
  applyGrime(strapMat, grime);

  const grilleMat = createPbrMaterial(scene, `${prefix}-grille-mat`, '#ffffff', 0.35, 0.62);
  grilleMat.albedoTexture = grilleMaps.albedo;
  grilleMat.bumpTexture = grilleMaps.normal;
  grilleMat.bumpTexture.level = 0.6;
  grilleMat.specularIntensity = 0.5;

  const heatShieldMat = createPbrMaterial(scene, `${prefix}-shield-mat`, '#ffffff', 0.72, 0.48);
  heatShieldMat.albedoTexture = shieldMaps.albedo;
  heatShieldMat.bumpTexture = shieldMaps.normal;
  heatShieldMat.bumpTexture.level = 0.55;
  heatShieldMat.specularIntensity = 0.75;

  const headlinerMat = createPbrMaterial(scene, `${prefix}-headliner`, '#8f8a7c', 0.0, 0.94);
  headlinerMat.specularIntensity = 0.2;
  applyGrime(headlinerMat, grime);

  const reflectorMat = createPbrMaterial(scene, `${prefix}-reflector`, '#e9eef4', 0.95, 0.1);
  reflectorMat.specularIntensity = 1.2;
  reflectorMat.environmentIntensity = 1.0;

  return {
    primaryMat,
    accentMat,
    chassisSteelMat,
    chromeMat,
    darkSteelMat,
    rubberMat,
    tyreMat,
    alloyRimMat,
    glassMat,
    interiorGlassMat,
    interiorTrimMat,
    dashVinylMat,
    brushedMetalMat,
    ribbedRubberMat,
    seatFabricMat,
    crateWoodMat,
    creamMat,
    panelGapMat,
    mudMat,
    tarpMat,
    strapMat,
    grilleMat,
    heatShieldMat,
    headlinerMat,
    reflectorMat,
    headlightMat: createEmissiveMaterial(
      scene,
      `${prefix}-headlight`,
      new Color3(0.95, 0.95, 0.88),
      new Color3(0.25, 0.25, 0.22),
    ),
    brakeMat: createEmissiveMaterial(
      scene,
      `${prefix}-brake`,
      new Color3(0.65, 0.08, 0.08),
      new Color3(0.18, 0.02, 0.02),
    ),
    reverseMat: createEmissiveMaterial(
      scene,
      `${prefix}-reverse`,
      new Color3(0.85, 0.88, 0.92),
      new Color3(0.05, 0.05, 0.05),
    ),
    leftSignalMat: createEmissiveMaterial(
      scene,
      `${prefix}-sig-left`,
      new Color3(0.92, 0.52, 0.05),
      new Color3(0.08, 0.04, 0.0),
    ),
    rightSignalMat: createEmissiveMaterial(
      scene,
      `${prefix}-sig-right`,
      new Color3(0.92, 0.52, 0.05),
      new Color3(0.08, 0.04, 0.0),
    ),
    markerMat: createEmissiveMaterial(
      scene,
      `${prefix}-marker`,
      new Color3(0.96, 0.62, 0.08),
      new Color3(0.55, 0.32, 0.04),
    ),
  };
}

/* ------------------------------------------------------------------ */
/* Procedural geometry kit + material batching (Milestone 2)           */
/*                                                                     */
/* High-fidelity detail is only affordable if hundreds of small parts  */
/* merge into one mesh per material. MeshBatch collects transformed   */
/* parts (beveled boxes, profile prisms, tubes, lathes, capsules...)  */
/* and merges them per material, so a detailed truck body costs ~10   */
/* draw calls instead of ~200. Parts that must move or deform         */
/* individually (wheels' spin pivots, doors, wipers, deformable       */
/* panels, cargo toggles) stay outside the static body batch.         */
/* ------------------------------------------------------------------ */

export type Vec3Tuple = readonly [number, number, number];

export interface PartTransform {
  pos?: Vec3Tuple;
  rot?: Vec3Tuple;
  quat?: Quaternion;
  scale?: Vec3Tuple;
}

function applyPartTransform(mesh: Mesh, t?: PartTransform): void {
  if (!t) return;
  if (t.pos) mesh.position.set(t.pos[0], t.pos[1], t.pos[2]);
  if (t.quat) mesh.rotationQuaternion = t.quat;
  else if (t.rot) mesh.rotation.set(t.rot[0], t.rot[1], t.rot[2]);
  if (t.scale) mesh.scaling.set(t.scale[0], t.scale[1], t.scale[2]);
}

function signedVolume(positions: number[], indices: number[]): number {
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const ax = positions[a];
    const ay = positions[a + 1];
    const az = positions[a + 2];
    const bx = positions[b];
    const by = positions[b + 1];
    const bz = positions[b + 2];
    const cx = positions[c];
    const cy = positions[c + 1];
    const cz = positions[c + 2];
    volume +=
      ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return volume / 6;
}

function finalizeCustomGeometry(
  name: string,
  scene: Scene,
  positions: number[],
  indices: number[],
  uvs: number[],
  closedSolid: boolean,
): Mesh {
  if (closedSolid && signedVolume(positions, indices) < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  const mesh = new Mesh(name, scene);
  vd.applyToMesh(mesh);
  return mesh;
}

/**
 * Chamfered box: every edge and corner is cut, so panels catch a highlight
 * line instead of reading as CG primitives. Flat-shaded faces, metre-scale
 * projected UVs so dust/grime textures tile at a consistent world size.
 */
export function createBeveledBoxMesh(
  name: string,
  scene: Scene,
  width: number,
  height: number,
  depth: number,
  bevel: number,
): Mesh {
  const half = [width / 2, height / 2, depth / 2];
  const b = Math.max(0.001, Math.min(bevel, Math.min(width, height, depth) * 0.49));
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];

  const cornerPoint = (signs: readonly number[], fullAxis: number): number[] => {
    const p = [0, 0, 0];
    for (let axis = 0; axis < 3; axis++) {
      p[axis] = signs[axis] * (axis === fullAxis ? half[axis] : half[axis] - b);
    }
    return p;
  };
  const addFace = (points: number[][], uvAxes: readonly [number, number]): void => {
    const base = positions.length / 3;
    for (const p of points) {
      positions.push(p[0], p[1], p[2]);
      uvs.push(p[uvAxes[0]] * 0.55, p[uvAxes[1]] * 0.55);
    }
    for (let i = 1; i < points.length - 1; i++) {
      indices.push(base, base + i, base + i + 1);
    }
  };

  const cyclic: ReadonlyArray<readonly [number, number, number]> = [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ];
  // Six main faces
  for (const [axis, axisB, axisC] of cyclic) {
    for (const sign of [1, -1]) {
      const corners: Array<readonly [number, number]> = [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ];
      const points = corners.map(([sb, sc]) => {
        const signs = [0, 0, 0];
        signs[axis] = sign;
        signs[axisB] = sb;
        signs[axisC] = sc;
        return cornerPoint(signs, axis);
      });
      if (sign < 0) points.reverse();
      addFace(points, [axisB, axisC]);
    }
  }
  // Twelve edge chamfers
  for (const [axis, axisB, axisC] of cyclic) {
    for (const sb of [1, -1]) {
      for (const sc of [1, -1]) {
        const mk = (sa: number, fullAxis: number): number[] => {
          const signs = [0, 0, 0];
          signs[axis] = sa;
          signs[axisB] = sb;
          signs[axisC] = sc;
          return cornerPoint(signs, fullAxis);
        };
        const points = [mk(1, axisB), mk(-1, axisB), mk(-1, axisC), mk(1, axisC)];
        if (sb * sc < 0) points.reverse();
        addFace(points, [axis, axisB]);
      }
    }
  }
  // Eight corner triangles
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) {
      for (const sz of [1, -1]) {
        const signs = [sx, sy, sz];
        const points = [cornerPoint(signs, 0), cornerPoint(signs, 1), cornerPoint(signs, 2)];
        if (sx * sy * sz < 0) points.reverse();
        addFace(points, [2, 1]);
      }
    }
  }
  return finalizeCustomGeometry(name, scene, positions, indices, uvs, true);
}

/** Ear-clipping triangulation for a simple (possibly concave) 2D polygon. */
function triangulatePolygon(points: ReadonlyArray<readonly [number, number]>): number[] {
  const n = points.length;
  const indices: number[] = [];
  if (n < 3) return indices;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % n];
    area += x1 * y2 - x2 * y1;
  }
  const order = points.map((_, i) => i);
  if (area < 0) order.reverse();
  const cross = (
    a: readonly [number, number],
    b: readonly [number, number],
    c: readonly [number, number],
  ): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inTriangle = (
    p: readonly [number, number],
    a: readonly [number, number],
    b: readonly [number, number],
    c: readonly [number, number],
  ): boolean => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;

  let guard = n * n * 4;
  while (order.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < order.length; i++) {
      const prev = order[(i + order.length - 1) % order.length];
      const curr = order[i];
      const next = order[(i + 1) % order.length];
      const a = points[prev];
      const b = points[curr];
      const c = points[next];
      if (cross(a, b, c) <= 0) continue;
      let ear = true;
      for (const idx of order) {
        if (idx === prev || idx === curr || idx === next) continue;
        if (inTriangle(points[idx], a, b, c)) {
          ear = false;
          break;
        }
      }
      if (!ear) continue;
      indices.push(prev, curr, next);
      order.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (order.length === 3) indices.push(order[0], order[1], order[2]);
  return indices;
}

/**
 * Extrudes a side profile (list of [z, y] points, concave allowed — e.g. a
 * fender with a wheel-arch cutout) across a width on X. This is the workhorse
 * for tapered hoods, cab shells and coach sides that must not look like boxes.
 */
export function createProfilePrismMesh(
  name: string,
  scene: Scene,
  profile: ReadonlyArray<readonly [number, number]>,
  width: number,
): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const hx = width / 2;
  const addVertex = (x: number, y: number, z: number, u: number, v: number): number => {
    positions.push(x, y, z);
    uvs.push(u, v);
    return positions.length / 3 - 1;
  };
  // Caps (triangulated profile at x = ±hx)
  const capTris = triangulatePolygon(profile);
  for (const sideSign of [1, -1]) {
    const base = positions.length / 3;
    for (const [z, y] of profile) {
      addVertex(sideSign * hx, y, z, z * 0.55, y * 0.55);
    }
    for (let i = 0; i < capTris.length; i += 3) {
      if (sideSign > 0) indices.push(base + capTris[i], base + capTris[i + 2], base + capTris[i + 1]);
      else indices.push(base + capTris[i], base + capTris[i + 1], base + capTris[i + 2]);
    }
  }
  // Side walls along each profile edge
  let perimeter = 0;
  for (let i = 0; i < profile.length; i++) {
    const [z1, y1] = profile[i];
    const [z2, y2] = profile[(i + 1) % profile.length];
    const edgeLen = Math.hypot(z2 - z1, y2 - y1);
    const a = addVertex(-hx, y1, z1, perimeter * 0.55, -hx * 0.55);
    const bIdx = addVertex(-hx, y2, z2, (perimeter + edgeLen) * 0.55, -hx * 0.55);
    const c = addVertex(hx, y2, z2, (perimeter + edgeLen) * 0.55, hx * 0.55);
    const d = addVertex(hx, y1, z1, perimeter * 0.55, hx * 0.55);
    indices.push(a, c, bIdx, a, d, c);
    perimeter += edgeLen;
  }
  return finalizeCustomGeometry(name, scene, positions, indices, uvs, true);
}

/** Tube swept along a polyline (arches, springs, handles, rails, bullbars). */
export function createTubeMesh(
  name: string,
  scene: Scene,
  points: readonly Vector3[],
  radius: number,
  radialSegs = 8,
): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  let normal = new Vector3(0, 0, 1);
  let lengthSoFar = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tangent = next.subtract(prev).normalize();
    if (Math.abs(Vector3.Dot(tangent, normal)) > 0.9) normal = new Vector3(0, 1, 0);
    // Parallel-transport-ish: project previous normal perpendicular to tangent
    normal = normal.subtract(tangent.scale(Vector3.Dot(normal, tangent))).normalize();
    const binormal = Vector3.Cross(tangent, normal);
    if (i > 0) lengthSoFar += Vector3.Distance(p, points[i - 1]);
    for (let s = 0; s <= radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2;
      const dir = normal.scale(Math.cos(a)).add(binormal.scale(Math.sin(a)));
      const v = p.add(dir.scale(radius));
      positions.push(v.x, v.y, v.z);
      uvs.push(s / radialSegs, lengthSoFar * 0.55);
    }
  }
  const ring = radialSegs + 1;
  for (let i = 0; i < points.length - 1; i++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = i * ring + s;
      const b = a + ring;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // End caps
  const addCap = (center: Vector3, ringStart: number, flip: boolean): void => {
    positions.push(center.x, center.y, center.z);
    uvs.push(0.5, 0.5);
    const centerIdx = positions.length / 3 - 1;
    for (let s = 0; s < radialSegs; s++) {
      if (flip) indices.push(centerIdx, ringStart + s + 1, ringStart + s);
      else indices.push(centerIdx, ringStart + s, ringStart + s + 1);
    }
  };
  addCap(points[0], 0, true);
  addCap(points[points.length - 1], (points.length - 1) * ring, false);
  return finalizeCustomGeometry(name, scene, positions, indices, uvs, true);
}

export interface MeshBatchBuildOptions {
  receiveShadows?: boolean;
  /** Set false for transparent decals so they don't cast rectangular shadows. */
  trackInAllMeshes?: boolean;
  onMesh?: (mesh: Mesh, material: Material) => void;
}

/**
 * Collects transformed parts grouped by material and merges each group into
 * a single mesh on build(). Coordinates are in the target parent's space.
 */
export class MeshBatch {
  private readonly groups = new Map<Material, Mesh[]>();
  private counter = 0;

  public constructor(
    private readonly scene: Scene,
    private readonly namePrefix: string,
  ) {}

  private nextName(kind: string): string {
    return `${this.namePrefix}-${kind}-${this.counter++}`;
  }

  public add(material: Material, mesh: Mesh, transform?: PartTransform): this {
    applyPartTransform(mesh, transform);
    const group = this.groups.get(material);
    if (group) group.push(mesh);
    else this.groups.set(material, [mesh]);
    return this;
  }

  /** Beveled box by default — plain boxes are the toy-model tell. */
  public box(
    material: Material,
    width: number,
    height: number,
    depth: number,
    transform?: PartTransform,
    bevel = 0.02,
  ): this {
    const mesh =
      bevel > 0
        ? createBeveledBoxMesh(this.nextName('bbox'), this.scene, width, height, depth, bevel)
        : CreateBox(this.nextName('box'), { width, height, depth }, this.scene);
    return this.add(material, mesh, transform);
  }

  public cyl(
    material: Material,
    height: number,
    diameter: number,
    transform?: PartTransform,
    tessellation = 14,
    diameterTop?: number,
  ): this {
    const mesh = CreateCylinder(
      this.nextName('cyl'),
      { height, diameter, diameterTop: diameterTop ?? diameter, tessellation },
      this.scene,
    );
    return this.add(material, mesh, transform);
  }

  public sphere(material: Material, diameter: number, transform?: PartTransform, segments = 14): this {
    const mesh = CreateSphere(this.nextName('sph'), { diameter, segments }, this.scene);
    return this.add(material, mesh, transform);
  }

  public capsule(
    material: Material,
    radius: number,
    height: number,
    transform?: PartTransform,
    tessellation = 12,
  ): this {
    const mesh = CreateCapsule(
      this.nextName('cap'),
      { radius, height, tessellation, capSubdivisions: 4, subdivisions: 2 },
      this.scene,
    );
    return this.add(material, mesh, transform);
  }

  public torus(material: Material, diameter: number, thickness: number, transform?: PartTransform): this {
    const mesh = CreateTorus(
      this.nextName('tor'),
      { diameter, thickness, tessellation: 28 },
      this.scene,
    );
    return this.add(material, mesh, transform);
  }

  public disc(material: Material, radius: number, transform?: PartTransform, tessellation = 28): this {
    const mesh = CreateDisc(this.nextName('disc'), { radius, tessellation }, this.scene);
    return this.add(material, mesh, transform);
  }

  public plane(material: Material, width: number, height: number, transform?: PartTransform): this {
    const mesh = CreatePlane(this.nextName('plane'), { width, height }, this.scene);
    return this.add(material, mesh, transform);
  }

  public prism(
    material: Material,
    profile: ReadonlyArray<readonly [number, number]>,
    width: number,
    transform?: PartTransform,
  ): this {
    const mesh = createProfilePrismMesh(this.nextName('prism'), this.scene, profile, width);
    return this.add(material, mesh, transform);
  }

  public tube(
    material: Material,
    points: readonly Vector3[],
    radius: number,
    transform?: PartTransform,
    radialSegs = 8,
  ): this {
    const mesh = createTubeMesh(this.nextName('tube'), this.scene, points, radius, radialSegs);
    return this.add(material, mesh, transform);
  }

  /** Cylinder strut between two points (arms, rails, linkages, handles). */
  public strut(
    material: Material,
    from: Vector3,
    to: Vector3,
    diameter: number,
    tessellation = 10,
  ): this {
    const dir = to.subtract(from);
    const length = dir.length();
    if (length < 0.001) return this;
    const dirNorm = dir.scale(1 / length);
    const up = new Vector3(0, 1, 0);
    const dot = Math.max(-1, Math.min(1, Vector3.Dot(up, dirNorm)));
    let quat: Quaternion;
    if (dot > 0.9999) quat = Quaternion.Identity();
    else if (dot < -0.9999) quat = Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI);
    else {
      const axis = Vector3.Cross(up, dirNorm).normalize();
      quat = Quaternion.RotationAxis(axis, Math.acos(dot));
    }
    const mid = from.add(to).scale(0.5);
    return this.cyl(material, length, diameter, {
      pos: [mid.x, mid.y, mid.z],
      quat,
    }, tessellation);
  }

  public build(
    parent: TransformNode,
    allMeshes: Mesh[],
    options: MeshBatchBuildOptions = {},
  ): Mesh[] {
    const built: Mesh[] = [];
    let groupIndex = 0;
    for (const [material, parts] of this.groups) {
      let mesh: Mesh | null = null;
      if (parts.length === 1) {
        mesh = parts[0];
      } else {
        for (const part of parts) part.bakeCurrentTransformIntoVertices();
        mesh = Mesh.MergeMeshes(parts, true, true);
      }
      if (!mesh) continue;
      mesh.name = `${this.namePrefix}-merged-${groupIndex++}`;
      mesh.material = material;
      mesh.parent = parent;
      mesh.receiveShadows = options.receiveShadows ?? true;
      mesh.isPickable = false;
      if (options.trackInAllMeshes ?? true) allMeshes.push(mesh);
      built.push(mesh);
      options.onMesh?.(mesh, material);
    }
    this.groups.clear();
    return built;
  }
}

/** Upper-half wheel-arch trim tube in the YZ plane at a fixed X. */
export function addWheelArchTrim(
  batch: MeshBatch,
  material: Material,
  x: number,
  centerY: number,
  centerZ: number,
  radius: number,
  tubeRadius = 0.045,
): void {
  const points: Vector3[] = [];
  const segs = 14;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    points.push(new Vector3(x, centerY + Math.sin(a) * radius, centerZ + Math.cos(a) * radius));
  }
  batch.tube(material, points, tubeRadius, undefined, 8);
}

/**
 * Dark inner-arch disc + mud splatter behind a wheel: gives the wheel well
 * depth and the thrown-mud fan every SnowRunner-style truck carries.
 * `sideSign` -1 = left (-X face), +1 = right.
 */
export function addWheelWellDetail(
  batch: MeshBatch,
  mats: SharedVehicleMaterials,
  sideSign: number,
  outerX: number,
  wheelY: number,
  wheelZ: number,
  wheelRadius: number,
  mudBatch: MeshBatch,
): void {
  batch.disc(mats.panelGapMat, wheelRadius * 1.14, {
    pos: [outerX - sideSign * 0.16, wheelY, wheelZ],
    rot: [0, (sideSign * Math.PI) / 2, 0],
  });
  mudBatch.plane(mats.mudMat, wheelRadius * 2.5, wheelRadius * 1.5, {
    pos: [outerX + sideSign * 0.012, wheelY + wheelRadius * 0.32, wheelZ - wheelRadius * 0.55],
    rot: [0, (sideSign * Math.PI) / 2, 0],
  });
}

/** Leaf-spring pack: three stacked arched leaves with rolled eyes. */
export function addLeafSpring(
  batch: MeshBatch,
  mats: SharedVehicleMaterials,
  x: number,
  y: number,
  z: number,
  length: number,
): void {
  for (let leaf = 0; leaf < 3; leaf++) {
    const leafLen = length * (1 - leaf * 0.14);
    const points: Vector3[] = [];
    const segs = 10;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const zz = (t - 0.5) * leafLen;
      const yy = Math.sin(t * Math.PI) * 0.09 - leaf * 0.028;
      points.push(new Vector3(0, yy, zz));
    }
    batch.tube(mats.darkSteelMat, points, 0.026, {
      pos: [x, y, z],
      scale: [1.9, 0.5, 1],
    }, 6);
  }
  // Shackles + U-bolts
  for (const endSign of [-1, 1]) {
    batch.box(mats.chassisSteelMat, 0.05, 0.16, 0.05, {
      pos: [x, y + 0.05, z + endSign * length * 0.5],
      rot: [endSign * 0.3, 0, 0],
    }, 0.01);
  }
  for (const dx of [-0.055, 0.055]) {
    batch.cyl(mats.chromeMat, 0.2, 0.022, { pos: [x + dx, y - 0.02, z] }, 6);
  }
}

/** Coil spring helix around a shock absorber axis (local +Y, base at origin). */
export function addCoilSpring(
  batch: MeshBatch,
  material: Material,
  radius: number,
  height: number,
  transform: PartTransform,
): void {
  const points: Vector3[] = [];
  const turns = 5;
  const segs = 44;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = t * turns * Math.PI * 2;
    points.push(new Vector3(Math.cos(a) * radius, t * height, Math.sin(a) * radius));
  }
  batch.tube(material, points, 0.016, transform, 6);
}

/**
 * Detailed headlight unit: beveled housing, twin reflector bowls, fluted
 * lens discs (emissive material, merged with the other side by the batch),
 * indicator strip. Facing +Z (front) or -Z via `facing`.
 */
export function addHeadlightUnit(
  batch: MeshBatch,
  mats: SharedVehicleMaterials,
  x: number,
  y: number,
  z: number,
  sideSign: number,
  signalMat: Material,
  facing = 1,
): void {
  const f = facing;
  batch.box(mats.panelGapMat, 0.44, 0.24, 0.1, { pos: [x, y, z] }, 0.035);
  for (const dx of [-0.11, 0.11]) {
    batch.cyl(mats.reflectorMat, 0.07, 0.17, {
      pos: [x + dx, y + 0.01, z + f * 0.035],
      rot: [Math.PI / 2, 0, 0],
    }, 18, 0.1);
    batch.disc(mats.headlightMat, 0.078, {
      pos: [x + dx, y + 0.01, z + f * 0.072],
      rot: f > 0 ? [0, 0, 0] : [0, Math.PI, 0],
    }, 18);
    // Lens fluting ring
    batch.torus(mats.chromeMat, 0.16, 0.014, {
      pos: [x + dx, y + 0.01, z + f * 0.07],
      rot: [Math.PI / 2, 0, 0],
    });
  }
  batch.box(signalMat, 0.4, 0.05, 0.05, { pos: [x, y - 0.085, z + f * 0.045] }, 0.015);
  void sideSign;
}

/** Rear light cluster: housing + brake / reverse / indicator lens blocks. */
export function addTailLightCluster(
  batch: MeshBatch,
  mats: SharedVehicleMaterials,
  x: number,
  y: number,
  z: number,
  signalMat: Material,
): void {
  batch.box(mats.panelGapMat, 0.46, 0.2, 0.07, { pos: [x, y, z] }, 0.03);
  batch.box(mats.brakeMat, 0.2, 0.13, 0.045, { pos: [x - 0.11, y, z - 0.035] }, 0.02);
  batch.box(mats.reverseMat, 0.1, 0.13, 0.045, { pos: [x + 0.045, y, z - 0.035] }, 0.02);
  batch.box(signalMat, 0.1, 0.13, 0.045, { pos: [x + 0.155, y, z - 0.035] }, 0.02);
  for (let r = 0; r < 3; r++) {
    batch.box(mats.panelGapMat, 0.19, 0.012, 0.012, {
      pos: [x - 0.11, y - 0.04 + r * 0.04, z - 0.06],
    }, 0.004);
  }
}

/**
 * Cargo crate with real construction: plank body, corner posts, frame
 * battens, diagonal braces, lid planks and webbing straps — or a tarpaulin
 * covered variant. Root mesh is the toggleable cargo mesh; detail parts are
 * children (callers toggle children visibility alongside the root).
 */
export function createCargoCrate(
  scene: Scene,
  prefix: string,
  id: string,
  width: number,
  height: number,
  depth: number,
  variant: 'crate' | 'tarp' | 'barrels',
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): Mesh {
  const rootBatch = new MeshBatch(scene, `${prefix}-cargo-${id}`);
  if (variant === 'barrels') {
    for (const dx of [-width * 0.26, width * 0.26]) {
      for (const dz of [-depth * 0.26, depth * 0.26]) {
        rootBatch.cyl(mats.accentMat, height * 0.94, width * 0.46, {
          pos: [dx, 0, dz],
        }, 16);
        rootBatch.torus(mats.darkSteelMat, width * 0.47, 0.025, {
          pos: [dx, height * 0.22, dz],
        });
        rootBatch.torus(mats.darkSteelMat, width * 0.47, 0.025, {
          pos: [dx, -height * 0.22, dz],
        });
      }
    }
    rootBatch.box(mats.crateWoodMat, width, 0.06, depth, { pos: [0, -height / 2 + 0.03, 0] }, 0.015);
  } else if (variant === 'tarp') {
    rootBatch.box(mats.tarpMat, width, height * 0.82, depth, { pos: [0, -height * 0.08, 0] }, 0.09);
    rootBatch.capsule(mats.tarpMat, width * 0.34, depth * 0.62, {
      pos: [0, height * 0.34, 0],
      rot: [Math.PI / 2, 0, 0],
      scale: [1.25, 1, 0.55],
    });
    rootBatch.box(mats.crateWoodMat, width, 0.07, depth, { pos: [0, -height / 2 + 0.035, 0] }, 0.015);
  } else {
    rootBatch.box(mats.crateWoodMat, width, height, depth, undefined, 0.025);
  }
  const holder = new TransformNode(`${prefix}-cargo-holder-${id}`, scene);
  const rootParts = rootBatch.build(holder, allMeshes);
  const root = rootParts[0];
  root.name = `${prefix}-cargo-crate-${id}`;
  for (let i = 1; i < rootParts.length; i++) rootParts[i].parent = root;
  root.parent = null;
  holder.dispose();

  const detail = new MeshBatch(scene, `${prefix}-cargo-${id}-detail`);
  if (variant === 'crate') {
    const batten = mats.crateWoodMat;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        detail.box(batten, 0.09, height * 1.01, 0.09, {
          pos: [sx * (width / 2 - 0.02), 0, sz * (depth / 2 - 0.02)],
        }, 0.012);
      }
      // Horizontal frame battens on both long sides
      for (const fy of [-0.42, 0, 0.42]) {
        detail.box(batten, 0.05, 0.11, depth * 1.005, {
          pos: [sx * (width / 2 + 0.008), fy * height, 0],
        }, 0.01);
      }
      // Diagonal brace
      detail.box(batten, 0.045, 0.12, Math.hypot(depth, height) * 0.92, {
        pos: [sx * (width / 2 + 0.01), 0, 0],
        rot: [Math.atan2(height, depth) * (sx > 0 ? 1 : -1), 0, 0],
      }, 0.01);
    }
    for (const sz of [-1, 1]) {
      for (const fy of [-0.42, 0.42]) {
        detail.box(batten, width * 1.005, 0.11, 0.05, {
          pos: [0, fy * height, sz * (depth / 2 + 0.008)],
        }, 0.01);
      }
    }
    // Lid planks
    for (let p = 0; p < 3; p++) {
      detail.box(batten, width * 0.98, 0.045, depth * 0.3, {
        pos: [0, height / 2 + 0.02, (p - 1) * depth * 0.33],
      }, 0.01);
    }
  }
  // Webbing straps over the top (all variants)
  for (const dz of [-depth * 0.28, depth * 0.28]) {
    detail.box(mats.strapMat, width * 1.03, 0.035, 0.07, {
      pos: [0, height / 2 + (variant === 'crate' ? 0.055 : 0.1), dz],
    }, 0.008);
    for (const sx of [-1, 1]) {
      detail.box(mats.strapMat, 0.035, height * 0.96, 0.07, {
        pos: [sx * (width / 2 + 0.015), 0, dz],
      }, 0.008);
    }
    detail.box(mats.chromeMat, 0.09, 0.07, 0.03, {
      pos: [width / 2 + 0.03, height * 0.18, dz],
    }, 0.01);
  }
  detail.build(root, allMeshes);
  return root;
}

export function registerDeformableMesh(
  mesh: Mesh,
  id: string,
  component: DamageComponentId,
  outList: DeformablePart[],
  bendSensitivity = 0.25,
): void {
  mesh.markVerticesDataAsUpdatable(VertexBuffer.PositionKind, true);
  const rawPos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!rawPos) return;
  const snapshot = new Float32Array(rawPos);
  outList.push({
    id,
    mesh,
    originalPositions: snapshot,
    originalLocalPos: mesh.position.clone(),
    originalLocalRot: mesh.rotation.clone(),
    bendSensitivity,
    associatedComponent: component,
  });
}

export function createDetailedWheelAssembly(
  scene: Scene,
  prefix: string,
  axleIndex: number,
  axle: AxleSpec,
  side: 'left' | 'right',
  chassisRoot: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): WheelAssembly {
  const sideSign = side === 'left' ? -1 : 1;
  const halfTrack = axle.trackWidthM * 0.5;
  const hubY = axle.wheelRadiusM;
  const baseLocalPos = new Vector3(sideSign * halfTrack, hubY, axle.zOffsetM);

  const suspensionArmPivot = new TransformNode(`${prefix}-susp-a${axleIndex}-${side}`, scene);
  suspensionArmPivot.parent = chassisRoot;
  suspensionArmPivot.position.set(sideSign * (halfTrack - 0.32), hubY + 0.24, axle.zOffsetM);

  // Suspension: control arm, radius rod, coil-over shock (body + chrome rod
  // + helix spring), brake chamber. Merged per material under the animated
  // suspension pivot (position/rotation hooks unchanged).
  const suspBatch = new MeshBatch(scene, `${prefix}-susp-a${axleIndex}-${side}`);
  suspBatch.box(mats.darkSteelMat, 0.36, 0.07, 0.12, {
    pos: [sideSign * 0.16, -0.14, 0],
    rot: [0, 0, sideSign * -0.28],
  }, 0.02);
  suspBatch.strut(
    mats.darkSteelMat,
    new Vector3(sideSign * 0.02, -0.2, 0.34),
    new Vector3(sideSign * 0.3, -0.22, 0.02),
    0.045,
  );
  suspBatch.strut(
    mats.darkSteelMat,
    new Vector3(sideSign * 0.02, -0.2, -0.34),
    new Vector3(sideSign * 0.3, -0.22, -0.02),
    0.045,
  );
  const shockBase = new Vector3(sideSign * 0.24, -0.24, 0.1);
  const shockTop = new Vector3(
    sideSign * 0.05,
    -0.24 + axle.suspensionRestLengthM * 1.05,
    0.1,
  );
  suspBatch.strut(mats.accentMat, shockBase, shockBase.add(shockTop.subtract(shockBase).scale(0.55)), 0.095, 12);
  suspBatch.strut(
    mats.chromeMat,
    shockBase.add(shockTop.subtract(shockBase).scale(0.5)),
    shockTop,
    0.042,
    10,
  );
  addCoilSpring(suspBatch, mats.darkSteelMat, 0.075, axle.suspensionRestLengthM * 0.92, {
    pos: [shockBase.x, shockBase.y + 0.03, shockBase.z],
    rot: [0, 0, sideSign * 0.42],
  });
  // Air brake chamber + slack adjuster behind the hub
  suspBatch.capsule(mats.chassisSteelMat, 0.085, 0.1, {
    pos: [sideSign * 0.18, -0.1, -0.2],
    rot: [0, 0, Math.PI / 2],
  });
  suspBatch.strut(
    mats.chromeMat,
    new Vector3(sideSign * 0.18, -0.16, -0.2),
    new Vector3(sideSign * 0.3, -0.24, -0.05),
    0.025,
    6,
  );
  suspBatch.build(suspensionArmPivot, allMeshes);

  const steerPivot = new TransformNode(`${prefix}-steer-a${axleIndex}-${side}`, scene);
  steerPivot.parent = chassisRoot;
  steerPivot.position.copyFrom(baseLocalPos);

  const wheelSpinPivot = new TransformNode(`${prefix}-spin-a${axleIndex}-${side}`, scene);
  wheelSpinPivot.parent = steerPivot;

  const tireCount = axle.dualTires ? 2 : 1;
  const singleTireWidth = axle.dualTires ? axle.wheelWidthM * 0.46 : axle.wheelWidthM;
  const dualGap = axle.dualTires ? singleTireWidth * 0.56 : 0;
  const R = axle.wheelRadiusM;
  const rimRadius = R * 0.56;

  // Everything that spins merges into one mesh per material (tyre rubber,
  // rim alloy, steel) regardless of lug/bolt count.
  const spinBatch = new MeshBatch(scene, `${prefix}-wheel-a${axleIndex}-${side}`);

  // Brake drum + hub barrel behind the rim face
  spinBatch.cyl(mats.darkSteelMat, singleTireWidth * 0.7, R * 1.02, {
    pos: [-sideSign * singleTireWidth * 0.3, 0, 0],
    rot: [0, 0, Math.PI / 2],
  }, 18);

  for (let t = 0; t < tireCount; t++) {
    const xOff =
      tireCount === 1 ? 0 : sideSign * (t === 0 ? -dualGap : dualGap);
    const w = singleTireWidth;

    // Lathe-profile tyre: bead -> bulged sidewall -> rounded shoulder ->
    // flat tread band. UV V follows the profile so the tread/sidewall
    // texture lands in the right bands (see createTyreMaps).
    const profile: Vector3[] = [
      new Vector3(rimRadius * 0.94, -w * 0.4, 0),
      new Vector3(R * 0.76, -w * 0.5, 0),
      new Vector3(R * 0.9, -w * 0.485, 0),
      new Vector3(R * 0.982, -w * 0.35, 0),
      new Vector3(R * 0.998, -w * 0.18, 0),
      new Vector3(R * 0.998, w * 0.18, 0),
      new Vector3(R * 0.982, w * 0.35, 0),
      new Vector3(R * 0.9, w * 0.485, 0),
      new Vector3(R * 0.76, w * 0.5, 0),
      new Vector3(rimRadius * 0.94, w * 0.4, 0),
    ];
    const tyreMesh = CreateLathe(
      `${prefix}-tyre-a${axleIndex}-${side}-${t}`,
      { shape: profile, tessellation: 40, cap: Mesh.NO_CAP },
      scene,
    );
    spinBatch.add(mats.tyreMat, tyreMesh, {
      pos: [xOff, 0, 0],
      rot: [0, 0, Math.PI / 2],
    });

    // Geometric chevron tread lugs: two angled blocks per station plus
    // alternating shoulder lugs. Outer face stays within the wheel radius
    // envelope (+5 mm) so ground contact visuals are unchanged.
    const stations = 18;
    for (let l = 0; l < stations; l++) {
      const ang = (l / stations) * Math.PI * 2;
      const radial = R - 0.024;
      const cy = Math.cos(ang) * radial;
      const cz = Math.sin(ang) * radial;
      for (const halfSign of [-1, 1]) {
        const quat = Quaternion.RotationAxis(new Vector3(1, 0, 0), -ang).multiply(
          Quaternion.RotationAxis(new Vector3(0, 1, 0), halfSign * 0.52),
        );
        spinBatch.box(mats.tyreMat, w * 0.44, 0.058, R * 0.26, {
          pos: [xOff + halfSign * w * 0.23, cy, cz],
          quat,
        }, 0.012);
      }
      // Shoulder lugs, alternating sides
      const shoulderSign = l % 2 === 0 ? 1 : -1;
      const shoulderQuat = Quaternion.RotationAxis(new Vector3(1, 0, 0), -ang).multiply(
        Quaternion.RotationAxis(new Vector3(0, 1, 0), shoulderSign * 0.3),
      );
      spinBatch.box(mats.tyreMat, w * 0.2, 0.05, R * 0.2, {
        pos: [xOff + shoulderSign * w * 0.42, Math.cos(ang) * (R - 0.045), Math.sin(ang) * (R - 0.045)],
        quat: shoulderQuat,
      }, 0.01);
    }

    // Dished steel rim + hub + lug nuts on the outer tyre
    if (t === tireCount - 1) {
      const faceX = xOff + sideSign * (w * 0.5 - 0.035);
      // Raised sidewall rings catch a highlight separating tyre from rim
      spinBatch.torus(mats.rubberMat, R * 1.58, 0.02, {
        pos: [xOff + sideSign * (w * 0.5 - 0.014), 0, 0],
        rot: [0, 0, Math.PI / 2],
      });
      spinBatch.torus(mats.rubberMat, R * 1.3, 0.014, {
        pos: [xOff + sideSign * (w * 0.5 - 0.02), 0, 0],
        rot: [0, 0, Math.PI / 2],
      });
      // Rim barrel + dished face (vent-hole texture on the cap) + lip ring
      spinBatch.cyl(mats.darkSteelMat, w * 0.82, rimRadius * 2, {
        pos: [xOff, 0, 0],
        rot: [0, 0, Math.PI / 2],
      }, 24);
      spinBatch.cyl(mats.alloyRimMat, 0.055, rimRadius * 1.98, {
        pos: [faceX - sideSign * 0.02, 0, 0],
        rot: [0, 0, Math.PI / 2],
      }, 28);
      spinBatch.torus(mats.alloyRimMat, rimRadius * 1.96, 0.028, {
        pos: [faceX + sideSign * 0.008, 0, 0],
        rot: [0, 0, Math.PI / 2],
      });
      // Hub barrel, center cap, axle flange bolts
      spinBatch.cyl(mats.darkSteelMat, 0.11, R * 0.44, {
        pos: [faceX + sideSign * 0.02, 0, 0],
        rot: [0, 0, Math.PI / 2],
      }, 16);
      spinBatch.cyl(mats.accentMat, 0.035, R * 0.3, {
        pos: [faceX + sideSign * 0.075, 0, 0],
        rot: [0, 0, Math.PI / 2],
      }, 16);
      const lugBoltCount = 8;
      for (let b = 0; b < lugBoltCount; b++) {
        const bAng = (b / lugBoltCount) * Math.PI * 2;
        spinBatch.cyl(mats.chromeMat, 0.045, 0.038, {
          pos: [
            faceX + sideSign * 0.035,
            Math.cos(bAng) * R * 0.34,
            Math.sin(bAng) * R * 0.34,
          ],
          rot: [0, 0, Math.PI / 2],
        }, 6);
        // Wheel stud shadow ring seat
        spinBatch.cyl(mats.darkSteelMat, 0.02, 0.055, {
          pos: [
            faceX + sideSign * 0.012,
            Math.cos(bAng) * R * 0.34,
            Math.sin(bAng) * R * 0.34,
          ],
          rot: [0, 0, Math.PI / 2],
        }, 10);
      }
      // Valve stem
      spinBatch.cyl(mats.rubberMat, 0.07, 0.018, {
        pos: [faceX, R * 0.48, 0],
        rot: [0, 0, sideSign * 0.5],
      }, 6);
    }
  }
  const wheelMeshes = spinBatch.build(wheelSpinPivot, allMeshes);

  return {
    axleIndex,
    side,
    isSteerable: axle.steerable,
    isDriven: axle.driven,
    dualTires: axle.dualTires,
    wheelRadiusM: axle.wheelRadiusM,
    suspensionRestLengthM: axle.suspensionRestLengthM,
    baseLocalPos,
    suspensionArmPivot,
    steerPivot,
    wheelSpinPivot,
    wheelMeshes,
  };
}

export function createDashboardWithNeedles(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  spec: VehicleSpec,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): DashboardGauges {
  const vinylMat = mats.dashVinylMat ?? mats.interiorTrimMat;
  const brushedMat = mats.brushedMetalMat ?? mats.darkSteelMat;
  const chromeMat = mats.chromeMat ?? mats.darkSteelMat;
  const dashBatch = new MeshBatch(scene, `${prefix}-dash-detail`);

  // Sculpted rounded dark-charcoal leather binnacle hood & recessed cluster housing
  dashBatch.box(vinylMat, 0.86, 0.21, 0.145, { pos: [0, 0.032, 0.012] }, 0.038);
  dashBatch.box(mats.panelGapMat, 0.835, 0.192, 0.024, { pos: [0, 0.032, -0.062] }, 0.012);
  // Smooth continuous arched glare-shield brow wrapping tightly over the 6 dials
  const browPts: Vector3[] = [];
  const browSegs = 14;
  for (let i = 0; i <= browSegs; i++) {
    const t = (i / browSegs) * 2 - 1; // -1 .. +1
    const bx = t * 0.445;
    // Gentle dome arch: high over central speedo/tach & LCD, tapers smoothly into side bolsters
    const by = 0.146 - t * t * 0.038 - Math.pow(Math.abs(t), 4) * 0.024;
    const bz = -0.048 + t * t * 0.018;
    browPts.push(new Vector3(bx, by, bz));
  }
  dashBatch.tube(vinylMat, browPts, 0.032, undefined, 10);
  // Deep recessed brow canopy bridging the rounded lip back into the cowl top
  dashBatch.box(vinylMat, 0.72, 0.030, 0.135, {
    pos: [0, 0.144, 0.018],
    rot: [0.08, 0, 0],
  }, 0.014);
  for (const side of [-1, 1]) {
    dashBatch.box(vinylMat, 0.16, 0.030, 0.125, {
      pos: [side * 0.37, 0.126, 0.024],
      rot: [0.08, 0, side * -0.28],
    }, 0.013);
    dashBatch.box(vinylMat, 0.040, 0.215, 0.125, {
      pos: [side * 0.432, 0.028, 0.004],
      rot: [0, side * -0.10, 0],
    }, 0.016);
  }
  // Brushed gunmetal recessed instrument fascia plate around the 6 chrome bezels
  dashBatch.box(brushedMat, 0.82, 0.198, 0.016, { pos: [0, 0.032, -0.075] }, 0.008);
  // 4 subtle corner hex fasteners for heavy-duty cluster authenticity
  for (const sx of [-0.392, 0.392]) {
    for (const sy of [-0.052, 0.114]) {
      dashBatch.cyl(chromeMat, 0.010, 0.011, { pos: [sx, sy, -0.085], rot: [Math.PI / 2, 0, 0] }, 6);
    }
  }
  // Grounded rounded lower binnacle skirt blending smoothly into the dash cowl
  dashBatch.box(vinylMat, 0.86, 0.068, 0.14, { pos: [0, -0.092, 0.008] }, 0.028);

  const faceWidth = 0.82;
  const faceHeight = faceWidth * 0.5; // 2:1 matches 1024x512 DynamicTexture cleanly
  const faceY = 0.034;
  const faceZ = -0.086;

  const rpmMax = Math.max(3000, Math.ceil(spec.redlineRpm / 500) * 500);
  const speedMax = spec.category === 'bus' ? 100 : 120;
  const airMax = Math.max(140, Math.ceil(spec.airTankCapacityPsi / 20) * 20);
  const coolantMinC = 40;
  const coolantMaxC = 120;
  const boostMaxBar = 2.4;

  const dials: readonly BinnacleDialSpec[] = [
    {
      id: 'speed',
      x: -0.192,
      y: 0.042,
      r: 0.084,
      max: speedMax,
      unit: 'KM/H',
      ticks: Array.from({ length: Math.floor(speedMax / 20) + 1 }, (_, i) => i * 20),
      step: 10,
      scaleLabel: 1,
    },
    {
      id: 'rpm',
      x: 0.192,
      y: 0.042,
      r: 0.084,
      max: rpmMax,
      unit: 'RPM×1000',
      ticks: Array.from({ length: Math.floor(rpmMax / 500) + 1 }, (_, i) => i * 500),
      step: 250,
      scaleLabel: 1000,
      amberStart: Math.min(2200, Math.round(spec.redlineRpm * 0.85)),
      redStart: spec.redlineRpm,
    },
    {
      id: 'air',
      x: -0.344,
      y: 0.082,
      r: 0.043,
      max: airMax,
      unit: 'AIR PSI',
      ticks: [0, Math.round(airMax * 0.5), airMax],
      step: airMax / 7,
      scaleLabel: 1,
      redLowEnd: 60,
    },
    {
      id: 'coolant',
      x: -0.344,
      y: -0.022,
      r: 0.043,
      min: coolantMinC,
      max: coolantMaxC,
      unit: 'TEMP °C',
      ticks: [40, 80, 120],
      step: 20,
      scaleLabel: 1,
      redStart: 100,
    },
    {
      id: 'fuel',
      x: 0.344,
      y: 0.082,
      r: 0.043,
      max: 100,
      unit: 'FUEL',
      ticks: [0, 50, 100],
      step: 25,
      scaleLabel: 1,
      redLowEnd: 15,
      customLabels: { 0: 'E', 50: '½', 100: 'F' },
    },
    {
      id: 'boost',
      x: 0.344,
      y: -0.022,
      r: 0.043,
      max: boostMaxBar,
      unit: 'BAR/24V',
      ticks: [0, 1.2, 2.4],
      step: 0.4,
      scaleLabel: 1,
      amberStart: 1.8,
      redStart: 2.2,
    },
  ];

  // Physical 3D brushed/chrome dial bezel rings & center needle caps
  for (const dial of dials) {
    dashBatch.torus(chromeMat, dial.r * 2 + 0.008, 0.011, {
      pos: [dial.x, dial.y, faceZ - 0.013],
      rot: [Math.PI / 2, 0, 0],
    });
    dashBatch.torus(mats.panelGapMat, dial.r * 1.96, 0.005, {
      pos: [dial.x, dial.y, faceZ - 0.007],
      rot: [Math.PI / 2, 0, 0],
    });
    dashBatch.cyl(brushedMat, 0.008, dial.r > 0.05 ? 0.018 : 0.011, {
      pos: [dial.x, dial.y, faceZ - 0.013],
      rot: [Math.PI / 2, 0, 0],
    }, 12);
  }

  // Center digital LCD bezel + upper telltale strip bezel
  const readoutY = 0.022;
  const readoutWidth = 0.168;
  const readoutHeight = 0.086;
  for (const side of [-1, 1]) {
    dashBatch.box(brushedMat, readoutWidth + 0.018, 0.008, 0.018, {
      pos: [0, readoutY + side * (readoutHeight / 2 + 0.004), faceZ - 0.013],
    }, 0.0025);
    dashBatch.box(brushedMat, 0.008, readoutHeight, 0.018, {
      pos: [side * (readoutWidth / 2 + 0.004), readoutY, faceZ - 0.013],
    }, 0.0025);
  }
  const telltaleY = 0.102;
  const telltaleW = 0.225;
  const telltaleH = 0.032;
  dashBatch.box(mats.panelGapMat, telltaleW + 0.014, telltaleH + 0.010, 0.010, {
    pos: [0, telltaleY, faceZ - 0.004],
  }, 0.003);

  dashBatch.build(parent, allMeshes);

  // High-resolution 1024x512 6-dial illuminated binnacle texture
  const dashFaceTexture = new DynamicTexture(
    `${prefix}-dash-tex`,
    { width: 1024, height: 512 },
    scene,
    true,
  );
  const ctx = dashFaceTexture.getContext() as unknown as CanvasRenderingContext2D;
  dashFaceTexture.hasAlpha = true;
  drawSixDialBinnacle(ctx, 1024, 512, faceWidth, faceY, dials);
  dashFaceTexture.update();

  const instrumentMaterial = (id: string, texture: DynamicTexture): StandardMaterial => {
    const mat = new StandardMaterial(`${prefix}-dash-${id}-mat`, scene);
    mat.emissiveTexture = texture;
    mat.emissiveColor = new Color3(0.88, 0.80, 0.66); // subtle warm-amber instrument backlight
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.disableLighting = true;
    return mat;
  };

  // Babylon StandardMaterial ALPHATEST reads alpha from diffuseTexture; ensure
  // opacityTexture is also bound so the area outside the 6 circular dials is
  // cleanly transparent, revealing the sculpted brushed-aluminum fascia plate!
  const dashFaceMat = instrumentMaterial('face', dashFaceTexture);
  dashFaceMat.diffuseTexture = dashFaceTexture;
  dashFaceMat.opacityTexture = dashFaceTexture;
  dashFaceMat.transparencyMode = StandardMaterial.MATERIAL_ALPHATEST;
  dashFaceMat.alphaCutOff = 0.45;
  const facePlane = CreatePlane(
    `${prefix}-dash-face`,
    { width: faceWidth, height: faceHeight },
    scene,
  );
  // Babylon's plane front is -Z, facing the driver looking +Z.
  facePlane.parent = parent;
  facePlane.position.set(0, faceY, faceZ);
  facePlane.material = dashFaceMat;
  allMeshes.push(facePlane);

  // Warm-amber backlit digital Gear + Speed + RPM LCD centered between Speedo & Tach
  const readoutTexture = new DynamicTexture(`${prefix}-dash-readout-tex`, {
    width: 256,
    height: 128,
  }, scene, false, Texture.BILINEAR_SAMPLINGMODE);
  const readoutMat = instrumentMaterial('readout', readoutTexture);
  const readout = CreatePlane(`${prefix}-dash-readout`, {
    width: readoutWidth,
    height: readoutHeight,
  }, scene);
  readout.parent = parent;
  readout.position.set(0, readoutY, faceZ - 0.006);
  readout.material = readoutMat;
  allMeshes.push(readout);

  const screen = readoutTexture.getContext() as unknown as CanvasRenderingContext2D;
  const lit = spec.category === 'bus' ? '#bde0d2' : '#f7ca72';
  const dim = spec.category === 'bus' ? '#82af9d' : '#b88e46';
  let lastReadoutKey = '';
  const updateReadout: DashboardGauges['updateReadout'] = (speedKmh, rpm, gear) => {
    const values = formatCabReadout(speedKmh, rpm, gear);
    const key = `${values.speed}|${values.rpm}|${values.gear}`;
    if (lastReadoutKey === key) return;
    lastReadoutKey = key;
    screen.fillStyle = spec.category === 'bus' ? '#0e1b16' : '#1e1509';
    screen.fillRect(0, 0, 256, 128);
    screen.fillStyle = dim;
    screen.fillRect(10, 10, 236, 2);
    screen.textAlign = 'right';
    screen.textBaseline = 'alphabetic';
    screen.fillStyle = lit;
    screen.font = 'bold 68px monospace';
    screen.fillText(values.speed, 147, 77, 136);
    screen.textAlign = 'center';
    screen.fillStyle = dim;
    screen.font = 'bold 16px monospace';
    screen.fillText('KM/H', 198, 37);
    screen.fillStyle = lit;
    screen.font = 'bold 33px monospace';
    screen.fillText(values.gear, 198, 75, 53);
    screen.fillStyle = dim;
    screen.fillRect(14, 87, 228, 2);
    screen.fillStyle = lit;
    screen.font = 'bold 19px monospace';
    screen.fillText(`${values.rpm} RPM`, 128, 114);
    readoutTexture.update();
  };
  updateReadout(NaN, NaN, NaN);

  // Live 8-lamp illuminated telltale warning strip (4L, DIFF, AWD, PARK, BEAM, AIR, L/R)
  const telltaleTexture = new DynamicTexture(`${prefix}-dash-telltale-tex`, {
    width: 512,
    height: 64,
  }, scene, false, Texture.BILINEAR_SAMPLINGMODE);
  const telltaleMat = instrumentMaterial('telltale', telltaleTexture);
  telltaleMat.diffuseTexture = telltaleTexture;
  telltaleMat.emissiveColor = new Color3(0.95, 0.95, 0.95);
  const telltalePlane = CreatePlane(`${prefix}-dash-telltales`, {
    width: telltaleW,
    height: telltaleH,
  }, scene);
  telltalePlane.parent = parent;
  // Sit cleanly proud in front of the dark recessed bezel (faceZ - 0.004, depth 0.010 -> front at -0.009)
  telltalePlane.position.set(0, telltaleY, faceZ - 0.020);
  telltalePlane.material = telltaleMat;
  allMeshes.push(telltalePlane);

  const telltaleCtx = telltaleTexture.getContext() as unknown as CanvasRenderingContext2D;
  let lastTelltaleKey = -1;
  const updateTelltales = (state: TelltaleState): void => {
    const key = telltaleStateKey(state);
    if (key === lastTelltaleKey) return;
    lastTelltaleKey = key;
    drawTelltaleStrip(telltaleCtx, 512, 64, state);
    telltaleTexture.update();
  };
  updateTelltales({
    lowRange: false,
    diffLock: false,
    awdEngaged: false,
    handbrake: false,
    headlights: false,
    leftSignal: false,
    rightSignal: false,
    airWarn: false,
  });

  // High-contrast orange-red illuminated needles with matte counterweight caps
  const needleMat = createEmissiveMaterial(
    scene,
    `${prefix}-needle-mat`,
    new Color3(0.96, 0.26, 0.07),
    new Color3(0.90, 0.28, 0.06),
  );

  const makeNeedle = (dial: BinnacleDialSpec): TransformNode => {
    const pivot = new TransformNode(`${prefix}-needle-${dial.id}`, scene);
    pivot.parent = parent;
    pivot.position.set(dial.x, dial.y, faceZ - 0.009);
    pivot.rotation.z = dialNeedleAngle(0, dial.max - (dial.min ?? 0));
    const len = dial.r * 0.84;
    const bar = CreateBox(`${prefix}-needle-bar-${dial.id}`, {
      width: dial.r > 0.05 ? 0.0048 : 0.0030,
      height: len,
      depth: 0.0028,
    }, scene);
    bar.parent = pivot;
    bar.position.set(0, len * 0.36, 0);
    bar.material = needleMat;
    allMeshes.push(bar);
    const hubCap = CreateCylinder(`${prefix}-needle-hub-${dial.id}`, {
      height: 0.004,
      diameter: dial.r > 0.05 ? 0.015 : 0.010,
      tessellation: 14,
    }, scene);
    hubCap.parent = pivot;
    hubCap.position.set(0, 0, -0.001);
    hubCap.rotation.x = Math.PI / 2;
    hubCap.material = mats.panelGapMat;
    allMeshes.push(hubCap);
    return pivot;
  };

  const speedNeedle = makeNeedle(dials[0]);
  const rpmNeedle = makeNeedle(dials[1]);
  const airPsiNeedle = makeNeedle(dials[2]);
  const coolantNeedle = makeNeedle(dials[3]);
  const fuelNeedle = makeNeedle(dials[4]);
  const boostNeedle = makeNeedle(dials[5]);

  const warningLampMat = createEmissiveMaterial(
    scene,
    `${prefix}-warn-lamp`,
    new Color3(0.3, 0.05, 0.05),
    new Color3(0.05, 0.0, 0.0),
  );
  const warningLampMesh = CreateBox(
    `${prefix}-warn-lamp-mesh`,
    { width: 0.024, height: 0.008, depth: 0.004 },
    scene,
  );
  warningLampMesh.parent = parent;
  warningLampMesh.position.set(0, -0.044, faceZ - 0.008);
  warningLampMesh.material = warningLampMat;
  allMeshes.push(warningLampMesh);

  let lastBacklight = -1;
  const setBacklightIntensity = (level: number): void => {
    const clamped = Math.max(0.35, Math.min(1.25, Number.isFinite(level) ? level : 0.75));
    if (Math.abs(clamped - lastBacklight) < 0.02) return;
    lastBacklight = clamped;
    // Keep warm amber dial glow crisp at night without washing out LCD digits
    const dialGlow = Math.min(0.96, clamped);
    dashFaceMat.emissiveColor = new Color3(
      0.88 * dialGlow,
      0.76 * dialGlow,
      0.56 * dialGlow,
    );
    const lcdGlow = Math.min(0.84, 0.58 + (dialGlow - 0.35) * 0.42);
    readoutMat.emissiveColor = new Color3(
      0.96 * lcdGlow,
      0.86 * lcdGlow,
      0.68 * lcdGlow,
    );
  };

  const gauges: DashboardGauges = {
    speedNeedle,
    rpmNeedle,
    airPsiNeedle,
    fuelNeedle,
    warningLampMesh,
    warningLampMat,
    speedMax,
    rpmMax,
    updateReadout,
    dashFaceTexture,
    readoutTexture,
  };

  registerExtendedDashboard(gauges, {
    coolantNeedle,
    boostNeedle,
    coolantMinC,
    coolantMaxC,
    boostMaxBar,
    telltaleTexture,
    telltaleMat,
    dashFaceMat,
    readoutMat,
    dialCount: dials.length,
    updateTelltales,
    setBacklightIntensity,
    dispose: () => {
      telltaleTexture.dispose();
    },
  });

  return gauges;
}

export function createSteeringWheelAssembly(
  scene: Scene,
  prefix: string,
  columnPivot: TransformNode,
  wheelPivot: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): void {
  const vinylMat = mats.dashVinylMat ?? mats.interiorTrimMat;
  const brushedMat = mats.brushedMetalMat ?? mats.darkSteelMat;
  const ribbedMat = mats.ribbedRubberMat ?? mats.rubberMat;
  const chromeMat = mats.chromeMat ?? mats.darkSteelMat;

  // Steering column shaft, ribbed dust bellows, sculpted shroud, ignition & dual stalks
  const columnBatch = new MeshBatch(scene, `${prefix}-steer-column`);
  columnBatch.cyl(mats.darkSteelMat, 0.48, 0.070, { pos: [0, -0.22, 0] }, 14);
  // Ribbed rubber column dust bellows where shaft enters the firewall
  for (let r = 0; r < 3; r++) {
    columnBatch.torus(ribbedMat, 0.104 - r * 0.008, 0.017, { pos: [0, -0.34 - r * 0.032, 0] });
  }
  // Compact sculpted upper column shroud + key ignition cylinder
  columnBatch.box(vinylMat, 0.128, 0.195, 0.132, { pos: [0, -0.075, 0] }, 0.036);
  columnBatch.cyl(chromeMat, 0.036, 0.026, { pos: [0.072, -0.06, -0.01], rot: [0, 0, Math.PI / 2] }, 10);
  // Left stalk: turn signal + high-beam switch paddle
  columnBatch.strut(mats.panelGapMat, new Vector3(-0.052, -0.025, 0), new Vector3(-0.20, 0.018, 0.016), 0.016, 8);
  columnBatch.cyl(vinylMat, 0.044, 0.024, { pos: [-0.205, 0.020, 0.016], rot: [0, 0, Math.PI / 2 - 0.16] }, 10);
  // Right stalk: exhaust retarder + windshield wiper paddle
  columnBatch.strut(mats.panelGapMat, new Vector3(0.052, -0.025, 0), new Vector3(0.20, 0.012, 0.016), 0.016, 8);
  columnBatch.cyl(vinylMat, 0.044, 0.024, { pos: [0.205, 0.013, 0.016], rot: [0, 0, Math.PI / 2 + 0.12] }, 10);
  columnBatch.build(columnPivot, allMeshes);

  // Heavy-duty 4-spoke ETS2/SnowRunner matte-leather steering wheel
  // Properly proportioned 0.376 m diameter with a thick 0.044 m grip rim so
  // all 6 dials remain 100% unobstructed above/inside the upper wheel arc.
  const wheelRadius = 0.188;
  const wheelBatch = new MeshBatch(scene, `${prefix}-steer-wheel`);
  const topBandMat = createPbrMaterial(scene, `${prefix}-steer-top-band`, '#c99638', 0.05, 0.62);
  topBandMat.emissiveColor = new Color3(0.14, 0.10, 0.02);
  // High-tessellation thick matte-leather rim (silky circular profile close up)
  const rimMesh = CreateTorus(
    `${prefix}-steer-rim`,
    { diameter: wheelRadius * 2, thickness: 0.044, tessellation: 44 },
    scene,
  );
  wheelBatch.add(vinylMat, rimMesh);
  // Subtle sculpted 9-and-3 thumb-grip bolsters built into the rim
  for (const side of [-1, 1]) {
    wheelBatch.capsule(vinylMat, 0.0245, 0.075, {
      pos: [side * (wheelRadius - 0.002), 0.002, 0.025],
      rot: [Math.PI / 2, 0, side * 0.12],
    }, 10);
  }
  // Flush amber-gold 12-o'clock centering stripe (local +Z aligns upward when tilted toward driver)
  wheelBatch.cyl(topBandMat, 0.024, 0.0455, {
    pos: [0, 0, wheelRadius],
    rot: [0, 0, Math.PI / 2],
  }, 16);
  // Thick sculpted padded center horn boss + recessed brushed-metal ring + crest bar
  wheelBatch.cyl(vinylMat, 0.052, 0.136, { pos: [0, 0.010, -0.006] }, 24, 0.122);
  wheelBatch.torus(brushedMat, 0.120, 0.009, { pos: [0, 0.032, -0.006] });
  wheelBatch.cyl(mats.panelGapMat, 0.014, 0.068, { pos: [0, 0.036, -0.006] }, 20);
  wheelBatch.cyl(brushedMat, 0.010, 0.056, { pos: [0, 0.040, -0.006] }, 20);
  wheelBatch.box(chromeMat, 0.038, 0.007, 0.008, { pos: [0, 0.046, 0.000] }, 0.002);
  wheelBatch.box(chromeMat, 0.024, 0.007, 0.008, { pos: [0, 0.046, -0.013] }, 0.002);

  // 4 sculpted heavy-duty spokes (left, right, lower-left, lower-right)
  // Upper-center stays completely wide open for unobstructed binnacle sightlines!
  const spokeAngles = [0.05, Math.PI - 0.05, -Math.PI * 0.34, -Math.PI * 0.66];
  for (const a of spokeAngles) {
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const isUpperSpoke = Math.abs(sinA) < 0.25;
    // Matte leather inner spoke wrap + sleek brushed aluminum outer trim plate
    wheelBatch.box(vinylMat, isUpperSpoke ? 0.044 : 0.038, 0.024, 0.156, {
      pos: [cosA * 0.106, -0.002, sinA * 0.106],
      rot: [0, -a + Math.PI / 2, 0],
    }, 0.010);
    wheelBatch.box(brushedMat, isUpperSpoke ? 0.032 : 0.026, 0.009, 0.105, {
      pos: [cosA * 0.114, 0.010, sinA * 0.114],
      rot: [0, -a + Math.PI / 2, 0],
    }, 0.004);
    // Subtle recessed chrome hex fastener near rim junction
    wheelBatch.cyl(chromeMat, 0.012, 0.009, {
      pos: [cosA * 0.148, 0.013, sinA * 0.148],
    }, 8);
  }
  wheelBatch.build(wheelPivot, allMeshes);
}

export function createDriverSeatAssembly(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): void {
  const batch = new MeshBatch(scene, `${prefix}-driver-seat`);
  // Air-suspension pedestal: rails, scissor base, rubber bellows
  for (const rx of [-0.16, 0.16]) {
    batch.box(mats.darkSteelMat, 0.05, 0.035, 0.44, { pos: [rx, 0.02, 0] }, 0.01);
  }
  batch.box(mats.darkSteelMat, 0.36, 0.05, 0.38, { pos: [0, 0.07, 0] }, 0.015);
  for (let bIdx = 0; bIdx < 3; bIdx++) {
    batch.box(mats.rubberMat, 0.3 - bIdx * 0.02, 0.045, 0.32 - bIdx * 0.02, {
      pos: [0, 0.12 + bIdx * 0.05, 0],
    }, 0.02);
  }
  // Cushion with side bolsters and waterfall front edge
  batch.box(mats.seatFabricMat, 0.5, 0.13, 0.5, { pos: [0, 0.3, 0.02] }, 0.055);
  for (const bx of [-0.24, 0.24]) {
    batch.capsule(mats.seatFabricMat, 0.055, 0.34, {
      pos: [bx, 0.36, 0.02],
      rot: [Math.PI / 2, 0, 0],
    });
  }
  batch.capsule(mats.seatFabricMat, 0.06, 0.36, {
    pos: [0, 0.31, 0.27],
    rot: [0, 0, Math.PI / 2],
  });
  // Backrest: shell, cushion, bolsters, lumbar pad, headrest on stalks
  batch.box(mats.interiorTrimMat, 0.48, 0.66, 0.05, {
    pos: [0, 0.66, -0.27],
    rot: [-0.14, 0, 0],
  }, 0.02);
  batch.box(mats.seatFabricMat, 0.46, 0.64, 0.11, {
    pos: [0, 0.66, -0.21],
    rot: [-0.14, 0, 0],
  }, 0.05);
  for (const bx of [-0.23, 0.23]) {
    batch.capsule(mats.seatFabricMat, 0.05, 0.44, {
      pos: [bx, 0.68, -0.18],
      rot: [-0.14, 0, 0],
    });
  }
  batch.box(mats.seatFabricMat, 0.3, 0.16, 0.06, {
    pos: [0, 0.5, -0.14],
    rot: [-0.14, 0, 0],
  }, 0.03);
  for (const hx of [-0.08, 0.08]) {
    batch.cyl(mats.chromeMat, 0.14, 0.02, { pos: [hx, 1.02, -0.3], rot: [-0.14, 0, 0] }, 8);
  }
  batch.box(mats.seatFabricMat, 0.26, 0.19, 0.09, {
    pos: [0, 1.13, -0.32],
    rot: [-0.14, 0, 0],
  }, 0.04);
  // Armrest + seatbelt buckle stalk
  batch.box(mats.interiorTrimMat, 0.07, 0.045, 0.34, { pos: [0.31, 0.56, -0.02] }, 0.02);
  batch.strut(mats.darkSteelMat, new Vector3(0.31, 0.54, -0.16), new Vector3(0.27, 0.36, -0.2), 0.03, 8);
  batch.box(mats.brakeMat, 0.045, 0.07, 0.03, { pos: [-0.29, 0.42, 0.08], rot: [0, 0, 0.3] }, 0.01);
  batch.build(parent, allMeshes);
}

/** Visible seated driver (original procedural). Head/torso are separate
 * occluder meshes: hidden in driver-seat view (camera sits at the eye
 * point, so a rendered head would fill the screen — the pre-fix bug).
 * Arms hang from shoulder pivots and follow steering input. */
export interface DriverCharacterRig {
  occluderMeshes: Mesh[];
  armPivots: TransformNode[];
}
export function createSeatedDriverCharacter(
  scene: Scene, prefix: string, parent: TransformNode,
  mats: SharedVehicleMaterials, allMeshes: Mesh[],
  shirtHex = '#7a3b1e', capHex = '#274b73',
): DriverCharacterRig {
  const shirt = createPbrMaterial(scene, `${prefix}-driver-shirt`, shirtHex, 0, 0.92);
  const skin = createPbrMaterial(scene, `${prefix}-driver-skin`, '#a06a42', 0, 0.62);
  const hair = createPbrMaterial(scene, `${prefix}-driver-hair`, '#191410', 0, 0.85);
  const cap = createPbrMaterial(scene, `${prefix}-driver-cap`, capHex, 0, 0.9);
  const trouser = createPbrMaterial(scene, `${prefix}-driver-trouser`, '#2e343c', 0, 0.92);
  // Torso + legs (occluder in cab view)
  const body = new MeshBatch(scene, `${prefix}-driver-body`);
  body.capsule(shirt, 0.16, 0.32, { pos: [0, 0.58, -0.02], scale: [1.18, 1, 0.8], rot: [0.08,0,0] }, 12);
  body.torus(cap, 0.13, 0.045, { pos: [0, 0.8, 0.0], rot: [0.3,0,0] });
  for (const side of [-1,1]) {
    body.capsule(trouser, 0.07, 0.3, { pos: [side*0.1, 0.34, 0.2], rot: [Math.PI/2-0.12,0,0] }, 8);
    body.capsule(trouser, 0.055, 0.28, { pos: [side*0.1, 0.16, 0.38], rot: [0.15,0,0] }, 8);
    body.box(mats.rubberMat, 0.09, 0.05, 0.22, { pos: [side*0.1, 0.03, 0.46] }, 0.02);
  }
  const occluderMeshes = body.build(parent, allMeshes);
  // Head + cap (occluder in cab view)
  const head = new MeshBatch(scene, `${prefix}-driver-head`);
  head.sphere(skin, 0.115, { pos: [0, 0.98, 0.02], scale: [0.92,1.08,0.98] }, 14);
  head.sphere(hair, 0.12, { pos: [0, 1.01, -0.015], scale: [0.95,0.9,1.0] }, 14);
  head.cyl(cap, 0.055, 0.125, { pos: [0, 1.07, 0.01] }, 14);
  head.box(cap, 0.16, 0.02, 0.12, { pos: [0, 1.045, 0.14] }, 0.01);
  occluderMeshes.push(...head.build(parent, allMeshes));
  // Arms on shoulder pivots, hands at the wheel rim (9-and-3)
  const armPivots: TransformNode[] = [];
  for (const side of [-1,1]) {
    const pivot = new TransformNode(`${prefix}-driver-arm-${side}`, scene);
    pivot.parent = parent;
    pivot.position.set(side * 0.2, 0.7, 0.02);
    const arm = new MeshBatch(scene, `${prefix}-driver-arm-mesh-${side}`);
    arm.capsule(shirt, 0.05, 0.24, { pos: [side*0.01, -0.09, 0.09], rot: [0.75,0,side*0.18] }, 8);
    arm.capsule(skin, 0.04, 0.22, { pos: [-side*0.025, -0.13, 0.3], rot: [1.2,0,side*0.1] }, 8);
    // Gloves/hands at the 9-and-3 rim (dark worn leather driving gloves)
    arm.capsule(mats.dashVinylMat ?? mats.rubberMat, 0.046, 0.06, { pos: [-side*0.032, -0.10, 0.41], rot: [1.18,0,side*0.1] }, 8);
    arm.sphere(mats.dashVinylMat ?? mats.rubberMat, 0.056, { pos: [-side*0.035, -0.09, 0.44], scale: [0.88,1.18,0.74] }, 8);
    arm.build(pivot, allMeshes);
    armPivots.push(pivot);
  }
  return { occluderMeshes, armPivots };
}

/** SnowRunner-grade heavy cab interior: sculpted leather dash cowl & binnacle
 * hood, brushed metal centre switch console with backlit rockers, yellow/red
 * air-brake push-pull valves, floor-mounted animated gearstick & handbrake,
 * passenger grab bar, A-pillar grab handles, twin sun visors, and overhead
 * console with CB radio + hanging coiled mic cord. */
export interface CabInteriorRig {
  gearShifterPivot: TransformNode;
  handbrakePivot: TransformNode;
  shifterHandleMesh: Mesh | null;
  /** Cab-shell-mounted interior meshes (overhead console, sun visors, CB cord, A-pillar grab handles, wide side switch pods). */
  shellOnlyMeshes: Mesh[];
}

export interface CabInteriorOptions {
  /** Place A-pillar grab handles at a custom width/depth, or disable if the vehicle lacks matching A-pillars (e.g. wide-windshield coach). */
  showGrabHandles?: boolean;
  grabHandleX?: number;
  grabHandleZ?: number;
}

export function createCabInteriorDetail(
  scene: Scene, prefix: string, parent: TransformNode,
  mats: SharedVehicleMaterials, allMeshes: Mesh[],
  options: CabInteriorOptions = {},
): CabInteriorRig {
  const showGrabHandles = options.showGrabHandles ?? true;
  const grabX = options.grabHandleX ?? 1.04;
  const grabZ = options.grabHandleZ ?? 0.08;
  const vinylMat = mats.dashVinylMat ?? mats.interiorTrimMat;
  const brushedMat = mats.brushedMetalMat ?? mats.darkSteelMat;
  const ribbedMat = mats.ribbedRubberMat ?? mats.rubberMat;
  const chromeMat = mats.chromeMat ?? mats.darkSteelMat;
  const yellowAirMat = createPbrMaterial(scene, `${prefix}-air-valve-yellow`, '#d9a422', 0.05, 0.42);
  const redAirMat = createPbrMaterial(scene, `${prefix}-air-valve-red`, '#b82a22', 0.05, 0.42);

  const b = new MeshBatch(scene, `${prefix}-cab-interior`);
  // Full-width sculpted wraparound dark-charcoal grained leather dashboard cowl
  // Positioned cleanly behind the recessed 6-dial binnacle so zero dials clip.
  b.box(vinylMat, 2.08, 0.072, 0.28, { pos: [0, 0.085, 0.08], rot: [0.06, 0, 0] }, 0.032);
  // Gently curved outer wing bolsters wrapping smoothly toward the A-pillars
  for (const side of [-1, 1]) {
    b.box(vinylMat, 0.30, 0.145, 0.24, {
      pos: [side * 0.90, 0.015, 0.02],
      rot: [0.06, side * -0.18, 0],
    }, 0.038);
  }
  // Sculpted lower dash knee-bolster fascia sitting cleanly below the binnacle
  b.box(vinylMat, 2.06, 0.24, 0.14, { pos: [0, -0.145, -0.01] }, 0.032);
  // Subtle recessed defroster slit strip along the windshield base
  for (let d = -0.80; d <= 0.80; d += 0.265) {
    b.box(mats.panelGapMat, 0.19, 0.010, 0.036, { pos: [d, 0.120, 0.135], rot: [0.06, 0, 0] }, 0.004);
  }
  // Subtle brushed aluminum trim molding spanning the lower dash rail (clear of console)
  for (const side of [-1, 1]) {
    b.box(brushedMat, 0.72, 0.016, 0.020, { pos: [side * 0.62, -0.036, -0.082] }, 0.005);
  }
  // Ribbed rubber floor mat ridge at base of center tunnel
  b.box(ribbedMat, 0.48, 0.032, 0.60, { pos: [0, -0.52, -0.26] }, 0.012);

  // Side recessed air vents, sculpted glovebox, brushed latch & passenger steel grab bar
  for (const side of [-1, 1]) {
    b.box(mats.panelGapMat, 0.17, 0.085, 0.020, {
      pos: [side * 0.88, 0.012, -0.095],
      rot: [0.04, side * -0.16, 0],
    }, 0.006);
    for (let s = 0; s < 3; s++) {
      b.box(mats.darkSteelMat, 0.148, 0.011, 0.016, {
        pos: [side * 0.88, 0.034 - s * 0.022, -0.105],
        rot: [0.04, side * -0.16, 0],
      }, 0.003);
    }
  }
  b.box(vinylMat, 0.50, 0.24, 0.04, { pos: [-0.62, -0.145, -0.105] }, 0.024);
  b.box(brushedMat, 0.14, 0.020, 0.020, { pos: [-0.62, -0.055, -0.130] }, 0.006);
  b.tube(mats.darkSteelMat, [
    new Vector3(0.42, 0.01, -0.10), new Vector3(0.60, 0.045, -0.155), new Vector3(0.78, 0.01, -0.10),
  ], 0.016, undefined, 8);

  // Build core wraparound cowl first
  b.build(parent, allMeshes);

  // Sleek compact RECESSED center infotainment/GPS + climate + switch console.
  // Parented to its own tilted TransformNode so EVERY screen, vent, rocker switch,
  // round air-brake knob & HVAC dial sits mathematically flush (zero floating/clipping!)
  // Narrow width (0.34 m) stays completely clear of the steering wheel rim in BOTH LHD & RHD.
  const consoleNode = new TransformNode(`${prefix}-center-console`, scene);
  consoleNode.parent = parent;
  consoleNode.position.set(0, -0.065, -0.125);
  consoleNode.rotation.x = 0.16;
  const cb = new MeshBatch(scene, `${prefix}-console-face`);
  // Main matte-leather center console surround tapering neatly into the cowl
  cb.box(vinylMat, 0.355, 0.415, 0.092, { pos: [0, 0, 0.014] }, 0.022);
  // Dark recessed center fascia insert + subtle brushed aluminum frame lip
  cb.box(brushedMat, 0.312, 0.372, 0.016, { pos: [0, 0, -0.028] }, 0.008);
  cb.box(mats.panelGapMat, 0.292, 0.352, 0.014, { pos: [0, 0, -0.036] }, 0.006);

  // Flush recessed bezel surrounding the compact GPS/Infotainment screen (top bay)
  cb.box(mats.darkSteelMat, 0.264, 0.122, 0.010, { pos: [0, 0.104, -0.041] }, 0.004);
  // Compact twin louvered vents directly below the screen
  for (const vx of [-0.072, 0.072]) {
    cb.box(mats.darkSteelMat, 0.118, 0.048, 0.012, { pos: [vx, 0.010, -0.042] }, 0.004);
    for (let s = 0; s < 3; s++) {
      cb.box(mats.panelGapMat, 0.106, 0.008, 0.010, { pos: [vx, 0.024 - s * 0.014, -0.048] }, 0.002);
    }
  }
  // Flush matte rocker switch bank (6 dark matte switches with crisp thin LED slits)
  const rockerLeds = [
    mats.markerMat, mats.leftSignalMat, mats.markerMat,
    mats.rightSignalMat, mats.markerMat, mats.brakeMat,
  ];
  rockerLeds.forEach((ledMat, i) => {
    const sx = -0.105 + i * 0.042;
    cb.box(mats.panelGapMat, 0.034, 0.042, 0.008, { pos: [sx, -0.048, -0.043] }, 0.0025);
    cb.box(vinylMat, 0.026, 0.034, 0.010, { pos: [sx, -0.048, -0.047], rot: [-0.06, 0, 0] }, 0.0025);
    cb.box(ledMat, 0.014, 0.0045, 0.004, { pos: [sx, -0.037, -0.052] }, 0.001);
  });
  // Compact recessed ROUND yellow (parking) & red (trailer) air-brake push-pull knobs
  // Seated flush inside recessed brushed collars (no chunky floating diamond blocks!)
  for (const [kx, kMat] of [[-0.072, yellowAirMat], [0.072, redAirMat]] as const) {
    cb.cyl(brushedMat, 0.012, 0.052, { pos: [kx, -0.105, -0.043], rot: [Math.PI / 2, 0, 0] }, 18);
    cb.cyl(mats.panelGapMat, 0.012, 0.042, { pos: [kx, -0.105, -0.046], rot: [Math.PI / 2, 0, 0] }, 18);
    cb.cyl(chromeMat, 0.014, 0.014, { pos: [kx, -0.105, -0.051], rot: [Math.PI / 2, 0, 0] }, 12);
    cb.cyl(kMat, 0.018, 0.034, { pos: [kx, -0.105, -0.058], rot: [Math.PI / 2, 0, 0] }, 18);
    cb.cyl(mats.panelGapMat, 0.004, 0.018, { pos: [kx, -0.105, -0.067], rot: [Math.PI / 2, 0, 0] }, 14);
  }
  // 3 sleek flush rotary HVAC dials along the lower edge
  for (const hx of [-0.088, 0, 0.088]) {
    cb.cyl(brushedMat, 0.012, 0.038, { pos: [hx, -0.152, -0.043], rot: [Math.PI / 2, 0, 0] }, 16);
    cb.cyl(vinylMat, 0.016, 0.030, { pos: [hx, -0.152, -0.050], rot: [Math.PI / 2, 0, 0] }, 16);
    cb.box(chromeMat, 0.004, 0.012, 0.005, { pos: [hx, -0.145, -0.059] }, 0.001);
  }
  cb.build(consoleNode, allMeshes);

  // Flush recessed compact GPS/Nav + Radio display cleanly mounted inside the center console bay
  const radioPlate = createTextPlate(
    scene,
    prefix,
    'cab-radio-screen',
    0.244,
    0.106,
    (ctx, w, h) => {
      // Dark non-glare OLED nav screen background
      ctx.fillStyle = '#0c1218';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#2c3a46';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      // Subtle topographic grid lines on left map panel
      const mapW = Math.round(w * 0.62);
      ctx.fillStyle = '#111b22';
      ctx.fillRect(8, 8, mapW - 10, h - 16);
      ctx.strokeStyle = '#1f313b';
      ctx.lineWidth = 2;
      for (let gx = 40; gx < mapW; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 8);
        ctx.lineTo(gx, h - 8);
        ctx.stroke();
      }
      for (let gy = 36; gy < h - 8; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(8, gy);
        ctx.lineTo(mapW - 2, gy);
        ctx.stroke();
      }
      // Winding mountain pass route line (amber GPS active path)
      ctx.strokeStyle = '#eab349';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(26, h - 22);
      ctx.lineTo(mapW * 0.28, h * 0.62);
      ctx.lineTo(mapW * 0.48, h * 0.48);
      ctx.lineTo(mapW * 0.68, h * 0.30);
      ctx.lineTo(mapW * 0.86, 28);
      ctx.stroke();
      // Right-hand compact radio & elevation telemetry panel
      const rx = mapW + 12;
      ctx.fillStyle = '#f2c15c';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('NAV · GPS', rx, h * 0.26);
      ctx.fillStyle = '#9ec0d4';
      ctx.font = 'bold 22px monospace';
      ctx.fillText('CB 19', rx, h * 0.54);
      ctx.fillStyle = '#73c7a4';
      ctx.font = 'bold 18px monospace';
      ctx.fillText('27.185 MHz', rx, h * 0.78);
    },
    true,
  );
  radioPlate.parent = consoleNode;
  radioPlate.position.set(0, 0.104, -0.047);
  radioPlate.rotation.set(0, 0, 0);
  allMeshes.push(radioPlate);

  const shellBatch = new MeshBatch(scene, `${prefix}-cab-shell-detail`);
  // Driver-side auxiliary toggle switch pods flanking both LHD and RHD positions
  for (const side of [-1, 1]) {
    shellBatch.box(brushedMat, 0.16, 0.11, 0.032, { pos: [side * 0.90, 0.04, -0.075], rot: [0.08, side * -0.18, 0] }, 0.01);
    for (let t = 0; t < 3; t++) {
      shellBatch.cyl(chromeMat, 0.024, 0.011, {
        pos: [side * 0.90 + (t - 1) * 0.044, 0.04, -0.098],
        rot: [Math.PI / 2 - 0.30, 0, 0],
      }, 8);
      shellBatch.box(t === 0 ? mats.brakeMat : mats.markerMat, 0.022, 0.012, 0.008, {
        pos: [side * 0.90 + (t - 1) * 0.044, 0.072, -0.092],
      }, 0.002);
    }
  }

  // Twin bolted A-pillar vertical entry grab handles (positioned flush on real A-pillars)
  if (showGrabHandles) {
    for (const side of [-1, 1]) {
      shellBatch.tube(mats.darkSteelMat, [
        new Vector3(side * grabX, 0.22, grabZ + 0.02),
        new Vector3(side * (grabX - 0.028), 0.42, grabZ - 0.025),
        new Vector3(side * (grabX - 0.01), 0.62, grabZ - 0.01),
      ], 0.016, undefined, 8);
      shellBatch.cyl(brushedMat, 0.022, 0.040, { pos: [side * (grabX + 0.01), 0.22, grabZ + 0.02], rot: [0, 0, Math.PI / 2] }, 8);
      shellBatch.cyl(brushedMat, 0.022, 0.040, { pos: [side * grabX, 0.62, grabZ - 0.01], rot: [0, 0, Math.PI / 2] }, 8);
    }
  }

  // Twin tinted sun visors + compact overhead console with CB radio unit & dome light
  for (const side of [-1, 1]) {
    shellBatch.box(mats.headlinerMat, 0.68, 0.024, 0.16, { pos: [side * 0.52, 0.86, 0.14], rot: [0.30, 0, 0] }, 0.01);
  }
  shellBatch.box(vinylMat, 0.62, 0.078, 0.28, { pos: [0, 0.92, -0.04] }, 0.022);
  shellBatch.box(mats.panelGapMat, 0.26, 0.050, 0.11, { pos: [-0.08, 0.875, -0.07] }, 0.01);
  shellBatch.box(mats.markerMat, 0.060, 0.018, 0.010, { pos: [-0.14, 0.875, -0.126] }, 0.003);
  shellBatch.tube(ribbedMat, [
    new Vector3(-0.02, 0.85, -0.11),
    new Vector3(0.01, 0.78, -0.125),
    new Vector3(-0.01, 0.72, -0.115),
    new Vector3(0.04, 0.75, -0.115),
    new Vector3(0.075, 0.83, -0.09),
  ], 0.006, undefined, 6);
  shellBatch.box(vinylMat, 0.040, 0.064, 0.028, { pos: [0.08, 0.83, -0.098] }, 0.008);
  shellBatch.box(mats.headlightMat, 0.16, 0.018, 0.09, { pos: [0.16, 0.88, -0.04] }, 0.006);
  const shellOnlyMeshes = shellBatch.build(parent, allMeshes);

  // Subtle warm cab interior fill light so leather dash grain, steering wheel
  // spokes, yellow/red air knobs & switch bezels read clearly day and night.
  const cabLight = new PointLight(`${prefix}-cab-fill`, new Vector3(0, 0.40, -0.26), scene);
  cabLight.parent = parent;
  cabLight.range = 2.6;
  cabLight.intensity = 0.58;
  cabLight.diffuse = new Color3(0.95, 0.90, 0.82);
  cabLight.specular = new Color3(0.85, 0.82, 0.76);

  // Animated floor-mounted heavy truck gearstick (moves with telemetry.gear)
  const gearShifterPivot = new TransformNode(`${prefix}-gear-shifter-piv`, scene);
  gearShifterPivot.parent = parent;
  gearShifterPivot.position.set(0.04, -0.50, -0.26);
  const shifterBatch = new MeshBatch(scene, `${prefix}-gear-shifter`);
  // Pleated rubber shift boot bellows
  for (let r = 0; r < 3; r++) {
    shifterBatch.torus(ribbedMat, 0.12 - r * 0.026, 0.022, { pos: [0, 0.02 + r * 0.03, 0] });
  }
  // Angled heavy steel shift lever + chrome collar + range splitter toggle + ergonomic knob
  shifterBatch.strut(chromeMat, new Vector3(0, 0.06, 0), new Vector3(0, 0.44, -0.06), 0.024, 10);
  shifterBatch.sphere(vinylMat, 0.068, { pos: [0, 0.47, -0.065], scale: [0.95, 1.25, 1.05] }, 12);
  shifterBatch.box(mats.brakeMat, 0.024, 0.026, 0.024, { pos: [0, 0.485, -0.085] }, 0.005);
  const shifterMeshes = shifterBatch.build(gearShifterPivot, allMeshes);

  // Secondary mechanical park/trailer handbrake lever beside the shifter
  const handbrakePivot = new TransformNode(`${prefix}-handbrake-piv`, scene);
  handbrakePivot.parent = parent;
  handbrakePivot.position.set(0.18, -0.48, -0.28);
  const hbBatch = new MeshBatch(scene, `${prefix}-handbrake`);
  hbBatch.box(ribbedMat, 0.055, 0.06, 0.14, { pos: [0, 0.02, 0] }, 0.015);
  hbBatch.strut(mats.darkSteelMat, new Vector3(0, 0.04, 0), new Vector3(0, 0.26, -0.16), 0.022, 8);
  hbBatch.cyl(mats.brakeMat, 0.075, 0.034, { pos: [0, 0.275, -0.17], rot: [Math.PI / 2 - 0.5, 0, 0] }, 10);
  hbBatch.build(handbrakePivot, allMeshes);

  return {
    gearShifterPivot,
    handbrakePivot,
    shifterHandleMesh: shifterMeshes[0] ?? null,
    shellOnlyMeshes,
  };
}

export function createMirrorUnit(
  scene: Scene,
  prefix: string,
  id: 'left' | 'right' | 'interior',
  parent: TransformNode,
  pos: Vector3,
  yawRad: number,
  width: number,
  height: number,
  withBracket: boolean,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): MirrorUnit {
  const pivot = new TransformNode(`${prefix}-mirror-piv-${id}`, scene);
  pivot.parent = parent;
  pivot.position.copyFrom(pos);
  pivot.rotation.y = yawRad;

  const housingBatch = new MeshBatch(scene, `${prefix}-mirror-${id}`);
  if (withBracket) {
    const sideSign = id === 'left' ? 1 : -1;
    // Slim outer A-pillar tubular mirror arms keeping driver side-window
    // and cliff-edge sightline unobstructed.
    housingBatch.strut(
      mats.darkSteelMat,
      new Vector3(sideSign * 0.17, 0.12, -0.05),
      new Vector3(0, height * 0.34, 0.01),
      0.016,
      8,
    );
    housingBatch.strut(
      mats.darkSteelMat,
      new Vector3(sideSign * 0.17, -0.12, -0.05),
      new Vector3(0, -height * 0.34, 0.01),
      0.016,
      8,
    );
    housingBatch.box(mats.panelGapMat, 0.036, 0.18, 0.05, {
      pos: [sideSign * 0.175, 0.0, -0.05],
    }, 0.01);
    housingBatch.box(mats.darkSteelMat, width * 0.92, 0.12, 0.05, {
      pos: [0, -height / 2 - 0.068, 0],
    }, 0.02);
    housingBatch.disc(mats.reflectorMat, 0.052, {
      pos: [0, -height / 2 - 0.068, -0.028],
      rot: [0, Math.PI, 0],
    }, 16);
    // Indicator repeater on the housing back
    housingBatch.box(id === 'left' ? mats.leftSignalMat : mats.rightSignalMat, 0.035, 0.16, 0.02, {
      pos: [-sideSign * (width / 2 + 0.005), 0, 0.02],
    }, 0.008);
  } else {
    housingBatch.strut(mats.panelGapMat, new Vector3(0, 0.16, 0.05), new Vector3(0, 0.03, 0), 0.025, 8);
  }
  housingBatch.box(mats.darkSteelMat, width + 0.035, height + 0.035, 0.055, undefined, 0.025);
  housingBatch.box(mats.panelGapMat, width + 0.012, height + 0.012, 0.02, {
    pos: [0, 0, -0.022],
  }, 0.01);
  housingBatch.build(pivot, allMeshes);

  // Fallback when RTT mirrors are off: near-mirror metal goes black without an
  // environment texture, so keep albedo bright enough to read as glass.
  const reflectiveMaterial = createPbrMaterial(
    scene,
    `${prefix}-mirror-glass-${id}`,
    '#c9d4e0',
    0.9,
    0.08,
  );
  reflectiveMaterial.specularIntensity = 1.15;
  reflectiveMaterial.backFaceCulling = false;

  const rttMaterial = new StandardMaterial(`${prefix}-mirror-rtt-mat-${id}`, scene);
  rttMaterial.disableLighting = true;
  rttMaterial.emissiveColor = new Color3(1, 1, 1);
  rttMaterial.backFaceCulling = false;

  const mirrorPane = CreatePlane(
    `${prefix}-mirror-pane-${id}`,
    { width, height },
    scene,
  );
  mirrorPane.parent = pivot;
  mirrorPane.position.set(0, 0, -0.024);
  // Mirror faces rearward (-Z) toward driver; uScale=-1 flips reflection horizontally
  mirrorPane.rotation.y = Math.PI;
  mirrorPane.scaling.x = -1;
  mirrorPane.material = reflectiveMaterial;
  allMeshes.push(mirrorPane);

  const cameraAnchor = new TransformNode(`${prefix}-mirror-cam-${id}`, scene);
  cameraAnchor.parent = pivot;
  cameraAnchor.position.set(0, 0, -0.05);

  const lookTarget = new TransformNode(`${prefix}-mirror-target-${id}`, scene);
  lookTarget.parent = pivot;
  lookTarget.position.set(id === 'left' ? -0.65 : id === 'right' ? 0.65 : 0, -0.22, -14);

  return {
    id,
    mesh: mirrorPane,
    cameraAnchor,
    lookTarget,
    renderTarget: null,
    reflectiveMaterial,
    rttMaterial,
    currentWidth: 0,
    currentHeight: 0,
  };
}

export function createWindshieldCrackOverlay(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  width: number,
  height: number,
  pos: Vector3,
  tiltX: number,
  allMeshes: Mesh[],
): WindshieldCrackOverlay {
  const tex = new DynamicTexture(
    `${prefix}-crack-tex`,
    { width: 512, height: 256 },
    scene,
    true,
  );
  tex.hasAlpha = true;
  const ctx = tex.getContext();
  if (ctx) ctx.clearRect(0, 0, 512, 256);
  tex.update();

  const mat = new StandardMaterial(`${prefix}-crack-mat`, scene);
  mat.diffuseTexture = tex;
  mat.opacityTexture = tex;
  mat.emissiveColor = new Color3(0.85, 0.9, 0.95);
  mat.disableLighting = true;
  mat.backFaceCulling = false;

  const plane = CreatePlane(`${prefix}-windshield-crack`, { width, height }, scene);
  plane.parent = parent;
  plane.position.copyFrom(pos);
  plane.rotation.x = tiltX;
  plane.material = mat;
  plane.isPickable = false;
  allMeshes.push(plane);

  return {
    mesh: plane,
    texture: tex,
    material: mat,
    lastCrackLevel: 0,
  };
}

/**
 * Small canvas-texture sign plate (registration plate, destination board).
 * Original fictional text only. Visual-only mesh: caller positions it flush
 * on an existing panel; it must not extend the vehicle envelope.
 */
export function createTextPlate(
  scene: Scene,
  prefix: string,
  id: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  selfLit = false,
): Mesh {
  const texW = 512;
  const texH = Math.max(64, Math.round((512 * height) / width));
  const tex = new DynamicTexture(`${prefix}-${id}-tex`, { width: texW, height: texH }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
  if (ctx) draw(ctx, texW, texH);
  tex.update(true);
  tex.anisotropicFilteringLevel = 8;

  const mat = new StandardMaterial(`${prefix}-${id}-mat`, scene);
  mat.diffuseTexture = tex;
  mat.emissiveTexture = tex;
  mat.emissiveColor = selfLit ? new Color3(1, 1, 1) : new Color3(0.42, 0.42, 0.42);
  mat.specularColor = new Color3(0.12, 0.12, 0.12);
  mat.disableLighting = selfLit;

  const plate = CreatePlane(`${prefix}-${id}`, { width, height }, scene);
  plate.material = mat;
  plate.isPickable = false;
  return plate;
}

const headlightBeamCones = new WeakMap<SpotLight, { mesh: Mesh; mat: StandardMaterial }>();

function createSoftHeadlightBeamTexture(scene: Scene, name: string): DynamicTexture | null {
  try {
    const tex = new DynamicTexture(`${name}-beam-grad`, { width: 64, height: 256 }, scene, false);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
    if (!ctx) {
      tex.dispose();
      return null;
    }
    ctx.clearRect(0, 0, 64, 256);
    const grad = ctx.createLinearGradient(0, 256, 0, 0);
    grad.addColorStop(0.0, 'rgba(255, 244, 210, 0.0)');
    grad.addColorStop(0.08, 'rgba(255, 242, 200, 0.55)');
    grad.addColorStop(0.35, 'rgba(255, 236, 185, 0.22)');
    grad.addColorStop(0.75, 'rgba(255, 228, 170, 0.06)');
    grad.addColorStop(1.0, 'rgba(255, 224, 160, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
    tex.hasAlpha = true;
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    tex.update(false);
    return tex;
  } catch {
    return null;
  }
}

export function setHeadlightBeamVisibility(spot: SpotLight, intensityNorm: number): void {
  const beam = headlightBeamCones.get(spot);
  if (!beam) return;
  const active = intensityNorm > 0.02;
  beam.mesh.isVisible = active;
  if (active) {
    beam.mat.alpha = Math.min(0.16, 0.14 * intensityNorm);
  }
}

export function createHeadlightSpotlight(
  scene: Scene,
  name: string,
  parent: TransformNode,
  localPos: Vector3,
): SpotLight {
  const spot = new SpotLight(
    name,
    localPos,
    new Vector3(0, -0.14, 1).normalize(),
    Math.PI * 0.48,
    0.85,
    scene,
  );
  spot.parent = parent;
  spot.falloffType = Light.FALLOFF_STANDARD;
  spot.innerAngle = Math.PI * 0.26;
  spot.range = 140;
  spot.intensity = 0;
  spot.diffuse = new Color3(1.0, 0.95, 0.84);
  spot.specular = new Color3(1.0, 0.95, 0.86);

  // Feathered additive light-scatter cone using a smooth axial fade texture
  // (zero hard cap edges, subtle glow near lens fading smoothly into distance).
  const beamLen = 18;
  const cone = CreateCylinder(
    `${name}-beam-cone`,
    { height: beamLen, diameterTop: 5.2, diameterBottom: 0.28, tessellation: 14, cap: Mesh.NO_CAP },
    scene,
  );
  const coneMat = new StandardMaterial(`${name}-beam-mat`, scene);
  const gradTex = createSoftHeadlightBeamTexture(scene, name);
  coneMat.emissiveColor = new Color3(1.0, 0.92, 0.72);
  coneMat.diffuseColor = new Color3(0, 0, 0);
  coneMat.specularColor = new Color3(0, 0, 0);
  if (gradTex) {
    coneMat.emissiveTexture = gradTex;
    coneMat.opacityTexture = gradTex;
  }
  coneMat.disableLighting = true;
  coneMat.disableDepthWrite = true;
  coneMat.backFaceCulling = false;
  coneMat.alpha = gradTex ? 0.14 : 0.05;
  coneMat.alphaMode = Engine.ALPHA_ADD;
  cone.material = coneMat;
  cone.parent = spot;
  cone.position.set(0, -0.14 * (beamLen * 0.5), beamLen * 0.5 + 0.16);
  cone.rotation.x = Math.PI / 2 + 0.14;
  cone.isPickable = false;
  cone.isVisible = false;
  headlightBeamCones.set(spot, { mesh: cone, mat: coneMat });

  return spot;
}
