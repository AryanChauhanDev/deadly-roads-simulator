import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { IPhysicsEnginePluginV2 } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsRaycastResult } from '@babylonjs/core/Physics/physicsRaycastResult';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import { PhysicsShapeBox, PhysicsShapeContainer } from '@babylonjs/core/Physics/v2/physicsShape';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { EventBus } from '../engine/EventBus.ts';
import type { DiscreteInputAction } from '../engine/InputManager.ts';
import {
  SURFACE_FRICTION_BASE,
  localToWorld,
  worldToLocal,
  type DriveHand,
  type GarageUpgradeId,
  type RoadSample,
  type SurfaceType,
  type TurnSignalState,
  type Vec3,
  type VehicleSpec,
  type VehicleTelemetry,
  type WeatherState,
} from '../schemas/index.ts';
import { ComponentDamageSystem } from './ComponentDamageSystem.ts';
import { COOLANT_CRITICAL_C, EngineThermalModel } from './EngineThermalModel.ts';
import type { TyreStepInput } from './TyreSystem.ts';
import {
  ackermannAngles,
  axleLoadsWithTransfer,
  bicycleYawRate,
  pacejkaLateralForce,
  selfAligningTorqueNm,
  steeringProfile,
  stepSteerAngle,
  type SteeringProfile,
} from './SteeringPhysics.ts';

const GRAVITY = 9.81;
/** How firmly locked tyres pull back to where they took hold (1/s²); settles without swinging. */
const STANDING_STIFFNESS = 30;
const AIR_DENSITY = 1.225;
const WATER_DENSITY = 1000;
const WATER_CD = 1.1;
const WATTS_PER_HP = 745.7;
const RPM_TO_RAD_S = (2 * Math.PI) / 60;
const DEFAULT_AMBIENT_C = 15;
/** About five minutes of critical overheating takes an engine to limp mode. */
const OVERHEAT_DAMAGE_PER_S = 1 / 300;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sign(v: number): number {
  return v >= 0 ? 1 : -1;
}

/**
 * Bicycle-model target yaw rate (rad/s) for a steered heavy vehicle.
 * Positive steer (D / right) at forward speed gives a positive yaw rate
 * (nose turns right in Babylon left-handed space); reversing flips it.
 * Capped by available tyre grip so full lock at speed plows progressively
 * instead of spinning or flipping the truck.
 */
export function computeTargetYawRate(
  vForwardMs: number,
  wheelbaseM: number,
  steerAngleRad: number,
  effectiveMu: number,
  profile: SteeringProfile = steeringProfile('truck'),
): number {
  // Bicycle model + understeer gradient + friction-circle grip cap
  // (SteeringPhysics.ts; Milliken/Gillespie formulation).
  return bicycleYawRate(vForwardMs, wheelbaseM, steerAngleRad, effectiveMu, profile);
}

export interface IWorldEnvironmentQuery {
  sampleRoad(worldPos: Vec3, hintSegmentId?: string): RoadSample;
  getWeatherState(): WeatherState;
  getWaterDepthM(worldPos: Vec3, roadSample: RoadSample): number;
  getOriginOffset(): Vec3;
  sampleTerrainFallback?(worldPos: Vec3): { elevationY: number; normal: Vec3 };
}

export interface VehicleControlInput {
  throttle: number;
  brake: number;
  steer: number;
  horn: boolean;
  actions?: readonly DiscreteInputAction[];
  autoShiftAssist?: boolean;
}

export interface UpgradePhysicsModifiers {
  tractionBonus: number;
  brakeCoolingBonus: number;
  springStiffnessMultiplier: number;
  powerMultiplier: number;
}

export const DEFAULT_UPGRADE_MODIFIERS: UpgradePhysicsModifiers = {
  tractionBonus: 0,
  brakeCoolingBonus: 0,
  springStiffnessMultiplier: 1,
  powerMultiplier: 1,
};

export function computeUpgradeModifiers(
  installedUpgrades: readonly GarageUpgradeId[],
): UpgradePhysicsModifiers {
  const mods: UpgradePhysicsModifiers = { ...DEFAULT_UPGRADE_MODIFIERS };
  for (const id of installedUpgrades) {
    if (id === 'tires_allterrain') mods.tractionBonus += 0.14;
    else if (id === 'brakes_ceramic') mods.brakeCoolingBonus += 0.35;
    else if (id === 'suspension_hd') {
      mods.springStiffnessMultiplier *= 1.18;
      mods.tractionBonus += 0.03;
    } else if (id === 'turbo_tune') mods.powerMultiplier *= 1.15;
  }
  return mods;
}

export interface HeavyVehiclePhysicsOptions {
  scene?: Scene;
  chassisNode?: TransformNode;
  managedOrigin?: boolean;
  eventBus?: EventBus;
  damageSystem?: ComponentDamageSystem;
  initialCargoKg?: number;
  initialPassengers?: number;
  initialFuelPct?: number;
  initialDriveHand?: DriveHand;
  installedUpgrades?: readonly GarageUpgradeId[];
  /** Effects already worked out by the upgrade resolver, for a spec with its parts in it. Replaces installedUpgrades. */
  upgradeModifiers?: UpgradePhysicsModifiers;
}

export class HeavyVehiclePhysics {
  /** Changes only through refit(). */
  public spec: VehicleSpec;
  public readonly damageSystem: ComponentDamageSystem;
  public readonly chassisNode: TransformNode | null;
  public readonly physicsBody: PhysicsBody | null = null;

  public readonly wheelAngles: number[];
  private readonly angularSpeeds: number[];
  public suspensionOffsets: number[];
  public wheelNormalLoadsN: number[];
  public wheelGrounded: boolean[];
  public currentWaterDepthM = 0;
  public lastHydroDragN = 0;
  public lastEffectiveBrakeFactor = 1;
  public lastRoadSample: RoadSample | null = null;

  private readonly eventBus?: EventBus;
  private readonly scene?: Scene;
  private readonly physicsPlugin: IPhysicsEnginePluginV2 | null = null;
  private readonly raycastResult = new PhysicsRaycastResult();
  private originUnsubscribe: (() => void) | null = null;

  private cargoKg: number;
  private passengerCount: number;
  private cabinMoment = {x: 0, z: 0};

  public setCabinLoad(luggageKg: number, count: number, moment: {x: number; z: number}): void {
    this.cabinMoment = moment;
    this.setPayload(luggageKg, count);
  }
  private totalMassKg: number;
  private centerOfMassOffset: Vec3;
  private inertiaTensor: Vec3;
  private upgradeMods: UpgradePhysicsModifiers;

  // Fallback analytical rigid-body state (used when no Havok PhysicsEngine is attached, e.g. unit tests)
  private fallbackLocalPos = new Vector3(0, 0, 0);
  private fallbackRot = Quaternion.Identity();
  private fallbackLinVel = new Vector3(0, 0, 0);
  private fallbackAngVel = new Vector3(0, 0, 0);
  private fallbackUp = new Vector3(0, 1, 0);
  private prevSuspCompression: number[];

  private gear = 1;
  private shiftCooldownS = 0;
  private reverseHoldTimerS = 0;
  private rpm: number;
  private steerAngleRad = 0;
  private lastSelfAligningTorqueNm = 0;
  private lowRange = false;
  private diffLock = false;
  private awdEngaged: boolean;
  private retarderActive = false;
  private handbrake = false;
  /** Brake set by a spawn, not by the driver: the first pedal releases it. */
  private spawnParked = false;
  /** Where the locked wheels took hold of the road (world space); null while rolling. */
  private standingAt: Vec3 | null = null;
  private headlights = false;
  private turnSignal: TurnSignalState = 'none';
  private hazardLights = false;
  private wipersActive = false;
  private doorsOpen = false;
  private driveHand: DriveHand;
  private fuelPct: number;
  private brakeHeatPct = 0;
  private airPressurePsi: number;
  private slipRatio = 0;
  private engineThermal: EngineThermalModel;
  private readonly tyreInputs: TyreStepInput[];
  private immobilized = false;
  private simTimeS = 0;
  private prevBrakePressed = false;
  private preStepSyncTicks = 0;
  private lastOriginOffset: Vec3 = { x: 0, y: 0, z: 0 };

