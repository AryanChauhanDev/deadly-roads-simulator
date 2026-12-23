import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { VehicleSpec } from '../schemas/index.ts';
import {
  MeshBatch,
  createPbrMaterial,
  mutedPaintColor,
} from './VehicleBuilderShared.ts';

/**
 * Dedicated Farming Simulator 25–inspired tractor cockpit builder.
 *
 * Built around a centerline driver-seat coordinate origin `(0, 0, 0)` meant to
 * be positioned at `(0, driverBaseY, driverBaseZ)` in `bodyRoot` space:
 * - Narrow centerline curved dark-matte agricultural instrument pod with
 *   Canvas-drawn tachometer arc, fuel/coolant bars, digital speed/gear/range,
 *   hour-meter, and PTO/4WD/Diff-Lock/Hi-Lo/Beam/Brake LED icons.
 * - Steeply raked narrow steering column + smaller 0.35 m 3-spoke tractor
 *   wheel with a working rotating spinner knob, kept clear below the pod.
 * - Compact right-hand armrest console tucked low along the right fender line:
 *   multi-function hydraulic joystick, orange/red/yellow draft/PTO/throttle
 *   levers, rocker switches, and angled ISOBUS field-monitor terminal.
 * - Authentic sculpted tapered forward tractor hood/bonnet with slotted front
 *   grille edge, twin side louvers, round headlight pods, offset right-side
 *   matte-black diesel exhaust stack with hinged rain cap, curved painted rear
 *   mudguard fenders, and optional slim cab A-pillars + roof visor strip.
 */

export interface TractorCockpitTelemetry {
  speedKmh: number;
  rpm: number;
  rpmMax: number;
  gear: number;
  fuelPct: number;
  coolantC: number;
  awd: boolean;
  diffLock: boolean;
  lowRange: boolean;
  headlights: boolean;
  brake: boolean;
  /** Optional rear PTO engagement state. */
  pto?: boolean;
  /** Optional engine operating hours readout. */
  engineHours?: number;
  /** Optional rear trailer load percentage (0..100). */
  trailerLoadPct?: number;
}

export interface TractorCockpitOptions {
  /** Primary body paint color hex for hood/bonnet & rear mudguard fenders. */
  paintHex?: string;
  /** Secondary trim/accent color hex. */
  accentHex?: string;
  /** Distance (m) from driver seat baseZ to the front nose edge (+Z). */
  lengthToFrontM?: number;
  /** True for enclosed cabbed tractors; false for open-station orchard/compact/vintage tractors. */
  includeCabFrame?: boolean;
  /** Optional driver seat base Y offset above ground (m) for floor clearance tuning. */
  driverBaseY?: number;
}

export interface TractorCockpitRig {
  root: TransformNode;
  steeringWheelPivot: TransformNode;
  steeringColumnPivot: TransformNode;
  hoodMeshes: Mesh[];
  cabFrameMeshes: Mesh[];
  /** Recommended camera eye offset relative to `root` `(0, driverBaseY, driverBaseZ)`. */
  cabCameraOffset: Vector3;
  /** Recommended camera look target offset relative to `root`. */
  cabLookOffset: Vector3;
  updateTelemetry(telemetry: TractorCockpitTelemetry): void;
  setPaintColor(hex: string): void;
  setVisible(visible: boolean): void;
  meshes: Mesh[];
  dispose(): void;
}

/** Recommended driver-seat camera offsets relative to `TractorCockpitRig.root`. */
export const TRACTOR_CAB_CAMERA_OFFSET = new Vector3(0, 0.98, -0.22);
export const TRACTOR_CAB_LOOK_OFFSET = new Vector3(0, -0.46, 8.8);

const DEFAULT_ENGINE_HOURS = 142.8;
const POD_WIDTH_M = 0.38;
const POD_HEIGHT_M = 0.165;
const POD_FACE_Z = 0.715;
const POD_FACE_Y = 0.695;
/** Positive X rotation tilts plane normal `(0,0,-1)` upward toward driver eye. */
const POD_TILT_X = 0.3;

const STEER_COL_POS_Y = 0.475;
const STEER_COL_POS_Z = 0.46;
/** Steeply raked tractor steering column (~45° from vertical). */
const STEER_COL_TILT_X = -0.78;
const STEER_WHEEL_DIAM_M = 0.35;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function canUseCanvasTexture(scene: Scene): boolean {
  if (typeof document === 'undefined') return false;
  const eng = scene.getEngine();
  if (!eng) return false;
  if (/null/i.test(eng.name ?? '') || /null/i.test(eng.constructor?.name ?? '')) {
    return false;
  }
  return true;
}

