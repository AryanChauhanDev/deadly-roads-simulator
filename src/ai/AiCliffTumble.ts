import type { RoadSample, Vec3 } from '../schemas/index.ts';

export interface EulerAngles {
  pitch: number;
  yaw: number;
  roll: number;
}

export type TumbleHeightFieldFn = (x: number, z: number) => number;

export interface AiTumbleConfig {
  gravityMs2: number;
  /** Cliff edge distance threshold (m); values below this trigger cliff tumbling. */
  cliffLipTriggerDistM: number;
  /** Minimum vertical drop below launch height (m) before recycle is allowed. */
  minRecycleDropM: number;
  /** Maximum tumble duration (s) before recycle is forced even on a shallow ledge. */
  maxTumbleDurationS: number;
  /** Maximum single-hit velocity impulse imparted to an AI vehicle (m/s). */
  maxPushDeltaVMs: number;
  /** Maximum cumulative pushed/launch horizontal speed (m/s) — prevents perpetual launch. */
  maxCumulativeSpeedMs: number;
  /** Maximum terminal speed during freefall (m/s). */
  maxFallSpeedMs: number;
  /** Maximum angular speed per axis during tumble (rad/s). */
  maxAngVelRadS: number;
  /** Normal velocity restitution on terrain slope impacts (0..1). */
  bounceRestitution: number;
  /** Tangential velocity retention on terrain slope impacts (0..1). */
  slopeFrictionDamping: number;
  /** Exponential horizontal air drag coefficient (1/s). */
  airDragPerS: number;
  /** Exponential angular drag coefficient (1/s). */
  angDragPerS: number;
  /** Approximate half-height of vehicle body for slope clearance (m). */
  vehicleHalfHeightM: number;
}

export const DEFAULT_AI_TUMBLE_CONFIG: Readonly<AiTumbleConfig> = Object.freeze({
  gravityMs2: 9.81,
  cliffLipTriggerDistM: -0.6,
  minRecycleDropM: 18,
  maxTumbleDurationS: 4.5,
  maxPushDeltaVMs: 12,
  maxCumulativeSpeedMs: 14,
  maxFallSpeedMs: 42,
  maxAngVelRadS: 6.0,
  bounceRestitution: 0.28,
  slopeFrictionDamping: 0.62,
  airDragPerS: 0.18,
  angDragPerS: 0.35,
  vehicleHalfHeightM: 1.15,
});

export interface AiTumbleState {
  active: boolean;
  pos: Vec3;
  vel: Vec3;
  rot: EulerAngles;
  angVel: EulerAngles;
  elapsedS: number;
  dropM: number;
  launchY: number;
  cliffSign: -1 | 0 | 1;
  bounceCount: number;
  readyToRecycle: boolean;
  hasRecycled: boolean;
}

export interface AiBoundedPushInput {
  playerMassKg: number;
  aiMassKg: number;
  /** Closing speed along the collision normal (m/s). */
  relVelAlongNormalMs: number;
  /** Off-center lateral contact offset (m) for yaw skid kick. */
  lateralContactOffsetM?: number;
  /** Existing AI speed along the contact normal (m/s) for cumulative cap enforcement. */
  existingSpeedMs?: number;
}

export interface AiBoundedPushResult {
  /** Bounded velocity impulse to add along the contact normal (m/s). */
  aiDeltaVMs: number;
  /** Resulting speed along the contact normal after clamping to maxCumulativeSpeedMs. */
  cappedResultSpeedMs: number;
  /** Bounded yaw angular velocity kick (rad/s). */
  yawSpinRadS: number;
  /** Fraction of player speed to shed on impact (0..0.25). */
  playerSpeedLossFrac: number;
}

export interface AiCliffEdgeParams {
  lateralOffsetM: number;
  roadWidthM: number;
  /** How far the middle of the road sits from the driving line (a bay widens one side only). */
  shelfOffsetM?: number;
  cliffSide: RoadSample['cliffSide'];
}

export interface AiCliffEdgeCheck {
  /** Signed distance inside the cliff edge (m). Negative means past the road cliff lip. */
  cliffEdgeDistM: number;
  /** Direction of the threatened cliff in road right-axis coordinates (+1 right, -1 left, 0 none). */
  cliffSign: -1 | 0 | 1;
}