  private telemetry: VehicleTelemetry;

  private readonly tmpForce = new Vector3();
  private readonly tmpTorque = new Vector3();
  private readonly tmpRayFrom = new Vector3();
  private readonly tmpRayTo = new Vector3();
  private readonly tmpForward = new Vector3();
  private readonly tmpRight = new Vector3();
  private readonly tmpUp = new Vector3();
  private readonly tmpLinVel = new Vector3();
  private readonly tmpAngVel = new Vector3();

  constructor(spec: VehicleSpec, options: HeavyVehiclePhysicsOptions = {}) {
    this.spec = spec;
    this.scene = options.scene;
    this.eventBus = options.eventBus;
    this.chassisNode = options.chassisNode ?? null;
    this.damageSystem =
      options.damageSystem ?? new ComponentDamageSystem(spec, options.eventBus);

    const wheelCount = spec.axles.length * 2;
    this.wheelAngles = Array(wheelCount).fill(0);
    this.angularSpeeds = Array(wheelCount).fill(0);
    this.suspensionOffsets = new Array<number>(wheelCount).fill(0);
    this.wheelNormalLoadsN = new Array<number>(wheelCount).fill(0);
    this.wheelGrounded = new Array<boolean>(wheelCount).fill(false);
    this.prevSuspCompression = new Array<number>(wheelCount).fill(0);
    this.engineThermal = new EngineThermalModel(spec.powerHp * WATTS_PER_HP);
    this.tyreInputs = Array.from({ length: wheelCount }, () => ({ loadN: 0, slipSpeedMs: 0 }));

    this.cargoKg = Math.max(0, options.initialCargoKg ?? 0);
    this.passengerCount = Math.max(0, options.initialPassengers ?? 0);
    this.fuelPct = clamp(options.initialFuelPct ?? 100, 0, 100);
    this.driveHand = options.initialDriveHand ?? spec.defaultDriveHand;
    this.awdEngaged = spec.drivetrain !== '4x2';
    this.rpm = spec.idleRpm;
    this.airPressurePsi = this.damageSystem.getState().airPressurePsi;
    this.brakeHeatPct = this.damageSystem.getState().brakeHeatPct;
    this.upgradeMods = options.upgradeModifiers ?? computeUpgradeModifiers(options.installedUpgrades ?? []);

    this.totalMassKg = spec.curbWeightKg;
    this.centerOfMassOffset = { ...spec.centerOfMassOffset };
    this.inertiaTensor = this.computeInertiaTensor(this.totalMassKg);

    // Initialize Havok PhysicsBody if scene has an active v2 physics plugin
    if (this.scene && this.chassisNode) {
      if (!this.chassisNode.rotationQuaternion) {
        this.chassisNode.rotationQuaternion = Quaternion.Identity();
      }
      const engine = this.scene.getPhysicsEngine();
      if (engine && engine.getPluginVersion() === 2) {
        this.physicsPlugin = engine.getPhysicsPlugin() as IPhysicsEnginePluginV2;
        const container = new PhysicsShapeContainer(this.scene);

        const lowerBox = new PhysicsShapeBox(
          new Vector3(0, spec.heightM * 0.34, 0),
          Quaternion.Identity(),
          new Vector3(spec.widthM * 0.88, spec.heightM * 0.36, spec.lengthM * 0.94),
          this.scene,
        );
        container.addChild(lowerBox);

        const upperZ = spec.category === 'truck' ? 1.55 : 0;
        const upperDepth = spec.category === 'truck' ? 1.75 : spec.lengthM * 0.9;
        const upperBox = new PhysicsShapeBox(
          new Vector3(0, spec.heightM * 0.72, upperZ),
          Quaternion.Identity(),
          new Vector3(spec.widthM * 0.82, spec.heightM * 0.38, upperDepth),
          this.scene,
        );
        container.addChild(upperBox);

        this.physicsBody = new PhysicsBody(
          this.chassisNode,
          PhysicsMotionType.DYNAMIC,
          false,
          this.scene,
        );
        this.physicsBody.shape = container;
        this.physicsBody.setLinearDamping(0.03);
        this.physicsBody.setAngularDamping(0.28);
        this.damageSystem.attachToPhysicsBody(this.physicsBody);
      }
    }

    this.recomputeMassAndCG();

    if (this.eventBus && !options.managedOrigin) {
      this.originUnsubscribe = this.eventBus.on('origin:rebase', ({ shiftDelta, newOriginOffset }) => {
        this.handleOriginRebase(shiftDelta, newOriginOffset);
      });
    }

    this.telemetry = this.buildTelemetry(0, 0, 25, 'gravel', false);
  }

  private computeInertiaTensor(massKg: number): Vec3 {
    const w = this.spec.widthM;
    const h = this.spec.heightM;
    const l = this.spec.lengthM;
    return {
      x: (1 / 12) * massKg * (h * h + l * l) * 1.15,
      y: (1 / 12) * massKg * (w * w + l * l) * 1.1,
      z: (1 / 12) * massKg * (w * w + h * h) * 1.25,
    };
  }

  public setPayload(cargoKg: number, passengerCount?: number): void {
    this.cargoKg = Math.max(0, cargoKg);
    if (passengerCount !== undefined) {
      this.passengerCount = Math.max(0, passengerCount);
    }
    this.recomputeMassAndCG();
  }

  public setUpgrades(installedUpgrades: readonly GarageUpgradeId[]): void {
    this.upgradeMods = computeUpgradeModifiers(installedUpgrades);
  }

  /** Takes the same vehicle with a different set of workshop parts, without respawning it. */
  public refit(spec: VehicleSpec, modifiers: UpgradePhysicsModifiers): void {
    if (spec.powerHp !== this.spec.powerHp) this.engineThermal = new EngineThermalModel(spec.powerHp * WATTS_PER_HP);
    this.spec = spec;
    this.upgradeMods = modifiers;
    this.recomputeMassAndCG();
  }

  public setDriveHand(hand: DriveHand): void {
    this.driveHand = hand;
  }

  public getDriveHand(): DriveHand {
    return this.driveHand;
  }

  public setFuelPct(pct: number): void {
    this.fuelPct = clamp(pct, 0, 100);
  }

  /** Hold a freshly spawned vehicle on the parking brake until a pedal is used. */
  public park(): void {
    this.handbrake = true;
    this.spawnParked = true;
  }

  public setImmobilized(immobilized: boolean): void {
    this.immobilized = immobilized;
    this.telemetry.immobilized = immobilized;
  }

  public setBrakeHeatAndAir(brakeHeatPct: number, airPressurePsi: number): void {
    this.brakeHeatPct = clamp(brakeHeatPct, 0, 100);
    this.airPressurePsi = clamp(airPressurePsi, 0, this.spec.airTankCapacityPsi);
  }

  public recomputeMassAndCG(): {
    mass: number;
    centerOfMass: Vec3;
    inertia: Vec3;
  } {
    const clampedPax = clamp(this.passengerCount, 0, Math.max(0, this.spec.passengerCapacity));
    const clampedCargo = clamp(this.cargoKg, 0, this.spec.maxPayloadKg * 1.3);
    const paxMassKg = clampedPax * 72;
    const totalMass = this.spec.curbWeightKg + clampedCargo + paxMassKg;

    const cargoRatio = clampedCargo / Math.max(1, this.spec.maxPayloadKg);
    const paxRatio = clampedPax / Math.max(1, this.spec.passengerCapacity);

    // Cargo shifts CG rearward and upward; bus roof/cabin load raises CG noticeably
    const cgShiftZ =
      this.spec.category === 'truck'
        ? -1.45 * (clampedCargo / Math.max(1, totalMass))
        : -0.45 * (paxMassKg / Math.max(1, totalMass)) - 0.65 * (clampedCargo / Math.max(1, totalMass));
    const cgShiftY =
      (this.spec.category === 'truck' ? 0.36 : 0.44) * cargoRatio +
      0.24 * paxRatio;

    const centerOfMass: Vec3 = {
      x: this.spec.centerOfMassOffset.x + this.cabinMoment.x / totalMass,
      y: this.spec.centerOfMassOffset.y + cgShiftY,
      z: this.spec.centerOfMassOffset.z + cgShiftZ + this.cabinMoment.z / totalMass,
    };

    const inertia = this.computeInertiaTensor(totalMass);

    this.totalMassKg = totalMass;
    this.centerOfMassOffset = centerOfMass;
    this.inertiaTensor = inertia;
    this.damageSystem.setTotalMassKg(totalMass);

    if (this.physicsBody) {
      this.physicsBody.setMassProperties({
        mass: totalMass,
        centerOfMass: new Vector3(centerOfMass.x, centerOfMass.y, centerOfMass.z),
        // Babylon wants inertia per unit mass. The full tensor made every body
        // ~10,000x too stiff to pitch or roll, so it never followed the road.
        inertia: new Vector3(inertia.x, inertia.y, inertia.z).scaleInPlace(1 / totalMass),
      });
    }

    return {
      mass: totalMass,
      centerOfMass,
      inertia,
    };
  }