function createSafeDynamicTexture(
  scene: Scene,
  name: string,
  width: number,
  height: number,
): { tex: DynamicTexture; ctx: CanvasRenderingContext2D } | null {
  if (!canUseCanvasTexture(scene)) return null;
  try {
    const tex = new DynamicTexture(name, { width, height }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
    if (!ctx) {
      tex.dispose();
      return null;
    }
    return { tex, ctx };
  } catch {
    return null;
  }
}

function formatTractorGear(gear: number, lowRange: boolean): string {
  if (!Number.isInteger(gear) || gear === 0) return 'N';
  if (gear < 0) return 'R';
  return `${lowRange ? 'L' : 'H'}${Math.min(gear, 9)}`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draw the high-contrast FS25-inspired centerline tractor instrument cluster (512x256).
 */
function drawInstrumentCluster(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tel: TractorCockpitTelemetry,
): void {
  const rpmMax = Number.isFinite(tel.rpmMax) && tel.rpmMax >= 800 ? tel.rpmMax : 2600;
  const rpm = clamp(Number.isFinite(tel.rpm) ? tel.rpm : 0, 0, rpmMax * 1.06);
  const rpmFrac = clamp(rpm / rpmMax, 0, 1);
  const speed = Number.isFinite(tel.speedKmh) ? Math.abs(tel.speedKmh) : 0;
  const fuelPct = clamp(Number.isFinite(tel.fuelPct) ? tel.fuelPct : 0, 0, 100);
  const coolantC = clamp(Number.isFinite(tel.coolantC) ? tel.coolantC : 80, 40, 125);
  const hours = Number.isFinite(tel.engineHours) ? tel.engineHours! : DEFAULT_ENGINE_HOURS;
  const pto = Boolean(tel.pto);

  // Matte recessed panel backdrop with soft radial dome glow
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 24, w * 0.5, h * 0.5, w * 0.58);
  bg.addColorStop(0, '#182026');
  bg.addColorStop(0.7, '#0f1418');
  bg.addColorStop(1, '#090c0f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Outer bezel frame
  ctx.strokeStyle = '#36414a';
  ctx.lineWidth = 4;
  roundRectPath(ctx, 4, 4, w - 8, h - 8, 16);
  ctx.stroke();

  // ---- Top LED telltale icon bar ----
  const icons: Array<{ label: string; on: boolean; bg: string; fg: string }> = [
    { label: 'PTO', on: pto, bg: '#5a3a08', fg: '#ffbe3b' },
    { label: '4WD', on: tel.awd, bg: '#0c4a3a', fg: '#4bf2b5' },
    { label: 'DIFF', on: tel.diffLock, bg: '#5c3106', fg: '#ff9d2e' },
    {
      label: tel.lowRange ? 'LO' : 'HI',
      on: true,
      bg: tel.lowRange ? '#5b3907' : '#183f2f',
      fg: tel.lowRange ? '#ffc447' : '#7ef2a6',
    },
    { label: 'BEAM', on: tel.headlights, bg: '#0d3666', fg: '#68c2ff' },
    { label: 'BRK', on: tel.brake, bg: '#681212', fg: '#ff5247' },
  ];
  const barY = 13;
  const barH = 30;
  const barPad = 18;
  const gap = 8;
  const pillW = (w - barPad * 2 - gap * (icons.length - 1)) / icons.length;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 15px monospace';
  for (let i = 0; i < icons.length; i++) {
    const ic = icons[i];
    const px = barPad + i * (pillW + gap);
    roundRectPath(ctx, px, barY, pillW, barH, 6);
    ctx.fillStyle = ic.on ? ic.bg : '#151a1e';
    ctx.fill();
    ctx.strokeStyle = ic.on ? ic.fg : '#2a3238';
    ctx.lineWidth = ic.on ? 2 : 1;
    ctx.stroke();
    ctx.fillStyle = ic.on ? ic.fg : '#4b565e';
    ctx.fillText(ic.label, px + pillW * 0.5, barY + barH * 0.54);
  }

  // ---- Center large analog RPM tachometer dial ----
  const cx = w * 0.5;
  const cy = h * 0.62;
  const outerR = 86;
  const startA = Math.PI * 0.8;
  const sweepA = Math.PI * 1.4;
  const angleFor = (f: number) => startA + sweepA * clamp(f, 0, 1);

  // Inner dial shadow disc
  const dialBg = ctx.createRadialGradient(cx, cy - 12, 8, cx, cy, outerR);
  dialBg.addColorStop(0, '#222b33');
  dialBg.addColorStop(1, '#0b1013');
  ctx.fillStyle = dialBg;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3c4852';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Base arc
  ctx.strokeStyle = '#313c44';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 11, startA, startA + sweepA);
  ctx.stroke();

  // Optimal PTO green operating arc (58%..80% RPM)
  ctx.strokeStyle = '#36c976';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 11, angleFor(0.58), angleFor(0.8));
  ctx.stroke();

  // Amber caution arc (80%..90%)
  ctx.strokeStyle = '#f2a529';
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 11, angleFor(0.8), angleFor(0.9));
  ctx.stroke();

  // Redline arc (90%..100%)
  ctx.strokeStyle = '#e84335';
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 11, angleFor(0.9), angleFor(1));
  ctx.stroke();

  // Tick marks & RPM numerals (in hundreds x100)
  const majorCount = 6;
  ctx.font = '700 13px monospace';
  for (let i = 0; i <= majorCount * 2; i++) {
    const f = i / (majorCount * 2);
    const a = angleFor(f);
    const isMajor = i % 2 === 0;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    ctx.strokeStyle = f >= 0.9 ? '#ff6454' : isMajor ? '#f4f0e0' : '#7b8992';
    ctx.lineWidth = isMajor ? 2.5 : 1.3;
    ctx.beginPath();
    ctx.moveTo(cx + ca * (outerR - (isMajor ? 22 : 17)), cy + sa * (outerR - (isMajor ? 22 : 17)));
    ctx.lineTo(cx + ca * (outerR - 6), cy + sa * (outerR - 6));
    ctx.stroke();
    if (isMajor) {
      const label = String(Math.round((f * rpmMax) / 100));
      ctx.fillStyle = f >= 0.9 ? '#ff7c6e' : '#ebe6d6';
      ctx.fillText(label, cx + ca * (outerR - 34), cy + sa * (outerR - 34));
    }
  }

  // Sweeping luminous orange-red tachometer needle
  const needleA = angleFor(rpmFrac);
  const nCos = Math.cos(needleA);
  const nSin = Math.sin(needleA);
  ctx.strokeStyle = '#ff572b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - nCos * 14, cy - nSin * 14);
  ctx.lineTo(cx + nCos * (outerR - 16), cy + nSin * (outerR - 16));
  ctx.stroke();

  // Needle hub cap
  ctx.fillStyle = '#2c343b';
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8b98a2';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Digital RPM & PTO tag under needle
  ctx.fillStyle = '#f8f3e2';
  ctx.font = '700 22px monospace';
  ctx.fillText(String(Math.round(rpm)), cx, cy + 31);
  ctx.fillStyle = '#9aa8b2';
  ctx.font = '700 10px monospace';
  ctx.fillText('RPM', cx, cy + 47);

  // Hour meter along bottom center beneath tachometer
  ctx.fillStyle = '#8ca0a8';
  ctx.font = '700 11px monospace';
  ctx.fillText(`${hours.toFixed(1)} h`, cx, h - 18);

  // ---- Left column: Fuel bar + Speed readout ----
  const drawSideBar = (
    bx: number,
    by: number,
    bw: number,
    bh: number,
    frac: number,
    title: string,
    hiLbl: string,
    loLbl: string,
    fillFn: (segFrac: number) => string,
  ): void => {
    ctx.fillStyle = '#a8b6bf';
    ctx.font = '700 12px monospace';
    ctx.fillText(title, bx + bw * 0.5, by - 11);
    roundRectPath(ctx, bx, by, bw, bh, 5);
    ctx.fillStyle = '#11161b';
    ctx.fill();
    ctx.strokeStyle = '#33404a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const segs = 10;
    const segGap = 3;
    const segH = (bh - segGap * (segs + 1)) / segs;
    const lit = Math.round(clamp(frac, 0, 1) * segs);
    for (let s = 0; s < segs; s++) {
      const sy = by + bh - segGap - (s + 1) * segH - s * segGap;
      const sf = (s + 1) / segs;
      ctx.fillStyle = s < lit ? fillFn(sf) : '#1e262d';
      ctx.fillRect(bx + 4, sy, bw - 8, segH);
    }

    ctx.fillStyle = '#cbd5dc';
    ctx.font = '700 11px monospace';
    ctx.fillText(hiLbl, bx + bw + 11, by + 8);
    ctx.fillText(loLbl, bx + bw + 11, by + bh - 6);
  };

  const fuelFrac = fuelPct / 100;
  drawSideBar(
    24,
    72,
    24,
    126,
    fuelFrac,
    'FUEL',
    'F',
    'E',
    (sf) => (sf <= 0.2 ? '#ff4e3d' : sf <= 0.4 ? '#f2b130' : '#45d483'),
  );
  ctx.fillStyle = fuelPct < 15 ? '#ff5a4c' : '#d5e0e6';
  ctx.font = '700 13px monospace';
  ctx.fillText(`${Math.round(fuelPct)}%`, 36, 218);

  // Speed pill tucked neatly beside left fuel bar
  ctx.fillStyle = '#75e6a4';
  ctx.font = '700 32px monospace';
  ctx.fillText(String(Math.round(speed)), 108, 126);
  ctx.fillStyle = '#9aa8b2';
  ctx.font = '700 12px monospace';
  ctx.fillText('KM/H', 108, 150);

  // Gear / Range badge below speed
  roundRectPath(ctx, 81, 166, 54, 34, 8);
  ctx.fillStyle = tel.lowRange ? '#4d3108' : '#18362a';
  ctx.fill();
  ctx.strokeStyle = tel.lowRange ? '#ffbd3a' : '#58e39a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#f8f5e6';
  ctx.font = '700 20px monospace';
  ctx.fillText(formatTractorGear(tel.gear, tel.lowRange), 108, 184);

  // ---- Right column: Coolant Temp bar + Status tags ----
  const tempFrac = clamp((coolantC - 40) / 80, 0, 1);
  drawSideBar(
    w - 48,
    72,
    24,
    126,
    tempFrac,
    'TEMP',
    'H',
    'C',
    (sf) => (sf >= 0.8 ? '#ff4838' : sf >= 0.65 ? '#f5a62b' : sf <= 0.25 ? '#4caeff' : '#45d483'),
  );
  ctx.fillStyle = coolantC >= 102 ? '#ff5a4c' : '#d5e0e6';
  ctx.font = '700 13px monospace';
  ctx.fillText(`${Math.round(coolantC)}°`, w - 36, 218);

  // Quick mini-readout card left of TEMP bar
  roundRectPath(ctx, w - 134, 96, 68, 92, 8);
  ctx.fillStyle = '#13191e';
  ctx.fill();
  ctx.strokeStyle = '#2f3b45';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#8fa0ab';
  ctx.font = '700 10px monospace';
  ctx.fillText('PTO', w - 100, 114);
  ctx.fillStyle = pto ? '#ffc447' : '#56636d';
  ctx.font = '700 13px monospace';
  ctx.fillText(pto ? '540 ON' : 'OFF', w - 100, 132);
  ctx.fillStyle = '#8fa0ab';
  ctx.font = '700 10px monospace';
  ctx.fillText('DRIVE', w - 100, 155);
  ctx.fillStyle = tel.awd ? '#4bf2b5' : '#9aa8b2';
  ctx.font = '700 13px monospace';
  ctx.fillText(tel.awd ? '4WD' : '2WD', w - 100, 173);
}

