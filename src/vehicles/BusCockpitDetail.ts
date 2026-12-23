import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { DriveHand } from '../schemas/index.ts';
import {
  MeshBatch,
  createEmissiveMaterial,
  createPbrMaterial,
  type SharedVehicleMaterials,
} from './VehicleBuilderShared.ts';

/**
 * Dedicated modern touring coach / transit bus cockpit builder
 * (inspired by Bus Simulator 21 / Setra / Mercedes Tourismo).
 *
 * Coordinate convention (in `root` local space):
 * - Origin `(0, 0, 0)` sits at the vehicle centerline at the base of the
 *   panoramic windshield (`OriginalBusBuilder`: `y = baseY + 0.56`, `z = baseZ + 0.78`).
 * - `+Z` points forward toward the windshield; `-Z` points toward the driver.
 * - `+Y` points up; `+X` is right.
 *
 * Design highlights:
 * - Low-slung wide sweeping dark-graphite coach dashboard (top sits low so
 *   65–72% of the frame stays clear panoramic road & cliff view).
 * - Slim flush pod collar grounding the instrument cluster separately from any
 *   side/center consoles (zero overlapping clutter behind the steering rim).
 * - Transit-authentic outboard side console (swaps cleanly on `setDriveHand`)
 *   with Canvas-drawn `ROUTE 04 · PASSENGER DECK · DOOR CLOSED` status screen,
 *   illuminated green/amber door buttons, stop-request indicator bar, compact
 *   climate dials, and animated coach retarder/selector stalk.
 * - Slim wraparound dashboard brow/ledge and slim left/right interior A-pillar
 *   frame accents returned separately as `cabFrameMeshes` so `GlbVehicleBundle`
 *   can frame ALL 50 GLB buses cleanly in Cab & Passenger view.
 */

export interface BusCockpitDetailOptions {
  /** Shared vehicle material palette from the parent bundle. */
  mats: SharedVehicleMaterials;
  /** Initial drive hand (`LHD` seats driver on -X, `RHD` on +X). Default `'RHD'`. */
  driveHand?: DriveHand;
  /** Interior half-width to the A-pillars in meters. Default `1.12`. */
  halfWidthM?: number;
  /** Driver X offset magnitude from centerline. Default `0.66`. */
  driverXAbs?: number;
  /** Optional width scale for narrower buses/minibuses. Default `1.0`. */
  widthScale?: number;
  /** Include truck-width floating grab handles (disabled by default on wide coaches). */
  showGrabHandles?: boolean;
  /** Route text drawn on the transit terminal screen. */
  routeLabel?: string;
  /** Door state text drawn on the transit terminal screen. */
  doorStatusLabel?: string;
  /** Include slim interior rest pantograph wiper silhouettes (disable when host animates real blades). */
  showPantographWipers?: boolean;
  /** Build `cabFrameMeshes` (wraparound brow/ledge + slim A-pillar accents + header bar). Default `true`. */
  includeCabFrame?: boolean;
  /** Optional array to append created meshes into (e.g. parent bundle `allMeshes`). */
  allMeshes?: Mesh[];
}

export interface BusCockpitDetailResult {
  root: TransformNode;
  meshes: Mesh[];
  /** Slim wraparound brow/ledge, left/right A-pillar accents, and upper header trim. */
  cabFrameMeshes: Mesh[];
  /** Low-profile coach gear-selector / retarder stalk pivot animated by VehicleAnimationController. */
  gearShifterPivot: TransformNode;
  /** Backlit materials suitable for night-mode dimming/brightening hooks. */
  backlightMats: StandardMaterial[];
  /** Repositions the driver pod collar, outboard transit console, and selector for LHD/RHD. */
  setDriveHand: (hand: DriveHand) => void;
  /** Disposes textures, custom materials, and the `root` TransformNode tree. */
  dispose: () => void;
}

