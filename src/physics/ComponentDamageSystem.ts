import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsMotionType, type IPhysicsCollisionEvent } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { EventBus } from '../engine/EventBus.ts';
import { TyreSystem } from './TyreSystem.ts';
import {
  ALL_DAMAGE_COMPONENT_IDS,
  computeOverallDamagePct,
  createDefaultVehicleDamageState,
  type DamageComponentId,
  type Vec3,
  type VehicleDamageState,
  type VehicleSpec,
} from '../schemas/index.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * M5 outer-damage-only (Aryan playtest, 2026-12-18): engine/internal
 * damage is OFF. No engine destruction, no powertrain failure, no
 * speed/power/steering/brake reduction and no immobilization from damage.
 * Only outer visual damage remains: body panels (chassis), cracked
 * windshield, headlamp assembly, plus deform hits (dents/scratches).
 *
 * This is the default. The player can turn mechanical damage on with the
 * 'realistic' vehicle simulation setting (setInternalDamage). While off:
 * internal components never degrade (and are healed on save load),
 * getModifiers() returns neutral values, and overallPct reflects the
 * outer components only.
 */
export const INTERNAL_DAMAGE_ENABLED = false;

/** Components that still take (visual-only) damage while internal is off. */
export const OUTER_DAMAGE_COMPONENTS: readonly DamageComponentId[] = [
  'chassis',
  'windshield',
  'headlights',
];

const OUTER_DAMAGE_SET = new Set<DamageComponentId>(OUTER_DAMAGE_COMPONENTS);

/** Overall % from outer components only (what HUD/garage display in M5). */
export function computeOuterDamagePct(
  components: Record<DamageComponentId, number>,
): number {
  let sum = 0;
  for (const id of OUTER_DAMAGE_COMPONENTS) {
    sum += clamp(components[id] ?? 1, 0, 1);
  }
  return Math.round((sum / OUTER_DAMAGE_COMPONENTS.length) * 1000) / 10;
}

export interface ComponentDamageModifiers {
  steeringLockMultiplier: number;
  steeringPullRad: number;
  brakeClampingMultiplier: number;
  engineTorqueMultiplier: number;
  engineMisfireActive: boolean;
  headlightIntensityMultiplier: number;
  suspensionStiffnessMultipliers: number[];
  suspensionSagM: number[];
  wheelTractionMultipliers: number[];
  wheelDragMultipliers: number[];
  wheelWobbleAmpsRad: number[];
  wheelPullBias: number;
}

export interface ImpactRecord {
  worldPos: Vec3;
  localPos: Vec3;
  localNormal: Vec3;
  impulse: number;
  otherTag: string;
  affectedComponents: DamageComponentId[];
}

const MAX_STORED_DEFORM_HITS = 64;

/** One crash reaches us as several contact points over a few physics steps: gather them this long. */
const IMPACT_WINDOW_S = 0.05;
/** Change of speed (m/s) a body takes without a mark. */
const HARMLESS_DELTA_V_MS = 0.25;
/** Change of speed (m/s) at which a part is wrecked; crash energy, so damage, grows with its square. */
export const WRECK_DELTA_V_MS = 5.5;
/** Body on rock: friction work done while sliding tears panels too. */
const BODY_FRICTION = 0.5;
const GRAVITY_MS2 = 9.81;

interface PendingImpact {
  ageS: number;
  /** Net push in the current physics step: opposite pushes from two sides cancel. */
  step: Vector3;
  /** Net push over the window, without the part that only carries weight. */
  impulse: Vector3;
  /** Speed along the surface just before the strongest contact (m/s). */
  slideMs: number;
  /** 1 / mass of what was hit; 0 for the ground, walls and anything that does not give way. */
  otherInverseMass: number;
  /** The fastest any part of the vehicle was closing, when all it met stands still. */
  mostMs: number;
  /** The strongest contact, which places the damage. */
  strongest: number;
  worldPos: Vec3;
  localPos: Vec3;
  localNormal: Vec3;
  otherTag: string;
}

