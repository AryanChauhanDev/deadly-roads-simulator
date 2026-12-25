import type {
  FrameGenerationMode,
  FrameGenerationTelemetry,
} from '../schemas/index.ts';

/**
 * Browser frame generation for DEADLY ROADS (Milestone 5, Track D).
 *
 * What this is — and is not:
 * Browsers expose no DLSS/FSR-style optical-flow frame generation, and this
 * module does not pretend otherwise. The strongest technique that genuinely
 * works in WebGL2 is the one VR compositors use: **asynchronous timewarp /
 * camera-motion reprojection**.
 *
 *   - The full scene (Babylon + Havok-driven visuals + post pipeline) is
 *     rendered at half the presented rate (e.g. 30 rendered FPS) into an
 *     off-screen target.
 *   - On the alternate presented frame (60 FPS lock cadence) a single
 *     fullscreen pass reprojects the last real frame to the *current*
 *     camera pose (physics/camera already advanced at 120 Hz / 60 Hz),
 *     producing a genuinely new presented frame for ~1 draw call.
 *   - Physics stays 120 Hz deterministic and input is sampled every
 *     presented frame, so latency does not regress (the generated frame
 *     uses the latest camera pose; nothing is delayed by a frame).
 *
 * Limits, honestly:
 *   - Reprojection has no depth/optical flow: it is exact for camera
 *     rotation, approximate for translation (a nominal-depth plane is
 *     assumed). Fast near-field parallax and independently moving objects
 *     (AI traffic, wheels, particles) do not move inside a generated
 *     frame; they update on the next real frame 16.7 ms later.
 *   - Warp magnitude and blend are capped to avoid swim/ghosting, and
 *     history resets on camera cuts, teleports, pause, menus, photo mode
 *     and the garage showroom (frame generation is suspended there).
 *   - It halves scene-render cost; it cannot create GPU time. If a real
 *     render still exceeds ~33 ms, presented FPS stays below 60 (still
 *     smoother than native, never fabricated in telemetry).
 *   - The HUD is DOM, so it always presents natively at 60 Hz and never
 *     ghosts.
 *
 * This file is the pure pacing/auto/warp-math logic (unit-tested, no
 * Babylon imports). The Babylon render-target presenter lives in
 * FrameGenerationPresenter.ts.
 */

export type PresentedFrameKind = 'real' | 'generated';

/** Presented cadence frame generation targets (the 60 FPS lock). */
export const FRAME_GEN_PRESENTED_FPS = 60;
/** Auto engages below this sustained rendered FPS. */
export const FRAME_GEN_AUTO_ENGAGE_FPS = 50;
/** Auto disengages at/above this sustained native FPS (probe-measured). */
export const FRAME_GEN_AUTO_DISENGAGE_FPS = 57;
/** Sustained time below the engage threshold before Auto turns on. */
export const FRAME_GEN_AUTO_ENGAGE_SUSTAIN_S = 0.8;
/** How often Auto re-probes native performance while active. */
export const FRAME_GEN_AUTO_PROBE_INTERVAL_S = 60;
/** Native-render probe window used to detect recovered 60 FPS. */
export const FRAME_GEN_AUTO_PROBE_DURATION_S = 1.2;
/** A presented interval longer than this is a stall: never generate. */
export const FRAME_GEN_STALL_INTERVAL_MS = 34;
/** Hard cap on generated-frame warp, in UV units (anti-swim/ghosting). */
export const FRAME_GEN_MAX_UV_SHIFT = 0.06;
/**
 * Maximum per-frame camera yaw delta (radians) allowed for reprojection.
 * Above ~0.06 rad (~3.4° per 16.7 ms frame, i.e. sharp hairpin steering),
 * reprojection is disabled so steering feels razor-sharp with zero ghosting.
 */
export const FRAME_GEN_MAX_YAW_DELTA_RAD = 0.06;
/** Cap on how much of the generated frame is the warped image. */
export const FRAME_GEN_MAX_WARP_STRENGTH = 0.95;
/**
 * Nominal scene depth (metres) assumed by translation reprojection.
 * Chase camera sits ~9 m behind the vehicle and the road ahead dominates
 * the frame; 32 m keeps road/terrain shift believable without dragging
 * the player vehicle (which is camera-locked) across the screen.
 */
