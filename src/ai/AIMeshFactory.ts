import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { FleetVehicle } from '../fleet/catalog.ts';
import type { GlbInstance } from '../fleet/GlbVehicleLoader.ts';
import type { AIConfigSpec, WildlifeSpecies } from '../schemas/index.ts';

export type AIFleetTemplate = AIConfigSpec['fleetTemplates'][number];

export interface IAiGlbVisualAdapter {
  requestSwapForBundle(
    agentId: string,
    template: AIFleetTemplate,
    bundle: AIVehicleMeshBundle,
  ): Promise<boolean>;
}

export interface AIVehicleMeshBundle {
  root: TransformNode;
  wheelPivots: TransformNode[];
  frontSteerPivots: TransformNode[];
  wheelRadiusM: number;
  headlightMaterials: PBRMaterial[];
  brakeLightMaterials: PBRMaterial[];
  reverseLightMaterials: PBRMaterial[];
  hazardLightMaterials: PBRMaterial[];
  meshes: Mesh[];
  materials: PBRMaterial[];
  visualMode: 'procedural' | 'glb';
  glbFleetId: string | null;
  isDisposed(): boolean;
  swapToGlb(
    glb: GlbInstance,
    fleet: FleetVehicle,
    options?: { forwardYawOffsetRad?: number },
  ): boolean;
  dispose(): void;
}

export interface ArticulatedCreatureBundle {
  root: TransformNode;
  limbs: TransformNode[];
  headPivot: TransformNode;
  meshes: Mesh[];
  materials: PBRMaterial[];
  dispose(): void;
}

function hexToColor3(hex: string): Color3 {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return new Color3(0.7, 0.45, 0.15);
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return new Color3(
    Number.isFinite(r) ? r : 0.7,
    Number.isFinite(g) ? g : 0.45,
    Number.isFinite(b) ? b : 0.15,
  );
}

function makePBR(
  name: string,
  scene: Scene,
  albedo: Color3,
  metallic: number,
  roughness: number,
  materials: PBRMaterial[],
  emissive?: Color3,
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoColor = albedo;
  mat.metallic = metallic;
  mat.roughness = roughness;
  if (emissive) {
    mat.emissiveColor = emissive;
  }
  materials.push(mat);
  return mat;
}

function createBoxPart(
  name: string,
  scene: Scene,
  parent: TransformNode,
  size: { x: number; y: number; z: number },
  pos: { x: number; y: number; z: number },
  mat: PBRMaterial,
  meshes: Mesh[],
  rotX = 0,
): Mesh {
  const mesh = MeshBuilder.CreateBox(
    name,
    { width: size.x, height: size.y, depth: size.z },
    scene,
  );
  mesh.parent = parent;
  mesh.position.set(pos.x, pos.y, pos.z);
  if (rotX !== 0) {
    mesh.rotation.x = rotX;
  }
  mesh.material = mat;
  mesh.receiveShadows = true;
  meshes.push(mesh);
  return mesh;
}

function createCylinderPart(
  name: string,
  scene: Scene,
  parent: TransformNode,
  diameter: number,
  height: number,
  pos: { x: number; y: number; z: number },
  mat: PBRMaterial,
  meshes: Mesh[],
  tessellation = 14,
  rotZ = 0,
  rotX = 0,
): Mesh {
  const mesh = MeshBuilder.CreateCylinder(
    name,
    { diameter, height, tessellation },
    scene,
  );
  mesh.parent = parent;
  mesh.position.set(pos.x, pos.y, pos.z);
  mesh.rotation.z = rotZ;
  mesh.rotation.x = rotX;
  mesh.material = mat;
  mesh.receiveShadows = true;
  meshes.push(mesh);
  return mesh;
}

function buildWheelAssembly(
  prefix: string,
  scene: Scene,
  parent: TransformNode,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  dual: boolean,
  tireMat: PBRMaterial,
  rimMat: PBRMaterial,
  hubMat: PBRMaterial,
  meshes: Mesh[],
): { steerPivot: TransformNode; spinPivot: TransformNode } {
  const steerPivot = new TransformNode(`${prefix}-steer`, scene);
  steerPivot.parent = parent;
  steerPivot.position.set(x, y, z);

  const spinPivot = new TransformNode(`${prefix}-spin`, scene);
  spinPivot.parent = steerPivot;

  const sideSign = x >= 0 ? 1 : -1;
  const offsets = dual ? [0, -sideSign * (width * 0.56)] : [0];

  for (let i = 0; i < offsets.length; i++) {
    const ox = offsets[i];
    const singleW = dual ? width * 0.48 : width;
    createCylinderPart(
      `${prefix}-tire-${i}`,
      scene,
      spinPivot,
      radius * 2,
      singleW,
      { x: ox, y: 0, z: 0 },
      tireMat,
      meshes,
      16,
      Math.PI * 0.5,
    );
    createCylinderPart(
      `${prefix}-rim-${i}`,
      scene,
      spinPivot,
      radius * 1.12,
      singleW + 0.02,
      { x: ox, y: 0, z: 0 },
      rimMat,
      meshes,
      12,
      Math.PI * 0.5,
    );
  }

  createCylinderPart(
    `${prefix}-hub`,
    scene,
    spinPivot,
    radius * 0.42,
    (dual ? width * 1.1 : width) + 0.05,
    { x: 0, y: 0, z: 0 },
    hubMat,
    meshes,
    10,
    Math.PI * 0.5,
  );

  return { steerPivot, spinPivot };
}

export class AIMeshFactory {
  private readonly scene: Scene;
  private glbAdapter: IAiGlbVisualAdapter | null = null;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  public attachGlbAdapter(adapter: IAiGlbVisualAdapter | null): void {
    this.glbAdapter = adapter;
  }

  public getGlbAdapter(): IAiGlbVisualAdapter | null {
    return this.glbAdapter;
  }

