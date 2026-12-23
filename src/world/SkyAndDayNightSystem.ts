import { Constants } from '@babylonjs/core/Engines/constants';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import {
  GRAPHICS_PRESET_PROFILES,
  shadowFilteringQualityValue,
  type GraphicsPresetProfile,
} from '../engine/index.ts';
import type { GraphicsPreset, LevelSkyParams, WeatherId } from '../schemas/index.ts';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const SKY_VERTEX_SHADER = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vLocalDir;

void main(void) {
  vLocalDir = normalize(position);
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = `
precision highp float;
uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundColor;
uniform vec3 uSunColor;
uniform float uOvercast;
uniform float uStarVisibility;
uniform float uMieStrength;
uniform float uGoldenGlow;
uniform float uLightningFlash;
uniform float uTime;

varying vec3 vLocalDir;

float hash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yxz + 19.19);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float fbmClouds(vec2 plane) {
  vec3 p = vec3(plane.x, 0.0, plane.y) + vec3(uTime * 0.012, 0.0, uTime * 0.008);
  float sum = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 4; i++) {
    sum += amp * noise3(p);
    p *= 2.07;
    amp *= 0.5;
  }
  return sum;
}

void main(void) {
  vec3 dir = normalize(vLocalDir);
  float elev = dir.y;
  float upFactor = clamp(elev, 0.0, 1.0);

  // Broad pale horizon band (aerial perspective) deepening to zenith blue
  // only well above the ridge line; the old pow(elev, 0.52) reached full
  // saturated zenith within a few degrees of the horizon.
  float rayleighT = 1.0 - exp(-upFactor * 2.6);
  vec3 sky = mix(uHorizonColor, uZenithColor, rayleighT);

  if (elev < 0.0) {
    float downT = clamp(-elev * 3.2, 0.0, 1.0);
    sky = mix(uHorizonColor, uGroundColor, downT);
  }

  float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);

  float horizonBand = exp(-abs(elev) * 6.5);
  float sunAzimuthGlow = pow(sunCos, 3.0) * horizonBand * uGoldenGlow;
  sky += vec3(1.0, 0.48, 0.16) * sunAzimuthGlow * 0.55;

  float mieHalo = pow(sunCos, 10.0) * 0.22 + pow(sunCos, 64.0) * 0.5;
  float sunDisc = smoothstep(0.99935, 0.99985, sunCos);
  float clearMask = 1.0 - smoothstep(0.2, 0.92, uOvercast);
  sky += uSunColor * (mieHalo * uMieStrength * clearMask + sunDisc * 2.4 * clearMask);

  // High-altitude crisp starfield at night
  if (uStarVisibility > 0.01 && elev > 0.0) {
    vec3 starGrid = floor(dir * 260.0);
    float starRand = hash31(starGrid);
    if (starRand > 0.9945) {
      vec3 cellCenter = normalize(starGrid + 0.5);
      float angularDist = length(dir - cellCenter) * 260.0;
      float starCore = smoothstep(0.45, 0.05, angularDist);
      float twinkle = 0.72 + 0.28 * sin(uTime * (2.0 + starRand * 5.0) + starRand * 62.8);
      float horizonFade = smoothstep(0.02, 0.28, elev);
      vec3 starTint = mix(vec3(0.78, 0.86, 1.0), vec3(1.0, 0.92, 0.8), fract(starRand * 37.0));
      sky += starTint * starCore * twinkle * horizonFade * uStarVisibility * (1.0 - uOvercast * 0.9) * 1.4;
    }
  }

  if (elev > 0.0) {
    // Planar cloud deck projected from the view direction: cumulus shapes
    // stay coherent instead of smearing into vertical blue streaks near the
    // horizon (the old dir/(elev+0.25) projection). Deck fades out before
    // the ridge line so distant peaks stay clean.
    vec2 cloudPlane = dir.xz / (elev + 0.32) * 1.35;
    float cloudNoise = fbmClouds(cloudPlane);
    float cloudCoverage = mix(0.66, 0.2, uOvercast);
    float cloudMask = smoothstep(cloudCoverage, cloudCoverage + 0.34, cloudNoise)
      * smoothstep(0.015, 0.2, elev);
    // Warm sunlit tops, desaturated blue-grey bellies: never saturated blue.
    vec3 cloudLit = mix(vec3(1.02, 0.99, 0.95) + uSunColor * pow(sunCos, 3.0) * 0.18,
                        uHorizonColor * 0.82, uOvercast * 0.8);
    vec3 cloudDark = mix(vec3(0.52, 0.58, 0.68), uZenithColor * 0.7 + vec3(0.08), uOvercast * 0.7);
    vec3 cloudColor = mix(cloudDark, cloudLit, smoothstep(0.38, 0.82, cloudNoise));
    sky = mix(sky, cloudColor, cloudMask * mix(0.62, 0.94, uOvercast));
  }

  if (uLightningFlash > 0.001) {
    float flashGrad = 0.45 + 0.55 * smoothstep(-0.1, 0.7, elev);
    sky += vec3(0.75, 0.84, 1.0) * uLightningFlash * flashGrad * 0.95;
  }

  gl_FragColor = vec4(sky, 1.0);
}
`;


const RIDGE_VERTEX_SHADER = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
uniform mat4 worldViewProjection;
varying vec4 vColor;
varying vec3 vNormal;
varying vec3 vLocal;
void main(void) {
  vColor = color;
  vNormal = normalize(normal);
  vLocal = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

const RIDGE_FRAGMENT_SHADER = `
precision highp float;
uniform vec3 uHazeColor;
uniform vec3 uSunDir;
uniform float uHaze;
uniform float uGolden;
uniform float uDim;
varying vec4 vColor;
varying vec3 vNormal;
varying vec3 vLocal;

float rHash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yxz + 19.19);
  return fract((p.x + p.y) * p.z);
}

float rNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = rHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = rHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = rHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = rHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = rHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = rHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = rHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = rHash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

float rFbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 3; i++) {
    sum += amp * rNoise3(p);
    p *= 2.13;
    amp *= 0.48;
  }
  return sum;
}

void main(void) {
  // Craggy granite strata + subtle diagonal gullies with balanced 3D frequencies
  // (avoids the old stretched vertical white curtains on distant ridge rings).
  float couloir = rFbm(vec3(vLocal.x * 0.0026, vLocal.y * 0.0024, vLocal.z * 0.0026));
  float strata = rFbm(vec3(vLocal.x * 0.0016, vLocal.y * 0.0068, vLocal.z * 0.0016));
  float detail = rNoise3(vLocal * 0.0085);

  // Perturb ridge normal slightly for sunlit rock relief.
  vec3 N = normalize(vNormal + vec3(couloir - 0.5, strata - 0.5, detail - 0.5) * 0.36);
  vec3 sunD = normalize(uSunDir);
  float NdotL = clamp(dot(N, sunD), 0.0, 1.0);
  float backRim = pow(clamp(1.0 - max(N.y, 0.0), 0.0, 1.0), 2.0) * max(dot(normalize(-vLocal.xz + vec2(0.0001)), normalize(sunD.xz + vec2(0.0001))), 0.0);

  // Smooth altitude + slope snowline so peaks hold crisp snow caps while rock
  // faces stay natural dark granite without vertical white stripe banding.
  float snowBase = vColor.a;
  float slopeHold = smoothstep(0.28, 0.78, N.y + (strata - 0.5) * 0.25);
  float snowMask = smoothstep(0.24, 0.74, snowBase * 1.05 + slopeHold * 0.32 + (couloir - 0.5) * 0.16);

  vec3 graniteDark = vec3(0.20, 0.22, 0.27);
  vec3 graniteLight = vec3(0.34, 0.35, 0.39);
  vec3 rockCol = mix(graniteDark, graniteLight, strata * 0.78 + detail * 0.22);
  vec3 snowCol = vec3(0.86, 0.90, 0.96);
  vec3 albedo = mix(rockCol, snowCol, snowMask);

  // Cool alpine shadow fill + crisp directional sun diffuse + golden alpenglow.
  vec3 skyAmbient = vec3(0.32, 0.40, 0.54) * (0.58 + 0.42 * clamp(N.y, 0.0, 1.0));
  vec3 sunDiffuse = vec3(1.10, 1.03, 0.92) * (NdotL * 0.90 + backRim * 0.12);
  vec3 col = albedo * (skyAmbient + sunDiffuse) * uDim;

  vec2 dirXZ = normalize(vLocal.xz + vec2(0.0001));
  vec2 sunXZ = normalize(sunD.xz + vec2(0.0001));
  float sunFace = pow(max(dot(dirXZ, sunXZ), 0.0), 2.5);
  col += vec3(0.42, 0.18, 0.05) * sunFace * uGolden * snowMask;

  // Smooth valley-floor mist dissolve + aerial haze separation between rings.
  float valleyMist = 1.0 - smoothstep(-320.0, 260.0, vLocal.y);
  float totalHaze = clamp(uHaze + valleyMist * (1.0 - uHaze) * 0.80, 0.0, 0.97);
  col = mix(col, uHazeColor, totalHaze);
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Distant 3D Himalayan massif ring: craggy sunlit granite & glacier peaks
 * beyond the streamed vista with true 3D vertex normals and valley mist.
 * Vertex alpha encodes altitude snow mask. Deterministic trig-noise profile.
 */
function buildRidgeRing(
  scene: Scene,
  name: string,
  radius: number,
  baseHeight: number,
  peakHeight: number,
  snowLine: number,
  seed: number,
  material: ShaderMaterial,
): Mesh {
  const segments = 360;
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const profile = (ang: number): number => {
    const n =
      Math.sin(ang * 3 + seed) * 0.40 +
      Math.sin(ang * 7 + seed * 2.1) * 0.26 +
      Math.sin(ang * 13 + seed * 4.7) * 0.18 +
      Math.sin(ang * 29 + seed * 9.3) * 0.10 +
      Math.sin(ang * 53 + seed * 17.1) * 0.04 +
      Math.sin(ang * 89 + seed * 23.7) * 0.02;
    const ridge = Math.pow(clamp01(0.5 + n), 1.4);
    return baseHeight + ridge * peakHeight;
  };
  const dA = 0.012;
  for (let i = 0; i <= segments; i++) {
    const ang = (i / segments) * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const x = cosA * radius;
    const z = sinA * radius;
    const top = profile(ang);
    // True 3D surface normal from smoothed circumferential slope + inward radial face slope.
    const dHdS = (profile(ang + dA) - profile(ang - dA)) / Math.max(2 * dA * radius, 1);
    const tx = -sinA;
    const tz = cosA;

    const tiers: Array<[number, number, number]> = [
      // [y, snow, radialScale]: slope foothills inward toward the valley floor so
      // distant peaks read as 3D mountains instead of a vertical striped cylinder wall.
      [-460, 0, 0.78],
      [top * 0.24, clamp01((top * 0.24 - snowLine) / 260), 0.87],
      [top * 0.62, clamp01((top * 0.62 - snowLine) / 260), 0.94],
      [top, clamp01((top - snowLine) / 220), 1.0],
    ];
    for (let t = 0; t < tiers.length; t++) {
      const [y, snow, radialScale] = tiers[t];
      // Attenuate circumferential slope toward the broad valley base so narrow peaks
      // never project dead-vertical light/dark curtain bands down the entire wall.
      const slopeWeight = 0.22 + 0.78 * (t / 3);
      const nx = -cosA + tx * (-dHdS * 1.15 * slopeWeight);
      const ny = 0.56 + (t / 3) * 0.24;
      const nz = -sinA + tz * (-dHdS * 1.15 * slopeWeight);
      const tLen = Math.hypot(nx, ny, nz) || 1;
      positions.push(x * radialScale, y, z * radialScale);
      normals.push(nx / tLen, ny / tLen, nz / tLen);
      colors.push(0.22 + snow * 0.66, 0.25 + snow * 0.65, 0.30 + snow * 0.64, snow);
    }
    if (i < segments) {
      const a = i * 4;
      for (let t = 0; t < 3; t++) {
        indices.push(a + t, a + t + 4, a + t + 1);
        indices.push(a + t + 1, a + t + 4, a + t + 5);
      }
    }
  }
  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.normals = normals;
  vertexData.colors = colors;
  vertexData.indices = indices;
  const mesh = new Mesh(name, scene);
  vertexData.applyToMesh(mesh, false);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.applyFog = false; // haze is baked into the shader by layer
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.metadata = { castShadow: false, heroRouteDetail: 'distantRidge' };
  return mesh;
}

/** Face size of the procedural IBL cube; a gradient + sun halo needs no more. */
const ENVIRONMENT_CUBE_SIZE = 64;
/** Minimum seconds between procedural IBL regenerations. */
const ENVIRONMENT_REGEN_MIN_INTERVAL_S = 2;

export interface SkyUpdateInput {
  timeOfDayHours: number;
  weather: WeatherId;
  followLocalPos?: Vector3;
  presetProfile?: GraphicsPresetProfile;
  dtS?: number;
  lightningFlash?: number;
}

/**
 * 24-hour Himalayan day-night cycle controlling sun/moon orbital vectors,
 * DirectionalLight, HemisphericLight, ShadowGenerator / CascadedShadowGenerator,
 * atmospheric Rayleigh/Mie sky dome, clouds, and twinkling night starfield.
 */
export class SkyAndDayNightSystem {
  private readonly scene: Scene;
  private readonly skyMesh: Mesh;
  private readonly skyMaterial: ShaderMaterial;
  private readonly ridgeMeshes: Mesh[] = [];
  private readonly ridgeMaterials: ShaderMaterial[] = [];
  private readonly sunLight: DirectionalLight;
  private readonly hemiLight: HemisphericLight;

  private shadowGenerator: ShadowGenerator | CascadedShadowGenerator | null = null;
  private activeShadowKey = '';
  private readonly shadowCasters = new Set<{ mesh: AbstractMesh; includeDescendants: boolean }>();

  private currentProfile: GraphicsPresetProfile;
  private environmentTexture: RawCubeTexture | null = null;
  private readonly environmentFaces: Uint8Array[] = Array.from({ length: 6 }, () =>
    new Uint8Array(ENVIRONMENT_CUBE_SIZE * ENVIRONMENT_CUBE_SIZE * 4),
  );
  private environmentKey = '';
  private lastEnvironmentRegenSec = Number.NEGATIVE_INFINITY;

  private readonly sunDirection = new Vector3(0.4, 0.75, 0.4).normalize();
  private readonly lightTowardSky = new Vector3(0.4, 0.75, 0.4).normalize();

  private elapsedSec = 0;
  private nightActive = false;
  private currentTimeHours = 9.5;

  // M6: deep zenith but a pale, desaturated horizon band. Saturation lives
  // overhead; the horizon/fog/ridge haze family is blue-grey so distance
  // reads as aerial perspective instead of solid saturated blue.
  private readonly cDayZenith = new Color3(0.045, 0.23, 0.6);
  private readonly cDayHorizon = new Color3(0.64, 0.77, 0.88);
  private readonly cDayGround = new Color3(0.23, 0.27, 0.3);
  private readonly cGoldenZenith = new Color3(0.16, 0.22, 0.4);
  private readonly cGoldenHorizon = new Color3(0.95, 0.56, 0.32);
  private readonly cGoldenGround = new Color3(0.2, 0.15, 0.17);
  private readonly cNightZenith = new Color3(0.012, 0.028, 0.07);
  private readonly cNightHorizon = new Color3(0.047, 0.094, 0.17);
  private readonly cNightGround = new Color3(0.02, 0.031, 0.059);
  private readonly cStormZenith = new Color3(0.12, 0.16, 0.2);
  private readonly cStormHorizon = new Color3(0.3, 0.35, 0.4);
  private readonly cFogHorizon = new Color3(0.62, 0.68, 0.74);

  private readonly cSunNoon = new Color3(1.0, 0.93, 0.81);
  private readonly cSunGolden = new Color3(1.0, 0.61, 0.3);
  private readonly cMoonTint = new Color3(0.56, 0.71, 1.0);

  private readonly zenithColor = new Color3();
  private readonly horizonColor = new Color3();
  private readonly groundColor = new Color3();
  private readonly sunColor = new Color3();
  private readonly hemiSkyColor = new Color3();
  private readonly hemiGroundColor = new Color3();
  private readonly fogColor = new Color3();

  constructor(scene: Scene, initialPreset: GraphicsPreset = 'High') {
    this.scene = scene;
    this.currentProfile = GRAPHICS_PRESET_PROFILES[initialPreset];

    this.skyMaterial = new ShaderMaterial(
      'mat-himalayan-sky',
      scene,
      {
        vertexSource: SKY_VERTEX_SHADER,
        fragmentSource: SKY_FRAGMENT_SHADER,
      },
      {
        attributes: ['position'],
        uniforms: [
          'worldViewProjection',
          'uSunDir',
          'uZenithColor',
          'uHorizonColor',
          'uGroundColor',
          'uSunColor',
          'uOvercast',
          'uStarVisibility',
          'uMieStrength',
          'uGoldenGlow',
          'uLightningFlash',
          'uTime',
        ],
        needAlphaBlending: false,
        needAlphaTesting: false,
      },
    );
    this.skyMaterial.backFaceCulling = false;
    this.skyMaterial.disableDepthWrite = true;

    this.skyMesh = MeshBuilder.CreateSphere(
      'himalayan-sky-dome',
      { diameter: 6000, segments: 24, sideOrientation: Mesh.BACKSIDE },
      scene,
    );
    this.skyMesh.material = this.skyMaterial;
    this.skyMesh.isPickable = false;
    this.skyMesh.applyFog = false;
    this.skyMesh.infiniteDistance = true;

    // Distant snow-ridge haze layers beyond the streamed vista (2 draws).
    const ridgeLayers: Array<[number, number, number, number, number, number]> = [
      // radius, baseHeight, peakHeight, snowLine, seed, haze
      // Crisp sunlit granite/glacier foreground ring + hazed distant massif,
      // low enough for clear alpine sky to frame the peaks.
      [2050, 40, 480, 320, 1.7, 0.38],
      [2720, 140, 680, 460, 4.3, 0.70],
    ];
    for (let i = 0; i < ridgeLayers.length; i++) {
      const [radius, baseH, peakH, snowLine, seed, haze] = ridgeLayers[i];
      const mat = new ShaderMaterial(
        `mat-distant-ridge-${i}`,
        scene,
        { vertexSource: RIDGE_VERTEX_SHADER, fragmentSource: RIDGE_FRAGMENT_SHADER },
        {
          attributes: ['position', 'normal', 'color'],
          uniforms: ['worldViewProjection', 'uHazeColor', 'uSunDir', 'uHaze', 'uGolden', 'uDim'],
          needAlphaBlending: false,
          needAlphaTesting: false,
        },
      );
      mat.backFaceCulling = false;
      mat.setFloat('uHaze', haze);
      mat.setFloat('uGolden', 0);
      mat.setFloat('uDim', 1);
      this.ridgeMaterials.push(mat);
      this.ridgeMeshes.push(
        buildRidgeRing(scene, `distant-ridge-${i}`, radius, baseH, peakH, snowLine, seed, mat),
      );
    }

    this.sunLight = new DirectionalLight('sun-directional-light', new Vector3(-0.4, -0.75, -0.4), scene);
    this.sunLight.intensity = 3.0;
    this.sunLight.shadowMinZ = 1;
    this.sunLight.shadowMaxZ = 220;

    this.hemiLight = new HemisphericLight('sky-hemi-light', new Vector3(0, 1, 0), scene);
    this.hemiLight.intensity = 0.55;

    this.syncShadowProfile(GRAPHICS_PRESET_PROFILES[initialPreset]);
    this.update({
      timeOfDayHours: 9.5,
      weather: 'clear',
      presetProfile: GRAPHICS_PRESET_PROFILES[initialPreset],
      dtS: 0,
    });
  }

  /**
   * Per-level sky/lighting palette (M8): day zenith/horizon/ground and sun
   * tint follow the level (desert haze, snow glare, monsoon grey-green…);
   * distant ridge rings scale vertically (low desert mesas, high snow
   * peaks). Night/golden/storm families stay shared.
   */
  public setLevelEnvironment(sky: LevelSkyParams): void {
    this.cDayZenith.set(sky.dayZenith[0], sky.dayZenith[1], sky.dayZenith[2]);
    this.cDayHorizon.set(sky.dayHorizon[0], sky.dayHorizon[1], sky.dayHorizon[2]);
    this.cDayGround.set(sky.dayGround[0], sky.dayGround[1], sky.dayGround[2]);
    this.cSunNoon.set(sky.sunTint[0], sky.sunTint[1], sky.sunTint[2]);
    for (const ridge of this.ridgeMeshes) {
      ridge.scaling.y = sky.ridgeScaleY;
    }
    this.environmentKey = ''; // force IBL regen with the new palette
  }

  public getSunLight(): DirectionalLight {
    return this.sunLight;
  }

  public getHemiLight(): HemisphericLight {
    return this.hemiLight;
  }

  public getSunDirection(): Vector3 {
    return this.sunDirection.clone();
  }

  public getShadowGenerator(): ShadowGenerator | CascadedShadowGenerator | null {
    return this.shadowGenerator;
  }

  public isNight(): boolean {
    return this.nightActive;
  }

  public getTimeOfDayHours(): number {
    return this.currentTimeHours;
  }

  public addShadowCaster(mesh: AbstractMesh, includeDescendants = true): void {
    this.shadowCasters.add({ mesh, includeDescendants });
    this.shadowGenerator?.addShadowCaster(mesh, includeDescendants);
  }

  public removeShadowCaster(mesh: AbstractMesh): void {
    for (const entry of this.shadowCasters) {
      if (entry.mesh === mesh) {
        this.shadowCasters.delete(entry);
      }
    }
    this.shadowGenerator?.removeShadowCaster(mesh, true);
  }

  public syncShadowProfile(profile: GraphicsPresetProfile): void {
    this.currentProfile = profile;
    const key = `${profile.shadowsEnabled}_${profile.shadowMapSize}_${profile.shadowCascadeCount}_${profile.shadowMaxDistanceM}_${profile.shadowFilteringQuality}`;
    if (key === this.activeShadowKey) return;
    this.activeShadowKey = key;

    if (this.shadowGenerator) {
      this.shadowGenerator.dispose();
      this.shadowGenerator = null;
    }

    if (!profile.shadowsEnabled) {
      this.scene.shadowsEnabled = false;
      return;
    }

    this.scene.shadowsEnabled = true;

    if (profile.shadowCascadeCount >= 2) {
      this.sunLight.autoUpdateExtends = true;
      this.sunLight.shadowMinZ = 1;
      this.sunLight.shadowMaxZ = 260;
      const csm = new CascadedShadowGenerator(profile.shadowMapSize, this.sunLight);
      csm.numCascades = Math.min(4, Math.max(2, profile.shadowCascadeCount));
      csm.shadowMaxZ = profile.shadowMaxDistanceM;
      csm.lambda = 0.68;
      csm.bias = 0.0025;
      csm.normalBias = 0.02;
      csm.stabilizeCascades = true;
      csm.autoCalcDepthBounds = false;
      // Soften cascade transitions; PCF quality is the per-preset cost knob
      // (PCSS/contact-hardening deliberately unused: cost + CSM artefacts).
      csm.cascadeBlendPercentage = 0.08;
      csm.usePercentageCloserFiltering = true;
      csm.filteringQuality = shadowFilteringQualityValue(profile.shadowFilteringQuality);
      this.shadowGenerator = csm;
    } else {
      const sg = new ShadowGenerator(profile.shadowMapSize, this.sunLight);
      sg.usePercentageCloserFiltering = true;
      sg.filteringQuality = shadowFilteringQualityValue(profile.shadowFilteringQuality);
      sg.bias = 0.0015;
      sg.normalBias = 0.02;
      // Fixed ortho box centred on the player-following light axis instead
      // of auto-extents over every caster: the map's texels stay spent on
      // the near field where the vehicle/props are, so Low shadows are
      // crisp rather than a 100 m-wide blur. Light sits 130 m out (update).
      const half = profile.shadowMaxDistanceM * 0.72;
      this.sunLight.autoUpdateExtends = false;
      this.sunLight.orthoLeft = -half;
      this.sunLight.orthoRight = half;
      this.sunLight.orthoTop = half;
      this.sunLight.orthoBottom = -half;
      this.sunLight.shadowOrthoScale = 0.08;
      this.sunLight.shadowMinZ = Math.max(1, 130 - profile.shadowMaxDistanceM - 30);
      this.sunLight.shadowMaxZ = 130 + profile.shadowMaxDistanceM + 40;
      this.shadowGenerator = sg;
    }

    for (const entry of this.shadowCasters) {
      if (!entry.mesh.isDisposed()) {
        this.shadowGenerator.addShadowCaster(entry.mesh, entry.includeDescendants);
      }
    }
  }

  public update(input: SkyUpdateInput): void {
    const dt = clamp(input.dtS ?? 0.016, 0, 0.25);
    this.elapsedSec += dt;

    if (input.presetProfile) {
      this.syncShadowProfile(input.presetProfile);
    }

    const hours = ((input.timeOfDayHours % 24) + 24) % 24;
    this.currentTimeHours = hours;

    // 06:00 sunrise (0 rad), 12:00 zenith (PI/2), 18:00 sunset (PI), 00:00 nadir
    const dayAngle = ((hours - 6.0) / 24.0) * Math.PI * 2.0;
    // M6 sun path: flatter arc + stronger east-west swing. At the 09:30
    // default the sun sits ~40 deg up and well to the side of the
    // northbound route, so light rakes across slopes/vehicle instead of
    // the old near-overhead top-light that flattened everything and left
    // almost no readable shadow. Sunrise/sunset stay at 06:00/18:00.
    const rawSunY = Math.sin(dayAngle) * 0.68 + 0.05;
    const sunX = Math.cos(dayAngle) * 0.95;
    const sunZ = -0.32;

    this.sunDirection.set(sunX, rawSunY, sunZ).normalize();
    const sunElev = this.sunDirection.y;
    this.nightActive = sunElev < -0.04;

    if (this.nightActive) {
      this.lightTowardSky
        .set(-this.sunDirection.x * 0.85, Math.max(0.28, -sunElev * 0.9), -this.sunDirection.z * 0.85)
        .normalize();
    } else {
      this.lightTowardSky
        .set(this.sunDirection.x, Math.max(0.14, sunElev), this.sunDirection.z)
        .normalize();
    }

    // Light shines downward along -lightTowardSky
    this.sunLight.direction.set(
      -this.lightTowardSky.x,
      -this.lightTowardSky.y,
      -this.lightTowardSky.z,
    );
    const follow = input.followLocalPos ?? Vector3.Zero();
    this.sunLight.position.set(
      follow.x + this.lightTowardSky.x * 130,
      follow.y + this.lightTowardSky.y * 130,
      follow.z + this.lightTowardSky.z * 130,
    );

    const dayWeight = smoothstep(-0.06, 0.24, sunElev);
    const goldenWeight =
      smoothstep(-0.12, 0.03, sunElev) * (1.0 - smoothstep(0.05, 0.28, sunElev));
    const nightWeight = 1.0 - smoothstep(-0.16, 0.02, sunElev);

    Color3.LerpToRef(this.cNightZenith, this.cDayZenith, dayWeight, this.zenithColor);
    Color3.LerpToRef(this.cNightHorizon, this.cDayHorizon, dayWeight, this.horizonColor);
    Color3.LerpToRef(this.cNightGround, this.cDayGround, dayWeight, this.groundColor);

    if (goldenWeight > 0.001) {
      Color3.LerpToRef(this.zenithColor, this.cGoldenZenith, goldenWeight * 0.85, this.zenithColor);
      Color3.LerpToRef(this.horizonColor, this.cGoldenHorizon, goldenWeight * 0.9, this.horizonColor);
      Color3.LerpToRef(this.groundColor, this.cGoldenGround, goldenWeight * 0.75, this.groundColor);
    }

    Color3.LerpToRef(this.cMoonTint, this.cSunNoon, dayWeight, this.sunColor);
    if (goldenWeight > 0.001) {
      Color3.LerpToRef(this.sunColor, this.cSunGolden, goldenWeight * 0.9, this.sunColor);
    }

    // Light balance under ACES + IBL: ACES rolls off highlights, so the sun
    // gets a modest boost on ACES presets; the procedural IBL now supplies
    // part of the ambient, so hemispheric fill is tapered in proportion to
    // environmentIntensity to avoid double-lighting. Low (no ACES, no IBL)
    // keeps the exact previous intensities.
    const profile = input.presetProfile ?? this.currentProfile;
    const sunBoost = profile.acesToneMapping ? 1.12 : 1.0;
    // Warm key / cool fill ratio is the modelling: sun up, hemisphere down,
    // IBL tapered against hemi so ambient never double-lights the scene
    // into the old washed flatness. Shadowed sides stay readable via the
    // cool hemi + IBL floor, but clearly darker than sunlit faces.
    let sunIntensity = lerp(0.3, 2.9, dayWeight) * sunBoost;
    const hemiScale = 1 - 0.45 * Math.min(1, profile.environmentIntensity / 0.75);
    let hemiIntensity = lerp(0.3, 0.98, dayWeight) * hemiScale;
    let overcast = 0.08;
    let mieStrength = 0.55;

    if (input.weather === 'fog') {
      overcast = 0.74;
      mieStrength = 0.22;
      sunIntensity *= 0.42;
      hemiIntensity *= 0.88;
      const fScale = 0.22 + 0.78 * dayWeight;
      const fogTarget = this.cFogHorizon.scale(fScale);
      Color3.LerpToRef(this.horizonColor, fogTarget, 0.75, this.horizonColor);
      Color3.LerpToRef(this.zenithColor, fogTarget, 0.58, this.zenithColor);
    } else if (input.weather === 'rain') {
      overcast = 0.82;
      mieStrength = 0.18;
      sunIntensity *= 0.44;
      hemiIntensity *= 0.76;
      const stormScale = 0.2 + 0.8 * dayWeight;
      Color3.LerpToRef(this.zenithColor, this.cStormZenith, 0.65, this.zenithColor);
      Color3.LerpToRef(this.horizonColor, this.cStormHorizon.scale(stormScale), 0.68, this.horizonColor);
    } else if (input.weather === 'storm') {
      overcast = 0.96;
      mieStrength = 0.08;
      sunIntensity *= 0.26;
      hemiIntensity *= 0.62;
      const stormScale = 0.18 + 0.65 * dayWeight;
      Color3.LerpToRef(this.zenithColor, this.cStormZenith, 0.85, this.zenithColor);
      Color3.LerpToRef(this.horizonColor, this.cStormHorizon.scale(stormScale), 0.84, this.horizonColor);
    }

    // Golden hour: low sun punches warmer/stronger through the haze.
    if (goldenWeight > 0.001 && input.weather === 'clear') {
      sunIntensity *= 1 + goldenWeight * 0.22;
      hemiIntensity *= 1 - goldenWeight * 0.12;
    }
    // Fake drifting cloud shadows: slow large-scale sun modulation on clear
    // days (real cloud shadows would need a second shadow pass). Hemi fill
    // compensates slightly so shadows read as cloud, not exposure flicker.
    if (input.weather === 'clear' && dayWeight > 0.55) {
      const cloudDrift =
        Math.sin(this.elapsedSec * 0.045) * 0.6 +
        Math.sin(this.elapsedSec * 0.013 + 2.1) * 0.4;
      const cloudFactor = 1 - clamp01(cloudDrift) * 0.13;
      sunIntensity *= cloudFactor;
      hemiIntensity *= 1 + (1 - cloudFactor) * 0.35;
    }

    const lightning = clamp01(input.lightningFlash ?? 0);
    // Cool sky fill (toward zenith) against a warm, darker ground bounce.
    Color3.LerpToRef(this.horizonColor, this.zenithColor, 0.55, this.hemiSkyColor);
    const gScale = 0.24 + 0.76 * dayWeight;
    this.hemiGroundColor.set(0.34 * gScale, 0.27 * gScale, 0.19 * gScale);
    // Fog = aerial perspective: start near the horizon colour, then pull
    // saturation out toward a blue-grey of the same luminance. Distant
    // ridges/terrain dissolve into haze instead of saturated blue slabs.
    // Golden hour still warms it toward the sunset band (below).
    Color3.LerpToRef(this.horizonColor, this.zenithColor, 0.1, this.fogColor);
    const fogLum = 0.2126 * this.fogColor.r + 0.7152 * this.fogColor.g + 0.0722 * this.fogColor.b;
    this.fogColor.set(
      lerp(this.fogColor.r, fogLum * 0.9, 0.55),
      lerp(this.fogColor.g, fogLum * 0.98, 0.55),
      lerp(this.fogColor.b, fogLum * 1.1, 0.55),
    );
    if (goldenWeight > 0.001) {
      Color3.LerpToRef(this.fogColor, this.cGoldenHorizon, goldenWeight * 0.45, this.fogColor);
    }

    if (lightning > 0.01) {
      Color3.LerpToRef(this.sunColor, this.cMoonTint, Math.min(0.65, lightning), this.sunColor);
      Color3.LerpToRef(this.fogColor, this.cFogHorizon, Math.min(0.45, lightning * 0.5), this.fogColor);
    }

    this.sunLight.diffuse.copyFrom(this.sunColor);
    this.sunLight.intensity = sunIntensity + lightning * 2.8;

    this.hemiLight.diffuse.copyFrom(this.hemiSkyColor);
    this.hemiLight.groundColor.copyFrom(this.hemiGroundColor);
    this.hemiLight.intensity = hemiIntensity + lightning * 1.1;

    this.scene.fogColor.copyFrom(this.fogColor);

    this.syncEnvironment(profile, input.weather, sunElev, goldenWeight, overcast, dayWeight);

    // Update sky shader uniforms
    this.skyMesh.position.copyFrom(follow);
    this.skyMaterial.setVector3('uSunDir', this.sunDirection);
    this.skyMaterial.setColor3('uZenithColor', this.zenithColor);
    this.skyMaterial.setColor3('uHorizonColor', this.horizonColor);
    this.skyMaterial.setColor3('uGroundColor', this.groundColor);
    this.skyMaterial.setColor3('uSunColor', this.sunColor);
    this.skyMaterial.setFloat('uOvercast', overcast);
    this.skyMaterial.setFloat('uStarVisibility', nightWeight);
    this.skyMaterial.setFloat('uMieStrength', mieStrength);
    this.skyMaterial.setFloat('uGoldenGlow', goldenWeight);
    this.skyMaterial.setFloat('uLightningFlash', lightning);
    this.skyMaterial.setFloat('uTime', this.elapsedSec);

    // Ridge haze layers follow the player like the sky dome; haze colour
    // tracks fog so weather/time changes dissolve them correctly.
    for (const ridge of this.ridgeMeshes) ridge.position.copyFrom(follow);
    for (const mat of this.ridgeMaterials) {
      mat.setColor3('uHazeColor', this.fogColor);
      mat.setVector3('uSunDir', this.sunDirection);
      mat.setFloat('uGolden', goldenWeight * (input.weather === 'clear' ? 1 : 0.25));
      mat.setFloat('uDim', 0.14 + dayWeight * 0.95);
    }
  }

  /**
   * Procedural image-based lighting without external assets: a 64px
   * RawCubeTexture painted from the same zenith/horizon/ground/sun colours
   * as the sky shader (gradient + soft sun halo, mipmaps generated for
   * roughness-blurred PBR reflections/irradiance). Regenerated only when the
   * quantized day phase or weather changes, at most every
   * ENVIRONMENT_REGEN_MIN_INTERVAL_S. Preset-gated via
   * profile.environmentIntensity: 0 detaches the texture entirely so PBR
   * materials compile without IBL (no current preset uses 0).
   *
   * Limitations: LDR (8-bit) and no spherical-polynomial irradiance, so
   * diffuse IBL samples the blurred mip chain — directional but soft. That
   * is the clean low-cost route in Babylon 9; an HDR .env asset would be
   * better still but needs an external asset the project does not have.
   */
  private syncEnvironment(
    profile: GraphicsPresetProfile,
    weather: WeatherId,
    sunElev: number,
    goldenWeight: number,
    overcast: number,
    dayWeight: number,
  ): void {
    this.scene.environmentIntensity = profile.environmentIntensity;

    if (profile.environmentIntensity <= 0) {
      if (this.scene.environmentTexture === this.environmentTexture) {
        this.scene.environmentTexture = null;
      }
      this.environmentKey = '';
      return;
    }

    const key = `${weather}_${Math.round(sunElev / 0.07)}_${Math.round(goldenWeight * 4)}`;
    const needsTexture = !this.environmentTexture || this.scene.environmentTexture !== this.environmentTexture;
    if (!needsTexture && key === this.environmentKey) return;
    if (
      !needsTexture &&
      this.elapsedSec - this.lastEnvironmentRegenSec < ENVIRONMENT_REGEN_MIN_INTERVAL_S
    ) {
      return;
    }

    this.paintEnvironmentFaces(overcast, dayWeight);
    if (!this.environmentTexture) {
      this.environmentTexture = new RawCubeTexture(
        this.scene,
        this.environmentFaces,
        ENVIRONMENT_CUBE_SIZE,
        Constants.TEXTUREFORMAT_RGBA,
        Constants.TEXTURETYPE_UNSIGNED_BYTE,
        true, // generate mipmaps for roughness-based IBL sampling
        false,
      );
      this.environmentTexture.name = 'procedural-sky-environment';
      // Colours are authored display-referred like the sky shader output.
      this.environmentTexture.gammaSpace = true;
    } else {
      this.environmentTexture.update(
        this.environmentFaces,
        Constants.TEXTUREFORMAT_RGBA,
        Constants.TEXTURETYPE_UNSIGNED_BYTE,
        false,
      );
    }
    if (this.scene.environmentTexture !== this.environmentTexture) {
      this.scene.environmentTexture = this.environmentTexture;
    }
    this.environmentKey = key;
    this.lastEnvironmentRegenSec = this.elapsedSec;
  }

  private paintEnvironmentFaces(overcast: number, dayWeight: number): void {
    const size = ENVIRONMENT_CUBE_SIZE;
    const sun = this.sunDirection;
    const clearMask = (1 - smoothstep(0.2, 0.92, overcast)) * dayWeight;
    // Babylon cube face order: +X, -X, +Y, -Y, +Z, -Z.
    for (let face = 0; face < 6; face++) {
      const data = this.environmentFaces[face];
      for (let y = 0; y < size; y++) {
        const v = 1 - ((y + 0.5) / size) * 2;
        for (let x = 0; x < size; x++) {
          const u = ((x + 0.5) / size) * 2 - 1;
          let dx = 0;
          let dy = 0;
          let dz = 0;
          switch (face) {
            case 0: dx = 1; dy = v; dz = -u; break;
            case 1: dx = -1; dy = v; dz = u; break;
            case 2: dx = u; dy = 1; dz = v; break;
            case 3: dx = u; dy = -1; dz = -v; break;
            case 4: dx = u; dy = v; dz = 1; break;
            default: dx = -u; dy = v; dz = -1; break;
          }
          const invLen = 1 / Math.hypot(dx, dy, dz);
          dx *= invLen;
          dy *= invLen;
          dz *= invLen;

          let r: number;
          let g: number;
          let b: number;
          if (dy >= 0) {
            const t = 1 - Math.exp(-dy * 2.6);
            r = lerp(this.horizonColor.r, this.zenithColor.r, t);
            g = lerp(this.horizonColor.g, this.zenithColor.g, t);
            b = lerp(this.horizonColor.b, this.zenithColor.b, t);
          } else {
            const t = clamp01(-dy * 3.2);
            r = lerp(this.horizonColor.r, this.groundColor.r, t);
            g = lerp(this.horizonColor.g, this.groundColor.g, t);
            b = lerp(this.horizonColor.b, this.groundColor.b, t);
          }

          const sunCos = Math.max(0, dx * sun.x + dy * sun.y + dz * sun.z);
          const halo = (Math.pow(sunCos, 8) * 0.2 + Math.pow(sunCos, 64) * 0.35) * clearMask;
          r += this.sunColor.r * halo;
          g += this.sunColor.g * halo;
          b += this.sunColor.b * halo;

          const offset = (y * size + x) * 4;
          data[offset] = Math.round(clamp01(r) * 255);
          data[offset + 1] = Math.round(clamp01(g) * 255);
          data[offset + 2] = Math.round(clamp01(b) * 255);
          data[offset + 3] = 255;
        }
      }
    }
  }

  public dispose(): void {
    this.shadowGenerator?.dispose();
    this.shadowGenerator = null;
    this.shadowCasters.clear();
    if (this.environmentTexture) {
      if (this.scene.environmentTexture === this.environmentTexture) {
        this.scene.environmentTexture = null;
      }
      this.environmentTexture.dispose();
      this.environmentTexture = null;
    }
    for (const ridge of this.ridgeMeshes) ridge.dispose(false, false);
    this.ridgeMeshes.length = 0;
    for (const mat of this.ridgeMaterials) mat.dispose(false, false);
    this.ridgeMaterials.length = 0;
    this.skyMesh.dispose(false, false);
    this.skyMaterial.dispose(false, false);
    this.sunLight.dispose();
    this.hemiLight.dispose();
  }
}
