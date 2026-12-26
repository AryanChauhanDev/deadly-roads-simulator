import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Vec3, VehicleDeformHit } from '../schemas/index.ts';
import { bendNormals, PanelDents } from './PanelDents.ts';
import type { DeformablePart, VehicleMeshBundle } from './VehicleMeshTypes.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class VehicleDeformationSystem {
  private readonly bundle: VehicleMeshBundle;
  private readonly workingBuffers = new Map<string, Float32Array>();
  private readonly madeNormals = new Map<string, Float32Array>();
  /** Built at the first hit: most drives end without one. */
  private readonly panels = new Map<DeformablePart, PanelDents>();

  constructor(bundle: VehicleMeshBundle) {
    this.bundle = bundle;
    for (const part of bundle.deformableParts) {
      if (part.modelBodyRoot) continue;
      this.workingBuffers.set(part.id, new Float32Array(part.originalPositions));
    }
  }

  public applyImpact(
    localPos: Vec3,
    localNormal: Vec3,
    impulse: number,
    windshieldHealth = 1.0,
  ): void {
    const effectiveImpulse = Math.max(0, impulse);
    if (effectiveImpulse >= 120) {
      const normLen = Math.hypot(localNormal.x, localNormal.y, localNormal.z);
      // Physics may report the contact from either body; metal is always pushed in.
      const inward = localNormal.x * localPos.x + localNormal.z * localPos.z > 0 ? -1 : 1;
      const nx = normLen > 1e-5 ? inward * localNormal.x / normLen : 0;
      const ny = normLen > 1e-5 ? inward * localNormal.y / normLen : 0;
      const nz = normLen > 1e-5 ? inward * localNormal.z / normLen : -1;

      const intensity = clamp((effectiveImpulse - 120) / 2800, 0.04, 1.0);
      const deformRadius = 0.75 + intensity * 1.15;
      const maxDentM = intensity * 0.28;

      const impactVec = new Vector3(localPos.x, localPos.y, localPos.z);

      for (const part of this.bundle.deformableParts) {
        if (part.modelBodyRoot) {
          let panel = this.panels.get(part);
          if (!panel) this.panels.set(part, (panel = new PanelDents(part.mesh, part.modelBodyRoot)));
          panel.dent(impactVec, new Vector3(nx, ny, nz), deformRadius, maxDentM * (0.65 + 0.55 * part.bendSensitivity));
        } else this.deformPart(part, impactVec, nx, ny, nz, deformRadius, maxDentM, intensity);
      }
    }

    this.updateWindshieldCracks(windshieldHealth);
  }

  private deformPart(
    part: DeformablePart,
    impactLocalToBody: Vector3,
    nx: number,
    ny: number,
    nz: number,
    deformRadius: number,
    maxDentM: number,
    intensity: number,
  ): void {
    const work = this.workingBuffers.get(part.id);
    if (!work) return;

    const partPos = part.mesh.position;
    const dxCenter = impactLocalToBody.x - partPos.x;
    const dyCenter = impactLocalToBody.y - partPos.y;
    const dzCenter = impactLocalToBody.z - partPos.z;
    const centerDistSq = dxCenter * dxCenter + dyCenter * dyCenter + dzCenter * dzCenter;

    // Quick bounding check so distant parts aren't iterated
    const maxReach = deformRadius + 2.8;
    if (centerDistSq > maxReach * maxReach) {
      return;
    }

    const before = Float32Array.from(work);
    let modified = false;
    const radiusSq = deformRadius * deformRadius;

    for (let i = 0; i < work.length; i += 3) {
      const vx = work[i] + partPos.x;
      const vy = work[i + 1] + partPos.y;
      const vz = work[i + 2] + partPos.z;

      const dx = vx - impactLocalToBody.x;
      const dy = vy - impactLocalToBody.y;
      const dz = vz - impactLocalToBody.z;
      const dSq = dx * dx + dy * dy + dz * dz;

      if (dSq < radiusSq) {
        const d = Math.sqrt(dSq);
        const falloff = 1 - d / deformRadius;
        const dent = maxDentM * falloff * falloff * (0.65 + 0.55 * part.bendSensitivity);

        // Apply deterministic inward crease displacement capped relative to original vertex
        const origX = part.originalPositions[i];
        const origY = part.originalPositions[i + 1];
        const origZ = part.originalPositions[i + 2];

        const nextX = work[i] + nx * dent;
        const nextY = work[i + 1] + ny * dent - dent * 0.12;
        const nextZ = work[i + 2] + nz * dent;

        const totalDisp = Math.hypot(nextX - origX, nextY - origY, nextZ - origZ);
        if (totalDisp <= 0.34) {
          work[i] = nextX;
          work[i + 1] = nextY;
          work[i + 2] = nextZ;
          modified = true;
        }
      }
    }

    if (modified) {
      part.mesh.updateVerticesData(VertexBuffer.PositionKind, work, true);
      const normals = part.mesh.getVerticesData(VertexBuffer.NormalKind);
      const indices = part.mesh.getIndices();
      if (normals && indices) {
        if (!this.madeNormals.has(part.id)) this.madeNormals.set(part.id, new Float32Array(normals));
        part.mesh.setVerticesData(VertexBuffer.NormalKind, bendNormals(before, work, indices, normals), true);
      }

      // Bend/tilt bumpers, mirrors, snorkel, exhausts proportionally
      if (part.bendSensitivity >= 0.35) {
        const tiltAmt = clamp(intensity * part.bendSensitivity * 0.24, 0, 0.28);
        part.mesh.rotation.z = clamp(
          part.mesh.rotation.z + (dxCenter >= 0 ? -tiltAmt : tiltAmt) * 0.5,
          part.originalLocalRot.z - 0.32,
          part.originalLocalRot.z + 0.32,
        );
        part.mesh.rotation.x = clamp(
          part.mesh.rotation.x + nz * tiltAmt * 0.45,
          part.originalLocalRot.x - 0.25,
          part.originalLocalRot.x + 0.25,
        );
        part.mesh.position.y = Math.max(
          part.originalLocalPos.y - 0.16,
          part.mesh.position.y - tiltAmt * 0.08,
        );
      }
    }
  }

  public updateWindshieldCracks(windshieldHealth: number): void {
    const overlay = this.bundle.windshieldOverlay;
    const damageRatio = clamp(1 - windshieldHealth, 0, 1);
    const level =
      damageRatio >= 0.78
        ? 4
        : damageRatio >= 0.55
          ? 3
          : damageRatio >= 0.32
            ? 2
            : damageRatio >= 0.14
              ? 1
              : 0;

    if (level === overlay.lastCrackLevel) {
      return;
    }
    overlay.lastCrackLevel = level;

    const ctx = overlay.texture.getContext();
    ctx.clearRect(0, 0, 512, 256);

    if (level > 0) {
      const centers: Array<[number, number]> = [
        [156, 118],
        [365, 96],
        [262, 168],
        [94, 72],
      ];
      for (let c = 0; c < level; c++) {
        const [cx, cy] = centers[c];
        const rayCount = 9 + c * 3;
        const maxLen = 48 + c * 28;
        ctx.strokeStyle = 'rgba(235, 245, 255, 0.82)';
        ctx.lineWidth = 1.6;
        for (let r = 0; r < rayCount; r++) {
          const ang = (r / rayCount) * Math.PI * 2 + c * 0.41;
          const len = maxLen * (0.55 + ((r * 37) % 10) / 20);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          const midX = cx + Math.cos(ang + 0.08) * len * 0.55;
          const midY = cy + Math.sin(ang + 0.08) * len * 0.55;
          ctx.lineTo(midX, midY);
          ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
          ctx.stroke();
        }
        // Concentric spiderweb rings
        for (let ring = 1; ring <= 2; ring++) {
          ctx.beginPath();
          ctx.arc(cx, cy, ring * (14 + c * 5), 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    overlay.texture.update();
  }

  public replayHits(hits: readonly VehicleDeformHit[], windshieldHealth: number): void {
    this.resetDeformation();
    for (const hit of hits) {
      this.applyImpact(hit.localPos, hit.localNormal, hit.impulse, windshieldHealth);
    }
    this.updateWindshieldCracks(windshieldHealth);
  }

  public resetDeformation(): void {
    for (const part of this.bundle.deformableParts) {
      if (part.modelBodyRoot) {
        this.panels.get(part)?.reset();
        continue;
      }
      const work = this.workingBuffers.get(part.id);
      if (work) {
        work.set(part.originalPositions);
        part.mesh.updateVerticesData(VertexBuffer.PositionKind, work, true);
      }
      const normals = this.madeNormals.get(part.id);
      if (normals) part.mesh.setVerticesData(VertexBuffer.NormalKind, new Float32Array(normals), true);
      part.mesh.position.copyFrom(part.originalLocalPos);
      part.mesh.rotation.copyFrom(part.originalLocalRot);
    }
    this.bundle.windshieldOverlay.lastCrackLevel = -1;
    this.updateWindshieldCracks(1.0);
  }
}
