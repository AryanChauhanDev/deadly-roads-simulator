import type { SpotLight } from '@babylonjs/core/Lights/spotLight';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type {
  CameraMode,
  DamageComponentId,
  DriveHand,
  VehicleCategory,
} from '../schemas/index.ts';
import type { GlbCabFrameRig } from './GlbCabFrameBuilder.ts';
import type { TractorCockpitRig } from './TractorCockpitBuilder.ts';
import type { TractorTrailerRig } from './TractorTrailerBuilder.ts';
import type { SharedVehicleMaterials } from './VehicleBuilderShared.ts';

export interface WheelAssembly {
  axleIndex: number;
  side: 'left' | 'right';
  isSteerable: boolean;
  isDriven: boolean;
  dualTires: boolean;
  wheelRadiusM: number;
  suspensionRestLengthM: number;
  baseLocalPos: Vector3;
  suspensionArmPivot: TransformNode;
  steerPivot: TransformNode;
  wheelSpinPivot: TransformNode;
  wheelMeshes: Mesh[];
}

export interface MirrorUnit {
  id: 'left' | 'right' | 'interior';
  mesh: Mesh;
  cameraAnchor: TransformNode;
  lookTarget: TransformNode;
  renderTarget: RenderTargetTexture | null;
  reflectiveMaterial: PBRMaterial;
  rttMaterial: StandardMaterial;
  currentWidth: number;
  currentHeight: number;
}

export interface LightRig {
  headlightEmissiveMeshes: Mesh[];
  headlightSpots: SpotLight[];
  tailBrakeMeshes: Mesh[];
  reverseLightMeshes: Mesh[];
  leftSignalMeshes: Mesh[];
  rightSignalMeshes: Mesh[];
  markerLightMeshes: Mesh[];
  headlightMat: StandardMaterial;
  brakeMat: StandardMaterial;
  reverseMat: StandardMaterial;
  leftSignalMat: StandardMaterial;
  rightSignalMat: StandardMaterial;
  markerMat: StandardMaterial;
}

export interface DashboardGauges {
  speedNeedle: TransformNode;
  rpmNeedle: TransformNode;
  airPsiNeedle: TransformNode;
  fuelNeedle: TransformNode;
  warningLampMesh: Mesh;
  warningLampMat: StandardMaterial;
  speedMax: number;
  rpmMax: number;
  updateReadout: (speedKmh: number, rpm: number, gear: number) => void;
  dashFaceTexture: DynamicTexture;
  readoutTexture: DynamicTexture;
}

export interface DriverRigAnchors {
  lhdXOffset: number;
  rhdXOffset: number;
  baseY: number;
  baseZ: number;
  cabCameraOffset: Vector3;
  cabLookOffset: Vector3;
  seatGroup: TransformNode;
  steeringColumnPivot: TransformNode;
  steeringWheelPivot: TransformNode;
  dashClusterPivot: TransformNode;
  pedalsPivot: TransformNode;
  cabCameraAnchor: TransformNode;
  cabLookTarget: TransformNode;
  /** Head/torso meshes hidden in driver-seat view so they never block it. */
  driverOccluderMeshes: Mesh[];
  /** Shoulder pivots; arms follow steering input. */
  driverArmPivots: TransformNode[];
  /** Dash surround / centre stack / visors root (kept for fleet GLB cabs). */
  interiorRoot: TransformNode;
}

export interface WiperUnit {
  pivot: TransformNode;
  bladeMesh: Mesh;
  restAngleRad: number;
  sweepAngleRad: number;
}

export interface BusDoorUnit {
  frontLeafPivot: TransformNode;
  rearLeafPivot: TransformNode;
  doorMeshes: Mesh[];
}

export interface DeformablePart {
  id: string;
  mesh: Mesh;
  originalPositions: Float32Array;
  originalLocalPos: Vector3;
  originalLocalRot: Vector3;
  bendSensitivity: number;
  associatedComponent: DamageComponentId;
  /** Set on meshes of a loaded model: the node whose frame hits are given in. */
  modelBodyRoot?: TransformNode;
}

export interface DynamicLoadVisuals {
  cargoCrates: Mesh[];
  passengerMeshes: Mesh[];
  roofCrates: Mesh[];
}

export interface WindshieldCrackOverlay {
  mesh: Mesh;
  texture: DynamicTexture;
  material: StandardMaterial;
  lastCrackLevel: number;
}

export interface PaintTargets {
  primaryMaterial: PBRMaterial;
  accentMaterial: PBRMaterial;
  primaryMeshes: Mesh[];
  accentMeshes: Mesh[];
}

export interface VehicleMeshBundle {
  vehicleId: string;
  category: VehicleCategory;
  chassisRoot: TransformNode;
  bodyRoot: TransformNode;
  wheels: WheelAssembly[];
  mirrors: MirrorUnit[];
  lights: LightRig;
  gauges: DashboardGauges;
  driverRig: DriverRigAnchors;
  cameraAnchors: Record<CameraMode, TransformNode>;
  cameraLookTargets: Record<CameraMode, TransformNode>;
  wipers: WiperUnit[];
  busDoors: BusDoorUnit | null;
  deformableParts: DeformablePart[];
  dynamicLoad: DynamicLoadVisuals;
  windshieldOverlay: WindshieldCrackOverlay;
  paintTargets: PaintTargets;
  /** Optional dedicated FS25-style tractor cockpit rig (attached on tractor GLBs). */
  tractorCockpit?: TractorCockpitRig | null;
  /** Optional interior cab frame + painted hood/cowl lip (attached on truck/bus GLBs). */
  glbCabFrame?: GlbCabFrameRig | null;
  /** Optional hitched tractor cargo trolley rig (attached on tractor GLBs). */
  trailerRig?: TractorTrailerRig | null;
  /** Shared PBR materials used by donor bundles (reused by tractor trailers). */
  sharedMaterials?: SharedVehicleMaterials;
  allMeshes: Mesh[];
  setDriveHand(hand: DriveHand): void;
  setCameraMode(mode: CameraMode): void;
  setCargoLoadRatio(ratio: number): void;
  setPassengerCount(count: number): void;
  dispose(): void;
}
