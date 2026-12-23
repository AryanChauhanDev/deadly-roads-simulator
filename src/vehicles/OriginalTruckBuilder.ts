import type { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { CameraMode, DriveHand, VehicleSpec } from '../schemas/index.ts';
import { registerExtendedCockpit } from './dashboardInstruments.ts';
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
  createCabInteriorDetail,
  createSeatedDriverCharacter,
  createHeadlightSpotlight,
  createMirrorUnit,
  createProfilePrismMesh,
  createSharedVehicleMaterials,
  createSteeringWheelAssembly,
  createTextPlate,
  createTubeMesh,
  createWindshieldCrackOverlay,
  registerDeformableMesh,
} from './VehicleBuilderShared.ts';
import type {
  DeformablePart,
  DriverRigAnchors,
  MirrorUnit,
  VehicleMeshBundle,
  WheelAssembly,
  WiperUnit,
} from './VehicleMeshTypes.ts';

/**
 * Garuda K-650 expedition truck — original procedural model (Milestone 2).
 *
 * Static detail merges per material through MeshBatch (~12 body draw calls);
 * deformable panels, wheels, wipers, mirrors and cargo keep individual
 * meshes/pivots so animation, RTT mirrors and vertex deformation hooks are
 * unchanged. Proportions, wheel positions/radii and camera anchors match the
 * Milestone 1 bundle exactly.
 */
