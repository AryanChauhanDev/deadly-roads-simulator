import { COOLANT_WARN_C } from '../physics/EngineThermalModel.ts';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { GRAPHICS_PRESET_PROFILES } from '../engine/GraphicsPresetManager.ts';
import type {
  CameraMode,
  DriveHand,
  GraphicsPreset,
  VehicleSpec,
  VehicleTelemetry,
  WeatherId,
} from '../schemas/index.ts';
import {
  computeBoostBar,
  computeCoolantTempC,
  dialNeedleAngle,
  gearShifterAngles,
  getExtendedCockpit,
  getExtendedDashboard,
} from './dashboardInstruments.ts';
import { mutedPaintColor, setHeadlightBeamVisibility } from './VehicleBuilderShared.ts';
import type { MirrorUnit, VehicleMeshBundle } from './VehicleMeshTypes.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

interface MirrorRuntime {
  unit: MirrorUnit;
  camera: FreeCamera;
}

export class VehicleAnimationController {
  private readonly scene: Scene;
  private readonly bundle: VehicleMeshBundle;
  private readonly spec: VehicleSpec;
  private readonly ownMeshSet: Set<AbstractMesh>;
  private readonly mirrorRuntimes: MirrorRuntime[] = [];

  private simTimeS = 0;
  private trailerWheelAngleRad = 0;
  private wiperPhase = 0;
  private wiperCurrentNorm = 0;
  private doorOpenAlpha = 0;
  private lastMirrorFrame = -1;
  private cabReadoutCooldownS = 0;
  private activeDriveHand: DriveHand;
  private currentPrimaryHex: string;
  private currentAccentHex: string;

  private readonly tmpCamPos = new Vector3();
  private readonly tmpLookTarget = new Vector3();
  private readonly colWarnOn = new Color3(0.95, 0.25, 0.04);
  private readonly colWarnOff = new Color3(0.06, 0.01, 0.01);
  private readonly colHeadTmp = new Color3();
  private readonly colHeadOff = new Color3(0.12, 0.12, 0.1);
  private readonly colBrakeOn = new Color3(1.0, 0.09, 0.06);
  private readonly colBrakeDim = new Color3(0.42, 0.03, 0.03);
  private readonly colBrakeOff = new Color3(0.12, 0.01, 0.01);
  private readonly colRevOn = new Color3(0.95, 0.97, 1.0);
  private readonly colRevOff = new Color3(0.05, 0.05, 0.05);
  private readonly colSigOn = new Color3(1.0, 0.58, 0.04);
  private readonly colSigOff = new Color3(0.06, 0.03, 0.0);

  constructor(scene: Scene, bundle: VehicleMeshBundle, spec: VehicleSpec) {
    this.scene = scene;
    this.bundle = bundle;
    this.spec = spec;
    this.ownMeshSet = new Set<AbstractMesh>(bundle.allMeshes);
    this.activeDriveHand = spec.defaultDriveHand;
    this.currentPrimaryHex = spec.primaryColor;
    this.currentAccentHex = spec.accentColor;

    for (const unit of bundle.mirrors) {
      const camera = new FreeCamera(
        `${bundle.vehicleId}-mirror-cam-${unit.id}`,
        Vector3.Zero(),
        scene,
        false,
      );
      camera.fov = 0.74;
      camera.minZ = 0.25;
      camera.maxZ = 220;
      this.mirrorRuntimes.push({ unit, camera });
    }
  }

  public applyCustomization(paintHex: string, accentHex: string, driveHand: DriveHand): void {
    if (paintHex !== this.currentPrimaryHex) {
      this.currentPrimaryHex = paintHex;
      this.bundle.paintTargets.primaryMaterial.albedoColor = mutedPaintColor(paintHex, 0.3, 0.9);
      this.bundle.tractorCockpit?.setPaintColor(paintHex);
      this.bundle.glbCabFrame?.setPaintColor(paintHex);
    }
    if (accentHex !== this.currentAccentHex) {
      this.currentAccentHex = accentHex;
      this.bundle.paintTargets.accentMaterial.albedoColor = mutedPaintColor(accentHex, 0.12, 1.12);
    }
    if (driveHand !== this.activeDriveHand) {
      this.activeDriveHand = driveHand;
      this.bundle.setDriveHand(driveHand);
    }
  }

