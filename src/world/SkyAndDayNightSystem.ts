import { softwareRaster } from '../engine/SoftwareRaster.ts';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { Scene } from '@babylonjs/core/scene';
import {
  GRAPHICS_PRESET_PROFILES,
  type GraphicsPresetProfile,
} from '../engine/index.ts';
import type { GraphicsPreset, RendererBackend, WeatherId } from '../schemas/index.ts';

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

float fbmClouds(vec3 dir) {
  vec3 p = dir * vec3(3.2, 6.5, 3.2) + vec3(uTime * 0.012, 0.0, uTime * 0.008);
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

  float rayleighT = pow(upFactor, 0.52);
  vec3 sky = mix(uHorizonColor, uZenithColor, rayleighT);

  if (elev < 0.0) {
    float downT = clamp(-elev * 3.2, 0.0, 1.0);
    sky = mix(uHorizonColor, uGroundColor, downT);
  }

  float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);

  float horizonBand = exp(-abs(elev) * 6.5);
  float sunAzimuthGlow = pow(sunCos, 3.0) * horizonBand * uGoldenGlow;
  sky += vec3(1.0, 0.48, 0.16) * sunAzimuthGlow * 0.55;

  float mieHalo = pow(sunCos, 10.0) * 0.35 + pow(sunCos, 64.0) * 0.65;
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

  if (elev > -0.05) {
    float cloudNoise = fbmClouds(dir / max(elev + 0.25, 0.25));
    float cloudCoverage = mix(0.62, 0.22, uOvercast);
    float cloudMask = smoothstep(cloudCoverage, cloudCoverage + 0.28, cloudNoise) * smoothstep(-0.04, 0.18, elev);
    vec3 cloudLit = mix(uHorizonColor * 0.95 + uSunColor * 0.22, uZenithColor * 0.55, uOvercast * 0.75);
    vec3 cloudDark = mix(uZenithColor * 0.65, uHorizonColor * 0.5, 0.5);
    vec3 cloudColor = mix(cloudDark, cloudLit, smoothstep(0.35, 0.8, cloudNoise));
    sky = mix(sky, cloudColor, cloudMask * mix(0.42, 0.92, uOvercast));
  }

  if (uLightningFlash > 0.001) {
    float flashGrad = 0.45 + 0.55 * smoothstep(-0.1, 0.7, elev);
    sky += vec3(0.75, 0.84, 1.0) * uLightningFlash * flashGrad * 0.95;
  }

  gl_FragColor = vec4(sky, 1.0);
}
`;

const SKY_VERTEX_SHADER_WGSL = `
attribute position : vec3<f32>;
varying vLocalDir : vec3<f32>;
uniform worldViewProjection : mat4x4<f32>;

@vertex
fn main(input : VertexInputs) -> FragmentInputs {
  vertexOutputs.vLocalDir = normalize(vertexInputs.position);
  vertexOutputs.position = uniforms.worldViewProjection * vec4<f32>(vertexInputs.position, 1.0);
}
`;

const SKY_FRAGMENT_SHADER_WGSL = `
uniform uSunDir : vec3<f32>;
uniform uZenithColor : vec3<f32>;
uniform uHorizonColor : vec3<f32>;
uniform uGroundColor : vec3<f32>;
uniform uSunColor : vec3<f32>;
uniform uOvercast : f32;
uniform uStarVisibility : f32;
uniform uMieStrength : f32;
uniform uGoldenGlow : f32;
uniform uLightningFlash : f32;
uniform uTime : f32;
varying vLocalDir : vec3<f32>;

fn hash31(seed : vec3<f32>) -> f32 {
  var p = fract(seed * vec3<f32>(443.8975, 397.2973, 491.1871));
  p = p + vec3<f32>(dot(p, p.yxz + vec3<f32>(19.19)));
  return fract((p.x + p.y) * p.z);
}

fn noise3(p : vec3<f32>) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (vec3<f32>(3.0) - 2.0 * f);
  let n000 = hash31(i);
  let n100 = hash31(i + vec3<f32>(1.0, 0.0, 0.0));
  let n010 = hash31(i + vec3<f32>(0.0, 1.0, 0.0));
  let n110 = hash31(i + vec3<f32>(1.0, 1.0, 0.0));
  let n001 = hash31(i + vec3<f32>(0.0, 0.0, 1.0));
  let n101 = hash31(i + vec3<f32>(1.0, 0.0, 1.0));
  let n011 = hash31(i + vec3<f32>(0.0, 1.0, 1.0));
  let n111 = hash31(i + vec3<f32>(1.0, 1.0, 1.0));
  let nx00 = mix(n000, n100, f.x);
  let nx10 = mix(n010, n110, f.x);
  let nx01 = mix(n001, n101, f.x);
  let nx11 = mix(n011, n111, f.x);
  let nxy0 = mix(nx00, nx10, f.y);
  let nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

