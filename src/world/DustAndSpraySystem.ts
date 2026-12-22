import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Pooled wheel dust / spray (Milestone 3 hero-route fidelity).
 *
 * One CPU-simulated point cloud, one ShaderMaterial, one draw call.
 * Dry + fast = tan dust billowing behind the wheels, growing and thinning;
 * wet = pale spray kicked up in a tighter, heavier arc that falls back
 * fast. Emission scales with speed and slip; counts are hard-capped by
 * the quality option so Low presets stay cheap.
 *
 * Coordinates are LOCAL scene coordinates (floating origin). On rebase the
 * coordinator must call shiftBy(shiftDelta) (local positions move -delta).
 */

export interface DustAndSprayOptions {
  /** Hard particle cap. Default 700 (quality-scaled by caller). */
  maxParticles?: number;
  /** 0..1.5 emission multiplier from graphics preset. Default 1. */
  quality?: number;
}

const VERTEX_SHADER = `
precision highp float;
attribute vec3 position;
attribute vec4 color;
attribute float aSize;
uniform mat4 worldViewProjection;
uniform float uPixelScale;
varying vec4 vColor;
void main(void) {
  vColor = color;
  vec4 clip = worldViewProjection * vec4(position, 1.0);
  gl_Position = clip;
  float dist = max(1.0, clip.w);
  gl_PointSize = clamp(aSize * uPixelScale / dist, 1.0, 190.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;
varying vec4 vColor;
void main(void) {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv) * 2.0;
  float soft = smoothstep(1.0, 0.12, d);
  // Slightly lumpy puff instead of a perfect disc.
  float lump = 0.82 + 0.18 * sin(atan(uv.y, uv.x) * 3.0 + d * 4.0);
  float alpha = vColor.a * soft * lump;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(vColor.rgb, alpha);
}
`;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

export class DustAndSpraySystem {
  private readonly scene: Scene;
  private readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly maxParticles: number;
  private quality: number;

  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sizes: Float32Array;
  private readonly velocities: Float32Array;
  private readonly ages: Float32Array;
  private readonly lifes: Float32Array;
  private readonly startSizes: Float32Array;
  private readonly endSizes: Float32Array;
  private readonly peakAlphas: Float32Array;
  private readonly gravities: Float32Array;
  private head = 0;
  private emitAccumulator = 0;
  private rngState = 0x2f6e2b1;
  private disposed = false;

  constructor(scene: Scene, options: DustAndSprayOptions = {}) {
    this.scene = scene;
    this.maxParticles = Math.max(64, Math.floor(options.maxParticles ?? 700));
    this.quality = clamp(options.quality ?? 1, 0, 1.5);

    const n = this.maxParticles;
    this.positions = new Float32Array(n * 3);
    this.colors = new Float32Array(n * 4);
    this.sizes = new Float32Array(n);
    this.velocities = new Float32Array(n * 3);
    this.ages = new Float32Array(n).fill(Number.POSITIVE_INFINITY);
    this.lifes = new Float32Array(n).fill(1);
    this.startSizes = new Float32Array(n);
    this.endSizes = new Float32Array(n);
    this.peakAlphas = new Float32Array(n);
    this.gravities = new Float32Array(n);
    for (let i = 0; i < n; i++) this.positions[i * 3 + 1] = -10000;

    const vertexData = new VertexData();
    vertexData.positions = this.positions;
    vertexData.colors = this.colors;
    // Point rendering needs an index buffer in Babylon; identity indices.
    vertexData.indices = Array.from({ length: n }, (_, i) => i);

    this.mesh = new Mesh('wheel-dust-spray', scene);
    vertexData.applyToMesh(this.mesh, true);
    this.mesh.setVerticesData('aSize', this.sizes, true, 1);
    this.mesh.hasVertexAlpha = true;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.metadata = { castShadow: false, heroRouteDetail: 'dustSpray' };

    this.material = new ShaderMaterial(
      'mat-wheel-dust-spray',
      scene,
      { vertexSource: VERTEX_SHADER, fragmentSource: FRAGMENT_SHADER },
      {
        attributes: ['position', 'color', 'aSize'],
        uniforms: ['worldViewProjection', 'uPixelScale'],
        needAlphaBlending: true,
        needAlphaTesting: false,
      },
    );
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    this.material.pointsCloud = true;
    this.material.setFloat('uPixelScale', 900);
    this.mesh.material = this.material;
    // Keep in rendering group 0 so dust/spray respects scene depth occlusion.
    this.mesh.renderingGroupId = 0;
  }