  public getMassPropertiesSnapshot(): {
    mass: number;
    centerOfMass: Vec3;
    inertia: Vec3;
  } {
    return {
      mass: this.totalMassKg,
      centerOfMass: { ...this.centerOfMassOffset },
      inertia: { ...this.inertiaTensor },
    };
  }

  public placeAtWorldPose(
    worldPos: Vec3,
    rotationQuat: { x: number; y: number; z: number; w: number },
    originOffset: Vec3,
  ): void {
    this.lastOriginOffset = { ...originOffset };
    const local = worldToLocal(worldPos, originOffset);

    if (this.chassisNode) {
      this.chassisNode.position.set(local.x, local.y, local.z);
      if (!this.chassisNode.rotationQuaternion) {
        this.chassisNode.rotationQuaternion = new Quaternion();
      }
      this.chassisNode.rotationQuaternion.set(
        rotationQuat.x,
        rotationQuat.y,
        rotationQuat.z,
        rotationQuat.w,
      );
    }

    this.fallbackLocalPos.set(local.x, local.y, local.z);
    this.fallbackRot.set(rotationQuat.x, rotationQuat.y, rotationQuat.z, rotationQuat.w);
    this.fallbackLinVel.set(0, 0, 0);
    this.fallbackAngVel.set(0, 0, 0);
    this.prevSuspCompression.fill(0);

    if (this.physicsBody) {
      this.physicsBody.setLinearVelocity(Vector3.Zero());
      this.physicsBody.setAngularVelocity(Vector3.Zero());
      this.syncBodyToNode();
    }
  }

  public placeAlongRoadSample(sample: RoadSample, originOffset: Vec3, lateralOffsetM = 0): void {
    const worldPos: Vec3 = {
      x: sample.worldPos.x + sample.right.x * lateralOffsetM + sample.normal.x * 0.02,
      y: sample.worldPos.y + sample.right.y * lateralOffsetM + sample.normal.y * 0.02,
      z: sample.worldPos.z + sample.right.z * lateralOffsetM + sample.normal.z * 0.02,
    };

    const fwd = new Vector3(sample.tangent.x, sample.tangent.y, sample.tangent.z).normalize();
    const right = new Vector3(sample.right.x, sample.right.y, sample.right.z).normalize();
    const up = Vector3.Cross(fwd, right).normalize();
    const basis = new Matrix();
    Matrix.FromXYZAxesToRef(right, up, fwd, basis);
    const rot = Quaternion.FromRotationMatrix(basis);

    this.gear = 1;
    this.rpm = this.spec.idleRpm;
    this.setImmobilized(false);
    this.placeAtWorldPose(worldPos, { x: rot.x, y: rot.y, z: rot.z, w: rot.w }, originOffset);
  }

  /**
   * Moves the Havok body to its node now. Left to the next physics step, this
   * step's wheel forces act on a body still at the old place: a lever hundreds
   * of metres long.
   */
  private syncBodyToNode(): void {
    if (!this.physicsBody || !this.chassisNode) return;
    this.physicsBody.disablePreStep = false;
    this.preStepSyncTicks = 2;
    (this.physicsPlugin as HavokPlugin).setPhysicsBodyTransformation(this.physicsBody, this.chassisNode);
  }

  private handleOriginRebase(shiftDelta: Vec3, newOriginOffset: Vec3): void {
    this.lastOriginOffset = { ...newOriginOffset };
    if (this.chassisNode) {
      this.chassisNode.position.x -= shiftDelta.x;
      this.chassisNode.position.y -= shiftDelta.y;
      this.chassisNode.position.z -= shiftDelta.z;
    }
    this.fallbackLocalPos.x -= shiftDelta.x;
    this.fallbackLocalPos.y -= shiftDelta.y;
    this.fallbackLocalPos.z -= shiftDelta.z;

    if (this.physicsBody) {
      this.syncBodyToNode();
    }
  }

  public getWorldPosition(originOffset: Vec3 = this.lastOriginOffset): Vec3 {
    const lp = this.chassisNode ? this.chassisNode.position : this.fallbackLocalPos;
    return localToWorld({ x: lp.x, y: lp.y, z: lp.z }, originOffset);
  }

  public getLocalPosition(): Vec3 {
    const lp = this.chassisNode ? this.chassisNode.position : this.fallbackLocalPos;
    return { x: lp.x, y: lp.y, z: lp.z };
  }

  public getRotationQuat(): { x: number; y: number; z: number; w: number } {
    const q = this.chassisNode?.rotationQuaternion ?? this.fallbackRot;
    return { x: q.x, y: q.y, z: q.z, w: q.w };
  }

  /** Impact speed shed (player hit AI): scale velocity, no damage penalty. */
  public applyImpactSpeedLoss(frac: number): void {
    const keep = Math.max(0.35, 1 - Math.min(0.65, Math.max(0, frac)));
    if (this.physicsBody) {
      this.physicsBody.getLinearVelocityToRef(this.tmpLinVel);
      this.tmpLinVel.scaleInPlace(keep);
      this.physicsBody.setLinearVelocity(this.tmpLinVel);
    } else {
      this.fallbackLinVel.scaleInPlace(keep);
    }
  }

  public getLinearVelocity(): Vec3 {
    if (this.physicsBody) {
      this.physicsBody.getLinearVelocityToRef(this.tmpLinVel);
      return { x: this.tmpLinVel.x, y: this.tmpLinVel.y, z: this.tmpLinVel.z };
    }
    return {
      x: this.fallbackLinVel.x,
      y: this.fallbackLinVel.y,
      z: this.fallbackLinVel.z,
    };
  }