export class ComponentDamageSystem {
  private readonly spec: VehicleSpec;
  private readonly eventBus?: EventBus;
  private state: VehicleDamageState;
  private collisionObserver: Observer<IPhysicsCollisionEvent> | null = null;
  private attachedBody: PhysicsBody | null = null;
  private pending: PendingImpact | null = null;
  private simTimeS = 0;
  private internalDamage = INTERNAL_DAMAGE_ENABLED;
  public readonly tyres: TyreSystem;
  private totalMassKg: number;
  private onDeformCallback?: (localPos: Vec3, localNormal: Vec3, impulse: number, windshieldHealth: number) => void;

  /** Velocity going into the current physics step, before a contact changes it. */
  private readonly approachVelocity = new Vector3();
  private readonly approachSpin = new Vector3();
  private readonly tmpInvQuat = new Quaternion();
  private readonly tmpVec = new Vector3();

  constructor(
    spec: VehicleSpec,
    eventBus?: EventBus,
    initialState?: VehicleDamageState,
  ) {
    this.spec = spec;
    this.eventBus = eventBus;
    this.totalMassKg = spec.curbWeightKg;
    this.tyres = new TyreSystem(spec);
    this.tyres.load(initialState?.tyres);
    this.state = initialState
      ? {
          ...initialState,
          components: { ...initialState.components },
          deformHits: [...initialState.deformHits],
        }
      : createDefaultVehicleDamageState(spec.airTankCapacityPsi);
    this.sanitizeInternalComponents();
  }

  public get internalDamageOn(): boolean {
    return this.internalDamage;
  }

  /** Turning it off heals the internal parts, as loading a save does. */
  public setInternalDamage(on: boolean): void {
    this.internalDamage = on;
    this.sanitizeInternalComponents();
    this.recomputeOverallPct();
  }

  /** Gradual wear such as overheating. No effect while internal damage is off. */
  public wearComponent(id: DamageComponentId, amount: number): void {
    if (!this.internalDamage) return;
    this.damageComponent(id, amount);
    this.recomputeOverallPct();
  }

  private damageComponent(id: DamageComponentId, amount: number): void {
    // A dead engine would strand the player after a tow, so it can only limp.
    const floor = id === 'engine' ? 0.05 : 0;
    const current = this.state.components[id] ?? 1;
    this.state.components[id] = Math.min(current, clamp(current - amount, floor, 1));
  }

  /**
   * While internal damage is off, pin internal components to full health
   * (heals saves written before M5) and report outer-only overall %.
   */
  private sanitizeInternalComponents(): void {
    if (this.internalDamage) return;
    for (const id of ALL_DAMAGE_COMPONENT_IDS) {
      if (!OUTER_DAMAGE_SET.has(id)) this.state.components[id] = 1.0;
    }
    this.state.overallPct = computeOuterDamagePct(this.state.components);
  }

  private recomputeOverallPct(): void {
    this.state.overallPct = this.internalDamage
      ? computeOverallDamagePct(this.state.components, this.spec.axles.length)
      : computeOuterDamagePct(this.state.components);
  }

  public setTotalMassKg(massKg: number): void {
    this.totalMassKg = Math.max(1000, massKg);
  }

  public setDeformCallback(
    cb: (localPos: Vec3, localNormal: Vec3, impulse: number, windshieldHealth: number) => void,
  ): void {
    this.onDeformCallback = cb;
  }

