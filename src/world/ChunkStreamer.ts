import type { Vec3 } from '../schemas/index.ts';
import {
  CHUNK_SIZE_M,
  chunkIdFor,
  type BuiltTerrainChunk,
  type TerrainChunkBuilder,
} from './TerrainChunkBuilder.ts';

export interface ChunkStreamerOptions {
  activePhysicsRadiusM?: number;
  midLodRadiusM?: number;
  vistaRadiusM?: number;
  vegetationDensity?: number;
  /** Lowest density clamp; phones pass a lower floor than desktop. */
  vegetationFloor?: number;
}

/**
 * Streams 256 m Himalayan terrain chunks in a 650 m active physics/detail bubble (lodLevel = 0)
 * and 2,200 m vista bubble (lodLevel = 1 / 2), cleanly disposing out-of-range geometries and
 * Havok bodies to keep memory bounded.
 */
export class ChunkStreamer {
  private readonly builder: TerrainChunkBuilder;
  private readonly chunks = new Map<string, BuiltTerrainChunk>();
  private readonly activePhysicsRadiusM: number;
  private readonly midLodRadiusM: number;
  private readonly vistaRadiusM: number;
  private vegetationDensity: number;
  private readonly vegetationFloor: number;
  private cachedVertexCount = 0;
  private pendingTask?: ReturnType<typeof setTimeout>;
  private pendingPos?: Vec3;
  private pendingVel?: { x: number; z: number };
  private settledAt?: Vec3;

  // Keep geometry construction outside the 120 Hz vehicle tick. The loaded
  // physics radius leaves ample margin for small movements between scans.
  public requestAround(pos: Vec3, velocityXZ?: { x: number; z: number }): void {
    // Always capture the latest requested position & velocity by value so a fast-
    // moving vehicle or floating-origin rebase never builds around a stale point.
    this.pendingPos = { x: pos.x, y: pos.y, z: pos.z };
    this.pendingVel = velocityXZ ? { x: velocityXZ.x, z: velocityXZ.z } : undefined;
    if (this.pendingTask !== undefined) return;
    if (this.settledAt && Math.hypot(pos.x - this.settledAt.x, pos.z - this.settledAt.z) < 12) return;
    this.pendingTask = setTimeout(() => {
      this.pendingTask = undefined;
      const targetPos = this.pendingPos ?? pos;
      const targetVel = this.pendingVel;
      this.update(targetPos, 1, targetVel);
    }, 0);
  }

  constructor(builder: TerrainChunkBuilder, options: ChunkStreamerOptions = {}) {
    this.builder = builder;
    this.activePhysicsRadiusM = options.activePhysicsRadiusM ?? 360;
    this.midLodRadiusM = options.midLodRadiusM ?? 480;
    this.vistaRadiusM = options.vistaRadiusM ?? 700;
    this.vegetationFloor = options.vegetationFloor ?? 0.3;
    this.vegetationDensity = this.floorVegetationDensity(
      options.vegetationDensity ?? 0.85,
    );
  }

  /**
   * M6: floor the vegetation density at 0.5. The Low preset's 0.25 left
   * the roadside visibly barren (sparse triangles, no ground cover) in
   * the M6 before shots; thin-instanced props are cheap enough that
   * near-field cover is worth more than the saved instances. Presets at
   * or above the floor are untouched.
   */
  private floorVegetationDensity(density: number): number {
    return Math.max(this.vegetationFloor, Math.min(1.5, density));
  }

  public get activeChunkCount(): number {
    return this.chunks.size;
  }

  public get activePhysicsChunkCount(): number {
    let count = 0;
    for (const chunk of this.chunks.values()) {
      if (chunk.spec.lodLevel === 0) count++;
    }
    return count;
  }

  public get activeVertexCount(): number {
    return this.cachedVertexCount;
  }

  public getLoadedChunks(): readonly BuiltTerrainChunk[] {
    return Array.from(this.chunks.values());
  }

  public getChunk(chunkId: string): BuiltTerrainChunk | undefined {
    return this.chunks.get(chunkId);
  }

  public setVegetationDensity(density: number, rebuildLoaded = false): void {
    const clamped = this.floorVegetationDensity(density);
    if (Math.abs(clamped - this.vegetationDensity) < 0.02) return;
    this.vegetationDensity = clamped;
    if (rebuildLoaded) {
      const existing = Array.from(this.chunks.values()).map((c) => ({
        gridX: c.spec.gridX,
        gridZ: c.spec.gridZ,
        lodLevel: c.spec.lodLevel,
      }));
      this.clearAll();
      for (const item of existing) {
        const chunk = this.builder.buildChunk(
          item.gridX,
          item.gridZ,
          item.lodLevel,
          this.vegetationDensity,
        );
        this.optimizeBuiltChunk(chunk);
        this.chunks.set(chunk.spec.chunkId, chunk);
      }
      this.recomputeVertexCount();
    }
  }