  public step(
    dt: number,
    input: VehicleControlInput,
    env: IWorldEnvironmentQuery,
  ): VehicleTelemetry {
    const safeDt = clamp(dt, 0.0005, 0.05);
    this.simTimeS += safeDt;

    if (this.physicsBody && this.preStepSyncTicks > 0) {
      this.preStepSyncTicks--;
      if (this.preStepSyncTicks === 0) {
        this.physicsBody.disablePreStep = true;
      }
    }

    if (this.spawnParked && (input.throttle > 0.05 || input.brake > 0.05)) {
      this.handbrake = false;
      this.spawnParked = false;
    }
    this.processActions(input.actions);

    const originOffset = env.getOriginOffset();
    this.lastOriginOffset = { ...originOffset };

    const worldPos = this.getWorldPosition(originOffset);
    const roadSample = env.sampleRoad(worldPos, this.lastRoadSample?.segmentId);
    this.lastRoadSample = roadSample;
    const weather = env.getWeatherState();
    const waterDepthM = env.getWaterDepthM(worldPos, roadSample);
    this.currentWaterDepthM = waterDepthM;

    const rot = this.chassisNode?.rotationQuaternion ?? this.fallbackRot;
    Vector3.Forward().rotateByQuaternionToRef(rot, this.tmpForward).normalize();
    Vector3.Right().rotateByQuaternionToRef(rot, this.tmpRight).normalize();
    Vector3.Up().rotateByQuaternionToRef(rot, this.tmpUp).normalize();

    if (this.physicsBody) {
      this.physicsBody.getLinearVelocityToRef(this.tmpLinVel);
      this.physicsBody.getAngularVelocityToRef(this.tmpAngVel);
    } else {
      this.tmpLinVel.copyFrom(this.fallbackLinVel);
      this.tmpAngVel.copyFrom(this.fallbackAngVel);
    }

    const damageMods = this.damageSystem.getModifiers();
    const throttle = clamp(input.throttle, 0, 1);
    const brake = clamp(input.brake, 0, 1);
    const steerInput = clamp(input.steer, -1, 1);

    const vForward = Vector3.Dot(this.tmpLinVel, this.tmpForward);
    const vRight = Vector3.Dot(this.tmpLinVel, this.tmpRight);
    const speedAbs = Math.abs(vForward);

    // 1. 4-point / 6-point Suspension Raycasts
    const localPos = this.chassisNode ? this.chassisNode.position : this.fallbackLocalPos;
    let groundedCount = 0;
    let totalNormalLoadN = 0;
    const avgHitNormal = new Vector3(0, 0, 0);

    for (let axleIdx = 0; axleIdx < this.spec.axles.length; axleIdx++) {
      const axle = this.spec.axles[axleIdx];
      const halfTrack = axle.trackWidthM * 0.5;
      const comps: [number, number] = [0, 0];
      const forces: [number, number] = [0, 0];
      const hitPoints: [Vector3, Vector3] = [Vector3.Zero(), Vector3.Zero()];
      const normals = [Vector3.Up(), Vector3.Up()];

      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const wheelIdx = axleIdx * 2 + sideIdx;
        const sideSign = sideIdx === 0 ? -1 : 1; // 0 = left (-X), 1 = right (+X)
        const mountY = axle.wheelRadiusM + axle.suspensionRestLengthM;
        const localMount = new Vector3(sideSign * halfTrack, mountY, axle.zOffsetM);
        const worldMount = localMount.rotateByQuaternionToRef(rot, new Vector3()).addInPlace(localPos);

        const rayLength = axle.suspensionRestLengthM + axle.wheelRadiusM + 0.08;
        this.tmpRayFrom.copyFrom(worldMount);
        this.tmpRayTo.copyFrom(this.tmpUp).scaleInPlace(-rayLength).addInPlace(worldMount);

        let hit = false;
        let hitDist = rayLength;
        const hitNormal = new Vector3(0, 1, 0);
        const hitPoint = new Vector3();

        if (this.physicsPlugin && this.physicsBody) {
          this.raycastResult.reset(this.tmpRayFrom, this.tmpRayTo);
          this.physicsPlugin.raycast(this.tmpRayFrom, this.tmpRayTo, this.raycastResult, {
            ignoreBody: this.physicsBody,
          });
          if (this.raycastResult.hasHit) {
            hit = true;
            hitDist = this.raycastResult.hitDistance;
            hitNormal.copyFrom(this.raycastResult.hitNormalWorld);
            hitPoint.copyFrom(this.raycastResult.hitPointWorld);
          }
        }
        if (!hit) {
          // Terrain heightfield fallback ALSO when Havok misses: chunk
          // colliders stream in around the player, so at spawn / mission
          // start / level switch the LOD0 collider may not exist yet and
          // the vehicle fell from the sky through the road (Aryan bug
          // 2026-12-19). The analytic heightfield is always available.
          // Analytical height query fallback for unit testing without Havok WASM
          const wheelWorld = localToWorld(
            { x: worldMount.x, y: worldMount.y, z: worldMount.z },
            originOffset,
          );
          const groundInfo = env.sampleTerrainFallback
            ? env.sampleTerrainFallback(wheelWorld)
            : { elevationY: roadSample.worldPos.y, normal: roadSample.normal };
          const localGroundY = groundInfo.elevationY - originOffset.y;
          const distToGround = worldMount.y - localGroundY;
          if (distToGround <= rayLength && distToGround >= -0.35) {
            hit = true;
            hitDist = Math.max(0.05, distToGround);
            hitNormal.set(groundInfo.normal.x, groundInfo.normal.y, groundInfo.normal.z).normalize();
            hitPoint.set(worldMount.x, localGroundY, worldMount.z);
          }
        }

        if (hit) {
          groundedCount++;
          avgHitNormal.addInPlace(hitNormal);
          const sag = damageMods.suspensionSagM[wheelIdx] ?? 0;
          const restLen = Math.max(0.12, axle.suspensionRestLengthM - sag);
          const wheelTravel = hitDist - axle.wheelRadiusM;
          const compression = clamp(restLen - wheelTravel, 0, restLen + 0.12);
          const compVel = this.wheelGrounded[wheelIdx]
            ? (compression - this.prevSuspCompression[wheelIdx]) / safeDt
            : -Vector3.Dot(this.tmpLinVel, this.tmpUp);
          this.prevSuspCompression[wheelIdx] = compression;

          const k =
            axle.springStiffnessNPerM *
            this.upgradeMods.springStiffnessMultiplier *
            (damageMods.suspensionStiffnessMultipliers[wheelIdx] ?? 1);
          const c = axle.damperNsPerM;

          const springForce = Math.max(0, compression * k + compVel * c);
          comps[sideIdx] = compression;
          forces[sideIdx] = springForce;
          hitPoints[sideIdx].copyFrom(hitPoint);
          normals[sideIdx].copyFrom(hitNormal).normalize();

          this.wheelGrounded[wheelIdx] = true;
          this.wheelNormalLoadsN[wheelIdx] = springForce;
          totalNormalLoadN += springForce;
          this.suspensionOffsets[wheelIdx] = axle.suspensionRestLengthM - wheelTravel;
        } else {
          this.prevSuspCompression[wheelIdx] = 0;
          this.wheelGrounded[wheelIdx] = false;
          this.wheelNormalLoadsN[wheelIdx] = 0;
          this.suspensionOffsets[wheelIdx] = -axle.suspensionRestLengthM * 0.35;
        }
      }

      // Anti-roll bar stabilization across the axle
      const antiRollStiffness = axle.springStiffnessNPerM * 0.28;
      const antiRoll = (comps[0] - comps[1]) * antiRollStiffness;
      const fLeft = Math.max(0, forces[0] + antiRoll);
      const fRight = Math.max(0, forces[1] - antiRoll);

      if (this.wheelGrounded[axleIdx * 2]) {
        this.applyWorldForceAtPoint(
          normals[0].scale(fLeft),
          hitPoints[0],
          safeDt,
        );
      }
      if (this.wheelGrounded[axleIdx * 2 + 1]) {
        this.applyWorldForceAtPoint(
          normals[1].scale(fRight),
          hitPoints[1],
          safeDt,
        );
      }
    }

    if (groundedCount > 0) {
      avgHitNormal.normalize();
    } else {
      avgHitNormal.copyFrom(this.tmpUp);
    }

    // 2. Steering angle — principled model (SteeringPhysics.ts):
    // speed-sensitive lock, input shaping, slew-rate limit, self-aligning
    // return-to-centre, per-category profile (truck/bus/tractor differ).
    const steerProfile = steeringProfile(this.spec.category);
    let lockMult = damageMods.steeringLockMultiplier;
    if (this.diffLock && (roadSample.surface === 'tarmac' || roadSample.surface === 'rock')) {
      lockMult *= 0.84; // locked diffs fight steering on high grip (real)
    }
    this.steerAngleRad = stepSteerAngle(
      this.steerAngleRad, steerInput, speedAbs, steerProfile, safeDt,
      lockMult, damageMods.steeringPullRad,
    );

    // 3. Gearbox & Reverse State Machine
    if (this.shiftCooldownS > 0) {
      this.shiftCooldownS = Math.max(0, this.shiftCooldownS - safeDt);
    }
    const autoShift = input.autoShiftAssist ?? true;
    if (autoShift) {
      if (this.gear === -1) {
        if (throttle > 0.08 && vForward > -0.6) {
          this.gear = 1;
          this.reverseHoldTimerS = 0;
        }
      } else if (speedAbs < 0.7 && brake > 0.25 && throttle < 0.05 && !this.handbrake) {
        this.reverseHoldTimerS += safeDt;
        if (this.reverseHoldTimerS > 0.3) {
          this.gear = -1;
        }
      } else {
        this.reverseHoldTimerS = 0;
      }
    }