export function buildGarudaTruckBundle(
  scene: Scene,
  spec: VehicleSpec,
  initialDriveHand: DriveHand = spec.defaultDriveHand,
  primaryHex: string = spec.primaryColor,
  accentHex: string = spec.accentColor,
): VehicleMeshBundle {
  const prefix = `truck-${spec.id}`;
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

  let deformableCounter = 0;
  const addDeformable = (
    mesh: Mesh,
    id: string,
    component: DeformablePart['associatedComponent'],
    material: Material,
    pos: readonly [number, number, number],
    sensitivity: number,
    rot?: readonly [number, number, number],
  ): Mesh => {
    mesh.parent = bodyRoot;
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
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
    createBeveledBoxMesh(`${prefix}-panel-${deformableCounter++}`, scene, w, h, d, bevel);

  /* ---------------- Chassis frame, axles, driveline ---------------- */
  for (const side of [-1, 1]) {
    addDeformable(
      beveled(0.12, 0.26, 7.7, 0.02),
      `rail-${side}`,
      'chassis',
      mats.chassisSteelMat,
      [side * 0.44, 0.72, 0.02],
      0.12,
    );
    // C-channel flanges + rivet rows
    for (const fy of [0.6, 0.84]) {
      body.box(mats.chassisSteelMat, 0.17, 0.035, 7.7, { pos: [side * 0.44, fy, 0.02] }, 0.01);
    }
    for (let r = 0; r < 12; r++) {
      body.cyl(mats.darkSteelMat, 0.03, 0.032, {
        pos: [side * 0.51, 0.72, -3.4 + r * 0.62],
        rot: [0, 0, Math.PI / 2],
      }, 8);
    }
  }
  for (const cz of [-3.65, -2.55, -1.25, 0.0, 1.35, 2.55, 3.72]) {
    body.box(mats.chassisSteelMat, 0.92, 0.16, 0.14, { pos: [0, 0.71, cz] }, 0.02);
  }
  // Axle housings, differentials, driveshafts, leaf springs per axle
  for (const axle of spec.axles) {
    const hubY = axle.wheelRadiusM;
    body.cyl(mats.chassisSteelMat, axle.trackWidthM - 0.3, 0.15, {
      pos: [0, hubY, axle.zOffsetM],
      rot: [0, 0, Math.PI / 2],
    }, 12);
    if (axle.driven) {
      body.sphere(mats.darkSteelMat, 0.42, {
        pos: [0, hubY, axle.zOffsetM],
        scale: [0.85, 1, 1.1],
      }, 16);
      body.cyl(mats.darkSteelMat, 0.34, 0.13, {
        pos: [0, hubY + 0.05, axle.zOffsetM + 0.28],
        rot: [Math.PI / 2 - 0.18, 0, 0],
      }, 10);
    }
    for (const side of [-1, 1]) {
      addLeafSpring(body, mats, side * 0.52, hubY + 0.16, axle.zOffsetM, 1.25);
      body.box(mats.chassisSteelMat, 0.1, 0.22, 0.12, {
        pos: [side * 0.52, hubY + 0.34, axle.zOffsetM - 0.62],
      }, 0.015);
      body.box(mats.chassisSteelMat, 0.1, 0.22, 0.12, {
        pos: [side * 0.52, hubY + 0.34, axle.zOffsetM + 0.62],
      }, 0.015);
    }
  }
  // Propshafts: transfer case -> rear diffs, front shaft, gearbox, engine sump
  body.box(mats.darkSteelMat, 0.52, 0.44, 0.7, { pos: [0, 0.72, 0.55] }, 0.06);
  body.box(mats.darkSteelMat, 0.62, 0.55, 1.15, { pos: [0, 0.82, 2.7] }, 0.08);
  body.box(mats.chassisSteelMat, 0.5, 0.2, 0.8, { pos: [0, 0.5, 2.75] }, 0.04);
  body.strut(mats.darkSteelMat, new Vector3(0, 0.68, 0.3), new Vector3(0, 0.62, -0.95), 0.09, 10);
  body.strut(mats.darkSteelMat, new Vector3(0, 0.62, -1.5), new Vector3(0, 0.62, -2.28), 0.09, 10);
  for (const jz of [0.28, -0.92, -1.52, -2.26]) {
    body.sphere(mats.chromeMat, 0.13, { pos: [0, 0.64, jz] }, 10);
  }
  // Fuel tanks with straps/caps, air reservoirs, battery + toolbox, steps
  for (const side of [-1, 1]) {
    body.capsule(mats.creamMat, 0.25, 0.85, {
      pos: [side * 0.9, 0.74, 0.32],
      rot: [Math.PI / 2, 0, 0],
    }, 16);
    for (const tz of [-0.05, 0.32, 0.69]) {
      body.torus(mats.panelGapMat, 0.51, 0.035, {
        pos: [side * 0.9, 0.74, tz],
        rot: [Math.PI / 2, 0, 0],
      });
    }
    body.cyl(mats.darkSteelMat, 0.07, 0.11, { pos: [side * 0.9, 1.0, 0.62] }, 10);
    body.box(mats.darkSteelMat, 0.34, 0.42, 0.62, { pos: [side * 0.92, 0.72, -0.62] }, 0.03);
    body.box(mats.chromeMat, 0.36, 0.04, 0.1, { pos: [side * 0.92, 0.86, -0.62] }, 0.01);
    // Two-level cab steps with grip strips
    for (const [sy, sx] of [[0.52, 1.12], [0.82, 1.06]] as const) {
      body.box(mats.darkSteelMat, 0.3, 0.045, 0.58, { pos: [side * sx, sy, 1.62] }, 0.012);
      for (let g = 0; g < 4; g++) {
        body.box(mats.chromeMat, 0.28, 0.012, 0.03, {
          pos: [side * sx, sy + 0.028, 1.42 + g * 0.13],
        }, 0.004);
      }
    }
    body.strut(
      mats.darkSteelMat,
      new Vector3(side * 1.0, 0.5, 1.38),
      new Vector3(side * 1.0, 0.84, 1.38),
      0.035,
      8,
    );
  }
  body.capsule(mats.darkSteelMat, 0.14, 0.62, {
    pos: [0, 0.6, -0.35],
    rot: [0, 0, Math.PI / 2],
  }, 12);
  body.capsule(mats.darkSteelMat, 0.12, 0.55, {
    pos: [0, 0.58, 1.05],
    rot: [0, 0, Math.PI / 2],
  }, 12);
  // Muffler + exhaust routing toward the stacks
  body.capsule(mats.heatShieldMat, 0.17, 0.8, {
    pos: [0.55, 0.58, -0.15],
    rot: [Math.PI / 2, 0, 0],
  }, 14);
  body.strut(mats.darkSteelMat, new Vector3(0.3, 0.66, 2.5), new Vector3(0.55, 0.58, 0.45), 0.1, 10);
  body.strut(mats.darkSteelMat, new Vector3(0.55, 0.58, -0.7), new Vector3(0.9, 0.85, 0.72), 0.1, 10);
  // Spare wheel slung under the rear bed
  body.torus(mats.tyreMat, 0.92, 0.3, { pos: [0, 0.52, -3.35] });
  body.disc(mats.alloyRimMat, 0.3, { pos: [0, 0.4, -3.35], rot: [Math.PI / 2, 0, 0] }, 20);
  body.strut(mats.darkSteelMat, new Vector3(-0.5, 0.72, -3.35), new Vector3(0.5, 0.72, -3.35), 0.05, 8);

  /* ---------------- Front clip: bumper, bullbar, grille, hood ------ */
  addDeformable(beveled(2.38, 0.36, 0.24, 0.07), 'front-bumper', 'chassis', mats.accentMat, [0, 0.82, 3.86], 0.45);
  body.box(mats.panelGapMat, 2.2, 0.05, 0.2, { pos: [0, 1.02, 3.86] }, 0.015);
  body.box(mats.darkSteelMat, 1.45, 0.07, 0.55, { pos: [0, 0.6, 3.66], rot: [-0.36, 0, 0] }, 0.02);
  for (const side of [-1, 1]) {
    // Fog lamps + tow hooks in the bumper
    body.cyl(mats.panelGapMat, 0.07, 0.17, {
      pos: [side * 0.82, 0.82, 3.97],
      rot: [Math.PI / 2, 0, 0],
    }, 14);
    body.disc(mats.headlightMat, 0.068, { pos: [side * 0.82, 0.82, 4.01] }, 14);
    body.torus(mats.darkSteelMat, 0.13, 0.032, {
      pos: [side * 0.42, 0.66, 3.96],
      rot: [Math.PI / 2, 0, 0],
    });
  }
  // Winch between bullbar uprights
  body.box(mats.darkSteelMat, 0.62, 0.24, 0.2, { pos: [0, 1.06, 3.94] }, 0.04);
  body.cyl(mats.chromeMat, 0.4, 0.11, {
    pos: [0, 1.06, 4.03],
    rot: [0, 0, Math.PI / 2],
  }, 12);
  // Bullbar: bent top tube stays deformable; mid bar + uprights merge
  // Vertices are relative to the part center so deformation tilt pivots
  // around the part, not the body origin.
  const bullbarTop = createTubeMesh(
    `${prefix}-bullbar-top`,
    scene,
    [
      new Vector3(-1.06, -0.32, -0.04),
      new Vector3(-1.08, 0.18, 0.02),
      new Vector3(-0.72, 0.32, 0.06),
      new Vector3(0.72, 0.32, 0.06),
      new Vector3(1.08, 0.18, 0.02),
      new Vector3(1.06, -0.32, -0.04),
    ],
    0.042,
    10,
  );
  addDeformable(bullbarTop, 'bullbar-top', 'chassis', mats.darkSteelMat, [0, 1.2, 3.98], 0.55);
  body.tube(mats.darkSteelMat, [
    new Vector3(-1.07, 1.14, 4.01),
    new Vector3(0, 1.18, 4.05),
    new Vector3(1.07, 1.14, 4.01),
  ], 0.034, undefined, 10);
  for (const bx of [-0.44, 0.44]) {
    body.strut(mats.darkSteelMat, new Vector3(bx, 0.92, 3.96), new Vector3(bx, 1.5, 4.03), 0.055, 10);
  }

  // Tapered hood from a side profile, with crown panel, ridge and louvers
  const hoodProfile: Array<readonly [number, number]> = [
    [0.7, -0.41],
    [0.74, 0.01],
    [0.52, 0.29],
    [-0.5, 0.39],
    [-0.7, 0.33],
    [-0.7, -0.41],
  ];
  addDeformable(
    createProfilePrismMesh(`${prefix}-hood`, scene, hoodProfile, 1.68),
    'hood',
    'engine',
    mats.primaryMat,
    [0, 1.45, 3.1],
    0.4,
  );
  body.box(mats.primaryMat, 1.3, 0.07, 1.28, { pos: [0, 1.88, 3.08], rot: [0.04, 0, 0] }, 0.03);
  body.box(mats.accentMat, 0.14, 0.045, 1.15, { pos: [0, 1.935, 3.1], rot: [0.04, 0, 0] }, 0.018);
  // Twin front corner bumper width-guide poles with amber marker tips
  for (const side of [-1, 1]) {
    body.strut(
      mats.chromeMat,
      new Vector3(side * 1.11, 0.96, 3.94),
      new Vector3(side * 1.13, 1.84, 3.98),
      0.013,
      8,
    );
    body.sphere(mats.markerMat, 0.052, { pos: [side * 1.13, 1.86, 3.98] }, 10);
  }
  for (const side of [-1, 1]) {
    // Hood side panel seam + cooling louvers + latch
    body.box(mats.panelGapMat, 0.02, 0.025, 1.3, { pos: [side * 0.85, 1.68, 3.08] }, 0.006);
    for (let l = 0; l < 5; l++) {
      body.box(mats.panelGapMat, 0.025, 0.035, 0.52, {
        pos: [side * 0.85, 1.22 + l * 0.085, 3.32],
        rot: [0.25, 0, 0],
      }, 0.008);
    }
    body.box(mats.chromeMat, 0.04, 0.09, 0.05, { pos: [side * 0.86, 1.5, 2.52] }, 0.012);
    // Cream two-tone sweep along hood/fender line
    body.box(mats.creamMat, 0.025, 0.09, 1.5, { pos: [side * 0.86, 1.02, 3.05] }, 0.01);
  }
  // Grille surround (deformable) + perforated mesh + chrome slats + badge
  addDeformable(beveled(1.58, 0.8, 0.12, 0.06), 'grille', 'engine', mats.accentMat, [0, 1.38, 3.8], 0.45);
  body.box(mats.grilleMat, 1.36, 0.6, 0.05, { pos: [0, 1.38, 3.865] }, 0.02);
  for (let s = 0; s < 5; s++) {
    body.box(mats.chromeMat, 1.36, 0.035, 0.03, { pos: [0, 1.15 + s * 0.115, 3.9] }, 0.01);
  }
  for (const vx of [-0.45, 0, 0.45]) {
    body.box(mats.chromeMat, 0.04, 0.6, 0.03, { pos: [vx, 1.38, 3.9] }, 0.01);
  }
  body.cyl(mats.creamMat, 0.04, 0.17, { pos: [0, 1.68, 3.9], rot: [Math.PI / 2, 0, 0] }, 18);
  body.cyl(mats.accentMat, 0.045, 0.11, { pos: [0, 1.68, 3.905], rot: [Math.PI / 2, 0, 0] }, 18);

  // Front fenders: profile with a real arch cutout over the steer wheels
  const frontAxle = spec.axles[0];
  for (const side of [-1, 1]) {
    const archR = 0.69;
    const fenderCenterZ = 2.68;
    const fenderCenterY = 1.15;
    const profile: Array<readonly [number, number]> = [
      [3.48, 0.92],
      [3.48, 1.34],
      [3.24, 1.52],
      [2.55, 1.57],
      [1.96, 1.5],
      [1.9, 0.92],
    ];
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI - 0.62 - (i / 8) * (Math.PI - 1.24);
      profile.push([
        frontAxle.zOffsetM + Math.cos(a) * archR,
        frontAxle.wheelRadiusM + Math.sin(a) * archR,
      ]);
    }
    const localProfile = profile.map(
      ([z, y]) => [z - fenderCenterZ, y - fenderCenterY] as const,
    );
    addDeformable(
      createProfilePrismMesh(`${prefix}-front-fender-${side}`, scene, localProfile, 0.36),
      `fender-${side}`,
      side < 0 ? 'wheel_fl' : 'wheel_fr',
      mats.accentMat,
      [side * 1.02, fenderCenterY, fenderCenterZ],
      0.42,
    );
    addWheelArchTrim(body, mats.panelGapMat, side * 1.21, frontAxle.wheelRadiusM, frontAxle.zOffsetM, archR, 0.05);
    addWheelWellDetail(body, mats, side, side * 1.2, frontAxle.wheelRadiusM, frontAxle.zOffsetM, frontAxle.wheelRadiusM, mud);
    body.box(mats.creamMat, 0.03, 0.07, 1.44, { pos: [side * 1.21, 1.44, 2.7] }, 0.01);
    // Headlight unit in the fender face + spot (hook positions preserved-ish)
    addHeadlightUnit(body, mats, side * 0.95, 1.26, 3.82, side, side < 0 ? mats.leftSignalMat : mats.rightSignalMat);
    headlightSpots.push(
      createHeadlightSpotlight(scene, `${prefix}-hl-spot-${side}`, bodyRoot, new Vector3(side * 0.95, 1.26, 3.94)),
    );
  }

  /* ---------------- Cab shell -------------------------------------- */
  body.box(mats.interiorTrimMat, 2.24, 0.14, 1.54, { pos: [0, 1.05, 1.62] }, 0.03);
  body.box(mats.panelGapMat, 1.9, 0.03, 1.3, { pos: [0, 1.13, 1.62] }, 0.01);
  addDeformable(beveled(2.22, 1.74, 0.13, 0.05), 'cab-back', 'chassis', mats.primaryMat, [0, 1.98, 0.92], 0.25);
  body.box(mats.glassMat, 1.5, 0.52, 0.04, { pos: [0, 2.34, 0.9] }, 0.015);
  for (const rx of [-0.7, 0, 0.7]) {
    body.box(mats.accentMat, 0.09, 0.9, 0.04, { pos: [rx, 1.45, 0.85] }, 0.015);
  }
  body.box(mats.primaryMat, 2.22, 0.74, 0.15, { pos: [0, 1.44, 2.32] }, 0.05);
  body.box(mats.accentMat, 2.24, 0.16, 0.17, { pos: [0, 1.12, 2.32] }, 0.04);
  addDeformable(beveled(2.26, 0.15, 1.58, 0.06), 'cab-roof', 'chassis', mats.primaryMat, [0, 2.86, 1.6], 0.3);
  body.box(mats.creamMat, 2.18, 0.07, 1.46, { pos: [0, 2.95, 1.6] }, 0.035);
  body.box(mats.headlinerMat, 2.05, 0.04, 1.38, { pos: [0, 2.77, 1.6] }, 0.015);
  body.box(mats.headlightMat, 0.3, 0.03, 0.14, { pos: [0, 2.74, 1.6] }, 0.01);
  // Sun visor with marker lamps, roof horns, beacon, antenna, hatch
  body.box(mats.accentMat, 2.22, 0.09, 0.4, { pos: [0, 2.79, 2.46], rot: [0.2, 0, 0] }, 0.03);
  for (const mx of [-0.8, -0.4, 0, 0.4, 0.8]) {
    body.box(mats.markerMat, 0.11, 0.05, 0.05, { pos: [mx, 2.83, 2.62], rot: [0.2, 0, 0] }, 0.015);
  }
  for (const side of [-1, 1]) {
    body.cyl(mats.chromeMat, 0.42, 0.055, {
      pos: [side * 0.62, 3.04, 1.95],
      rot: [Math.PI / 2, 0, 0],
    }, 10, 0.13);
    body.cyl(mats.darkSteelMat, 0.08, 0.09, { pos: [side * 0.62, 2.99, 1.95] }, 10);
  }
  body.cyl(mats.markerMat, 0.09, 0.11, { pos: [0, 3.03, 1.25] }, 12, 0.08);
  body.box(mats.accentMat, 0.62, 0.05, 0.62, { pos: [0, 2.99, 1.55] }, 0.02);
  body.strut(mats.panelGapMat, new Vector3(-1.08, 2.6, 2.3), new Vector3(-1.14, 3.35, 2.22), 0.014, 6);

  for (const side of [-1, 1]) {
    // Slim single A-pillar + B-pillar + door header for wide panoramic view
    body.box(mats.primaryMat, 0.068, 1.08, 0.082, {
      pos: [side * 1.055, 2.32, 2.29],
      rot: [-0.14, 0, 0],
    }, 0.022);
    body.box(mats.primaryMat, 0.09, 1.74, 0.14, { pos: [side * 1.06, 1.98, 1.0] }, 0.03);
    body.box(mats.primaryMat, 0.1, 0.1, 1.24, { pos: [side * 1.07, 2.72, 1.66] }, 0.03);
    // Door lower (deformable) + two-tone band + cream stripe
    addDeformable(
      beveled(0.1, 0.94, 1.2, 0.04),
      `door-${side}`,
      'chassis',
      mats.primaryMat,
      [side * 1.07, 1.54, 1.66],
      0.35,
    );
    body.box(mats.accentMat, 0.04, 0.3, 1.16, { pos: [side * 1.13, 1.26, 1.66] }, 0.015);
    body.box(mats.creamMat, 0.04, 0.09, 1.16, { pos: [side * 1.13, 1.95, 1.66] }, 0.012);
    // Door seam outline, handle, hinges, lock, side indicator
    const seamX = side * 1.125;
    body.box(mats.panelGapMat, 0.015, 1.62, 0.022, { pos: [seamX, 1.92, 2.27] }, 0.005);
    body.box(mats.panelGapMat, 0.015, 1.62, 0.022, { pos: [seamX, 1.92, 1.05] }, 0.005);
    body.box(mats.panelGapMat, 0.015, 0.022, 1.24, { pos: [seamX, 1.08, 1.66] }, 0.005);
    body.box(mats.chromeMat, 0.045, 0.05, 0.2, { pos: [side * 1.14, 1.74, 1.22] }, 0.015);
    body.cyl(mats.chromeMat, 0.03, 0.035, {
      pos: [side * 1.13, 1.66, 1.18],
      rot: [0, 0, Math.PI / 2],
    }, 8);
    for (const hy of [1.3, 1.85]) {
      body.box(mats.darkSteelMat, 0.05, 0.09, 0.06, { pos: [side * 1.12, hy, 2.28] }, 0.012);
    }
    body.box(side < 0 ? mats.leftSignalMat : mats.rightSignalMat, 0.03, 0.06, 0.14, {
      pos: [side * 1.14, 1.52, 2.3],
    }, 0.01);
    // Door glass with rubber seal + slim forward vent split
    cabGlass.box(mats.glassMat, 0.024, 0.68, 1.12, { pos: [side * 1.075, 2.34, 1.64] }, 0.008);
    body.box(mats.panelGapMat, 0.022, 0.66, 0.02, { pos: [side * 1.08, 2.34, 2.15] }, 0.006);
    // Interior door card, armrest, grab handle
    body.box(mats.interiorTrimMat, 0.04, 0.8, 1.1, { pos: [side * 0.99, 1.52, 1.66] }, 0.02);
    body.box(mats.seatFabricMat, 0.07, 0.06, 0.5, { pos: [side * 0.95, 1.62, 1.6] }, 0.02);
    body.tube(mats.darkSteelMat, [
      new Vector3(side * 1.0, 2.5, 2.24),
      new Vector3(side * 0.93, 2.28, 2.26),
      new Vector3(side * 0.99, 2.02, 2.24),
    ], 0.022, undefined, 8);
    // Mud thrown up the door bottom / cab rear corner
    mud.plane(mats.mudMat, 1.25, 0.85, {
      pos: [side * 1.16, 1.32, 1.7],
      rot: [0, (side * Math.PI) / 2, 0],
    });
  }
  // Single-piece panoramic expedition windshield (swaps to interiorGlassMat in cab)
  cabGlass.box(mats.glassMat, 2.02, 0.96, 0.024, { pos: [0, 2.32, 2.29], rot: [-0.14, 0, 0] }, 0.01);
  const windshieldOverlay = createWindshieldCrackOverlay(
    scene,
    prefix,
    bodyRoot,
    1.94,
    0.88,
    new Vector3(0, 2.31, 2.31),
    -0.14,
    allMeshes,
  );
  const wipers: WiperUnit[] = [];
  for (const wx of [-0.46, 0.34]) {
    const wiperPivot = new TransformNode(`${prefix}-wiper-piv-${wx}`, scene);
    wiperPivot.parent = bodyRoot;
    wiperPivot.position.set(wx, 1.86, 2.36);
    wiperPivot.rotation.x = -0.14;
    const armBatch = new MeshBatch(scene, `${prefix}-wiper-${wx}`);
    armBatch.strut(mats.darkSteelMat, new Vector3(0, 0, 0), new Vector3(0, 0.34, 0.012), 0.02, 6);
    armBatch.cyl(mats.panelGapMat, 0.035, 0.055, { pos: [0, 0, 0], rot: [Math.PI / 2, 0, 0] }, 10);
    armBatch.build(wiperPivot, allMeshes);
    const blade = CreateBox(`${prefix}-wiper-blade-${wx}`, { width: 0.028, height: 0.64, depth: 0.022 }, scene);
    blade.parent = wiperPivot;
    blade.position.set(0, 0.32, 0.016);
    blade.material = mats.rubberMat;
    blade.isPickable = false;
    allMeshes.push(blade);
    const restAngleRad = -1.32;
    wiperPivot.rotation.z = restAngleRad;
    wipers.push({ pivot: wiperPivot, bladeMesh: blade, restAngleRad, sweepAngleRad: 1.38 });
  }

  /* ---------------- Snorkel + exhaust stacks ----------------------- */
  // Relocated to rear-cab corner (z = 0.96) so RHD driver's mirror & cliff edge stay 100% clear.
  const snorkelPipe = CreateCylinder(`${prefix}-snorkel-pipe`, { height: 1.85, diameter: 0.14, tessellation: 12 }, scene);
  addDeformable(snorkelPipe, 'snorkel', 'engine', mats.darkSteelMat, [1.15, 2.15, 0.96], 0.45);
  body.capsule(mats.darkSteelMat, 0.13, 0.14, { pos: [1.15, 3.14, 0.96] }, 12);
  body.disc(mats.grilleMat, 0.1, { pos: [1.15, 3.14, 1.09] }, 14);
  body.torus(mats.chromeMat, 0.15, 0.025, { pos: [1.15, 2.62, 0.96] });
  body.strut(mats.darkSteelMat, new Vector3(1.15, 1.3, 0.96), new Vector3(0.92, 1.2, 1.25), 0.11, 10);
  for (const side of [-1, 1]) {
    const stack = CreateCylinder(`${prefix}-exhaust-${side}`, { height: 2.25, diameter: 0.115, tessellation: 12 }, scene);
    addDeformable(stack, `exhaust-${side}`, 'engine', mats.chromeMat, [side * 0.98, 2.14, 0.76], 0.38);
    // Perforated heat shield + clamp rings + rain cap + support struts
    body.cyl(mats.heatShieldMat, 1.2, 0.165, { pos: [side * 0.98, 1.78, 0.76] }, 16);
    for (const cy of [1.24, 1.78, 2.32]) {
      body.torus(mats.darkSteelMat, 0.17, 0.022, { pos: [side * 0.98, cy, 0.76] });
    }
    body.cyl(mats.darkSteelMat, 0.16, 0.13, {
      pos: [side * 0.98, 3.3, 0.72],
      rot: [0.5, 0, 0],
    }, 12);
    body.strut(mats.darkSteelMat, new Vector3(side * 0.98, 2.5, 0.76), new Vector3(side * 1.1, 2.5, 0.95), 0.03, 8);
    body.strut(mats.darkSteelMat, new Vector3(side * 0.98, 1.15, 0.76), new Vector3(side * 0.6, 0.8, 0.6), 0.09, 10);
  }

  /* ---------------- Cargo bed -------------------------------------- */
  // Mount the flatbed deck cleanly above the rear tandem dual tyres
  // (wheelRadiusM = 0.56 -> static tyre top = 1.12 m) on longitudinal steel
  // subframe risers so tyres never poke through the ribbed cargo floor.
  const bedLift = 0.26;
  for (const side of [-1, 1]) {
    body.box(mats.darkSteelMat, 0.14, 0.26, 4.3, { pos: [side * 0.54, 1.01, -1.59] }, 0.015);
  }
  addDeformable(beveled(2.38, 0.15, 4.42, 0.03), 'bed-floor', 'chassis', mats.accentMat, [0, 0.94 + bedLift, -1.59], 0.25);
  for (let p = 0; p < 7; p++) {
    body.box(mats.darkSteelMat, 0.3, 0.025, 4.36, { pos: [-0.99 + p * 0.33, 1.025 + bedLift, -1.59] }, 0.008);
  }
  // Headboard: posts, top rail, protective mesh window
  for (const side of [-1, 1]) {
    body.box(mats.accentMat, 0.09, 1.25, 0.09, { pos: [side * 1.14, 1.63 + bedLift, 0.57] }, 0.02);
  }
  body.box(mats.accentMat, 2.38, 0.1, 0.09, { pos: [0, 2.24 + bedLift, 0.57] }, 0.025);
  body.box(mats.accentMat, 2.38, 0.55, 0.08, { pos: [0, 1.3 + bedLift, 0.57] }, 0.03);
  body.box(mats.grilleMat, 2.14, 0.56, 0.035, { pos: [0, 1.88 + bedLift, 0.57] }, 0.012);
  for (const side of [-1, 1]) {
    addDeformable(
      beveled(0.08, 0.72, 4.4, 0.03),
      `bed-side-${side}`,
      'chassis',
      mats.primaryMat,
      [side * 1.16, 1.35 + bedLift, -1.59],
      0.38,
    );
    // Horizontal pressed ribs, top rail tube, stake posts, latches
    for (const ry of [1.15, 1.36, 1.56]) {
      body.box(mats.accentMat, 0.045, 0.065, 4.38, { pos: [side * 1.21, ry + bedLift, -1.59] }, 0.015);
    }
    body.box(mats.creamMat, 0.04, 0.075, 4.38, { pos: [side * 1.21, 1.66 + bedLift, -1.59] }, 0.012);
    body.cyl(mats.darkSteelMat, 4.42, 0.055, {
      pos: [side * 1.17, 1.74 + bedLift, -1.59],
      rot: [Math.PI / 2, 0, 0],
    }, 10);
    for (let r = 0; r < 5; r++) {
      body.box(mats.darkSteelMat, 0.1, 0.8, 0.1, {
        pos: [side * 1.19, 1.37 + bedLift, -3.55 + r * 0.98],
      }, 0.02);
      body.box(mats.chromeMat, 0.05, 0.12, 0.05, {
        pos: [side * 1.24, 1.62 + bedLift, -3.55 + r * 0.98],
      }, 0.012);
    }
    // Lower side guard + tandem wheel arches + mud
    body.strut(mats.darkSteelMat, new Vector3(side * 1.18, 0.72, 0.45), new Vector3(side * 1.18, 0.72, -0.55), 0.05, 8);
    body.strut(mats.darkSteelMat, new Vector3(side * 1.18, 0.72, -3.25), new Vector3(side * 1.18, 0.72, -3.78), 0.05, 8);
    for (const axle of spec.axles.slice(1)) {
      addWheelArchTrim(body, mats.panelGapMat, side * 1.21, axle.wheelRadiusM, axle.zOffsetM, 0.68, 0.05);
      addWheelWellDetail(body, mats, side, side * 1.2, axle.wheelRadiusM, axle.zOffsetM, axle.wheelRadiusM, mud);
    }
    // Mudflap with cream stripe behind the tandem
    body.box(mats.rubberMat, 0.46, 0.52, 0.035, { pos: [side * 1.02, 0.52, -3.68] }, 0.015);
    body.box(mats.creamMat, 0.46, 0.09, 0.04, { pos: [side * 1.02, 0.36, -3.685] }, 0.01);
    mud.plane(mats.mudMat, 0.5, 0.55, { pos: [side * 1.02, 0.52, -3.71], rot: [0, Math.PI, 0] });
  }
  addDeformable(beveled(2.3, 0.72, 0.09, 0.03), 'tailgate', 'chassis', mats.primaryMat, [0, 1.35 + bedLift, -3.78], 0.42);
  for (const ry of [1.15, 1.36, 1.56]) {
    body.box(mats.accentMat, 2.26, 0.065, 0.045, { pos: [0, ry + bedLift, -3.84] }, 0.015);
  }
  body.box(mats.creamMat, 2.26, 0.075, 0.045, { pos: [0, 1.66 + bedLift, -3.84] }, 0.012);
  for (const side of [-1, 1]) {
    body.strut(
      mats.chromeMat,
      new Vector3(side * 1.14, 1.56 + bedLift, -3.6),
      new Vector3(side * 1.05, 1.31 + bedLift, -3.84),
      0.022,
      6,
    );
    body.box(mats.darkSteelMat, 0.14, 0.1, 0.06, { pos: [side * 0.95, 1.0 + bedLift, -3.84] }, 0.015);
    addTailLightCluster(body, mats, side * 0.86, 0.84, -3.86, side < 0 ? mats.leftSignalMat : mats.rightSignalMat);
  }
  body.box(mats.darkSteelMat, 2.3, 0.14, 0.1, { pos: [0, 0.62, -3.9] }, 0.03);
  mud.plane(mats.mudMat, 2.2, 0.9, { pos: [0, 1.15 + bedLift * 0.7, -3.875], rot: [0, Math.PI, 0] });

  // Cargo: mixed crates / tarped loads / barrel pallets (toggleable)
  const cargoCrates: Mesh[] = [];
  const cratePositions = [
    new Vector3(-0.54, 1.5 + bedLift, -0.2),
    new Vector3(0.54, 1.5 + bedLift, -0.2),
    new Vector3(-0.54, 1.5 + bedLift, -1.55),
    new Vector3(0.54, 1.5 + bedLift, -1.55),
    new Vector3(-0.54, 1.5 + bedLift, -2.9),
    new Vector3(0.54, 1.5 + bedLift, -2.9),
  ];
  const crateVariants = ['crate', 'tarp', 'barrels', 'crate', 'tarp', 'crate'] as const;
  for (let c = 0; c < cratePositions.length; c++) {
    const crate = createCargoCrate(scene, prefix, `${c}`, 0.94, 0.92, 1.16, crateVariants[c], mats, allMeshes);
    crate.parent = bodyRoot;
    crate.position.copyFrom(cratePositions[c]);
    crate.isVisible = false;
    for (const child of crate.getChildMeshes()) child.isVisible = false;
    cargoCrates.push(crate);
  }

  /* ---------------- Cab interior ----------------------------------- */
  body.box(mats.interiorTrimMat, 2.1, 0.26, 0.46, { pos: [0, 1.58, 2.08] }, 0.06);
  body.box(mats.panelGapMat, 2.12, 0.06, 0.5, { pos: [0, 1.72, 2.06] }, 0.02);
  body.box(mats.interiorTrimMat, 0.7, 0.34, 0.06, { pos: [-0.55, 1.42, 2.24] }, 0.02);
  body.box(mats.chromeMat, 0.18, 0.03, 0.03, { pos: [-0.55, 1.52, 2.2] }, 0.01);
  body.box(mats.interiorTrimMat, 0.38, 0.5, 0.98, { pos: [0, 1.34, 1.8] }, 0.06);
  body.box(mats.seatFabricMat, 0.34, 0.07, 0.55, { pos: [0, 1.62, 1.62] }, 0.03);
  // Gear lever with boot + knob, handbrake, diff-lock levers
  body.capsule(mats.rubberMat, 0.075, 0.1, { pos: [0, 1.52, 1.86] }, 10);
  body.strut(mats.chromeMat, new Vector3(0, 1.56, 1.86), new Vector3(0.03, 1.92, 1.78), 0.03, 8);
  body.sphere(mats.panelGapMat, 0.075, { pos: [0.03, 1.94, 1.77] }, 12);
  body.strut(mats.darkSteelMat, new Vector3(0.24, 1.45, 1.55), new Vector3(0.26, 1.68, 1.42), 0.035, 8);
  for (let lv = 0; lv < 2; lv++) {
    body.strut(
      mats.darkSteelMat,
      new Vector3(-0.18 + lv * 0.12, 1.5, 1.62),
      new Vector3(-0.2 + lv * 0.12, 1.74, 1.56),
      0.024,
      8,
    );
    body.sphere(mats.markerMat, 0.045, { pos: [-0.2 + lv * 0.12, 1.76, 1.55] }, 10);
  }
  // Interior sun visors + rear cab storage shelf
  for (const side of [-1, 1]) {
    body.box(mats.headlinerMat, 0.72, 0.025, 0.16, {
      pos: [side * 0.55, 2.74, 2.2],
      rot: [0.32, 0, 0],
    }, 0.012);
  }
  body.box(mats.interiorTrimMat, 1.9, 0.05, 0.34, { pos: [0, 2.62, 1.08] }, 0.015);
  body.box(mats.tarpMat, 0.55, 0.22, 0.28, { pos: [-0.5, 2.76, 1.08] }, 0.06);
  body.box(mats.crateWoodMat, 0.42, 0.2, 0.26, { pos: [0.45, 2.75, 1.08] }, 0.03);

  const lhdXOffset = -0.56;
  const rhdXOffset = 0.56;
  const driverBaseY = 1.15;
  const driverBaseZ = 1.56;
  const seatGroup = new TransformNode(`${prefix}-driver-seat-grp`, scene);
  seatGroup.parent = bodyRoot;
  createDriverSeatAssembly(scene, prefix, seatGroup, mats, allMeshes);
  const driverCharacter = createSeatedDriverCharacter(scene, prefix, seatGroup, mats, allMeshes);
  const coSeatGroup = new TransformNode(`${prefix}-codriver-seat-grp`, scene);
  coSeatGroup.parent = bodyRoot;
  createDriverSeatAssembly(scene, `${prefix}-co`, coSeatGroup, mats, allMeshes);

  const dashClusterPivot = new TransformNode(`${prefix}-dash-cluster-piv`, scene);
  dashClusterPivot.parent = bodyRoot;
  dashClusterPivot.rotation.x = 0.14;
  dashClusterPivot.scaling.set(0.73, 0.73, 1);
  const gauges = createDashboardWithNeedles(scene, prefix, dashClusterPivot, spec, mats, allMeshes);
  const steeringColumnPivot = new TransformNode(`${prefix}-steer-col-piv`, scene);
  steeringColumnPivot.parent = bodyRoot;
  // Negative X rotation pitches the wheel face (+Y) BACK toward the driver (-Z, +Y)
  steeringColumnPivot.rotation.x = -1.14;
  const steeringWheelPivot = new TransformNode(`${prefix}-steer-wheel-piv`, scene);
  steeringWheelPivot.parent = steeringColumnPivot;
  steeringWheelPivot.position.set(0, 0.06, 0);
  createSteeringWheelAssembly(scene, prefix, steeringColumnPivot, steeringWheelPivot, mats, allMeshes);
  const pedalsPivot = new TransformNode(`${prefix}-pedals-piv`, scene);
  pedalsPivot.parent = bodyRoot;
  const pedalBatch = new MeshBatch(scene, `${prefix}-pedals`);
  for (const px of [-0.14, 0.0, 0.14]) {
    pedalBatch.strut(mats.darkSteelMat, new Vector3(px, 0.22, 0.06), new Vector3(px, 0.08, 0), 0.025, 6);
    pedalBatch.box(mats.rubberMat, 0.075, 0.15, 0.03, {
      pos: [px, 0.07, -0.01],
      rot: [-0.45, 0, 0],
    }, 0.01);
  }
  pedalBatch.build(pedalsPivot, allMeshes);


  const interiorRoot = new TransformNode(`${prefix}-cab-interior-root`, scene);
  interiorRoot.parent = bodyRoot;
  const cabInteriorRig = createCabInteriorDetail(scene, prefix, interiorRoot, mats, allMeshes, {
    // Align vertical grab handles flush with the Garuda cab A-pillars.
    grabHandleX: 1.07,
    grabHandleZ: 0.10,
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
    cabCameraOffset: new Vector3(0, 1.11, -0.16),
    cabLookOffset: new Vector3(0, -0.72, 8.6),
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
    shifterPivot: cabInteriorRig.gearShifterPivot,
    backlightMats: [],
    hasCbRadio: true,
    hasGrabHandles: true,
    hasAirBrakeKnobs: true,
  });

  const mirrors: MirrorUnit[] = [
    createMirrorUnit(scene, prefix, 'left', bodyRoot, new Vector3(-1.2, 2.25, 2.38), -0.35, 0.22, 0.42, true, mats, allMeshes),
    createMirrorUnit(scene, prefix, 'right', bodyRoot, new Vector3(1.2, 2.25, 2.38), 0.35, 0.22, 0.42, true, mats, allMeshes),
    createMirrorUnit(scene, prefix, 'interior', bodyRoot, new Vector3(0, 2.68, 2.22), 0, 0.26, 0.08, false, mats, allMeshes),
  ];
  for (const m of mirrors) {
    if (m.id !== 'interior') {
      registerDeformableMesh(m.mesh, `mirror-${m.id}`, 'chassis', deformableParts, 0.65);
    }
  }

  // Registration plates (fictional, original)
  const drawTruckPlate = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#e8e6df';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1c2430';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#1c2430';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.52)}px monospace`;
    ctx.fillText('DR · 2840', w / 2, h * 0.62);
    ctx.font = `bold ${Math.round(h * 0.2)}px monospace`;
    ctx.fillText('HIMALAYA HEAVY MOTORS', w / 2, h * 0.88);
  };
  const frontPlate = createTextPlate(scene, prefix, 'plate-front', 0.46, 0.12, drawTruckPlate);
  frontPlate.parent = bodyRoot;
  frontPlate.position.set(0, 0.82, 3.99);
  allMeshes.push(frontPlate);
  const rearPlate = createTextPlate(scene, prefix, 'plate-rear', 0.46, 0.12, drawTruckPlate);
  rearPlate.parent = bodyRoot;
  rearPlate.position.set(0, 1.18, -3.87);
  rearPlate.rotation.y = Math.PI;
  allMeshes.push(rearPlate);
  // Door fleet lettering plates
  for (const side of [-1, 1]) {
    const doorPlate = createTextPlate(scene, prefix, `door-lettering-${side}`, 0.78, 0.2, (ctx, w, h) => {
      ctx.fillStyle = '#e6dcc4';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#2a2f38';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = '#2a2f38';
      ctx.textAlign = 'center';
      ctx.font = `bold ${Math.round(h * 0.42)}px sans-serif`;
      ctx.fillText('HIMALAYA HEAVY', w / 2, h * 0.45);
      ctx.font = `bold ${Math.round(h * 0.3)}px sans-serif`;
      ctx.fillText('GARUDA K-650 · 6x4', w / 2, h * 0.82);
    });
    doorPlate.parent = bodyRoot;
    doorPlate.position.set(side * 1.155, 1.62, 1.66);
    doorPlate.rotation.y = (side * Math.PI) / 2;
    allMeshes.push(doorPlate);
  }

  // Merge the static body + glass + mud decals (decals untracked: no cast shadow)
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
    chase: makeAnchor(`${prefix}-cam-chase`, new Vector3(0, 3.85, -9.6)),
    cab: cabCameraAnchor,
    hood: makeAnchor(`${prefix}-cam-hood`, new Vector3(0, 2.08, 2.78)),
    passenger: makeAnchor(`${prefix}-cam-passenger`, new Vector3(0, 2.5, 0)),
    wheel: makeAnchor(`${prefix}-cam-wheel`, new Vector3(1.92, 0.96, spec.axles[0].zOffsetM - 2.45)),
    orbit: makeAnchor(`${prefix}-cam-orbit`, new Vector3(5.8, 4.8, -6.2)),
  };
  const cameraLookTargets: Record<CameraMode, TransformNode> = {
    chase: makeAnchor(`${prefix}-look-chase`, new Vector3(0, 1.65, 6.5)),
    cab: cabLookTarget,
    hood: makeAnchor(`${prefix}-look-hood`, new Vector3(0, 1.38, 19.0)),
    passenger: makeAnchor(`${prefix}-look-passenger`, new Vector3(0.18, 1.85, 3)),
    wheel: makeAnchor(`${prefix}-look-wheel`, new Vector3(1.22, 0.56, spec.axles[0].zOffsetM + 9.2)),
    orbit: makeAnchor(`${prefix}-look-orbit`, new Vector3(0, 1.35, 2.2)),
  };

  const setDriveHand = (hand: DriveHand): void => {
    const x = hand === 'LHD' ? driverRig.lhdXOffset : driverRig.rhdXOffset;
    driverRig.seatGroup.position.set(x, driverRig.baseY, driverRig.baseZ);
    coSeatGroup.position.set(-x, driverRig.baseY, driverRig.baseZ);
    driverRig.steeringColumnPivot.position.set(x, driverRig.baseY + 0.61, driverRig.baseZ + 0.36);
    driverRig.interiorRoot.position.set(0, driverRig.baseY + 0.62, driverRig.baseZ + 0.70);
    driverRig.dashClusterPivot.position.set(x, driverRig.baseY + 0.76, driverRig.baseZ + 0.64);
    driverRig.pedalsPivot.position.set(x, driverRig.baseY + 0.04, driverRig.baseZ + 0.56);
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
  };
  setDriveHand(initialDriveHand);

  const setCargoLoadRatio = (ratio: number): void => {
    const clamped = Math.max(0, Math.min(1, ratio));
    const visibleCount = clamped <= 0.01 ? 0 : Math.ceil(clamped * cargoCrates.length);
    for (let i = 0; i < cargoCrates.length; i++) {
      const vis = i < visibleCount;
      cargoCrates[i].isVisible = vis;
      for (const child of cargoCrates[i].getChildMeshes()) child.isVisible = vis;
    }
  };
  const setPassengerCount = (_count: number): void => {
    // Truck only carries driver/co-driver in cab
  };

  return {
    vehicleId: spec.id,
    category: 'truck',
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
    busDoors: null,
    deformableParts,
    dynamicLoad: {
      cargoCrates,
      passengerMeshes: [],
      roofCrates: [],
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
      gauges.dashFaceTexture.dispose();
      gauges.readoutTexture.dispose();
      windshieldOverlay.texture.dispose();
      chassisRoot.dispose(false, true);
    },
  };
}