  public attachToPhysicsBody(body: PhysicsBody): void {
    this.detachFromPhysicsBody();
    this.attachedBody = body;
    body.setCollisionCallbackEnabled(true);
    const observable = body.getCollisionObservable();
    this.collisionObserver = observable.add((ev) => {
      const impulse = Math.abs(ev.impulse || 0);
      if (impulse <= 0) return;

      const node = body.transformNode;
      const worldPoint = ev.point ?? node.position;
      const worldNormal = ev.normal ?? new Vector3(0, 1, 0);

      // Transform world collision point and normal into vehicle local space
      const rot = node.rotationQuaternion ?? Quaternion.Identity();
      this.tmpInvQuat.set(-rot.x, -rot.y, -rot.z, rot.w).normalize();

      this.tmpVec.copyFrom(worldPoint).subtractInPlace(node.position);
      const localPosVec = Vector3.Zero();
      this.tmpVec.rotateByQuaternionToRef(this.tmpInvQuat, localPosVec);

      const localNormVec = Vector3.Zero();
      worldNormal.rotateByQuaternionToRef(this.tmpInvQuat, localNormVec);
      if (localNormVec.lengthSquared() > 1e-6) {
        localNormVec.normalize();
      } else {
        localNormVec.set(0, 0, -1);
      }

      const otherName = ev.collidedAgainst?.transformNode?.name || 'terrain';
      const hit = (this.pending ??= {
        ageS: 0,
        step: Vector3.Zero(),
        impulse: Vector3.Zero(),
        slideMs: 0,
        otherInverseMass: 0,
        mostMs: 0,
        strongest: -1,
        worldPos: { x: 0, y: 0, z: 0 },
        localPos: { x: 0, y: 0, z: 0 },
        localNormal: { x: 0, y: 0, z: 0 },
        otherTag: otherName,
      });
      worldNormal.scaleAndAddToRef(impulse, hit.step);
      // Only the first contact of an impact saw the speed it came at; later ones see it already stopped
      // or spun by the hit.
      if (ev.collidedAgainst?.getMotionType() !== PhysicsMotionType.STATIC) hit.mostMs = Infinity;
      else hit.mostMs ||= this.approachVelocity.length() + this.approachSpin.length() * Vector3.Distance(worldPoint, node.position);
      if (impulse > hit.strongest) {
        hit.strongest = impulse;
        const v = this.approachVelocity;
        const into = Vector3.Dot(v, worldNormal);
        const other = ev.collidedAgainst;
        const otherMass = other?.getMotionType() === PhysicsMotionType.DYNAMIC ? other.getMassProperties().mass ?? 0 : 0;
        hit.otherInverseMass = otherMass > 0 ? 1 / otherMass : 0;
        hit.slideMs = Math.sqrt(Math.max(0, v.lengthSquared() - into * into));
        hit.worldPos = { x: worldPoint.x, y: worldPoint.y, z: worldPoint.z };
        hit.localPos = { x: localPosVec.x, y: localPosVec.y, z: localPosVec.z };
        hit.localNormal = { x: localNormVec.x, y: localNormVec.y, z: localNormVec.z };
        hit.otherTag = otherName;
      }
    });
  }

  public detachFromPhysicsBody(): void {
    if (this.collisionObserver && this.attachedBody) {
      this.attachedBody.getCollisionObservable().remove(this.collisionObserver);
    }
    this.collisionObserver = null;
    this.attachedBody = null;
    this.pending = null;
  }

  public stepClock(dt: number, brakeHeatPct: number, airPressurePsi: number): void {
    this.simTimeS += Math.max(0, dt);
    this.settleImpact(Math.max(0, dt));
    if (this.attachedBody) {
      this.approachVelocity.copyFrom(this.attachedBody.getLinearVelocity());
      this.approachSpin.copyFrom(this.attachedBody.getAngularVelocity());
    }
    this.state.brakeHeatPct = clamp(brakeHeatPct, 0, 100);
    this.state.airPressurePsi = clamp(airPressurePsi, 0, this.spec.airTankCapacityPsi);
  }

  /** Turns the contacts gathered so far into one impact once their window has passed. */
  private settleImpact(dt: number): void {
    const hit = this.pending;
    if (!hit) return;
    // Leaning or resting on something carries weight; that is not a crash.
    const push = hit.step.length();
    const crash = push - this.totalMassKg * GRAVITY_MS2 * dt;
    if (crash > 0) hit.step.scaleAndAddToRef(crash / push, hit.impulse);
    hit.step.setAll(0);
    hit.ageS += dt;
    if (hit.ageS < IMPACT_WINDOW_S) return;
    this.pending = null;
    this.processImpact(hit.worldPos, hit.localPos, hit.localNormal, hit.impulse.length(), hit.otherTag, hit.slideMs, hit.otherInverseMass, hit.mostMs);
  }