/**
 * Draw the compact right-hand angled ISOBUS field-monitor terminal (384x256).
 */
function drawFieldMonitor(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tel: TractorCockpitTelemetry,
): void {
  const loadPct = clamp(
    Number.isFinite(tel.trailerLoadPct) ? tel.trailerLoadPct! : 68,
    0,
    100,
  );

  // Crisp slate-dark agricultural terminal backdrop
  ctx.fillStyle = '#0d1317';
  ctx.fillRect(0, 0, w, h);

  // Header bar
  ctx.fillStyle = '#18242c';
  ctx.fillRect(0, 0, w, 38);
  ctx.fillStyle = '#4ad888';
  ctx.beginPath();
  ctx.arc(20, 19, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e7eff2';
  ctx.font = '700 15px monospace';
  ctx.fillText('FIELD TERMINAL · ISOBUS', 36, 20);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#73d9a2';
  ctx.font = '700 12px monospace';
  ctx.fillText('LIVE', w - 16, 20);

  // Subtle accent divider
  ctx.fillStyle = '#2d424e';
  ctx.fillRect(0, 38, w, 2);

  // 3 primary status tiles: 4WD / DIFF / RANGE
  const tiles = [
    {
      title: '4WD',
      val: tel.awd ? 'ON' : '2WD',
      active: tel.awd,
      accent: '#46f0b0',
      bg: '#0c3f31',
    },
    {
      title: 'DIFF',
      val: tel.diffLock ? 'LOCK' : 'OPEN',
      active: tel.diffLock,
      accent: '#ffad33',
      bg: '#4d2b07',
    },
    {
      title: 'RANGE',
      val: tel.lowRange ? 'LOW' : 'HIGH',
      active: tel.lowRange,
      accent: tel.lowRange ? '#ffc142' : '#7ae89f',
      bg: tel.lowRange ? '#4d3209' : '#143828',
    },
  ];
  const pad = 16;
  const gap = 12;
  const tileW = (w - pad * 2 - gap * 2) / 3;
  const tileY = 56;
  const tileH = 74;
  ctx.textAlign = 'center';
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    const tx = pad + i * (tileW + gap);
    roundRectPath(ctx, tx, tileY, tileW, tileH, 10);
    ctx.fillStyle = t.active ? t.bg : '#151d23';
    ctx.fill();
    ctx.strokeStyle = t.active ? t.accent : '#2f3d47';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#97a9b4';
    ctx.font = '700 12px monospace';
    ctx.fillText(t.title, tx + tileW * 0.5, tileY + 22);
    ctx.fillStyle = t.active ? t.accent : '#b4c2ca';
    ctx.font = '700 22px monospace';
    ctx.fillText(t.val, tx + tileW * 0.5, tileY + 50);
  }

  // Trailer load progress bar card
  const loadY = 146;
  roundRectPath(ctx, pad, loadY, w - pad * 2, 58, 10);
  ctx.fillStyle = '#141c22';
  ctx.fill();
  ctx.strokeStyle = '#2d3b45';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#c2d0d8';
  ctx.font = '700 13px monospace';
  ctx.fillText('TRAILER LOAD', pad + 14, loadY + 20);
  ctx.textAlign = 'right';
  ctx.fillStyle = loadPct > 85 ? '#ff9f38' : '#7ae89f';
  ctx.fillText(`${Math.round(loadPct)}%`, w - pad - 14, loadY + 20);

  const barX = pad + 14;
  const barW = w - pad * 2 - 28;
  roundRectPath(ctx, barX, loadY + 34, barW, 14, 5);
  ctx.fillStyle = '#0c1014';
  ctx.fill();
  const fillW = Math.max(6, (barW - 4) * (loadPct / 100));
  roundRectPath(ctx, barX + 2, loadY + 36, fillW, 10, 4);
  ctx.fillStyle = loadPct > 90 ? '#ef5241' : loadPct > 72 ? '#f0a629' : '#3ecf7f';
  ctx.fill();

  // Bottom mini telemetry footer
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fa3ae';
  ctx.font = '700 12px monospace';
  ctx.fillText(
    `SPD ${Math.round(Math.abs(tel.speedKmh))} KM/H   COOL ${Math.round(tel.coolantC)}°C   FUEL ${Math.round(tel.fuelPct)}%`,
    pad + 4,
    h - 24,
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = tel.brake ? '#ff5247' : tel.headlights ? '#68c2ff' : '#5e707a';
  ctx.fillText(tel.brake ? 'BRAKE' : tel.headlights ? 'LIGHTS' : 'READY', w - pad - 4, h - 24);
}

/**
 * Create a genuinely sculpted tapered tractor hood/bonnet loft mesh with
 * outward-facing vertex normals (wider/taller at cowl, sleekly sloped & tapered at nose).
 */
function createSculptedTractorHood(
  scene: Scene,
  name: string,
  zRear: number,
  zFront: number,
  rearHalfW: number,
  frontHalfW: number,
  rearBaseY: number,
  rearTopY: number,
  frontBaseY: number,
  frontTopY: number,
): Mesh {
  // Cross-section normalized profile from left lower flank over crown to right lower flank.
  // (xNorm in [-1, 1], yNorm in [0, 1] where 0 = base, 1 = central crest).
  const profile: ReadonlyArray<readonly [number, number]> = [
    [-1.0, 0.0],
    [-1.0, 0.56],
    [-0.86, 0.8],
    [-0.56, 0.94],
    [-0.22, 0.99],
    [0.0, 1.0],
    [0.22, 0.99],
    [0.56, 0.94],
    [0.86, 0.8],
    [1.0, 0.56],
    [1.0, 0.0],
  ];

  const stations = [0, 0.25, 0.55, 0.82, 0.95, 1.0];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ring = profile.length;

  for (let si = 0; si < stations.length; si++) {
    const t = stations[si];
    // Slight sculptural convex crown along hood length + subtle nose rounding at tip
    const z = zRear + (zFront - zRear) * t;
    const widthEase = Math.pow(t, 0.92);
    const tipPinch = t > 0.9 ? 1 - (t - 0.9) * 0.65 : 1;
    const halfW = (rearHalfW + (frontHalfW - rearHalfW) * widthEase) * tipPinch;
    const baseY = rearBaseY + (frontBaseY - rearBaseY) * t;
    const crownDrop = t > 0.9 ? (t - 0.9) * 0.45 : 0;
    const topY = rearTopY + (frontTopY - rearTopY) * Math.pow(t, 1.05) - crownDrop;
    const h = Math.max(0.18, topY - baseY);

    for (let pi = 0; pi < ring; pi++) {
      const [xn, yn] = profile[pi];
      positions.push(xn * halfW, baseY + yn * h, z);
      uvs.push(pi / (ring - 1), t);
    }
  }

  // Side & top surface triangles — winding verified for outward normals in LH Babylon coords.
  for (let si = 0; si < stations.length - 1; si++) {
    for (let pi = 0; pi < ring - 1; pi++) {
      const a = si * ring + pi;
      const b = (si + 1) * ring + pi;
      const c = (si + 1) * ring + pi + 1;
      const d = si * ring + pi + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Front nose cap closing the hood behind the slotted grille
  const lastBase = (stations.length - 1) * ring;
  const noseCenterIdx = positions.length / 3;
  positions.push(0, (frontBaseY + frontTopY) * 0.48, zFront + 0.018);
  uvs.push(0.5, 0.5);
  for (let pi = 0; pi < ring - 1; pi++) {
    indices.push(noseCenterIdx, lastBase + pi + 1, lastBase + pi);
  }

  // Bottom-rear closure edge (keeps silhouette solid from steep pitches)
  const rearCenterIdx = positions.length / 3;
  positions.push(0, (rearBaseY + rearTopY) * 0.46, zRear);
  uvs.push(0.5, 0.5);
  for (let pi = 0; pi < ring - 1; pi++) {
    indices.push(rearCenterIdx, pi, pi + 1);
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);

  // Guard against any inverted face orientation relative to the hood centroid
  let dotSum = 0;
  const cx = 0;
  const cy = (rearBaseY + frontBaseY) * 0.5;
  const cz = (zRear + zFront) * 0.5;
  for (let i = 0; i < positions.length; i += 3) {
    dotSum +=
      (positions[i] - cx) * normals[i] +
      (positions[i + 1] - cy) * normals[i + 1] +
      (positions[i + 2] - cz) * normals[i + 2];
  }
  if (dotSum < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
    VertexData.ComputeNormals(positions, indices, normals);
  }

  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(mesh, false);
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  return mesh;
}

export function buildTractorCockpit(
  scene: Scene,
  parent: TransformNode,
  prefix: string,
  spec: VehicleSpec,
  options: TractorCockpitOptions = {},
): TractorCockpitRig {
  const widthM = clamp(Number.isFinite(spec.widthM) ? spec.widthM : 2.1, 1.3, 2.8);
  const heightM = clamp(Number.isFinite(spec.heightM) ? spec.heightM : 2.7, 2.0, 3.4);
  const paintHex = options.paintHex ?? spec.primaryColor ?? '#3f6212';
  const accentHex = options.accentHex ?? spec.accentColor ?? '#d4a13c';
  const includeCabFrame = Boolean(options.includeCabFrame);
  const rawFrontDist =
    typeof options.lengthToFrontM === 'number' && Number.isFinite(options.lengthToFrontM)
      ? options.lengthToFrontM
      : spec.lengthM * 0.62;

  // Compact width factor scales fenders, cab pillars, armrest offset & hood flanks smoothly
  // across ALL 50 catalog tractors (1.33 m vineyard -> 2.60 m cabbed-heavy).
  const widthNorm = clamp((widthM - 1.33) / (2.6 - 1.33), 0, 1);
  const hoodRearHalfW = 0.245 + widthNorm * 0.085; // 0.245..0.330 m
  const hoodFrontHalfW = 0.175 + widthNorm * 0.06; // 0.175..0.235 m
  const hoodRearZ = 0.77;
  const hoodFrontZ = clamp(rawFrontDist * 0.86, 1.58, 2.48);
  const hoodRearTopY = 0.785;
  const hoodFrontTopY = 0.65 - clamp((hoodFrontZ - 1.58) * 0.03, 0, 0.035);
  const hoodRearBaseY = 0.16;
  const hoodFrontBaseY = 0.2;

  const root = new TransformNode(`${prefix}-tractor-cockpit-root`, scene);
  root.parent = parent;

  const meshes: Mesh[] = [];
  const hoodMeshes: Mesh[] = [];
  const cabFrameMeshes: Mesh[] = [];
  const createdTextures: DynamicTexture[] = [];
  const createdMaterials: Array<PBRMaterial | StandardMaterial> = [];
  const trackMat = <T extends PBRMaterial | StandardMaterial>(mat: T): T => {
    createdMaterials.push(mat);
    return mat;
  };

  // ---- Authentic agricultural PBR materials ----
  const paintMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-paint`, paintHex, 0.18, 0.42));
  paintMat.albedoColor = mutedPaintColor(paintHex, 0.2, 0.94);

  const accentMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-accent`, accentHex, 0.15, 0.5));
  const matteDashMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-dash`, '#1b1f23', 0.02, 0.86));
  const cowlTrimMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-cowl`, '#252a30', 0.05, 0.78));
  const rubberMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-rubber`, '#14171a', 0.0, 0.94));
  const darkSteelMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-steel`, '#24292e', 0.78, 0.46));
  const exhaustMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-exhaust`, '#1c1e21', 0.45, 0.76));
  const brushedMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-brushed`, '#6e7780', 0.82, 0.34));
  const orangeLeverMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-lever-org`, '#d96b1f', 0.06, 0.48));
  const redLeverMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-lever-red`, '#c22923', 0.06, 0.48));
  const yellowLeverMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-lever-yel`, '#d9aa21', 0.06, 0.48));
  const blueBtnMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-btn-blu`, '#2a78c9', 0.1, 0.44));
  const amberReflMat = trackMat(createPbrMaterial(scene, `${prefix}-tc-amber`, '#e58b1a', 0.1, 0.35));
  amberReflMat.emissiveColor = new Color3(0.28, 0.14, 0.02);

  const headlampLensMat = trackMat(new StandardMaterial(`${prefix}-tc-headlamp`, scene));
  headlampLensMat.diffuseColor = new Color3(0.95, 0.92, 0.82);
  headlampLensMat.emissiveColor = new Color3(0.12, 0.11, 0.09);
  headlampLensMat.specularColor = new Color3(0.4, 0.4, 0.4);
  headlampLensMat.specularPower = 64;

  // =========================================================================
  // 1. NARROW CENTERLINE CURVED INSTRUMENT POD
  // =========================================================================
  const podPivot = new TransformNode(`${prefix}-tc-pod-pivot`, scene);
  podPivot.parent = root;
  podPivot.position.set(0, POD_FACE_Y, POD_FACE_Z);
  podPivot.rotation.x = POD_TILT_X;

  const podBatch = new MeshBatch(scene, `${prefix}-tc-pod`);
  // Main compact sculpted housing behind screen
  podBatch.box(matteDashMat, POD_WIDTH_M + 0.03, POD_HEIGHT_M + 0.03, 0.14, {
    pos: [0, 0, 0.072],
  }, 0.028);
  // Anti-glare curved brow lip framing top & upper sides of the dial face
  podBatch.box(cowlTrimMat, POD_WIDTH_M + 0.044, 0.026, 0.085, {
    pos: [0, POD_HEIGHT_M * 0.5 + 0.015, 0.018],
    rot: [-0.08, 0, 0],
  }, 0.012);
  for (const side of [-1, 1]) {
    podBatch.box(cowlTrimMat, 0.022, POD_HEIGHT_M + 0.028, 0.072, {
      pos: [side * (POD_WIDTH_M * 0.5 + 0.012), 0.002, 0.02],
      rot: [0, side * 0.12, 0],
    }, 0.009);
  }
  // Subtle lower brushed aluminum bezel lip + recessed fastener bolts
  podBatch.box(brushedMat, POD_WIDTH_M + 0.012, 0.012, 0.022, {
    pos: [0, -(POD_HEIGHT_M * 0.5 + 0.008), 0.006],
  }, 0.004);
  for (const side of [-1, 1]) {
    podBatch.cyl(brushedMat, 0.012, 0.009, {
      pos: [side * (POD_WIDTH_M * 0.44), -(POD_HEIGHT_M * 0.5 + 0.008), -0.006],
      rot: [Math.PI / 2, 0, 0],
    }, 8);
  }
  // Narrow lower dash cowl pedestal connecting pod smoothly down to floor tunnel
  podBatch.box(matteDashMat, POD_WIDTH_M * 0.72, 0.42, 0.19, {
    pos: [0, -0.27, 0.1],
    rot: [-0.14, 0, 0],
  }, 0.03);
  podBatch.build(podPivot, meshes);

  // Instrument cluster DynamicTexture plane (guarded for NullEngine/jsdom)
  const clusterMat = trackMat(new StandardMaterial(`${prefix}-tc-cluster-mat`, scene));
  clusterMat.disableLighting = true;
  clusterMat.diffuseColor = new Color3(1, 1, 1);
  clusterMat.emissiveColor = new Color3(0.95, 0.95, 0.95);
  const clusterCanvas = createSafeDynamicTexture(scene, `${prefix}-tc-cluster-tex`, 512, 256);
  if (clusterCanvas) {
    createdTextures.push(clusterCanvas.tex);
    clusterMat.diffuseTexture = clusterCanvas.tex;
    clusterMat.emissiveTexture = clusterCanvas.tex;
  } else {
    clusterMat.emissiveColor = new Color3(0.14, 0.19, 0.22);
  }
  const clusterPlane = CreatePlane(
    `${prefix}-tc-cluster-face`,
    { width: POD_WIDTH_M - 0.012, height: POD_HEIGHT_M - 0.008 },
    scene,
  );
  clusterPlane.parent = podPivot;
  clusterPlane.position.set(0, 0, -0.001);
  clusterPlane.material = clusterMat;
  clusterPlane.isPickable = false;
  meshes.push(clusterPlane);

  // =========================================================================
  // 2. STEEPLY RAKED STEERING COLUMN + 3-SPOKE WHEEL WITH SPINNER KNOB
  // =========================================================================
  const steeringColumnPivot = new TransformNode(`${prefix}-tc-steer-col`, scene);
  steeringColumnPivot.parent = root;
  steeringColumnPivot.position.set(0, STEER_COL_POS_Y, STEER_COL_POS_Z);
  steeringColumnPivot.rotation.x = STEER_COL_TILT_X;

  const colBatch = new MeshBatch(scene, `${prefix}-tc-col`);
  // Narrow dark-steel shaft plunging cleanly into the cowl pedestal
  colBatch.cyl(darkSteelMat, 0.44, 0.056, { pos: [0, -0.22, 0] }, 12);
  // Ribbed rubber column gaiter bellows
  for (let r = 0; r < 3; r++) {
    colBatch.torus(rubberMat, 0.088 - r * 0.006, 0.015, { pos: [0, -0.3 - r * 0.028, 0] });
  }
  // Compact upper sculpted switch shroud
  colBatch.box(matteDashMat, 0.115, 0.14, 0.105, { pos: [0, -0.06, 0] }, 0.024);
  // Right ignition cylinder + tiny steel key blade
  colBatch.cyl(brushedMat, 0.036, 0.022, {
    pos: [0.064, -0.05, 0],
    rot: [0, 0, Math.PI / 2],
  }, 10);
  colBatch.box(rubberMat, 0.026, 0.022, 0.008, { pos: [0.089, -0.05, 0] }, 0.003);
  // Left stalk: turn signal & road lamps
  colBatch.strut(darkSteelMat, new Vector3(-0.048, -0.03, 0.01), new Vector3(-0.165, 0.012, 0.022), 0.014, 8);
  colBatch.cyl(rubberMat, 0.036, 0.022, {
    pos: [-0.17, 0.014, 0.022],
    rot: [0, 0, Math.PI / 2 - 0.18],
  }, 10);
  // Right stalk: forward/reverse shuttle lever with amber grip tip
  colBatch.strut(darkSteelMat, new Vector3(0.048, -0.028, 0.01), new Vector3(0.16, 0.02, 0.025), 0.014, 8);
  colBatch.cyl(orangeLeverMat, 0.038, 0.024, {
    pos: [0.166, 0.022, 0.026],
    rot: [0, 0, Math.PI / 2 + 0.14],
  }, 10);
  colBatch.build(steeringColumnPivot, meshes);

  const steeringWheelPivot = new TransformNode(`${prefix}-tc-steer-wheel-piv`, scene);
  steeringWheelPivot.parent = steeringColumnPivot;
  steeringWheelPivot.position.set(0, 0.045, 0);

  const rimR = STEER_WHEEL_DIAM_M * 0.5;
  const wheelBatch = new MeshBatch(scene, `${prefix}-tc-wheel`);
  // Grippy rubberized outer tractor steering rim
  wheelBatch.torus(rubberMat, STEER_WHEEL_DIAM_M, 0.032);
  // Subtle green/accent 12-o'clock centering band
  wheelBatch.cyl(accentMat, 0.022, 0.036, {
    pos: [0, 0, rimR],
    rot: [0, 0, Math.PI / 2],
  }, 10);
  // Compact contoured center horn boss + brushed emblem ring
  wheelBatch.cyl(matteDashMat, 0.044, 0.108, { pos: [0, 0.008, 0] }, 18, 0.094);
  wheelBatch.torus(brushedMat, 0.09, 0.008, { pos: [0, 0.028, 0] });
  wheelBatch.box(accentMat, 0.038, 0.008, 0.01, { pos: [0, 0.033, 0] }, 0.002);

  // Authentic 3-spoke agricultural wheel (left 8:30, right 3:30, bottom 6:00)
  // Upper half stays completely wide open for instrument cluster legibility!
  const spokeAngles = [-0.14, Math.PI + 0.14, -Math.PI * 0.5];
  for (const a of spokeAngles) {
    wheelBatch.box(brushedMat, 0.032, 0.016, 0.142, {
      pos: [Math.cos(a) * 0.098, -0.002, Math.sin(a) * 0.098],
      rot: [0, -a + Math.PI / 2, 0],
    }, 0.006);
  }

  // Working steering spinner knob ("suicide knob") at ~10:30 o'clock (rotates with wheel!)
  const knobAngle = Math.PI * 0.75;
  const kx = Math.cos(knobAngle) * rimR;
  const kz = Math.sin(knobAngle) * rimR;
  wheelBatch.cyl(darkSteelMat, 0.036, 0.038, { pos: [kx, 0.002, kz] }, 12);
  wheelBatch.cyl(darkSteelMat, 0.028, 0.018, { pos: [kx, 0.028, kz] }, 10);
  wheelBatch.cyl(rubberMat, 0.042, 0.034, { pos: [kx, 0.056, kz] }, 14, 0.04);
  wheelBatch.sphere(matteDashMat, 0.038, { pos: [kx, 0.075, kz], scale: [1, 0.55, 1] }, 12);
  wheelBatch.build(steeringWheelPivot, meshes);

  // =========================================================================
  // 3. RIGHT-HAND AGRICULTURAL ARMREST / SIDE CONSOLE + FIELD MONITOR
  // =========================================================================
  const consoleX = clamp(0.32 + widthNorm * 0.14, 0.32, 0.46);
  const consoleBatch = new MeshBatch(scene, `${prefix}-tc-console`);
  // Main low-profile sculpted console housing tucked cleanly along right fender
  consoleBatch.box(matteDashMat, 0.17, 0.14, 0.62, {
    pos: [consoleX, 0.25, 0.32],
    rot: [0.06, -0.06, 0],
  }, 0.028);
  // Padded soft-touch armrest cushion behind the joystick deck
  consoleBatch.box(rubberMat, 0.125, 0.052, 0.28, {
    pos: [consoleX + 0.006, 0.34, 0.14],
    rot: [0.04, -0.06, 0],
  }, 0.02);
  // Brushed deck bezel plate housing levers & joystick
  consoleBatch.box(cowlTrimMat, 0.148, 0.016, 0.31, {
    pos: [consoleX - 0.004, 0.324, 0.455],
    rot: [0.1, -0.06, 0],
  }, 0.006);

  // Multi-function hydraulic joystick with rubber dust boot & thumb buttons
  const jx = consoleX - 0.018;
  const jy = 0.335;
  const jz = 0.39;
  consoleBatch.cyl(rubberMat, 0.044, 0.058, { pos: [jx, jy + 0.02, jz] }, 12, 0.032);
  consoleBatch.strut(darkSteelMat, new Vector3(jx, jy + 0.032, jz), new Vector3(jx - 0.01, jy + 0.125, jz + 0.02), 0.02, 8);
  consoleBatch.box(rubberMat, 0.042, 0.088, 0.048, {
    pos: [jx - 0.012, jy + 0.15, jz + 0.024],
    rot: [0.18, -0.1, 0.08],
  }, 0.014);
  // Color-coded thumb control buttons on joystick head
  consoleBatch.sphere(redLeverMat, 0.013, { pos: [jx - 0.022, jy + 0.175, jz + 0.002] }, 8);
  consoleBatch.sphere(orangeLeverMat, 0.013, { pos: [jx - 0.004, jy + 0.175, jz + 0.002] }, 8);
  consoleBatch.sphere(blueBtnMat, 0.012, { pos: [jx - 0.014, jy + 0.158, jz + 0.0] }, 8);

  // 3 color-coded agricultural levers (Orange: Throttle, Red: Draft/Hitch, Yellow: PTO)
  const leverDefs: Array<{ xOff: number; zOff: number; pitch: number; mat: PBRMaterial }> = [
    { xOff: 0.038, zOff: 0.39, pitch: 0.28, mat: orangeLeverMat },
    { xOff: 0.038, zOff: 0.47, pitch: -0.1, mat: redLeverMat },
    { xOff: 0.038, zOff: 0.545, pitch: 0.16, mat: yellowLeverMat },
  ];
  for (const lv of leverDefs) {
    const lx = consoleX + lv.xOff;
    const baseZ = lv.zOff;
    // Recessed dark gate slot
    consoleBatch.box(rubberMat, 0.016, 0.012, 0.068, { pos: [lx, 0.332, baseZ] }, 0.003);
    const tipY = 0.335 + 0.105;
    const tipZ = baseZ + Math.sin(lv.pitch) * 0.105;
    consoleBatch.strut(brushedMat, new Vector3(lx, 0.335, baseZ), new Vector3(lx, tipY, tipZ), 0.008, 6);
    consoleBatch.box(lv.mat, 0.028, 0.028, 0.044, {
      pos: [lx, tipY + 0.012, tipZ],
      rot: [lv.pitch * 0.5, 0, 0],
    }, 0.009);
  }

  // Row of 3 compact illuminated-style rocker switches forward of joystick
  for (let s = 0; s < 3; s++) {
    consoleBatch.box(
      s === 0 ? accentMat : s === 1 ? orangeLeverMat : blueBtnMat,
      0.018,
      0.016,
      0.028,
      { pos: [consoleX - 0.036 + s * 0.024, 0.34, 0.54] },
      0.003,
    );
  }

  // Gooseneck mounting bracket supporting the angled ISOBUS field-monitor terminal
  const monX = clamp(consoleX + 0.025, 0.36, 0.49);
  const monY = 0.61;
  const monZ = 0.615;
  consoleBatch.strut(
    darkSteelMat,
    new Vector3(consoleX + 0.015, 0.32, 0.56),
    new Vector3(monX + 0.015, monY - 0.055, monZ + 0.03),
    0.018,
    8,
  );
  consoleBatch.build(root, meshes);

  // Field-monitor pivot rotated toward driver eye `(0, 0.98, -0.20)`
  const monitorPivot = new TransformNode(`${prefix}-tc-monitor-piv`, scene);
  monitorPivot.parent = root;
  monitorPivot.position.set(monX, monY, monZ);
  monitorPivot.rotation.set(0.34, 0.46, 0);

  const monW = 0.19;
  const monH = 0.128;
  const monBatch = new MeshBatch(scene, `${prefix}-tc-monitor-body`);
  monBatch.box(matteDashMat, monW + 0.024, monH + 0.024, 0.028, {
    pos: [0, 0, 0.016],
  }, 0.01);
  monBatch.box(cowlTrimMat, monW + 0.028, 0.014, 0.038, {
    pos: [0, monH * 0.5 + 0.012, 0.006],
  }, 0.004);
  monBatch.build(monitorPivot, meshes);

  const monitorMat = trackMat(new StandardMaterial(`${prefix}-tc-monitor-mat`, scene));
  monitorMat.disableLighting = true;
  monitorMat.diffuseColor = new Color3(1, 1, 1);
  monitorMat.emissiveColor = new Color3(0.95, 0.95, 0.95);
  const monitorCanvas = createSafeDynamicTexture(scene, `${prefix}-tc-monitor-tex`, 384, 256);
  if (monitorCanvas) {
    createdTextures.push(monitorCanvas.tex);
    monitorMat.diffuseTexture = monitorCanvas.tex;
    monitorMat.emissiveTexture = monitorCanvas.tex;
  } else {
    monitorMat.emissiveColor = new Color3(0.11, 0.16, 0.19);
  }
  const monitorPlane = CreatePlane(`${prefix}-tc-monitor-face`, { width: monW, height: monH }, scene);
  monitorPlane.parent = monitorPivot;
  monitorPlane.position.set(0, 0, -0.001);
  monitorPlane.material = monitorMat;
  monitorPlane.isPickable = false;
  meshes.push(monitorPlane);

  // =========================================================================
  // 4. AUTHENTIC FORWARD TRACTOR HOOD / BONNET + GRILLE + EXHAUST + FENDERS
  // =========================================================================
  const hoodMesh = createSculptedTractorHood(
    scene,
    `${prefix}-tc-hood-shell`,
    hoodRearZ,
    hoodFrontZ,
    hoodRearHalfW,
    hoodFrontHalfW,
    hoodRearBaseY,
    hoodRearTopY,
    hoodFrontBaseY,
    hoodFrontTopY,
  );
  hoodMesh.parent = root;
  hoodMesh.material = paintMat;
  hoodMeshes.push(hoodMesh);
  meshes.push(hoodMesh);

  const exteriorBatch = new MeshBatch(scene, `${prefix}-tc-ext`);
  // Subtle dark center spine seam crease along the painted bonnet crest
  const hoodMidZ = (hoodRearZ + hoodFrontZ) * 0.5;
  const hoodLen = hoodFrontZ - hoodRearZ;
  const hoodSlope = Math.atan2(hoodRearTopY - hoodFrontTopY, hoodLen);
  exteriorBatch.box(cowlTrimMat, 0.022, 0.012, hoodLen * 0.92, {
    pos: [0, (hoodRearTopY + hoodFrontTopY) * 0.5 + 0.002, hoodMidZ],
    rot: [hoodSlope, 0, 0],
  }, 0.004);

  // Slotted dark front grille edge crowning the front face of the hood
  const grilleY = (hoodFrontBaseY + hoodFrontTopY) * 0.54;
  exteriorBatch.box(rubberMat, hoodFrontHalfW * 1.65, (hoodFrontTopY - hoodFrontBaseY) * 0.84, 0.035, {
    pos: [0, grilleY, hoodFrontZ + 0.016],
  }, 0.01);
  for (let s = 0; s < 4; s++) {
    const sy = hoodFrontBaseY + 0.08 + (s / 3) * (hoodFrontTopY - hoodFrontBaseY - 0.14);
    exteriorBatch.box(darkSteelMat, hoodFrontHalfW * 1.54, 0.016, 0.044, {
      pos: [0, sy, hoodFrontZ + 0.022],
    }, 0.004);
  }
  // Brushed horizontal badge bar across top nose grille
  exteriorBatch.box(brushedMat, hoodFrontHalfW * 1.18, 0.024, 0.048, {
    pos: [0, hoodFrontTopY - 0.068, hoodFrontZ + 0.024],
  }, 0.006);

  // Twin recessed dark hood louvers on left & right flanks
  for (const side of [-1, 1]) {
    for (const frac of [0.36, 0.62]) {
      const lz = hoodRearZ + hoodLen * frac;
      const hw = hoodRearHalfW + (hoodFrontHalfW - hoodRearHalfW) * frac;
      const ly = hoodRearTopY + (hoodFrontTopY - hoodRearTopY) * frac - 0.13;
      const flankX = side * (hw * 0.99);
      exteriorBatch.box(rubberMat, 0.016, 0.1, 0.22, {
        pos: [flankX, ly, lz],
        rot: [hoodSlope * 0.65, side * -0.05, 0],
      }, 0.004);
      for (let g = 0; g < 3; g++) {
        exteriorBatch.box(darkSteelMat, 0.022, 0.01, 0.18, {
          pos: [flankX + side * 0.003, ly - 0.026 + g * 0.026, lz],
          rot: [hoodSlope * 0.65, side * -0.05, 0],
        }, 0.002);
      }
    }
  }

  // Subtle round headlight pods on steel flank brackets near front of hood
  const lampZ = hoodFrontZ - 0.14;
  const lampY = hoodFrontTopY - 0.125;
  for (const side of [-1, 1]) {
    const bracketBaseX = side * (hoodFrontHalfW * 0.88);
    const podX = side * (hoodFrontHalfW + 0.095);
    exteriorBatch.strut(
      darkSteelMat,
      new Vector3(bracketBaseX, lampY - 0.02, lampZ),
      new Vector3(podX, lampY, lampZ),
      0.02,
      8,
    );
    exteriorBatch.cyl(darkSteelMat, 0.088, 0.092, {
      pos: [podX, lampY, lampZ],
      rot: [Math.PI / 2, 0, 0],
    }, 14, 0.082);
    exteriorBatch.cyl(headlampLensMat, 0.016, 0.074, {
      pos: [podX, lampY, lampZ + 0.042],
      rot: [Math.PI / 2, 0, 0],
    }, 14);
  }

  // Offset vertical matte-black diesel exhaust stack pipe (right hood flank — clear of road center!)
  const exX = hoodRearHalfW + 0.095 + widthNorm * 0.03;
  const exZ = hoodRearZ + 0.42;
  exteriorBatch.tube(
    exhaustMat,
    [
      new Vector3(hoodRearHalfW * 0.82, 0.3, exZ),
      new Vector3(exX, 0.38, exZ),
      new Vector3(exX, 0.52, exZ),
      new Vector3(exX, 1.18, exZ),
      new Vector3(exX + 0.028, 1.245, exZ - 0.012),
    ],
    0.032,
    undefined,
    12,
  );
  // Perforated-look lower exhaust heat-shield barrel + brushed clamp bands
  exteriorBatch.cyl(darkSteelMat, 0.44, 0.088, { pos: [exX, 0.72, exZ] }, 14);
  for (const cy of [0.53, 0.91]) {
    exteriorBatch.torus(brushedMat, 0.092, 0.008, { pos: [exX, cy, exZ] });
  }
  // Hinged curved diesel rain flapper cap tilted slightly open on top
  exteriorBatch.disc(darkSteelMat, 0.036, {
    pos: [exX + 0.032, 1.268, exZ - 0.012],
    rot: [0.32, 0, -0.45],
  }, 12);

  // Build exterior non-painted batch
  exteriorBatch.build(root, meshes);

  // Curved painted rear mudguard fender tops (left & right lower periphery)
  const fenderX = clamp(widthM * 0.42, 0.48, 0.82);
  const fenderW = clamp(0.18 + widthNorm * 0.14, 0.18, 0.32);
  const fenderProfile: ReadonlyArray<readonly [number, number]> = [
    [-0.36, 0.08],
    [-0.22, 0.3],
    [0.0, 0.39],
    [0.24, 0.37],
    [0.44, 0.25],
    [0.48, 0.2],
    [0.43, 0.18],
    [0.22, 0.31],
    [0.0, 0.33],
    [-0.2, 0.24],
    [-0.32, 0.06],
  ];
  const fenderPaintBatch = new MeshBatch(scene, `${prefix}-tc-fenders`);
  const fenderTrimBatch = new MeshBatch(scene, `${prefix}-tc-fender-trim`);
  for (const side of [-1, 1]) {
    fenderPaintBatch.prism(paintMat, fenderProfile, fenderW, {
      pos: [side * fenderX, 0.02, 0.08],
    });
    // Inner dark rubber edge lip along fender crest
    fenderTrimBatch.box(rubberMat, 0.026, 0.022, 0.62, {
      pos: [side * (fenderX - fenderW * 0.49), 0.36, 0.15],
      rot: [0.16, 0, 0],
    }, 0.008);
    // Amber safety flank reflector marker on forward fender crown
    fenderTrimBatch.box(amberReflMat, 0.075, 0.02, 0.022, {
      pos: [side * fenderX, 0.35, 0.44],
    }, 0.005);
  }
  fenderPaintBatch.build(root, meshes);
  fenderTrimBatch.build(root, meshes);

  // Subtle floor mat, central transmission hump & 3 steel tractor pedals
  const floorY = -0.22;
  const floorBatch = new MeshBatch(scene, `${prefix}-tc-floor`);
  floorBatch.box(rubberMat, clamp(widthM * 0.56, 0.62, 1.05), 0.036, 0.72, {
    pos: [0, floorY, 0.44],
  }, 0.01);
  floorBatch.box(matteDashMat, 0.22, 0.16, 0.64, {
    pos: [0, floorY + 0.09, 0.46],
  }, 0.035);
  // Clutch (left), brake (center-right), throttle (right)
  const pedalXs = [-0.155, 0.125, 0.215];
  for (let i = 0; i < pedalXs.length; i++) {
    const px = pedalXs[i];
    floorBatch.strut(
      darkSteelMat,
      new Vector3(px, floorY + 0.28, 0.68),
      new Vector3(px, floorY + 0.1, 0.54),
      0.014,
      6,
    );
    floorBatch.box(rubberMat, i === 2 ? 0.042 : 0.068, 0.016, 0.092, {
      pos: [px, floorY + 0.1, 0.54],
      rot: [-0.62, 0, 0],
    }, 0.005);
  }
  floorBatch.build(root, meshes);

  // =========================================================================
  // 5. OPTIONAL SLIM CAB FRAME / A-PILLARS + ROOF VISOR STRIP
  // =========================================================================
  if (includeCabFrame) {
    const cabHalfW = clamp(widthM * 0.42, 0.54, 0.84);
    const roofY = clamp(heightM * 0.52, 1.32, 1.54);
    const frameBatch = new MeshBatch(scene, `${prefix}-tc-cabframe`);
    for (const side of [-1, 1]) {
      // Wide outboard A-pillar uprights sweeping gently upward/backward (never blocks road!)
      frameBatch.strut(
        matteDashMat,
        new Vector3(side * (cabHalfW + 0.02), 0.34, 0.72),
        new Vector3(side * (cabHalfW - 0.05), roofY, 0.5),
        0.048,
        8,
      );
      // Slim side window sill accent linking A-pillar to rear fender
      frameBatch.strut(
        darkSteelMat,
        new Vector3(side * (cabHalfW + 0.02), 0.36, 0.7),
        new Vector3(side * (cabHalfW + 0.02), 0.36, -0.3),
        0.032,
        6,
      );
      // Rear B/ROPS upright behind driver periphery
      frameBatch.strut(
        matteDashMat,
        new Vector3(side * (cabHalfW + 0.01), 0.36, -0.32),
        new Vector3(side * (cabHalfW - 0.05), roofY, -0.36),
        0.052,
        8,
      );
      // Upper side roof rail
      frameBatch.strut(
        matteDashMat,
        new Vector3(side * (cabHalfW - 0.05), roofY, 0.5),
        new Vector3(side * (cabHalfW - 0.05), roofY, -0.36),
        0.05,
        8,
      );
    }
    // Slim left-pillar steel entry grab handle
    frameBatch.strut(
      brushedMat,
      new Vector3(-(cabHalfW - 0.01), 0.74, 0.59),
      new Vector3(-(cabHalfW - 0.05), 1.06, 0.51),
      0.018,
      8,
    );
    // Thin front roof-edge visor strip framing top periphery cleanly above road sightline
    frameBatch.box(matteDashMat, (cabHalfW - 0.04) * 2.08, 0.068, 0.14, {
      pos: [0, roofY + 0.018, 0.51],
      rot: [0.06, 0, 0],
    }, 0.018);
    // Thin dark rubber windshield gasket bar
    frameBatch.box(rubberMat, (cabHalfW - 0.05) * 2.0, 0.024, 0.045, {
      pos: [0, roofY - 0.016, 0.5],
    }, 0.006);
    const built = frameBatch.build(root, meshes);
    cabFrameMeshes.push(...built);
  }

  // ---- Telemetry update with change caching ----
  let lastClusterKey = '';
  let lastMonitorKey = '';
  let disposed = false;

  const updateTelemetry = (tel: TractorCockpitTelemetry): void => {
    if (disposed) return;

    // Headlight pod lenses react cleanly to telemetry.headlights
    headlampLensMat.emissiveColor = tel.headlights
      ? new Color3(1.15, 1.05, 0.85)
      : new Color3(0.1, 0.09, 0.07);

    const speedRounded = Math.round(Math.abs(Number.isFinite(tel.speedKmh) ? tel.speedKmh : 0));
    const rpmRounded = Math.round((Number.isFinite(tel.rpm) ? tel.rpm : 0) / 10) * 10;
    const fuelRounded = Math.round(Number.isFinite(tel.fuelPct) ? tel.fuelPct : 0);
    const coolRounded = Math.round(Number.isFinite(tel.coolantC) ? tel.coolantC : 80);
    const loadRounded = Math.round(Number.isFinite(tel.trailerLoadPct) ? tel.trailerLoadPct! : 68);
    const hrsRounded = Math.round((Number.isFinite(tel.engineHours) ? tel.engineHours! : DEFAULT_ENGINE_HOURS) * 10);
    const flags = `${tel.awd ? 1 : 0}${tel.diffLock ? 1 : 0}${tel.lowRange ? 1 : 0}${tel.headlights ? 1 : 0}${tel.brake ? 1 : 0}${tel.pto ? 1 : 0}`;

    const clusterKey = `${speedRounded}|${rpmRounded}|${tel.gear}|${fuelRounded}|${coolRounded}|${hrsRounded}|${flags}`;
    if (clusterCanvas && clusterKey !== lastClusterKey) {
      lastClusterKey = clusterKey;
      drawInstrumentCluster(clusterCanvas.ctx, 512, 256, tel);
      clusterCanvas.tex.update(false);
    }

    const monitorKey = `${speedRounded}|${fuelRounded}|${coolRounded}|${loadRounded}|${flags}`;
    if (monitorCanvas && monitorKey !== lastMonitorKey) {
      lastMonitorKey = monitorKey;
      drawFieldMonitor(monitorCanvas.ctx, 384, 256, tel);
      monitorCanvas.tex.update(false);
    }
  };

  // Paint initial static frame immediately
  updateTelemetry({
    speedKmh: 0,
    rpm: 820,
    rpmMax: 2600,
    gear: 0,
    fuelPct: 86,
    coolantC: 82,
    awd: true,
    diffLock: false,
    lowRange: true,
    headlights: false,
    brake: false,
    pto: false,
    trailerLoadPct: 68,
  });

  return {
    root,
    steeringWheelPivot,
    steeringColumnPivot,
    hoodMeshes,
    cabFrameMeshes,
    cabCameraOffset: TRACTOR_CAB_CAMERA_OFFSET.clone(),
    cabLookOffset: TRACTOR_CAB_LOOK_OFFSET.clone(),
    updateTelemetry,
    setPaintColor: (hex: string) => {
      if (disposed) return;
      paintMat.albedoColor = mutedPaintColor(hex, 0.2, 0.94);
    },
    setVisible: (visible: boolean) => {
      if (disposed) return;
      root.setEnabled(visible);
      for (const m of meshes) m.isVisible = visible;
    },
    meshes,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      root.dispose(false, true);
      for (const tex of createdTextures) tex.dispose();
      for (const mat of createdMaterials) mat.dispose();
    },
  };
}