    const lowRangeMult = this.lowRange ? this.spec.lowRangeMultiplier : 1.0;
    const maxGear = this.spec.forwardGearRatios.length;
    const activeGearRatio =
      this.gear === -1
        ? this.spec.reverseGearRatio
        : this.gear >= 1
          ? this.spec.forwardGearRatios[clamp(this.gear - 1, 0, maxGear - 1)]
          : 0;
    const totalDriveRatio = activeGearRatio * this.spec.finalDriveRatio * lowRangeMult;

    const avgWheelRadius = this.spec.axles[0].wheelRadiusM;
    const driveInput = this.doorsOpen || this.immobilized ? 0 : this.gear === -1 ? brake : throttle;
    const hasFuel = this.fuelPct > 0.01;
    const wheelOmega = vForward / avgWheelRadius;
    const coupledRpm =
      this.gear === 0 ? this.spec.idleRpm : Math.abs(wheelOmega) * totalDriveRatio * (60 / (2 * Math.PI));
    const launchSlipRpm =
      driveInput > 0.05 && speedAbs < 3.5 && this.gear !== 0
        ? this.spec.idleRpm + (this.spec.peakTorqueRpm - this.spec.idleRpm) * driveInput
        : this.spec.idleRpm;
    const targetRpm = hasFuel
      ? clamp(Math.max(coupledRpm, launchSlipRpm), this.spec.idleRpm, this.spec.redlineRpm * 1.04)
      : 0;
    this.rpm += (targetRpm - this.rpm) * (1 - Math.exp(-14 * safeDt));

    if (autoShift && this.gear >= 1 && this.shiftCooldownS <= 0 && groundedCount > 0) {
      const upshiftRpm = this.lowRange ? this.spec.redlineRpm * 0.84 : this.spec.redlineRpm * 0.89;
      const downshiftRpm = throttle > 0.8 ? this.spec.peakTorqueRpm * 0.92 : this.spec.peakTorqueRpm * 0.68;
      // Rolling back against a forward gear also spins the engine up; that is no reason to
      // shift up, which left a loaded truck in top gear with no pull on a climb.
      if (this.rpm >= upshiftRpm && this.gear < maxGear && throttle > 0.15 && vForward > 0) {
        this.gear++;
        this.shiftCooldownS = 0.42;
      // Judge by road speed: at a near stall clutch slip holds this.rpm above the
      // threshold, which left the box stuck in a high gear on a climb.
      } else if ((coupledRpm <= downshiftRpm || vForward < 0) && this.gear > 1) {
        this.gear--;
        this.shiftCooldownS = 0.35;
      }
    }

    // 4. Engine Torque, Traction, Air Brakes, Brake Fade & Water Hydrodynamics
    const rpmNorm = clamp(
      (this.rpm - this.spec.idleRpm) / Math.max(1, this.spec.redlineRpm - this.spec.idleRpm),
      0,
      1,
    );
    const torqueCurve =
      rpmNorm < 0.35
        ? 0.78 + (rpmNorm / 0.35) * 0.22
        : rpmNorm < 0.78
          ? 1.0 - ((rpmNorm - 0.35) / 0.43) * 0.08
          : 0.92 - ((rpmNorm - 0.78) / 0.22) * 0.24;

    const drivetrainEff = 0.87;
    // A diesel's governor cuts the fuel at its top speed, so each gear has a road speed it cannot
    // drive past. Rolling against the gear the clutch slips instead, and the engine still pushes.
    const drivingRpm = (this.gear === -1 ? -wheelOmega : wheelOmega) * totalDriveRatio * (60 / (2 * Math.PI));
    const governor = clamp((this.spec.redlineRpm * 1.08 - drivingRpm) / (this.spec.redlineRpm * 0.08), 0, 1);
    const engineTorqueNm = hasFuel
      ? this.spec.torqueNm *
        governor *
        Math.exp(-Math.max(0, worldPos.y - 1800) / 10500) * // approximate turbo derating
        torqueCurve *
        driveInput *
        this.upgradeMods.powerMultiplier *
        damageMods.engineTorqueMultiplier *
        (this.damageSystem.internalDamageOn ? this.engineThermal.torqueMultiplier : 1)
      : 0;

    const rawDriveForceN =
      this.gear === 0
        ? 0
        : (engineTorqueNm * totalDriveRatio * drivetrainEff) / avgWheelRadius;
    const signedDriveForceN = this.gear === -1 ? -rawDriveForceN : rawDriveForceN;

    const baseMu = SURFACE_FRICTION_BASE[roadSample.surface] ?? 0.72;
    const avgWheelTraction =
      damageMods.wheelTractionMultipliers.reduce((a, b) => a + b, 0) /
      Math.max(1, damageMods.wheelTractionMultipliers.length);
    const effectiveMu =
      baseMu *
      clamp(weather.surfaceFrictionMultiplier, 0.35, 1.15) *
      avgWheelTraction *
      (1 + this.upgradeMods.tractionBonus);

    const normalLoadForTraction =
      groundedCount > 0 ? (this.physicsBody ? totalNormalLoadN : this.totalMassKg * GRAVITY) : 0;

    let drivenAxleShare = 0.65;
    if (this.spec.drivetrain === '6x4') {
      drivenAxleShare = this.awdEngaged ? 0.84 : 0.62;
    } else if (this.spec.drivetrain !== '4x2') {
      drivenAxleShare = this.awdEngaged ? 1.0 : 0.62;
    }
    const isLoose = roadSample.surface !== 'tarmac';
    const diffBoost = this.diffLock && isLoose ? 1.24 : !this.diffLock && isLoose ? 0.86 : 1.0;

    const maxDriveTractionN = normalLoadForTraction * effectiveMu * drivenAxleShare * diffBoost;
    const maxBrakeTractionN = normalLoadForTraction * effectiveMu * 1.1;

    let clampedDriveForce = signedDriveForceN;
    let longSlip = 0;
    if (groundedCount === 0 || maxDriveTractionN <= 1) {
      clampedDriveForce = 0;
    } else if (Math.abs(signedDriveForceN) > maxDriveTractionN && maxDriveTractionN > 1) {
      clampedDriveForce = sign(signedDriveForceN) * maxDriveTractionN;
      longSlip = clamp((Math.abs(signedDriveForceN) - maxDriveTractionN) / maxDriveTractionN, 0, 1);
    }

    // Air Brake PSI depletion & engine compressor recovery
    const activeServiceBrake = this.doorsOpen ? 1 : this.gear === -1 ? throttle : brake;
    const brakePressed = activeServiceBrake > 0.08;
    if (brakePressed && !this.prevBrakePressed) {
      this.airPressurePsi = Math.max(0, this.airPressurePsi - 1.8);
    }
    this.prevBrakePressed = brakePressed;

    if (brakePressed && groundedCount > 0) {
      this.airPressurePsi = Math.max(0, this.airPressurePsi - 3.6 * activeServiceBrake * safeDt);
    }
    if (hasFuel) {
      const compressorRate = 1.6 + 2.8 * rpmNorm;
      this.airPressurePsi = Math.min(
        this.spec.airTankCapacityPsi,
        this.airPressurePsi + compressorRate * safeDt,
      );
    }

    // Brake heat & fade above 65%
    const heatFactor = Math.max(0, 1 - this.upgradeMods.brakeCoolingBonus);
    if (brakePressed && speedAbs > 0.8 && groundedCount > 0) {
      const heatGen = activeServiceBrake * speedAbs * 0.95 * heatFactor;
      this.brakeHeatPct = clamp(this.brakeHeatPct + heatGen * safeDt, 0, 100);
    }
    const coolingRate = (2.0 + speedAbs * 0.34) * (1 + this.upgradeMods.brakeCoolingBonus);
    this.brakeHeatPct = clamp(this.brakeHeatPct - coolingRate * safeDt, 0, 100);

    const fadeFactor =
      this.brakeHeatPct > 65
        ? clamp(1 - ((this.brakeHeatPct - 65) / 35) * 0.68, 0.32, 1.0)
        : 1.0;
    const airFactor =
      this.airPressurePsi >= 55
        ? 1.0
        : clamp(0.28 + (this.airPressurePsi / 55) * 0.72, 0.28, 1.0);
    this.lastEffectiveBrakeFactor = fadeFactor * airFactor * damageMods.brakeClampingMultiplier;

