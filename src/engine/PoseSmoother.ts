import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface QuatLike {
  x: number;
  y: number;
  z: number;
  w: number;
}

function isFiniteVec3(v: Vec3Like | null | undefined): v is Vec3Like {
  return (
    v !== null &&
    v !== undefined &&
    Number.isFinite(v.x) &&
    Number.isFinite(v.y) &&
    Number.isFinite(v.z)
  );
}

function isFiniteQuat(q: QuatLike | null | undefined): q is QuatLike {
  return (
    q !== null &&
    q !== undefined &&
    Number.isFinite(q.x) &&
    Number.isFinite(q.y) &&
    Number.isFinite(q.z) &&
    Number.isFinite(q.w)
  );
}

function copyNormalizedQuat(src: QuatLike, dst: Quaternion): void {
  const len = Math.hypot(src.x, src.y, src.z, src.w);
  if (len > 1e-8) {
    const inv = 1 / len;
    dst.set(src.x * inv, src.y * inv, src.z * inv, src.w * inv);
  } else {
    dst.set(0, 0, 0, 1);
  }
}

function clampAlpha(alpha: number): number {
  if (!Number.isFinite(alpha)) return 1;
  return alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
}

/**
 * Zero-allocation physics-to-render pose interpolator.
 *
 * FixedTimestepLoop steps physics at 120 Hz and leaves a fractional remainder
 * `alpha = accumulatorS / FIXED_DT` in [0, 1]. Rendering the raw Havok chassis
 * pose directly causes alternating 1-vs-2 substep micro-stutter on 60 Hz and
 * 120 Hz ProMotion / iOS Safari displays. Calling `captureStep()` on each
 * 120 Hz physics tick and `sampleInterpolated(alpha, outPos, outRot)` on each
 * render frame eliminates that beat jitter completely.
 */
export class PoseSmoother {
  private readonly prevPos = new Vector3(0, 0, 0);
  private readonly currPos = new Vector3(0, 0, 0);
  private readonly prevRot = new Quaternion(0, 0, 0, 1);
  private readonly currRot = new Quaternion(0, 0, 0, 1);
  private initialized = false;

  public isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Record the latest 120 Hz physics pose. Shifts previous current -> prev
   * and stores the new pose as current. Non-finite inputs are ignored so
   * outputs can never produce NaN.
   */
  public captureStep(pos: Vec3Like, rot: QuatLike): void {
    if (!isFiniteVec3(pos) || !isFiniteQuat(rot)) return;

    if (!this.initialized) {
      this.snap(pos, rot);
      return;
    }

    this.prevPos.copyFrom(this.currPos);
    this.prevRot.copyFrom(this.currRot);
    this.currPos.set(pos.x, pos.y, pos.z);
    copyNormalizedQuat(rot, this.currRot);

    // Keep currRot in the same hemisphere as prevRot for shortest-arc slerp.
    if (Quaternion.Dot(this.prevRot, this.currRot) < 0) {
      this.currRot.set(-this.currRot.x, -this.currRot.y, -this.currRot.z, -this.currRot.w);
    }
  }

  /**
   * Snap both endpoints immediately (spawn, teleport, reset, camera cut).
   */
  public snap(pos: Vec3Like, rot: QuatLike): void {
    if (!isFiniteVec3(pos) || !isFiniteQuat(rot)) return;
    this.prevPos.set(pos.x, pos.y, pos.z);
    this.currPos.set(pos.x, pos.y, pos.z);
    copyNormalizedQuat(rot, this.prevRot);
    this.currRot.copyFrom(this.prevRot);
    this.initialized = true;
  }

  /**
   * Shift both endpoints by `delta` (e.g. pass `{ x: -shiftDelta.x, y: -shiftDelta.y, z: -shiftDelta.z }`
   * from `FloatingOriginManager.onShift`) so floating-origin rebasing never
   * introduces a 1-frame interpolation jump.
   */
  public shift(delta: Vec3Like): void {
    if (!this.initialized || !isFiniteVec3(delta)) return;
    this.prevPos.x += delta.x;
    this.prevPos.y += delta.y;
    this.prevPos.z += delta.z;
    this.currPos.x += delta.x;
    this.currPos.y += delta.y;
    this.currPos.z += delta.z;
  }

  public reset(): void {
    this.initialized = false;
  }

  /**
   * Zero-allocation interpolated visual pose for the current render frame.
   * Returns `false` if no step has been captured yet.
   */
  public sampleInterpolated(alpha: number, outPos: Vector3, outRot: Quaternion): boolean {
    if (!this.initialized) return false;
    const t = clampAlpha(alpha);
    Vector3.LerpToRef(this.prevPos, this.currPos, t, outPos);
    Quaternion.SlerpToRef(this.prevRot, this.currRot, t, outRot);
    outRot.normalize();
    return true;
  }
}

