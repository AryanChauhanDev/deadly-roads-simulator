import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { AxleSpec, DamageComponentId } from '../schemas/index.ts';
import type {
  DashboardGauges,
  DeformablePart,
  MirrorUnit,
  WheelAssembly,
  WindshieldCrackOverlay,
} from './VehicleMeshTypes.ts';

export interface SharedVehicleMaterials {
  primaryMat: PBRMaterial;
  accentMat: PBRMaterial;
  chassisSteelMat: PBRMaterial;
  chromeMat: PBRMaterial;
  darkSteelMat: PBRMaterial;
  rubberMat: PBRMaterial;
  alloyRimMat: PBRMaterial;
  glassMat: PBRMaterial;
  interiorTrimMat: PBRMaterial;
  seatFabricMat: PBRMaterial;
  crateWoodMat: PBRMaterial;
  headlightMat: StandardMaterial;
  brakeMat: StandardMaterial;
  reverseMat: StandardMaterial;
  leftSignalMat: StandardMaterial;
  rightSignalMat: StandardMaterial;
  markerMat: StandardMaterial;
}

export function hexToColor3(hex: string, fallback = new Color3(0.85, 0.47, 0.02)): Color3 {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length !== 6) return fallback;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return new Color3(r / 255, g / 255, b / 255).toLinearSpace();
}

export function createPbrMaterial(
  scene: Scene,
  name: string,
  hex: string,
  metallic: number,
  roughness: number,
  alpha = 1.0,
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoColor = hexToColor3(hex);
  mat.metallic = metallic;
  mat.roughness = roughness;
  if (alpha < 1.0) {
    mat.alpha = alpha;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  }
  return mat;
}

export function createEmissiveMaterial(
  scene: Scene,
  name: string,
  diffuse: Color3,
  emissive: Color3,
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = diffuse;
  mat.emissiveColor = emissive;
  mat.specularColor = new Color3(0.3, 0.3, 0.3);
  return mat;
}

export function createSharedVehicleMaterials(
  scene: Scene,
  prefix: string,
  primaryHex: string,
  accentHex: string,
): SharedVehicleMaterials {
  return {
    primaryMat: createPbrMaterial(scene, `${prefix}-primary`, primaryHex, 0.23, 0.29),
    accentMat: createPbrMaterial(scene, `${prefix}-accent`, accentHex, 0.28, 0.55),
    chassisSteelMat: createPbrMaterial(scene, `${prefix}-chassis`, '#1e2229', 0.65, 0.62),
    chromeMat: createPbrMaterial(scene, `${prefix}-chrome`, '#cbd5e1', 0.92, 0.16),
    darkSteelMat: createPbrMaterial(scene, `${prefix}-dark-steel`, '#2a303a', 0.55, 0.55),
    rubberMat: createPbrMaterial(scene, `${prefix}-rubber`, '#17191d', 0.05, 0.88),
    alloyRimMat: createPbrMaterial(scene, `${prefix}-rim`, '#94a3b8', 0.78, 0.32),
    glassMat: createPbrMaterial(scene, `${prefix}-glass`, '#1a2d3d', 0.12, 0.08, 0.32),
    interiorTrimMat: createPbrMaterial(scene, `${prefix}-interior`, '#191d24', 0.08, 0.78),
    seatFabricMat: createPbrMaterial(scene, `${prefix}-seat`, '#2b313c', 0.04, 0.86),
    crateWoodMat: createPbrMaterial(scene, `${prefix}-crate`, '#8b5e34', 0.05, 0.82),
    headlightMat: createEmissiveMaterial(
      scene,
      `${prefix}-headlight`,
      new Color3(0.95, 0.95, 0.88),
      new Color3(0.25, 0.25, 0.22),
    ),
    brakeMat: createEmissiveMaterial(
      scene,
      `${prefix}-brake`,
      new Color3(0.65, 0.08, 0.08),
      new Color3(0.18, 0.02, 0.02),
    ),
    reverseMat: createEmissiveMaterial(
      scene,
      `${prefix}-reverse`,
      new Color3(0.85, 0.88, 0.92),
      new Color3(0.05, 0.05, 0.05),
    ),
    leftSignalMat: createEmissiveMaterial(
      scene,
      `${prefix}-sig-left`,
      new Color3(0.92, 0.52, 0.05),
      new Color3(0.08, 0.04, 0.0),
    ),
    rightSignalMat: createEmissiveMaterial(
      scene,
      `${prefix}-sig-right`,
      new Color3(0.92, 0.52, 0.05),
      new Color3(0.08, 0.04, 0.0),
    ),
    markerMat: createEmissiveMaterial(
      scene,
      `${prefix}-marker`,
      new Color3(0.96, 0.62, 0.08),
      new Color3(0.55, 0.32, 0.04),
    ),
  };
}