  /**
   * Synchronously builds all chunks around `playerWorldPos` (used at startup or after teleport/test placement)
   * so all lodLevel=0 Havok colliders exist immediately before vehicle simulation steps.
   */
  public preloadAround(playerWorldPos: Vec3): void {
    if (this.pendingTask !== undefined) {
      clearTimeout(this.pendingTask);
      this.pendingTask = undefined;
    }
    this.pendingPos = undefined;
    this.pendingVel = undefined;
    this.update(playerWorldPos, Number.MAX_SAFE_INTEGER);
  }

  /** Alias for bulk initial boot preloading (keeps boot/unit tests instant). */
  public preloadInitial(playerWorldPos: Vec3): void {
    this.preloadAround(playerWorldPos);
  }

  /** Alias for synchronous full flush around a target world position. */
  public flushAll(playerWorldPos: Vec3): void {
    this.preloadAround(playerWorldPos);
  }

  /**
   * Re-sync frozen world matrices & bounding info on all loaded chunk meshes
   * and static child props after a floating-origin rebase shifts chunk roots.
   * Must unfreeze before calling computeWorldMatrix(true), because Babylon 9
   * short-circuits computeWorldMatrix() on frozen nodes whose dirty flag is false.
   */
  public refreshFrozenWorldMatrices(): void {
    for (const chunk of this.chunks.values()) {
      const root = chunk.mesh;
      if (root && !root.isDisposed?.()) {
        const rootFrozen = Boolean(root.isWorldMatrixFrozen);
        if (rootFrozen) root.unfreezeWorldMatrix?.();
        const rootMat = root.computeWorldMatrix?.(true);
        if (rootMat) root.getBoundingInfo?.()?.update?.(rootMat);
        if (Array.isArray(chunk.childMeshes)) {
          for (const child of chunk.childMeshes) {
            if (!child || child.isDisposed?.()) continue;
            const childFrozen = Boolean(child.isWorldMatrixFrozen);
            if (childFrozen) child.unfreezeWorldMatrix?.();
            const childMat = child.computeWorldMatrix?.(true);
            if (childMat) child.getBoundingInfo?.()?.update?.(childMat);
            if (childFrozen) child.freezeWorldMatrix?.();
          }
        }
        if (rootFrozen) root.freezeWorldMatrix?.();
      }
    }
  }

  /**
   * Updates streamed chunks around `playerWorldPos`.
   * Enforces a strict default budget of 1 chunk build per render frame during
   * driving to eliminate streaming hitch stalls, prioritizing chunks ahead of
   * `velocityXZ` and physics-critical lodLevel=0 chunks first.
   */
  public update(
    playerWorldPos: Vec3,
    maxBuildsPerFrame = 1,
    velocityXZ?: { x: number; z: number },
  ): void {
    const halfDiag = CHUNK_SIZE_M * 0.71;
    const disposeRadius = this.vistaRadiusM + halfDiag + 80;
    const disposeRadiusSq = disposeRadius * disposeRadius;

    // 1. Dispose out-of-range chunks first
    let changed = false;
    for (const [id, chunk] of this.chunks) {
      const dx = chunk.worldCenter.x - playerWorldPos.x;
      const dz = chunk.worldCenter.z - playerWorldPos.z;
      if (dx * dx + dz * dz > disposeRadiusSq) {
        chunk.dispose();
        this.chunks.delete(id);
        changed = true;
      }
    }

    // 2. Collect desired chunks within vistaRadiusM
    const gridRadius = Math.ceil((this.vistaRadiusM + halfDiag) / CHUNK_SIZE_M);
    const centerGX = Math.floor(playerWorldPos.x / CHUNK_SIZE_M);
    const centerGZ = Math.floor(playerWorldPos.z / CHUNK_SIZE_M);

    const pending: Array<{
      id: string;
      gx: number;
      gz: number;
      lod: 0 | 1 | 2;
      distSq: number;
      priorityScore: number;
    }> = [];

    const maxIncludeDist = this.vistaRadiusM + halfDiag;
    const maxIncludeDistSq = maxIncludeDist * maxIncludeDist;

    let fwdX = 0;
    let fwdZ = 0;
    let hasForward = false;
    if (velocityXZ && Number.isFinite(velocityXZ.x) && Number.isFinite(velocityXZ.z)) {
      const speed = Math.hypot(velocityXZ.x, velocityXZ.z);
      if (speed > 0.5) {
        fwdX = velocityXZ.x / speed;
        fwdZ = velocityXZ.z / speed;
        hasForward = true;
      }
    }

    for (let dz = -gridRadius; dz <= gridRadius; dz++) {
      for (let dx = -gridRadius; dx <= gridRadius; dx++) {
        const gx = centerGX + dx;
        const gz = centerGZ + dz;
        const cx = (gx + 0.5) * CHUNK_SIZE_M;
        const cz = (gz + 0.5) * CHUNK_SIZE_M;
        const ddx = cx - playerWorldPos.x;
        const ddz = cz - playerWorldPos.z;
        const distSq = ddx * ddx + ddz * ddz;
        if (distSq > maxIncludeDistSq) continue;

        const dist = Math.sqrt(distSq);
        const targetLod = this.selectLodLevel(dist);
        const id = chunkIdFor(gx, gz);
        const existing = this.chunks.get(id);

        // Chunks immediately ahead of vehicle velocity receive up to 35%
        // priority boost so road/terrain ahead always bakes before chunks behind.
        let priorityScore = dist;
        if (hasForward && dist > 1e-3) {
          const forwardDot = (ddx * fwdX + ddz * fwdZ) / dist;
          priorityScore = dist * (1 - 0.35 * forwardDot);
        }

        if (!existing) {
          pending.push({ id, gx, gz, lod: targetLod, distSq, priorityScore });
        } else if (existing.spec.lodLevel !== targetLod) {
          // Apply 45 m hysteresis so LOD transitions don't thrash at chunk boundaries
          if (this.shouldSwitchLod(existing.spec.lodLevel, targetLod, dist)) {
            pending.push({ id, gx, gz, lod: targetLod, distSq, priorityScore });
          }
        }
      }
    }

    // Build physics-critical (lod 0) and ahead-of-vehicle chunks first
    pending.sort((a, b) => (a.lod !== b.lod ? a.lod - b.lod : a.priorityScore - b.priorityScore));

    const budget = Math.max(1, maxBuildsPerFrame);
    const count = Math.min(budget, pending.length);
    this.settledAt = count === pending.length ? { ...playerWorldPos } : undefined;
    for (let i = 0; i < count; i++) {
      const item = pending[i];
      const existing = this.chunks.get(item.id);
      if (existing) {
        existing.dispose();
        this.chunks.delete(item.id);
      }
      const built = this.builder.buildChunk(item.gx, item.gz, item.lod, this.vegetationDensity);
      this.optimizeBuiltChunk(built);
      this.chunks.set(item.id, built);
      changed = true;
    }

    if (changed) {
      this.recomputeVertexCount();
    }
  }

