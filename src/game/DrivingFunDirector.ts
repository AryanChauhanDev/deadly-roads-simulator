import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../schemas/index.ts';
import type { TacticalHazardQueryResult, WinchAnchorPoint } from '../world/TacticalHazards.ts';

/**
 * Driving Fun & Tactical Mastery Director (v0.9.9).
 *
 * Combines two proven off-road fun loops without altering `src/physics/*`:
 *   1. SnowRunner-style Tactical Quick-Winch: attaches a taut 3D amber-steel
 *      cable to the nearest anchor bollard ahead (<= 28 m), pulling struggling
 *      rigs cleanly out of corduroy bogs, boulder scree, or outer washout lips.
 *   2. Live Off-Road Skill Chain & CR Banking: rewards skillful heavy-vehicle
 *      driving (RAZOR EDGE, BOG CONQUEROR, CLEAN LINE, BLACK ICE SAVE, RETARDER
 *      DESCENT, NARROW PASS) with escalating combo multipliers (1.0x..3.0x)
 *      that bank real bonus credits into `saveGame.credits` when completed.
 */

export const MAX_WINCH_PULL_S = 4.5;
export const WINCH_COOLDOWN_S = 6.0;
const WINCH_LINE_SPEED_MS = 3.8;
const WINCH_FORCE_N = 90_000;
const WINCH_MAX_ACCEL_MS2 = 4.2;

/** Speed gained along the cable in one step: force over mass, up to line speed. */
export function winchDeltaV(speedAlongMs: number, massKg: number, dt: number): number {
  const accel = Math.min(WINCH_MAX_ACCEL_MS2, WINCH_FORCE_N / Math.max(1, massKg));
  return Math.max(0, Math.min(WINCH_LINE_SPEED_MS - speedAlongMs, accel * dt));
}
export const COMBO_BANK_DELAY_S = 3.2;

export type SkillId =
  | 'razor_edge'
  | 'bog_conqueror'
  | 'clean_line'
  | 'black_ice_save'
  | 'retarder_descent'
  | 'narrow_pass';

export interface SkillComboSnapshot {
  comboPoints: number;
  comboMultiplier: number;
  activeSkillLabel: string | null;
  bankTimerPct: number;
  justBankedCr: number;
  comboLostFlash: boolean;
}

export interface TacticalStatusSnapshot {
  activeHazard: {
    name: string;
    kind: string;
    advisory: string;
    inCleanLine: boolean;
  } | null;
  winchAvailable: boolean;
  winchActive: boolean;
  winchAnchorLabel: string | null;
  winchAnchorDistM: number;
  winchCooldownS: number;
  winchRemainingS: number;
  skillCombo: SkillComboSnapshot;
}

export interface WinchPullVector {
  active: boolean;
  dirX: number;
  dirY: number;
  dirZ: number;
  distanceM: number;
}

export interface DrivingFunUpdateInput {
  dt: number;
  playerWorldPos: Vec3;
  playerForwardDir: Vec3;
  originOffset: Vec3;
  speedKmh: number;
  pitchDeg: number;
  cliffEdgeDistM: number;
  brake: number;
  brakeHeatPct: number;
  lowRange: boolean;
  diffLock: boolean;
  awdEngaged: boolean;
  retarderActive: boolean;
  inMudBog: boolean;
  hazard: TacticalHazardQueryResult;
  nearestAnchor: WinchAnchorPoint | null;
  closestOncomingAiDistM: number;
  collisionImpulse: number;
}

export interface DrivingFunUpdateResult {
  winchPull: WinchPullVector;
  status: TacticalStatusSnapshot;
  bankedCredits: number;
  eventSound: 'winch_attach' | 'winch_release' | 'skill_bank' | null;
}

export class DrivingFunDirector {
  private cableMesh: Mesh | null = null;
  private cableMat: StandardMaterial | null = null;
  private readonly onBankCredits?: (credits: number) => void;

  // Winch state
  private activeAnchor: WinchAnchorPoint | null = null;
  private nearestAnchor: WinchAnchorPoint | null = null;
  private winchRemainingS = 0;
  private winchCooldownS = 0;
  private winchActive = false;