export function registerDeformableMesh(
  mesh: Mesh,
  id: string,
  component: DamageComponentId,
  outList: DeformablePart[],
  bendSensitivity = 0.25,
): void {
  mesh.markVerticesDataAsUpdatable(VertexBuffer.PositionKind, true);
  const rawPos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!rawPos) return;
  const snapshot = new Float32Array(rawPos);
  outList.push({
    id,
    mesh,
    originalPositions: snapshot,
    originalLocalPos: mesh.position.clone(),
    originalLocalRot: mesh.rotation.clone(),
    bendSensitivity,
    associatedComponent: component,
  });
}

export function createDetailedWheelAssembly(
  scene: Scene,
  prefix: string,
  axleIndex: number,
  axle: AxleSpec,
  side: 'left' | 'right',
  chassisRoot: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): WheelAssembly {
  const sideSign = side === 'left' ? -1 : 1;
  const halfTrack = axle.trackWidthM * 0.5;
  const hubY = axle.wheelRadiusM;
  const baseLocalPos = new Vector3(sideSign * halfTrack, hubY, axle.zOffsetM);

  const suspensionArmPivot = new TransformNode(`${prefix}-susp-a${axleIndex}-${side}`, scene);
  suspensionArmPivot.parent = chassisRoot;
  suspensionArmPivot.position.set(sideSign * (halfTrack - 0.32), hubY + 0.24, axle.zOffsetM);

  // Suspension strut & control arm
  const arm = CreateBox(
    `${prefix}-susp-arm-a${axleIndex}-${side}`,
    { width: 0.34, height: 0.07, depth: 0.1 },
    scene,
  );
  arm.parent = suspensionArmPivot;
  arm.position.set(sideSign * 0.16, -0.14, 0);
  arm.rotation.z = sideSign * -0.28;
  arm.material = mats.darkSteelMat;
  allMeshes.push(arm);

  const shock = CreateCylinder(
    `${prefix}-shock-a${axleIndex}-${side}`,
    { height: axle.suspensionRestLengthM * 0.95, diameter: 0.085, tessellation: 10 },
    scene,
  );
  shock.parent = suspensionArmPivot;
  shock.position.set(sideSign * 0.08, 0.02, 0.09);
  shock.rotation.z = sideSign * 0.14;
  shock.material = mats.accentMat;
  allMeshes.push(shock);

  const steerPivot = new TransformNode(`${prefix}-steer-a${axleIndex}-${side}`, scene);
  steerPivot.parent = chassisRoot;
  steerPivot.position.copyFrom(baseLocalPos);

  const wheelSpinPivot = new TransformNode(`${prefix}-spin-a${axleIndex}-${side}`, scene);
  wheelSpinPivot.parent = steerPivot;

  const wheelMeshes: Mesh[] = [];
  const rubber: Mesh[] = [];
  const chrome: Mesh[] = [];
  const tireCount = axle.dualTires ? 2 : 1;
  const singleTireWidth = axle.dualTires ? axle.wheelWidthM * 0.46 : axle.wheelWidthM;
  const dualGap = axle.dualTires ? singleTireWidth * 0.56 : 0;

  // Brake drum
  const drum = CreateCylinder(
    `${prefix}-drum-a${axleIndex}-${side}`,
    {
      height: singleTireWidth * 0.65,
      diameter: axle.wheelRadiusM * 1.05,
      tessellation: 14,
    },
    scene,
  );
  drum.parent = wheelSpinPivot;
  drum.rotation.z = Math.PI / 2;
  drum.position.x = -sideSign * (singleTireWidth * 0.28);
  drum.material = mats.darkSteelMat;
  wheelMeshes.push(drum);
  allMeshes.push(drum);

  for (let t = 0; t < tireCount; t++) {
    const xOff =
      tireCount === 1 ? 0 : sideSign * (t === 0 ? -dualGap : dualGap);

    const tire = CreateCylinder(
      `${prefix}-tire-a${axleIndex}-${side}-${t}`,
      {
        height: singleTireWidth,
        diameter: axle.wheelRadiusM * 1.94,
        tessellation: 20,
      },
      scene,
    );
    tire.rotation.z = Math.PI / 2;
    tire.position.x = xOff;
    tire.material = mats.rubberMat;
    rubber.push(tire);

    // Sculpted deep-lug off-road tread blocks around circumference
    const lugCount = 24;
    for (let l = 0; l < lugCount; l++) {
      const ang = (l / lugCount) * Math.PI * 2;
      const tread = CreateBox(
        `${prefix}-tread-a${axleIndex}-${side}-${t}-${l}`,
        {
          width: singleTireWidth * 0.88,
          height: 0.045,
          depth: 0.085,
        },
        scene,
      );
      tread.position.set(
        xOff,
        Math.cos(ang) * (axle.wheelRadiusM - 0.015),
        Math.sin(ang) * (axle.wheelRadiusM - 0.015),
      );
      tread.rotation.x = ang;
      tread.material = mats.rubberMat;
      rubber.push(tread);
    }

    // Rim + hubcap on outer tire
    if (t === tireCount - 1) {
      const rim = CreateCylinder(
        `${prefix}-rim-a${axleIndex}-${side}`,
        {
          height: singleTireWidth * 0.55,
          diameter: axle.wheelRadiusM * 1.12,
          tessellation: 16,
        },
        scene,
      );
      rim.parent = wheelSpinPivot;
      rim.rotation.z = Math.PI / 2;
      rim.position.x = xOff + sideSign * (singleTireWidth * 0.25);
      rim.material = mats.alloyRimMat;
      wheelMeshes.push(rim);
      allMeshes.push(rim);

      const hub = CreateCylinder(
        `${prefix}-hub-a${axleIndex}-${side}`,
        {
          height: 0.09,
          diameter: axle.wheelRadiusM * 0.42,
          tessellation: 12,
        },
        scene,
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.x = xOff + sideSign * (singleTireWidth * 0.48);
      hub.material = mats.chromeMat;
      chrome.push(hub);

      const lugBoltCount = 8;
      for (let b = 0; b < lugBoltCount; b++) {
        const bAng = (b / lugBoltCount) * Math.PI * 2;
        const lug = CreateCylinder(
          `${prefix}-lug-a${axleIndex}-${side}-${b}`,
          { height: 0.04, diameter: 0.032, tessellation: 6 },
          scene,
        );
        lug.rotation.z = Math.PI / 2;
        lug.position.set(
          xOff + sideSign * (singleTireWidth * 0.49),
          Math.cos(bAng) * (axle.wheelRadiusM * 0.36),
          Math.sin(bAng) * (axle.wheelRadiusM * 0.36),
        );
        lug.material = mats.chromeMat;
        chrome.push(lug);
      }
    }
  }

  // Merge in wheel space before parenting so the chassis transform is applied once.
  for (const parts of [rubber, chrome]) {
    const merged = Mesh.MergeMeshes(parts, true);
    for (const mesh of merged ? [merged] : parts) {
      mesh.parent = wheelSpinPivot;
      wheelMeshes.push(mesh);
      allMeshes.push(mesh);
    }
  }

  return {
    axleIndex,
    side,
    isSteerable: axle.steerable,
    isDriven: axle.driven,
    dualTires: axle.dualTires,
    wheelRadiusM: axle.wheelRadiusM,
    suspensionRestLengthM: axle.suspensionRestLengthM,
    baseLocalPos,
    suspensionArmPivot,
    steerPivot,
    wheelSpinPivot,
    wheelMeshes,
  };
}

export function createDashboardWithNeedles(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  maxSpeedKmh: number,
  redlineRpm: number,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): DashboardGauges {
  const binnacle = CreateBox(
    `${prefix}-dash-binnacle`,
    { width: 0.68, height: 0.22, depth: 0.22 },
    scene,
  );
  binnacle.parent = parent;
  binnacle.position.set(0, 0.02, 0.06);
  binnacle.material = mats.interiorTrimMat;
  allMeshes.push(binnacle);

  const visor = CreateBox(
    `${prefix}-dash-visor`,
    { width: 0.7, height: 0.03, depth: 0.26 },
    scene,
  );
  visor.parent = parent;
  visor.position.set(0, 0.135, 0.04);
  visor.material = mats.interiorTrimMat;
  allMeshes.push(visor);

  const dashFaceTexture = new DynamicTexture(
    `${prefix}-dash-tex`,
    { width: 1536, height: 576 },
    scene,
    true,
  );
  const ctx = dashFaceTexture.getContext() as unknown as CanvasRenderingContext2D;
  ctx.scale(3, 3);
  ctx.fillStyle = '#090e12';
  ctx.fillRect(0, 0, 512, 192);

  const drawDial = (cx: number, cy: number, r: number, label: string, max: number, steps: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, (192 * 0.62) / (512 * 0.2));
    for (const [radius, color] of [[r + 4, '#87919a'], [r + 2, '#20282f'], [r, '#081116']] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px sans-serif';
    for (let i = 0; i <= Math.floor(steps) * 4; i++) {
      const fraction = i / (steps * 4);
      const a = Math.PI * (0.75 + fraction * 1.5);
      const x = Math.cos(a), y = Math.sin(a);
      const major = i % 4 === 0;
      ctx.strokeStyle = label === 'RPM' && fraction >= 0.85 ? '#ff623e' : '#e2eee9';
      ctx.lineWidth = major ? 2.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x * (r - 2), y * (r - 2));
      ctx.lineTo(x * (r - (major ? 10 : 6)), y * (r - (major ? 10 : 6)));
      ctx.stroke();
      if (major && r > 40 && (i % 8 === 0 || fraction === 1)) {
        ctx.fillStyle = '#edf8f6';
        ctx.fillText(String(Math.round(max * fraction)), x * (r - 23), y * (r - 23));
      }
    }
    ctx.fillStyle = '#ffca79';
    ctx.fillText(label, 0, r * 0.56);
    ctx.restore();
  };

  drawDial(112, 96, 71, 'km/h', maxSpeedKmh, maxSpeedKmh / 10);
  drawDial(268, 96, 71, 'RPM', redlineRpm, redlineRpm / 200);
  drawDial(393, 58, 40, 'PSI', 1, 4);
  drawDial(462, 131, 40, 'FUEL', 1, 4);
  dashFaceTexture.update();

  const dashFaceMat = new StandardMaterial(`${prefix}-dash-face-mat`, scene);
  dashFaceMat.diffuseTexture = dashFaceTexture;
  dashFaceMat.emissiveTexture = dashFaceTexture;
  dashFaceMat.emissiveColor = new Color3(0.85, 0.85, 0.85);
  dashFaceMat.disableLighting = true;

  const facePlane = CreatePlane(
    `${prefix}-dash-face`,
    { width: 0.62, height: 0.2 },
    scene,
  );
  facePlane.parent = parent;
  facePlane.position.set(0, 0.025, -0.055);
  // Babylon planes already face -Z in this scene.
  facePlane.material = dashFaceMat;
  allMeshes.push(facePlane);

  const needleMat = createEmissiveMaterial(
    scene,
    `${prefix}-needle-mat`,
    new Color3(0.98, 0.45, 0.08),
    new Color3(0.95, 0.35, 0.05),
  );

  const makeNeedle = (id: string, x: number, y: number, len: number): TransformNode => {
    const pivot = new TransformNode(`${prefix}-needle-${id}`, scene);
    pivot.parent = parent;
    pivot.position.set(x, y, -0.062);

    const bar = CreateBox(
      `${prefix}-needle-bar-${id}`,
      { width: 0.008, height: len, depth: 0.006 },
      scene,
    );
    bar.parent = pivot;
    bar.position.set(0, len * 0.42, 0);
    bar.material = needleMat;
    allMeshes.push(bar);
    return pivot;
  };

  const dialNeedle = (name: string, x: number, y: number, length: number) =>
    makeNeedle(name, (x / 512 - 0.5) * 0.62, 0.025 + (0.5 - y / 192) * 0.2, length);
  const speedNeedle = dialNeedle('speed', 112, 96, 0.08);
  const rpmNeedle = dialNeedle('rpm', 268, 96, 0.08);
  const airPsiNeedle = dialNeedle('air', 393, 58, 0.043);
  const fuelNeedle = dialNeedle('fuel', 462, 131, 0.043);

  const warningLampMat = createEmissiveMaterial(
    scene,
    `${prefix}-warn-lamp`,
    new Color3(0.3, 0.05, 0.05),
    new Color3(0.05, 0.0, 0.0),
  );
  const warningLampMesh = CreateBox(
    `${prefix}-warn-lamp-mesh`,
    { width: 0.032, height: 0.018, depth: 0.01 },
    scene,
  );
  warningLampMesh.parent = parent;
  warningLampMesh.position.set(-0.08, 0.085, -0.06);
  warningLampMesh.material = warningLampMat;
  allMeshes.push(warningLampMesh);

  return {
    speedNeedle,
    rpmNeedle,
    airPsiNeedle,
    fuelNeedle,
    warningLampMesh,
    warningLampMat,
    dashFaceMat,
    dashFaceTexture,
  };
}

