import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import type { Scene } from '@babylonjs/core/scene';
import type { EventBus } from '../engine/index.ts';
import {
  localToWorld,
  vec3Add,
  vec3Length,
  worldToLocal,
  type Vec3,
  type WorldOriginState,
} from '../schemas/index.ts';

interface TrackedNodeEntry {
  node: TransformNode;
  body: PhysicsBody | null;
}

export interface FloatingOriginOptions {
  initialOriginOffset?: Vec3;
  rebaseThresholdM?: number;
  eventBus?: EventBus;
  scene?: Scene;
}

/**
 * Keeps Babylon Scene and Havok Physics coordinates within ~500 m of (0,0,0)
 * to eliminate FP32 vertex/physics jitter on long Himalayan routes.
 * On rebase, shifts static terrain chunk TransformNodes + dynamic bodies + cameras
 * by -shiftDelta and sets body.disablePreStep = false for 1 physics step so Havok
 * static and dynamic colliders stay 100% synchronized with visual meshes.
 */
export class FloatingOriginManager {
  private state: WorldOriginState;
  private readonly eventBus?: EventBus;
  private readonly scene?: Scene;
  private readonly staticChunks = new Map<TransformNode, TrackedNodeEntry>();
  private readonly dynamicNodes = new Map<TransformNode, TrackedNodeEntry>();
  private readonly shiftListeners = new Set<(shiftDelta: Vec3) => void>();
  private readonly pendingPreStepReset = new Set<PhysicsBody>();
  private afterPhysicsObserver: Observer<Scene> | null = null;

  constructor(options: FloatingOriginOptions = {}) {
    this.state = {
      originOffset: { ...(options.initialOriginOffset ?? { x: 0, y: 2840, z: 0 }) },
      rebaseCount: 0,
      rebaseThresholdM: options.rebaseThresholdM ?? 500,
    };
    this.eventBus = options.eventBus;
    this.scene = options.scene;

    if (this.scene) {
      this.afterPhysicsObserver = this.scene.onAfterPhysicsObservable.add(() => {
        this.flushPendingPreStepResets();
      });
    }
  }

  public getState(): WorldOriginState {
    return {
      originOffset: { ...this.state.originOffset },
      rebaseCount: this.state.rebaseCount,
      rebaseThresholdM: this.state.rebaseThresholdM,
    };
  }

  public getOriginOffset(): Vec3 {
    return { ...this.state.originOffset };
  }

  public worldToLocal(worldPos: Vec3): Vec3 {
    return worldToLocal(worldPos, this.state.originOffset);
  }

  public localToWorld(localPos: Vec3): Vec3 {
    return localToWorld(localPos, this.state.originOffset);
  }

  public registerStaticChunk(node: TransformNode, body?: PhysicsBody | null): () => void {
    this.staticChunks.set(node, { node, body: body ?? null });
    return () => {
      this.staticChunks.delete(node);
      if (body) this.pendingPreStepReset.delete(body);
    };
  }

  public registerDynamicNode(node: TransformNode, body?: PhysicsBody | null): () => void {
    this.dynamicNodes.set(node, { node, body: body ?? null });
    return () => {
      this.dynamicNodes.delete(node);
      if (body) this.pendingPreStepReset.delete(body);
    };
  }

  public onShift(listener: (shiftDelta: Vec3) => void): () => void {
    this.shiftListeners.add(listener);
    return () => {
      this.shiftListeners.delete(listener);
    };
  }

  /**
   * Checks player local position; if distance from local origin exceeds rebaseThresholdM (500 m),
   * performs an atomic origin rebase and returns the applied shiftDelta, else null.
   */
  public checkAndRebase(playerLocalPos: Vec3): Vec3 | null {
    const dist = vec3Length(playerLocalPos);
    if (dist <= this.state.rebaseThresholdM) {
      return null;
    }
    return this.forceRebase(playerLocalPos);
  }