    let serviceBrakeForce = 0;
    if (brakePressed && groundedCount > 0 && speedAbs > 0.05) {
      const maxServiceN =
        this.totalMassKg * GRAVITY * 0.86 * activeServiceBrake * this.lastEffectiveBrakeFactor;
      serviceBrakeForce = -sign(vForward) * Math.min(maxServiceN, maxBrakeTractionN);
    }

    let retarderForce = 0;
    if (
      this.retarderActive &&
      throttle < 0.05 &&
      vForward > 1.5 &&
      this.gear >= 1 &&
      groundedCount > 0
    ) {
      const retarderCapN =
        this.totalMassKg *
        GRAVITY *
        0.24 *
        (0.45 + 0.55 * rpmNorm) *
        (this.lowRange ? 1.35 : 1.0);
      retarderForce = -Math.min(retarderCapN, maxBrakeTractionN * 0.65);
    }

    let handbrakeForce = 0;
    if (this.handbrake && groundedCount > 0 && speedAbs > 0.05) {
      const holdN = this.totalMassKg * GRAVITY * 0.74 * damageMods.brakeClampingMultiplier;
      handbrakeForce = -sign(vForward) * Math.min(holdN, maxBrakeTractionN * 0.8);
    }

    // Standing on the brakes: locked tyres hold their place on the road against the slope and the
    // engine, up to what the brakes and the grip can take. Beyond that they slide and take hold anew.
    // By place, not by speed: opposing speed alone always lets a parked vehicle creep downhill.
    const standing = groundedCount > 0 && speedAbs < 0.35 && (this.handbrake || (brakePressed && this.gear >= 1));
    let sidePullMs2 = 0;
    if (standing) {
      const held = (this.standingAt ??= { ...worldPos });
      const dx = held.x - worldPos.x, dy = held.y - worldPos.y, dz = held.z - worldPos.z;
      const pullMs2 = STANDING_STIFFNESS * (dx * this.tmpForward.x + dy * this.tmpForward.y + dz * this.tmpForward.z);
      sidePullMs2 = STANDING_STIFFNESS * (dx * this.tmpRight.x + dy * this.tmpRight.y + dz * this.tmpRight.z);
      const handN = this.handbrake
        ? Math.min(this.totalMassKg * GRAVITY * 0.74 * damageMods.brakeClampingMultiplier, maxBrakeTractionN * 0.8)
        : 0;
      const serviceN = brakePressed
        ? Math.min(this.totalMassKg * GRAVITY * 0.86 * activeServiceBrake * this.lastEffectiveBrakeFactor, maxBrakeTractionN)
        : 0;
      const limitN = Math.max(handN, serviceN);
      const neededN = this.totalMassKg * (GRAVITY * this.tmpForward.y + pullMs2 - vForward * 12) - clampedDriveForce;
      if (Math.abs(neededN) > limitN) this.standingAt = null;
      serviceBrakeForce = 0;
      handbrakeForce = clamp(neededN, -limitN, limitN);
    } else {
      this.standingAt = null;
    }

    // Rolling resistance (amplified by wheel damage) & aerodynamic drag
    const avgDragMult =
      damageMods.wheelDragMultipliers.reduce((a, b) => a + b, 0) /
      Math.max(1, damageMods.wheelDragMultipliers.length);
    const crr = (roadSample.surface === 'mud' ? 0.055 : roadSample.surface === 'gravel' ? 0.03 : 0.022) * avgDragMult;
    const rollingResForce =
      groundedCount > 0 && speedAbs > 0.05 ? -sign(vForward) * normalLoadForTraction * crr : 0;

    const frontalArea = this.spec.widthM * this.spec.heightM * 0.84;
    const aeroCd = this.spec.category === 'bus' ? 0.62 : 0.78;
    const aeroDragForce = -0.5 * AIR_DENSITY * aeroCd * frontalArea * vForward * speedAbs;

    // Water-crossing quadratic hydrodynamic drag
    const effectiveDepth =
      roadSample.surface === 'water_crossing' ? Math.max(waterDepthM, 0.42) : waterDepthM;
    let hydroDragForce = 0;
    if (effectiveDepth > 0.05) {
      const submergedArea = this.spec.widthM * clamp(effectiveDepth - 0.1, 0.08, 0.75);
      hydroDragForce = -0.5 * WATER_DENSITY * WATER_CD * submergedArea * vForward * speedAbs;
    }
    this.lastHydroDragN = hydroDragForce;

    const totalLongForce =
      clampedDriveForce +
      serviceBrakeForce +
      retarderForce +
      handbrakeForce +
      rollingResForce +
      aeroDragForce +
      hydroDragForce;

    // 5. Lateral Tire Forces, Yaw Torque & Crosswind
    const halfWB = this.spec.wheelbaseM * 0.5;
    const sideArea = this.spec.lengthM * this.spec.heightM;
    const windForceLat = weather.crosswindMps * (sideArea / 22);

    let totalLatForce = windForceLat;
    let yawTorqueNm = 0;
    let latSlip = 0;

    if (groundedCount > 0) {
      if (speedAbs < 1.2) {
        // Low-speed lateral damping & smooth kinematic yaw
        const limit = effectiveMu * normalLoadForTraction;
        // Tyres do not creep sideways: they hold the slope across the vehicle, up to their grip.
        totalLatForce += clamp(this.totalMassKg * (GRAVITY * this.tmpRight.y + sidePullMs2 - vRight * 8.5), -limit, limit);
        const targetYawRate = (vForward / Math.max(2.0, this.spec.wheelbaseM)) * Math.tan(this.steerAngleRad);
        yawTorqueNm = (targetYawRate - this.tmpAngVel.y) * this.inertiaTensor.y * 8.0;
      } else {
        const yawRate = this.tmpAngVel.y;
        const vLatFront = vRight + yawRate * halfWB;
        const vLatRear = vRight - yawRate * halfWB;
        const slipFront = Math.atan2(vLatFront, speedAbs) - this.steerAngleRad * sign(vForward);
        const slipRear = Math.atan2(vLatRear, speedAbs);

        // Pacejka-lite axle forces with weight transfer + friction
        // ellipse (combined slip): longitudinal demand eats lateral grip.
        const profile = steeringProfile(this.spec.category);
        const longAccel = totalLongForce / Math.max(1, this.totalMassKg);
        const latAccel = (vForward * yawRate);
        const trackM = this.spec.axles[0]?.trackWidthM ?? 2.0;
        const [frontLoadN, rearLoadN] = axleLoadsWithTransfer(
          this.totalMassKg, profile, this.spec.wheelbaseM, longAccel, latAccel, trackM,
        );
        const ellipseScale = Math.sqrt(Math.max(0.15, 1 - longSlip * longSlip * 0.85));
        const frontLat = pacejkaLateralForce(
          slipFront, frontLoadN, effectiveMu * ellipseScale, profile.frontStiffnessPerLoad,
        );
        const rearLat = pacejkaLateralForce(
          slipRear, rearLoadN,
          effectiveMu * ellipseScale * (this.handbrake ? 0.3 : 1.0),
          profile.rearStiffnessPerLoad,
        );
        this.lastSelfAligningTorqueNm = selfAligningTorqueNm(frontLat, speedAbs);
        const fPeak = Math.max(1, effectiveMu * frontLoadN);
        const rPeak = Math.max(1, effectiveMu * rearLoadN);
        latSlip = clamp(Math.max(Math.abs(frontLat) / fPeak, Math.abs(rearLat) / rPeak), 0, 1);

        // Scaled so tyres provide centripetal force for the yaw drive
        // without the old sideways-slide (vRight reached ~4 m/s at 30 km/h
        // while the nose stayed straight).
        totalLatForce += (frontLat + rearLat) * 0.62 - vRight * this.totalMassKg * 0.55;
        // Left-handed (+Z fwd, +X right): frontLat > 0 (+X right) induces +Y clockwise yaw torque
        yawTorqueNm =
          (frontLat * halfWB - rearLat * halfWB) +
          damageMods.wheelPullBias * this.totalMassKg * 1.8 -
          yawRate * this.inertiaTensor.y * 1.8;
      }
    }

    this.slipRatio = clamp(Math.max(longSlip, latSlip), 0, 1);

