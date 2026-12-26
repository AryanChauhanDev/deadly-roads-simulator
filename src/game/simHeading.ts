import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';

/**
 * Where the vehicle points now, from the pose physics has just written. The node's world matrix
 * is only refreshed when a frame is drawn, so between frames it still holds an older heading.
 */
export function forwardNowToRef(root: TransformNode, out: Vector3): Vector3 {
  const q = root.rotationQuaternion;
  if (!q) return out.copyFrom(root.forward);
  return out.set(2 * (q.x * q.z + q.w * q.y), 2 * (q.y * q.z - q.w * q.x), 1 - 2 * (q.x * q.x + q.y * q.y));
}
