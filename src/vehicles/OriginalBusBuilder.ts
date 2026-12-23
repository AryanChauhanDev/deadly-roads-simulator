import { coachPanel } from './Coachwork.ts';
import type { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { CameraMode, DriveHand, VehicleSpec } from '../schemas/index.ts';
import {
  createDashboardWithNeedles,
  createDetailedWheelAssembly,
  createDriverSeatAssembly,
  createHeadlightSpotlight,
  createMirrorUnit,
  createPbrMaterial,
  createSharedVehicleMaterials,
  createSteeringWheelAssembly,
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

  // 1. Heavy Coach Underframe & Underfloor Luggage Bays (L = 10.1m: z in [-5.05, +5.05])
  const floorDeck = CreateBox(
    `${prefix}-floor-deck`,
    { width: 2.42, height: 0.16, depth: 10.0 },
    scene,
  );
  floorDeck.parent = bodyRoot;
  floorDeck.position.set(0, 1.06, 0);
  floorDeck.material = mats.interiorTrimMat;
  allMeshes.push(floorDeck);
  registerDeformableMesh(floorDeck, 'floor-deck', 'chassis', deformableParts, 0.15);

  // Underfloor luggage bay skirt panels between front (+2.65) and rear (-2.65) axles
  for (const side of [-1, 1]) {
    for (let b = 0; b < 3; b++) {
      const bayDoor = coachPanel(
        `${prefix}-luggage-bay-${side}-${b}`,
        { width: 0.08, height: 0.54, depth: 1.18 },
        scene,
      );
      bayDoor.parent = bodyRoot;
      bayDoor.position.set(side * 1.2, 0.72, -1.25 + b * 1.25);
      trackAccent(bayDoor);
      registerDeformableMesh(
        bayDoor,
        `luggage-${side}-${b}`,
        'chassis',
        deformableParts,
        0.35,
      );

      const handle = CreateBox(
        `${prefix}-bay-handle-${side}-${b}`,
        { width: 0.04, height: 0.04, depth: 0.14 },
        scene,
      );
      handle.parent = bodyRoot;
      handle.position.set(side * 1.25, 0.62, -1.25 + b * 1.25);
      handle.material = mats.chromeMat;
      allMeshes.push(handle);
    }

    // Lower body skirt ahead of front axle & behind rear axle
    const frontSkirt = coachPanel(
      `${prefix}-front-skirt-${side}`,
      { width: 0.08, height: 0.48, depth: 1.35 },
      scene,
    );
    frontSkirt.parent = bodyRoot;
    frontSkirt.position.set(side * 1.2, 0.8, 4.35);
    trackAccent(frontSkirt);

    const rearSkirt = coachPanel(
      `${prefix}-rear-skirt-${side}`,
      { width: 0.08, height: 0.5, depth: 1.35 },
      scene,
    );
    rearSkirt.parent = bodyRoot;
    rearSkirt.position.set(side * 1.2, 0.82, -4.35);
    trackAccent(rearSkirt);
  }

  // Front & Rear Mountain Bumpers
  const frontBumper = coachPanel(
    `${prefix}-front-bumper`,
    { width: 2.44, height: 0.32, depth: 0.2 },
    scene,
  );
  frontBumper.parent = bodyRoot;
  frontBumper.position.set(0, 0.68, 5.02);
  trackAccent(frontBumper);
  registerDeformableMesh(frontBumper, 'front-bumper', 'chassis', deformableParts, 0.45);

  const rearBumper = coachPanel(
    `${prefix}-rear-bumper`,
    { width: 2.44, height: 0.3, depth: 0.18 },
    scene,
  );
  rearBumper.parent = bodyRoot;
  rearBumper.position.set(0, 0.7, -5.02);
  trackAccent(rearBumper);
  registerDeformableMesh(rearBumper, 'rear-bumper', 'chassis', deformableParts, 0.45);

  // 2. Coach Lower Side Panels, Front Fascia, Rear Engine Bay & Pillars
  const frontFascia = coachPanel(
    `${prefix}-front-fascia`,
    { width: 2.4, height: 0.88, depth: 0.2 },
    scene,
  );
  frontFascia.parent = bodyRoot;
  frontFascia.position.set(0, 1.32, 4.96);
  trackPrimary(frontFascia);
  registerDeformableMesh(frontFascia, 'front-fascia', 'chassis', deformableParts, 0.4);

  const frontGrille = CreateBox(
    `${prefix}-front-grille`,
    { width: 1.48, height: 0.36, depth: 0.06 },
    scene,
  );
  frontGrille.parent = bodyRoot;
  frontGrille.position.set(0, 1.15, 5.05);
  frontGrille.material = mats.darkSteelMat;
  allMeshes.push(frontGrille);

  const rearWall = CreateBox(
    `${prefix}-rear-wall`,
    { width: 2.4, height: 1.05, depth: 0.16 },
    scene,
  );
  rearWall.parent = bodyRoot;
  rearWall.position.set(0, 1.44, -4.96);
  trackPrimary(rearWall);
  registerDeformableMesh(rearWall, 'rear-wall', 'engine', deformableParts, 0.38);

  const rearUpperHeader = CreateBox(
    `${prefix}-rear-header`,
    { width: 2.4, height: 0.24, depth: 0.16 },
    scene,
  );
  rearUpperHeader.parent = bodyRoot;
  rearUpperHeader.position.set(0, 2.94, -4.95);
  trackPrimary(rearUpperHeader);

  const rearWindow = CreateBox(
    `${prefix}-rear-window`,
    { width: 2.02, height: 0.88, depth: 0.04 },
    scene,
  );
  rearWindow.parent = bodyRoot;
  rearWindow.position.set(0, 2.38, -4.96);
  rearWindow.material = mats.glassMat;
  allMeshes.push(rearWindow);

  // Right side solid beltline + panoramic windows (left side leaves door gap at z = +3.35..+4.35)
  const rightSideBelt = CreateBox(
    `${prefix}-side-belt-r`,
    { width: 0.08, height: 0.72, depth: 9.85 },
    scene,
  );
  rightSideBelt.parent = bodyRoot;
  rightSideBelt.position.set(1.2, 1.46, 0);
  trackPrimary(rightSideBelt);
  registerDeformableMesh(rightSideBelt, 'side-belt-r', 'chassis', deformableParts, 0.35);

  const leftSideBeltMain = CreateBox(
    `${prefix}-side-belt-l-main`,
    { width: 0.08, height: 0.72, depth: 8.3 },
    scene,
  );
  leftSideBeltMain.parent = bodyRoot;
  leftSideBeltMain.position.set(-1.2, 1.46, -0.78);
  trackPrimary(leftSideBeltMain);
  registerDeformableMesh(leftSideBeltMain, 'side-belt-l', 'chassis', deformableParts, 0.35);

  const leftSideBeltFront = CreateBox(
    `${prefix}-side-belt-l-front`,
    { width: 0.08, height: 0.72, depth: 0.65 },
    scene,
  );
  leftSideBeltFront.parent = bodyRoot;
  leftSideBeltFront.position.set(-1.2, 1.46, 4.68);
  trackPrimary(leftSideBeltFront);

  // Structural window pillars + panoramic tinted windows
  const pillarZs = [-4.9, -3.55, -2.2, -0.85, 0.5, 1.85, 3.25, 4.38, 4.92];
  for (const side of [-1, 1]) {
    for (let p = 0; p < pillarZs.length; p++) {
      const z = pillarZs[p];
      const pillar = CreateBox(
        `${prefix}-pillar-${side}-${p}`,
        { width: 0.09, height: 1.18, depth: 0.14 },
        scene,
      );
      pillar.parent = bodyRoot;
      pillar.position.set(side * 1.19, 2.38, z);
      trackAccent(pillar);
    }

    // Window strip along coach sides
    const winStartIdx = side < 0 ? 0 : 0;
    for (let w = winStartIdx; w < pillarZs.length - 1; w++) {
      // Skip left door bay between 3.25 and 4.38
      if (side < 0 && w === 6) continue;
      const zA = pillarZs[w];
      const zB = pillarZs[w + 1];
      const span = zB - zA - 0.12;
      const win = CreateBox(
        `${prefix}-win-${side}-${w}`,
        { width: 0.03, height: 1.02, depth: span },
        scene,
      );
      win.parent = bodyRoot;
      win.position.set(side * 1.19, 2.38, (zA + zB) * 0.5);
      win.material = mats.glassMat;
      allMeshes.push(win);
    }
  }

  // 3. Animated Folding Passenger Door (Front-Left Curbside Bay z = 3.35..4.30)
  const doorHeader = CreateBox(
    `${prefix}-door-header`,
    { width: 0.12, height: 0.2, depth: 1.08 },
    scene,
  );
  doorHeader.parent = bodyRoot;
  doorHeader.position.set(-1.2, 2.86, 3.82);
  trackPrimary(doorHeader);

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
    const leafFrame = CreateBox(
      `${prefix}-door-leaf-${leafIdx}`,
      { width: 0.06, height: 1.66, depth: 0.46 },
      scene,
    );
    leafFrame.parent = piv;
    leafFrame.position.set(0, 0, dir * 0.24);
    trackAccent(leafFrame);
    doorMeshes.push(leafFrame);

    const leafGlass = CreateBox(
      `${prefix}-door-glass-${leafIdx}`,
      { width: 0.03, height: 0.96, depth: 0.34 },
      scene,
    );
    leafGlass.parent = piv;
    leafGlass.position.set(0, 0.26, dir * 0.24);
    leafGlass.material = mats.glassMat;
    doorMeshes.push(leafGlass);
    allMeshes.push(leafGlass);
  }

  const busDoors: BusDoorUnit = {
    frontLeafPivot,
    rearLeafPivot,
    doorMeshes,
  };

  // Entry stairs & grab rail inside door
  for (let s = 0; s < 2; s++) {
    const step = CreateBox(
      `${prefix}-entry-step-${s}`,
      { width: 0.42, height: 0.06, depth: 0.96 },
      scene,
    );
    step.parent = bodyRoot;
    step.position.set(-0.98 + s * 0.16, 0.62 + s * 0.22, 3.82);
    step.material = mats.darkSteelMat;
    allMeshes.push(step);
  }

  // 4. Panoramic Front Windshield + Crack Overlay + Dual Wipers + Roof Shell
  const windshield = CreateBox(
    `${prefix}-windshield`,
    { width: 2.22, height: 1.16, depth: 0.03 },
    scene,
  );
  windshield.parent = bodyRoot;
  windshield.position.set(0, 2.34, 4.95);
  windshield.rotation.x = -0.09;
  windshield.material = mats.glassMat;
  allMeshes.push(windshield);

  const windshieldOverlay = createWindshieldCrackOverlay(
    scene,
    prefix,
    bodyRoot,
    2.18,
    1.08,
    new Vector3(0, 2.34, 4.975),
    -0.09,
    allMeshes,
  );

  const wipers: WiperUnit[] = [];
  for (const wx of [-0.56, 0.46]) {
    const piv = new TransformNode(`${prefix}-wiper-piv-${wx}`, scene);
    piv.parent = bodyRoot;
    piv.position.set(wx, 1.78, 5.02);
    piv.rotation.x = -0.09;

    const blade = CreateBox(
      `${prefix}-wiper-blade-${wx}`,
      { width: 0.028, height: 0.78, depth: 0.022 },
      scene,
    );
    blade.parent = piv;
    blade.position.set(0, 0.38, 0);
    blade.material = mats.rubberMat;
    allMeshes.push(blade);

    const restAngleRad = -1.46;
    piv.rotation.z = restAngleRad;
    wipers.push({
      pivot: piv,
      bladeMesh: blade,
      restAngleRad,
      sweepAngleRad: 1.44,
    });
  }

  const roofPanel = CreateBox(
    `${prefix}-roof`,
    { width: 2.42, height: 0.12, depth: 10.0 },
    scene,
  );
  roofPanel.parent = bodyRoot;
  roofPanel.position.set(0, 3.01, 0);
  trackPrimary(roofPanel);
  registerDeformableMesh(roofPanel, 'roof', 'chassis', deformableParts, 0.25);

  const frontDestinationHeader = CreateBox(
    `${prefix}-dest-board`,
    { width: 1.56, height: 0.18, depth: 0.08 },
    scene,
  );
  frontDestinationHeader.parent = bodyRoot;
  frontDestinationHeader.position.set(0, 2.98, 4.98);
  frontDestinationHeader.material = mats.darkSteelMat;
  allMeshes.push(frontDestinationHeader);

  // 5. Roof Luggage Rack, Spare Tire & Toggleable Roof Crates
  const rackBaseZ = -1.6;
  const rackLen = 5.4;
  for (const side of [-1, 1]) {
    const sideRail = CreateCylinder(
      `${prefix}-rack-rail-${side}`,
      { height: rackLen, diameter: 0.045, tessellation: 8 },
      scene,
    );
    sideRail.parent = bodyRoot;
    sideRail.rotation.x = Math.PI / 2;
    sideRail.position.set(side * 1.06, 3.22, rackBaseZ);
    sideRail.material = mats.darkSteelMat;
    allMeshes.push(sideRail);
  }
  for (const rz of [rackBaseZ - rackLen * 0.5, rackBaseZ + rackLen * 0.5]) {
    const endRail = CreateCylinder(
      `${prefix}-rack-end-${rz}`,
      { height: 2.12, diameter: 0.045, tessellation: 8 },
      scene,
    );
    endRail.parent = bodyRoot;
    endRail.rotation.z = Math.PI / 2;
    endRail.position.set(0, 3.22, rz);
    endRail.material = mats.darkSteelMat;
    allMeshes.push(endRail);
  }

  // Spare tire on roof rack
  const spareTire = CreateCylinder(
    `${prefix}-roof-spare`,
    { height: 0.3, diameter: 0.96, tessellation: 16 },
    scene,
  );
  spareTire.parent = bodyRoot;
  spareTire.position.set(-0.48, 3.22, -3.55);
  spareTire.material = mats.rubberMat;
  allMeshes.push(spareTire);

  const roofCrates: Mesh[] = [];
  for (let rc = 0; rc < 4; rc++) {
    const crate = CreateBox(
      `${prefix}-roof-crate-${rc}`,
      { width: 0.85, height: 0.38, depth: 0.92 },
      scene,
    );
    crate.parent = bodyRoot;
    crate.position.set(rc % 2 === 0 ? 0.52 : -0.46, 3.28, -2.2 + Math.floor(rc / 2) * 1.25);
    crate.material = mats.crateWoodMat;
    roofCrates.push(crate);
    allMeshes.push(crate);
  }

  // 6. Modeled Interior Cabin: Aisle, Passenger Seats & 34 Seated Passenger Meshes
  const aisleStrip = CreateBox(
    `${prefix}-aisle`,
    { width: 0.46, height: 0.02, depth: 7.4 },
    scene,
  );
  aisleStrip.parent = bodyRoot;
  aisleStrip.position.set(0, 1.15, -0.7);
  aisleStrip.material = mats.darkSteelMat;
  allMeshes.push(aisleStrip);

  // Driver modesty partition
  const partition = CreateBox(
    `${prefix}-driver-partition`,
    { width: 0.85, height: 1.05, depth: 0.05 },
    scene,
  );
  partition.parent = bodyRoot;
  partition.position.set(0.66, 1.66, 3.25);
  partition.material = mats.interiorTrimMat;
  allMeshes.push(partition);

  const passengerShirtMats = [
    createPbrMaterial(scene, `${prefix}-pax-mat-0`, '#b45309', 0.05, 0.85),
    createPbrMaterial(scene, `${prefix}-pax-mat-1`, '#1d4ed8', 0.05, 0.85),
    createPbrMaterial(scene, `${prefix}-pax-mat-2`, '#047857', 0.05, 0.85),
    createPbrMaterial(scene, `${prefix}-pax-mat-3`, '#7c2d12', 0.05, 0.85),
  ];
  const skinMat = createPbrMaterial(scene, `${prefix}-pax-skin`, '#c6865c', 0.02, 0.72);

  const passengerMeshes: Mesh[] = [];
  // 9 rows x 4 seats = 36 seat spots (first 34 occupied up to passengerCapacity=34)
  const seatXs = [-0.9, -0.46, 0.46, 0.9];
  for (let row = 0; row < 9; row++) {
    const z = 2.6 - row * 0.86;
    for (let col = 0; col < seatXs.length; col++) {
      const sx = seatXs[col];
      const seatBase = CreateBox(
        `${prefix}-pseat-c-${row}-${col}`,
        { width: 0.38, height: 0.1, depth: 0.4 },
        scene,
      );
      seatBase.parent = bodyRoot;
      seatBase.position.set(sx, 1.44, z);
      seatBase.material = mats.seatFabricMat;
      allMeshes.push(seatBase);

      const seatBack = CreateBox(
        `${prefix}-pseat-b-${row}-${col}`,
        { width: 0.38, height: 0.56, depth: 0.08 },
        scene,
      );
      seatBack.parent = bodyRoot;
      seatBack.position.set(sx, 1.74, z - 0.17);
      seatBack.material = mats.seatFabricMat;
      allMeshes.push(seatBack);

      if (passengerMeshes.length < spec.passengerCapacity) {
        const idx = passengerMeshes.length;
        const torso = CreateBox(
          `${prefix}-pax-torso-${idx}`,
          { width: 0.3, height: 0.44, depth: 0.2 },
          scene,
        );
        torso.parent = bodyRoot;
        torso.position.set(sx, 1.72, z);
        torso.material = passengerShirtMats[idx % passengerShirtMats.length];
        torso.isVisible = false;

        const head = CreateSphere(
          `${prefix}-pax-head-${idx}`,
          { diameter: 0.19, segments: 8 },
          scene,
        );
        head.parent = torso;
        head.position.set(0, 0.33, 0.02);
        head.material = skinMat;
        head.isVisible = false;

        passengerMeshes.push(torso);
        allMeshes.push(torso, head);
      }
    }
  }

  // 7. Driver Cockpit & LHD/RHD Dynamic Rig
  const dashFull = CreateBox(
    `${prefix}-dash-full`,
    { width: 2.2, height: 0.34, depth: 0.45 },
    scene,
  );
  dashFull.parent = bodyRoot;
  dashFull.position.set(0, 1.56, 4.78);
  dashFull.material = mats.interiorTrimMat;
  allMeshes.push(dashFull);

  const lhdXOffset = -0.66;
  const rhdXOffset = 0.66;
  const driverBaseY = 1.14;
  const driverBaseZ = 4.02;

  const seatGroup = new TransformNode(`${prefix}-driver-seat-grp`, scene);
  seatGroup.parent = bodyRoot;
  createDriverSeatAssembly(scene, prefix, seatGroup, mats, allMeshes);

  const dashClusterPivot = new TransformNode(`${prefix}-dash-cluster-piv`, scene);
  dashClusterPivot.parent = bodyRoot;
  const gauges = createDashboardWithNeedles(
    scene,
    prefix,
    dashClusterPivot,
    100,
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
  for (const px of [-0.14, 0, 0.14]) {
    const pedal = CreateBox(
      `${prefix}-pedal-${px}`,
      { width: 0.07, height: 0.14, depth: 0.03 },
      scene,
    );
    pedal.parent = pedalsPivot;
    pedal.position.set(px, 0.08, 0);
    pedal.rotation.x = -0.42;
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
    cabCameraOffset: new Vector3(0, 0.96, -0.32),
    cabLookOffset: new Vector3(0, -0.55, 8.0),
    seatGroup,
    steeringColumnPivot,
    steeringWheelPivot,
    dashClusterPivot,
    pedalsPivot,
    cabCameraAnchor,
    cabLookTarget,
  };

  // 8. Long-Arm Coach Side Mirrors & Interior Mirror
  const mirrors: MirrorUnit[] = [
    createMirrorUnit(
      scene,
      prefix,
      'left',
      bodyRoot,
      new Vector3(-1.38, 2.22, 4.92),
      -0.22,
      0.2,
      0.42,
      true,
      mats,
      allMeshes,
    ),
    createMirrorUnit(
      scene,
      prefix,
      'right',
      bodyRoot,
      new Vector3(1.38, 2.22, 4.92),
      0.22,
      0.2,
      0.42,
      true,
      mats,
      allMeshes,
    ),
    createMirrorUnit(
      scene,
      prefix,
      'interior',
      bodyRoot,
      new Vector3(0, 2.74, 4.78),
      0,
      0.28,
      0.09,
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

  // 9. Lights
  const headlightEmissiveMeshes: Mesh[] = [];
  const headlightSpots: SpotLight[] = [];
  const leftSignalMeshes: Mesh[] = [];
  const rightSignalMeshes: Mesh[] = [];
  const tailBrakeMeshes: Mesh[] = [];
  const reverseLightMeshes: Mesh[] = [];
  const markerLightMeshes: Mesh[] = [];

  for (const side of [-1, 1]) {
    const hl = CreateBox(
      `${prefix}-hl-${side}`,
      { width: 0.28, height: 0.16, depth: 0.08 },
      scene,
    );
    hl.parent = bodyRoot;
    hl.position.set(side * 0.9, 1.08, 5.05);
    hl.material = mats.headlightMat;
    headlightEmissiveMeshes.push(hl);
    allMeshes.push(hl);

    const spot = createHeadlightSpotlight(
      scene,
      `${prefix}-hl-spot-${side}`,
      bodyRoot,
      new Vector3(side * 0.9, 1.08, 5.14),
    );
    headlightSpots.push(spot);

    const fSig = CreateBox(
      `${prefix}-fsig-${side}`,
      { width: 0.14, height: 0.1, depth: 0.08 },
      scene,
    );
    fSig.parent = bodyRoot;
    fSig.position.set(side * 1.1, 1.08, 5.04);
    fSig.material = side < 0 ? mats.leftSignalMat : mats.rightSignalMat;
    if (side < 0) leftSignalMeshes.push(fSig);
    else rightSignalMeshes.push(fSig);
    allMeshes.push(fSig);

    const tail = CreateBox(
      `${prefix}-tail-${side}`,
      { width: 0.24, height: 0.14, depth: 0.06 },
      scene,
    );
    tail.parent = bodyRoot;
    tail.position.set(side * 0.96, 1.12, -5.04);
    tail.material = mats.brakeMat;
    tailBrakeMeshes.push(tail);
    allMeshes.push(tail);

    const rev = CreateBox(
      `${prefix}-rev-${side}`,
      { width: 0.14, height: 0.11, depth: 0.06 },
      scene,
    );
    rev.parent = bodyRoot;
    rev.position.set(side * 0.72, 1.12, -5.04);
    rev.material = mats.reverseMat;
    reverseLightMeshes.push(rev);
    allMeshes.push(rev);

    const rSig = CreateBox(
      `${prefix}-rsig-${side}`,
      { width: 0.14, height: 0.14, depth: 0.06 },
      scene,
    );
    rSig.parent = bodyRoot;
    rSig.position.set(side * 1.14, 1.12, -5.04);
    rSig.material = side < 0 ? mats.leftSignalMat : mats.rightSignalMat;
    if (side < 0) leftSignalMeshes.push(rSig);
    else rightSignalMeshes.push(rSig);
    allMeshes.push(rSig);
  }

  for (const mx of [-0.95, 0, 0.95]) {
    const marker = CreateBox(
      `${prefix}-marker-${mx}`,
      { width: 0.12, height: 0.06, depth: 0.08 },
      scene,
    );
    marker.parent = bodyRoot;
    marker.position.set(mx, 3.06, 4.96);
    marker.material = mats.markerMat;
    markerLightMeshes.push(marker);
    allMeshes.push(marker);
  }

  // 10. 2-Axle 4x4 Wheel & Suspension Assemblies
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

  // 11. Camera Anchors
  const makeAnchor = (name: string, pos: Vector3): TransformNode => {
    const node = new TransformNode(name, scene);
    node.parent = bodyRoot;
    node.position.copyFrom(pos);
    return node;
  };

  const cameraAnchors: Record<CameraMode, TransformNode> = {
    chase: makeAnchor(`${prefix}-cam-chase`, new Vector3(1.25, 7.2, -14.5)),
    cab: cabCameraAnchor,
    hood: makeAnchor(`${prefix}-cam-hood`, new Vector3(0, 2.05, 5.12)),
    passenger: makeAnchor(prefix + '-cam-passenger', new Vector3(0, 2.1, -2.5)),
    wheel: makeAnchor(prefix + '-cam-wheel', new Vector3(2.15, 0.95, spec.axles[0].zOffsetM - 1.5)),
    orbit: makeAnchor(`${prefix}-cam-orbit`, new Vector3(6.2, 3.4, -6.5)),
  };

  const cameraLookTargets: Record<CameraMode, TransformNode> = {
    chase: makeAnchor(`${prefix}-look-chase`, new Vector3(0, 1.6, 5.0)),
    cab: cabLookTarget,
    hood: makeAnchor(`${prefix}-look-hood`, new Vector3(0, 1.5, 20.0)),
    passenger: makeAnchor(prefix + '-look-passenger', new Vector3(0.18, 1.85, 3)),
    wheel: makeAnchor(prefix + '-look-wheel', new Vector3(1, 0.58, spec.axles[0].zOffsetM)),
    orbit: makeAnchor(`${prefix}-look-orbit`, new Vector3(0, 1.6, 0)),
  };

  const setDriveHand = (hand: DriveHand): void => {
    const x = hand === 'LHD' ? driverRig.lhdXOffset : driverRig.rhdXOffset;
    driverRig.seatGroup.position.set(x, driverRig.baseY, driverRig.baseZ);
    driverRig.steeringColumnPivot.position.set(x, driverRig.baseY + 0.55, driverRig.baseZ + 0.38);
    driverRig.dashClusterPivot.position.set(x, driverRig.baseY + 0.72, driverRig.baseZ + 0.66);
    driverRig.pedalsPivot.position.set(x, driverRig.baseY + 0.04, driverRig.baseZ + 0.58);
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
      roofCrates[i].isVisible = i < visible;
    }
  };

  const setPassengerCount = (count: number): void => {
    const clamped = Math.max(0, Math.min(passengerMeshes.length, Math.round(count)));
    for (let i = 0; i < passengerMeshes.length; i++) {
      const torso = passengerMeshes[i];
      const vis = i < clamped;
      torso.isVisible = vis;
      for (const child of torso.getChildMeshes()) {
        child.isVisible = vis;
      }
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