export interface BeginAiTumbleParams {
  worldPos: Vec3;
  initialVelWorld: Vec3;
  cliffSign: -1 | 0 | 1;
  initialYawRad?: number;
  initialYawVelRadS?: number;
  outwardDirWorld?: Vec3;
  config?: Partial<AiTumbleConfig>;
}

function safeNum(v: number | undefined, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, min: number, max: number): number {
  const n = safeNum(v, min);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function sanitizeVec3(v: Vec3 | undefined): Vec3 {
  return {
    x: safeNum(v?.x, 0),
    y: safeNum(v?.y, 0),
    z: safeNum(v?.z, 0),
  };
}

function mergeConfig(partial?: Partial<AiTumbleConfig>): AiTumbleConfig {
  if (!partial) return { ...DEFAULT_AI_TUMBLE_CONFIG };
  return {
    gravityMs2: clamp(safeNum(partial.gravityMs2, DEFAULT_AI_TUMBLE_CONFIG.gravityMs2), 1, 30),
    cliffLipTriggerDistM: clamp(
      safeNum(partial.cliffLipTriggerDistM, DEFAULT_AI_TUMBLE_CONFIG.cliffLipTriggerDistM),
      -5,
      0,
    ),
    minRecycleDropM: clamp(
      safeNum(partial.minRecycleDropM, DEFAULT_AI_TUMBLE_CONFIG.minRecycleDropM),
      2,
      200,
    ),
    maxTumbleDurationS: clamp(
      safeNum(partial.maxTumbleDurationS, DEFAULT_AI_TUMBLE_CONFIG.maxTumbleDurationS),
      0.5,
      30,
    ),
    maxPushDeltaVMs: clamp(
      safeNum(partial.maxPushDeltaVMs, DEFAULT_AI_TUMBLE_CONFIG.maxPushDeltaVMs),
      1,
      25,
    ),
    maxCumulativeSpeedMs: clamp(
      safeNum(partial.maxCumulativeSpeedMs, DEFAULT_AI_TUMBLE_CONFIG.maxCumulativeSpeedMs),
      1,
      30,
    ),
    maxFallSpeedMs: clamp(
      safeNum(partial.maxFallSpeedMs, DEFAULT_AI_TUMBLE_CONFIG.maxFallSpeedMs),
      5,
      80,
    ),
    maxAngVelRadS: clamp(
      safeNum(partial.maxAngVelRadS, DEFAULT_AI_TUMBLE_CONFIG.maxAngVelRadS),
      0.5,
      15,
    ),
    bounceRestitution: clamp(
      safeNum(partial.bounceRestitution, DEFAULT_AI_TUMBLE_CONFIG.bounceRestitution),
      0,
      0.85,
    ),
    slopeFrictionDamping: clamp(
      safeNum(partial.slopeFrictionDamping, DEFAULT_AI_TUMBLE_CONFIG.slopeFrictionDamping),
      0.1,
      0.98,
    ),
    airDragPerS: clamp(safeNum(partial.airDragPerS, DEFAULT_AI_TUMBLE_CONFIG.airDragPerS), 0, 2),
    angDragPerS: clamp(safeNum(partial.angDragPerS, DEFAULT_AI_TUMBLE_CONFIG.angDragPerS), 0, 3),
    vehicleHalfHeightM: clamp(
      safeNum(partial.vehicleHalfHeightM, DEFAULT_AI_TUMBLE_CONFIG.vehicleHalfHeightM),
      0.2,
      4,
    ),
  };
}

export function createIdleTumbleState(): AiTumbleState {
  return {
    active: false,
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    rot: { pitch: 0, yaw: 0, roll: 0 },
    angVel: { pitch: 0, yaw: 0, roll: 0 },
    elapsedS: 0,
    dropM: 0,
    launchY: 0,
    cliffSign: 0,
    bounceCount: 0,
    readyToRecycle: false,
    hasRecycled: false,
  };
}

/**
 * Bounded player-to-AI push impulse calculation (§4.9 & §9).
 * Light AI mass lets the player shove vehicles cleanly at low speed while
 * hard velocity caps prevent perpetual launches or NaN/Infinity blowups.
 */
export function computeBoundedAiPush(
  input: AiBoundedPushInput,
  config?: Partial<AiTumbleConfig>,
): AiBoundedPushResult {
  const cfg = mergeConfig(config);
  const playerMassKg = clamp(safeNum(input.playerMassKg, 11000), 100, 100000);
  const aiMassKg = clamp(safeNum(input.aiMassKg, 900), 50, 50000);
  const closing = clamp(safeNum(input.relVelAlongNormalMs, 0), 0, 80);
  const massRatio = playerMassKg / Math.max(1, playerMassKg + aiMassKg);

  const rawDeltaV =
    closing > 0.15
      ? closing * massRatio * 2.95 + 1.25
      : closing * massRatio * 2.95;
  const boundedDeltaV = clamp(rawDeltaV, 0, cfg.maxPushDeltaVMs);

  const existing = clamp(
    safeNum(input.existingSpeedMs, 0),
    -cfg.maxCumulativeSpeedMs,
    cfg.maxCumulativeSpeedMs,
  );
  const cappedResultSpeedMs = clamp(
    existing + boundedDeltaV,
    -cfg.maxCumulativeSpeedMs,
    cfg.maxCumulativeSpeedMs,
  );
  const aiDeltaVMs =
    input.existingSpeedMs !== undefined
      ? Math.max(0, cappedResultSpeedMs - existing)
      : boundedDeltaV;

  const lateralContact = clamp(safeNum(input.lateralContactOffsetM, 0), -6, 6);
  const yawSpinRadS = clamp(lateralContact * closing * 0.085, -1.2, 1.2);
  // Keep player momentum strong when shoving AI vehicles back or over cliff edges.
  const playerSpeedLossFrac = clamp(
    closing > 0.5 ? (1 - massRatio) * 0.08 : 0,
    0,
    0.08,
  );

  return {
    aiDeltaVMs,
    cappedResultSpeedMs,
    yawSpinRadS,
    playerSpeedLossFrac,
  };
}

/**
 * Computes signed distance from the road cliff edge.
 * Positive = safely inside the road; negative = past the cliff lip.
 */
export function computeCliffEdgeDistM(params: AiCliffEdgeParams): AiCliffEdgeCheck {
  const halfWidth = Math.max(0.5, safeNum(params.roadWidthM, 4) * 0.5);
  const lat = safeNum(params.lateralOffsetM, 0) - safeNum(params.shelfOffsetM, 0);

  if (params.cliffSide === 'right') {
    return { cliffEdgeDistM: halfWidth - lat, cliffSign: 1 };
  }
  if (params.cliffSide === 'left') {
    return { cliffEdgeDistM: halfWidth + lat, cliffSign: -1 };
  }
  if (params.cliffSide === 'both') {
    return {
      cliffEdgeDistM: halfWidth - Math.abs(lat),
      cliffSign: lat >= 0 ? 1 : -1,
    };
  }
  return { cliffEdgeDistM: Infinity, cliffSign: 0 };
}

export function shouldTriggerCliffTumble(
  cliffEdgeDistM: number,
  thresholdM = DEFAULT_AI_TUMBLE_CONFIG.cliffLipTriggerDistM,
): boolean {
  const safeThreshold = safeNum(thresholdM, DEFAULT_AI_TUMBLE_CONFIG.cliffLipTriggerDistM);
  return Number.isFinite(cliffEdgeDistM) && cliffEdgeDistM < safeThreshold;
}

/**
 * Transitions an AI vehicle into active rigid-body-style cliff tumbling.
 */
export function beginAiCliffTumble(params: BeginAiTumbleParams): AiTumbleState {
  const cfg = mergeConfig(params.config);
  const pos = sanitizeVec3(params.worldPos);
  const rawVel = sanitizeVec3(params.initialVelWorld);

  // Cap horizontal launch speed and prevent upward rocket launches.
  let vx = rawVel.x;
  let vy = clamp(rawVel.y, -cfg.maxFallSpeedMs, 1.8);
  let vz = rawVel.z;

  const horizSpeed = Math.hypot(vx, vz);
  if (horizSpeed > cfg.maxCumulativeSpeedMs) {
    const scale = cfg.maxCumulativeSpeedMs / horizSpeed;
    vx *= scale;
    vz *= scale;
  }

  // Ensure a gentle outward nudge over the cliff lip if initial lateral push nearly decayed.
  if (params.outwardDirWorld) {
    const ox = safeNum(params.outwardDirWorld.x, 0);
    const oz = safeNum(params.outwardDirWorld.z, 0);
    const oLen = Math.hypot(ox, oz);
    if (oLen > 1e-4) {
      const ux = ox / oLen;
      const uz = oz / oLen;
      const outwardVel = vx * ux + vz * uz;
      const minOutwardMs = 2.2;
      if (outwardVel < minOutwardMs) {
        const boost = minOutwardMs - outwardVel;
        vx += ux * boost;
        vz += uz * boost;
      }
    }
  }

  // Re-enforce horizontal cap after outward nudge.
  const finalHoriz = Math.hypot(vx, vz);
  if (finalHoriz > cfg.maxCumulativeSpeedMs) {
    const scale = cfg.maxCumulativeSpeedMs / finalHoriz;
    vx *= scale;
    vz *= scale;
  }

  const cliffSign: -1 | 0 | 1 =
    params.cliffSign === 1 ? 1 : params.cliffSign === -1 ? -1 : 0;
  const rollDir = cliffSign !== 0 ? -cliffSign : 1;
  const initYaw = clamp(safeNum(params.initialYawRad, 0), -Math.PI * 2, Math.PI * 2);
  const initYawVel = safeNum(params.initialYawVelRadS, 0);

  return {
    active: true,
    pos,
    vel: { x: vx, y: vy, z: vz },
    rot: {
      pitch: 0,
      yaw: initYaw,
      roll: 0,
    },
    angVel: {
      pitch: clamp(0.55 + finalHoriz * 0.14, -cfg.maxAngVelRadS, cfg.maxAngVelRadS),
      yaw: clamp(initYawVel + cliffSign * 0.9, -cfg.maxAngVelRadS, cfg.maxAngVelRadS),
      roll: clamp(
        rollDir * (1.75 + finalHoriz * 0.24),
        -cfg.maxAngVelRadS,
        cfg.maxAngVelRadS,
      ),
    },
    elapsedS: 0,
    dropM: 0,
    launchY: pos.y,
    cliffSign,
    bounceCount: 0,
    readyToRecycle: false,
    hasRecycled: false,
  };
}

function estimateSlopeNormal(
  heightField: TumbleHeightFieldFn,
  x: number,
  z: number,
): Vec3 {
  const eps = 1.0;
  const hx1 = heightField(x + eps, z);
  const hx0 = heightField(x - eps, z);
  const hz1 = heightField(x, z + eps);
  const hz0 = heightField(x, z - eps);
  if (
    !Number.isFinite(hx1) ||
    !Number.isFinite(hx0) ||
    !Number.isFinite(hz1) ||
    !Number.isFinite(hz0)
  ) {
    return { x: 0, y: 1, z: 0 };
  }
  const nx = -(hx1 - hx0) / (2 * eps);
  const ny = 1;
  const nz = -(hz1 - hz0) / (2 * eps);
  const len = Math.hypot(nx, ny, nz);
  if (!Number.isFinite(len) || len < 1e-5) {
    return { x: 0, y: 1, z: 0 };
  }
  return { x: nx / len, y: ny / len, z: nz / len };
}

/**
 * Pure deterministic integration step for a tumbling AI vehicle.
 * Applies gravity (-9.81 m/s²), air/angular drag, pitch/yaw/roll tumbling,
 * optional terrain heightField slope bounce damping, and sets readyToRecycle
 * once dropM >= 18 m or elapsedS >= 4.5 s.
 */
export function stepAiCliffTumble(
  state: AiTumbleState,
  dt: number,
  heightField?: TumbleHeightFieldFn,
  config?: Partial<AiTumbleConfig>,
): AiTumbleState {
  if (!state.active || state.hasRecycled) {
    return state;
  }

  const cfg = mergeConfig(config);
  const safeDt = clamp(safeNum(dt, 0), 0, 0.1);
  if (safeDt <= 0) {
    return state;
  }

  let px = safeNum(state.pos.x, 0);
  let py = safeNum(state.pos.y, 0);
  let pz = safeNum(state.pos.z, 0);

  let vx = safeNum(state.vel.x, 0);
  let vy = safeNum(state.vel.y, 0);
  let vz = safeNum(state.vel.z, 0);

  let pitch = safeNum(state.rot.pitch, 0);
  let yaw = safeNum(state.rot.yaw, 0);
  let roll = safeNum(state.rot.roll, 0);

  let angPitch = clamp(safeNum(state.angVel.pitch, 0), -cfg.maxAngVelRadS, cfg.maxAngVelRadS);
  let angYaw = clamp(safeNum(state.angVel.yaw, 0), -cfg.maxAngVelRadS, cfg.maxAngVelRadS);
  let angRoll = clamp(safeNum(state.angVel.roll, 0), -cfg.maxAngVelRadS, cfg.maxAngVelRadS);

  // Gravity & air drag
  vy = clamp(vy - cfg.gravityMs2 * safeDt, -cfg.maxFallSpeedMs, cfg.maxFallSpeedMs);
  const airDrag = Math.exp(-cfg.airDragPerS * safeDt);
  vx *= airDrag;
  vz *= airDrag;

  // Clamp total speed to terminal velocity
  const speed = Math.hypot(vx, vy, vz);
  if (speed > cfg.maxFallSpeedMs) {
    const s = cfg.maxFallSpeedMs / speed;
    vx *= s;
    vy *= s;
    vz *= s;
  }

  // Integrate linear & angular motion
  px += vx * safeDt;
  py += vy * safeDt;
  pz += vz * safeDt;

  pitch += angPitch * safeDt;
  yaw += angYaw * safeDt;
  roll += angRoll * safeDt;

  const angDrag = Math.exp(-cfg.angDragPerS * safeDt);
  angPitch *= angDrag;
  angYaw *= angDrag;
  angRoll *= angDrag;

  let bounceCount = Math.max(0, Math.floor(safeNum(state.bounceCount, 0)));

  // Terrain / gorge slope collision and damped bounce
  if (heightField) {
    const groundY = heightField(px, pz);
    if (Number.isFinite(groundY)) {
      const floorY = groundY + cfg.vehicleHalfHeightM * 0.55;
      if (py < floorY) {
        py = floorY;
        const n = estimateSlopeNormal(heightField, px, pz);
        const vDotN = vx * n.x + vy * n.y + vz * n.z;
        if (vDotN < 0) {
          const vnX = vDotN * n.x;
          const vnY = vDotN * n.y;
          const vnZ = vDotN * n.z;
          const vtX = vx - vnX;
          const vtY = vy - vnY;
          const vtZ = vz - vnZ;

          vx = vtX * cfg.slopeFrictionDamping - vnX * cfg.bounceRestitution;
          vy = vtY * cfg.slopeFrictionDamping - vnY * cfg.bounceRestitution;
          vz = vtZ * cfg.slopeFrictionDamping - vnZ * cfg.bounceRestitution;

          // Damp angular spin on impact while imparting a subtle slope-tumbling torque
          const impactMag = Math.min(12, Math.abs(vDotN));
          const rollSign = state.cliffSign !== 0 ? -state.cliffSign : 1;
          angPitch = clamp(
            angPitch * 0.72 + impactMag * 0.12,
            -cfg.maxAngVelRadS,
            cfg.maxAngVelRadS,
          );
          angYaw = clamp(
            angYaw * 0.72 + (state.cliffSign || 1) * impactMag * 0.08,
            -cfg.maxAngVelRadS,
            cfg.maxAngVelRadS,
          );
          angRoll = clamp(
            angRoll * 0.76 + rollSign * impactMag * 0.16,
            -cfg.maxAngVelRadS,
            cfg.maxAngVelRadS,
          );

          bounceCount += 1;
        }
      }
    }
  }

  const launchY = safeNum(state.launchY, py);
  const elapsedS = safeNum(state.elapsedS, 0) + safeDt;
  const dropM = Math.max(safeNum(state.dropM, 0), Math.max(0, launchY - py));
  const readyToRecycle =
    state.readyToRecycle ||
    dropM >= cfg.minRecycleDropM ||
    elapsedS >= cfg.maxTumbleDurationS;

  return {
    active: true,
    pos: { x: safeNum(px), y: safeNum(py), z: safeNum(pz) },
    vel: { x: safeNum(vx), y: safeNum(vy), z: safeNum(vz) },
    rot: { pitch: safeNum(pitch), yaw: safeNum(yaw), roll: safeNum(roll) },
    angVel: { pitch: safeNum(angPitch), yaw: safeNum(angYaw), roll: safeNum(angRoll) },
    elapsedS,
    dropM,
    launchY,
    cliffSign: state.cliffSign,
    bounceCount,
    readyToRecycle,
    hasRecycled: false,
  };
}

export function markTumbleRecycled(state: AiTumbleState): AiTumbleState {
  return {
    ...state,
    active: false,
    readyToRecycle: true,
    hasRecycled: true,
  };
}
