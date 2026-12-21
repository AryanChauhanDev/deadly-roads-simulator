import { Light } from '@babylonjs/core/Lights/light';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type {
  CameraMode,
  DriveHand,
  VehicleSpec,
} from '../schemas/index.ts';
import {
  buildGarudaTruckBundle,
  buildHimachalBusBundle,
  type VehicleMeshBundle,
} from '../vehicles/index.ts';
import type { FleetVehicle } from './catalog.ts';
import { fleetModelUrl, loadGlbInstance } from './GlbVehicleLoader.ts';

/**
 * Drivable GLB fleet vehicle bundle (Milestone 3, Track B).
 *
 * Strategy: reuse a procedural bundle as a RIG DONOR (truck donor for
 * trucks and tractors, bus donor for buses). The donor is built from the
 * fleet VehicleSpec, so its wheel assemblies already sit at the fleet
 * axle positions/radii. We keep the donor's driver rig (seat, steering,
 * dash gauges, pedals), mirrors, suspension arms and headlight spots,
 * hide every other donor mesh (the merged exterior/interior batches),
 * then attach the GLB body under bodyRoot and reparent each GLB wheel
 * node under the matching donor wheel spin pivot. Physics, animation,
 * mirrors RTT, gauges and lights therefore work unchanged.
 *
 * The returned bundle carries two extra hooks GameController calls:
 * setCameraMode (hides GLB glass that would block the cab view) and
 * setLightState (drives GLB light_head/light_tail emissive materials;
 * the donor LightRig spots remain the actual light sources).
 */

export interface GlbBundleExtras {
  isGlbBundle: true;
  setCameraMode(mode: CameraMode): void;
  setLightState(headlights: boolean, braking: boolean, reversing: boolean): void;
}

export type GlbVehicleBundle = VehicleMeshBundle & GlbBundleExtras;