  public processImpact(
    worldPos: Vec3,
    localPos: Vec3,
    localNormal: Vec3,
    impulse: number,
    otherTag = 'terrain',
    slideMs = 0,
    otherInverseMass = 0,
    mostMs = Infinity,
  ): ImpactRecord | null {
    const push = Math.max(0, impulse);
    const deltaV = push / this.totalMassKg;
    // What the bodywork absorbs: the motion the push takes out of both bodies (a loaded truck
    // brings more, a boulder brings its own) and the sliding that friction takes out.
    const slowed = Math.min(slideMs, BODY_FRICTION * deltaV);
    // A push that also throws the vehicle back counts the rebound, which the bodywork gives back:
    // against something that stands still it cannot take in more than the vehicle brought.
    const absorbedTwice = Math.min(
      push ** 2 * (1 / this.totalMassKg + otherInverseMass) + this.totalMassKg * slowed * (2 * slideMs - slowed),
      this.totalMassKg * mostMs ** 2,
    );
    // Per kg of the empty vehicle: a heavier vehicle is built stronger, its load adds no strength.
    const energy = absorbedTwice / this.spec.curbWeightKg;
    if (energy < HARMLESS_DELTA_V_MS ** 2) return null;
    const severity = Math.min(0.72, energy / WRECK_DELTA_V_MS ** 2);
    const crashMs = Math.sqrt(energy);
    // Dents are saved on the scale VehicleDeformationSystem reads: 120 is none, 2920 the deepest.
    const dentImpulse = 120 + 2800 * Math.min(1, crashMs / WRECK_DELTA_V_MS);
    // M5: impacts only ever damage outer/visual components. Deform hits
    // (dents, cracked glass) below still record for the visual system.
    const affected = this.mapImpactToComponents(localPos).filter(
      (id) => this.internalDamage || OUTER_DAMAGE_SET.has(id),
    );

    for (let i = 0; i < affected.length; i++) {
      const compId = affected[i];
      const weight = i === 0 ? 1.0 : i === 1 ? 0.65 : 0.4;
      this.damageComponent(compId, severity * weight);
      const wheel = this.wheelIndexOf(compId);
      if (wheel >= 0) this.tyres.strike(wheel, severity);
    }

    this.recomputeOverallPct();

    if (this.state.deformHits.length >= MAX_STORED_DEFORM_HITS) {
      this.state.deformHits.shift();
    }
    this.state.deformHits.push({
      localPos: { ...localPos },
      localNormal: { ...localNormal },
      impulse: dentImpulse,
    });

    this.onDeformCallback?.(
      localPos,
      localNormal,
      dentImpulse,
      this.state.components.windshield,
    );

    this.eventBus?.emit('vehicle:collision', {
      worldPos: { ...worldPos },
      localPos: { ...localPos },
      localNormal: { ...localNormal },
      impulse,
      deltaVMs: deltaV,
      crashMs,
      otherTag,
    });

    return {
      worldPos,
      localPos,
      localNormal,
      impulse,
      otherTag,
      affectedComponents: affected,
    };
  }

  /** Wheel index (axle * 2 + side) of a wheel component, or -1. */
  private wheelIndexOf(id: DamageComponentId): number {
    const match = /^wheel_([fmr])([lr])$/.exec(id);
    if (!match) return -1;
    const axle = match[1] === 'f' ? 0 : match[1] === 'm' ? 1 : this.spec.axles.length - 1;
    return axle * 2 + (match[2] === 'l' ? 0 : 1);
  }

  public mapImpactToComponents(localPos: Vec3): DamageComponentId[] {
    const affected: DamageComponentId[] = [];
    const halfLen = this.spec.lengthM * 0.5;
    const isLeft = localPos.x < -0.25;
    const isRight = localPos.x > 0.25;
    const isHigh = localPos.y > this.spec.heightM * 0.48;

    // Identify nearest axle
    let nearestAxleIdx = 0;
    let bestAxleDist = Infinity;
    for (let a = 0; a < this.spec.axles.length; a++) {
      const d = Math.abs(localPos.z - this.spec.axles[a].zOffsetM);
      if (d < bestAxleDist) {
        bestAxleDist = d;
        nearestAxleIdx = a;
      }
    }

    const getAxleSuffix = (axleIdx: number): 'f' | 'm' | 'r' => {
      if (axleIdx === 0) return 'f';
      if (this.spec.axles.length >= 3 && axleIdx === 1) return 'm';
      return 'r';
    };

    const suffix = getAxleSuffix(nearestAxleIdx);
    const sideKey: 'l' | 'r' = isLeft ? 'l' : isRight ? 'r' : localPos.x <= 0 ? 'l' : 'r';

    // Front impact region
    if (localPos.z > halfLen * 0.25) {
      if (isHigh) {
        affected.push('windshield', 'headlights', 'chassis');
      } else {
        affected.push('engine', 'headlights', 'steering', 'chassis');
      }
    } else if (localPos.z < -halfLen * 0.35) {
      affected.push('chassis', 'brakes');
    } else {
      affected.push('chassis');
    }

    // Wheel & suspension proximity
    if (localPos.y < this.spec.heightM * 0.55 && bestAxleDist < 1.35) {
      const wheelId = `wheel_${suffix}${sideKey}` as DamageComponentId;
      const suspId = `suspension_${suffix}${sideKey}` as DamageComponentId;
      if (isLeft || isRight || bestAxleDist < 0.85) {
        affected.unshift(wheelId, suspId);
        if (suffix === 'f') {
          affected.push('steering');
        }
        affected.push('brakes');
      }
    }

    // Deduplicate while preserving order
    return [...new Set(affected)];
  }