function drawTransitTerminalScreen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  routeLabel: string,
  doorStatusLabel: string,
): void {
  // Deep matte slate-glass backing
  ctx.fillStyle = '#090e14';
  ctx.fillRect(0, 0, w, h);

  // Subtle top bezel header bar
  const headerGrad = ctx.createLinearGradient(0, 0, w, 0);
  headerGrad.addColorStop(0, '#0f2436');
  headerGrad.addColorStop(1, '#123142');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(8, 8, w - 16, Math.round(h * 0.24));

  // Border frame
  ctx.strokeStyle = '#2c4c63';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  // Header text: route code + deck label
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(h * 0.135)}px monospace`;
  ctx.fillText(routeLabel, 22, Math.round(h * 0.20));

  ctx.fillStyle = '#67e8f9';
  ctx.textAlign = 'right';
  ctx.font = `bold ${Math.round(h * 0.095)}px sans-serif`;
  ctx.fillText('PASSENGER DECK', w - 22, Math.round(h * 0.20));

  // Door status pill banner
  const pillY = Math.round(h * 0.34);
  const pillH = Math.round(h * 0.22);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
  ctx.fillRect(20, pillY, w - 40, pillH);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, pillY, w - 40, pillH);

  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(46, pillY + pillH / 2, Math.round(pillH * 0.20), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#d1fae5';
  ctx.textAlign = 'left';
  ctx.font = `bold ${Math.round(h * 0.115)}px monospace`;
  ctx.fillText(doorStatusLabel, 72, pillY + pillH / 2 + 1);

  // Lower compact telemetry cells: FARE · PAX · HVAC · STOP
  const cells: ReadonlyArray<{ k: string; v: string; c: string }> = [
    { k: 'ROUTE STATUS', v: 'ON TIME', c: '#38bdf8' },
    { k: 'CAB CLIMATE', v: '21.5°C', c: '#e2e8f0' },
    { k: 'RETARDER', v: 'READY', c: '#fbbf24' },
  ];
  const cellY = Math.round(h * 0.64);
  const cellH = Math.round(h * 0.26);
  const gap = 10;
  const cellW = Math.floor((w - 40 - gap * (cells.length - 1)) / cells.length);
  cells.forEach((cell, i) => {
    const cx = 20 + i * (cellW + gap);
    ctx.fillStyle = '#0f1722';
    ctx.fillRect(cx, cellY, cellW, cellH);
    ctx.strokeStyle = '#243447';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx, cellY, cellW, cellH);
    ctx.fillStyle = '#7c8ea3';
    ctx.textAlign = 'left';
    ctx.font = `bold ${Math.round(h * 0.068)}px sans-serif`;
    ctx.fillText(cell.k, cx + 10, cellY + Math.round(cellH * 0.30));
    ctx.fillStyle = cell.c;
    ctx.font = `bold ${Math.round(h * 0.095)}px monospace`;
    ctx.fillText(cell.v, cx + 10, cellY + Math.round(cellH * 0.69));
  });
}

function drawStopRequestStrip(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  ctx.fillStyle = '#120d0a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#473322';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, w - 6, h - 6);
  // Subtle illuminated amber standby dots + clear STOP REQ legend
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(28, h / 2, Math.round(h * 0.18), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde68a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(h * 0.44)}px monospace`;
  ctx.fillText('STOP REQUEST · STANDBY', w / 2 + 12, h / 2 + 1);
}

/**
 * Dedicated modern touring coach steering wheel (wider, thinner rim,
 * flatter angle-friendly hub, wide-open upper arc for clear gauge visibility,
 * cruise/menu thumb switches, and dedicated retarder + signal stalks).
 */