fn fbmClouds(dir : vec3<f32>, time : f32) -> f32 {
  var p = dir * vec3<f32>(3.2, 6.5, 3.2) + vec3<f32>(time * 0.012, 0.0, time * 0.008);
  var sum = 0.0;
  var amp = 0.55;
  for (var i = 0; i < 4; i = i + 1) {
    sum = sum + amp * noise3(p);
    p = p * 2.07;
    amp = amp * 0.5;
  }
  return sum;
}

@fragment
fn main(input : FragmentInputs) -> FragmentOutputs {
  let dir = normalize(fragmentInputs.vLocalDir);
  let elev = dir.y;
  let upFactor = clamp(elev, 0.0, 1.0);
  let rayleighT = pow(upFactor, 0.52);
  var sky = mix(uniforms.uHorizonColor, uniforms.uZenithColor, rayleighT);

  if (elev < 0.0) {
    let downT = clamp(-elev * 3.2, 0.0, 1.0);
    sky = mix(uniforms.uHorizonColor, uniforms.uGroundColor, downT);
  }

  let sunCos = max(dot(dir, normalize(uniforms.uSunDir)), 0.0);
  let horizonBand = exp(-abs(elev) * 6.5);
  let sunAzimuthGlow = pow(sunCos, 3.0) * horizonBand * uniforms.uGoldenGlow;
  sky = sky + vec3<f32>(1.0, 0.48, 0.16) * sunAzimuthGlow * 0.55;

  let mieHalo = pow(sunCos, 10.0) * 0.35 + pow(sunCos, 64.0) * 0.65;
  let sunDisc = smoothstep(0.99935, 0.99985, sunCos);
  let clearMask = 1.0 - smoothstep(0.2, 0.92, uniforms.uOvercast);
  sky = sky + uniforms.uSunColor * (mieHalo * uniforms.uMieStrength * clearMask + sunDisc * 2.4 * clearMask);

  if (uniforms.uStarVisibility > 0.01 && elev > 0.0) {
    let starGrid = floor(dir * 260.0);
    let starRand = hash31(starGrid);
    if (starRand > 0.9945) {
      let cellCenter = normalize(starGrid + vec3<f32>(0.5));
      let angularDist = length(dir - cellCenter) * 260.0;
      let starCore = 1.0 - smoothstep(0.05, 0.45, angularDist);
      let twinkle = 0.72 + 0.28 * sin(uniforms.uTime * (2.0 + starRand * 5.0) + starRand * 62.8);
      let horizonFade = smoothstep(0.02, 0.28, elev);
      let starTint = mix(vec3<f32>(0.78, 0.86, 1.0), vec3<f32>(1.0, 0.92, 0.8), fract(starRand * 37.0));
      sky = sky + starTint * starCore * twinkle * horizonFade * uniforms.uStarVisibility * (1.0 - uniforms.uOvercast * 0.9) * 1.4;
    }
  }

  if (elev > -0.05) {
    let cloudNoise = fbmClouds(dir / max(elev + 0.25, 0.25), uniforms.uTime);
    let cloudCoverage = mix(0.62, 0.22, uniforms.uOvercast);
    let cloudMask = smoothstep(cloudCoverage, cloudCoverage + 0.28, cloudNoise) * smoothstep(-0.04, 0.18, elev);
    let cloudLit = mix(uniforms.uHorizonColor * 0.95 + uniforms.uSunColor * 0.22, uniforms.uZenithColor * 0.55, uniforms.uOvercast * 0.75);
    let cloudDark = mix(uniforms.uZenithColor * 0.65, uniforms.uHorizonColor * 0.5, 0.5);
    let cloudColor = mix(cloudDark, cloudLit, smoothstep(0.35, 0.8, cloudNoise));
    sky = mix(sky, cloudColor, cloudMask * mix(0.42, 0.92, uniforms.uOvercast));
  }

  if (uniforms.uLightningFlash > 0.001) {
    let flashGrad = 0.45 + 0.55 * smoothstep(-0.1, 0.7, elev);
    sky = sky + vec3<f32>(0.75, 0.84, 1.0) * uniforms.uLightningFlash * flashGrad * 0.95;
  }

  fragmentOutputs.color = vec4<f32>(sky, 1.0);
}
`;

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
  private readonly sunLight: DirectionalLight;
  private readonly hemiLight: HemisphericLight;

  private shadowGenerator: ShadowGenerator | CascadedShadowGenerator | null = null;
  private activeShadowKey = '';
  private readonly shadowCasters = new Set<{ mesh: AbstractMesh; includeDescendants: boolean }>();

  private readonly sunDirection = new Vector3(0.4, 0.75, 0.4).normalize();
  private readonly lightTowardSky = new Vector3(0.4, 0.75, 0.4).normalize();

  private elapsedSec = 0;
  private nightActive = false;
  private currentTimeHours = 9.5;

  private readonly cDayZenith = new Color3(0.12, 0.37, 0.67);
  private readonly cDayHorizon = new Color3(0.56, 0.77, 0.92);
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

  private readonly cSunNoon = new Color3(1.0, 0.97, 0.91);
  private readonly cSunGolden = new Color3(1.0, 0.61, 0.3);
  private readonly cMoonTint = new Color3(0.56, 0.71, 1.0);

  private readonly zenithColor = new Color3();
  private readonly horizonColor = new Color3();
  private readonly groundColor = new Color3();
  private readonly sunColor = new Color3();
  private readonly hemiSkyColor = new Color3();
  private readonly hemiGroundColor = new Color3();
  private readonly fogColor = new Color3();

  constructor(
    scene: Scene,
    initialPreset: GraphicsPreset = 'High',
    rendererBackend: RendererBackend = 'webgl2',
  ) {
    this.scene = scene;

    const usesWebGPU = rendererBackend === 'webgpu';
    this.skyMaterial = new ShaderMaterial(
      'mat-himalayan-sky',
      scene,
      usesWebGPU
        ? { vertexSource: SKY_VERTEX_SHADER_WGSL, fragmentSource: SKY_FRAGMENT_SHADER_WGSL }
        : { vertexSource: SKY_VERTEX_SHADER, fragmentSource: SKY_FRAGMENT_SHADER },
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
        shaderLanguage: usesWebGPU ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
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

    this.sunLight = new DirectionalLight('sun-directional-light', new Vector3(-0.4, -0.75, -0.4), scene);
    this.sunLight.intensity = 2.2;
    this.sunLight.shadowMinZ = 1;
    this.sunLight.shadowMaxZ = 220;

    this.hemiLight = new HemisphericLight('sky-hemi-light', new Vector3(0, 1, 0), scene);
    this.hemiLight.intensity = 0.8;

    this.syncShadowProfile(GRAPHICS_PRESET_PROFILES[initialPreset]);
    this.update({
      timeOfDayHours: 9.5,
      weather: 'clear',
      presetProfile: GRAPHICS_PRESET_PROFILES[initialPreset],
      dtS: 0,
    });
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
    const key = `${profile.shadowsEnabled}_${profile.shadowMapSize}_${profile.shadowCascadeCount}_${profile.shadowMaxDistanceM}`;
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

    const mapSize = softwareRaster(this.scene.getEngine()) ? Math.min(256, profile.shadowMapSize) : profile.shadowMapSize;
    if (profile.shadowCascadeCount >= 2) {
      const csm = new CascadedShadowGenerator(mapSize, this.sunLight);
      csm.numCascades = Math.min(4, Math.max(2, profile.shadowCascadeCount));
      csm.shadowMaxZ = profile.shadowMaxDistanceM;
      csm.lambda = 0.65;
      csm.bias = 0.004;
      csm.normalBias = 0.03;
      csm.stabilizeCascades = true;
      csm.autoCalcDepthBounds = false;
      this.shadowGenerator = csm;
    } else {
      const sg = new ShadowGenerator(mapSize, this.sunLight);
      sg.usePercentageCloserFiltering = true;
      sg.bias = 0.002;
      sg.normalBias = 0.025;
      this.sunLight.shadowOrthoScale = 0.35;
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
    const rawSunY = Math.sin(dayAngle) + 0.06;
    const sunX = Math.cos(dayAngle) * 0.88;
    const sunZ = -0.44;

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

    let sunIntensity = lerp(0.32, 2.55, dayWeight);
    let hemiIntensity = lerp(0.28, 0.88, dayWeight);
    let overcast = 0.08;
    let mieStrength = 0.85;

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

    const lightning = clamp01(input.lightningFlash ?? 0);
    Color3.LerpToRef(this.horizonColor, this.zenithColor, 0.35, this.hemiSkyColor);
    const gScale = 0.24 + 0.76 * dayWeight;
    this.hemiGroundColor.set(0.35 * gScale, 0.31 * gScale, 0.26 * gScale);
    this.fogColor.copyFrom(this.horizonColor);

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
  }

  public dispose(): void {
    this.shadowGenerator?.dispose();
    this.shadowGenerator = null;
    this.shadowCasters.clear();
    this.skyMesh.dispose(false, false);
    this.skyMaterial.dispose(false, false);
    this.sunLight.dispose();
    this.hemiLight.dispose();
  }
}