  public getModifiers(): ComponentDamageModifiers {
    if (!this.internalDamage) {
      // M5 outer-damage-only: damage must not affect speed, power,
      // steering, braking, traction or suspension in any way. Headlamp
      // dimming stays — it is purely visual.
      const wheelCount = this.spec.axles.length * 2;
      const headlightsHealth = clamp(this.state.components.headlights ?? 1, 0, 1);
      return {
        steeringLockMultiplier: 1,
        steeringPullRad: 0,
        brakeClampingMultiplier: 1,
        engineTorqueMultiplier: 1,
        engineMisfireActive: false,
        headlightIntensityMultiplier: 0.2 + 0.8 * headlightsHealth,
        suspensionStiffnessMultipliers: new Array(wheelCount).fill(1),
        suspensionSagM: new Array(wheelCount).fill(0),
        wheelTractionMultipliers: new Array(wheelCount).fill(1),
        wheelDragMultipliers: new Array(wheelCount).fill(1),
        wheelWobbleAmpsRad: new Array(wheelCount).fill(0),
        wheelPullBias: 0,
      };
    }
    const c = this.state.components;
    const steeringHealth = clamp(c.steering ?? 1, 0, 1);
    const brakesHealth = clamp(c.brakes ?? 1, 0, 1);
    const engineHealth = clamp(c.engine ?? 1, 0, 1);
    const headlightsHealth = clamp(c.headlights ?? 1, 0, 1);

    const wheelCount = this.spec.axles.length * 2;
    const suspensionStiffnessMultipliers: number[] = [];
    const suspensionSagM: number[] = [];
    const wheelTractionMultipliers: number[] = [];
    const wheelDragMultipliers: number[] = [];
    const wheelWobbleAmpsRad: number[] = [];

    let leftDragSum = 0;
    let rightDragSum = 0;

    for (let axleIdx = 0; axleIdx < this.spec.axles.length; axleIdx++) {
      const suffix: 'f' | 'm' | 'r' =
        axleIdx === 0 ? 'f' : this.spec.axles.length >= 3 && axleIdx === 1 ? 'm' : 'r';

      for (const side of ['l', 'r'] as const) {
        const suspKey = `suspension_${suffix}${side}` as DamageComponentId;
        const wheelKey = `wheel_${suffix}${side}` as DamageComponentId;

        const suspH = clamp(c[suspKey] ?? 1, 0, 1);
        const wheelH = clamp(c[wheelKey] ?? 1, 0, 1);

        // Damaged suspension softens & sags
        suspensionStiffnessMultipliers.push(0.32 + 0.68 * suspH);
        const wheel = axleIdx * 2 + (side === 'l' ? 0 : 1);
        suspensionSagM.push((1 - suspH) * 0.16 + this.tyres.sagM(wheel));

        // Damaged wheel/tire loses traction, gains rolling drag & wobbles
        wheelTractionMultipliers.push((0.38 + 0.62 * wheelH) * this.tyres.gripMultiplier(wheel));
        const dragMult = (1.0 + (1 - wheelH) * 2.6) * this.tyres.dragMultiplier(wheel);
        wheelDragMultipliers.push(dragMult);
        wheelWobbleAmpsRad.push(wheelH < 0.78 ? (0.78 - wheelH) * 0.16 : 0);

        if (side === 'l') leftDragSum += dragMult;
        else rightDragSum += dragMult;
      }
    }

    const frontWheelAsym =
      (c.wheel_fl ?? 1) - (c.wheel_fr ?? 1);
    const wheelPullBias = (rightDragSum - leftDragSum) / Math.max(1, wheelCount);

    // Steering damage narrows lock and introduces directional pull
    const steeringLockMultiplier = 0.42 + 0.58 * steeringHealth;
    // A flat front tyre drags its side back, so the vehicle pulls that way.
    const frontTyrePull = (this.tyres.dragMultiplier(1) - this.tyres.dragMultiplier(0)) * 0.015;
    const steeringPullRad =
      frontWheelAsym * 0.09 +
      frontTyrePull +
      (steeringHealth < 0.85 ? (0.85 - steeringHealth) * 0.085 : 0);

    // Brake damage degrades clamping force
    const brakeClampingMultiplier = 0.28 + 0.72 * brakesHealth;

    // Engine damage caps torque and causes rhythmic misfire below 60% health
    let engineTorqueMultiplier = 0.25 + 0.75 * engineHealth;
    let engineMisfireActive = false;
    if (engineHealth < 0.6) {
      const misfireWave = Math.sin(this.simTimeS * 19.0) * Math.cos(this.simTimeS * 7.3);
      if (misfireWave > 0.35 - (0.6 - engineHealth) * 0.45) {
        engineTorqueMultiplier *= 0.45 + engineHealth * 0.5;
        engineMisfireActive = true;
      }
    }

    return {
      steeringLockMultiplier,
      steeringPullRad,
      brakeClampingMultiplier,
      engineTorqueMultiplier,
      engineMisfireActive,
      headlightIntensityMultiplier: 0.2 + 0.8 * headlightsHealth,
      suspensionStiffnessMultipliers,
      suspensionSagM,
      wheelTractionMultipliers,
      wheelDragMultipliers,
      wheelWobbleAmpsRad,
      wheelPullBias,
    };
  }