  // Skill combo state
  private comboPoints = 0;
  private comboMultiplier = 1.0;
  private comboBankTimerS = 0;
  private activeSkillLabel: string | null = null;
  private justBankedCr = 0;
  private justBankedTimerS = 0;
  private comboLostTimerS = 0;
  private lastBurstTimeS = new Map<SkillId, number>();
  private simTimeS = 0;
  private lastHazardIdSeen = new Set<string>();
  private lastPassedAiCooldownS = 0;
  private pendingSound: 'winch_attach' | 'winch_release' | 'skill_bank' | null = null;

  constructor(scene: Scene | null, onBankCredits?: (credits: number) => void) {
    this.onBankCredits = onBankCredits;
    if (scene && !this.isNullEngine(scene)) {
      this.cableMat = new StandardMaterial('v099-winch-cable-mat', scene);
      this.cableMat.diffuseColor = new Color3(0.95, 0.72, 0.2);
      this.cableMat.emissiveColor = new Color3(0.65, 0.44, 0.08);
      this.cableMat.specularColor = new Color3(0.9, 0.8, 0.6);
      this.cableMesh = MeshBuilder.CreateCylinder(
        'v099-winch-cable',
        { diameter: 0.055, height: 1, tessellation: 6 },
        scene,
      );
      this.cableMesh.material = this.cableMat;
      this.cableMesh.isPickable = false;
      this.cableMesh.isVisible = false;
      this.cableMesh.rotationQuaternion = Quaternion.Identity();
    }
  }

  private isNullEngine(scene: Scene): boolean {
    const engine = scene.getEngine();
    return !engine || /null/i.test(engine.name ?? '') || /null/i.test(engine.constructor?.name ?? '');
  }

  public isWinchActive(): boolean {
    return this.winchActive;
  }

  public toggleWinch(): boolean {
    if (this.winchActive) {
      this.releaseWinch();
      return false;
    }
    return this.activateWinch();
  }

  public activateWinch(): boolean {
    if (this.winchActive || this.winchCooldownS > 0 || !this.nearestAnchor) return false;
    this.activeAnchor = { ...this.nearestAnchor, worldPos: { ...this.nearestAnchor.worldPos } };
    this.winchActive = true;
    this.winchRemainingS = MAX_WINCH_PULL_S;
    this.pendingSound = 'winch_attach';
    return true;
  }

  public releaseWinch(): void {
    if (!this.winchActive) return;
    this.winchActive = false;
    this.activeAnchor = null;
    this.winchRemainingS = 0;
    this.winchCooldownS = WINCH_COOLDOWN_S;
    this.pendingSound = 'winch_release';
    if (this.cableMesh) this.cableMesh.isVisible = false;
  }

