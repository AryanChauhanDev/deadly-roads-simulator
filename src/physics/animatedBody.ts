import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsPrestepType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';

/** Nothing on the road moves this fast: a longer way is a change of place, not a drive. */
const JUMP_MS = 70;

const move = new Vector3();
const turn = new Quaternion();

/** Puts a body in a new place at rest, now rather than at the next physics step. */
export function placeAnimatedBody(body: PhysicsBody, position: Vector3, rotation: Quaternion): void {
  const node = body.transformNode;
  node.position.copyFrom(position);
  (node.rotationQuaternion ??= new Quaternion()).copyFrom(rotation);
  body.disablePreStep = true;
  body.setPrestepType(PhysicsPrestepType.TELEPORT);
  const plugin = node.getScene().getPhysicsEngine()?.getPhysicsPlugin() as HavokPlugin | undefined;
  plugin?.setPhysicsBodyTransformation(body, node);
  body.setLinearVelocity(Vector3.ZeroReadOnly);
  body.setAngularVelocity(Vector3.ZeroReadOnly);
}

/**
 * Carries a body to where its own driver puts it `dt` seconds from now, at the speed that takes.
 * Havok's own "set target" covers the way in a single physics step, however long the driver took
 * over it, and hits whatever stands there that many times too fast.
 */
export function driveAnimatedBody(body: PhysicsBody, position: Vector3, rotation: Quaternion, dt: number): void {
  const node = body.transformNode;
  position.subtractToRef(node.position, move).scaleInPlace(1 / dt);
  if (move.length() > JUMP_MS || !node.rotationQuaternion) {
    placeAnimatedBody(body, position, rotation);
    return;
  }
  body.disablePreStep = true;
  body.setLinearVelocity(move);
  rotation.multiplyToRef(Quaternion.Inverse(node.rotationQuaternion), turn);
  if (turn.w < 0) turn.scaleInPlace(-1);
  const sinHalf = Math.hypot(turn.x, turn.y, turn.z);
  const rate = sinHalf > 1e-9 ? (2 * Math.atan2(sinHalf, turn.w)) / sinHalf / dt : 0;
  body.setAngularVelocity(move.set(turn.x * rate, turn.y * rate, turn.z * rate));
}