  public clearAll(): void {
    clearTimeout(this.pendingTask);
    this.pendingTask = undefined;
    this.pendingPos = undefined;
    this.pendingVel = undefined;
    this.settledAt = undefined;
    for (const chunk of this.chunks.values()) {
      chunk.dispose();
    }
    this.chunks.clear();
    this.cachedVertexCount = 0;
  }

  public dispose(): void {
    this.clearAll();
  }

  private selectLodLevel(distFromCenterM: number): 0 | 1 | 2 {
    const halfDiag = CHUNK_SIZE_M * 0.71;
    if (distFromCenterM <= this.activePhysicsRadiusM + halfDiag) {
      return 0;
    }
    if (distFromCenterM <= this.midLodRadiusM + halfDiag) {
      return 1;
    }
    return 2;
  }

  private shouldSwitchLod(current: 0 | 1 | 2, target: 0 | 1 | 2, distM: number): boolean {
    const halfDiag = CHUNK_SIZE_M * 0.71;
    const hysteresis = 45;
    if (current === 0 && target > 0) {
      return distM > this.activePhysicsRadiusM + halfDiag + hysteresis;
    }
    if (current === 1 && target === 0) {
      return distM <= this.activePhysicsRadiusM + halfDiag;
    }
    if (current === 1 && target === 2) {
      return distM > this.midLodRadiusM + halfDiag + hysteresis;
    }
    if (current === 2 && target < 2) {
      return distM <= this.midLodRadiusM + halfDiag;
    }
    return true;
  }

  /**
   * Freezes static chunk & child deco world matrices and disables picking on
   * non-collider visual meshes so Babylon's per-frame active-mesh & ray-pick
   * scan cost drops dramatically.
   */
  private optimizeBuiltChunk(chunk: BuiltTerrainChunk): void {
    if (chunk.mesh) {
      const m = chunk.mesh.computeWorldMatrix?.(true);
      if (m) chunk.mesh.getBoundingInfo?.()?.update?.(m);
      chunk.mesh.freezeWorldMatrix?.();
      if (chunk.spec.lodLevel > 0) {
        chunk.mesh.isPickable = false;
      }
    }
    if (Array.isArray(chunk.childMeshes)) {
      for (const child of chunk.childMeshes) {
        if (!child) continue;
        const cm = child.computeWorldMatrix?.(true);
        if (cm) child.getBoundingInfo?.()?.update?.(cm);
        child.freezeWorldMatrix?.();
        const isCollider = Boolean((child.metadata as { isCollider?: boolean } | null)?.isCollider);
        if (!isCollider) {
          child.isPickable = false;
        }
      }
    }
  }

  private recomputeVertexCount(): void {
    let total = 0;
    for (const chunk of this.chunks.values()) {
      total += chunk.vertexCount;
    }
    this.cachedVertexCount = total;
  }
}