export function createSteeringWheelAssembly(
  scene: Scene,
  prefix: string,
  columnPivot: TransformNode,
  wheelPivot: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): void {
  const column = CreateCylinder(
    `${prefix}-steer-col`,
    { height: 0.46, diameter: 0.065, tessellation: 10 },
    scene,
  );
  column.parent = columnPivot;
  column.position.set(0, -0.18, 0);
  column.material = mats.darkSteelMat;
  allMeshes.push(column);

  const rim = CreateTorus(
    `${prefix}-steer-rim`,
    { diameter: 0.42, thickness: 0.034, tessellation: 40 },
    scene,
  );
  rim.parent = wheelPivot;
  rim.material = mats.rubberMat;
  allMeshes.push(rim);

  const hub = CreateCylinder(
    `${prefix}-steer-hub`,
    { height: 0.05, diameter: 0.11, tessellation: 12 },
    scene,
  );
  hub.parent = wheelPivot;
  hub.material = mats.interiorTrimMat;
  allMeshes.push(hub);

  const spokeAngles = [-Math.PI * 0.5, Math.PI * 0.96, Math.PI * 0.04];
  for (let i = 0; i < spokeAngles.length; i++) {
    const a = spokeAngles[i];
    const spoke = CreateBox(
      `${prefix}-steer-spoke-${i}`,
      { width: 0.03, height: 0.022, depth: 0.19 },
      scene,
    );
    spoke.parent = wheelPivot;
    spoke.position.set(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1);
    spoke.rotation.y = -a + Math.PI / 2;
    spoke.material = mats.accentMat;
    allMeshes.push(spoke);
  }
}

