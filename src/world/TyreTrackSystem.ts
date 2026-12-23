import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Pooled tyre-track ribbons (Milestone 3 hero-route fidelity).
 *
 * One dynamic mesh, one material, one draw call. Segments are laid as
 * ground-hugging quads behind each wheel contact point, ring-buffer pooled
 * (oldest overwritten), and fade out over ~75 s dry / ~140 s wet via vertex
 * alpha. A procedural chevron tread alpha texture (original, drawn on a
 * canvas) breaks up the ribbon so it reads as tread churn, not a painted
 * stripe. Darker/wider with slip and wetness: slow wheelspin in mud digs
 * the darkest marks, fast dry rolling leaves faint dust scuffs.
 *
 * Coordinates are LOCAL scene coordinates (floating origin). On rebase the
 * coordinator must call shiftBy(shiftDelta) with the same delta passed to
 * FloatingOriginManager listeners (local positions move by -delta).
 */

export interface TyreTrackOptions {
  /** Hard cap on pooled segments across all wheels. Default 900. */
  maxSegments?: number;
  /** Track width in metres at zero slip. Default 0.36. */
  trackWidthM?: number;
  /** Seconds a dry track stays visible. Default 75. */
  fadeSeconds?: number;
}

interface WheelTrail {
  x: number;
  y: number;
  z: number;
  active: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

export class TyreTrackSystem {
  private readonly mesh: Mesh;
  private readonly material: PBRMaterial;
  private readonly texture: DynamicTexture;
  private readonly maxSegments: number;
  private readonly trackWidthM: number;
  private readonly fadeSeconds: number;

  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly ages: Float32Array;
  private readonly strengths: Float32Array;
  private head = 0;
  private filled = 0;
  private wetness = 0;
  private dirty = false;
  private disposed = false;
  private readonly wheels: WheelTrail[] = [];

  constructor(scene: Scene, options: TyreTrackOptions = {}) {
    this.maxSegments = Math.max(64, Math.floor(options.maxSegments ?? 900));
    this.trackWidthM = options.trackWidthM ?? 0.36;
    this.fadeSeconds = options.fadeSeconds ?? 75;

    this.positions = new Float32Array(this.maxSegments * 4 * 3);
    this.colors = new Float32Array(this.maxSegments * 4 * 4);
    this.ages = new Float32Array(this.maxSegments).fill(Number.POSITIVE_INFINITY);
    this.strengths = new Float32Array(this.maxSegments);

    const uvs = new Float32Array(this.maxSegments * 4 * 2);
    const indices = new Uint32Array(this.maxSegments * 6);
    for (let s = 0; s < this.maxSegments; s++) {
      const v = s * 4;
      // u across the tread, v along travel (chevron repeat per segment).
      uvs.set([0, 0, 1, 0, 1, 1, 0, 1], v * 2);
      indices.set([v, v + 1, v + 2, v, v + 2, v + 3], s * 6);
      // Park unused quads far below ground with zero alpha.
      for (let k = 0; k < 4; k++) this.positions[(v + k) * 3 + 1] = -10000;
    }
    const normals = new Float32Array(this.maxSegments * 4 * 3);
    for (let i = 0; i < this.maxSegments * 4; i++) normals[i * 3 + 1] = 1;

    const vertexData = new VertexData();
    vertexData.positions = this.positions;
    vertexData.normals = normals;
    vertexData.uvs = uvs;
    vertexData.colors = this.colors;
    vertexData.indices = indices;

    this.mesh = new Mesh('tyre-tracks', scene);
    vertexData.applyToMesh(this.mesh, true);
    this.mesh.hasVertexAlpha = true;
    this.mesh.isPickable = false;
    this.mesh.receiveShadows = false;
    this.mesh.alwaysSelectAsActiveMesh = true; // bounds span the whole trail
    this.mesh.metadata = { castShadow: false, heroRouteDetail: 'tyreTracks' };

    // Original procedural chevron tread: two angled lug rows + soft edges.
    this.texture = new DynamicTexture('tex-tyre-tread-alpha', { width: 64, height: 64 }, scene, false);
    const ctx = this.texture.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 64, 64);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(4, 0, 56, 64); // churned base wash
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    for (let row = 0; row < 2; row++) {
      const y = row * 32;
      ctx.save();
      ctx.translate(32, y + 16);
      ctx.rotate(0.5);
      ctx.fillRect(-30, -6, 26, 11);
      ctx.restore();
      ctx.save();
      ctx.translate(32, y + 16);
      ctx.rotate(-0.5);
      ctx.fillRect(4, -6, 26, 11);
      ctx.restore();
    }
    // Feather the lateral edges so ribbons never show a hard cut line.
    const grad = ctx.createLinearGradient(0, 0, 64, 0);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.16, 'rgba(0,0,0,0)');
    grad.addColorStop(0.84, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    ctx.globalCompositeOperation = 'source-over';
    this.texture.hasAlpha = true;
    this.texture.wrapU = Texture.CLAMP_ADDRESSMODE;
    this.texture.wrapV = Texture.WRAP_ADDRESSMODE;
    this.texture.update(false);

    this.material = new PBRMaterial('mat-tyre-tracks', scene);
    this.material.albedoTexture = this.texture;
    this.material.useAlphaFromAlbedoTexture = true;
    this.material.albedoColor = new Color3(0.16, 0.12, 0.09);
    this.material.metallic = 0;
    this.material.roughness = 0.72;
    this.material.specularIntensity = 0.35;
    this.material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.material.backFaceCulling = false;
    // Sit on the road without z-fighting; no depth write so overlapping
    // churn blends instead of clipping.
    this.material.zOffset = -2;
    this.material.disableDepthWrite = true;
    this.mesh.material = this.material;
    // Keep in rendering group 0 so Babylon depth-tests against the truck/cab/hood
    // instead of clearing the depth buffer and painting tracks on top of the vehicle.
    this.mesh.renderingGroupId = 0;
  }