  public update(
    dt: number,
    telemetry: VehicleTelemetry,
    wheelAngles: readonly number[],
    suspensionOffsets: readonly number[],
    wheelWobbleAmps: readonly number[],
    weather: WeatherId,
    cameraMode: CameraMode,
    preset: GraphicsPreset,
  ): void {
    const safeDt = clamp(dt, 0, 0.05);
    this.simTimeS += safeDt;

    // 1. Drive hand sync
    if (telemetry.driveHand !== this.activeDriveHand) {
      this.activeDriveHand = telemetry.driveHand;
      this.bundle.setDriveHand(telemetry.driveHand);
    }

    // 2. Steering wheel & front wheel pivots + wheel spin + suspension travel + damage wobble
    const wheelTurn = telemetry.steerAngleRad * 2.25;
    this.bundle.driverRig.steeringWheelPivot.rotation.y = wheelTurn;
    if (this.bundle.tractorCockpit) {
      this.bundle.tractorCockpit.steeringWheelPivot.rotation.y = wheelTurn;
    }
    // Driver arms follow the wheel from the shoulder pivots.
    for (const arm of this.bundle.driverRig.driverArmPivots) {
      arm.rotation.z = -telemetry.steerAngleRad * 1.35;
      arm.rotation.x = Math.abs(telemetry.steerAngleRad) * 0.12;
    }

    for (let i = 0; i < this.bundle.wheels.length; i++) {
      const wheel = this.bundle.wheels[i];
      const wheelSpinRad = wheelAngles[i];
      if (wheel.isSteerable) {
        // Ackermann: inner front wheel steers more than outer (real geometry).
        const ack = i % 2 === 0 ? telemetry.steerLeftRad : telemetry.steerRightRad;
        wheel.steerPivot.rotation.y = ack ?? telemetry.steerAngleRad;
      }

      // Damaged wheel wobble around steer Y axis
      const wobbleAmp = wheelWobbleAmps[i] ?? 0;
      if (wobbleAmp > 0.001) {
        const wobble = Math.sin(wheelSpinRad * 2.0 + i) * wobbleAmp;
        wheel.wheelSpinPivot.rotation.y = wobble;
      } else {
        wheel.wheelSpinPivot.rotation.y = 0;
      }

      wheel.wheelSpinPivot.rotation.x = wheelSpinRad;

      const suspOff = suspensionOffsets[i] ?? 0;
      wheel.steerPivot.position.y = wheel.baseLocalPos.y + suspOff;
      wheel.suspensionArmPivot.position.y =
        wheel.baseLocalPos.y + 0.24 + suspOff * 0.55;
      wheel.suspensionArmPivot.rotation.z =
        (wheel.side === 'left' ? -1 : 1) * suspOff * 0.65;
    }

    this.bundle.trailerRig?.follow();
    // Spin hitched tractor trolley wheels directly from forward ground speed.
    if (this.bundle.trailerRig && this.bundle.trailerRig.wheelSpinPivots.length > 0) {
      const speedMps = telemetry.speedKmh / 3.6;
      const wheelR = Math.max(0.2, this.bundle.trailerRig.wheelRadiusM);
      this.trailerWheelAngleRad += (speedMps / wheelR) * safeDt;
      for (const piv of this.bundle.trailerRig.wheelSpinPivots) {
        piv.rotation.x = this.trailerWheelAngleRad;
      }
    }

    // 3. Wipers (active in rain/storm or manual wipersActive toggle)
    const wipersRunning =
      telemetry.wipersActive || weather === 'rain' || weather === 'storm';
    if (wipersRunning) {
      const speedMult = weather === 'storm' ? 4.4 : 3.0;
      this.wiperPhase += safeDt * speedMult;
      this.wiperCurrentNorm = 0.5 - 0.5 * Math.cos(this.wiperPhase);
    } else if (this.wiperCurrentNorm > 0.005) {
      this.wiperCurrentNorm = Math.max(0, this.wiperCurrentNorm - safeDt * 2.4);
      if (this.wiperCurrentNorm <= 0.005) {
        this.wiperPhase = 0;
      }
    }

    for (const wiper of this.bundle.wipers) {
      wiper.pivot.rotation.z =
        wiper.restAngleRad + wiper.sweepAngleRad * this.wiperCurrentNorm;
    }

    // 4. Bus folding passenger doors
    if (this.bundle.busDoors) {
      const targetDoor = telemetry.doorsOpen ? 1 : 0;
      const doorApproach = 1 - Math.exp(-5.5 * safeDt);
      this.doorOpenAlpha += (targetDoor - this.doorOpenAlpha) * doorApproach;
      const swingAngle = this.doorOpenAlpha * 1.42;
      this.bundle.busDoors.frontLeafPivot.rotation.y = swingAngle;
      this.bundle.busDoors.rearLeafPivot.rotation.y = -swingAngle;
    }

    if (cameraMode === 'passenger' || cameraMode === 'orbit') {
      for (const [i, torso] of this.bundle.dynamicLoad.passengerMeshes.entries()) {
        if (!torso.isVisible) continue;
        const response = 1 - Math.exp(-safeDt * (4 + i % 5));
        torso.rotation.x += (telemetry.brake * 0.26 - torso.rotation.x) * response;
        torso.rotation.z += (telemetry.steerAngleRad * 0.35 - torso.rotation.z) * response;
      }
    }

    // 5. Live instruments share one angular calibration with the printed ticks.
    // Animate needles per simulation step; update the LCD only while in cab,
    // at up to 12 uploads/s rather than at the 120 Hz simulation frequency.
    const gauges = this.bundle.gauges;
    const extDash = getExtendedDashboard(gauges);
    gauges.speedNeedle.rotation.z = dialNeedleAngle(telemetry.speedKmh, gauges.speedMax);
    gauges.rpmNeedle.rotation.z = dialNeedleAngle(telemetry.rpm, gauges.rpmMax);
    gauges.airPsiNeedle.rotation.z = dialNeedleAngle(telemetry.airPressurePsi, this.spec.airTankCapacityPsi);
    gauges.fuelNeedle.rotation.z = dialNeedleAngle(telemetry.fuelPct, 100);
    if (extDash) {
      const coolantC = telemetry.coolantTempC ?? computeCoolantTempC(
        telemetry.rpm,
        gauges.rpmMax,
        telemetry.brakeHeatPct,
        telemetry.damage.components.engine,
      );
      const coolantNorm = clamp(coolantC - extDash.coolantMinC, 0, extDash.coolantMaxC - extDash.coolantMinC);
      extDash.coolantNeedle.rotation.z = dialNeedleAngle(coolantNorm, extDash.coolantMaxC - extDash.coolantMinC);
      const boostBar = computeBoostBar(telemetry.throttle, telemetry.rpm, gauges.rpmMax);
      extDash.boostNeedle.rotation.z = dialNeedleAngle(boostBar, extDash.boostMaxBar);
      extDash.setBacklightIntensity(telemetry.headlights ? 1.18 : 0.68);
    }

    const extCockpit = getExtendedCockpit(this.bundle.driverRig);
    if (extCockpit?.shifterPivot) {
      const shiftAngles = gearShifterAngles(telemetry.gear);
      const shiftAlpha = 1 - Math.exp(-14 * safeDt);
      extCockpit.shifterPivot.rotation.x += (shiftAngles.pitchX - extCockpit.shifterPivot.rotation.x) * shiftAlpha;
      extCockpit.shifterPivot.rotation.z += (shiftAngles.rollZ - extCockpit.shifterPivot.rotation.z) * shiftAlpha;
    }

    if (cameraMode === 'cab') {
      this.cabReadoutCooldownS -= safeDt;
      if (this.cabReadoutCooldownS <= 0) {
        gauges.updateReadout(telemetry.speedKmh, telemetry.rpm, telemetry.gear);
        if (this.bundle.tractorCockpit) {
          const tcCoolant = telemetry.coolantTempC ?? computeCoolantTempC(
            telemetry.rpm,
            gauges.rpmMax,
            telemetry.brakeHeatPct,
            telemetry.damage.components.engine,
          );
          this.bundle.tractorCockpit.updateTelemetry({
            speedKmh: telemetry.speedKmh,
            rpm: telemetry.rpm,
            rpmMax: gauges.rpmMax,
            gear: telemetry.gear,
            fuelPct: telemetry.fuelPct,
            coolantC: tcCoolant,
            awd: telemetry.awdEngaged,
            diffLock: telemetry.diffLock,
            lowRange: telemetry.lowRange,
            headlights: telemetry.headlights,
            brake: telemetry.brake > 0.08 || telemetry.handbrake,
          });
        }
        this.cabReadoutCooldownS = 1 / 12;
      }
    } else {
      // Refresh immediately on the first cab frame.
      this.cabReadoutCooldownS = 0;
    }

    const faultWarning =
      telemetry.airPressurePsi < 50 ||
      telemetry.brakeHeatPct > 65 ||
      telemetry.damage.components.engine < 0.55 ||
      (telemetry.coolantTempC ?? 0) > COOLANT_WARN_C ||
      (telemetry.tyres?.some((tyre) => tyre.leaking) ?? false) ||
      telemetry.fuelPct < 12;
    this.bundle.gauges.warningLampMat.emissiveColor = faultWarning
      ? this.colWarnOn
      : this.colWarnOff;

    // 6. Exterior Lights (headlights + damage flicker, brake, reverse, blinkers/hazards)
    const headlightHealth = telemetry.damage.components.headlights ?? 1;
    let headlightIntensity = 0;
    if (telemetry.headlights) {
      const flicker =
        headlightHealth < 0.55
          ? 0.45 + 0.55 * Math.max(0, Math.sin(this.simTimeS * 27.0 + Math.sin(this.simTimeS * 7.0) * 3.0))
          : 1.0;
      headlightIntensity = Math.max(0.1, headlightHealth) * flicker;
    }
    if (headlightIntensity > 0) {
      this.colHeadTmp.copyFromFloats(1.6 * headlightIntensity, 1.52 * headlightIntensity, 1.32 * headlightIntensity);
      this.bundle.lights.headlightMat.emissiveColor = this.colHeadTmp;
    } else {
      this.bundle.lights.headlightMat.emissiveColor = this.colHeadOff;
    }
    for (const spot of this.bundle.lights.headlightSpots) {
      spot.intensity = headlightIntensity * 14.0;
      setHeadlightBeamVisibility(spot, headlightIntensity);
    }

    const braking = telemetry.brake > 0.08 || telemetry.handbrake;
    this.bundle.lights.brakeMat.emissiveColor = braking
      ? this.colBrakeOn
      : telemetry.headlights
        ? this.colBrakeDim
        : this.colBrakeOff;

    const reversing = telemetry.gear === -1;
    this.bundle.lights.reverseMat.emissiveColor = reversing
      ? this.colRevOn
      : this.colRevOff;

    const blinkOn = Math.floor(this.simTimeS * 2.2) % 2 === 0;
    const leftSignalActive =
      (telemetry.hazardLights || telemetry.turnSignal === 'left') && blinkOn;
    const rightSignalActive =
      (telemetry.hazardLights || telemetry.turnSignal === 'right') && blinkOn;

    this.bundle.lights.leftSignalMat.emissiveColor = leftSignalActive
      ? this.colSigOn
      : this.colSigOff;
    this.bundle.lights.rightSignalMat.emissiveColor = rightSignalActive
      ? this.colSigOn
      : this.colSigOff;

    if (extDash) {
      extDash.updateTelltales({
        lowRange: telemetry.lowRange,
        diffLock: telemetry.diffLock,
        awdEngaged: telemetry.awdEngaged,
        handbrake: telemetry.handbrake,
        headlights: telemetry.headlights,
        leftSignal: leftSignalActive,
        rightSignal: rightSignalActive,
        airWarn: faultWarning,
      });
    }

    // 7. Mirror RTT Management (ONLY in 'cab' camera AND preset >= Medium)
    if (this.scene.getFrameId() !== this.lastMirrorFrame) {
      this.lastMirrorFrame = this.scene.getFrameId();
      this.updateMirrors(cameraMode, preset);
    }
  }

