import type { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { CameraMode, DriveHand, VehicleSpec } from '../schemas/index.ts';
import { registerExtendedCockpit } from './dashboardInstruments.ts';
import {
  buildBusCockpitDetail,
  createCoachSteeringWheelAssembly,
} from './BusCockpitDetail.ts';
import {
  MeshBatch,
  addHeadlightUnit,
  addLeafSpring,
  addTailLightCluster,
  addWheelArchTrim,
  addWheelWellDetail,
  createBeveledBoxMesh,
  createCargoCrate,
  createDashboardWithNeedles,
  createDetailedWheelAssembly,
  createDriverSeatAssembly,
  createSeatedDriverCharacter,
  createHeadlightSpotlight,
  createMirrorUnit,
  createPbrMaterial,
  createSharedVehicleMaterials,
  createTextPlate,
  createWindshieldCrackOverlay,
  registerDeformableMesh,
} from './VehicleBuilderShared.ts';
import type {
  BusDoorUnit,
  DeformablePart,
  DriverRigAnchors,
  MirrorUnit,
  VehicleMeshBundle,
  WheelAssembly,
  WiperUnit,
} from './VehicleMeshTypes.ts';

/**
 * Himachal Sherpa alpine coach — original procedural model (Milestone 2).
 * Static body/interior detail merges per material; folding doors, wipers,
 * mirrors, wheels, passengers and roof cargo keep their animated pivots and
 * toggle hooks. Dimensions, axle positions and camera anchors are unchanged.
 */
export function buildHimachalBusBundle(
  scene: Scene,
  spec: VehicleSpec,
  initialDriveHand: DriveHand = spec.defaultDriveHand,
  primaryHex: string = spec.primaryColor,
  accentHex: string = spec.accentColor,
): VehicleMeshBundle {
  const prefix = `bus-${spec.id}`;
  const mats = createSharedVehicleMaterials(scene, prefix, primaryHex, accentHex);
  const allMeshes: Mesh[] = [];
  const deformableParts: DeformablePart[] = [];
  const primaryMeshes: Mesh[] = [];
  const accentMeshes: Mesh[] = [];
  const headlightEmissiveMeshes: Mesh[] = [];
  const headlightSpots: SpotLight[] = [];
  const leftSignalMeshes: Mesh[] = [];
  const rightSignalMeshes: Mesh[] = [];
  const tailBrakeMeshes: Mesh[] = [];
  const reverseLightMeshes: Mesh[] = [];
  const markerLightMeshes: Mesh[] = [];

  const chassisRoot = new TransformNode(`${prefix}-chassis-root`, scene);
  chassisRoot.rotationQuaternion = Quaternion.Identity();
  const bodyRoot = new TransformNode(`${prefix}-body-root`, scene);
  bodyRoot.parent = chassisRoot;

  const body = new MeshBatch(scene, `${prefix}-body`);
  const cabGlass = new MeshBatch(scene, `${prefix}-cab-glass`);
  const mud = new MeshBatch(scene, `${prefix}-mud`);
  const routeBatchMesh = (mesh: Mesh, material: Material): void => {
    if (material === mats.primaryMat) primaryMeshes.push(mesh);
    else if (material === mats.accentMat) accentMeshes.push(mesh);
    else if (material === mats.headlightMat) headlightEmissiveMeshes.push(mesh);
    else if (material === mats.brakeMat) tailBrakeMeshes.push(mesh);
    else if (material === mats.reverseMat) reverseLightMeshes.push(mesh);
    else if (material === mats.leftSignalMat) leftSignalMeshes.push(mesh);
    else if (material === mats.rightSignalMat) rightSignalMeshes.push(mesh);
    else if (material === mats.markerMat) markerLightMeshes.push(mesh);
  };

  let panelCounter = 0;
  const addDeformable = (
    mesh: Mesh,
    id: string,
    component: DeformablePart['associatedComponent'],
    material: Material,
    pos: readonly [number, number, number],
    sensitivity: number,
  ): Mesh => {
    mesh.parent = bodyRoot;
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.material = material;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    if (material === mats.primaryMat) primaryMeshes.push(mesh);
    if (material === mats.accentMat) accentMeshes.push(mesh);
    allMeshes.push(mesh);
    registerDeformableMesh(mesh, id, component, deformableParts, sensitivity);
    return mesh;
  };
  const beveled = (w: number, h: number, d: number, bevel = 0.03): Mesh =>
    createBeveledBoxMesh(`${prefix}-panel-${panelCounter++}`, scene, w, h, d, bevel);

  /* ---------------- Underframe, driveline, tanks ------------------- */
  addDeformable(beveled(2.42, 0.16, 10.0, 0.04), 'floor-deck', 'chassis', mats.interiorTrimMat, [0, 1.06, 0], 0.15);
  for (const side of [-1, 1]) {
    body.box(mats.chassisSteelMat, 0.13, 0.28, 9.6, { pos: [side * 0.46, 0.68, 0] }, 0.02);
    body.box(mats.chassisSteelMat, 0.18, 0.04, 9.6, { pos: [side * 0.46, 0.84, 0] }, 0.01);
  }
  for (let c = 0; c < 8; c++) {
    body.box(mats.chassisSteelMat, 0.95, 0.15, 0.14, { pos: [0, 0.67, -4.2 + c * 1.2] }, 0.02);
  }
  for (const axle of spec.axles) {
    const hubY = axle.wheelRadiusM;
    body.cyl(mats.chassisSteelMat, axle.trackWidthM - 0.28, 0.15, {
      pos: [0, hubY, axle.zOffsetM],
      rot: [0, 0, Math.PI / 2],
    }, 12);
    body.sphere(mats.darkSteelMat, 0.4, { pos: [0, hubY, axle.zOffsetM], scale: [0.85, 1, 1.1] }, 16);
    for (const side of [-1, 1]) {
      addLeafSpring(body, mats, side * 0.54, hubY + 0.15, axle.zOffsetM, 1.3);
      addWheelArchTrim(body, mats.panelGapMat, side * 1.23, hubY, axle.zOffsetM, 0.64, 0.05);
      addWheelWellDetail(body, mats, side, side * 1.22, hubY, axle.zOffsetM, axle.wheelRadiusM, mud);
      // Mudflap behind each axle
      body.box(mats.rubberMat, 0.44, 0.44, 0.035, {
        pos: [side * 1.04, 0.42, axle.zOffsetM - 0.72],
      }, 0.015);
      body.box(mats.creamMat, 0.44, 0.08, 0.04, {
        pos: [side * 1.04, 0.28, axle.zOffsetM - 0.73],
      }, 0.01);
    }
  }
  body.box(mats.darkSteelMat, 0.55, 0.42, 0.75, { pos: [0, 0.66, 0.4] }, 0.06);
  body.strut(mats.darkSteelMat, new Vector3(0, 0.62, 0.1), new Vector3(0, 0.56, -2.35), 0.09, 10);
  body.strut(mats.darkSteelMat, new Vector3(0, 0.62, 0.75), new Vector3(0, 0.56, 2.35), 0.085, 10);
  body.box(mats.darkSteelMat, 0.85, 0.6, 1.3, { pos: [0, 0.72, -4.25] }, 0.08);
  body.capsule(mats.creamMat, 0.24, 0.9, {
    pos: [0.88, 0.66, 1.55],
    rot: [Math.PI / 2, 0, 0],
  }, 16);
  for (const tz of [1.2, 1.55, 1.9]) {
    body.torus(mats.panelGapMat, 0.49, 0.035, { pos: [0.88, 0.66, tz], rot: [Math.PI / 2, 0, 0] });
  }
  body.capsule(mats.darkSteelMat, 0.13, 0.6, {
    pos: [-0.5, 0.56, -0.6],
    rot: [0, 0, Math.PI / 2],
  }, 12);
  body.strut(mats.darkSteelMat, new Vector3(0.35, 0.6, -4.7), new Vector3(0.85, 0.48, -5.05), 0.1, 10);
  body.cyl(mats.chromeMat, 0.22, 0.115, { pos: [0.88, 0.46, -5.12], rot: [Math.PI / 2 - 0.25, 0, 0] }, 12);

  // Underfloor luggage bays (deformable doors) + seams, hinges, handles
  for (const side of [-1, 1]) {
    for (let b = 0; b < 3; b++) {
      const bayZ = -1.25 + b * 1.25;
      addDeformable(
        beveled(0.08, 0.56, 1.18, 0.025),
        `luggage-${side}-${b}`,
        'chassis',
        mats.accentMat,
        [side * 1.2, 0.72, bayZ],
        0.35,
      );
      body.box(mats.panelGapMat, 0.02, 0.5, 0.025, { pos: [side * 1.245, 0.72, bayZ - 0.56] }, 0.006);
      body.box(mats.panelGapMat, 0.02, 0.025, 1.12, { pos: [side * 1.245, 0.97, bayZ] }, 0.006);
      body.box(mats.chromeMat, 0.04, 0.045, 0.16, { pos: [side * 1.26, 0.6, bayZ] }, 0.012);
      body.cyl(mats.chromeMat, 0.03, 0.04, {
        pos: [side * 1.25, 0.82, bayZ + 0.3],
        rot: [0, 0, Math.PI / 2],
      }, 8);
      for (const hz of [-0.42, 0.42]) {
        body.box(mats.darkSteelMat, 0.04, 0.07, 0.09, { pos: [side * 1.25, 0.95, bayZ + hz] }, 0.01);
      }
    }
    body.box(mats.accentMat, 0.08, 0.5, 1.32, { pos: [side * 1.2, 0.8, 4.32] }, 0.03);
    body.box(mats.accentMat, 0.08, 0.52, 1.32, { pos: [side * 1.2, 0.82, -4.32] }, 0.03);
    body.box(mats.panelGapMat, 0.03, 0.04, 9.7, { pos: [side * 1.23, 0.46, 0] }, 0.01);
    mud.plane(mats.mudMat, 4.6, 0.62, {
      pos: [side * 1.255, 0.68, -0.4],
      rot: [0, (side * Math.PI) / 2, 0],
    });
  }
  // Fuel flap + caps on the right flank
  body.disc(mats.accentMat, 0.11, { pos: [1.25, 1.28, 1.95], rot: [0, Math.PI / 2, 0] }, 16);
  body.disc(mats.panelGapMat, 0.055, { pos: [1.26, 1.28, 1.95], rot: [0, Math.PI / 2, 0] }, 12);

  addDeformable(beveled(2.44, 0.34, 0.22, 0.07), 'front-bumper', 'chassis', mats.accentMat, [0, 0.68, 5.02], 0.45);
  addDeformable(beveled(2.44, 0.32, 0.2, 0.07), 'rear-bumper', 'chassis', mats.accentMat, [0, 0.7, -5.02], 0.45);
  body.box(mats.panelGapMat, 2.26, 0.05, 0.18, { pos: [0, 0.88, 5.02] }, 0.015);
  for (const side of [-1, 1]) {
    body.cyl(mats.panelGapMat, 0.07, 0.16, {
      pos: [side * 0.98, 0.68, 5.12],
      rot: [Math.PI / 2, 0, 0],
    }, 14);
    body.disc(mats.headlightMat, 0.064, { pos: [side * 0.98, 0.68, 5.16] }, 14);
  }

  /* ---------------- Front + rear fascia ---------------------------- */
  addDeformable(beveled(2.42, 0.9, 0.22, 0.09), 'front-fascia', 'chassis', mats.primaryMat, [0, 1.34, 4.95], 0.4);
  body.box(mats.creamMat, 2.3, 0.14, 0.06, { pos: [0, 1.72, 5.04] }, 0.025);
  body.box(mats.grilleMat, 1.3, 0.34, 0.06, { pos: [0, 1.12, 5.05] }, 0.025);
  for (let s = 0; s < 4; s++) {
    body.box(mats.chromeMat, 1.3, 0.03, 0.03, { pos: [0, 1.0 + s * 0.085, 5.09] }, 0.01);
  }
  body.cyl(mats.creamMat, 0.04, 0.15, { pos: [0, 1.5, 5.07], rot: [Math.PI / 2, 0, 0] }, 18);
  body.cyl(mats.accentMat, 0.045, 0.095, { pos: [0, 1.5, 5.075], rot: [Math.PI / 2, 0, 0] }, 18);
  for (const side of [-1, 1]) {
    // Keep front rounded fascia corner cap tucked cleanly below the windshield beltline (top y = 1.58)
    // so it never pokes up as a yellow stump inside the driver's cab view.
    body.cyl(mats.primaryMat, 0.76, 0.10, { pos: [side * 1.19, 1.20, 4.92] }, 14);
    addHeadlightUnit(body, mats, side * 0.92, 1.18, 5.03, side, side < 0 ? mats.leftSignalMat : mats.rightSignalMat);
    headlightSpots.push(
      createHeadlightSpotlight(scene, `${prefix}-hl-spot-${side}`, bodyRoot, new Vector3(side * 0.92, 1.18, 5.15)),
    );
  }
  addDeformable(beveled(2.42, 1.08, 0.18, 0.07), 'rear-wall', 'engine', mats.primaryMat, [0, 1.44, -4.95], 0.38);
  body.box(mats.primaryMat, 2.42, 0.26, 0.18, { pos: [0, 2.94, -4.94] }, 0.05);
  cabGlass.box(mats.glassMat, 2.0, 0.86, 0.035, { pos: [0, 2.38, -4.985] }, 0.015);
  body.box(mats.creamMat, 2.3, 0.14, 0.05, { pos: [0, 1.86, -5.03] }, 0.02);
  // Rear engine louvers
  body.box(mats.grilleMat, 1.5, 0.52, 0.05, { pos: [0, 1.32, -5.05] }, 0.02);
  for (let l = 0; l < 6; l++) {
    body.box(mats.panelGapMat, 1.5, 0.035, 0.03, {
      pos: [0, 1.12 + l * 0.082, -5.08],
      rot: [0.4, 0, 0],
    }, 0.01);
  }
  for (const side of [-1, 1]) {
    body.cyl(mats.primaryMat, 1.9, 0.17, { pos: [side * 1.17, 1.95, -4.88] }, 14);
    addTailLightCluster(body, mats, side * 0.84, 1.02, -5.06, side < 0 ? mats.leftSignalMat : mats.rightSignalMat);
    body.box(side < 0 ? mats.leftSignalMat : mats.rightSignalMat, 0.09, 0.42, 0.05, {
      pos: [side * 1.14, 1.55, -5.04],
    }, 0.02);
  }
  mud.plane(mats.mudMat, 2.25, 0.85, { pos: [0, 0.95, -5.14], rot: [0, Math.PI, 0] });

  /* ---------------- Sides: belt, stripe, pillars, windows ---------- */
  addDeformable(beveled(0.09, 0.74, 9.85, 0.03), 'side-belt-r', 'chassis', mats.primaryMat, [1.2, 1.46, 0], 0.35);
  addDeformable(beveled(0.09, 0.74, 8.3, 0.03), 'side-belt-l', 'chassis', mats.primaryMat, [-1.2, 1.46, -0.78], 0.35);
  body.box(mats.primaryMat, 0.09, 0.74, 0.68, { pos: [-1.2, 1.46, 4.66] }, 0.03);
  const pillarZs = [-4.9, -3.55, -2.2, -0.85, 0.5, 1.85, 3.25, 4.92];
  for (const side of [-1, 1]) {
    // Two-tone cream waist stripe + chrome rub rail + panel seams
    const stripeLen = side < 0 ? 8.3 : 9.85;
    const stripeZ = side < 0 ? -0.78 : 0;
    body.box(mats.creamMat, 0.04, 0.17, stripeLen, { pos: [side * 1.245, 1.78, stripeZ] }, 0.015);
    body.box(mats.chromeMat, 0.035, 0.045, stripeLen, { pos: [side * 1.25, 1.14, stripeZ] }, 0.01);
    body.box(mats.accentMat, 0.035, 0.1, stripeLen, { pos: [side * 1.245, 1.02, stripeZ] }, 0.012);
    for (const pz of pillarZs) {
      body.box(mats.panelGapMat, 0.02, 0.72, 0.025, { pos: [side * 1.25, 1.46, pz] }, 0.006);
      if (pz === 4.92) {
        body.box(mats.accentMat, 0.068, 1.18, 0.082, { pos: [side * 1.19, 2.38, pz] }, 0.022);
      } else {
        body.box(mats.accentMat, 0.1, 1.2, 0.15, { pos: [side * 1.19, 2.38, pz] }, 0.03);
      }
    }
    // Window band: seal, glass, sliding split, interior curtain header
    for (let w = 0; w < pillarZs.length - 1; w++) {
      if (side < 0 && w === 6) continue;
      const isDriverBay = w === pillarZs.length - 2;
      const zA = pillarZs[w];
      const zB = pillarZs[w + 1];
      const span = zB - zA - 0.13;
      const zc = (zA + zB) * 0.5;
      cabGlass.box(mats.glassMat, 0.024, 1.02, span, { pos: [side * 1.195, 2.38, zc] }, 0.01);
      body.box(mats.panelGapMat, 0.045, 0.04, span, { pos: [side * 1.2, 2.62, zc] }, 0.01);
      if (!isDriverBay) {
        body.box(mats.panelGapMat, 0.045, 1.02, 0.035, { pos: [side * 1.2, 2.38, zc + span * 0.18] }, 0.008);
        if (w % 2 === 0) {
          body.box(mats.tarpMat, 0.03, 0.3, span * 0.92, { pos: [side * 1.13, 2.72, zc] }, 0.01);
        }
      }
    }
    // Side indicator + reflector
    body.box(side < 0 ? mats.leftSignalMat : mats.rightSignalMat, 0.03, 0.07, 0.16, {
      pos: [side * 1.26, 1.3, 3.55],
    }, 0.012);
    body.box(mats.brakeMat, 0.03, 0.07, 0.16, { pos: [side * 1.26, 1.3, -3.9] }, 0.012);
  }
  // Cantrail above windows
  for (const side of [-1, 1]) {
    body.box(mats.primaryMat, 0.1, 0.18, 9.9, { pos: [side * 1.19, 2.97, 0] }, 0.04);
    body.box(mats.creamMat, 0.04, 0.07, 9.9, { pos: [side * 1.24, 2.9, 0] }, 0.012);
  }

  /* ---------------- Folding passenger door ------------------------- */
  body.box(mats.primaryMat, 0.13, 0.22, 1.1, { pos: [-1.2, 2.86, 3.82] }, 0.04);
  body.box(mats.markerMat, 0.04, 0.05, 0.9, { pos: [-1.27, 2.72, 3.82] }, 0.012);
  const frontLeafPivot = new TransformNode(`${prefix}-door-front-piv`, scene);
  frontLeafPivot.parent = bodyRoot;
  frontLeafPivot.position.set(-1.2, 1.92, 4.32);
  const rearLeafPivot = new TransformNode(`${prefix}-door-rear-piv`, scene);
  rearLeafPivot.parent = bodyRoot;
  rearLeafPivot.position.set(-1.2, 1.92, 3.32);
  const doorMeshes: Mesh[] = [];
  for (const [leafIdx, piv, dir] of [
    [0, frontLeafPivot, -1],
    [1, rearLeafPivot, 1],
  ] as const) {
    const leafFrame = beveled(0.07, 1.7, 0.48, 0.025);
    leafFrame.name = `${prefix}-door-leaf-${leafIdx}`;
    leafFrame.parent = piv;
    leafFrame.position.set(0, 0, dir * 0.25);
    leafFrame.material = mats.accentMat;
    leafFrame.receiveShadows = true;
    leafFrame.isPickable = false;
    accentMeshes.push(leafFrame);
    doorMeshes.push(leafFrame);
    allMeshes.push(leafFrame);
    const leafGlass = CreateBox(`${prefix}-door-glass-${leafIdx}`, { width: 0.035, height: 0.98, depth: 0.36 }, scene);
    leafGlass.parent = piv;
    leafGlass.position.set(-0.012, 0.27, dir * 0.25);
    leafGlass.material = mats.glassMat;
    leafGlass.isPickable = false;
    doorMeshes.push(leafGlass);
    allMeshes.push(leafGlass);
    const leafDetail = new MeshBatch(scene, `${prefix}-door-leaf-detail-${leafIdx}`);
    leafDetail.box(mats.panelGapMat, 0.03, 1.06, 0.42, { pos: [0.012, 0.27, dir * 0.25] }, 0.01);
    leafDetail.box(mats.creamMat, 0.03, 0.12, 0.44, { pos: [-0.035, -0.18, dir * 0.25] }, 0.01);
    leafDetail.box(mats.rubberMat, 0.04, 0.3, 0.44, { pos: [-0.03, -0.68, dir * 0.25] }, 0.012);
    leafDetail.cyl(mats.chromeMat, 0.5, 0.028, { pos: [0.07, -0.1, dir * 0.44] }, 8);
    leafDetail.build(piv, allMeshes);
  }
  const busDoors: BusDoorUnit = { frontLeafPivot, rearLeafPivot, doorMeshes };
  // Entry steps with edge lighting + grab rails
  for (let s = 0; s < 3; s++) {
    body.box(mats.darkSteelMat, 0.44, 0.055, 0.98, {
      pos: [-1.02 + s * 0.17, 0.5 + s * 0.24, 3.82],
    }, 0.012);
    body.box(mats.markerMat, 0.03, 0.02, 0.94, {
      pos: [-1.23 + s * 0.17, 0.53 + s * 0.24, 3.82],
    }, 0.006);
  }
  body.tube(mats.chromeMat, [
    new Vector3(-1.05, 1.0, 4.28),
    new Vector3(-1.02, 1.7, 4.3),
    new Vector3(-0.95, 2.25, 4.28),
  ], 0.024, undefined, 8);
  body.tube(mats.chromeMat, [
    new Vector3(-1.05, 1.0, 3.36),
    new Vector3(-1.02, 1.7, 3.34),
    new Vector3(-0.95, 2.25, 3.36),
  ], 0.024, undefined, 8);

  /* ---------------- Windshield, destination, roof ------------------ */
  // Single-piece panoramic coach windshield (swaps to interiorGlassMat in cab)
  cabGlass.box(mats.glassMat, 2.24, 1.18, 0.024, { pos: [0, 2.34, 4.955], rot: [-0.09, 0, 0] }, 0.01);
  const windshieldOverlay = createWindshieldCrackOverlay(
    scene,
    prefix,
    bodyRoot,
    2.18,
    1.08,
    new Vector3(0, 2.34, 4.985),
    -0.09,
    allMeshes,
  );
  const wipers: WiperUnit[] = [];
  for (const wx of [-0.56, 0.46]) {
    const piv = new TransformNode(`${prefix}-wiper-piv-${wx}`, scene);
    piv.parent = bodyRoot;
    piv.position.set(wx, 1.78, 5.02);
    piv.rotation.x = -0.09;
    const armBatch = new MeshBatch(scene, `${prefix}-wiper-${wx}`);
    armBatch.strut(mats.darkSteelMat, new Vector3(0, 0, 0), new Vector3(0, 0.4, 0.012), 0.02, 6);
    armBatch.cyl(mats.panelGapMat, 0.035, 0.055, { pos: [0, 0, 0], rot: [Math.PI / 2, 0, 0] }, 10);
    armBatch.build(piv, allMeshes);
    const blade = CreateBox(`${prefix}-wiper-blade-${wx}`, { width: 0.03, height: 0.8, depth: 0.024 }, scene);
    blade.parent = piv;
    blade.position.set(0, 0.4, 0.016);
    blade.material = mats.rubberMat;
    blade.isPickable = false;
    allMeshes.push(blade);
    const restAngleRad = -1.34;
    piv.rotation.z = restAngleRad;
    wipers.push({ pivot: piv, bladeMesh: blade, restAngleRad, sweepAngleRad: 1.44 });
  }
  body.box(mats.darkSteelMat, 1.62, 0.22, 0.1, { pos: [0, 2.99, 4.97] }, 0.04);
  const destBoard = createTextPlate(scene, prefix, 'dest-board-face', 1.52, 0.17, (ctx, w, h) => {
    ctx.fillStyle = '#0a0805';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffb02e';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.58)}px monospace`;
    ctx.fillText('BALTAL - KEYLONG', w / 2, h * 0.7);
  }, true);
  destBoard.parent = bodyRoot;
  destBoard.position.set(0, 2.99, 5.03);
  allMeshes.push(destBoard);
  for (const mx of [-0.95, 0, 0.95]) {
    body.box(mats.markerMat, 0.12, 0.06, 0.07, { pos: [mx, 3.1, 4.9] }, 0.018);
    body.box(mats.brakeMat, 0.12, 0.06, 0.07, { pos: [mx, 3.1, -4.9] }, 0.018);
  }

  addDeformable(beveled(2.42, 0.13, 10.0, 0.05), 'roof', 'chassis', mats.primaryMat, [0, 3.02, 0], 0.25);
  // Crowned cream roof cap (arc profile prism rotated to run lengthwise)
  const roofProfile: Array<readonly [number, number]> = [];
  for (let i = 0; i <= 10; i++) {
    const x = -1.22 + (i / 10) * 2.44;
    roofProfile.push([x, 3.05 + 0.17 * (1 - (x / 1.22) * (x / 1.22))]);
  }
  roofProfile.push([1.22, 2.99], [-1.22, 2.99]);
  body.prism(mats.creamMat, roofProfile, 9.9, { rot: [0, Math.PI / 2, 0] });
  // AC pod with fan grilles + roof hatch
  body.box(mats.creamMat, 1.35, 0.2, 2.5, { pos: [0, 3.28, 2.9] }, 0.07);
  for (const fz of [2.25, 2.9, 3.55]) {
    body.disc(mats.grilleMat, 0.26, { pos: [0, 3.39, fz], rot: [-Math.PI / 2, 0, 0] }, 20);
    body.torus(mats.darkSteelMat, 0.54, 0.03, { pos: [0, 3.39, fz] });
  }
  body.box(mats.accentMat, 0.7, 0.06, 0.7, { pos: [0, 3.24, 0.6] }, 0.02);

  // Roof luggage rack: rails, cross bars, spare tyre, toggleable cargo
  const rackBaseZ = -1.9;
  const rackLen = 5.2;
  for (const side of [-1, 1]) {
    body.tube(mats.darkSteelMat, [
      new Vector3(side * 1.04, 3.14, rackBaseZ - rackLen / 2),
      new Vector3(side * 1.06, 3.34, rackBaseZ - rackLen / 2 + 0.25),
      new Vector3(side * 1.06, 3.36, rackBaseZ + rackLen / 2 - 0.25),
      new Vector3(side * 1.04, 3.14, rackBaseZ + rackLen / 2),
    ], 0.028, undefined, 8);
    for (let post = 0; post < 5; post++) {
      body.strut(
        mats.darkSteelMat,
        new Vector3(side * 1.05, 3.12, rackBaseZ - rackLen / 2 + 0.3 + post * 1.15),
        new Vector3(side * 1.06, 3.35, rackBaseZ - rackLen / 2 + 0.3 + post * 1.15),
        0.035,
        8,
      );
    }
  }
  for (let bar = 0; bar < 6; bar++) {
    body.strut(
      mats.darkSteelMat,
      new Vector3(-1.05, 3.15, rackBaseZ - rackLen / 2 + 0.25 + bar * 0.95),
      new Vector3(1.05, 3.15, rackBaseZ - rackLen / 2 + 0.25 + bar * 0.95),
      0.04,
      8,
    );
  }
  body.torus(mats.tyreMat, 0.78, 0.27, { pos: [-0.52, 3.3, -3.95] });
  body.disc(mats.alloyRimMat, 0.26, { pos: [-0.52, 3.42, -3.95], rot: [-Math.PI / 2, 0, 0] }, 20);
  const roofCrates: Mesh[] = [];
  const roofVariants = ['crate', 'tarp', 'barrels', 'crate'] as const;
  for (let rc = 0; rc < 4; rc++) {
    const crate = createCargoCrate(scene, prefix, `roof-${rc}`, 0.85, 0.42, 0.95, roofVariants[rc], mats, allMeshes);
    crate.parent = bodyRoot;
    crate.position.set(rc % 2 === 0 ? 0.52 : -0.48, 3.38, -2.5 + Math.floor(rc / 2) * 1.35);
    crate.isVisible = true;
    roofCrates.push(crate);
  }

  /* ---------------- Interior: seats, passengers, racks ------------- */
  body.box(mats.panelGapMat, 0.48, 0.025, 7.6, { pos: [0, 1.155, -0.7] }, 0.01);
  body.box(mats.headlinerMat, 2.2, 0.05, 9.6, { pos: [0, 2.94, 0] }, 0.02);
  for (const side of [-1, 1]) {
    body.box(mats.creamMat, 0.16, 0.035, 8.6, { pos: [side * 0.55, 2.9, -0.4] }, 0.012);
    // Overhead luggage rack + rail + stowed bags
    body.box(mats.interiorTrimMat, 0.42, 0.04, 7.6, { pos: [side * 0.94, 2.72, -0.7] }, 0.012);
    body.strut(mats.chromeMat, new Vector3(side * 0.74, 2.86, -4.4), new Vector3(side * 0.74, 2.86, 3.0), 0.03, 8);
    for (let bag = 0; bag < 5; bag++) {
      if ((bag + (side > 0 ? 1 : 0)) % 2 === 1) continue;
      body.capsule(bag % 3 === 0 ? mats.tarpMat : mats.seatFabricMat, 0.13, 0.42, {
        pos: [side * 0.94, 2.86, -3.6 + bag * 1.45],
        rot: [Math.PI / 2, 0, 0],
        scale: [1, 1, 0.8],
      }, 10);
    }
    // Aisle stanchions
    for (const pz of [2.9, 0.6, -1.7, -4.0]) {
      body.cyl(mats.chromeMat, 1.72, 0.035, { pos: [side * 0.28, 2.0, pz] }, 10);
    }
  }
  const partition = beveled(0.88, 1.1, 0.06, 0.025);
  partition.name = `${prefix}-driver-partition`;
  partition.parent = bodyRoot;
  partition.position.set(0.66, 1.68, 3.25);
  partition.material = mats.interiorTrimMat;
  partition.isPickable = false;
  allMeshes.push(partition);
  const partitionGlass = CreateBox(`${prefix}-partition-glass`, { width: 0.7, height: 0.42, depth: 0.03 }, scene);
  partitionGlass.parent = partition;
  partitionGlass.position.set(0, 0.74, 0);
  partitionGlass.material = mats.glassMat;
  partitionGlass.isPickable = false;
  allMeshes.push(partitionGlass);

  const passengerShirtMats = [
    createPbrMaterial(scene, `${prefix}-pax-mat-0`, '#9a4a16', 0.0, 0.92),
    createPbrMaterial(scene, `${prefix}-pax-mat-1`, '#274b73', 0.0, 0.92),
    createPbrMaterial(scene, `${prefix}-pax-mat-2`, '#2e5d4b', 0.0, 0.92),
    createPbrMaterial(scene, `${prefix}-pax-mat-3`, '#6e2f22', 0.0, 0.92),
    createPbrMaterial(scene, `${prefix}-pax-mat-4`, '#5b4a68', 0.0, 0.92),
  ];
  const skinMats = ['#8a5a38','#a06a42','#b57a52','#c68e63'].map((h,i)=>createPbrMaterial(scene, `${prefix}-pax-skin-${i}`, h, 0.0, 0.62));
  const skinMat = skinMats[0];
  skinMat.specularIntensity = 0.45;
  const hairMat = createPbrMaterial(scene, `${prefix}-pax-hair`, '#1c1712', 0.0, 0.85);
  const trouserMat = createPbrMaterial(scene, `${prefix}-pax-trouser`, '#33383f', 0.0, 0.92);

  const passengerMeshes: Mesh[] = [];
  const seatXs = [-0.9, -0.46, 0.46, 0.9];
  for (let row = 0; row < 9; row++) {
    const z = 2.6 - row * 0.86;
    for (let col = 0; col < seatXs.length; col++) {
      const sx = seatXs[col];
      // Coach seat: cushion, bolsters, reclined back, headrest, armrest, legs
      body.box(mats.seatFabricMat, 0.4, 0.11, 0.42, { pos: [sx, 1.45, z] }, 0.045);
      body.capsule(mats.seatFabricMat, 0.05, 0.3, {
        pos: [sx, 1.47, z + 0.21],
        rot: [0, 0, Math.PI / 2],
      }, 10);
      body.box(mats.seatFabricMat, 0.4, 0.6, 0.1, {
        pos: [sx, 1.78, z - 0.19],
        rot: [-0.12, 0, 0],
      }, 0.045);
      body.box(mats.interiorTrimMat, 0.42, 0.62, 0.04, {
        pos: [sx, 1.78, z - 0.25],
        rot: [-0.12, 0, 0],
      }, 0.015);
      body.box(mats.seatFabricMat, 0.24, 0.15, 0.08, {
        pos: [sx, 2.14, z - 0.24],
        rot: [-0.12, 0, 0],
      }, 0.035);
      body.box(mats.interiorTrimMat, 0.3, 0.16, 0.03, {
        pos: [sx, 1.72, z - 0.285],
        rot: [-0.12, 0, 0],
      }, 0.01);
      const aisleSide = sx < 0 ? 1 : -1;
      body.box(mats.interiorTrimMat, 0.05, 0.04, 0.3, {
        pos: [sx + aisleSide * 0.22, 1.68, z],
      }, 0.015);
      for (const lx of [-0.14, 0.14]) {
        body.box(mats.darkSteelMat, 0.045, 0.32, 0.045, { pos: [sx + lx, 1.27, z + 0.1] }, 0.01);
      }
      if (passengerMeshes.length < spec.passengerCapacity) {
        const idx = passengerMeshes.length;
        const shirt = passengerShirtMats[idx % passengerShirtMats.length];
        const torsoBatch = new MeshBatch(scene, `${prefix}-pax-${idx}`);
        torsoBatch.capsule(shirt, 0.155, 0.3, { pos: [0, 0.02, 0], scale: [1.15, 1, 0.78] }, 12);
        for (const armSide of [-1, 1]) {
          torsoBatch.capsule(shirt, 0.048, 0.3, {
            pos: [armSide * 0.19, -0.02, 0.05],
            rot: [0.5, 0, armSide * 0.25],
          }, 8);
          torsoBatch.sphere(skinMats[idx % skinMats.length], 0.07, { pos: [armSide * 0.13, -0.2, 0.2] }, 8);
          torsoBatch.capsule(trouserMat, 0.065, 0.3, {
            pos: [armSide * 0.09, -0.28, 0.17],
            rot: [Math.PI / 2 - 0.15, 0, 0],
          }, 8);
        }
        torsoBatch.torus(idx % 3 === 0 ? mats.tarpMat : shirt, 0.17, 0.055, {
          pos: [0, 0.27, 0.01],
          rot: [0.25, 0, 0],
        });
        const holder = new TransformNode(`${prefix}-pax-holder-${idx}`, scene);
        const torsoParts = torsoBatch.build(holder, allMeshes);
        const torso = torsoParts[0];
        torso.name = `${prefix}-pax-torso-${idx}`;
        for (let i = 1; i < torsoParts.length; i++) torsoParts[i].parent = torso;
        torso.parent = bodyRoot;
        torso.position.set(sx, 1.74, z);
        holder.dispose();
        const headBatch = new MeshBatch(scene, `${prefix}-pax-head-${idx}`);
        headBatch.sphere(skinMats[idx % skinMats.length], 0.19, { pos: [0, 0.42, 0.02], scale: [0.92, 1.08, 0.98] }, 14);
        headBatch.sphere(hairMat, 0.195, {
          pos: [0, 0.465, -0.018],
          scale: [0.95, 0.92, 1.0],
        }, 14);
        if (idx % 4 === 1) {
          headBatch.cyl(mats.tarpMat, 0.07, 0.21, { pos: [0, 0.5, 0.01] }, 14);
        }
        headBatch.build(torso, allMeshes);
        torso.isVisible = false;
        for (const child of torso.getChildMeshes()) child.isVisible = false;
        passengerMeshes.push(torso);
      }
    }
  }

  /* ---------------- Driver cockpit --------------------------------- */
  // Low sub-dash firewall kick-panel only; BusCockpitDetail renders the sculpted
  // low-slung dark-graphite coach dash, outboard transit console & slim A-pillar frame.
  body.box(mats.darkSteelMat, 2.24, 0.36, 0.36, { pos: [0, 1.36, 4.78] }, 0.05);
  body.box(mats.interiorTrimMat, 0.36, 0.38, 0.62, { pos: [0, 1.33, 4.44] }, 0.05);

  const lhdXOffset = -0.66;
  const rhdXOffset = 0.66;
  const driverBaseY = 1.15;
  const driverBaseZ = 4.02;
  const seatGroup = new TransformNode(`${prefix}-driver-seat-grp`, scene);
  seatGroup.parent = bodyRoot;
  createDriverSeatAssembly(scene, prefix, seatGroup, mats, allMeshes);
  const driverCharacter = createSeatedDriverCharacter(scene, prefix, seatGroup, mats, allMeshes);
  const dashClusterPivot = new TransformNode(`${prefix}-dash-cluster-piv`, scene);
  dashClusterPivot.parent = bodyRoot;
  dashClusterPivot.rotation.x = 0.16;
  dashClusterPivot.scaling.set(0.64, 0.64, 1);
  const gauges = createDashboardWithNeedles(scene, prefix, dashClusterPivot, spec, mats, allMeshes);
  const steeringColumnPivot = new TransformNode(`${prefix}-steer-col-piv`, scene);
  steeringColumnPivot.parent = bodyRoot;
  // Flatter touring-coach tilt: negative X pitches wheel face (+Y) BACK toward driver (-Z, +Y)
  steeringColumnPivot.rotation.x = -0.86;
  const steeringWheelPivot = new TransformNode(`${prefix}-steer-wheel-piv`, scene);
  steeringWheelPivot.parent = steeringColumnPivot;
  steeringWheelPivot.position.set(0, 0.05, 0);
  createCoachSteeringWheelAssembly(scene, prefix, steeringColumnPivot, steeringWheelPivot, mats, allMeshes);
  const pedalsPivot = new TransformNode(`${prefix}-pedals-piv`, scene);
  pedalsPivot.parent = bodyRoot;
  const pedalBatch = new MeshBatch(scene, `${prefix}-pedals`);
  for (const px of [-0.14, 0, 0.14]) {
    pedalBatch.strut(mats.darkSteelMat, new Vector3(px, 0.22, 0.06), new Vector3(px, 0.08, 0), 0.025, 6);
    pedalBatch.box(mats.rubberMat, 0.075, 0.15, 0.03, {
      pos: [px, 0.07, -0.01],
      rot: [-0.42, 0, 0],
    }, 0.01);
  }
  pedalBatch.build(pedalsPivot, allMeshes);

  const interiorRoot = new TransformNode(`${prefix}-cab-interior-root`, scene);
  interiorRoot.parent = bodyRoot;
  const busCockpit = buildBusCockpitDetail(scene, prefix, interiorRoot, {
    mats,
    driveHand: initialDriveHand,
    halfWidthM: 1.12,
    driverXAbs: rhdXOffset,
    // Wide-windshield coach A-pillars sit at ±1.19; hide truck-width floating grab handles.
    showGrabHandles: false,
    // Exterior animated pantograph wipers are already mounted on OriginalBusBuilder.
    showPantographWipers: false,
    includeCabFrame: true,
    routeLabel: 'ROUTE 04',
    doorStatusLabel: 'DOOR CLOSED',
    allMeshes,
  });
  const cabCameraAnchor = new TransformNode(`${prefix}-cam-cab`, scene);
  cabCameraAnchor.parent = bodyRoot;
  const cabLookTarget = new TransformNode(`${prefix}-cam-cab-look`, scene);
  cabLookTarget.parent = bodyRoot;
  const driverRig: DriverRigAnchors = {
    lhdXOffset,
    rhdXOffset,
    baseY: driverBaseY,
    baseZ: driverBaseZ,
    // High panoramic touring-coach eye line: ~65–72% clear road & cliff view,
    // full gauge pod visible cleanly above the flatter thin-rim steering wheel arc.
    cabCameraOffset: new Vector3(0, 1.11, -0.18),
    cabLookOffset: new Vector3(0, -0.46, 9.6),
    seatGroup,
    steeringColumnPivot,
    steeringWheelPivot,
    dashClusterPivot,
    pedalsPivot,
    cabCameraAnchor,
    cabLookTarget,
    driverOccluderMeshes: driverCharacter.occluderMeshes,
    driverArmPivots: driverCharacter.armPivots,
    interiorRoot,
  };
  registerExtendedCockpit(driverRig, {
    shifterPivot: busCockpit.gearShifterPivot,
    backlightMats: busCockpit.backlightMats,
    hasCbRadio: true,
    hasGrabHandles: true,
    hasAirBrakeKnobs: true,
  });

  const mirrors: MirrorUnit[] = [
    createMirrorUnit(scene, prefix, 'left', bodyRoot, new Vector3(-1.35, 2.22, 5.10), -0.38, 0.22, 0.44, true, mats, allMeshes),
    createMirrorUnit(scene, prefix, 'right', bodyRoot, new Vector3(1.35, 2.22, 5.10), 0.38, 0.22, 0.44, true, mats, allMeshes),
    createMirrorUnit(scene, prefix, 'interior', bodyRoot, new Vector3(0, 2.7, 4.86), 0, 0.3, 0.08, false, mats, allMeshes),
  ];
  for (const m of mirrors) {
    if (m.id !== 'interior') {
      registerDeformableMesh(m.mesh, `mirror-${m.id}`, 'chassis', deformableParts, 0.65);
    }
  }

  // Plates + fleet lettering + side route board (fictional, original)
  const drawPlate = (text: string) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#e8e6df';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1c2430';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#1c2430';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.52)}px monospace`;
    ctx.fillText(text, w / 2, h * 0.62);
    ctx.font = `bold ${Math.round(h * 0.2)}px monospace`;
    ctx.fillText('KAILASH COACHWORKS', w / 2, h * 0.88);
  };
  const rearPlate = createTextPlate(scene, prefix, 'plate-rear', 0.46, 0.12, drawPlate('DR · 3410'));
  rearPlate.parent = bodyRoot;
  rearPlate.position.set(0, 0.7, -5.13);
  rearPlate.rotation.y = Math.PI;
  allMeshes.push(rearPlate);
  const frontPlate = createTextPlate(scene, prefix, 'plate-front', 0.46, 0.12, drawPlate('DR · 3410'));
  frontPlate.parent = bodyRoot;
  frontPlate.position.set(0, 0.68, 5.14);
  allMeshes.push(frontPlate);
  for (const side of [-1, 1]) {
    const lettering = createTextPlate(scene, prefix, `fleet-lettering-${side}`, 1.7, 0.26, (ctx, w, h) => {
      ctx.fillStyle = '#e6dcc4';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#2a2f38';
      ctx.lineWidth = 5;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = '#2a2f38';
      ctx.textAlign = 'center';
      ctx.font = `bold ${Math.round(h * 0.44)}px sans-serif`;
      ctx.fillText('KAILASH COACHWORKS', w / 2, h * 0.48);
      ctx.font = `bold ${Math.round(h * 0.3)}px sans-serif`;
      ctx.fillText('HIMACHAL SHERPA 420', w / 2, h * 0.84);
    });
    lettering.parent = bodyRoot;
    lettering.position.set(side * 1.27, 1.46, side < 0 ? -0.6 : 0.2);
    lettering.rotation.y = (side * Math.PI) / 2;
    allMeshes.push(lettering);
  }
  const routeBoard = createTextPlate(scene, prefix, 'route-board-side', 0.85, 0.22, (ctx, w, h) => {
    ctx.fillStyle = '#0a0805';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffb02e';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.5)}px monospace`;
    ctx.fillText('KEYLONG', w / 2, h * 0.66);
  }, true);
  routeBoard.parent = bodyRoot;
  routeBoard.position.set(1.26, 2.05, 3.8);
  routeBoard.rotation.y = Math.PI / 2;
  allMeshes.push(routeBoard);

  body.build(bodyRoot, allMeshes, { onMesh: routeBatchMesh });
  const cabGlassMeshes = cabGlass.build(bodyRoot, allMeshes, { receiveShadows: false });
  mud.build(bodyRoot, allMeshes, { receiveShadows: false, trackInAllMeshes: false });

  const wheels: WheelAssembly[] = [];
  for (let a = 0; a < spec.axles.length; a++) {
    wheels.push(createDetailedWheelAssembly(scene, prefix, a, spec.axles[a], 'left', chassisRoot, mats, allMeshes));
    wheels.push(createDetailedWheelAssembly(scene, prefix, a, spec.axles[a], 'right', chassisRoot, mats, allMeshes));
  }

  const makeAnchor = (name: string, pos: Vector3): TransformNode => {
    const node = new TransformNode(name, scene);
    node.parent = bodyRoot;
    node.position.copyFrom(pos);
    return node;
  };
  const cameraAnchors: Record<CameraMode, TransformNode> = {
    chase: makeAnchor(`${prefix}-cam-chase`, new Vector3(0, 4.25, -12.4)),
    cab: cabCameraAnchor,
    hood: makeAnchor(`${prefix}-cam-hood`, new Vector3(0, 1.56, 5.2)),
    // Clean centered front co-driver panoramic view (clears seat backs, stanchions & partition, < 2.0m height)
    passenger: makeAnchor(`${prefix}-cam-passenger`, new Vector3(0.0, 1.96, 3.35)),
    wheel: makeAnchor(`${prefix}-cam-wheel`, new Vector3(2.02, 0.96, spec.axles[0].zOffsetM - 2.45)),
    orbit: makeAnchor(`${prefix}-cam-orbit`, new Vector3(6.2, 3.4, -6.5)),
  };
  const cameraLookTargets: Record<CameraMode, TransformNode> = {
    chase: makeAnchor(`${prefix}-look-chase`, new Vector3(0, 1.8, 7.5)),
    cab: cabLookTarget,
    hood: makeAnchor(`${prefix}-look-hood`, new Vector3(0, 1.20, 20.5)),
    passenger: makeAnchor(`${prefix}-look-passenger`, new Vector3(0.02, 1.72, 12.6)),
    wheel: makeAnchor(`${prefix}-look-wheel`, new Vector3(1.22, 0.56, spec.axles[0].zOffsetM + 9.2)),
    orbit: makeAnchor(`${prefix}-look-orbit`, new Vector3(0, 1.6, 0)),
  };

  const setDriveHand = (hand: DriveHand): void => {
    const x = hand === 'LHD' ? driverRig.lhdXOffset : driverRig.rhdXOffset;
    driverRig.seatGroup.position.set(x, driverRig.baseY, driverRig.baseZ);
    driverRig.steeringColumnPivot.position.set(x, driverRig.baseY + 0.58, driverRig.baseZ + 0.46);
    driverRig.interiorRoot.position.set(0, driverRig.baseY + 0.56, driverRig.baseZ + 0.78);
    driverRig.dashClusterPivot.position.set(x, driverRig.baseY + 0.78, driverRig.baseZ + 0.78);
    driverRig.pedalsPivot.position.set(x, driverRig.baseY + 0.04, driverRig.baseZ + 0.60);
    busCockpit.setDriveHand(hand);
    driverRig.cabCameraAnchor.position.set(
      x + driverRig.cabCameraOffset.x,
      driverRig.baseY + driverRig.cabCameraOffset.y,
      driverRig.baseZ + driverRig.cabCameraOffset.z,
    );
    driverRig.cabLookTarget.position.set(
      x + driverRig.cabLookOffset.x,
      driverRig.baseY + driverRig.cabLookOffset.y,
      driverRig.baseZ + driverRig.cabLookOffset.z,
    );
    partition.position.x = x;
  };
  setDriveHand(initialDriveHand);

  const setCargoLoadRatio = (ratio: number): void => {
    const clamped = Math.max(0, Math.min(1, ratio));
    const visible = clamped <= 0.01 ? 0 : Math.ceil(clamped * roofCrates.length);
    for (let i = 0; i < roofCrates.length; i++) {
      const vis = i < visible;
      roofCrates[i].isVisible = vis;
      for (const child of roofCrates[i].getChildMeshes()) child.isVisible = vis;
    }
  };
  const setPassengerCount = (count: number): void => {
    const clamped = Math.max(0, Math.min(passengerMeshes.length, Math.round(count)));
    for (let i = 0; i < passengerMeshes.length; i++) {
      const torso = passengerMeshes[i];
      const vis = i < clamped;
      torso.isVisible = vis;
      for (const child of torso.getChildMeshes()) child.isVisible = vis;
    }
  };

  return {
    vehicleId: spec.id,
    category: 'bus',
    chassisRoot,
    bodyRoot,
    wheels,
    mirrors,
    lights: {
      headlightEmissiveMeshes,
      headlightSpots,
      tailBrakeMeshes,
      reverseLightMeshes,
      leftSignalMeshes,
      rightSignalMeshes,
      markerLightMeshes,
      headlightMat: mats.headlightMat,
      brakeMat: mats.brakeMat,
      reverseMat: mats.reverseMat,
      leftSignalMat: mats.leftSignalMat,
      rightSignalMat: mats.rightSignalMat,
      markerMat: mats.markerMat,
    },
    gauges,
    driverRig,
    cameraAnchors,
    cameraLookTargets,
    wipers,
    busDoors,
    deformableParts,
    dynamicLoad: {
      cargoCrates: [],
      passengerMeshes,
      roofCrates,
    },
    windshieldOverlay,
    paintTargets: {
      primaryMaterial: mats.primaryMat,
      accentMaterial: mats.accentMat,
      primaryMeshes,
      accentMeshes,
    },
    sharedMaterials: mats,
    allMeshes,
    setDriveHand,
    setCameraMode: (mode) => {
      const hideDriver = mode === 'cab';
      for (const mesh of driverCharacter.occluderMeshes) mesh.isVisible = !hideDriver;
      const interiorView = mode === 'cab' || mode === 'passenger';
      const targetGlassMat = interiorView ? mats.interiorGlassMat : mats.glassMat;
      for (const gm of cabGlassMeshes) gm.material = targetGlassMat;
    },
    setCargoLoadRatio,
    setPassengerCount,
    dispose: () => {
      for (const m of mirrors) {
        m.renderTarget?.dispose();
        m.reflectiveMaterial.dispose();
        m.rttMaterial.dispose();
      }
      for (const s of headlightSpots) s.dispose();
      busCockpit.dispose();
      gauges.dashFaceTexture.dispose();
      gauges.readoutTexture.dispose();
      windshieldOverlay.texture.dispose();
      chassisRoot.dispose(false, true);
    },
  };
}
