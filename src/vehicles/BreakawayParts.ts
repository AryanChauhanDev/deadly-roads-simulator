import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { Vec3 } from '../schemas/index.ts';
import type { FloatingOriginManager } from '../world/FloatingOriginManager.ts';
import type { DeformablePart } from './VehicleMeshTypes.ts';

// Spawn only after the solver returns. Replaying a save restores the missing
// part, without launching fresh debris or changing the vehicle's world pose.
export class BreakawayParts {
  private readonly pending = new Set<DeformablePart>();
  private readonly debris: Array<() => void> = [];
  private readonly bumpers: DeformablePart[];

  constructor(parts: DeformablePart[], private origin: FloatingOriginManager, missing: readonly string[]) {
    this.bumpers = parts.filter(p => p.id === 'front-bumper' || p.id === 'rear-bumper');
    for (const part of this.bumpers) if (missing.includes(part.id)) part.mesh.setEnabled(false);
  }

  impact(point: Vec3, impulse: number): string | undefined {
    // Gameplay tuning in N s, pending calibration against vehicle-specific mounts.
    if (impulse < 14000) return;
    for (const part of this.bumpers) {
      const p = part.originalLocalPos;
      if (Math.abs(point.z - p.z) > 0.85 || Math.abs(point.y - p.y) > 0.85 ||
          Math.abs(point.x - p.x) > 1.55 || !part.mesh.isEnabled(false)) continue;
      part.mesh.setEnabled(false);
      this.pending.add(part);
      return part.id;
    }
    return undefined;
  }

  flush(velocity: Vec3): void {
    for (const part of this.pending) {
      const source = part.mesh;
      const scene = source.getScene();
      if (!scene.getPhysicsEngine()) continue;
      const loose = source.clone(source.name + '-loose', null, true);
      loose.parent = null;
      loose.makeGeometryUnique();
      loose.rotationQuaternion = Quaternion.Identity();
      source.computeWorldMatrix(true).decompose(loose.scaling, loose.rotationQuaternion, loose.position);
      loose.setEnabled(true);
      loose.computeWorldMatrix(true);
      const aggregate = new PhysicsAggregate(loose, PhysicsShapeType.BOX,
        {mass: 38, friction: 0.75, restitution: 0.12}, scene);
      aggregate.body.setLinearVelocity(new Vector3(velocity.x, velocity.y, velocity.z));
      const unregister = this.origin.registerDynamicNode(loose, aggregate.body);
      this.debris.push(() => {
        unregister();
        aggregate.dispose();
        loose.dispose();
      });
    }
    this.pending.clear();
  }

  repair(): void {
    this.dispose();
    for (const part of this.bumpers) part.mesh.setEnabled(true);
  }

  dispose(): void {
    this.pending.clear();
    for (const release of this.debris) release();
    this.debris.length = 0;
  }
}