export function createDriverSeatAssembly(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): void {
  const ped = CreateBox(`${prefix}-seat-ped`, { width: 0.34, height: 0.24, depth: 0.36 }, scene);
  ped.parent = parent;
  ped.position.set(0, 0.12, 0);
  ped.material = mats.darkSteelMat;
  allMeshes.push(ped);

  const cushion = CreateBox(`${prefix}-seat-cush`, { width: 0.48, height: 0.11, depth: 0.48 }, scene);
  cushion.parent = parent;
  cushion.position.set(0, 0.28, 0.02);
  cushion.material = mats.seatFabricMat;
  allMeshes.push(cushion);

  const back = CreateBox(`${prefix}-seat-back`, { width: 0.46, height: 0.62, depth: 0.1 }, scene);
  back.parent = parent;
  back.position.set(0, 0.6, -0.2);
  back.rotation.x = -0.14;
  back.material = mats.seatFabricMat;
  allMeshes.push(back);

  const headrest = CreateBox(`${prefix}-seat-head`, { width: 0.24, height: 0.18, depth: 0.08 }, scene);
  headrest.parent = parent;
  headrest.position.set(0, 0.96, -0.25);
  headrest.material = mats.seatFabricMat;
  allMeshes.push(headrest);
}

export function createMirrorUnit(
  scene: Scene,
  prefix: string,
  id: 'left' | 'right' | 'interior',
  parent: TransformNode,
  pos: Vector3,
  yawRad: number,
  width: number,
  height: number,
  withBracket: boolean,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): MirrorUnit {
  const pivot = new TransformNode(`${prefix}-mirror-piv-${id}`, scene);
  pivot.parent = parent;
  pivot.position.copyFrom(pos);
  pivot.rotation.y = yawRad;

  if (withBracket) {
    const sideSign = id === 'left' ? 1 : -1;
    const arm = CreateCylinder(
      `${prefix}-mirror-arm-${id}`,
      { height: 0.26, diameter: 0.026, tessellation: 8 },
      scene,
    );
    arm.parent = pivot;
    arm.rotation.z = Math.PI / 2;
    arm.position.set(sideSign * 0.12, 0.05, 0.02);
    arm.material = mats.darkSteelMat;
    allMeshes.push(arm);
  }

  const housing = CreateBox(
    `${prefix}-mirror-housing-${id}`,
    { width: width + 0.03, height: height + 0.03, depth: 0.045 },
    scene,
  );
  housing.parent = pivot;
  housing.material = mats.darkSteelMat;
  allMeshes.push(housing);

  const reflectiveMaterial = createPbrMaterial(
    scene,
    `${prefix}-mirror-glass-${id}`,
    '#94a3b8',
    0.96,
    0.05,
  );

  const rttMaterial = new StandardMaterial(`${prefix}-mirror-rtt-mat-${id}`, scene);
  rttMaterial.disableLighting = true;
  rttMaterial.emissiveColor = new Color3(1, 1, 1);

  const mirrorPane = CreatePlane(
    `${prefix}-mirror-pane-${id}`,
    { width, height },
    scene,
  );
  mirrorPane.parent = pivot;
  mirrorPane.position.set(0, 0, -0.024);
  // Mirror faces rearward (-Z) toward driver; uScale=-1 flips reflection horizontally
  mirrorPane.rotation.y = Math.PI;
  mirrorPane.scaling.x = -1;
  mirrorPane.material = reflectiveMaterial;
  allMeshes.push(mirrorPane);

  const cameraAnchor = new TransformNode(`${prefix}-mirror-cam-${id}`, scene);
  cameraAnchor.parent = pivot;
  cameraAnchor.position.set(0, 0, -0.05);

  const lookTarget = new TransformNode(`${prefix}-mirror-target-${id}`, scene);
  lookTarget.parent = pivot;
  lookTarget.position.set(id === 'left' ? -0.45 : id === 'right' ? 0.45 : 0, -0.15, -14);

  return {
    id,
    mesh: mirrorPane,
    cameraAnchor,
    lookTarget,
    renderTarget: null,
    reflectiveMaterial,
    rttMaterial,
    currentWidth: 0,
    currentHeight: 0,
  };
}