export interface CameraSpringSmootherOptions {
  /** Exponential stiffness for camera position (1/s). Higher = tighter. Default 14. */
  posStiffness?: number;
  /** Exponential stiffness for camera look-at target (1/s). Higher = tighter. Default 18. */
  targetStiffness?: number;
}

/**
 * Frame-rate-independent exponential camera position & target smoother.
 *
 * Uses `factor = 1 - Math.exp(-stiffness * dt)` so convergence over any
 * wall-clock duration is mathematically identical at 30 Hz, 60 Hz, 120 Hz,
 * and 144 Hz, killing chase/cab micro-jitter without making steering feel mushy.
 */
export class CameraSpringSmoother {
  private readonly currentPos = new Vector3(0, 0, 0);
  private readonly currentTarget = new Vector3(0, 0, 0);
  private readonly scratchDesiredPos = new Vector3(0, 0, 0);
  private readonly scratchDesiredTarget = new Vector3(0, 0, 0);
  private posStiffness: number;
  private targetStiffness: number;
  private initialized = false;

  constructor(options: CameraSpringSmootherOptions = {}) {
    this.posStiffness =
      options.posStiffness !== undefined && Number.isFinite(options.posStiffness) && options.posStiffness > 0
        ? options.posStiffness
        : 14;
    this.targetStiffness =
      options.targetStiffness !== undefined && Number.isFinite(options.targetStiffness) && options.targetStiffness > 0
        ? options.targetStiffness
        : 18;
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public setStiffness(posStiffness: number, targetStiffness: number): void {
    if (Number.isFinite(posStiffness) && posStiffness > 0) this.posStiffness = posStiffness;
    if (Number.isFinite(targetStiffness) && targetStiffness > 0) this.targetStiffness = targetStiffness;
  }

  /**
   * Instant snap for camera mode switches, spawn, teleport, or cut.
   */
  public snap(pos: Vec3Like, target: Vec3Like): void {
    if (!isFiniteVec3(pos) || !isFiniteVec3(target)) return;
    this.currentPos.set(pos.x, pos.y, pos.z);
    this.currentTarget.set(target.x, target.y, target.z);
    this.initialized = true;
  }

  /**
   * Shift smoothed camera state on floating-origin rebase without introducing
   * spring lag or a 1-frame jump.
   */
  public shift(delta: Vec3Like): void {
    if (!this.initialized || !isFiniteVec3(delta)) return;
    this.currentPos.x += delta.x;
    this.currentPos.y += delta.y;
    this.currentPos.z += delta.z;
    this.currentTarget.x += delta.x;
    this.currentTarget.y += delta.y;
    this.currentTarget.z += delta.z;
  }

  public reset(): void {
    this.initialized = false;
  }

  /**
   * Zero-allocation frame-rate-independent update. Writes smoothed position and
   * target into `outPos` and `outTarget`.
   */
  public update(
    desiredPos: Vec3Like,
    desiredTarget: Vec3Like,
    dtS: number,
    outPos: Vector3,
    outTarget: Vector3,
  ): void {
    if (!isFiniteVec3(desiredPos) || !isFiniteVec3(desiredTarget)) {
      if (this.initialized) {
        outPos.copyFrom(this.currentPos);
        outTarget.copyFrom(this.currentTarget);
      }
      return;
    }

    if (!this.initialized) {
      this.snap(desiredPos, desiredTarget);
      outPos.copyFrom(this.currentPos);
      outTarget.copyFrom(this.currentTarget);
      return;
    }

    const dt = Number.isFinite(dtS) ? Math.min(0.1, Math.max(0, dtS)) : 0;
    const posFactor = dt > 0 ? 1 - Math.exp(-this.posStiffness * dt) : 0;
    const targetFactor = dt > 0 ? 1 - Math.exp(-this.targetStiffness * dt) : 0;

    this.scratchDesiredPos.set(desiredPos.x, desiredPos.y, desiredPos.z);
    this.scratchDesiredTarget.set(desiredTarget.x, desiredTarget.y, desiredTarget.z);

    Vector3.LerpToRef(this.currentPos, this.scratchDesiredPos, posFactor, this.currentPos);
    Vector3.LerpToRef(this.currentTarget, this.scratchDesiredTarget, targetFactor, this.currentTarget);

    outPos.copyFrom(this.currentPos);
    outTarget.copyFrom(this.currentTarget);
  }
}