  public update(input: DrivingFunUpdateInput): DrivingFunUpdateResult {
    const dt = Math.max(0.0005, Math.min(0.1, input.dt));
    this.simTimeS += dt;
    this.nearestAnchor = input.nearestAnchor
      ? { ...input.nearestAnchor, worldPos: { ...input.nearestAnchor.worldPos } }
      : null;

    if (this.winchCooldownS > 0) {
      this.winchCooldownS = Math.max(0, this.winchCooldownS - dt);
    }
    if (this.justBankedTimerS > 0) {
      this.justBankedTimerS = Math.max(0, this.justBankedTimerS - dt);
      if (this.justBankedTimerS === 0) this.justBankedCr = 0;
    }
    if (this.comboLostTimerS > 0) {
      this.comboLostTimerS = Math.max(0, this.comboLostTimerS - dt);
    }
    if (this.lastPassedAiCooldownS > 0) {
      this.lastPassedAiCooldownS = Math.max(0, this.lastPassedAiCooldownS - dt);
    }

    // 1. Tactical Quick-Winch step
    let winchPull: WinchPullVector = { active: false, dirX: 0, dirY: 0, dirZ: 0, distanceM: 0 };
    if (this.winchActive && this.activeAnchor) {
      const dx = this.activeAnchor.worldPos.x - input.playerWorldPos.x;
      const dy = this.activeAnchor.worldPos.y - input.playerWorldPos.y;
      const dz = this.activeAnchor.worldPos.z - input.playerWorldPos.z;
      const dist = Math.hypot(dx, dy, dz);
      this.winchRemainingS = Math.max(0, this.winchRemainingS - dt);

      if (this.winchRemainingS <= 0 || dist < 3.2 || dist > 36 || input.brake > 0.6) {
        this.releaseWinch();
      } else {
        const inv = 1 / Math.max(0.001, dist);
        winchPull = {
          active: true,
          dirX: dx * inv,
          dirY: dy * inv,
          dirZ: dz * inv,
          distanceM: dist,
        };
        this.updateCableMesh(input.playerWorldPos, input.playerForwardDir, this.activeAnchor.worldPos, input.originOffset);
      }
    } else if (this.cableMesh) {
      this.cableMesh.isVisible = false;
    }

    // 2. Skill Chain & Combo Mastery step
    let bankedCredits = 0;
    if (input.collisionImpulse > 380) {
      if (this.comboPoints >= 25) {
        this.comboLostTimerS = 1.6;
      }
      this.comboPoints = 0;
      this.comboMultiplier = 1.0;
      this.comboBankTimerS = 0;
      this.activeSkillLabel = null;
    } else {
      const addContinuous = (skill: SkillId, label: string, ptsPerSec: number) => {
        if (this.activeSkillLabel !== label) {
          this.comboMultiplier = Math.min(3.0, Math.round((this.comboMultiplier + 0.1) * 10) / 10);
          this.activeSkillLabel = label;
        }
        this.comboPoints += ptsPerSec * dt;
        this.comboBankTimerS = COMBO_BANK_DELAY_S;
        this.lastBurstTimeS.set(skill, this.simTimeS);
      };

      const addBurst = (skill: SkillId, label: string, pts: number, cooldownS = 6.0) => {
        const prev = this.lastBurstTimeS.get(skill) ?? -999;
        if (this.simTimeS - prev < cooldownS) return;
        this.lastBurstTimeS.set(skill, this.simTimeS);
        this.comboMultiplier = Math.min(3.0, Math.round((this.comboMultiplier + 0.2) * 10) / 10);
        this.activeSkillLabel = label;
        this.comboPoints += pts;
        this.comboBankTimerS = COMBO_BANK_DELAY_S;
      };

      if (input.cliffEdgeDistM > 0 && input.cliffEdgeDistM <= 0.85 && input.speedKmh >= 18) {
        addContinuous('razor_edge', 'RAZOR EDGE', 90);
      } else if (
        (input.inMudBog || input.hazard.kind === 'corduroy_mud_trap') &&
        input.speedKmh >= 7 &&
        (input.lowRange || input.diffLock || input.awdEngaged)
      ) {
        addContinuous('bog_conqueror', 'BOG CONQUEROR', 110);
      } else if (
        input.retarderActive &&
        input.pitchDeg < -5 &&
        input.speedKmh >= 16 &&
        input.brakeHeatPct < 55
      ) {
        addContinuous('retarder_descent', 'RETARDER DESCENT', 85);
      }

      if (input.hazard.active && input.hazard.hazardId) {
        if (
          input.hazard.kind === 'black_ice_sheet' &&
          input.speedKmh >= 15 &&
          !this.lastHazardIdSeen.has(input.hazard.hazardId)
        ) {
          this.lastHazardIdSeen.add(input.hazard.hazardId);
          addBurst('black_ice_save', 'BLACK ICE SAVE', 140, 8.0);
        } else if (
          (input.hazard.kind === 'boulder_chicane' ||
            input.hazard.kind === 'cliff_washout_pinch' ||
            input.hazard.kind === 'corduroy_mud_trap') &&
          input.hazard.inCleanLine &&
          input.speedKmh >= 14 &&
          !this.lastHazardIdSeen.has(input.hazard.hazardId)
        ) {
          this.lastHazardIdSeen.add(input.hazard.hazardId);
          addBurst('clean_line', 'CLEAN LINE', 125, 7.0);
        }
      }

      if (
        input.closestOncomingAiDistM > 2.2 &&
        input.closestOncomingAiDistM <= 11.0 &&
        input.speedKmh >= 10 &&
        this.lastPassedAiCooldownS <= 0
      ) {
        this.lastPassedAiCooldownS = 9.0;
        addBurst('narrow_pass', 'NARROW PASS', 180, 9.0);
      }

      if (this.comboPoints > 0) {
        this.comboBankTimerS -= dt;
        if (this.comboBankTimerS <= 0) {
          bankedCredits = Math.max(10, Math.round(this.comboPoints * this.comboMultiplier * 0.25));
          this.justBankedCr = bankedCredits;
          this.justBankedTimerS = 2.6;
          this.comboPoints = 0;
          this.comboMultiplier = 1.0;
          this.comboBankTimerS = 0;
          this.activeSkillLabel = null;
          this.pendingSound = 'skill_bank';
          this.onBankCredits?.(bankedCredits);
        }
      }
    }

    const eventSound = this.pendingSound;
    this.pendingSound = null;

    const anchorForDist = this.winchActive ? this.activeAnchor : this.nearestAnchor;
    const anchorDistM = anchorForDist
      ? Math.round(
          Math.hypot(
            anchorForDist.worldPos.x - input.playerWorldPos.x,
            anchorForDist.worldPos.y - input.playerWorldPos.y,
            anchorForDist.worldPos.z - input.playerWorldPos.z,
          ) * 10,
        ) / 10
      : 0;

    return {
      winchPull,
      bankedCredits,
      eventSound,
      status: {
        activeHazard:
          input.hazard.active && input.hazard.name && input.hazard.kind && input.hazard.advisory
            ? {
                name: input.hazard.name,
                kind: input.hazard.kind,
                advisory: input.hazard.advisory,
                inCleanLine: input.hazard.inCleanLine,
              }
            : null,
        winchAvailable: Boolean(this.nearestAnchor) && this.winchCooldownS <= 0 && !this.winchActive,
        winchActive: this.winchActive,
        winchAnchorLabel: anchorForDist?.label ?? null,
        winchAnchorDistM: anchorDistM,
        winchCooldownS: Math.round(this.winchCooldownS * 10) / 10,
        winchRemainingS: Math.round(this.winchRemainingS * 10) / 10,
        skillCombo: {
          comboPoints: Math.round(this.comboPoints),
          comboMultiplier: this.comboMultiplier,
          activeSkillLabel: this.activeSkillLabel,
          bankTimerPct:
            this.comboPoints > 0
              ? Math.max(0, Math.min(100, (this.comboBankTimerS / COMBO_BANK_DELAY_S) * 100))
              : 0,
          justBankedCr: this.justBankedCr,
          comboLostFlash: this.comboLostTimerS > 0,
        },
      },
    };
  }

