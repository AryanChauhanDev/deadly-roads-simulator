import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Light } from '@babylonjs/core/Lights/light';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type {
  CameraMode,
  DriveHand,
  VehicleSpec,
} from '../schemas/index.ts';
import {
  buildGarudaTruckBundle,
  buildGlbCabFrame,
  buildHimachalBusBundle,
  buildTractorCockpit,
  buildTractorTrailerRig,
  type DeformablePart,
  type GlbCabFrameRig,
  type TractorCockpitRig,
  type TractorTrailerRig,
  type VehicleMeshBundle,
  type WiperUnit,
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

/** Everything on the body can be dented: panels, glass, lamps and what sits behind them move together. */
export function glbDeformableParts(bodyMeshes: Mesh[], bodyRoot: TransformNode): DeformablePart[] {
  return bodyMeshes.map((mesh) => ({
    id: mesh.name,
    mesh,
    originalPositions: new Float32Array(),
    originalLocalPos: mesh.position.clone(),
    originalLocalRot: mesh.rotation.clone(),
    bendSensitivity: 0.25,
    associatedComponent: 'chassis',
    modelBodyRoot: bodyRoot,
  }));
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
  let xOffset: number;
  if (fleet.category === 'bus') {
    baseZ = spec.lengthM / 2 - 1.2;
    baseY = clamp(spec.heightM * 0.35, 1.0, 1.4);
    xOffset = clamp(spec.widthM * 0.25, 0.34, 0.66);
  } else if (fleet.category === 'tractor') {
    // Real tractors seat the operator on the CENTERLINE, just ahead of / above
    // the rear axle — never off-center hanging outside narrow orchard frames.
    baseZ = rearAxleZ + clamp((frontAxleZ - rearAxleZ) * 0.20, 0.22, 0.72);
    baseY = clamp(Math.min(rearRadius + 0.42, spec.heightM * 0.42), 0.78, 1.24);
    xOffset = 0;
  } else if (/cabover/.test(archetype)) {
    baseZ = frontAxleZ + 0.15;
    baseY = clamp(spec.heightM * 0.36, 1.05, 1.45);
    xOffset = clamp(spec.widthM * 0.25, 0.34, 0.66);
  } else if (/bonnet|army|logging|crane|pickup/.test(archetype)) {
    // Bonneted cabs start 0.3 m behind the front axle (generate_fleet.py `cab`).
    baseZ = frontAxleZ - 1.25;
    baseY = clamp(spec.heightM * 0.36, 1.05, 1.45);
    xOffset = clamp(spec.widthM * 0.25, 0.34, 0.66);
  } else {
    baseZ = spec.lengthM / 2 - 2.35;
    baseY = clamp(spec.heightM * 0.36, 1.05, 1.45);
    xOffset = clamp(spec.widthM * 0.25, 0.34, 0.66);
  }
  baseZ = clamp(baseZ, -spec.lengthM / 2 + 0.6, spec.lengthM / 2 - 0.55);
  return {
    baseY,
    baseZ,
    xOffset,
  };
}

function isOpenStationTractor(fleet: FleetVehicle): boolean {
  if (fleet.category !== 'tractor') return false;
  return /orchard-narrow|vineyard|compact|vintage/.test(fleet.archetype.toLowerCase());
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
    const isTractor = fleet.category === 'tractor';
    const openTractor = isOpenStationTractor(fleet);
    const driver = estimateDriverPosition(fleet, spec);
    donor.driverRig.baseY = driver.baseY;
    donor.driverRig.baseZ = driver.baseZ;
    donor.driverRig.lhdXOffset = -driver.xOffset;
    donor.driverRig.rhdXOffset = driver.xOffset;
    let tractorCockpit: TractorCockpitRig | null = null;
    let glbCabFrame: GlbCabFrameRig | null = null;
    if (isTractor) {
      tractorCockpit = buildTractorCockpit(
        scene,
        donor.bodyRoot,
        `fleet-${fleet.id}-cockpit`,
        spec,
        {
          paintHex,
          accentHex,
          lengthToFrontM: Math.max(1.15, spec.lengthM * 0.5 - driver.baseZ - 0.14),
          includeCabFrame: !openTractor,
          driverBaseY: driver.baseY,
        },
      );
      tractorCockpit.root.position.set(0, driver.baseY, driver.baseZ);
      tractorCockpit.setVisible(false);
      // Center-seated operator eye height tuned to the dedicated FS25 tractor pod, wheel, hood & exhaust stack.
      donor.driverRig.cabCameraOffset.copyFrom(tractorCockpit.cabCameraOffset);
      donor.driverRig.cabLookOffset.copyFrom(tractorCockpit.cabLookOffset);
    } else if (donor.sharedMaterials) {
      glbCabFrame = buildGlbCabFrame(
        scene,
        donor.bodyRoot,
        `fleet-${fleet.id}`,
        spec,
        fleet.archetype,
        driver.baseY,
        driver.baseZ,
        donor.sharedMaterials,
      );
    }
    donor.setDriveHand(driveHand);

    for (const mirror of donor.mirrors) {
      const pivot = mirror.mesh.parent as TransformNode | null;
      if (!pivot) continue;
      if (openTractor) {
        // Open-station tractors have no cab roof/pillars to hang giant truck mirrors on.
        mirror.mesh.isVisible = false;
        for (const c of pivot.getChildMeshes()) c.isVisible = false;
        continue;
      }
      if (mirror.id === 'interior') {
        // GLB body shell is hidden in cab view on ALL GLB vehicles (trucks, buses,
        // tractors), so an overhead rear-view mirror floats detached in midair.
        mirror.mesh.isVisible = false;
        for (const c of pivot.getChildMeshes()) c.isVisible = false;
        continue;
      } else {
        const side = mirror.id === 'left' ? -1 : 1;
        if (glbCabFrame) {
          const mount = mirror.id === 'left' ? glbCabFrame.mirrorMountLeft : glbCabFrame.mirrorMountRight;
          pivot.position.copyFrom(mount);
          pivot.rotation.y = side * 0.28;
        } else {
          pivot.position.set(
            side * (spec.widthM / 2 + (isTractor ? 0.10 : 0.18)),
            driver.baseY + (isTractor ? 0.86 : 1.08),
            Math.min(spec.lengthM / 2 - 0.12, driver.baseZ + (isTractor ? 0.68 : 0.88)),
          );
          pivot.rotation.y = side * 0.35;
        }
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
      // Clean front co-driver seat view over the dash & forward road (never behind
      // a floating seat back with culled bus shell).
      -driver.xOffset * 0.56,
      driver.baseY + 0.94,
      driver.baseZ + 0.04,
    );
    donor.cameraLookTargets.passenger.position.set(
      -driver.xOffset * 0.12,
      driver.baseY + 0.62,
      driver.baseZ + 11.5,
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

    // Models are authored with the tyres on y = 0 at ride height. The springs
    // settle 35 % of their rest length (fleetSpec.ts), which would otherwise
    // lower the drawn body onto its wheels.
    const designSagM = spec.axles.reduce((s, a) => s + a.suspensionRestLengthM, 0) / spec.axles.length * 0.35;
    /* ---- Attach loaded tractor cargo trolley (rear load) for all tractors ---- */
    let trailerRig: TractorTrailerRig | null = null;
    if (isTractor && donor.sharedMaterials) {
      // Measure actual GLB body rear overhang (e.g., 3-point hitch / backhoe arm)
      // so the trailer drawbar never clips inside ANY of the 50 tractor models.
      glb.root.computeWorldMatrix(true);
      let glbBodyMinZ = -spec.lengthM * 0.5;
      for (const m of glb.meshes) {
        if (/^wheel_/i.test(m.name) || (m.parent && /^wheel_/i.test(m.parent.name))) continue;
        m.computeWorldMatrix(true);
        const minZ = m.getBoundingInfo()?.boundingBox?.minimumWorld?.z;
        if (typeof minZ === 'number' && Number.isFinite(minZ)) {
          glbBodyMinZ = Math.min(glbBodyMinZ, minZ);
        }
      }
      trailerRig = buildTractorTrailerRig(
        scene,
        donor.bodyRoot,
        `fleet-${fleet.id}`,
        spec,
        fleet.archetype,
        donor.sharedMaterials,
        glbBodyMinZ,
      );
      // Its wheels share the tractor's ride height (see designSagM below).
      trailerRig.root.position.y += designSagM;
      const totalSpanM = spec.lengthM * 0.5 + trailerRig.rearExtentM;
      donor.cameraAnchors.chase.position.set(
        0,
        Math.max(spec.heightM + 0.95, 3.6),
        -(totalSpanM + 4.4),
      );
      donor.cameraAnchors.orbit.position.set(
        totalSpanM * 0.72,
        Math.max(spec.heightM + 0.75, 3.8),
        -(totalSpanM * 0.85),
      );
    }

    /* ---- Hide donor exterior & donor suspension blocks, keep clean rig ---- */
    // Do NOT keep donor suspensionArmPivot meshes visible: all 150 GLB models
    // author their own chassis/axles/fenders, and procedural truck leaf-spring
    // boxes poke straight through GLB wheel arches and tyres (especially tractors).
    const keepAncestors: TransformNode[] = [
      donor.driverRig.seatGroup,
      donor.driverRig.steeringColumnPivot,
      donor.driverRig.dashClusterPivot,
      donor.driverRig.pedalsPivot,
      donor.driverRig.interiorRoot,
      ...donor.mirrors
        .map((m) => m.mesh.parent as TransformNode | null)
        .filter((n): n is TransformNode => Boolean(n)),
    ];
    const keptDonorMeshes: Mesh[] = [];
    // The donor's mud decals are not listed in allMeshes, so add them here or
    // they float over the GLB body and around its wheels.
    const donorMud = donor.bodyRoot.getChildMeshes().filter((m) => m.name.includes('-mud-')) as Mesh[];
    for (const mesh of [...donor.allMeshes, ...donorMud]) {
      const keep = keepAncestors.some((ancestor) =>
        isDescendantOf(mesh, ancestor),
      );
      if (keep) {
        keptDonorMeshes.push(mesh);
      } else {
        mesh.isVisible = false;
      }
    }
    // Donor wipers sit at the donor exterior windshield; hide them and mount
    // real animated cab wipers aligned to the GLB interior windshield plane.
    for (const wiper of donor.wipers) {
      wiper.bladeMesh.isVisible = false;
    }
    const glbWipers: WiperUnit[] = [];
    const glbWiperMeshes: Mesh[] = [];
    let glbWiperMat: StandardMaterial | null = null;
    if (spec.category !== 'tractor') {
      glbWiperMat = new StandardMaterial(`glb-wiper-mat-${spec.id}`, scene);
      glbWiperMat.diffuseColor = new Color3(0.08, 0.09, 0.1);
      glbWiperMat.specularColor = new Color3(0.18, 0.19, 0.21);
      glbWiperMat.specularPower = 32;
      const isBus = spec.category === 'bus';
      const mountY = isBus ? 0.055 : 0.085;
      const mountZ = isBus ? 0.145 : 0.165;
      const armLen = isBus ? 0.42 : 0.36;
      const bladeLen = isBus ? 0.50 : 0.44;
      const baseXs = isBus ? [-0.42, 0.16] : [-0.36, 0.12];
      baseXs.forEach((bx, wi) => {
        const pivot = new TransformNode(`glb-wiper-piv-${spec.id}-${wi}`, scene);
        pivot.parent = donor.driverRig.interiorRoot;
        pivot.position.set(bx, mountY, mountZ);
        pivot.rotation.x = -0.09;
        const arm = CreateBox(
          `glb-wiper-arm-${spec.id}-${wi}`,
          { width: 0.016, height: armLen, depth: 0.014 },
          scene,
        );
        arm.parent = pivot;
        arm.position.set(0, armLen * 0.5, 0);
        arm.material = glbWiperMat;
        arm.isPickable = false;
        arm.isVisible = false;
        const blade = CreateBox(
          `glb-wiper-blade-${spec.id}-${wi}`,
          { width: 0.022, height: bladeLen, depth: 0.018 },
          scene,
        );
        blade.parent = pivot;
        blade.position.set(0, armLen * 0.78, -0.008);
        blade.material = glbWiperMat;
        blade.isPickable = false;
        blade.isVisible = false;
        const restAngleRad = -1.36;
        pivot.rotation.z = restAngleRad;
        glbWiperMeshes.push(arm, blade);
        glbWipers.push({
          pivot,
          bladeMesh: blade,
          restAngleRad,
          sweepAngleRad: 1.48,
        });
      });
    }
    if (donor.busDoors) {
      for (const mesh of donor.busDoors.doorMeshes) mesh.isVisible = false;
    }
    donor.windshieldOverlay.mesh.isVisible = false;

    /* ---- Attach GLB body + wheels ---- */
    glb.root.parent = donor.bodyRoot;
    glb.root.position.set(0, designSagM, 0);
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
      // Preserve authored GLB wheel scale exactly (verified 0/150 wheel-radius
      // mismatches in fleet audit). Re-scaling via world AABB extendSizeWorld
      // squashed/ballooned quantized (scale ~0.000016) wheels when pitched/yawed.
      for (const mesh of glb.meshes) {
        if (isDescendantOf(mesh, wheelNode)) {
          glbWheelMeshes.add(mesh);
          mesh.receiveShadows = true;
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

    const donorRigOnlyNodes: TransformNode[] = [
      donor.driverRig.seatGroup,
      donor.driverRig.steeringColumnPivot,
      donor.driverRig.dashClusterPivot,
      donor.driverRig.pedalsPivot,
      donor.driverRig.interiorRoot,
    ];
    const donorRigOnlyMeshes = keptDonorMeshes.filter((m) =>
      donorRigOnlyNodes.some((ancestor) => isDescendantOf(m, ancestor)),
    );
    // Floating donor cab-shell details (roof console, sun visors, CB cord, A-pillar grab handles,
    // wide side switch pods) have no matching GLB roof/pillars on ANY GLB vehicle when
    // glbBodyMeshes are hidden in cab mode — hide them on trucks, buses, and tractors alike.
    const cabShellDetailMeshes = donorRigOnlyMeshes.filter((m) =>
      m.name.includes('cab-shell-detail'),
    );
    // Start donor cab-interior meshes hidden until setCameraMode('cab' | 'passenger')
    // explicitly enables them so nothing ever pokes through exteriors on frame 0.
    for (const mesh of donorRigOnlyMeshes) {
      mesh.isVisible = false;
    }

    let disposed = false;
    const bundle: GlbVehicleBundle = {
      ...donor,
      vehicleId: spec.id,
      category: spec.category,
      deformableParts: glbDeformableParts(glbBodyMeshes, donor.bodyRoot),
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
      tractorCockpit,
      glbCabFrame,
      trailerRig,
      wipers: glbWipers.length > 0 ? glbWipers : donor.wipers,
      sharedMaterials: donor.sharedMaterials,
      allMeshes: [
        ...keptDonorMeshes,
        ...donor.wheels.flatMap((w) =>
          w.wheelMeshes.filter((m) => m.isVisible),
        ),
        ...glb.meshes,
        ...glbWiperMeshes,
        ...(tractorCockpit?.meshes ?? []),
        ...(glbCabFrame?.meshes ?? []),
        ...(trailerRig?.meshes ?? []),
      ],
      setCargoLoadRatio: () => undefined,
      setPassengerCount: () => undefined,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        for (const m of glbWiperMeshes) m.dispose(false, true);
        glbWiperMat?.dispose();
        tractorCockpit?.dispose();
        glbCabFrame?.dispose();
        trailerRig?.dispose();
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
        // (dash, wheel, mirrors, seats) and any rear tractor trailer remain visible.
        for (const mesh of glbBodyMeshes) {
          mesh.isVisible = !interior;
        }
        // On tractors, use the dedicated FS25 tractor cockpit exclusively and keep
        // ALL donor truck interior meshes permanently hidden. On GLB trucks/buses,
        // show the upgraded donor cab interior only in interior camera modes.
        if (tractorCockpit) {
          for (const mesh of donorRigOnlyMeshes) {
            mesh.isVisible = false;
          }
          tractorCockpit.setVisible(interior);
        } else {
          for (const mesh of donorRigOnlyMeshes) {
            mesh.isVisible = interior;
          }
          // Always hide floating truck roof/visor/CB/grab-handle meshes on GLB vehicles.
          for (const mesh of cabShellDetailMeshes) {
            mesh.isVisible = false;
          }
          glbCabFrame?.setVisible(mode === 'cab');
        }
        for (const wm of glbWiperMeshes) {
          wm.isVisible = mode === 'cab';
        }
        // Keep open-station tractor oversized donor mirrors & detached GLB overhead interior mirror hidden;
        // also hide detached exterior side mirrors during passenger view where no cab pillar is rendered.
        for (const mirror of donor.mirrors) {
          const hideMirror =
            openTractor ||
            mirror.id === 'interior' ||
            mode === 'passenger';
          if (hideMirror) {
            mirror.mesh.isVisible = false;
            const piv = mirror.mesh.parent as TransformNode | null;
            if (piv) {
              for (const c of piv.getChildMeshes()) c.isVisible = false;
            }
          }
        }
        // Keep driver head/torso hidden in cab view even after toggling donorRigOnlyMeshes.
        if (mode === 'cab') {
          for (const mesh of donor.driverRig.driverOccluderMeshes) {
            mesh.isVisible = false;
          }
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
        trailerRig?.setLightState(headlights, braking, reversing);
      },
    };
    bundle.setLightState(false, false, false);
    return bundle;
  } catch (err) {
    glb.dispose();
    throw err;
  }
}