export function createCoachSteeringWheelAssembly(
  scene: Scene,
  prefix: string,
  columnPivot: TransformNode,
  wheelPivot: TransformNode,
  mats: SharedVehicleMaterials,
  allMeshes: Mesh[],
): void {
  const graphiteMat = mats.dashVinylMat ?? mats.interiorTrimMat;
  const brushedMat = mats.brushedMetalMat ?? mats.darkSteelMat;
  const ribbedMat = mats.ribbedRubberMat ?? mats.rubberMat;
  const chromeMat = mats.chromeMat ?? mats.darkSteelMat;

  const columnBatch = new MeshBatch(scene, `${prefix}-coach-steer-column`);
  // Tapered telescopic coach steering column shaft + floor bellows boot
  columnBatch.cyl(mats.darkSteelMat, 0.56, 0.068, { pos: [0, -0.26, 0] }, 14);
  for (let r = 0; r < 3; r++) {
    columnBatch.torus(ribbedMat, 0.115 - r * 0.010, 0.019, { pos: [0, -0.38 - r * 0.036, 0] });
  }
  // Slim contoured graphite column shroud
  columnBatch.box(graphiteMat, 0.128, 0.22, 0.125, { pos: [0, -0.075, 0] }, 0.032);
  columnBatch.cyl(chromeMat, 0.032, 0.022, { pos: [0.07, -0.06, -0.01], rot: [0, 0, Math.PI / 2] }, 10);
  // Left stalk: turn signal + headlamp/high-beam paddle
  columnBatch.strut(mats.panelGapMat, new Vector3(-0.055, -0.025, 0), new Vector3(-0.225, 0.020, 0.016), 0.015, 8);
  columnBatch.cyl(graphiteMat, 0.052, 0.022, { pos: [-0.232, 0.024, 0.016], rot: [0, 0, Math.PI / 2 - 0.16] }, 10);
  // Right stalk: multi-stage coach retarder + wiper control paddle
  columnBatch.strut(mats.panelGapMat, new Vector3(0.055, -0.025, 0), new Vector3(0.245, 0.012, 0.018), 0.016, 8);
  columnBatch.cyl(graphiteMat, 0.064, 0.025, { pos: [0.252, 0.014, 0.018], rot: [0, 0, Math.PI / 2 + 0.10] }, 12);
  // Amber tip ring indicating retarder detent notches on right stalk
  columnBatch.torus(mats.markerMat, 0.027, 0.005, { pos: [0.268, 0.012, 0.018], rot: [0, 0, Math.PI / 2 + 0.10] });
  columnBatch.build(columnPivot, allMeshes);

  // Wider (0.43 m diameter), thinner-rim (0.026 m) modern touring coach 4-spoke wheel
  const wheelBatch = new MeshBatch(scene, `${prefix}-coach-steer-wheel`);
  const rimRadius = 0.215;
  wheelBatch.torus(graphiteMat, rimRadius * 2, 0.026);
  // Subtle muted slate-silver 12-o'clock top stitch marker (not a loud racing stripe)
  wheelBatch.cyl(brushedMat, 0.022, 0.029, {
    pos: [0, 0, rimRadius],
    rot: [0, 0, Math.PI / 2],
  }, 10);
  // Wide sculpted touring-coach horn/airbag boss with slim metallic trim ring
  wheelBatch.cyl(graphiteMat, 0.044, 0.148, { pos: [0, 0.009, 0] }, 22, 0.132);
  wheelBatch.torus(brushedMat, 0.128, 0.008, { pos: [0, 0.028, 0] });
  wheelBatch.cyl(brushedMat, 0.012, 0.056, { pos: [0, 0.032, 0] }, 16);
  wheelBatch.box(chromeMat, 0.036, 0.006, 0.008, { pos: [0, 0.039, 0.005] }, 0.002);
  wheelBatch.box(chromeMat, 0.022, 0.006, 0.008, { pos: [0, 0.039, -0.007] }, 0.002);

  // 4 sleek swept spokes keeping the ENTIRE upper arc (~10 o'clock to ~2 o'clock) wide open!
  const spokeAngles = [-0.08, Math.PI + 0.08, -Math.PI * 0.36, -Math.PI * 0.64];
  for (let i = 0; i < spokeAngles.length; i++) {
    const a = spokeAngles[i];
    const spokeW = i < 2 ? 0.042 : 0.034;
    wheelBatch.box(brushedMat, spokeW, 0.016, 0.165, {
      pos: [Math.cos(a) * 0.124, -0.001, Math.sin(a) * 0.124],
      rot: [0, -a + Math.PI / 2, 0],
    }, 0.007);
    wheelBatch.box(graphiteMat, spokeW * 0.72, 0.010, 0.095, {
      pos: [Math.cos(a) * 0.120, 0.008, Math.sin(a) * 0.120],
      rot: [0, -a + Math.PI / 2, 0],
    }, 0.004);
  }
  // Compact cruise / menu thumb-button pods on left & right horizontal spokes
  for (const side of [-1, 1]) {
    wheelBatch.box(mats.panelGapMat, 0.040, 0.012, 0.034, {
      pos: [side * 0.122, 0.014, -0.010],
    }, 0.004);
    wheelBatch.box(chromeMat, 0.014, 0.006, 0.010, {
      pos: [side * 0.122, 0.020, -0.003],
    }, 0.002);
    wheelBatch.box(chromeMat, 0.014, 0.006, 0.010, {
      pos: [side * 0.122, 0.020, -0.018],
    }, 0.002);
  }
  wheelBatch.build(wheelPivot, allMeshes);
}