  private updateCableMesh(
    playerWorldPos: Vec3,
    forwardDir: Vec3,
    anchorWorldPos: Vec3,
    originOffset: Vec3,
  ): void {
    if (!this.cableMesh) return;
    const fLen = Math.hypot(forwardDir.x, forwardDir.z) || 1;
    // Start slightly forward on the front recovery bumper
    const start = new Vector3(
      playerWorldPos.x + (forwardDir.x / fLen) * 3.1 - originOffset.x,
      playerWorldPos.y + 0.95 - originOffset.y,
      playerWorldPos.z + (forwardDir.z / fLen) * 3.1 - originOffset.z,
    );
    const end = new Vector3(
      anchorWorldPos.x - originOffset.x,
      anchorWorldPos.y - originOffset.y,
      anchorWorldPos.z - originOffset.z,
    );
    const diff = end.subtract(start);
    const len = diff.length();
    if (len < 0.2) {
      this.cableMesh.isVisible = false;
      return;
    }
    this.cableMesh.isVisible = true;
    this.cableMesh.position.copyFrom(start).addInPlace(end).scaleInPlace(0.5);
    this.cableMesh.scaling.set(1, len, 1);

    const dir = diff.scale(1 / len);
    const up = Vector3.Up();
    const dot = Math.max(-1, Math.min(1, Vector3.Dot(up, dir)));
    if (dot < -0.999) {
      this.cableMesh.rotationQuaternion = Quaternion.RotationAxis(Vector3.Right(), Math.PI);
    } else if (dot > 0.999) {
      this.cableMesh.rotationQuaternion = Quaternion.Identity();
    } else {
      const axis = Vector3.Cross(up, dir).normalize();
      this.cableMesh.rotationQuaternion = Quaternion.RotationAxis(axis, Math.acos(dot));
    }
  }

  public dispose(): void {
    this.cableMesh?.dispose(false, false);
    this.cableMesh = null;
    this.cableMat?.dispose();
    this.cableMat = null;
    this.activeAnchor = null;
    this.nearestAnchor = null;
    this.lastHazardIdSeen.clear();
    this.lastBurstTimeS.clear();
  }
}