  public setWetness(wetness: number): void {
    this.wetness = clamp01(wetness);
    const w = this.wetness;
    // Wet mud: near-black brown, glossy film; dry: pale dust scuff.
    this.material.albedoColor.set(
      0.3 - w * 0.19,
      0.24 - w * 0.15,
      0.18 - w * 0.11,
    );
    this.material.roughness = 0.85 - w * 0.55;
    this.material.specularIntensity = 0.25 + w * 0.65;
  }

  /**
   * Lay/fade tracks. `wheelWorldPositions` are LOCAL scene contact points
   * (one per wheel, stable order). headingRad is vehicle yaw (atan2 style,
   * +Z forward). slipRatio 0..1 (wheelspin/slide intensity).
   */
  public update(
    dt: number,
    wheelWorldPositions: ReadonlyArray<{ x: number; y: number; z: number }>,
    headingRad: number,
    speedMps: number,
    slipRatio: number,
  ): void {
    if (this.disposed) return;
    const safeDt = clamp(dt, 0, 0.25);
    const slip = clamp01(Math.abs(slipRatio));
    const speed = Math.abs(speedMps);

    // Age + fade existing segments (alpha only; positions are static).
    const life = this.fadeSeconds * (1 + this.wetness * 0.9);
    let alphaDirty = false;
    for (let s = 0; s < this.filled; s++) {
      if (!Number.isFinite(this.ages[s])) continue;
      this.ages[s] += safeDt;
      const fade = clamp01(1 - this.ages[s] / life);
      const alpha = this.strengths[s] * fade * fade;
      const base = s * 16;
      if (Math.abs(this.colors[base + 3] - alpha) > 0.004) {
        for (let k = 0; k < 4; k++) this.colors[base + k * 4 + 3] = alpha;
        alphaDirty = true;
      }
      if (fade <= 0) this.ages[s] = Number.POSITIVE_INFINITY;
    }

    const emitStep = slip > 0.35 ? 0.34 : 0.55;
    // Slow churn / slip / wet ground digs darkest; fast dry rolling is faint.
    const strength = clamp01(
      0.22 + this.wetness * 0.45 + slip * 0.5 + clamp01(1 - speed / 9) * 0.18,
    );
    const width = this.trackWidthM * (1 + slip * 0.55);
    const fwdX = Math.sin(headingRad);
    const fwdZ = Math.cos(headingRad);

    for (let i = 0; i < wheelWorldPositions.length; i++) {
      const p = wheelWorldPositions[i];
      let trail = this.wheels[i];
      if (!trail) {
        trail = { x: p.x, y: p.y, z: p.z, active: false };
        this.wheels[i] = trail;
      }
      if (!trail.active) {
        trail.x = p.x; trail.y = p.y; trail.z = p.z; trail.active = true;
        continue;
      }
      const dx = p.x - trail.x;
      const dy = Math.abs(p.y - trail.y);
      const dz = p.z - trail.z;
      const dist = Math.hypot(dx, dz);
      if (dist < emitStep) continue;
      if (dist > 14 || dy > dist * 0.85 + 0.35 || dy > 2.2) {
        // Teleport, respawn, or steep cliff fall: restart the trail instead of
        // stretching vertical tyre-tread curtains up cliffs or across the void.
        trail.x = p.x; trail.y = p.y; trail.z = p.z;
        continue;
      }
      // Lateral axis from actual travel direction (falls back to heading),
      // so sliding wheels smear sideways like real mud.
      let latX = -dz / dist;
      let latZ = dx / dist;
      if (Math.abs(latX * fwdZ - latZ * fwdX) < 0.05) {
        latX = fwdZ;
        latZ = -fwdX;
      }
      const hw = width * 0.5;
      const lift = 0.035;
      const s = this.head;
      this.head = (this.head + 1) % this.maxSegments;
      this.filled = Math.min(this.maxSegments, this.filled + 1);
      const v = s * 4;
      const shade = 0.82 + ((s * 37) % 10) * 0.035;
      const corners: Array<[number, number, number]> = [
        [trail.x - latX * hw, trail.y + lift, trail.z - latZ * hw],
        [trail.x + latX * hw, trail.y + lift, trail.z + latZ * hw],
        [p.x + latX * hw, p.y + lift, p.z + latZ * hw],
        [p.x - latX * hw, p.y + lift, p.z - latZ * hw],
      ];
      for (let k = 0; k < 4; k++) {
        this.positions[(v + k) * 3] = corners[k][0];
        this.positions[(v + k) * 3 + 1] = corners[k][1];
        this.positions[(v + k) * 3 + 2] = corners[k][2];
        const c = (v + k) * 4;
        this.colors[c] = shade;
        this.colors[c + 1] = shade * 0.96;
        this.colors[c + 2] = shade * 0.92;
        this.colors[c + 3] = strength;
      }
      this.ages[s] = 0;
      this.strengths[s] = strength;
      this.dirty = true;
      trail.x = p.x; trail.y = p.y; trail.z = p.z;
    }

    if (this.dirty) {
      this.mesh.updateVerticesData('position', this.positions, false, false);
      this.dirty = false;
      alphaDirty = true;
    }
    if (alphaDirty) {
      this.mesh.updateVerticesData('color', this.colors, false, false);
    }
  }

  /** Floating-origin rebase: local positions move by -delta. */
  public shiftBy(delta: { x: number; y: number; z: number }): void {
    for (let s = 0; s < this.filled; s++) {
      for (let k = 0; k < 4; k++) {
        const o = (s * 4 + k) * 3;
        this.positions[o] -= delta.x;
        this.positions[o + 1] -= delta.y;
        this.positions[o + 2] -= delta.z;
      }
    }
    for (const trail of this.wheels) {
      trail.x -= delta.x;
      trail.y -= delta.y;
      trail.z -= delta.z;
    }
    if (this.filled > 0) {
      this.mesh.updateVerticesData('position', this.positions, false, false);
    }
  }

  public clear(): void {
    this.filled = 0;
    this.head = 0;
    this.ages.fill(Number.POSITIVE_INFINITY);
    this.colors.fill(0);
    for (const trail of this.wheels) trail.active = false;
    this.mesh.updateVerticesData('color', this.colors, false, false);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.dispose(false, false);
    this.material.dispose(false, false);
    this.texture.dispose();
  }
}
