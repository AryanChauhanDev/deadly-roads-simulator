import { coachPanel } from './Coachwork.ts';
import { freightAssembly } from './FreightDetails.ts';
import type { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { DriveHand, VehicleSpec } from '../schemas/index.ts';
import {
  createDashboardWithNeedles,
  createDetailedWheelAssembly,
  createDriverSeatAssembly,
  createHeadlightSpotlight,
  createMirrorUnit,
  createSharedVehicleMaterials,
  createSteeringWheelAssembly,
  createWindshieldCrackOverlay,
  registerDeformableMesh,
} from './VehicleBuilderShared.ts';
import type {
  CameraMode,
} from '../schemas/index.ts';
import type {
  DeformablePart,
  DriverRigAnchors,
  MirrorUnit,
  VehicleMeshBundle,
  WheelAssembly,
  WiperUnit,
} from './VehicleMeshTypes.ts';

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

  const chassisRoot = new TransformNode(`${prefix}-chassis-root`, scene);
  chassisRoot.rotationQuaternion = Quaternion.Identity();

  const bodyRoot = new TransformNode(`${prefix}-body-root`, scene);
  bodyRoot.parent = chassisRoot;

  const trackPrimary = (m: Mesh) => {
    m.material = mats.primaryMat;
    primaryMeshes.push(m);
    allMeshes.push(m);
  };
  const trackAccent = (m: Mesh) => {
    m.material = mats.accentMat;
    accentMeshes.push(m);
    allMeshes.push(m);
  };

  // 1. Heavy Steel Ladder Frame (length 7.75 m: z from -3.85 to +3.90)
  for (const side of [-1, 1]) {
    const rail = CreateBox(
      `${prefix}-frame-rail-${side}`,
      { width: 0.12, height: 0.24, depth: 7.7 },
      scene,
    );
    rail.parent = bodyRoot;
    rail.position.set(side * 0.44, 0.72, 0.02);
    rail.material = mats.chassisSteelMat;
    allMeshes.push(rail);
    registerDeformableMesh(rail, `rail-${side}`, 'chassis', deformableParts, 0.12);
  }

  const crossMemberZs = [-3.65, -2.55, -1.25, 0.0, 1.35, 2.55, 3.72];
  for (let i = 0; i < crossMemberZs.length; i++) {
    const cross = CreateBox(
      `${prefix}-frame-cross-${i}`,
      { width: 0.92, height: 0.16, depth: 0.14 },
      scene,
    );
    cross.parent = bodyRoot;
    cross.position.set(0, 0.71, crossMemberZs[i]);
    cross.material = mats.chassisSteelMat;
    allMeshes.push(cross);
  }

  // Fuel tanks, air reservoirs & underframe spare wheel
  for (const side of [-1, 1]) {
    const tank = CreateCylinder(
      `${prefix}-fuel-tank-${side}`,
      { height: 1.25, diameter: 0.48, tessellation: 14 },
      scene,
    );
    tank.parent = bodyRoot;
    tank.rotation.x = Math.PI / 2;
    tank.position.set(side * 0.88, 0.74, 0.28);
    tank.material = mats.darkSteelMat;
    allMeshes.push(tank);

    const step = CreateBox(
      `${prefix}-cab-step-${side}`,
      { width: 0.24, height: 0.06, depth: 0.56 },
      scene,
    );
    step.parent = bodyRoot;
    step.position.set(side * 1.06, 0.68, 1.56);
    step.material = mats.chromeMat;
    allMeshes.push(step);
  }

  const airTank = CreateCylinder(
    `${prefix}-air-tank`,
    { height: 0.9, diameter: 0.26, tessellation: 12 },
    scene,
  );
  airTank.parent = bodyRoot;
  airTank.rotation.z = Math.PI / 2;
  airTank.position.set(0, 0.62, -0.35);
  airTank.material = mats.darkSteelMat;
  allMeshes.push(airTank);

  // 2. Front Bullbar, Bumper & Skid Plate
  const frontBumper = coachPanel(
    `${prefix}-front-bumper`,
    { width: 2.38, height: 0.34, depth: 0.24 },
    scene,
  );
  frontBumper.parent = bodyRoot;
  frontBumper.position.set(0, 0.84, 3.86);
  trackAccent(frontBumper);
  registerDeformableMesh(frontBumper, 'front-bumper', 'chassis', deformableParts, 0.45);

  const skidPlate = CreateBox(
    `${prefix}-skid-plate`,
    { width: 1.45, height: 0.08, depth: 0.52 },
    scene,
  );
  skidPlate.parent = bodyRoot;
  skidPlate.position.set(0, 0.62, 3.68);
  skidPlate.rotation.x = -0.36;
  skidPlate.material = mats.darkSteelMat;
  allMeshes.push(skidPlate);

  const bullbarUpper = CreateCylinder(
    `${prefix}-bullbar-top`,
    { height: 2.38, diameter: 0.075, tessellation: 10 },
    scene,
  );
  bullbarUpper.parent = bodyRoot;
  bullbarUpper.rotation.z = Math.PI / 2;
  bullbarUpper.position.set(0, 1.42, 3.98);
  bullbarUpper.material = mats.darkSteelMat;
  allMeshes.push(bullbarUpper);
  registerDeformableMesh(bullbarUpper, 'bullbar-top', 'chassis', deformableParts, 0.55);

  const bullbarMid = CreateCylinder(
    `${prefix}-bullbar-mid`,
    { height: 2.38, diameter: 0.06, tessellation: 10 },
    scene,
  );
  bullbarMid.parent = bodyRoot;
  bullbarMid.rotation.z = Math.PI / 2;
  bullbarMid.position.set(0, 1.065, 3.99);
  bullbarMid.material = mats.darkSteelMat;
  allMeshes.push(bullbarMid);

  for (const bx of [-1.17, -0.42, 0.42, 1.17]) {
    const post = CreateCylinder(
      `${prefix}-bullbar-post-${bx}`,
      { height: 0.62, diameter: 0.065, tessellation: 10 },
      scene,
    );
    post.parent = bodyRoot;
    post.position.set(bx, 1.15, 3.96);
    post.material = mats.darkSteelMat;
    allMeshes.push(post);
  }

  // 3. Sloped Engine Hood, Grille & Front Fenders
  const hoodBase = coachPanel(
    `${prefix}-hood`,
    { width: 1.72, height: 0.72, depth: 1.45 },
    scene,
  );
  hoodBase.parent = bodyRoot;
  hoodBase.position.set(0, 1.42, 3.06);
  hoodBase.rotation.x = 0.1;
  trackPrimary(hoodBase);
  registerDeformableMesh(hoodBase, 'hood', 'engine', deformableParts, 0.4);

  const grilleFrame = coachPanel(
    `${prefix}-grille-frame`,
    { width: 1.56, height: 0.72, depth: 0.1 },
    scene,
  );
  grilleFrame.parent = bodyRoot;
  grilleFrame.position.set(0, 1.38, 3.79);
  trackAccent(grilleFrame);
  registerDeformableMesh(grilleFrame, 'grille', 'engine', deformableParts, 0.45);

  // Bake fixed trim together in local coordinates. Lenses stay independent for lighting.
  const trim: Mesh[] = [];
  function strip(x: number, y: number, z: number, width: number, height: number, depth: number) {
    const piece = CreateBox('trim', { width, height, depth }, scene);
    piece.position.set(x, y, z);
    trim.push(piece);
  }
  for (let i = -14; i <= 14; i++) strip(i * 0.049, 1.38, 3.849, 0.008, 0.56, 0.014);
  for (let i = -3; i <= 3; i++) strip(0, 1.38 + i * 0.094, 3.867, 1.42, 0.024, 0.032);
  for (const side of [-1, 1]) {
    const housing = coachPanel('lamp-carrier-' + side, { width: 0.47, height: 0.41, depth: 0.48 }, scene);
    housing.position.set(side * 0.966, 1.235, 3.615);
    housing.parent = bodyRoot;
    trackAccent(housing);
    const x = side * 0.957;
    for (const sign of [-1, 1]) {
      strip(x, 1.238 + sign * 0.106, 3.867, 0.38, 0.018, 0.038);
      strip(x + sign * 0.181, 1.238, 3.867, 0.018, 0.2, 0.038);
    }
    strip(side * 1.036, 1.238, 3.868, 0.016, 0.2, 0.04);
  }
  const brightwork = Mesh.MergeMeshes(trim, true)!;
  brightwork.name = prefix + '-radiator-and-lamp-trim';
  brightwork.material = mats.alloyRimMat;
  brightwork.parent = bodyRoot;
  allMeshes.push(brightwork);

  for (const side of [-1, 1]) {
    const fender = coachPanel(
      `${prefix}-front-fender-${side}`,
      { width: 0.38, height: 0.42, depth: 1.42 },
      scene,
    );
    fender.parent = bodyRoot;
    fender.position.set(side * 1.02, 1.24, 2.75);
    trackAccent(fender);
    registerDeformableMesh(
      fender,
      `fender-${side}`,
      side < 0 ? 'wheel_fl' : 'wheel_fr',
      deformableParts,
      0.42,
    );
  }

  // 4. Articulated Cab Shell (z from 0.92 to 2.38)
  const cabFloor = CreateBox(
    `${prefix}-cab-floor`,
    { width: 2.24, height: 0.14, depth: 1.52 },
    scene,
  );
  cabFloor.parent = bodyRoot;
  cabFloor.position.set(0, 1.05, 1.62);
  cabFloor.material = mats.interiorTrimMat;
  allMeshes.push(cabFloor);

  const cabBackWall = coachPanel(
    `${prefix}-cab-back`,
    { width: 2.22, height: 1.72, depth: 0.12 },
    scene,
  );
  cabBackWall.parent = bodyRoot;
  cabBackWall.position.set(0, 1.98, 0.92);
  trackPrimary(cabBackWall);
  registerDeformableMesh(cabBackWall, 'cab-back', 'chassis', deformableParts, 0.25);

  // Upholstered rear bulkhead and headliner keep exterior paint outside the cab.
  const rearPad = CreateBox('rear-pad', { width: 2.1, height: 1.52, depth: 0.035 }, scene);
  rearPad.position.set(0, 2.04, 0.99);
  const headliner = CreateBox('headliner', { width: 2.1, height: 0.04, depth: 1.33 }, scene);
  headliner.position.set(0, 2.775, 1.64);
  const lining = Mesh.MergeMeshes([rearPad, headliner], true)!;
  lining.name = prefix + '-cab-lining';
  lining.parent = bodyRoot;
  lining.material = mats.seatFabricMat;
  allMeshes.push(lining);

  const cabFrontBulkhead = CreateBox(
    `${prefix}-cab-bulkhead`,
    { width: 2.22, height: 0.72, depth: 0.14 },
    scene,
  );
  cabFrontBulkhead.parent = bodyRoot;
  cabFrontBulkhead.position.set(0, 1.44, 2.32);
  trackPrimary(cabFrontBulkhead);

  const cabRoof = coachPanel(
    `${prefix}-cab-roof`,
    { width: 2.24, height: 0.14, depth: 1.54 },
    scene,
  );
  cabRoof.parent = bodyRoot;
  cabRoof.position.set(0, 2.86, 1.6);
  trackPrimary(cabRoof);
  registerDeformableMesh(cabRoof, 'cab-roof', 'chassis', deformableParts, 0.3);

  const sunVisor = coachPanel(
    `${prefix}-sun-visor`,
    { width: 2.2, height: 0.12, depth: 0.36 },
    scene,
  );
  sunVisor.parent = bodyRoot;
  sunVisor.position.set(0, 2.8, 2.44);
  sunVisor.rotation.x = 0.22;
  trackAccent(sunVisor);

  for (const side of [-1, 1]) {
    const aPillar = coachPanel(
      `${prefix}-a-pillar-${side}`,
      { width: 0.1, height: 1.08, depth: 0.12 },
      scene,
    );
    aPillar.parent = bodyRoot;
    aPillar.position.set(side * 1.06, 2.32, 2.28);
    aPillar.rotation.x = -0.14;
    trackPrimary(aPillar);

    const bPillar = coachPanel(
      `${prefix}-b-pillar-${side}`,
      { width: 0.12, height: 1.72, depth: 0.22 },
      scene,
    );
    bPillar.parent = bodyRoot;
    bPillar.position.set(side * 1.06, 1.98, 1.05);
    trackPrimary(bPillar);

    const doorLower = coachPanel(
      `${prefix}-door-lower-${side}`,
      { width: 0.1, height: 0.92, depth: 1.18 },
      scene,
    );
    doorLower.parent = bodyRoot;
    doorLower.position.set(side * 1.07, 1.54, 1.66);
    trackPrimary(doorLower);
    registerDeformableMesh(doorLower, `door-${side}`, 'chassis', deformableParts, 0.35);

    const doorGlass = CreateBox(
      `${prefix}-door-glass-${side}`,
      { width: 0.03, height: 0.68, depth: 1.02 },
      scene,
    );
    doorGlass.parent = bodyRoot;
    doorGlass.position.set(side * 1.07, 2.34, 1.66);
    doorGlass.material = mats.glassMat;
    allMeshes.push(doorGlass);

    const doorHandle = CreateBox(
      `${prefix}-door-handle-${side}`,
      { width: 0.04, height: 0.05, depth: 0.18 },
      scene,
    );
    doorHandle.parent = bodyRoot;
    doorHandle.position.set(side * 1.13, 1.72, 1.24);
    doorHandle.material = mats.chromeMat;
    allMeshes.push(doorHandle);
  }

  // Windshield + Crack Overlay + Dual Wipers
  const windshield = CreateBox(
    `${prefix}-windshield`,
    { width: 1.98, height: 0.94, depth: 0.03 },
    scene,
  );
  windshield.parent = bodyRoot;
  windshield.position.set(0, 2.31, 2.28);
  windshield.rotation.x = -0.14;
  windshield.material = mats.glassMat;
  allMeshes.push(windshield);

  const windshieldOverlay = createWindshieldCrackOverlay(
    scene,
    prefix,
    bodyRoot,
    1.94,
    0.88,
    new Vector3(0, 2.31, 2.305),
    -0.14,
    allMeshes,
  );

  const wipers: WiperUnit[] = [];
  for (const wx of [-0.46, 0.34]) {
    const wiperPivot = new TransformNode(`${prefix}-wiper-piv-${wx}`, scene);
    wiperPivot.parent = bodyRoot;
    wiperPivot.position.set(wx, 1.86, 2.36);
    wiperPivot.rotation.x = -0.14;

    const blade = CreateBox(
      `${prefix}-wiper-blade-${wx}`,
      { width: 0.025, height: 0.62, depth: 0.02 },
      scene,
    );
    blade.parent = wiperPivot;
    blade.position.set(0, 0.3, 0);
    blade.material = mats.rubberMat;
    allMeshes.push(blade);

    const restAngleRad = -1.46;
    wiperPivot.rotation.z = restAngleRad;
    wipers.push({
      pivot: wiperPivot,
      bladeMesh: blade,
      restAngleRad,
      sweepAngleRad: 1.38,
    });
  }

  // 5. Snorkel & Dual Vertical Exhaust Stacks
  const snorkelPipe = CreateCylinder(
    `${prefix}-snorkel-pipe`,
    { height: 1.85, diameter: 0.13, tessellation: 10 },
    scene,
  );
  snorkelPipe.parent = bodyRoot;
  snorkelPipe.position.set(1.18, 2.15, 2.26);
  snorkelPipe.material = mats.darkSteelMat;
  allMeshes.push(snorkelPipe);
  registerDeformableMesh(snorkelPipe, 'snorkel', 'engine', deformableParts, 0.45);

  const snorkelCap = CreateCylinder(
    `${prefix}-snorkel-cap`,
    { height: 0.22, diameter: 0.24, tessellation: 12 },
    scene,
  );
  snorkelCap.parent = bodyRoot;
  snorkelCap.position.set(1.18, 3.12, 2.26);
  snorkelCap.material = mats.darkSteelMat;
  allMeshes.push(snorkelCap);

  for (const side of [-1, 1]) {
    const stack = CreateCylinder(
      `${prefix}-exhaust-${side}`,
      { height: 2.2, diameter: 0.11, tessellation: 10 },
      scene,
    );
    stack.parent = bodyRoot;
    stack.position.set(side * 0.96, 2.12, 0.78);
    stack.material = mats.chromeMat;
    allMeshes.push(stack);
    registerDeformableMesh(stack, `exhaust-${side}`, 'engine', deformableParts, 0.38);

    const shield = CreateCylinder(
      `${prefix}-exhaust-shield-${side}`,
      { height: 1.15, diameter: 0.145, tessellation: 10 },
      scene,
    );
    shield.parent = bodyRoot;
    shield.position.set(side * 0.96, 1.75, 0.78);
    shield.material = mats.darkSteelMat;
    allMeshes.push(shield);
  }

  // 6. Rear Cargo Bed & Toggleable Cargo Crates (z from -3.80 to +0.62)
  const bedFloor = CreateBox(
    `${prefix}-bed-floor`,
    { width: 2.38, height: 0.14, depth: 4.42 },
    scene,
  );
  bedFloor.parent = bodyRoot;
  bedFloor.position.set(0, 0.94, -1.59);
  trackAccent(bedFloor);
  registerDeformableMesh(bedFloor, 'bed-floor', 'chassis', deformableParts, 0.25);

  const headboard = CreateBox(
    `${prefix}-bed-headboard`,
    { width: 2.38, height: 1.24, depth: 0.1 },
    scene,
  );
  headboard.parent = bodyRoot;
  headboard.position.set(0, 1.62, 0.57);
  trackAccent(headboard);

  for (const side of [-1, 1]) {
    const sideWall = CreateBox(
      `${prefix}-bed-side-${side}`,
      { width: 0.08, height: 0.76, depth: 4.4 },
      scene,
    );
    sideWall.parent = bodyRoot;
    sideWall.position.set(side * 1.16, 1.38, -1.59);
    trackPrimary(sideWall);
    registerDeformableMesh(sideWall, `bed-side-${side}`, 'chassis', deformableParts, 0.38);

    for (let r = 0; r < 5; r++) {
      const rib = CreateBox(
        `${prefix}-bed-rib-${side}-${r}`,
        { width: 0.11, height: 0.78, depth: 0.09 },
        scene,
      );
      rib.parent = bodyRoot;
      rib.position.set(side * 1.18, 1.38, -3.55 + r * 0.98);
      rib.material = mats.darkSteelMat;
      allMeshes.push(rib);
    }

    const mudflap = CreateBox(
      `${prefix}-mudflap-${side}`,
      { width: 0.44, height: 0.46, depth: 0.03 },
      scene,
    );
    mudflap.parent = bodyRoot;
    mudflap.position.set(side * 1.0, 0.56, -3.65);
    mudflap.material = mats.rubberMat;
    allMeshes.push(mudflap);
  }

  const tailgate = CreateBox(
    `${prefix}-tailgate`,
    { width: 2.28, height: 0.76, depth: 0.09 },
    scene,
  );
  tailgate.parent = bodyRoot;
  tailgate.position.set(0, 1.38, -3.77);
  trackPrimary(tailgate);
  registerDeformableMesh(tailgate, 'tailgate', 'chassis', deformableParts, 0.42);

  mats.crateWoodMat.albedoColor.set(1, 1, 1);
  const hardware = freightAssembly(scene, prefix + '-tailgate-hardware', mats.crateWoodMat, true);
  hardware.parent = tailgate;
  allMeshes.push(hardware);

  // 6 Dynamic Cargo Crates inside bed
  const cargoCrates: Mesh[] = [];
  const cratePositions = [
    new Vector3(-0.54, 1.48, -0.2),
    new Vector3(0.54, 1.48, -0.2),
    new Vector3(-0.54, 1.48, -1.55),
    new Vector3(0.54, 1.48, -1.55),
    new Vector3(-0.54, 1.48, -2.9),
    new Vector3(0.54, 1.48, -2.9),
  ];
  for (let c = 0; c < cratePositions.length; c++) {
    const crate = c === 0
      ? freightAssembly(scene, prefix + '-cargo-crate-0', mats.crateWoodMat)
      : cargoCrates[0].clone(prefix + '-cargo-crate-' + c, bodyRoot, true);
    crate.parent = bodyRoot;
    crate.position.copyFrom(cratePositions[c]);
    crate.material = mats.crateWoodMat;
    crate.isVisible = false;
    cargoCrates.push(crate);
    allMeshes.push(crate);
  }

  // 7. Modeled Cab Interior & LHD/RHD Dynamic Driver Rig
  const lhdXOffset = -0.56;
  const rhdXOffset = 0.56;
  const driverBaseY = 1.14;
  const driverBaseZ = 1.56;

  // Co-driver static bench/seat frame + center console
  const consoleBox = CreateBox(
    `${prefix}-center-console`,
    { width: 0.36, height: 0.48, depth: 0.95 },
    scene,
  );
  consoleBox.parent = bodyRoot;
  consoleBox.position.set(0, 1.32, 1.82);
  consoleBox.material = mats.interiorTrimMat;
  allMeshes.push(consoleBox);

  const shifter = CreateCylinder(
    `${prefix}-shifter`,
    { height: 0.44, diameter: 0.032, tessellation: 8 },
    scene,
  );
  shifter.parent = bodyRoot;
  shifter.position.set(0, 1.66, 1.72);
  shifter.rotation.x = -0.16;
  shifter.material = mats.chromeMat;
  allMeshes.push(shifter);

  const dashFullShelf = CreateBox(
    `${prefix}-dash-shelf`,
    { width: 2.08, height: 0.24, depth: 0.42 },
    scene,
  );
  dashFullShelf.parent = bodyRoot;
  dashFullShelf.position.set(0, 1.58, 2.22);
  dashFullShelf.material = mats.interiorTrimMat;
  allMeshes.push(dashFullShelf);

  const seatGroup = new TransformNode(`${prefix}-driver-seat-grp`, scene);
  seatGroup.parent = bodyRoot;
  createDriverSeatAssembly(scene, prefix, seatGroup, mats, allMeshes);

  const dashClusterPivot = new TransformNode(`${prefix}-dash-cluster-piv`, scene);
  dashClusterPivot.parent = bodyRoot;
  const gauges = createDashboardWithNeedles(
    scene,
    prefix,
    dashClusterPivot,
    110,
    spec.redlineRpm,
    mats,
    allMeshes,
  );

  const steeringColumnPivot = new TransformNode(`${prefix}-steer-col-piv`, scene);
  steeringColumnPivot.parent = bodyRoot;
  steeringColumnPivot.rotation.x = -0.82;

  const steeringWheelPivot = new TransformNode(`${prefix}-steer-wheel-piv`, scene);
  steeringWheelPivot.parent = steeringColumnPivot;
  steeringWheelPivot.position.set(0, 0.06, 0);
  createSteeringWheelAssembly(scene, prefix, steeringColumnPivot, steeringWheelPivot, mats, allMeshes);

  const pedalsPivot = new TransformNode(`${prefix}-pedals-piv`, scene);
  pedalsPivot.parent = bodyRoot;
  for (const px of [-0.14, 0.0, 0.14]) {
    const pedal = CreateBox(
      `${prefix}-pedal-${px}`,
      { width: 0.07, height: 0.14, depth: 0.03 },
      scene,
    );
    pedal.parent = pedalsPivot;
    pedal.position.set(px, 0.08, 0);
    pedal.rotation.x = -0.45;
    pedal.material = mats.darkSteelMat;
    allMeshes.push(pedal);
  }

  const cabCameraAnchor = new TransformNode(`${prefix}-cam-cab`, scene);
  cabCameraAnchor.parent = bodyRoot;
  const cabLookTarget = new TransformNode(`${prefix}-cam-cab-look`, scene);
  cabLookTarget.parent = bodyRoot;

  const driverRig: DriverRigAnchors = {
    lhdXOffset,
    rhdXOffset,
    baseY: driverBaseY,
    baseZ: driverBaseZ,
    // Keep the eye point inside the cab shell, ahead of the rear wall and behind the wheel.
    cabCameraOffset: new Vector3(0, 0.98, -0.25),
    cabLookOffset: new Vector3(0, -0.55, 8.0),
    seatGroup,
    steeringColumnPivot,
    steeringWheelPivot,
    dashClusterPivot,
    pedalsPivot,
    cabCameraAnchor,
    cabLookTarget,
  };

  // 8. Side & Interior Mirrors
  const mirrors: MirrorUnit[] = [
    createMirrorUnit(
      scene,
      prefix,
      'left',
      bodyRoot,
      new Vector3(-1.26, 2.24, 2.15),
      -0.24,
      0.2,
      0.38,
      true,
      mats,
      allMeshes,
    ),
    createMirrorUnit(
      scene,
      prefix,
      'right',
      bodyRoot,
      new Vector3(1.26, 2.24, 2.15),
      0.24,
      0.2,
      0.38,
      true,
      mats,
      allMeshes,
    ),
    createMirrorUnit(
      scene,
      prefix,
      'interior',
      bodyRoot,
      new Vector3(0, 2.66, 2.14),
      0,
      0.24,
      0.08,
      false,
      mats,
      allMeshes,
    ),
  ];

  for (const m of mirrors) {
    if (m.id !== 'interior') {
      registerDeformableMesh(m.mesh, `mirror-${m.id}`, 'chassis', deformableParts, 0.65);
    }
  }

  // 9. Lights (Headlights + Spots, Brake, Reverse, Turn Signals, Roof Markers)
  const headlightEmissiveMeshes: Mesh[] = [];
  const headlightSpots: SpotLight[] = [];
  const leftSignalMeshes: Mesh[] = [];
  const rightSignalMeshes: Mesh[] = [];
  const tailBrakeMeshes: Mesh[] = [];
  const reverseLightMeshes: Mesh[] = [];
  const markerLightMeshes: Mesh[] = [];

  for (const side of [-1, 1]) {
    const hl = coachPanel(
      `${prefix}-hl-${side}`,
      { width: 0.24, height: 0.184, depth: 0.05 },
      scene,
    );
    hl.parent = bodyRoot;
    hl.position.set(side * 0.906, 1.238, 3.86);
    hl.material = mats.headlightMat;
    headlightEmissiveMeshes.push(hl);
    allMeshes.push(hl);

    const spot = createHeadlightSpotlight(
      scene,
      `${prefix}-hl-spot-${side}`,
      bodyRoot,
      new Vector3(side * 0.906, 1.238, 3.92),
    );
    headlightSpots.push(spot);

    const frontSig = coachPanel(
      `${prefix}-fsig-${side}`,
      { width: 0.082, height: 0.184, depth: 0.05 },
      scene,
    );
    frontSig.parent = bodyRoot;
    frontSig.position.set(side * 1.086, 1.238, 3.86);
    frontSig.material = side < 0 ? mats.leftSignalMat : mats.rightSignalMat;
    if (side < 0) leftSignalMeshes.push(frontSig);
    else rightSignalMeshes.push(frontSig);
    allMeshes.push(frontSig);

    const tail = CreateBox(
      `${prefix}-tail-${side}`,
      { width: 0.26, height: 0.12, depth: 0.06 },
      scene,
    );
    tail.parent = bodyRoot;
    tail.position.set(side * 0.9, 0.84, -3.86);
    tail.material = mats.brakeMat;
    tailBrakeMeshes.push(tail);
    allMeshes.push(tail);

    const rev = CreateBox(
      `${prefix}-rev-${side}`,
      { width: 0.14, height: 0.1, depth: 0.06 },
      scene,
    );
    rev.parent = bodyRoot;
    rev.position.set(side * 0.64, 0.84, -3.86);
    rev.material = mats.reverseMat;
    reverseLightMeshes.push(rev);
    allMeshes.push(rev);

    const rearSig = CreateBox(
      `${prefix}-rsig-${side}`,
      { width: 0.14, height: 0.12, depth: 0.06 },
      scene,
    );
    rearSig.parent = bodyRoot;
    rearSig.position.set(side * 1.12, 0.84, -3.86);
    rearSig.material = side < 0 ? mats.leftSignalMat : mats.rightSignalMat;
    if (side < 0) leftSignalMeshes.push(rearSig);
    else rightSignalMeshes.push(rearSig);
    allMeshes.push(rearSig);
  }

  for (const mx of [-0.65, 0, 0.65]) {
    const marker = CreateBox(
      `${prefix}-marker-${mx}`,
      { width: 0.12, height: 0.06, depth: 0.08 },
      scene,
    );
    marker.parent = bodyRoot;
    marker.position.set(mx, 2.95, 2.28);
    marker.material = mats.markerMat;
    markerLightMeshes.push(marker);
    allMeshes.push(marker);
  }

  // 10. 6x4 Wheel & Suspension Assemblies
  const wheels: WheelAssembly[] = [];
  for (let a = 0; a < spec.axles.length; a++) {
    wheels.push(
      createDetailedWheelAssembly(
        scene,
        prefix,
        a,
        spec.axles[a],
        'left',
        chassisRoot,
        mats,
        allMeshes,
      ),
    );
    wheels.push(
      createDetailedWheelAssembly(
        scene,
        prefix,
        a,
        spec.axles[a],
        'right',
        chassisRoot,
        mats,
        allMeshes,
      ),
    );
  }

  // 11. Camera Anchors (chase, cab, hood, orbit)
  const makeAnchor = (name: string, pos: Vector3): TransformNode => {
    const node = new TransformNode(name, scene);
    node.parent = bodyRoot;
    node.position.copyFrom(pos);
    return node;
  };

  const cameraAnchors: Record<CameraMode, TransformNode> = {
    chase: makeAnchor(`${prefix}-cam-chase`, new Vector3(1.25, 6.3, -12.5)),
    cab: cabCameraAnchor,
    hood: makeAnchor(`${prefix}-cam-hood`, new Vector3(0, 2.15, 2.45)),
    passenger: makeAnchor(prefix + '-cam-passenger', new Vector3(0, 2.5, 0)),
    wheel: makeAnchor(prefix + '-cam-wheel', new Vector3(2.15, 0.95, spec.axles[0].zOffsetM - 1.5)),
    orbit: makeAnchor(`${prefix}-cam-orbit`, new Vector3(5.6, 3.2, -5.8)),
  };

  const cameraLookTargets: Record<CameraMode, TransformNode> = {
    chase: makeAnchor(`${prefix}-look-chase`, new Vector3(0, 1.5, 6.0)),
    cab: cabLookTarget,
    hood: makeAnchor(`${prefix}-look-hood`, new Vector3(0, 1.5, 18.0)),
    passenger: makeAnchor(prefix + '-look-passenger', new Vector3(0.18, 1.85, 3)),
    wheel: makeAnchor(prefix + '-look-wheel', new Vector3(1, 0.58, spec.axles[0].zOffsetM)),
    orbit: makeAnchor(`${prefix}-look-orbit`, new Vector3(0, 1.5, 0)),
  };

  const setDriveHand = (hand: DriveHand): void => {
    const x = hand === 'LHD' ? driverRig.lhdXOffset : driverRig.rhdXOffset;
    driverRig.seatGroup.position.set(x, driverRig.baseY, driverRig.baseZ);
    driverRig.steeringColumnPivot.position.set(x, driverRig.baseY + 0.50, driverRig.baseZ + 0.30);
    driverRig.dashClusterPivot.position.set(x, driverRig.baseY + 0.69, driverRig.baseZ + 0.56);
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
      cargoCrates[i].isVisible = i < visibleCount;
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
    allMeshes,
    setDriveHand,
    setCargoLoadRatio,
    setPassengerCount,
    dispose: () => {
      for (const m of mirrors) {
        m.renderTarget?.dispose();
        m.reflectiveMaterial.dispose();
        m.rttMaterial.dispose();
      }
      for (const s of headlightSpots) {
        s.dispose();
      }
      gauges.dashFaceTexture.dispose();
      windshieldOverlay.texture.dispose();
      chassisRoot.dispose(false, true);
    },
  };
}
