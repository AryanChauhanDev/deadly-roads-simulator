import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { VehicleSpec } from '../schemas/vehicle.ts';
import {
  MeshBatch,
  createPbrMaterial,
  mutedPaintColor,
  type SharedVehicleMaterials,
} from './VehicleBuilderShared.ts';

export interface GlbCabFrameRig {
  root: TransformNode;
  meshes: Mesh[];
  /** Left & right outer A-pillar mount points in bodyRoot local space. */
  mirrorMountLeft: Vector3;
  mirrorMountRight: Vector3;
  setVisible(visible: boolean): void;
  setPaintColor(hex: string): void;
  dispose(): void;
}

const BONNETED_ARCHETYPES = new Set([
  'bonneted-tipper',
  'logging',
  'army-6x6',
  'pickup',
  'crane',
  'cement-mixer',
  'flatbed',
]);

/**
 * Lightweight interior cab enclosure + painted hood/cowl nose for GLB trucks
 * and buses in 'cab' view (only 2–3 draw calls).
 *
 * GlbVehicleBundle hides the solid exterior GLB shell in interior camera modes
 * so panels never block the windshield; without this frame, the donor dash
 * floats in mid-air with orphan side mirrors and missing A-pillars/doors/hood.
 */
export function buildGlbCabFrame(
  scene: Scene,
  bodyRoot: TransformNode,
  prefix: string,
  spec: VehicleSpec,
  archetype: string,
  driverBaseY: number,
  driverBaseZ: number,
  mats: SharedVehicleMaterials,
): GlbCabFrameRig {
  const root = new TransformNode(`${prefix}-glb-cab-frame`, scene);
  root.parent = bodyRoot;

  const isBus = spec.category === 'bus';
  const isBonneted = !isBus && BONNETED_ARCHETYPES.has(archetype.toLowerCase());
  const halfW = Math.min(1.18, Math.max(0.92, spec.widthM * 0.445));
  const dashY = driverBaseY + (isBus ? 0.56 : 0.65);
  const dashZ = driverBaseZ + (isBus ? 0.78 : 0.74);

  // Dimensions tuned directly to match the ETS2/SnowRunner truck & Bus Sim 21 coach sightlines
  const roofY = dashY + (isBus ? 1.06 : 0.94);
  const pillarBaseZ = dashZ + 0.14;
  const pillarTopZ = dashZ - (isBus ? 0.04 : 0.08);
  const doorRearZ = driverBaseZ - 0.58;
  const sillY = dashY - (isBus ? 0.10 : 0.06);

  const trimMat = createPbrMaterial(scene, `${prefix}-cabframe-trim`, '#1d2126', 0.84, 0.05);
  const gasketMat = createPbrMaterial(scene, `${prefix}-cabframe-gasket`, '#111418', 0.92, 0.02);
  const hoodPaintMat = createPbrMaterial(scene, `${prefix}-cabframe-hood`, spec.primaryColor, 0.42, 0.28);
  hoodPaintMat.albedoColor = mutedPaintColor(spec.primaryColor, 0.28, 0.92);

  const meshes: Mesh[] = [];
  const trimBatch = new MeshBatch(scene, `${prefix}-glb-cabframe-trim`);

  // Slim left & right angled A-pillars connecting outer dash straight up to upper header
  const pillarR = isBus ? 0.046 : 0.058;
  for (const side of [-1, 1]) {
    const xBase = side * halfW;
    const xTop = side * (halfW - (isBus ? 0.05 : 0.07));
    trimBatch.strut(
      trimMat,
      new Vector3(xBase, sillY - 0.08, pillarBaseZ),
      new Vector3(xTop, roofY, pillarTopZ),
      pillarR,
      8,
    );
    // Thin interior rubber gasket trim hugging the inner A-pillar edge
    trimBatch.strut(
      gasketMat,
      new Vector3(xBase - side * 0.032, sillY - 0.02, pillarBaseZ + 0.018),
      new Vector3(xTop - side * 0.028, roofY - 0.02, pillarTopZ + 0.018),
      0.016,
      6,
    );

    // Side window upper drip rail / door header back past driver shoulders
    trimBatch.strut(
      trimMat,
      new Vector3(xTop, roofY, pillarTopZ),
      new Vector3(xTop, roofY + 0.02, doorRearZ),
      0.042,
      6,
    );

    // Side door upper sill & sculpted inner door card so dash edges NEVER float in air
    trimBatch.box(
      trimMat,
      0.095,
      0.46,
      pillarBaseZ - doorRearZ + 0.12,
      {
        pos: [
          side * (halfW + 0.01),
          sillY - 0.24,
          (pillarBaseZ + doorRearZ) * 0.5,
        ],
      },
      0.024,
    );
    // Door upper window-sill rubber ledge / armrest
    trimBatch.box(
      gasketMat,
      0.11,
      0.036,
      pillarBaseZ - doorRearZ + 0.08,
      {
        pos: [
          side * (halfW - 0.01),
          sillY - 0.01,
          (pillarBaseZ + doorRearZ) * 0.5,
        ],
      },
      0.01,
    );
  }

  // Slim upper windshield header / roof brow (frames top edge cleanly without stealing road view)
  const browSpan = (halfW - (isBus ? 0.04 : 0.06)) * 2 + 0.08;
  trimBatch.box(
    trimMat,
    browSpan,
    isBus ? 0.085 : 0.105,
    0.26,
    { pos: [0, roofY + 0.02, pillarTopZ - 0.08], rot: [0.08, 0, 0] },
    0.022,
  );
  // Crisp lower windshield rubber cowl gasket sealing the dash to the painted nose
  trimBatch.box(
    gasketMat,
    halfW * 2 + 0.12,
    0.044,
    0.085,
    { pos: [0, dashY + (isBus ? 0.125 : 0.145), pillarBaseZ + 0.02] },
    0.012,
  );

  // Subtle floor/firewall side kick panels tying dash corners cleanly to door cards
  for (const side of [-1, 1]) {
    trimBatch.box(
      gasketMat,
      0.08,
      0.44,
      0.24,
      { pos: [side * (halfW - 0.01), sillY - 0.26, pillarBaseZ - 0.04] },
      0.016,
    );
  }

  // Solid physical tubular mirror mounting arms bolted straight into the A-pillars!
  const mirrorY = dashY + (isBus ? 0.42 : 0.34);
  const mirrorZ = pillarBaseZ + 0.08;
  const mirrorMountLeft = new Vector3(-(halfW + 0.22), mirrorY, mirrorZ);
  const mirrorMountRight = new Vector3(halfW + 0.22, mirrorY, mirrorZ);
  for (const [side, target] of [
    [-1, mirrorMountLeft],
    [1, mirrorMountRight],
  ] as const) {
    const pillarX = side * (halfW - 0.02);
    trimBatch.strut(
      mats.darkSteelMat,
      new Vector3(pillarX, mirrorY + 0.12, pillarBaseZ - 0.02),
      new Vector3(target.x - side * 0.04, mirrorY + 0.10, target.z - 0.02),
      0.016,
      6,
    );
    trimBatch.strut(
      mats.darkSteelMat,
      new Vector3(pillarX, mirrorY - 0.12, pillarBaseZ - 0.02),
      new Vector3(target.x - side * 0.04, mirrorY - 0.10, target.z - 0.02),
      0.016,
      6,
    );
    // Small bolted flange on the A-pillar
    trimBatch.box(
      mats.darkSteelMat,
      0.036,
      0.28,
      0.048,
      { pos: [pillarX, mirrorY, pillarBaseZ - 0.02] },
      0.008,
    );
  }

  // Build trim & A-pillar frame (1 merged draw call)
  trimBatch.build(root, meshes);

  // Subtle painted exterior hood/cowl lip visible right above the dash gasket
  const hoodBatch = new MeshBatch(scene, `${prefix}-glb-cabframe-hood`);
  if (isBonneted) {
    const hoodLen = archetype === 'pickup' ? 0.88 : 0.78;
    const hoodY = dashY + 0.07;
    const hoodZ = pillarBaseZ + hoodLen * 0.5 + 0.03;
    // Main sloped painted engine bonnet
    hoodBatch.box(
      hoodPaintMat,
      halfW * 1.16,
      0.16,
      hoodLen,
      { pos: [0, hoodY, hoodZ], rot: [0.09, 0, 0] },
      0.045,
    );
    // Twin subtle fender crown shoulders flanking the hood
    for (const side of [-1, 1]) {
      hoodBatch.box(
        hoodPaintMat,
        0.34,
        0.13,
        hoodLen * 0.92,
        { pos: [side * (halfW * 0.78), hoodY - 0.04, hoodZ - 0.03], rot: [0.11, side * -0.05, 0] },
        0.04,
      );
    }
    // Center hood ridge line for clear forward road-lane aiming reference
    hoodBatch.box(
      gasketMat,
      0.032,
      0.022,
      hoodLen * 0.88,
      { pos: [0, hoodY + 0.088, hoodZ - 0.01], rot: [0.09, 0, 0] },
      0.008,
    );
  } else {
    // Sleek low curved painted cowl lip for cabover trucks & panoramic coaches
    const lipY = dashY + (isBus ? 0.08 : 0.11);
    hoodBatch.box(
      hoodPaintMat,
      halfW * 1.98,
      0.085,
      0.24,
      { pos: [0, lipY, pillarBaseZ + 0.12], rot: [0.16, 0, 0] },
      0.026,
    );
  }
  hoodBatch.build(root, meshes);

  // Start hidden (only enabled in interior 'cab' view)
  for (const m of meshes) m.isVisible = false;

  return {
    root,
    meshes,
    mirrorMountLeft,
    mirrorMountRight,
    setVisible: (visible: boolean) => {
      for (const m of meshes) m.isVisible = visible;
    },
    setPaintColor: (hex: string) => {
      hoodPaintMat.albedoColor = mutedPaintColor(hex, 0.28, 0.92);
      hoodPaintMat.emissiveColor = new Color3(0, 0, 0);
    },
    dispose: () => {
      trimMat.dispose();
      gasketMat.dispose();
      hoodPaintMat.dispose();
      root.dispose(false, true);
    },
  };
}