export function createWindshieldCrackOverlay(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  width: number,
  height: number,
  pos: Vector3,
  tiltX: number,
  allMeshes: Mesh[],
): WindshieldCrackOverlay {
  const tex = new DynamicTexture(
    `${prefix}-crack-tex`,
    { width: 512, height: 256 },
    scene,
    true,
  );
  tex.hasAlpha = true;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 512, 256);
  tex.update();

  const mat = new StandardMaterial(`${prefix}-crack-mat`, scene);
  mat.diffuseTexture = tex;
  mat.opacityTexture = tex;
  mat.emissiveColor = new Color3(0.85, 0.9, 0.95);
  mat.disableLighting = true;
  mat.backFaceCulling = false;

  const plane = CreatePlane(`${prefix}-windshield-crack`, { width, height }, scene);
  plane.parent = parent;
  plane.position.copyFrom(pos);
  plane.rotation.x = tiltX;
  plane.material = mat;
  plane.isPickable = false;
  allMeshes.push(plane);

  return {
    mesh: plane,
    texture: tex,
    material: mat,
    lastCrackLevel: 0,
  };
}

export function createHeadlightSpotlight(
  scene: Scene,
  name: string,
  parent: TransformNode,
  localPos: Vector3,
): SpotLight {
  const spot = new SpotLight(
    name,
    localPos,
    new Vector3(0, -0.09, 1).normalize(),
    Math.PI * 0.34,
    2.2,
    scene,
  );
  spot.parent = parent;
  spot.range = 85;
  spot.intensity = 0;
  spot.diffuse = new Color3(1.0, 0.95, 0.84);
  return spot;
}