    // Apply net longitudinal + lateral force & yaw torque to Havok or fallback integrator
    this.tmpForce
      .copyFrom(this.tmpForward)
      .scaleInPlace(totalLongForce)
      .addInPlace(this.tmpRight.scale(totalLatForce));
    this.applyWorldForceAtCG(this.tmpForce, safeDt);

    if (Math.abs(yawTorqueNm) > 1e-3) {
      this.tmpTorque.copyFrom(this.tmpUp).scaleInPlace(yawTorqueNm);
      this.applyWorldTorque(this.tmpTorque, safeDt);
    }

    // Yaw drive (M4b steering fix): measured in-browser, the Havok body's
    // angular velocity stayed ~0.0001 rad/s under ~91,000 Nm of yaw torque
    // (heading frozen while the truck slid sideways), so torque alone does
    // not turn the vehicle. Drive the grounded yaw rate directly toward the
    // bicycle-model target, preserving pitch/roll angular velocity. This is
    // deterministic (fixed-dt) and keeps Havok for translation/collisions.
    if (groundedCount > 0 && !this.immobilized) {
      const targetYawRate = computeTargetYawRate(
        vForward,
        this.spec.wheelbaseM,
        this.steerAngleRad,
        effectiveMu,
        steeringProfile(this.spec.category),
      );
      // The yaw drive owns heading, so yaw comes from the start of the step.
      // Pitch and roll are re-read: suspension impulses have already changed
      // them this step and the write below would throw that away.
      const currentYawRate = Vector3.Dot(this.tmpAngVel, this.tmpUp);
      this.physicsBody?.getAngularVelocityToRef(this.tmpAngVel);
      const blend = 1 - Math.exp(-(speedAbs < 4 ? 7.0 : 4.5) * safeDt);
      const nextYawRate = currentYawRate + (targetYawRate - currentYawRate) * blend;
      // Perpendicular (pitch/roll) angular velocity, lightly damped.
      const perp = this.tmpAngVel
        .subtract(this.tmpUp.scale(Vector3.Dot(this.tmpAngVel, this.tmpUp)))
        .scaleInPlace(Math.exp(-1.2 * safeDt));
      const nextAngVel = perp.addInPlace(this.tmpUp.scale(nextYawRate));
      if (this.physicsBody) {
        this.physicsBody.setAngularVelocity(nextAngVel);
      } else {
        this.fallbackAngVel.copyFrom(nextAngVel);
      }
      this.tmpAngVel.copyFrom(nextAngVel);
    }

    // Step analytical fallback body if no Havok body is present
    if (!this.physicsBody) {
      this.stepFallbackBody(safeDt, env, roadSample, originOffset, avgHitNormal, groundedCount > 0);
    }

    // Update wheel spin, fuel, damage clock, and telemetry
    const yaw = Vector3.Dot(this.tmpAngVel, this.tmpUp);
    // How much faster the driven tread would run than the ground if it spun freely.
    const wheelspinMs =
      totalDriveRatio > 0
        ? Math.max(0, (this.rpm * RPM_TO_RAD_S * avgWheelRadius) / totalDriveRatio - speedAbs)
        : 0;
    for (let i = 0; i < this.wheelAngles.length; i++) {
      const axle = this.spec.axles[i >> 1];
      const x = (i % 2 ? 1 : -1) * axle.trackWidthM / 2;
      const angle = axle.steerable ? this.steerAngleRad : 0;
      const rolling = (vForward - yaw * x) * Math.cos(angle)
        + (vRight + yaw * axle.zOffsetM) * Math.sin(angle);
      const slip = axle.driven || this.awdEngaged ? longSlip * driveInput : 0;
      const locked = (this.handbrake && !axle.steerable)
        || (activeServiceBrake * this.lastEffectiveBrakeFactor * 0.86 > effectiveMu && speedAbs > 1);
      if (locked) this.angularSpeeds[i] = 0;
      else if (this.wheelGrounded[i]) {
        this.angularSpeeds[i] = rolling * (1 + slip * 0.65) / axle.wheelRadiusM;
      } else this.angularSpeeds[i] *= Math.exp(-0.25 * safeDt);
      this.wheelAngles[i] += this.angularSpeeds[i] * safeDt;

      const tyre = this.tyreInputs[i];
      // The analytic fallback holds the body up without spring force, so it
      // shares the weight evenly, as normalLoadForTraction does.
      const loadN = this.physicsBody
        ? this.wheelNormalLoadsN[i]
        : (this.totalMassKg * GRAVITY) / this.wheelAngles.length;
      tyre.loadN = this.wheelGrounded[i] ? loadN : 0;
      tyre.slipSpeedMs = locked ? speedAbs : slip * wheelspinMs;
    }

    const ambientC = weather.temperatureC ?? DEFAULT_AMBIENT_C;
    this.damageSystem.tyres.step(safeDt, this.tyreInputs, {
      speedMs: vForward,
      surface: roadSample.surface,
      ambientC,
      failures: this.damageSystem.internalDamageOn,
    });
    this.engineThermal.step(safeDt, {
      brakePowerW: engineTorqueNm * this.rpm * RPM_TO_RAD_S,
      running: hasFuel,
      speedMs: speedAbs,
      ambientC,
      altitudeM: worldPos.y,
      engineHealth: this.damageSystem.getComponentHealth('engine'),
    });
    if (this.engineThermal.coolantC > COOLANT_CRITICAL_C) {
      this.damageSystem.wearComponent('engine', OVERHEAT_DAMAGE_PER_S * safeDt);
    }

    if (hasFuel) {
      const burnPerSec = (0.0008 + throttle * 0.0045) * (0.5 + 0.5 * rpmNorm);
      this.fuelPct = clamp(this.fuelPct - burnPerSec * safeDt, 0, 100);
    }

    this.damageSystem.stepClock(safeDt, this.brakeHeatPct, this.airPressurePsi);