  private updateMirrors(cameraMode: CameraMode, preset: GraphicsPreset): void {
    const profile = GRAPHICS_PRESET_PROFILES[preset];
    const shouldEnableRtt = cameraMode === 'cab' && profile.mirrorRttEnabled;

    if (!shouldEnableRtt) {
      for (const mr of this.mirrorRuntimes) {
        if (mr.unit.renderTarget) {
          this.removeCustomRenderTarget(mr.unit.renderTarget);
        }
        if (mr.unit.mesh.material !== mr.unit.reflectiveMaterial) {
          mr.unit.mesh.material = mr.unit.reflectiveMaterial;
        }
      }
      return;
    }

    const targetW = profile.mirrorWidth;
    const targetH = profile.mirrorHeight;
    const refreshInterval = Math.max(1, profile.mirrorRefreshRate || 1);
    const mirrorTick = this.lastMirrorFrame % refreshInterval === 0;
    const activeStaggerIdx =
      profile.mirrorStaggered && this.mirrorRuntimes.length > 0
        ? Math.floor(this.lastMirrorFrame / refreshInterval) % this.mirrorRuntimes.length
        : -1;

    // Ensure RTTs are allocated at matching resolution and refresh only on the
    // preset's configured mirrorRefreshRate cadence (fixes cab-view FPS cliff).
    for (let i = 0; i < this.mirrorRuntimes.length; i++) {
      const { unit, camera } = this.mirrorRuntimes[i];
      if (
        !unit.renderTarget ||
        unit.currentWidth !== targetW ||
        unit.currentHeight !== targetH
      ) {
        if (unit.renderTarget) {
          this.removeCustomRenderTarget(unit.renderTarget);
          unit.renderTarget.dispose();
        }
        const rtt = new RenderTargetTexture(
          `${this.bundle.vehicleId}-mirror-rtt-${unit.id}`,
          { width: targetW, height: targetH },
          this.scene,
          false,
        );
        rtt.activeCamera = camera;
        rtt.renderParticles = false;
        rtt.renderSprites = false;
        rtt.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;
        camera.maxZ = 180;
        rtt.renderListPredicate = (mesh) => {
          if (this.ownMeshSet.has(mesh)) return false;
          const n = mesh.name;
          if (
            n.endsWith('_skirt') ||
            n.includes('_lod1') ||
            n.includes('_lod2') ||
            n.includes('snow') ||
            n.includes('rain') ||
            n.includes('cloud') ||
            n.includes('bird') ||
            n.includes('foliage') ||
            n.includes('pine') ||
            n.includes('grass') ||
            n.includes('bush') ||
            n.includes('shrub') ||
            n.includes('prayer') ||
            n.includes('particle') ||
            n.includes('dust') ||
            n.includes('debris') ||
            n.includes('splash') ||
            n.includes('spark') ||
            n.includes('track')
          ) {
            return false;
          }
          return true;
        };
        unit.renderTarget = rtt;
        unit.currentWidth = targetW;
        unit.currentHeight = targetH;
        unit.rttMaterial.diffuseTexture = rtt;
        unit.rttMaterial.emissiveTexture = rtt;
      }

      if (unit.mesh.material !== unit.rttMaterial) {
        unit.mesh.material = unit.rttMaterial;
      }

      const rtt = unit.renderTarget;
      const shouldRenderThisMirror = mirrorTick && (!profile.mirrorStaggered || i === activeStaggerIdx);
      if (shouldRenderThisMirror && rtt) {
        this.tmpCamPos.copyFrom(unit.cameraAnchor.getAbsolutePosition());
        this.tmpLookTarget.copyFrom(unit.lookTarget.getAbsolutePosition());
        camera.position.copyFrom(this.tmpCamPos);
        camera.setTarget(this.tmpLookTarget);
        this.ensureCustomRenderTarget(rtt);
      } else if (rtt) {
        this.removeCustomRenderTarget(rtt);
      }
    }
  }

  private ensureCustomRenderTarget(rtt: RenderTargetTexture): void {
    if (!this.scene.customRenderTargets.includes(rtt)) {
      this.scene.customRenderTargets.push(rtt);
    }
  }

  private removeCustomRenderTarget(rtt: RenderTargetTexture): void {
    const idx = this.scene.customRenderTargets.indexOf(rtt);
    if (idx >= 0) {
      this.scene.customRenderTargets.splice(idx, 1);
    }
  }

  public dispose(): void {
    for (const mr of this.mirrorRuntimes) {
      if (mr.unit.renderTarget) {
        this.removeCustomRenderTarget(mr.unit.renderTarget);
      }
      mr.camera.dispose();
    }
    getExtendedDashboard(this.bundle.gauges)?.dispose();
  }
}