/**
 * Builds the dedicated Bus Simulator 21-inspired touring coach cockpit detail.
 * Mount `result.root` at `(0, baseY + 0.56, baseZ + 0.78)` under `bodyRoot`.
 */
export function buildBusCockpitDetail(
  scene: Scene,
  prefix: string,
  parent: TransformNode,
  options: BusCockpitDetailOptions,
): BusCockpitDetailResult {
  const mats = options.mats;
  const widthScale = options.widthScale ?? 1.0;
  const halfW = (options.halfWidthM ?? 1.12) * widthScale;
  const driverXAbs = (options.driverXAbs ?? 0.66) * widthScale;
  const showGrabHandles = options.showGrabHandles ?? false;
  const showPantographWipers = options.showPantographWipers ?? true;
  const includeCabFrame = options.includeCabFrame ?? true;
  const routeLabel = options.routeLabel ?? 'ROUTE 04';
  const doorStatusLabel = options.doorStatusLabel ?? 'DOOR CLOSED';

  const root = new TransformNode(`${prefix}-bus-cockpit-root`, scene);
  root.parent = parent;

  const meshes: Mesh[] = [];
  const cabFrameMeshes: Mesh[] = [];
  const ownedMaterials: Material[] = [];
  const ownedTextures: DynamicTexture[] = [];
  const backlightMats: StandardMaterial[] = [];

  const track = (mesh: Mesh, isFrame = false): Mesh => {
    meshes.push(mesh);
    if (isFrame) cabFrameMeshes.push(mesh);
    options.allMeshes?.push(mesh);
    return mesh;
  };

  // Dedicated rich dark-graphite coach palette
  const graphiteMat = createPbrMaterial(scene, `${prefix}-bus-dash-graphite`, '#1a1e24', 0.06, 0.72);
  const darkSlateMat = createPbrMaterial(scene, `${prefix}-bus-dash-slate`, '#111419', 0.08, 0.80);
  const softTrimMat = createPbrMaterial(scene, `${prefix}-bus-dash-trim`, '#272d36', 0.14, 0.58);
  const pillarMat = createPbrMaterial(scene, `${prefix}-bus-apillar-trim`, '#15181e', 0.05, 0.78);
  const doorGreenMat = createEmissiveMaterial(
    scene,
    `${prefix}-bus-btn-door-green`,
    new Color3(0.08, 0.52, 0.28),
    new Color3(0.08, 0.88, 0.42),
  );
  const doorAmberMat = createEmissiveMaterial(
    scene,
    `${prefix}-bus-btn-door-amber`,
    new Color3(0.62, 0.36, 0.06),
    new Color3(0.95, 0.58, 0.10),
  );
  const rampBlueMat = createEmissiveMaterial(
    scene,
    `${prefix}-bus-btn-ramp-blue`,
    new Color3(0.10, 0.32, 0.62),
    new Color3(0.12, 0.48, 0.92),
  );
  const airYellowMat = createPbrMaterial(scene, `${prefix}-bus-air-yellow`, '#d9a422', 0.05, 0.42);
  const airRedMat = createPbrMaterial(scene, `${prefix}-bus-air-red`, '#b82a22', 0.05, 0.42);
  const brushedMat = mats.brushedMetalMat ?? mats.darkSteelMat;
  const chromeMat = mats.chromeMat ?? mats.darkSteelMat;

  ownedMaterials.push(
    graphiteMat,
    darkSlateMat,
    softTrimMat,
    pillarMat,
    doorGreenMat,
    doorAmberMat,
    rampBlueMat,
    airYellowMat,
    airRedMat,
  );
  backlightMats.push(doorGreenMat, doorAmberMat, rampBlueMat);

  /* ---- 1. Low-slung wide sweeping dark-graphite coach dashboard ---- */
  const dashBatch = new MeshBatch(scene, `${prefix}-bus-dash-main`);
  const fullW = halfW * 2.02;
  // Main low deck: top rests cleanly around y = 0.03 (1.74 body Y) so ~65–72% stays clear road!
  dashBatch.box(graphiteMat, fullW, 0.14, 0.42, { pos: [0, -0.06, -0.02], rot: [0.04, 0, 0] }, 0.038);
  // Recessed dark anti-glare windshield top pad running edge-to-edge
  dashBatch.box(darkSlateMat, fullW - 0.04, 0.042, 0.24, { pos: [0, 0.015, 0.08], rot: [0.05, 0, 0] }, 0.018);
  // Lower contoured fascia apron & knee clearance panel
  dashBatch.box(darkSlateMat, fullW - 0.08, 0.24, 0.12, { pos: [0, -0.22, -0.18] }, 0.026);
  // Brushed dark-aluminum horizontal coach signature accent blade
  dashBatch.box(brushedMat, fullW - 0.14, 0.018, 0.024, { pos: [0, -0.065, -0.232] }, 0.005);
  // Defroster slit row tucked flush along the windshield base
  for (let i = -3; i <= 3; i++) {
    dashBatch.box(mats.panelGapMat, 0.18 * widthScale, 0.010, 0.034, {
      pos: [i * 0.26 * widthScale, 0.034, 0.14],
      rot: [0.05, 0, 0],
    }, 0.003);
  }
  // Flush center horizontal air vents (kept strictly low, zero towering center screen!)
  for (const vx of [-0.14, 0.14]) {
    dashBatch.box(mats.panelGapMat, 0.18, 0.054, 0.018, { pos: [vx * widthScale, -0.025, -0.228], rot: [0.10, 0, 0] }, 0.006);
    for (let s = 0; s < 3; s++) {
      dashBatch.box(softTrimMat, 0.165, 0.009, 0.016, {
        pos: [vx * widthScale, -0.008 - s * 0.017, -0.234],
        rot: [0.10, 0, 0],
      }, 0.003);
    }
  }
  // Flush slim hazard / interior-light / beacon switch strip on center lower rail
  const centerLedMats = [doorAmberMat, doorGreenMat, rampBlueMat, doorAmberMat];
  centerLedMats.forEach((m, i) => {
    const sx = (-0.09 + i * 0.06) * widthScale;
    dashBatch.box(mats.panelGapMat, 0.034, 0.044, 0.014, { pos: [sx, -0.105, -0.226], rot: [0.12, 0, 0] }, 0.004);
    dashBatch.box(m, 0.018, 0.008, 0.014, { pos: [sx, -0.093, -0.233], rot: [0.12, 0, 0] }, 0.002);
  });
  dashBatch.build(root, []).forEach((m) => track(m, false));

  /* ---- 2. Driver-side flush pod apron (grounds the 6-dial pod cleanly) ---- */
  const podWing = new TransformNode(`${prefix}-bus-pod-wing`, scene);
  podWing.parent = root;
  const podWingBatch = new MeshBatch(scene, `${prefix}-bus-pod-apron`);
  // Sweeping slim dark collar seating the instrument pod flush on top of the low deck
  podWingBatch.box(graphiteMat, 0.60 * widthScale, 0.165, 0.24, { pos: [0, 0.088, 0.0], rot: [0.10, 0, 0] }, 0.032);
  podWingBatch.box(brushedMat, 0.56 * widthScale, 0.012, 0.022, { pos: [0, 0.015, -0.122] }, 0.004);
  podWingBatch.build(podWing, []).forEach((m) => track(m, false));

  /* ---- 3. Transit-authentic outboard side console (swaps cleanly for LHD/RHD) ---- */
  const sideConsole = new TransformNode(`${prefix}-bus-side-console`, scene);
  sideConsole.parent = root;

  const consoleBatch = new MeshBatch(scene, `${prefix}-bus-side-console-body`);
  // Compact sculpted angled outboard deck sitting cleanly beside the driver's arm/window
  consoleBatch.box(graphiteMat, 0.24, 0.12, 0.34, { pos: [0, -0.075, -0.16], rot: [0.05, 0, 0] }, 0.026);
  // Sloped terminal bezel housing facing UP/BACK toward the driver (+X rotation tilts -Z face up!)
  consoleBatch.box(darkSlateMat, 0.228, 0.148, 0.032, { pos: [0, 0.044, -0.172], rot: [0.34, 0, 0] }, 0.012);
  consoleBatch.box(brushedMat, 0.214, 0.132, 0.012, { pos: [0, 0.050, -0.188], rot: [0.34, 0, 0] }, 0.005);
  // Illuminated green (front door), amber (rear door), and blue (kneel/ramp) push-buttons
  const btnSpecs: ReadonlyArray<{ x: number; mat: Material }> = [
    { x: -0.064, mat: doorGreenMat },
    { x: 0.0, mat: doorAmberMat },
    { x: 0.064, mat: rampBlueMat },
  ];
  for (const btn of btnSpecs) {
    consoleBatch.box(mats.panelGapMat, 0.046, 0.030, 0.018, { pos: [btn.x, -0.052, -0.278], rot: [0.45, 0, 0] }, 0.005);
    consoleBatch.box(btn.mat, 0.034, 0.017, 0.016, { pos: [btn.x, -0.048, -0.288], rot: [0.45, 0, 0] }, 0.004);
  }
  // Compact rotary climate dials below the door buttons
  for (const kx of [-0.064, 0.0, 0.064]) {
    consoleBatch.cyl(chromeMat, 0.020, 0.034, { pos: [kx, -0.098, -0.296], rot: [Math.PI / 2 + 0.35, 0, 0] }, 12);
    consoleBatch.box(darkSlateMat, 0.018, 0.018, 0.018, { pos: [kx, -0.095, -0.306], rot: [0.35, 0, 0] }, 0.004);
  }
  // Compact recessed yellow parking brake + red emergency air-brake push-buttons
  consoleBatch.box(mats.panelGapMat, 0.038, 0.028, 0.018, { pos: [-0.048, -0.062, -0.332] }, 0.005);
  consoleBatch.box(airYellowMat, 0.026, 0.020, 0.022, { pos: [-0.048, -0.062, -0.342], rot: [0, 0, Math.PI / 4] }, 0.005);
  consoleBatch.cyl(airRedMat, 0.020, 0.030, { pos: [0.048, -0.062, -0.342], rot: [Math.PI / 2, 0, 0] }, 10);
  consoleBatch.build(sideConsole, []).forEach((m) => track(m, false));

  // Crisp Canvas-drawn transit fare/route status terminal screen
  const screenTex = new DynamicTexture(`${prefix}-bus-terminal-tex`, { width: 512, height: 256 }, scene, true);
  const screenCtx = screenTex.getContext() as unknown as CanvasRenderingContext2D | null;
  if (screenCtx) drawTransitTerminalScreen(screenCtx, 512, 256, routeLabel, doorStatusLabel);
  screenTex.update(true);
  screenTex.anisotropicFilteringLevel = 8;
  ownedTextures.push(screenTex);

  const screenMat = new StandardMaterial(`${prefix}-bus-terminal-mat`, scene);
  screenMat.diffuseTexture = screenTex;
  screenMat.emissiveTexture = screenTex;
  screenMat.emissiveColor = new Color3(0.92, 0.96, 1.0);
  screenMat.specularColor = new Color3(0.06, 0.06, 0.06);
  screenMat.disableLighting = true;
  ownedMaterials.push(screenMat);
  backlightMats.push(screenMat);

  const screenPlane = CreatePlane(`${prefix}-bus-terminal-screen`, { width: 0.196, height: 0.098 }, scene);
  screenPlane.parent = sideConsole;
  screenPlane.position.set(0, 0.052, -0.197);
  screenPlane.rotation.x = 0.34;
  screenPlane.material = screenMat;
  screenPlane.isPickable = false;
  track(screenPlane, false);

  // Stop-request indicator bar tucked neatly along the top edge of the terminal bezel
  const stopTex = new DynamicTexture(`${prefix}-bus-stop-req-tex`, { width: 512, height: 64 }, scene, true);
  const stopCtx = stopTex.getContext() as unknown as CanvasRenderingContext2D | null;
  if (stopCtx) drawStopRequestStrip(stopCtx, 512, 64);
  stopTex.update(true);
  ownedTextures.push(stopTex);

  const stopMat = new StandardMaterial(`${prefix}-bus-stop-req-mat`, scene);
  stopMat.diffuseTexture = stopTex;
  stopMat.emissiveTexture = stopTex;
  stopMat.emissiveColor = new Color3(0.9, 0.85, 0.72);
  stopMat.disableLighting = true;
  ownedMaterials.push(stopMat);
  backlightMats.push(stopMat);

  const stopBar = CreatePlane(`${prefix}-bus-stop-req-bar`, { width: 0.196, height: 0.022 }, scene);
  stopBar.parent = sideConsole;
  stopBar.position.set(0, 0.114, -0.175);
  stopBar.rotation.x = 0.34;
  stopBar.material = stopMat;
  stopBar.isPickable = false;
  track(stopBar, false);

  // Animated coach gear-selector / retarder stalk mounted cleanly inside the outboard console
  const gearShifterPivot = new TransformNode(`${prefix}-bus-retarder-selector-piv`, scene);
  gearShifterPivot.parent = sideConsole;
  gearShifterPivot.position.set(0, -0.025, -0.36);
  const stalkBatch = new MeshBatch(scene, `${prefix}-bus-selector-stalk`);
  stalkBatch.cyl(mats.ribbedRubberMat ?? mats.rubberMat, 0.042, 0.052, { pos: [0, 0.015, 0] }, 10);
  stalkBatch.strut(mats.darkSteelMat, new Vector3(0, 0.02, 0), new Vector3(0, 0.135, 0), 0.016, 8);
  stalkBatch.box(graphiteMat, 0.046, 0.036, 0.064, { pos: [0, 0.145, 0] }, 0.012);
  stalkBatch.box(doorAmberMat, 0.028, 0.008, 0.018, { pos: [0, 0.165, -0.012] }, 0.002);
  stalkBatch.build(gearShifterPivot, []).forEach((m) => track(m, false));

  /* ---- 4. Optional slim interior rest pantograph wiper arms (for GLB buses) ---- */
  if (showPantographWipers) {
    const wiperBatch = new MeshBatch(scene, `${prefix}-bus-pantograph-wipers`);
    for (const side of [-1, 1]) {
      const baseX = side * 0.42 * widthScale;
      // Dual parallel pantograph arms resting ultra-low along bottom windshield frit
      wiperBatch.strut(darkSlateMat, new Vector3(baseX, 0.042, 0.148), new Vector3(baseX - side * 0.34 * widthScale, 0.068, 0.145), 0.012, 6);
      wiperBatch.strut(darkSlateMat, new Vector3(baseX - side * 0.04, 0.036, 0.148), new Vector3(baseX - side * 0.36 * widthScale, 0.056, 0.145), 0.009, 6);
      wiperBatch.box(mats.rubberMat, 0.56 * widthScale, 0.014, 0.016, {
        pos: [baseX - side * 0.24 * widthScale, 0.062, 0.142],
        rot: [-0.09, 0, side * 0.025],
      }, 0.004);
      wiperBatch.cyl(mats.panelGapMat, 0.028, 0.034, { pos: [baseX, 0.038, 0.148] }, 10);
    }
    wiperBatch.build(root, []).forEach((m) => track(m, false));
  }

  /* ---- 5. Subtle wraparound brow/ledge & slim A-pillar accents (`cabFrameMeshes`) ---- */
  if (includeCabFrame) {
    const frameBatch = new MeshBatch(scene, `${prefix}-bus-cab-frame`);
    // Subtle dark wraparound dashboard windshield brow/ledge (flush with windshield base)
    frameBatch.box(darkSlateMat, fullW + 0.04, 0.034, 0.11, { pos: [0, 0.036, 0.135], rot: [0.06, 0, 0] }, 0.012);
    // Slim left & right interior A-pillar frame accents (tucked outside windshield glass edge!)
    for (const side of [-1, 1]) {
      const px = side * (halfW + 0.045);
      frameBatch.box(pillarMat, 0.056, 1.18, 0.072, {
        pos: [px, 0.62, 0.09],
        rot: [-0.09, side * 0.14, 0],
      }, 0.016);
      // Thin lower wraparound wing molding connecting A-pillar to dash side edge
      frameBatch.box(pillarMat, 0.048, 0.16, 0.42, {
        pos: [px - side * 0.01, -0.05, -0.10],
      }, 0.012);
      if (showGrabHandles) {
        frameBatch.strut(
          brushedMat,
          new Vector3(px - side * 0.04, 0.34, 0.06),
          new Vector3(px - side * 0.04, 0.72, 0.02),
          0.016,
          8,
        );
      }
    }
    // Ultra-slim upper windshield header trim bar + tucked flat sun-visor strip
    frameBatch.box(pillarMat, fullW + 0.08, 0.058, 0.085, { pos: [0, 1.19, 0.03], rot: [-0.09, 0, 0] }, 0.016);
    for (const side of [-1, 1]) {
      frameBatch.box(darkSlateMat, 0.72 * widthScale, 0.042, 0.018, {
        pos: [side * 0.44 * widthScale, 1.135, 0.02],
        rot: [-0.22, 0, 0],
      }, 0.008);
    }
    frameBatch.build(root, []).forEach((m) => track(m, true));
  }

  const setDriveHand = (hand: DriveHand): void => {
    const sign = hand === 'LHD' ? -1 : 1;
    // Align pod collar directly beneath the driver's instrument cluster
    podWing.position.set(sign * driverXAbs, 0, 0);
    // Offset outboard transit side console safely away from forward sightline & steering rim
    const consoleX = sign * Math.min(halfW - 0.17, driverXAbs + 0.30 * widthScale);
    sideConsole.position.set(consoleX, 0.01, -0.02);
    // Positive Y rotation turns -Z (screen front face) inward toward -X (driver on +X side).
    sideConsole.rotation.y = sign * 0.36;
  };
  setDriveHand(options.driveHand ?? 'RHD');

  return {
    root,
    meshes,
    cabFrameMeshes,
    gearShifterPivot,
    backlightMats,
    setDriveHand,
    dispose: () => {
      root.dispose(false, true);
      for (const tex of ownedTextures) tex.dispose();
      for (const mat of ownedMaterials) mat.dispose();
    },
  };
}