  public createVehicleMesh(id: string, template: AIFleetTemplate): AIVehicleMeshBundle {
    const root = new TransformNode(`ai-veh-${id}`, this.scene);
    const meshes: Mesh[] = [];
    const materials: PBRMaterial[] = [];
    const wheelPivots: TransformNode[] = [];
    const frontSteerPivots: TransformNode[] = [];
    const headlightMaterials: PBRMaterial[] = [];
    const brakeLightMaterials: PBRMaterial[] = [];
    const reverseLightMaterials: PBRMaterial[] = [];
    const hazardLightMaterials: PBRMaterial[] = [];

    const primaryColor = hexToColor3(template.primaryColor);
    const bodyMat = makePBR(`${id}-body`, this.scene, primaryColor, 0.25, 0.48, materials);
    const trimMat = makePBR(
      `${id}-trim`,
      this.scene,
      new Color3(0.11, 0.13, 0.16),
      0.35,
      0.65,
      materials,
    );
    const chassisMat = makePBR(
      `${id}-chassis`,
      this.scene,
      new Color3(0.08, 0.09, 0.11),
      0.65,
      0.55,
      materials,
    );
    const chromeMat = makePBR(
      `${id}-chrome`,
      this.scene,
      new Color3(0.75, 0.78, 0.82),
      0.9,
      0.22,
      materials,
    );
    const glassMat = makePBR(
      `${id}-glass`,
      this.scene,
      new Color3(0.08, 0.14, 0.19),
      0.1,
      0.12,
      materials,
    );
    glassMat.alpha = 0.86;
    const tireMat = makePBR(
      `${id}-tire`,
      this.scene,
      new Color3(0.06, 0.06, 0.07),
      0.05,
      0.88,
      materials,
    );
    const rimMat = makePBR(
      `${id}-rim`,
      this.scene,
      new Color3(0.55, 0.58, 0.62),
      0.82,
      0.32,
      materials,
    );
    const cargoMat = makePBR(
      `${id}-cargo`,
      this.scene,
      new Color3(0.32, 0.28, 0.2),
      0.05,
      0.86,
      materials,
    );
    const accentStripeMat = makePBR(
      `${id}-stripe`,
      this.scene,
      new Color3(0.95, 0.62, 0.08),
      0.2,
      0.42,
      materials,
    );

    const hlLeftMat = makePBR(
      `${id}-hl-l`,
      this.scene,
      new Color3(0.92, 0.9, 0.82),
      0.1,
      0.15,
      materials,
      new Color3(0.05, 0.05, 0.04),
    );
    const hlRightMat = makePBR(
      `${id}-hl-r`,
      this.scene,
      new Color3(0.92, 0.9, 0.82),
      0.1,
      0.15,
      materials,
      new Color3(0.05, 0.05, 0.04),
    );
    headlightMaterials.push(hlLeftMat, hlRightMat);

    const brakeMat = makePBR(
      `${id}-brake`,
      this.scene,
      new Color3(0.45, 0.05, 0.04),
      0.1,
      0.25,
      materials,
      new Color3(0.05, 0.01, 0.01),
    );
    brakeLightMaterials.push(brakeMat);

    const reverseMat = makePBR(
      `${id}-reverse`,
      this.scene,
      new Color3(0.82, 0.82, 0.84),
      0.1,
      0.2,
      materials,
      new Color3(0.02, 0.02, 0.02),
    );
    reverseLightMaterials.push(reverseMat);

    const hazardMat = makePBR(
      `${id}-hazard`,
      this.scene,
      new Color3(0.85, 0.48, 0.04),
      0.1,
      0.25,
      materials,
      new Color3(0.04, 0.02, 0.0),
    );
    hazardLightMaterials.push(hazardMat);

    const L = template.lengthM;
    const W = template.widthM;
    const H = template.heightM;
    const wheelRadius =
      template.role === 'car' ? 0.39 : template.role === 'bus' ? 0.5 : template.role === 'tractor' ? 0.62 : 0.53;
    const wheelWidth = template.role === 'car' ? 0.25 : 0.32;

    let trailerMeshes: Mesh[] = [];
    let trailerWheelPivots: TransformNode[] = [];
    const buildAttachedTractorTrailer = (
      tractorLen: number,
      tractorWidth: number,
      rearWheelR: number,
    ): { tMeshes: Mesh[]; tWheelPivots: TransformNode[] } => {
      const tMeshes: Mesh[] = [];
      const tWheelPivots: TransformNode[] = [];
      const tRoot = new TransformNode(`${id}-ai-trailer-root`, this.scene);
      tRoot.parent = root;

      const trWheelR = Math.max(0.30, Math.min(0.42, rearWheelR * 0.58));
      const trWheelW = 0.24;
      const hitchZ = -tractorLen * 0.5 + 0.08;
      const hitchY = Math.max(0.36, Math.min(0.56, rearWheelR - 0.14));
      const tongueLen = 0.95;
      const bedL = Math.max(2.35, Math.min(3.45, tractorLen * 0.70));
      const bedW = Math.max(1.35, Math.min(2.15, tractorWidth * 0.92));
      const bedCenterZ = hitchZ - tongueLen - bedL * 0.5;
      const bedFloorY = Math.max(trWheelR * 2 + 0.08, 0.76);
      const axleZ = bedCenterZ - bedL * 0.08;
      const trackHalf = bedW * 0.5 + trWheelW * 0.36;

      // Deterministic cargo variant by agent id: logs / sacks / gravel
      let hash = 0;
      for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
      const cargoKind: 'logs' | 'sacks' | 'gravel' =
        Math.abs(hash) % 3 === 0 ? 'logs' : Math.abs(hash) % 3 === 1 ? 'sacks' : 'gravel';
      const sideH = cargoKind === 'logs' ? 0.28 : cargoKind === 'gravel' ? 0.64 : 0.58;

      // Steel drawbar A-frame + hitch coupling
      createBoxPart(`${id}-tr-hitch`, this.scene, tRoot, { x: 0.14, y: 0.10, z: 0.22 }, { x: 0, y: hitchY, z: hitchZ }, chassisMat, tMeshes);
      createBoxPart(`${id}-tr-tongue`, this.scene, tRoot, { x: 0.12, y: 0.10, z: tongueLen + 0.35 }, { x: 0, y: hitchY + 0.08, z: hitchZ - tongueLen * 0.5 }, chassisMat, tMeshes);
      for (const side of [-1, 1] as const) {
        const strut = createBoxPart(`${id}-tr-astrut-${side}`, this.scene, tRoot, { x: 0.08, y: 0.08, z: tongueLen * 1.05 }, { x: side * bedW * 0.18, y: (hitchY + bedFloorY - 0.1) * 0.5, z: hitchZ - tongueLen * 0.56 }, chassisMat, tMeshes);
        strut.rotation.y = side * -0.34;
      }

      // Bed frame, floor, sideboards & headboard
      createBoxPart(`${id}-tr-bed-frame`, this.scene, tRoot, { x: bedW * 0.92, y: 0.14, z: bedL * 0.96 }, { x: 0, y: bedFloorY - 0.08, z: bedCenterZ }, chassisMat, tMeshes);
      createBoxPart(`${id}-tr-bed-floor`, this.scene, tRoot, { x: bedW, y: 0.07, z: bedL }, { x: 0, y: bedFloorY + 0.02, z: bedCenterZ }, trimMat, tMeshes);
      createBoxPart(`${id}-tr-headboard`, this.scene, tRoot, { x: bedW, y: sideH + 0.12, z: 0.06 }, { x: 0, y: bedFloorY + (sideH + 0.12) * 0.5, z: bedCenterZ + bedL * 0.5 - 0.03 }, accentStripeMat, tMeshes);
      createBoxPart(`${id}-tr-tailgate`, this.scene, tRoot, { x: bedW, y: sideH * 0.95, z: 0.06 }, { x: 0, y: bedFloorY + sideH * 0.48, z: bedCenterZ - bedL * 0.5 + 0.03 }, accentStripeMat, tMeshes);
      for (const side of [-1, 1] as const) {
        createBoxPart(`${id}-tr-side-${side}`, this.scene, tRoot, { x: 0.06, y: sideH, z: bedL }, { x: side * (bedW * 0.5 - 0.03), y: bedFloorY + sideH * 0.5, z: bedCenterZ }, accentStripeMat, tMeshes);
        createBoxPart(`${id}-tr-mudguard-${side}`, this.scene, tRoot, { x: trWheelW + 0.10, y: 0.04, z: trWheelR * 2.1 }, { x: side * trackHalf, y: trWheelR * 2 + 0.04, z: axleZ }, chassisMat, tMeshes);
        // Rear brake/tail lamp
        createBoxPart(`${id}-tr-lamp-${side}`, this.scene, tRoot, { x: 0.16, y: 0.10, z: 0.05 }, { x: side * (bedW * 0.36), y: bedFloorY - 0.06, z: bedCenterZ - bedL * 0.5 - 0.03 }, brakeMat, tMeshes);
      }

      // Axle bar & spinning wheels
      createCylinderPart(`${id}-tr-axle`, this.scene, tRoot, 0.10, trackHalf * 2, { x: 0, y: trWheelR, z: axleZ }, chassisMat, tMeshes, 10, Math.PI * 0.5);
      for (const side of [-1, 1] as const) {
        const w = buildWheelAssembly(`${id}-tr-w-${side}`, this.scene, tRoot, side * trackHalf, trWheelR, axleZ, trWheelR, trWheelW, false, tireMat, rimMat, chassisMat, tMeshes);
        tWheelPivots.push(w.spinPivot);
      }

      // Visible cargo load sitting on bed floor
      const woodMat = makePBR(`${id}-tr-cargo-wood`, this.scene, new Color3(0.42, 0.29, 0.19), 0.0, 0.94, materials);
      const sackMat = makePBR(`${id}-tr-cargo-sack`, this.scene, new Color3(0.70, 0.60, 0.43), 0.0, 0.95, materials);
      const gravelMat = makePBR(`${id}-tr-cargo-gravel`, this.scene, new Color3(0.46, 0.43, 0.39), 0.0, 0.98, materials);
      if (cargoKind === 'logs') {
        const logLen = bedL + 0.28;
        const rows: Array<[number, number]> = [[3, 0.19], [2, 0.46]];
        for (const [count, yOff] of rows) {
          for (let i = 0; i < count; i++) {
            const x = (i - (count - 1) * 0.5) * 0.40;
            createCylinderPart(`${id}-tr-log-${count}-${i}`, this.scene, tRoot, 0.34, logLen, { x, y: bedFloorY + yOff, z: bedCenterZ - 0.06 }, woodMat, tMeshes, 10, 0, Math.PI * 0.5);
          }
        }
        // Straps
        for (const sz of [-0.55, 0.55]) {
          createBoxPart(`${id}-tr-strap-${sz}`, this.scene, tRoot, { x: bedW * 0.94, y: 0.04, z: 0.08 }, { x: 0, y: bedFloorY + 0.66, z: bedCenterZ + sz }, trimMat, tMeshes);
        }
      } else if (cargoKind === 'sacks') {
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 3; c++) {
            for (let layer = 0; layer < 2; layer++) {
              const x = (r - 0.5) * (bedW * 0.40);
              const z = bedCenterZ + (c - 1) * (bedL * 0.28);
              const y = bedFloorY + 0.20 + layer * 0.30;
              createBoxPart(`${id}-tr-sack-${r}-${c}-${layer}`, this.scene, tRoot, { x: bedW * 0.36, y: 0.28, z: bedL * 0.24 }, { x, y, z }, layer === 0 ? sackMat : cargoMat, tMeshes);
            }
          }
        }
      } else {
        createBoxPart(`${id}-tr-gravel-base`, this.scene, tRoot, { x: bedW * 0.92, y: 0.46, z: bedL * 0.92 }, { x: 0, y: bedFloorY + 0.28, z: bedCenterZ }, gravelMat, tMeshes);
        createBoxPart(`${id}-tr-gravel-heap`, this.scene, tRoot, { x: bedW * 0.66, y: 0.26, z: bedL * 0.68 }, { x: 0, y: bedFloorY + 0.60, z: bedCenterZ }, gravelMat, tMeshes);
      }