  public getComponentHealth(id: DamageComponentId): number {
    return this.state.components[id] ?? 1;
  }

  public getState(): VehicleDamageState {
    return {
      overallPct: this.state.overallPct,
      components: { ...this.state.components },
      brakeHeatPct: this.state.brakeHeatPct,
      airPressurePsi: this.state.airPressurePsi,
      deformHits: this.state.deformHits.map((h) => ({
        localPos: { ...h.localPos },
        localNormal: { ...h.localNormal },
        impulse: h.impulse,
      })),
      tyres: this.tyres.getState(),
    };
  }

  public loadState(saved: VehicleDamageState): void {
    const components = { ...createDefaultVehicleDamageState(this.spec.airTankCapacityPsi).components };
    for (const id of ALL_DAMAGE_COMPONENT_IDS) {
      if (typeof saved.components[id] === 'number') {
        components[id] = clamp(saved.components[id], 0, 1);
      }
    }
    this.state = {
      overallPct: computeOverallDamagePct(components, this.spec.axles.length),
      components,
      brakeHeatPct: clamp(saved.brakeHeatPct ?? 0, 0, 100),
      airPressurePsi: clamp(saved.airPressurePsi ?? this.spec.airTankCapacityPsi, 0, this.spec.airTankCapacityPsi),
      deformHits: Array.isArray(saved.deformHits)
        ? saved.deformHits.slice(-MAX_STORED_DEFORM_HITS).map((h) => ({
            localPos: { ...h.localPos },
            localNormal: { ...h.localNormal },
            impulse: h.impulse,
          }))
        : [],
    };
    this.tyres.load(saved.tyres);
    // Heal any internal damage from pre-M5 saves; outer damage persists.
    this.sanitizeInternalComponents();
  }

  public repairComponent(id: DamageComponentId): void {
    this.state.components[id] = 1.0;
    this.recomputeOverallPct();
    if (id === 'windshield' || id === 'chassis') {
      this.onDeformCallback?.(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        0,
        this.state.components.windshield,
      );
    }
  }

  public repairAll(): void {
    for (const id of ALL_DAMAGE_COMPONENT_IDS) {
      this.state.components[id] = 1.0;
    }
    this.state.overallPct = 100;
    this.state.brakeHeatPct = 0;
    this.state.airPressurePsi = this.spec.airTankCapacityPsi;
    this.state.deformHits = [];
    this.tyres.repairAll();
    this.onDeformCallback?.({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 0, 1.0);
  }
}