export function isGlbBundle(
  bundle: VehicleMeshBundle | null,
): bundle is GlbVehicleBundle {
  return Boolean(
    bundle && (bundle as Partial<GlbBundleExtras>).isGlbBundle,
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function isDescendantOf(node: TransformNode, ancestor: TransformNode): boolean {
  let current: TransformNode | null = node;
  while (current) {
    if (current === ancestor) return true;
    current = current.parent as TransformNode | null;
  }
  return false;
}

/** Estimated driver seat position for a fleet vehicle, from its geometry. */
function estimateDriverPosition(
  fleet: FleetVehicle,
  spec: VehicleSpec,
): { baseY: number; baseZ: number; xOffset: number } {
  const frontAxleZ = spec.axles[0]?.zOffsetM ?? spec.lengthM * 0.3;
  const rearAxleZ =
    spec.axles[spec.axles.length - 1]?.zOffsetM ?? -spec.lengthM * 0.3;
  const rearRadius = spec.axles[spec.axles.length - 1]?.wheelRadiusM ?? 0.5;
  const archetype = fleet.archetype.toLowerCase();
  let baseZ: number;
  let baseY: number;
  if (fleet.category === 'bus') {
    baseZ = spec.lengthM / 2 - 1.2;
    baseY = clamp(spec.heightM * 0.35, 1.0, 1.4);
  } else if (fleet.category === 'tractor') {
    // Operator sits just ahead of / above the rear axle.
    baseZ = rearAxleZ + clamp((frontAxleZ - rearAxleZ) * 0.22, 0.25, 0.85);
    baseY = clamp(rearRadius + 0.72, 0.95, 1.65);
  } else if (/cabover|pickup/.test(archetype)) {
    baseZ = frontAxleZ + 0.15;
    baseY = clamp(spec.heightM * 0.36, 1.05, 1.45);
  } else if (/bonnet|army|logging|crane/.test(archetype)) {
    baseZ = frontAxleZ - 1.05;
    baseY = clamp(spec.heightM * 0.36, 1.05, 1.45);
  } else {
    baseZ = spec.lengthM / 2 - 2.35;
    baseY = clamp(spec.heightM * 0.36, 1.05, 1.45);
  }
  baseZ = clamp(baseZ, -spec.lengthM / 2 + 0.6, spec.lengthM / 2 - 0.55);
  return {
    baseY,
    baseZ,
    xOffset: clamp(spec.widthM * 0.25, 0.34, 0.66),
  };
}

export async function buildGlbVehicleBundle(
  scene: Scene,
  spec: VehicleSpec,
  fleet: FleetVehicle,
  driveHand: DriveHand,
  paintHex: string,
  accentHex: string,
): Promise<GlbVehicleBundle> {
  const glb = await loadGlbInstance(
    scene,
    fleetModelUrl(fleet.modelPath),
    `fleet-${fleet.id}`,
  );

  try {
    const isBus = fleet.category === 'bus';
    // Donor spec: same geometry/powertrain, donor category, passenger
    // meshes capped (they are hidden anyway; physics capacity is spec's).
    const donorSpec: VehicleSpec = {
      ...spec,
      category: isBus ? 'bus' : 'truck',
      passengerCapacity: Math.min(spec.passengerCapacity, 36),
    };
    const donor = isBus
      ? buildHimachalBusBundle(scene, donorSpec, driveHand, paintHex, accentHex)
      : buildGarudaTruckBundle(scene, donorSpec, driveHand, paintHex, accentHex);

    /* ---- Reposition donor rig to fleet dimensions ---- */
    const driver = estimateDriverPosition(fleet, spec);
    donor.driverRig.baseY = driver.baseY;
    donor.driverRig.baseZ = driver.baseZ;
    donor.driverRig.lhdXOffset = -driver.xOffset;
    donor.driverRig.rhdXOffset = driver.xOffset;
    donor.setDriveHand(driveHand);

    for (const mirror of donor.mirrors) {
      const pivot = mirror.mesh.parent as TransformNode | null;
      if (!pivot) continue;
      if (mirror.id === 'interior') {
        pivot.position.set(0, driver.baseY + 1.48, driver.baseZ + 0.78);
      } else {
        const side = mirror.id === 'left' ? -1 : 1;
        pivot.position.set(
          side * (spec.widthM / 2 + 0.14),
          driver.baseY + 1.08,
          driver.baseZ + 0.88,
        );
        pivot.rotation.y = side * 0.35;
      }
    }

    // Headlight spots move to the GLB front face; donor emissive lamp
    // meshes are hidden with the rest of the donor exterior.
    donor.lights.headlightSpots.forEach((spot, i) => {
      const side = i === 0 ? -1 : 1;
      spot.parent = donor.bodyRoot;
      spot.position.set(
        side * spec.widthM * 0.34,
        clamp(spec.heightM * 0.34, 0.55, 1.5),
        spec.lengthM / 2 + 0.05,
      );
      spot.falloffType = Light.FALLOFF_STANDARD;
      spot.angle = Math.PI * 0.48;
      spot.innerAngle = Math.PI * 0.26;
      spot.exponent = 0.85;
      spot.range = 140;
      spot.direction = new Vector3(0, -0.14, 1).normalize();
    });

    // Camera anchors scaled to the fleet vehicle.
    const frontWheelRadius = spec.axles[0]?.wheelRadiusM ?? 0.5;
    const frontWheelZ = spec.axles[0]?.zOffsetM ?? 0;
    donor.cameraAnchors.hood.position.set(
      0,
      clamp(spec.heightM * 0.54, 1.32, 2.05),
      spec.lengthM / 2 + 0.16,
    );
    donor.cameraLookTargets.hood.position.set(
      0,
      clamp(spec.heightM * 0.42, 1.05, 1.65),
      spec.lengthM / 2 + 18,
    );
    donor.cameraAnchors.wheel.position.set(
      spec.widthM / 2 + 0.36,
      frontWheelRadius * 1.75,
      frontWheelZ - 1.95,
    );
    donor.cameraLookTargets.wheel.position.set(
      spec.widthM / 2 - 0.04,
      frontWheelRadius * 0.95,
      frontWheelZ + 7.5,
    );
    donor.cameraAnchors.passenger.position.set(
      -driver.xOffset * 0.65,
      driver.baseY + 0.96,
      driver.baseZ - spec.lengthM * 0.24,
    );
    donor.cameraLookTargets.passenger.position.set(
      0.06,
      driver.baseY + 0.78,
      driver.baseZ + 8.5,
    );
    donor.cameraAnchors.chase.position.set(
      0,
      spec.heightM + 0.85,
      -spec.lengthM * 1.22,
    );
    donor.cameraAnchors.orbit.position.set(
      spec.lengthM * 0.7,
      spec.heightM + 0.6,
      -spec.lengthM * 0.7,
    );

    /* ---- Hide donor exterior, keep rig ---- */
    const keepAncestors: TransformNode[] = [
      donor.driverRig.seatGroup,
      donor.driverRig.steeringColumnPivot,
      donor.driverRig.dashClusterPivot,
      donor.driverRig.pedalsPivot,
      donor.driverRig.interiorRoot,
      ...donor.wheels.map((w) => w.suspensionArmPivot),
      ...donor.mirrors
        .map((m) => m.mesh.parent as TransformNode | null)
        .filter((n): n is TransformNode => Boolean(n)),
    ];
    const keptDonorMeshes: Mesh[] = [];
    for (const mesh of donor.allMeshes) {
      const keep = keepAncestors.some((ancestor) =>
        isDescendantOf(mesh, ancestor),
      );
      if (keep) {
        keptDonorMeshes.push(mesh);
      } else {
        mesh.isVisible = false;
      }
    }
    // Wipers sit at the donor windshield position, which does not match
    // the GLB cab; hide blades (animation of hidden pivots is harmless).
    for (const wiper of donor.wipers) {
      wiper.bladeMesh.isVisible = false;
    }
    if (donor.busDoors) {
      for (const mesh of donor.busDoors.doorMeshes) mesh.isVisible = false;
    }
    donor.windshieldOverlay.mesh.isVisible = false;

    /* ---- Attach GLB body + wheels ---- */
    glb.root.parent = donor.bodyRoot;
    glb.root.position.set(0, 0, 0);
    glb.root.rotationQuaternion = null;
    glb.root.rotation.set(0, 0, 0);
    glb.root.scaling.set(1, 1, 1);

    const glbWheelMeshes = new Set<Mesh>();
    donor.wheels.forEach((wheel) => {
      const sideLetter = wheel.side === 'left' ? 'L' : 'R';
      const nodeName = `wheel_a${wheel.axleIndex}_${sideLetter}`;
      const wheelNode = glb.nodesByName.get(nodeName);
      if (!wheelNode) {
        // No GLB wheel for this corner: keep the donor wheel visible so
        // the vehicle never drives on a missing wheel.
        for (const mesh of wheel.wheelMeshes) mesh.isVisible = true;
        return;
      }
      for (const mesh of wheel.wheelMeshes) mesh.isVisible = false;
      wheelNode.parent = wheel.wheelSpinPivot;
      wheelNode.position.set(0, 0, 0);
      // Authored wheel rotation/scale are preserved (axle along X).
      for (const mesh of glb.meshes) {
        if (isDescendantOf(mesh, wheelNode)) {
          glbWheelMeshes.add(mesh);
          mesh.receiveShadows = true;
        }
      }
      // Correct a radius mismatch between model and spec, if any.
      wheelNode.computeWorldMatrix(true);
      let maxRadius = 0;
      for (const mesh of glbWheelMeshes) {
        if (!isDescendantOf(mesh, wheelNode)) continue;
        mesh.computeWorldMatrix(true);
        const extents = mesh.getBoundingInfo().boundingBox.extendSizeWorld;
        maxRadius = Math.max(maxRadius, extents.y, extents.z);
      }
      if (maxRadius > 0.05) {
        const ratio = wheel.wheelRadiusM / maxRadius;
        if (Math.abs(ratio - 1) > 0.03) {
          const s = clamp(ratio, 0.75, 1.3);
          wheelNode.scaling.scaleInPlace(s);
        }
      }
    });

    const glbBodyMeshes = glb.meshes.filter((m) => !glbWheelMeshes.has(m));

    /* ---- Paint / accent customization targets ---- */
    const paintMaterial =
      glb.materialsByName.get('paint') ?? donor.paintTargets.primaryMaterial;
    const accentMaterial =
      glb.materialsByName.get('accent') ?? donor.paintTargets.accentMaterial;
    const paintMeshes = glbBodyMeshes.filter(
      (m) =>
        (m.metadata as { gltfMaterialName?: string } | null)
          ?.gltfMaterialName === 'paint',
    );
    const accentMeshes = glbBodyMeshes.filter(
      (m) =>
        (m.metadata as { gltfMaterialName?: string } | null)
          ?.gltfMaterialName === 'accent',
    );

    /* ---- Cab-view blockers + light materials ---- */
    const glassMeshes = glbBodyMeshes.filter((m) => {
      const materialName =
        (m.metadata as { gltfMaterialName?: string } | null)
          ?.gltfMaterialName ?? '';
      return /glass|windshield|window/i.test(materialName) ||
        /glass|windshield|window/i.test(m.name);
    });
    const headlightMaterial = glb.materialsByName.get('light_head');
    const tailMaterial = glb.materialsByName.get('light_tail');
    const amberMaterial = glb.materialsByName.get('light_amber');

    let disposed = false;
    const bundle: GlbVehicleBundle = {
      ...donor,
      vehicleId: spec.id,
      category: spec.category,
      // Donor deformable panels are hidden; GLB panels do not deform.
      deformableParts: [],
      dynamicLoad: {
        cargoCrates: [],
        passengerMeshes: [],
        roofCrates: [],
      },
      paintTargets: {
        primaryMaterial: paintMaterial,
        accentMaterial,
        primaryMeshes: paintMeshes,
        accentMeshes,
      },
      allMeshes: [
        ...keptDonorMeshes,
        ...donor.wheels.flatMap((w) =>
          w.wheelMeshes.filter((m) => m.isVisible),
        ),
        ...glb.meshes,
      ],
      setCargoLoadRatio: () => undefined,
      setPassengerCount: () => undefined,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        glb.dispose();
        donor.dispose();
      },
      isGlbBundle: true,
      setCameraMode: (mode: CameraMode) => {
        donor.setCameraMode(mode);
        const interior = mode === 'cab' || mode === 'passenger';
        // GLB bodies are solid shells: from inside, paint/accent panels
        // block the view just like glass (verified in M3 bus cab shot).
        // Hide the whole GLB body in interior modes; donor cab rig
        // (dash, wheel, mirrors, seats) remains visible.
        for (const mesh of glbBodyMeshes) {
          mesh.isVisible = !interior;
        }
        void glassMeshes;
      },
      setLightState: (
        headlights: boolean,
        braking: boolean,
        reversing: boolean,
      ) => {
        if (headlightMaterial) {
          headlightMaterial.emissiveColor = headlights
            ? new Color3(1.6, 1.48, 1.22)
            : new Color3(0.08, 0.07, 0.05);
        }
        if (tailMaterial) {
          tailMaterial.emissiveColor = braking
            ? new Color3(1.0, 0.08, 0.05)
            : headlights
              ? new Color3(0.45, 0.03, 0.03)
              : new Color3(0.1, 0.01, 0.01);
        }
        if (amberMaterial) {
          amberMaterial.emissiveColor = reversing
            ? new Color3(0.9, 0.55, 0.1)
            : new Color3(0.25, 0.12, 0.02);
        }
      },
    };
    bundle.setLightState(false, false, false);
    return bundle;
  } catch (err) {
    glb.dispose();
    throw err;
  }
}