  public setQuality(quality: number): void {
    this.quality = clamp(quality, 0, 1.5);
  }

  private rand(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) | 0;
    return ((this.rngState >>> 0) % 100000) / 100000;
  }

  /**
   * Emit + simulate. `pos` is one LOCAL contact point or an array of wheel
   * contact points. headingRad is vehicle yaw (+Z forward). wetness 0..1
   * blends dust -> spray. slipRatio optional (wheelspin throws more).
   */
  public update(
    dt: number,
    pos: { x: number; y: number; z: number } | ReadonlyArray<{ x: number; y: number; z: number }>,
    headingRad: number,
    speedMps: number,
    wetness: number,
    slipRatio = 0,
  ): void {
    if (this.disposed) return;
    const safeDt = clamp(dt, 0, 0.1);
    const wet = clamp01(wetness);
    const slip = clamp01(Math.abs(slipRatio));
    const speed = Math.abs(speedMps);
    const points = Array.isArray(pos) ? pos : [pos];

    // --- Emission -------------------------------------------------------
    // Dust needs speed; spray also throws at crawl when wheels churn.
    const drive = clamp01((speed - 1.2) / 10) + slip * 0.55;
    const rate = this.quality * drive * (wet > 0.45 ? 175 : 150);
    this.emitAccumulator += rate * safeDt;
    let toEmit = Math.floor(this.emitAccumulator);
    this.emitAccumulator -= toEmit;
    const fwdX = Math.sin(headingRad);
    const fwdZ = Math.cos(headingRad);
    const rightX = fwdZ;
    const rightZ = -fwdX;
    const backward = speedMps >= 0 ? -1 : 1;

    while (toEmit-- > 0 && points.length > 0) {
      const p = points[Math.floor(this.rand() * points.length)];
      const i = this.head;
      this.head = (this.head + 1) % this.maxParticles;
      const o = i * 3;
      const jitter = 0.32;
      this.positions[o] = p.x + (this.rand() - 0.5) * jitter;
      this.positions[o + 1] = p.y + 0.12 + this.rand() * 0.22;
      this.positions[o + 2] = p.z + (this.rand() - 0.5) * jitter;

      const throwBack = (0.8 + speed * 0.32 + slip * 2.6) * (0.55 + this.rand() * 0.8);
      const side = (this.rand() - 0.5) * (1.1 + slip * 1.6);
      const up = wet > 0.45
        ? 1.4 + this.rand() * 2.3 + slip * 1.8 // spray arc
        : 0.45 + this.rand() * 1.05 + slip * 0.9; // dust billow
      this.velocities[o] = fwdX * backward * throwBack + rightX * side;
      this.velocities[o + 1] = up;
      this.velocities[o + 2] = fwdZ * backward * throwBack + rightZ * side;

      this.ages[i] = 0;
      this.lifes[i] = wet > 0.45 ? 0.55 + this.rand() * 0.6 : 1.15 + this.rand() * 1.5;
      this.startSizes[i] = wet > 0.45 ? 0.22 + this.rand() * 0.3 : 0.45 + this.rand() * 0.55;
      this.endSizes[i] = wet > 0.45 ? 0.8 + this.rand() * 0.7 : 2.0 + this.rand() * 1.7;
      this.peakAlphas[i] = (wet > 0.45 ? 0.38 : 0.27) * (0.6 + drive * 0.6);
      this.gravities[i] = wet > 0.45 ? -6.4 : -0.55; // dust hangs, spray falls

      const c = i * 4;
      if (wet > 0.45) {
        // Pale grey-blue spray with a muddy tint at the root.
        const mud = this.rand() * 0.35;
        this.colors[c] = 0.78 - mud * 0.4;
        this.colors[c + 1] = 0.82 - mud * 0.32;
        this.colors[c + 2] = 0.86 - mud * 0.42;
      } else {
        // Warm Himalayan road dust, sun-bleached.
        const tone = 0.85 + this.rand() * 0.3;
        this.colors[c] = 0.72 * tone;
        this.colors[c + 1] = 0.62 * tone;
        this.colors[c + 2] = 0.48 * tone;
      }
      this.colors[c + 3] = 0;
      this.sizes[i] = this.startSizes[i];
    }

    // --- Simulation -----------------------------------------------------
    let anyAlive = false;
    for (let i = 0; i < this.maxParticles; i++) {
      if (!Number.isFinite(this.ages[i])) continue;
      this.ages[i] += safeDt;
      const t = this.ages[i] / this.lifes[i];
      const c = i * 4;
      if (t >= 1) {
        this.ages[i] = Number.POSITIVE_INFINITY;
        this.colors[c + 3] = 0;
        this.positions[i * 3 + 1] = -10000;
        continue;
      }
      anyAlive = true;
      const o = i * 3;
      const drag = Math.exp(-safeDt * (this.gravities[i] < -2 ? 0.7 : 1.35));
      this.velocities[o] *= drag;
      this.velocities[o + 2] *= drag;
      this.velocities[o + 1] = this.velocities[o + 1] * drag + this.gravities[i] * safeDt;
      this.positions[o] += this.velocities[o] * safeDt;
      this.positions[o + 1] += this.velocities[o + 1] * safeDt;
      this.positions[o + 2] += this.velocities[o + 2] * safeDt;
      // Envelope: quick in, long out.
      const envelope = Math.min(1, t * 6) * (1 - t) * (1 - t * 0.35);
      this.colors[c + 3] = this.peakAlphas[i] * envelope;
      this.sizes[i] = this.startSizes[i] + (this.endSizes[i] - this.startSizes[i]) * Math.sqrt(t);
    }

    if (anyAlive || toEmit >= 0) {
      const engine = this.scene.getEngine();
      const height = engine.getRenderHeight(true);
      // Point size in world units -> pixels (approx 60 deg vertical fov).
      this.material.setFloat('uPixelScale', height * 0.92);
      this.mesh.updateVerticesData('position', this.positions, false, false);
      this.mesh.updateVerticesData('color', this.colors, false, false);
      this.mesh.updateVerticesData('aSize', this.sizes, false, false);
    }
  }

  /**
   * One-shot burst for rockfall impacts / landslide debris / landing
   * thumps: radial tan-grey dust cloud at a LOCAL position. Simulated by
   * the same pool; call update() per frame as usual to advance it.
   */
  public burst(
    pos: { x: number; y: number; z: number },
    count = 42,
    strength = 1,
  ): void {
    if (this.disposed) return;
    const n = Math.max(0, Math.min(this.maxParticles, Math.floor(count * this.quality)));
    for (let k = 0; k < n; k++) {
      const i = this.head;
      this.head = (this.head + 1) % this.maxParticles;
      const o = i * 3;
      const ang = this.rand() * Math.PI * 2;
      const rad = this.rand() * 1.6 * strength;
      this.positions[o] = pos.x + Math.cos(ang) * rad;
      this.positions[o + 1] = pos.y + this.rand() * 0.8;
      this.positions[o + 2] = pos.z + Math.sin(ang) * rad;
      const out = (1.2 + this.rand() * 3.2) * strength;
      this.velocities[o] = Math.cos(ang) * out;
      this.velocities[o + 1] = 0.8 + this.rand() * 2.4 * strength;
      this.velocities[o + 2] = Math.sin(ang) * out;
      this.ages[i] = 0;
      this.lifes[i] = 1.3 + this.rand() * 1.6;
      this.startSizes[i] = 0.7 + this.rand() * 0.8;
      this.endSizes[i] = 2.6 + this.rand() * 2.2;
      this.peakAlphas[i] = 0.3;
      this.gravities[i] = -0.45;
      const c = i * 4;
      const tone = 0.8 + this.rand() * 0.35;
      this.colors[c] = 0.62 * tone;
      this.colors[c + 1] = 0.56 * tone;
      this.colors[c + 2] = 0.47 * tone;
      this.colors[c + 3] = 0;
      this.sizes[i] = this.startSizes[i];
    }
  }

  /** Floating-origin rebase: local positions move by -delta. */
  public shiftBy(delta: { x: number; y: number; z: number }): void {
    for (let i = 0; i < this.maxParticles; i++) {
      if (!Number.isFinite(this.ages[i])) continue;
      this.positions[i * 3] -= delta.x;
      this.positions[i * 3 + 1] -= delta.y;
      this.positions[i * 3 + 2] -= delta.z;
    }
    this.mesh.updateVerticesData('position', this.positions, false, false);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.dispose(false, false);
    this.material.dispose(false, false);
  }
}