    const cliffEdgeDistM = this.computeCliffEdgeDist(worldPos, roadSample);
    this.telemetry = this.buildTelemetry(
      throttle,
      brake,
      cliffEdgeDistM,
      roadSample.surface,
      input.horn,
    );
    return this.telemetry;
  }

  private applyWorldForceAtPoint(force: Vector3, point: Vector3, dt: number): void {
    if (this.physicsBody) {
      this.physicsBody.applyForce(force, point);
    } else {
      this.fallbackLinVel.addInPlace(force.scale(dt / this.totalMassKg));
      const cg = this.fallbackLocalPos;
      const r = point.subtract(cg);
      const torque = Vector3.Cross(r, force);
      this.fallbackAngVel.x += (torque.x / this.inertiaTensor.x) * dt;
      this.fallbackAngVel.y += (torque.y / this.inertiaTensor.y) * dt;
      this.fallbackAngVel.z += (torque.z / this.inertiaTensor.z) * dt;
    }
  }

  private applyWorldForceAtCG(force: Vector3, dt: number): void {
    if (this.physicsBody) {
      const center = this.physicsBody.getObjectCenterWorld();
      this.physicsBody.applyForce(force, center);
    } else {
      this.fallbackLinVel.addInPlace(force.scale(dt / this.totalMassKg));
    }
  }

  private applyWorldTorque(torque: Vector3, dt: number): void {
    if (this.physicsBody) {
      this.physicsBody.applyTorque(torque);
    } else {
      this.fallbackAngVel.x += (torque.x / this.inertiaTensor.x) * dt;
      this.fallbackAngVel.y += (torque.y / this.inertiaTensor.y) * dt;
      this.fallbackAngVel.z += (torque.z / this.inertiaTensor.z) * dt;
    }
  }

  private stepFallbackBody(
    dt: number,
    env: IWorldEnvironmentQuery,
    roadSample: RoadSample,
    originOffset: Vec3,
    groundNormal: Vector3,
    grounded: boolean,
  ): void {
    // Gravity
    this.fallbackLinVel.y -= GRAVITY * dt;
    this.fallbackLinVel.scaleInPlace(Math.max(0, 1 - 0.03 * dt));
    this.fallbackAngVel.scaleInPlace(Math.max(0, 1 - 0.85 * dt));

    this.fallbackLocalPos.addInPlace(this.fallbackLinVel.scale(dt));

    // Align smoothly with ground normal when grounded
    if (grounded) {
      this.fallbackUp.copyFrom(this.tmpUp);
      Vector3.LerpToRef(this.fallbackUp, groundNormal, 1 - Math.exp(-10 * dt), this.fallbackUp);
      this.fallbackUp.normalize();
    }

    const angSpeed = this.fallbackAngVel.length();
    if (angSpeed > 1e-5) {
      const axis = this.fallbackAngVel.scale(1 / angSpeed);
      const dq = Quaternion.RotationAxis(axis, angSpeed * dt);
      dq.multiplyToRef(this.fallbackRot, this.fallbackRot);
      this.fallbackRot.normalize();
    }

    // Clamp to fallback terrain if penetrating
    const wPos = localToWorld(
      { x: this.fallbackLocalPos.x, y: this.fallbackLocalPos.y, z: this.fallbackLocalPos.z },
      originOffset,
    );
    const groundInfo = env.sampleTerrainFallback
      ? env.sampleTerrainFallback(wPos)
      : { elevationY: roadSample.worldPos.y, normal: roadSample.normal };
    const localGroundY = groundInfo.elevationY - originOffset.y;
    if (this.fallbackLocalPos.y < localGroundY) {
      this.fallbackLocalPos.y = localGroundY;
      if (this.fallbackLinVel.y < 0) this.fallbackLinVel.y = 0;
    }

    if (this.chassisNode) {
      this.chassisNode.position.copyFrom(this.fallbackLocalPos);
      this.chassisNode.rotationQuaternion?.copyFrom(this.fallbackRot);
    }
  }

  private processActions(actions?: readonly DiscreteInputAction[]): void {
    if (!actions || actions.length === 0) return;
    const maxGear = this.spec.forwardGearRatios.length;

    for (const act of actions) {
      switch (act) {
        case 'toggle_handbrake':
          this.handbrake = !this.handbrake;
          this.spawnParked = false;
          break;
        case 'toggle_low_range':
          this.lowRange = !this.lowRange;
          break;
        case 'toggle_diff_lock':
          this.diffLock = !this.diffLock;
          break;
        case 'toggle_awd':
          if (this.spec.drivetrain !== '4x2') {
            this.awdEngaged = !this.awdEngaged;
          }
          break;
        case 'toggle_retarder':
          this.retarderActive = !this.retarderActive;
          break;
        case 'gear_up':
          if (this.gear === -1) this.gear = 0;
          else if (this.gear < maxGear) this.gear++;
          break;
        case 'gear_down':
          if (this.gear > 1) this.gear--;
          else if (this.gear === 1) this.gear = 0;
          else if (this.gear === 0) this.gear = -1;
          break;
        case 'toggle_headlights':
          this.headlights = !this.headlights;
          break;
        case 'toggle_hazards':
          this.hazardLights = !this.hazardLights;
          break;
        case 'signal_left':
          this.turnSignal = this.turnSignal === 'left' ? 'none' : 'left';
          break;
        case 'signal_right':
          this.turnSignal = this.turnSignal === 'right' ? 'none' : 'right';
          break;
        case 'toggle_wipers':
          this.wipersActive = !this.wipersActive;
          break;
        case 'toggle_doors':
          if (this.spec.category === 'bus' && Math.abs(this.getTelemetry().speedKmh) < 0.5) {
            this.doorsOpen = !this.doorsOpen;
          }
          break;
        case 'toggle_drive_hand':
          this.driveHand = this.driveHand === 'LHD' ? 'RHD' : 'LHD';
          break;
        default:
          break;
      }
    }
  }

  public setDoorsOpen(open: boolean): void {
    if (this.spec.category === 'bus') {
      this.doorsOpen = open;
    }
  }

  private computeCliffEdgeDist(worldPos: Vec3, roadSample: RoadSample): number {
    if (roadSample.cliffSide === 'none') return 25;
    const dx = worldPos.x - roadSample.worldPos.x;
    const dy = worldPos.y - roadSample.worldPos.y;
    const dz = worldPos.z - roadSample.worldPos.z;
    const signedRightM =
      dx * roadSample.right.x + dy * roadSample.right.y + dz * roadSample.right.z;
    const halfRoad = roadSample.widthM * 0.5;
    const halfVeh = this.spec.widthM * 0.5;
    const distRight = halfRoad - signedRightM - halfVeh + (roadSample.shelfOffsetM ?? 0);
    const distLeft = halfRoad + signedRightM - halfVeh - (roadSample.shelfOffsetM ?? 0);

    let raw = 25;
    if (roadSample.cliffSide === 'right') raw = distRight;
    else if (roadSample.cliffSide === 'left') raw = distLeft;
    else if (roadSample.cliffSide === 'both') raw = Math.min(distLeft, distRight);
    return clamp(raw, -50, 50);
  }

  private buildTelemetry(
    throttle: number,
    brake: number,
    cliffEdgeDistM: number,
    surface: SurfaceType,
    hornActive: boolean,
  ): VehicleTelemetry {
    const rot = this.chassisNode?.rotationQuaternion ?? this.fallbackRot;
    Vector3.Forward().rotateByQuaternionToRef(rot, this.tmpForward).normalize();
    Vector3.Right().rotateByQuaternionToRef(rot, this.tmpRight).normalize();
    Vector3.Up().rotateByQuaternionToRef(rot, this.tmpUp).normalize();

    if (this.physicsBody) {
      this.physicsBody.getLinearVelocityToRef(this.tmpLinVel);
    } else {
      this.tmpLinVel.copyFrom(this.fallbackLinVel);
    }

    const forwardSpeedMs = Vector3.Dot(this.tmpLinVel, this.tmpForward);
    const pitchDeg = Math.asin(clamp(this.tmpForward.y, -1, 1)) * (180 / Math.PI);
    const rollDeg = Math.asin(clamp(-this.tmpRight.y, -1, 1)) * (180 / Math.PI);

    return {
      vehicleId: this.spec.id,
      category: this.spec.category,
      driveHand: this.driveHand,
      speedKmh: Math.round(Math.abs(forwardSpeedMs) * 3.6 * 10) / 10,
      rpm: Math.round(this.rpm),
      gear: this.gear,
      lowRange: this.lowRange,
      diffLock: this.diffLock,
      awdEngaged: this.awdEngaged,
      retarderActive: this.retarderActive,
      handbrake: this.handbrake,
      parkedAtSpawn: this.spawnParked,
      headlights: this.headlights,
      turnSignal: this.turnSignal,
      hazardLights: this.hazardLights,
      wipersActive: this.wipersActive,
      hornActive,
      doorsOpen: this.doorsOpen,
      throttle,
      brake,
      steerAngleRad: this.steerAngleRad,
      ...(() => {
        const [l, r] = ackermannAngles(
          this.steerAngleRad, this.spec.wheelbaseM, this.spec.axles[0]?.trackWidthM ?? 2,
        );
        return {
          steerLeftRad: l, steerRightRad: r,
          yawRateRadS: Math.round(Vector3.Dot(this.tmpAngVel, this.tmpUp) * 1000) / 1000,
          selfAligningTorqueNm: Math.round(this.lastSelfAligningTorqueNm),
        };
      })(),
      pitchDeg: Math.round(pitchDeg * 10) / 10,
      rollDeg: Math.round(rollDeg * 10) / 10,
      fuelPct: Math.round(this.fuelPct * 100) / 100,
      brakeHeatPct: Math.round(this.brakeHeatPct * 10) / 10,
      airPressurePsi: Math.round(this.airPressurePsi * 10) / 10,
      cliffEdgeDistM: Math.round(cliffEdgeDistM * 100) / 100,
      currentSurface: surface,
      slipRatio: Math.round(this.slipRatio * 1000) / 1000,
      immobilized: this.immobilized,
      coolantTempC: Math.round(this.engineThermal.coolantC * 10) / 10,
      tyres: this.damageSystem.tyres.getReadout(),
      damage: this.damageSystem.getState(),
    };
  }

  public getTelemetry(): VehicleTelemetry {
    return this.telemetry;
  }

  public dispose(): void {
    this.originUnsubscribe?.();
    this.originUnsubscribe = null;
    this.damageSystem.detachFromPhysicsBody();
    this.physicsBody?.dispose();
  }
}