export const FRAME_GEN_NOMINAL_DEPTH_M = 32;

export interface CameraPoseSample {
  pos: { x: number; y: number; z: number };
  /** Camera orientation quaternion (Babylon left-handed, +Z forward). */
  quat: { x: number; y: number; z: number; w: number };
  fovRad: number;
  aspect: number;
}

/**
 * Uniforms for the reprojection shader. Matrices are column-major mat3
 * (WebGL uniformMatrix3fv layout) mapping camera space -> world and
 * world -> previous camera space.
 */
export interface WarpUniforms {
  camPosCurrent: [number, number, number];
  camPosPrevious: [number, number, number];
  rotCurrent: Float32Array;
  rotPreviousInv: Float32Array;
  /** tan(horizontal half-FOV), tan(vertical half-FOV) of the real frame. */
  tanHalfFov: [number, number];
  nominalDepthM: number;
  /** 0 = present previous frame untouched, capped at MAX_WARP_STRENGTH. */
  warpStrength: number;
  maxUvShift: number;
  /** UV shift of the image centre; used for caps/tests/telemetry. */
  centerUvShift: { x: number; y: number };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Rotation matrix (column-major) from a quaternion. */
export function quatToMat3(q: { x: number; y: number; z: number; w: number }): Float32Array {
  const len = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  const x = q.x / len, y = q.y / len, z = q.z / len, w = q.w / len;
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  // Row-major math, stored column-major for WebGL.
  return new Float32Array([
    1 - 2 * (yy + zz), 2 * (xy + wz), 2 * (xz - wy),
    2 * (xy - wz), 1 - 2 * (xx + zz), 2 * (yz + wx),
    2 * (xz + wy), 2 * (yz - wx), 1 - 2 * (xx + yy),
  ]);
}

function transposeMat3(m: Float32Array): Float32Array {
  return new Float32Array([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
}

function applyMat3(m: Float32Array, v: { x: number; y: number; z: number }) {
  // m is column-major: columns are the images of the basis vectors.
  return {
    x: m[0] * v.x + m[3] * v.y + m[6] * v.z,
    y: m[1] * v.x + m[4] * v.y + m[7] * v.z,
    z: m[2] * v.x + m[5] * v.y + m[8] * v.z,
  };
}

/** Compute signed shortest-arc yaw delta (radians) between two quaternions. */
export function cameraYawDeltaRad(
  previous: { x: number; y: number; z: number; w: number },
  current: { x: number; y: number; z: number; w: number },
): number {
  const fwdPrev = applyMat3(quatToMat3(previous), { x: 0, y: 0, z: 1 });
  const fwdCurr = applyMat3(quatToMat3(current), { x: 0, y: 0, z: 1 });
  const yawPrev = Math.atan2(fwdPrev.x, fwdPrev.z);
  const yawCurr = Math.atan2(fwdCurr.x, fwdCurr.z);
  let delta = yawCurr - yawPrev;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  return delta;
}

/**
 * True when warping from `previous` to `current` is safe: small camera
 * motion, no sharp steering yaw spike, no cut/teleport/FOV jump. Anything
 * else must reset history and present a real frame.
 */
export function isWarpSafe(
  previous: CameraPoseSample,
  current: CameraPoseSample,
  maxYawDeltaRad = FRAME_GEN_MAX_YAW_DELTA_RAD,
): boolean {
  const dx = current.pos.x - previous.pos.x;
  const dy = current.pos.y - previous.pos.y;
  const dz = current.pos.z - previous.pos.z;
  if (Math.hypot(dx, dy, dz) > 4) return false;
  const dot = Math.abs(
    previous.quat.x * current.quat.x +
    previous.quat.y * current.quat.y +
    previous.quat.z * current.quat.z +
    previous.quat.w * current.quat.w,
  );
  const angleRad = 2 * Math.acos(clamp(dot, 0, 1));
  if (angleRad > 0.4) return false;
  if (Math.abs(cameraYawDeltaRad(previous.quat, current.quat)) > maxYawDeltaRad) return false;
  if (Math.abs(current.fovRad - previous.fovRad) > 0.2) return false;
  if (!Number.isFinite(current.aspect) || current.aspect <= 0) return false;
  return true;
}

/**
 * Compute reprojection uniforms that warp the previous real frame to the
 * current camera pose. `strengthScale` lets callers soften the warp in
 * camera modes with large camera-locked geometry (cab dash/wheel).
 */
export function computeWarpUniforms(
  previous: CameraPoseSample,
  current: CameraPoseSample,
  strengthScale = 1,
): WarpUniforms {
  const rotCurrent = quatToMat3(current.quat);
  const rotPreviousInv = transposeMat3(quatToMat3(previous.quat));
  const tanV = Math.tan(previous.fovRad / 2);
  const tanH = tanV * previous.aspect;

  // Centre-ray reprojection, to measure (and cap) the warp magnitude.
  const fwdWorld = applyMat3(rotCurrent, { x: 0, y: 0, z: 1 });
  const point = {
    x: current.pos.x + fwdWorld.x * FRAME_GEN_NOMINAL_DEPTH_M,
    y: current.pos.y + fwdWorld.y * FRAME_GEN_NOMINAL_DEPTH_M,
    z: current.pos.z + fwdWorld.z * FRAME_GEN_NOMINAL_DEPTH_M,
  };
  const inPrev = applyMat3(rotPreviousInv, {
    x: point.x - previous.pos.x,
    y: point.y - previous.pos.y,
    z: point.z - previous.pos.z,
  });
  let shiftX = 0;
  let shiftY = 0;
  if (inPrev.z > 0.1) {
    // Where the current centre lands in the previous frame (NDC -> UV).
    // Sampling the previous frame there moves content opposite the camera.
    shiftX = (inPrev.x / inPrev.z / tanH) * 0.5;
    shiftY = (inPrev.y / inPrev.z / tanV) * 0.5;
  }
  const shiftMag = Math.hypot(shiftX, shiftY);
  // Scale strength down rather than hard-clamping direction, so large
  // motions fade toward a plain repeat instead of swimming.
  const capScale = shiftMag > FRAME_GEN_MAX_UV_SHIFT
    ? FRAME_GEN_MAX_UV_SHIFT / shiftMag
    : 1;
  const warpStrength = clamp(
    FRAME_GEN_MAX_WARP_STRENGTH * clamp(strengthScale, 0, 1) * capScale,
    0,
    FRAME_GEN_MAX_WARP_STRENGTH,
  );

  return {
    camPosCurrent: [current.pos.x, current.pos.y, current.pos.z],
    camPosPrevious: [previous.pos.x, previous.pos.y, previous.pos.z],
    rotCurrent,
    rotPreviousInv,
    tanHalfFov: [tanH, tanV],
    nominalDepthM: FRAME_GEN_NOMINAL_DEPTH_M,
    warpStrength,
    maxUvShift: FRAME_GEN_MAX_UV_SHIFT,
    centerUvShift: { x: shiftX * warpStrength, y: shiftY * warpStrength },
  };
}

/**
 * Where a generated frame sits between the last real frame and the next
 * one (0 = duplicate of last real, 0.5 = ideal midpoint at 30 -> 60).
 */
export function interpolationAlpha(elapsedSinceRealMs: number, realIntervalMs: number): number {
  if (!Number.isFinite(elapsedSinceRealMs) || !Number.isFinite(realIntervalMs) || realIntervalMs <= 0) {
    return 0;
  }
  return clamp(elapsedSinceRealMs / realIntervalMs, 0, 1);
}

export interface FrameGenerationFrameInput {
  /**
   * Frame generation may run this frame: driving (not menu/pause/photo/
   * showroom) at the 60 FPS lock with a ready presenter.
   */
  eligible: boolean;
  /** Milliseconds since the previous presented frame. */
  presentedIntervalMs: number;
  nowMs: number;
  /**
   * True while the governor can still lower resolution or effects. Auto then
   * keeps rendering every frame for real: a generated frame moves nothing but
   * the camera, so it is the last resort and never the first response.
   */
  canReduceQuality?: boolean;
  /**
   * Optional per-frame camera yaw delta (radians). When `|yawDeltaRad|`
   * exceeds `FRAME_GEN_MAX_YAW_DELTA_RAD`, a real frame is rendered so sharp
   * steering stays razor-sharp and jitter-free.
   */
  yawDeltaRad?: number;
}

/**
 * Pacing + Auto state machine. Call `nextFrame` once per presented frame;
 * it decides real vs generated and updates honest rendered/presented FPS.
 */
export class FrameGenerationController {
  private mode: FrameGenerationMode;
  private active = false;
  private probing = false;
  private lastKind: PresentedFrameKind = 'real';
  private historyValid = false;
  private suspended = false;

  private presentedEmaMs = 1000 / FRAME_GEN_PRESENTED_FPS;
  private renderedEmaMs = 1000 / FRAME_GEN_PRESENTED_FPS;
  private nativeEmaMs = 1000 / FRAME_GEN_PRESENTED_FPS;
  private nativeSamples = 0;
  private lowFpsSustainS = 0;
  private rearmCooldownS = 0;
  private sinceLastRealMs = 0;
  private activeForS = 0;
  private probeElapsedS = 0;
  private probeIntervalSumMs = 0;
  private probeFrames = 0;

  private realFrames = 0;
  private generatedFrames = 0;
  private lastAlpha = 0;

  constructor(mode: FrameGenerationMode = 'auto') {
    this.mode = mode;
  }

  public getMode(): FrameGenerationMode {
    return this.mode;
  }

  public setMode(mode: FrameGenerationMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.active = false;
    this.probing = false;
    this.lowFpsSustainS = 0;
    this.rearmCooldownS = 0;
    this.resetHistory();
    this.realFrames = 0;
    this.generatedFrames = 0;
  }

  /** True while generated frames are being presented (not suspended/probing). */
  public isActive(): boolean {
    return this.active && !this.probing && !this.suspended;
  }

  /** New quality settings: Auto starts native again and re-decides. */
  public reevaluate(): void {
    this.active = false;
    this.probing = false;
    this.lowFpsSustainS = 0;
    this.rearmCooldownS = 0;
    this.resetHistory();
  }

  /** Drop warp history: next presented frame must be real. */
  public resetHistory(): void {
    this.historyValid = false;
    this.lastKind = 'real';
    this.sinceLastRealMs = 0;
  }

  public nextFrame(input: FrameGenerationFrameInput): PresentedFrameKind {
    const intervalMs = Number.isFinite(input.presentedIntervalMs) && input.presentedIntervalMs > 0
      ? Math.min(input.presentedIntervalMs, 250)
      : 1000 / FRAME_GEN_PRESENTED_FPS;
    const dtS = intervalMs / 1000;

    this.presentedEmaMs += (intervalMs - this.presentedEmaMs) * 0.08;
    this.sinceLastRealMs += intervalMs;
    this.rearmCooldownS = Math.max(0, this.rearmCooldownS - dtS);

    if (!input.eligible || this.mode === 'off') {
      // Menus/pause/photo/showroom/30 FPS lock: native rendering only.
      // Keep Auto's native measurement fresh so re-entry decides quickly,
      // but never accumulate engage time while not driving.
      this.suspended = true;
      this.resetHistory();
      this.lowFpsSustainS = 0;
      if (this.mode === 'auto') this.active = false;
      this.probing = false;
      return this.commitReal(intervalMs, true);
    }
    this.suspended = false;

    if (this.mode === 'on') {
      this.active = true;
    } else if (!this.active) {
      // Auto, currently native: measure rendered (= presented) FPS.
      this.updateNativeMeasurement(intervalMs);
      const nativeFps = 1000 / this.nativeEmaMs;
      if (input.canReduceQuality) {
        this.lowFpsSustainS = 0;
      } else if (nativeFps < FRAME_GEN_AUTO_ENGAGE_FPS && this.rearmCooldownS <= 0) {
        this.lowFpsSustainS += dtS;
      } else if (nativeFps >= FRAME_GEN_AUTO_ENGAGE_FPS + 2) {
        this.lowFpsSustainS = 0;
      }
      if (this.lowFpsSustainS >= FRAME_GEN_AUTO_ENGAGE_SUSTAIN_S && this.nativeSamples >= 30) {
        this.active = true;
        this.activeForS = 0;
        this.lowFpsSustainS = 0;
        this.resetHistory();
      }
    }

    if (this.active && this.mode === 'auto') {
      this.activeForS += dtS;
      if (!this.probing && this.activeForS >= FRAME_GEN_AUTO_PROBE_INTERVAL_S) {
        // Briefly render natively to learn whether 60 FPS recovered;
        // while generating, rendered FPS is 30 by design and proves
        // nothing about native headroom.
        this.probing = true;
        this.probeElapsedS = 0;
        this.probeIntervalSumMs = 0;
        this.probeFrames = 0;
        this.resetHistory();
      } else if (this.probing) {
        this.probeElapsedS += dtS;
        this.probeIntervalSumMs += intervalMs;
        this.probeFrames++;
        if (this.probeElapsedS >= FRAME_GEN_AUTO_PROBE_DURATION_S && this.probeFrames > 0) {
          const probeFps = (this.probeFrames * 1000) / this.probeIntervalSumMs;
          this.probing = false;
          this.activeForS = 0;
          if (probeFps >= FRAME_GEN_AUTO_DISENGAGE_FPS) {
            this.active = false;
            this.rearmCooldownS = FRAME_GEN_AUTO_PROBE_INTERVAL_S;
            this.nativeEmaMs = 1000 / Math.max(1, probeFps);
            this.resetHistory();
          }
        }
      }
    }

    const sharpYaw =
      input.yawDeltaRad !== undefined &&
      Number.isFinite(input.yawDeltaRad) &&
      Math.abs(input.yawDeltaRad) > FRAME_GEN_MAX_YAW_DELTA_RAD;

    const canGenerate =
      this.active &&
      !this.probing &&
      this.historyValid &&
      this.lastKind === 'real' &&
      !sharpYaw &&
      intervalMs <= FRAME_GEN_STALL_INTERVAL_MS;

    if (canGenerate) {
      this.lastKind = 'generated';
      this.generatedFrames++;
      this.lastAlpha = interpolationAlpha(this.sinceLastRealMs, this.renderedEmaMs);
      return 'generated';
    }
    return this.commitReal(intervalMs, !this.active || this.probing);
  }

  private commitReal(intervalMs: number, native: boolean): PresentedFrameKind {
    // Rendered interval = time since the previous real frame. When native,
    // that is just this presented interval.
    const renderedIntervalMs = native ? intervalMs : Math.max(intervalMs, this.sinceLastRealMs);
    this.renderedEmaMs += (renderedIntervalMs - this.renderedEmaMs) * 0.08;
    if (native) this.updateNativeMeasurement(intervalMs);
    this.lastKind = 'real';
    this.historyValid = true;
    this.sinceLastRealMs = 0;
    this.realFrames++;
    return 'real';
  }

  private updateNativeMeasurement(intervalMs: number): void {
    // Bounded sample: one hitch must not fake a low-FPS verdict.
    const bounded = Math.min(intervalMs, 100);
    this.nativeEmaMs += (bounded - this.nativeEmaMs) * 0.05;
    this.nativeSamples++;
  }

  public getTelemetry(): FrameGenerationTelemetry {
    const fps = (emaMs: number) => Math.round((1000 / Math.max(1, emaMs)) * 10) / 10;
    return {
      mode: this.mode,
      active: this.isActive(),
      renderedFps: fps(this.renderedEmaMs),
      presentedFps: fps(this.presentedEmaMs),
      realFrames: this.realFrames,
      generatedFrames: this.generatedFrames,
      lastInterpolationAlpha: Math.round(this.lastAlpha * 100) / 100,
    };
  }
}