  public forceRebase(shiftDelta: Vec3): Vec3 {
    const delta: Vec3 = { x: shiftDelta.x, y: shiftDelta.y, z: shiftDelta.z };
    this.state = {
      ...this.state,
      originOffset: vec3Add(this.state.originOffset, delta),
      rebaseCount: this.state.rebaseCount + 1,
    };

    const deltaVec = new Vector3(delta.x, delta.y, delta.z);

    // 1. Shift static terrain chunk TransformNodes + refresh frozen matrices/bounds + re-sync static Havok bodies for 1 frame
    for (const entry of this.staticChunks.values()) {
      this.shiftNodeTree(entry.node, deltaVec);
      if (entry.body) this.syncBody(entry.body, entry.node);
    }

    // 2. Shift dynamic/animated TransformNodes + refresh frozen matrices/bounds + re-sync Havok bodies for 1 frame
    for (const entry of this.dynamicNodes.values()) {
      this.shiftNodeTree(entry.node, deltaVec);
      if (entry.body) this.syncBody(entry.body, entry.node);
    }

    // 3. Notify registered shift callbacks (cameras, particle systems, etc.)
    for (const listener of [...this.shiftListeners]) {
      listener(delta);
    }

    // 4. Emit typed EventBus notification for Milestones C, D, E
    this.eventBus?.emit('origin:rebase', {
      shiftDelta: delta,
      newOriginOffset: { ...this.state.originOffset },
      rebaseCount: this.state.rebaseCount,
    });

    return delta;
  }

  /**
   * Moves the collider with its node now, not at the next physics step: wheel
   * rays are cast before that step and would hit ground left at the old origin.
   */
  private syncBody(body: PhysicsBody, node: TransformNode): void {
    body.disablePreStep = false;
    this.pendingPreStepReset.add(body);
    const engine = this.scene?.getPhysicsEngine?.();
    if (engine?.getPluginVersion() === 2) {
      (engine.getPhysicsPlugin() as HavokPlugin).setPhysicsBodyTransformation(body, node);
    }
  }

  /**
   * Shifts a root TransformNode by `-deltaVec` and properly refreshes world
   * matrices and world bounding info on the root AND all descendants — even
   * when frozen (`freezeWorldMatrix()` makes `computeWorldMatrix(true)` a
   * no-op in Babylon 9 unless unfrozen first). Re-freezes nodes that were
   * previously frozen in top-down order.
   */
  private shiftNodeTree(root: TransformNode, deltaVec: Vector3): void {
    const descendants =
      typeof root.getDescendants === 'function' ? root.getDescendants(false) : [];
    const nodes: TransformNode[] = [root];
    for (const d of descendants) {
      if (d && typeof (d as TransformNode).computeWorldMatrix === 'function') {
        nodes.push(d as TransformNode);
      }
    }

    const wasFrozen: boolean[] = nodes.map((n) => Boolean(n.isWorldMatrixFrozen));
    for (let i = 0; i < nodes.length; i++) {
      if (wasFrozen[i] && typeof nodes[i].unfreezeWorldMatrix === 'function') {
        nodes[i].unfreezeWorldMatrix();
      }
    }

    root.position.subtractInPlace(deltaVec);

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const worldMatrix = node.computeWorldMatrix(true);
      const withBounds = node as unknown as {
        getBoundingInfo?: () => { update?: (m: unknown) => void } | null;
      };
      if (typeof withBounds.getBoundingInfo === 'function') {
        const bi = withBounds.getBoundingInfo();
        bi?.update?.(worldMatrix);
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      if (wasFrozen[i] && typeof nodes[i].freezeWorldMatrix === 'function') {
        nodes[i].freezeWorldMatrix();
      }
    }
  }

  /**
   * Restores disablePreStep = true on bodies shifted during the previous rebase
   * after Havok executes the synchronization step.
   */
  public flushPendingPreStepResets(): void {
    if (this.pendingPreStepReset.size === 0) return;
    for (const body of this.pendingPreStepReset) {
      body.disablePreStep = true;
    }
    this.pendingPreStepReset.clear();
  }

  public resetOrigin(newOriginOffset: Vec3): void {
    const prev = this.state.originOffset;
    const shiftDelta: Vec3 = {
      x: newOriginOffset.x - prev.x,
      y: newOriginOffset.y - prev.y,
      z: newOriginOffset.z - prev.z,
    };
    this.forceRebase(shiftDelta);
  }

  public dispose(): void {
    if (this.scene && this.afterPhysicsObserver) {
      this.scene.onAfterPhysicsObservable.remove(this.afterPhysicsObserver);
      this.afterPhysicsObserver = null;
    }
    this.staticChunks.clear();
    this.dynamicNodes.clear();
    this.shiftListeners.clear();
    this.pendingPreStepReset.clear();
  }
}