      return { tMeshes, tWheelPivots };
    };

    if (template.role === 'truck' || template.role === 'tractor') {
      this.buildTruck(
        id,
        root,
        L,
        W,
        H,
        wheelRadius,
        wheelWidth,
        bodyMat,
        trimMat,
        chassisMat,
        chromeMat,
        glassMat,
        tireMat,
        rimMat,
        cargoMat,
        accentStripeMat,
        hlLeftMat,
        hlRightMat,
        brakeMat,
        reverseMat,
        hazardMat,
        wheelPivots,
        frontSteerPivots,
        meshes,
      );
      if (template.role === 'tractor') {
        const built = buildAttachedTractorTrailer(L, W, wheelRadius);
        trailerMeshes = built.tMeshes;
        trailerWheelPivots = built.tWheelPivots;
        wheelPivots.push(...trailerWheelPivots);
      }
    } else if (template.role === 'bus') {
      this.buildBus(
        id,
        root,
        L,
        W,
        H,
        wheelRadius,
        wheelWidth,
        bodyMat,
        trimMat,
        chassisMat,
        chromeMat,
        glassMat,
        tireMat,
        rimMat,
        cargoMat,
        accentStripeMat,
        hlLeftMat,
        hlRightMat,
        brakeMat,
        reverseMat,
        hazardMat,
        wheelPivots,
        frontSteerPivots,
        meshes,
      );
    } else {
      this.buildUtilityCar(
        id,
        root,
        L,
        W,
        H,
        wheelRadius,
        wheelWidth,
        bodyMat,
        trimMat,
        chassisMat,
        chromeMat,
        glassMat,
        tireMat,
        rimMat,
        cargoMat,
        accentStripeMat,
        hlLeftMat,
        hlRightMat,
        brakeMat,
        reverseMat,
        hazardMat,
        wheelPivots,
        frontSteerPivots,
        meshes,
      );
    }

    let disposed = false;
    let activeGlb: GlbInstance | null = null;
    let activeGlbHost: TransformNode | null = null;

    const bundle: AIVehicleMeshBundle = {
      root,
      wheelPivots,
      frontSteerPivots,
      wheelRadiusM: wheelRadius,
      headlightMaterials,
      brakeLightMaterials,
      reverseLightMaterials,
      hazardLightMaterials,
      meshes,
      materials,
      visualMode: 'procedural',
      glbFleetId: null,
      isDisposed: () => disposed,
      swapToGlb: (
        glb: GlbInstance,
        fleet: FleetVehicle,
        options?: { forwardYawOffsetRad?: number },
      ): boolean => {
        if (disposed) {
          glb.dispose();
          return false;
        }
        if (activeGlb) {
          activeGlb.dispose();
          activeGlb = null;
        }
        if (activeGlbHost) {
          activeGlbHost.dispose();
          activeGlbHost = null;
        }

        const forwardYawOffsetRad =
          typeof options?.forwardYawOffsetRad === 'number' &&
          Number.isFinite(options.forwardYawOffsetRad)
            ? options.forwardYawOffsetRad
            : 0;

        // Uniform scale keeps wheels circular while matching the AI template hull footprint.
        const widthScale = template.widthM / Math.max(0.5, fleet.widthM);
        const lengthScale = template.lengthM / Math.max(1.0, fleet.lengthM);
        const rawScale = Math.min(widthScale, lengthScale);
        const scale = Number.isFinite(rawScale)
          ? Math.max(0.68, Math.min(1.15, rawScale))
          : 1;

        // Measure local ground contact before parenting to the world-positioned agent root.
        const glbHost = new TransformNode(`ai-glb-host-${id}`, this.scene);
        glbHost.position.set(0, 0, 0);
        glbHost.rotationQuaternion = null;
        glbHost.rotation.set(0, forwardYawOffsetRad, 0);
        glbHost.scaling.set(scale, scale, scale);

        glb.root.parent = glbHost;
        glb.root.position.set(0, 0, 0);
        glb.root.rotationQuaternion = null;
        glb.root.rotation.set(0, 0, 0);
        glb.root.scaling.set(1, 1, 1);

        glbHost.computeWorldMatrix(true);
        glb.root.computeWorldMatrix(true);
        let minLocalY = Infinity;
        for (const m of glb.meshes) {
          if (m.getTotalVertices() <= 0) continue;
          m.computeWorldMatrix(true);
          m.refreshBoundingInfo(true);
          const bi = m.getBoundingInfo();
          bi.update(m.getWorldMatrix());
          const minY = bi.boundingBox.minimumWorld.y;
          if (Number.isFinite(minY)) {
            minLocalY = Math.min(minLocalY, minY);
          }
        }
        // Subtle 2 cm tire-tread tuck ensures wheels stay visibly planted on sloped gravel.
        if (Number.isFinite(minLocalY) && Math.abs(minLocalY) < 10) {
          glbHost.position.y = -minLocalY - 0.02;
        } else {
          glbHost.position.y = -0.02;
        }

        // Attach grounded GLB under the agent root (which Havok and TrafficAISystem drive).
        glbHost.parent = root;

        // Hide procedural fallback geometry while retaining root & disposal ownership.
        for (const m of meshes) {
          m.isVisible = false;
        }

        // Bind GLB wheel nodes into clean steer/spin pivots for live rolling & steering.
        const glbWheelPivots: TransformNode[] = [];
        const glbFrontSteerPivots: TransformNode[] = [];
        const axleCount = Math.max(2, fleet.axles.length);
        for (let i = 0; i < axleCount; i++) {
          const steerable = fleet.axles[i]?.steerable ?? i === 0;
          for (const side of ['L', 'R'] as const) {
            const wheelNode = glb.nodesByName.get(`wheel_a${i}_${side}`);
            if (!wheelNode) continue;
            const origPos = wheelNode.position.clone();
            const origParent = (wheelNode.parent as TransformNode | null) ?? glb.root;
            const steerPivot = new TransformNode(
              `${id}-glb-steer-a${i}-${side}`,
              this.scene,
            );
            steerPivot.parent = origParent;
            steerPivot.position.copyFrom(origPos);

            const spinPivot = new TransformNode(
              `${id}-glb-spin-a${i}-${side}`,
              this.scene,
            );
            spinPivot.parent = steerPivot;
            spinPivot.position.set(0, 0, 0);

            wheelNode.parent = spinPivot;
            wheelNode.position.set(0, 0, 0);

            glbWheelPivots.push(spinPivot);
            if (steerable) {
              glbFrontSteerPivots.push(steerPivot);
            }
          }
        }
        // Ensure GLB tractor keeps an attached loaded rear cargo trolley visible & spinning.
        if (trailerMeshes.length === 0 && (fleet.category === 'tractor' || template.role === 'tractor')) {
          const built = buildAttachedTractorTrailer(
            fleet.lengthM * scale,
            fleet.widthM * scale,
            (fleet.axles[fleet.axles.length - 1]?.wheelRadiusM ?? wheelRadius) * scale,
          );
          trailerMeshes = built.tMeshes;
          trailerWheelPivots = built.tWheelPivots;
        }
        if (trailerWheelPivots.length > 0) {
          glbWheelPivots.push(...trailerWheelPivots);
        }
        if (glbWheelPivots.length > 0) {
          wheelPivots.length = 0;
          wheelPivots.push(...glbWheelPivots);
          frontSteerPivots.length = 0;
          frontSteerPivots.push(...glbFrontSteerPivots);
          const firstAxleRadius = fleet.axles[0]?.wheelRadiusM ?? wheelRadius;
          bundle.wheelRadiusM = Math.max(0.25, firstAxleRadius * scale);
        }

        // Bind GLB emissive light materials so headlights/brakes/hazards keep animating.
        const glbHead = glb.materialsByName.get('light_head');
        if (glbHead) {
          headlightMaterials.length = 0;
          headlightMaterials.push(glbHead);
        }
        const glbTail = glb.materialsByName.get('light_tail');
        if (glbTail) {
          brakeLightMaterials.length = 0;
          brakeLightMaterials.push(glbTail);
        }
        const glbAmber = glb.materialsByName.get('light_amber');
        if (glbAmber) {
          hazardLightMaterials.length = 0;
          hazardLightMaterials.push(glbAmber);
        }

        activeGlb = glb;
        activeGlbHost = glbHost;
        bundle.visualMode = 'glb';
        bundle.glbFleetId = fleet.id;
        return true;
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        if (activeGlb) {
          activeGlb.dispose();
          activeGlb = null;
        }
        if (activeGlbHost) {
          activeGlbHost.dispose();
          activeGlbHost = null;
        }
        for (const m of meshes) {
          m.dispose(false, true);
        }
        for (const m of trailerMeshes) {
          m.dispose(false, true);
        }
        for (const mat of materials) {
          mat.dispose(true, true);
        }
        root.dispose();
      },
    };

    if (this.glbAdapter) {
      void this.glbAdapter.requestSwapForBundle(id, template, bundle).catch(() => false);
    }

    return bundle;
  }

  private buildTruck(
    id: string,
    root: TransformNode,
    L: number,
    W: number,
    H: number,
    wheelRadius: number,
    wheelWidth: number,
    bodyMat: PBRMaterial,
    trimMat: PBRMaterial,
    chassisMat: PBRMaterial,
    chromeMat: PBRMaterial,
    glassMat: PBRMaterial,
    tireMat: PBRMaterial,
    rimMat: PBRMaterial,
    cargoMat: PBRMaterial,
    accentStripeMat: PBRMaterial,
    hlLeftMat: PBRMaterial,
    hlRightMat: PBRMaterial,
    brakeMat: PBRMaterial,
    reverseMat: PBRMaterial,
    hazardMat: PBRMaterial,
    wheelPivots: TransformNode[],
    frontSteerPivots: TransformNode[],
    meshes: Mesh[],
  ): void {
    const frameY = wheelRadius + 0.24;
    const halfL = L * 0.5;
    const halfW = W * 0.5;

    // Twin ladder chassis rails + crossmembers
    for (const side of [-1, 1]) {
      createBoxPart(
        `${id}-rail-${side}`,
        this.scene,
        root,
        { x: 0.14, y: 0.22, z: L * 0.94 },
        { x: side * (W * 0.24), y: frameY, z: 0 },
        chassisMat,
        meshes,
      );
    }
    createBoxPart(
      `${id}-fueltank-l`,
      this.scene,
      root,
      { x: 0.42, y: 0.44, z: 1.15 },
      { x: -halfW + 0.24, y: frameY - 0.08, z: 0.15 },
      chassisMat,
      meshes,
    );
    createBoxPart(
      `${id}-airtank-r`,
      this.scene,
      root,
      { x: 0.36, y: 0.36, z: 0.95 },
      { x: halfW - 0.22, y: frameY - 0.08, z: 0.2 },
      trimMat,
      meshes,
    );

    // Front heavy bumper + Himalayan bullbar
    createBoxPart(
      `${id}-front-bumper`,
      this.scene,
      root,
      { x: W + 0.04, y: 0.32, z: 0.26 },
      { x: 0, y: frameY + 0.04, z: halfL - 0.05 },
      trimMat,
      meshes,
    );
    createBoxPart(
      `${id}-bullbar-top`,
      this.scene,
      root,
      { x: W * 0.88, y: 0.08, z: 0.1 },
      { x: 0, y: frameY + 0.46, z: halfL + 0.08 },
      chromeMat,
      meshes,
    );
    for (const side of [-1, 1]) {
      createBoxPart(
        `${id}-bullbar-post-${side}`,
        this.scene,
        root,
        { x: 0.07, y: 0.42, z: 0.1 },
        { x: side * (W * 0.3), y: frameY + 0.25, z: halfL + 0.06 },
        chromeMat,
        meshes,
      );
    }

    // Cab & Hood
    const cabZ = halfL - 1.55;
    createBoxPart(
      `${id}-hood`,
      this.scene,
      root,
      { x: W * 0.84, y: 0.72, z: 1.25 },
      { x: 0, y: frameY + 0.56, z: halfL - 0.72 },
      bodyMat,
      meshes,
    );
    createBoxPart(
      `${id}-grille`,
      this.scene,
      root,
      { x: W * 0.68, y: 0.58, z: 0.08 },
      { x: 0, y: frameY + 0.54, z: halfL - 0.11 },
      chromeMat,
      meshes,
    );
    createBoxPart(
      `${id}-cab-lower`,
      this.scene,
      root,
      { x: W * 0.94, y: 0.88, z: 1.5 },
      { x: 0, y: frameY + 0.62, z: cabZ - 0.45 },
      bodyMat,
      meshes,
    );
    createBoxPart(
      `${id}-cab-upper`,
      this.scene,
      root,
      { x: W * 0.9, y: H - frameY - 1.06, z: 1.38 },
      { x: 0, y: frameY + 1.06 + (H - frameY - 1.06) * 0.5, z: cabZ - 0.52 },
      bodyMat,
      meshes,
    );
    // Windshield & side windows
    createBoxPart(
      `${id}-windshield`,
      this.scene,
      root,
      { x: W * 0.82, y: 0.56, z: 0.08 },
      { x: 0, y: frameY + 1.4, z: cabZ + 0.16 },
      glassMat,
      meshes,
      -0.16,
    );
    for (const side of [-1, 1]) {
      createBoxPart(
        `${id}-win-${side}`,
        this.scene,
        root,
        { x: 0.06, y: 0.5, z: 0.92 },
        { x: side * (W * 0.44), y: frameY + 1.4, z: cabZ - 0.46 },
        glassMat,
        meshes,
      );
      // Side mirror arm & housing
      createBoxPart(
        `${id}-mirror-arm-${side}`,
        this.scene,
        root,
        { x: 0.22, y: 0.04, z: 0.04 },
        { x: side * (W * 0.54), y: frameY + 1.38, z: cabZ - 0.06 },
        trimMat,
        meshes,
      );
      createBoxPart(
        `${id}-mirror-${side}`,
        this.scene,
        root,
        { x: 0.06, y: 0.28, z: 0.14 },
        { x: side * (W * 0.62), y: frameY + 1.34, z: cabZ - 0.06 },
        trimMat,
        meshes,
      );
    }

    // Roof visor + exhaust stack + intake snorkel
    createBoxPart(
      `${id}-visor`,
      this.scene,
      root,
      { x: W * 0.92, y: 0.12, z: 0.34 },
      { x: 0, y: H - 0.12, z: cabZ + 0.14 },
      accentStripeMat,
      meshes,
    );
    createCylinderPart(
      `${id}-exhaust`,
      this.scene,
      root,
      0.11,
      H - frameY - 0.1,
      { x: halfW - 0.14, y: frameY + (H - frameY) * 0.5, z: cabZ - 1.25 },
      chromeMat,
      meshes,
      10,
    );
    createCylinderPart(
      `${id}-snorkel`,
      this.scene,
      root,
      0.1,
      1.35,
      { x: -halfW + 0.12, y: frameY + 1.15, z: cabZ - 0.08 },
      trimMat,
      meshes,
      10,
    );

    // Rear cargo bed + wooden/steel side slats + tarped load
    const bedLen = L - 2.95;
    const bedCenterZ = -halfL + bedLen * 0.5 + 0.1;
    createBoxPart(
      `${id}-bed-floor`,
      this.scene,
      root,
      { x: W * 0.98, y: 0.18, z: bedLen },
      { x: 0, y: frameY + 0.22, z: bedCenterZ },
      trimMat,
      meshes,
    );
    for (const side of [-1, 1]) {
      createBoxPart(
        `${id}-bed-wall-${side}`,
        this.scene,
        root,
        { x: 0.08, y: 0.78, z: bedLen },
        { x: side * (W * 0.47), y: frameY + 0.68, z: bedCenterZ },
        bodyMat,
        meshes,
      );
      createBoxPart(
        `${id}-bed-stripe-${side}`,
        this.scene,
        root,
        { x: 0.09, y: 0.1, z: bedLen * 0.96 },
        { x: side * (W * 0.475), y: frameY + 0.68, z: bedCenterZ },
        accentStripeMat,
        meshes,
      );
    }
    createBoxPart(
      `${id}-bed-tailgate`,
      this.scene,
      root,
      { x: W * 0.94, y: 0.78, z: 0.1 },
      { x: 0, y: frameY + 0.68, z: -halfL + 0.14 },
      bodyMat,
      meshes,
    );
    createBoxPart(
      `${id}-tarp-load`,
      this.scene,
      root,
      { x: W * 0.84, y: 0.92, z: bedLen * 0.88 },
      { x: 0, y: frameY + 0.82, z: bedCenterZ },
      cargoMat,
      meshes,
    );

    // Rear bumper & lights
    createBoxPart(
      `${id}-rear-bumper`,
      this.scene,
      root,
      { x: W * 0.98, y: 0.22, z: 0.16 },
      { x: 0, y: frameY - 0.06, z: -halfL + 0.04 },
      trimMat,
      meshes,
    );
    this.addLightClusters(
      id,
      root,
      W,
      halfL,
      frameY + 0.26,
      frameY + 0.02,
      hlLeftMat,
      hlRightMat,
      brakeMat,
      reverseMat,
      hazardMat,
      meshes,
    );

    // Wheels (front steerable + rear dual drive axle)
    const frontZ = halfL - 0.95;
    const rearZ = -halfL + 1.25;
    const trackHalf = W * 0.44;
    for (const side of [-1, 1]) {
      const f = buildWheelAssembly(
        `${id}-fl-${side}`,
        this.scene,
        root,
        side * trackHalf,
        wheelRadius,
        frontZ,
        wheelRadius,
        wheelWidth,
        false,
        tireMat,
        rimMat,
        trimMat,
        meshes,
      );
      frontSteerPivots.push(f.steerPivot);
      wheelPivots.push(f.spinPivot);

      const r = buildWheelAssembly(
        `${id}-rl-${side}`,
        this.scene,
        root,
        side * (trackHalf - 0.06),
        wheelRadius,
        rearZ,
        wheelRadius,
        wheelWidth * 1.35,
        true,
        tireMat,
        rimMat,
        trimMat,
        meshes,
      );
      wheelPivots.push(r.spinPivot);
    }
  }

  private buildBus(
    id: string,
    root: TransformNode,
    L: number,
    W: number,
    H: number,
    wheelRadius: number,
    wheelWidth: number,
    bodyMat: PBRMaterial,
    trimMat: PBRMaterial,
    chassisMat: PBRMaterial,
    chromeMat: PBRMaterial,
    glassMat: PBRMaterial,
    tireMat: PBRMaterial,
    rimMat: PBRMaterial,
    cargoMat: PBRMaterial,
    accentStripeMat: PBRMaterial,
    hlLeftMat: PBRMaterial,
    hlRightMat: PBRMaterial,
    brakeMat: PBRMaterial,
    reverseMat: PBRMaterial,
    hazardMat: PBRMaterial,
    wheelPivots: TransformNode[],
    frontSteerPivots: TransformNode[],
    meshes: Mesh[],
  ): void {
    const floorY = wheelRadius + 0.28;
    const halfL = L * 0.5;
    const halfW = W * 0.5;
    const bodyHeight = H - floorY - 0.24;

    // Underbody chassis + bumpers
    createBoxPart(
      `${id}-chassis`,
      this.scene,
      root,
      { x: W * 0.88, y: 0.24, z: L * 0.94 },
      { x: 0, y: floorY - 0.06, z: 0 },
      chassisMat,
      meshes,
    );
    createBoxPart(
      `${id}-front-bumper`,
      this.scene,
      root,
      { x: W + 0.02, y: 0.3, z: 0.22 },
      { x: 0, y: floorY, z: halfL - 0.04 },
      trimMat,
      meshes,
    );
    createBoxPart(
      `${id}-rear-bumper`,
      this.scene,
      root,
      { x: W + 0.02, y: 0.28, z: 0.2 },
      { x: 0, y: floorY, z: -halfL + 0.04 },
      trimMat,
      meshes,
    );

    // Lower coach skirt + upper cabin pillars + roof
    createBoxPart(
      `${id}-lower-body`,
      this.scene,
      root,
      { x: W, y: bodyHeight * 0.45, z: L * 0.97 },
      { x: 0, y: floorY + bodyHeight * 0.225, z: 0 },
      bodyMat,
      meshes,
    );
    createBoxPart(
      `${id}-livery-stripe`,
      this.scene,
      root,
      { x: W + 0.02, y: 0.18, z: L * 0.95 },
      { x: 0, y: floorY + bodyHeight * 0.42, z: 0 },
      accentStripeMat,
      meshes,
    );
    createBoxPart(
      `${id}-roof-cap`,
      this.scene,
      root,
      { x: W * 0.96, y: 0.22, z: L * 0.95 },
      { x: 0, y: H - 0.22, z: 0 },
      bodyMat,
      meshes,
    );

    // Panoramic windows + pillars
    createBoxPart(
      `${id}-windshield`,
      this.scene,
      root,
      { x: W * 0.9, y: bodyHeight * 0.44, z: 0.08 },
      { x: 0, y: floorY + bodyHeight * 0.68, z: halfL - 0.1 },
      glassMat,
      meshes,
      -0.08,
    );
    createBoxPart(
      `${id}-rear-glass`,
      this.scene,
      root,
      { x: W * 0.84, y: bodyHeight * 0.36, z: 0.08 },
      { x: 0, y: floorY + bodyHeight * 0.68, z: -halfL + 0.1 },
      glassMat,
      meshes,
    );
    for (const side of [-1, 1]) {
      createBoxPart(
        `${id}-side-glass-${side}`,
        this.scene,
        root,
        { x: 0.06, y: bodyHeight * 0.42, z: L * 0.82 },
        { x: side * (halfW - 0.04), y: floorY + bodyHeight * 0.68, z: -0.1 },
        glassMat,
        meshes,
      );
      for (let p = -3; p <= 3; p++) {
        createBoxPart(
          `${id}-pillar-${side}-${p}`,
          this.scene,
          root,
          { x: 0.09, y: bodyHeight * 0.46, z: 0.11 },
          { x: side * (halfW - 0.02), y: floorY + bodyHeight * 0.68, z: p * (L * 0.125) },
          trimMat,
          meshes,
        );
      }
      // Side mirrors
      createBoxPart(
        `${id}-mirror-${side}`,
        this.scene,
        root,
        { x: 0.08, y: 0.3, z: 0.14 },
        { x: side * (halfW + 0.15), y: floorY + bodyHeight * 0.56, z: halfL - 0.2 },
        trimMat,
        meshes,
      );
    }

    // Front grille + destination header + folding door detail
    createBoxPart(
      `${id}-grille`,
      this.scene,
      root,
      { x: W * 0.66, y: 0.34, z: 0.06 },
      { x: 0, y: floorY + 0.36, z: halfL - 0.08 },
      chromeMat,
      meshes,
    );
    createBoxPart(
      `${id}-dest-box`,
      this.scene,
      root,
      { x: W * 0.58, y: 0.18, z: 0.12 },
      { x: 0, y: H - 0.34, z: halfL - 0.12 },
      accentStripeMat,
      meshes,
    );
    createBoxPart(
      `${id}-door-panel`,
      this.scene,
      root,
      { x: 0.08, y: bodyHeight * 0.8, z: 0.92 },
      { x: -halfW + 0.01, y: floorY + bodyHeight * 0.42, z: halfL - 1.35 },
      trimMat,
      meshes,
    );

    // Roof expedition luggage rack + crates + spare tire
    createBoxPart(
      `${id}-rack-base`,
      this.scene,
      root,
      { x: W * 0.82, y: 0.1, z: L * 0.62 },
      { x: 0, y: H - 0.05, z: -0.4 },
      trimMat,
      meshes,
    );
    createBoxPart(
      `${id}-roof-crate-1`,
      this.scene,
      root,
      { x: W * 0.68, y: 0.34, z: 1.65 },
      { x: 0, y: H + 0.16, z: -1.1 },
      cargoMat,
      meshes,
    );
    createCylinderPart(
      `${id}-roof-spare`,
      this.scene,
      root,
      0.92,
      0.28,
      { x: 0, y: H + 0.14, z: 0.95 },
      tireMat,
      meshes,
      14,
    );

    this.addLightClusters(
      id,
      root,
      W,
      halfL,
      floorY + 0.32,
      floorY + 0.24,
      hlLeftMat,
      hlRightMat,
      brakeMat,
      reverseMat,
      hazardMat,
      meshes,
    );

    // 4x4 bus axles
    const frontZ = halfL - 1.65;
    const rearZ = -halfL + 1.85;
    const trackHalf = W * 0.44;
    for (const side of [-1, 1]) {
      const f = buildWheelAssembly(
        `${id}-fl-${side}`,
        this.scene,
        root,
        side * trackHalf,
        wheelRadius,
        frontZ,
        wheelRadius,
        wheelWidth,
        false,
        tireMat,
        rimMat,
        trimMat,
        meshes,
      );
      frontSteerPivots.push(f.steerPivot);
      wheelPivots.push(f.spinPivot);

      const r = buildWheelAssembly(
        `${id}-rl-${side}`,
        this.scene,
        root,
        side * (trackHalf - 0.05),
        wheelRadius,
        rearZ,
        wheelRadius,
        wheelWidth * 1.3,
        true,
        tireMat,
        rimMat,
        trimMat,
        meshes,
      );
      wheelPivots.push(r.spinPivot);
    }
  }

  private buildUtilityCar(
    id: string,
    root: TransformNode,
    L: number,
    W: number,
    H: number,
    wheelRadius: number,
    wheelWidth: number,
    bodyMat: PBRMaterial,
    trimMat: PBRMaterial,
    chassisMat: PBRMaterial,
    chromeMat: PBRMaterial,
    glassMat: PBRMaterial,
    tireMat: PBRMaterial,
    rimMat: PBRMaterial,
    cargoMat: PBRMaterial,
    accentStripeMat: PBRMaterial,
    hlLeftMat: PBRMaterial,
    hlRightMat: PBRMaterial,
    brakeMat: PBRMaterial,
    reverseMat: PBRMaterial,
    hazardMat: PBRMaterial,
    wheelPivots: TransformNode[],
    frontSteerPivots: TransformNode[],
    meshes: Mesh[],
  ): void {
    const sillY = wheelRadius + 0.16;
    const halfL = L * 0.5;
    const halfW = W * 0.5;

    createBoxPart(
      `${id}-chassis`,
      this.scene,
      root,
      { x: W * 0.84, y: 0.18, z: L * 0.9 },
      { x: 0, y: sillY - 0.04, z: 0 },
      chassisMat,
      meshes,
    );
    createBoxPart(
      `${id}-front-bumper`,
      this.scene,
      root,
      { x: W + 0.02, y: 0.24, z: 0.2 },
      { x: 0, y: sillY + 0.05, z: halfL - 0.06 },
      trimMat,
      meshes,
    );
    createBoxPart(
      `${id}-bullbar`,
      this.scene,
      root,
      { x: W * 0.72, y: 0.28, z: 0.1 },
      { x: 0, y: sillY + 0.24, z: halfL + 0.05 },
      chromeMat,
      meshes,
    );
    createBoxPart(
      `${id}-rear-bumper`,
      this.scene,
      root,
      { x: W + 0.02, y: 0.24, z: 0.18 },
      { x: 0, y: sillY + 0.05, z: -halfL + 0.06 },
      trimMat,
      meshes,
    );

    // Lower body + hood
    createBoxPart(
      `${id}-lower-hull`,
      this.scene,
      root,
      { x: W * 0.94, y: 0.62, z: L * 0.94 },
      { x: 0, y: sillY + 0.34, z: 0 },
      bodyMat,
      meshes,
    );
    createBoxPart(
      `${id}-grille`,
      this.scene,
      root,
      { x: W * 0.58, y: 0.34, z: 0.06 },
      { x: 0, y: sillY + 0.42, z: halfL - 0.1 },
      chromeMat,
      meshes,
    );
    // Cabin greenhouse
    const cabinH = Math.max(0.55, H - sillY - 0.72);
    createBoxPart(
      `${id}-cabin`,
      this.scene,
      root,
      { x: W * 0.86, y: cabinH, z: L * 0.6 },
      { x: 0, y: sillY + 0.64 + cabinH * 0.5, z: -0.35 },
      bodyMat,
      meshes,
    );
    createBoxPart(
      `${id}-windshield`,
      this.scene,
      root,
      { x: W * 0.78, y: cabinH * 0.82, z: 0.07 },
      { x: 0, y: sillY + 0.64 + cabinH * 0.48, z: -0.35 + L * 0.3 },
      glassMat,
      meshes,
      -0.25,
    );
    for (const side of [-1, 1]) {
      createBoxPart(
        `${id}-win-${side}`,
        this.scene,
        root,
        { x: 0.05, y: cabinH * 0.74, z: L * 0.5 },
        { x: side * (W * 0.43), y: sillY + 0.64 + cabinH * 0.5, z: -0.36 },
        glassMat,
        meshes,
      );
      createBoxPart(
        `${id}-fender-${side}-f`,
        this.scene,
        root,
        { x: 0.12, y: 0.22, z: 0.85 },
        { x: side * (halfW - 0.02), y: sillY + 0.12, z: halfL - 0.85 },
        trimMat,
        meshes,
      );
      createBoxPart(
        `${id}-fender-${side}-r`,
        this.scene,
        root,
        { x: 0.12, y: 0.22, z: 0.85 },
        { x: side * (halfW - 0.02), y: sillY + 0.12, z: -halfL + 0.85 },
        trimMat,
        meshes,
      );
      createBoxPart(
        `${id}-mirror-${side}`,
        this.scene,
        root,
        { x: 0.09, y: 0.14, z: 0.08 },
        { x: side * (halfW + 0.04), y: sillY + 0.7, z: 0.48 },
        trimMat,
        meshes,
      );
    }

    // Roof expedition rack + rear spare tire
    createBoxPart(
      `${id}-roofrack`,
      this.scene,
      root,
      { x: W * 0.76, y: 0.09, z: L * 0.48 },
      { x: 0, y: H - 0.06, z: -0.45 },
      trimMat,
      meshes,
    );
    createBoxPart(
      `${id}-roofcase`,
      this.scene,
      root,
      { x: W * 0.58, y: 0.22, z: 0.9 },
      { x: 0, y: H + 0.08, z: -0.55 },
      cargoMat,
      meshes,
    );
    createBoxPart(
      `${id}-side-stripe`,
      this.scene,
      root,
      { x: W * 0.96, y: 0.08, z: L * 0.85 },
      { x: 0, y: sillY + 0.42, z: 0 },
      accentStripeMat,
      meshes,
    );
    createCylinderPart(
      `${id}-rear-spare`,
      this.scene,
      root,
      wheelRadius * 1.85,
      wheelWidth,
      { x: 0, y: sillY + 0.46, z: -halfL + 0.02 },
      tireMat,
      meshes,
      14,
      0,
      Math.PI * 0.5,
    );

    this.addLightClusters(
      id,
      root,
      W,
      halfL,
      sillY + 0.42,
      sillY + 0.36,
      hlLeftMat,
      hlRightMat,
      brakeMat,
      reverseMat,
      hazardMat,
      meshes,
    );

    const frontZ = halfL - 0.85;
    const rearZ = -halfL + 0.85;
    const trackHalf = W * 0.43;
    for (const side of [-1, 1]) {
      const f = buildWheelAssembly(
        `${id}-fl-${side}`,
        this.scene,
        root,
        side * trackHalf,
        wheelRadius,
        frontZ,
        wheelRadius,
        wheelWidth,
        false,
        tireMat,
        rimMat,
        trimMat,
        meshes,
      );
      frontSteerPivots.push(f.steerPivot);
      wheelPivots.push(f.spinPivot);

      const r = buildWheelAssembly(
        `${id}-rl-${side}`,
        this.scene,
        root,
        side * trackHalf,
        wheelRadius,
        rearZ,
        wheelRadius,
        wheelWidth,
        false,
        tireMat,
        rimMat,
        trimMat,
        meshes,
      );
      wheelPivots.push(r.spinPivot);
    }
  }

  private addLightClusters(
    id: string,
    root: TransformNode,
    W: number,
    halfL: number,
    frontY: number,
    rearY: number,
    hlLeftMat: PBRMaterial,
    hlRightMat: PBRMaterial,
    brakeMat: PBRMaterial,
    reverseMat: PBRMaterial,
    hazardMat: PBRMaterial,
    meshes: Mesh[],
  ): void {
    const xPos = W * 0.36;
    createBoxPart(
      `${id}-hl-l`,
      this.scene,
      root,
      { x: 0.24, y: 0.16, z: 0.06 },
      { x: -xPos, y: frontY, z: halfL - 0.02 },
      hlLeftMat,
      meshes,
    );
    createBoxPart(
      `${id}-hl-r`,
      this.scene,
      root,
      { x: 0.24, y: 0.16, z: 0.06 },
      { x: xPos, y: frontY, z: halfL - 0.02 },
      hlRightMat,
      meshes,
    );

    for (const side of [-1, 1]) {
      createBoxPart(
        `${id}-brake-${side}`,
        this.scene,
        root,
        { x: 0.2, y: 0.14, z: 0.06 },
        { x: side * xPos, y: rearY, z: -halfL + 0.01 },
        brakeMat,
        meshes,
      );
      createBoxPart(
        `${id}-rev-${side}`,
        this.scene,
        root,
        { x: 0.12, y: 0.1, z: 0.06 },
        { x: side * (xPos - 0.18), y: rearY, z: -halfL + 0.01 },
        reverseMat,
        meshes,
      );
      createBoxPart(
        `${id}-haz-r-${side}`,
        this.scene,
        root,
        { x: 0.12, y: 0.12, z: 0.06 },
        { x: side * (xPos + 0.14), y: rearY, z: -halfL + 0.01 },
        hazardMat,
        meshes,
      );
      createBoxPart(
        `${id}-haz-f-${side}`,
        this.scene,
        root,
        { x: 0.12, y: 0.1, z: 0.06 },
        { x: side * (xPos + 0.15), y: frontY, z: halfL - 0.02 },
        hazardMat,
        meshes,
      );
    }
  }

  public createPedestrianMesh(id: string, jacketHex: string): ArticulatedCreatureBundle {
    const root = new TransformNode(`ai-ped-${id}`, this.scene);
    const meshes: Mesh[] = [];
    const materials: PBRMaterial[] = [];

    const jacketMat = makePBR(
      `${id}-jacket`,
      this.scene,
      hexToColor3(jacketHex),
      0.01,
      0.94,
      materials,
    );
    const pantsMat = makePBR(
      `${id}-pants`,
      this.scene,
      new Color3(0.14, 0.14, 0.15),
      0.01,
      0.95,
      materials,
    );
    const bootMat = makePBR(
      `${id}-boot`,
      this.scene,
      new Color3(0.11, 0.09, 0.07),
      0.02,
      0.86,
      materials,
    );
    const skinMat = makePBR(
      `${id}-skin`,
      this.scene,
      new Color3(0.62, 0.46, 0.35),
      0.0,
      0.82,
      materials,
    );
    const hatMat = makePBR(
      `${id}-hat`,
      this.scene,
      new Color3(0.28, 0.22, 0.17),
      0.01,
      0.96,
      materials,
    );

    // Sculpted rounded torso (tapered wool coat/jacket — no boxy Roblox cube)
    createCylinderPart(
      `${id}-torso`,
      this.scene,
      root,
      0.34,
      0.56,
      { x: 0, y: 1.07, z: 0 },
      jacketMat,
      meshes,
      10,
    );
    // Rounded shoulder yoke
    createCylinderPart(
      `${id}-shoulders`,
      this.scene,
      root,
      0.19,
      0.40,
      { x: 0, y: 1.31, z: 0 },
      jacketMat,
      meshes,
      10,
    );
    meshes[meshes.length - 1].rotation.z = Math.PI * 0.5;
    // Lower coat hem bridging waist cleanly to trousers
    createCylinderPart(
      `${id}-hem`,
      this.scene,
      root,
      0.36,
      0.18,
      { x: 0, y: 0.84, z: 0 },
      jacketMat,
      meshes,
      10,
    );
    // Compact woven mountain shawl / pack sitting flush on back
    createCylinderPart(
      `${id}-pack`,
      this.scene,
      root,
      0.22,
      0.30,
      { x: 0, y: 1.13, z: -0.15 },
      hatMat,
      meshes,
      8,
    );

    // Rounded head + knit woolen cap
    const headPivot = new TransformNode(`${id}-head-pivot`, this.scene);
    headPivot.parent = root;
    headPivot.position.set(0, 1.39, 0);
    createCylinderPart(
      `${id}-neck`,
      this.scene,
      headPivot,
      0.11,
      0.09,
      { x: 0, y: 0.03, z: 0 },
      skinMat,
      meshes,
      8,
    );
    createCylinderPart(
      `${id}-head`,
      this.scene,
      headPivot,
      0.19,
      0.21,
      { x: 0, y: 0.14, z: 0 },
      skinMat,
      meshes,
      12,
    );
    createCylinderPart(
      `${id}-cap`,
      this.scene,
      headPivot,
      0.205,
      0.09,
      { x: 0, y: 0.24, z: 0 },
      hatMat,
      meshes,
      12,
    );

    // Articulated rounded legs + boots + sleeves
    const limbs: TransformNode[] = [];
    for (const side of [-1, 1]) {
      const legPivot = new TransformNode(`${id}-leg-${side}`, this.scene);
      legPivot.parent = root;
      legPivot.position.set(side * 0.095, 0.82, 0);
      createCylinderPart(
        `${id}-leg-mesh-${side}`,
        this.scene,
        legPivot,
        0.115,
        0.74,
        { x: 0, y: -0.37, z: 0 },
        pantsMat,
        meshes,
        10,
      );
      createBoxPart(
        `${id}-boot-${side}`,
        this.scene,
        legPivot,
        { x: 0.11, y: 0.09, z: 0.20 },
        { x: 0, y: -0.77, z: 0.04 },
        bootMat,
        meshes,
      );
      limbs.push(legPivot);
    }
    for (const side of [-1, 1]) {
      const armPivot = new TransformNode(`${id}-arm-${side}`, this.scene);
      armPivot.parent = root;
      armPivot.position.set(side * 0.22, 1.30, 0);
      createCylinderPart(
        `${id}-arm-mesh-${side}`,
        this.scene,
        armPivot,
        0.09,
        0.52,
        { x: 0, y: -0.25, z: 0 },
        jacketMat,
        meshes,
        10,
      );
      createCylinderPart(
        `${id}-hand-${side}`,
        this.scene,
        armPivot,
        0.068,
        0.07,
        { x: 0, y: -0.52, z: 0 },
        skinMat,
        meshes,
        8,
      );
      limbs.push(armPivot);
    }

    return {
      root,
      limbs,
      headPivot,
      meshes,
      materials,
      dispose: () => {
        for (const m of meshes) m.dispose(false, true);
        for (const mat of materials) mat.dispose(true, true);
        root.dispose();
      },
    };
  }

  public createWildlifeMesh(id: string, species: WildlifeSpecies): ArticulatedCreatureBundle {
    const root = new TransformNode(`ai-wild-${id}`, this.scene);
    const meshes: Mesh[] = [];
    const materials: PBRMaterial[] = [];
    const limbs: TransformNode[] = [];

    const furColor =
      species === 'yak'
        ? new Color3(0.14, 0.11, 0.09)
        : species === 'mountain_goat'
          ? new Color3(0.76, 0.72, 0.65)
          : new Color3(0.58, 0.44, 0.28);

    const hornColor = new Color3(0.24, 0.2, 0.16);
    const coatMat = makePBR(`${id}-coat`, this.scene, furColor, 0.02, 0.92, materials);
    const hornMat = makePBR(`${id}-horn`, this.scene, hornColor, 0.12, 0.6, materials);

    const scale = species === 'yak' ? 1.35 : species === 'mountain_goat' ? 0.82 : 0.62;
    const bodyL = 1.15 * scale;
    const bodyH = 0.52 * scale;
    const bodyW = 0.48 * scale;
    const legH = 0.58 * scale;

    createBoxPart(
      `${id}-body`,
      this.scene,
      root,
      { x: bodyW, y: bodyH, z: bodyL },
      { x: 0, y: legH + bodyH * 0.45, z: 0 },
      coatMat,
      meshes,
    );
    if (species === 'yak') {
      createBoxPart(
        `${id}-hump`,
        this.scene,
        root,
        { x: bodyW * 0.9, y: 0.3 * scale, z: bodyL * 0.45 },
        { x: 0, y: legH + bodyH * 0.95, z: bodyL * 0.18 },
        coatMat,
        meshes,
      );
    }

    const headPivot = new TransformNode(`${id}-head`, this.scene);
    headPivot.parent = root;
    headPivot.position.set(0, legH + bodyH * 0.75, bodyL * 0.5);

    createBoxPart(
      `${id}-neck`,
      this.scene,
      headPivot,
      { x: bodyW * 0.55, y: 0.34 * scale, z: 0.34 * scale },
      { x: 0, y: 0.12 * scale, z: 0.1 * scale },
      coatMat,
      meshes,
      0.35,
    );
    createBoxPart(
      `${id}-snout`,
      this.scene,
      headPivot,
      { x: bodyW * 0.46, y: 0.24 * scale, z: 0.38 * scale },
      { x: 0, y: 0.22 * scale, z: 0.28 * scale },
      coatMat,
      meshes,
    );

    if (species === 'mountain_goat' || species === 'yak') {
      for (const side of [-1, 1]) {
        const horn = createCylinderPart(
          `${id}-horn-${side}`,
          this.scene,
          headPivot,
          0.06 * scale,
          0.38 * scale,
          { x: side * 0.14 * scale, y: 0.42 * scale, z: 0.15 * scale },
          hornMat,
          meshes,
          8,
          side * -0.45,
          -0.35,
        );
        horn.scaling = new Vector3(1, 1, 1);
      }
    }

    // 4 articulated legs
    const legCoords = [
      { x: -bodyW * 0.34, z: bodyL * 0.34 },
      { x: bodyW * 0.34, z: bodyL * 0.34 },
      { x: -bodyW * 0.34, z: -bodyL * 0.34 },
      { x: bodyW * 0.34, z: -bodyL * 0.34 },
    ];
    for (let i = 0; i < legCoords.length; i++) {
      const lc = legCoords[i];
      const legPivot = new TransformNode(`${id}-leg-${i}`, this.scene);
      legPivot.parent = root;
      legPivot.position.set(lc.x, legH, lc.z);
      createBoxPart(
        `${id}-leg-mesh-${i}`,
        this.scene,
        legPivot,
        { x: 0.1 * scale, y: legH, z: 0.11 * scale },
        { x: 0, y: -legH * 0.5, z: 0 },
        coatMat,
        meshes,
      );
      limbs.push(legPivot);
    }

    return {
      root,
      limbs,
      headPivot,
      meshes,
      materials,
      dispose: () => {
        for (const m of meshes) m.dispose(false, true);
        for (const mat of materials) mat.dispose(true, true);
        root.dispose();
      },
    };
  }
}
