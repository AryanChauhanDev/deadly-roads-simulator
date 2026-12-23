import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { DashboardGauges, DriverRigAnchors } from './VehicleMeshTypes.ts';

const START_RAD = Math.PI * 0.75;
const SWEEP_RAD = Math.PI * 1.5;

export function instrumentFraction(value: number, fullScale: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(fullScale) || fullScale <= 0) return 0;
  return Math.max(0, Math.min(1, value / fullScale));
}

/** A Canvas dial runs clockwise from lower left to lower right. */
export function dialMarkAngle(value: number, fullScale: number): number {
  return START_RAD + SWEEP_RAD * instrumentFraction(value, fullScale);
}

/** From a mesh whose needle points up (+Y), expressed in its local Z rotation. */
export function dialNeedleAngle(value: number, fullScale: number): number {
  return Math.PI * 1.5 - dialMarkAngle(value, fullScale);
}

export function formatCabReadout(speedKmh: number, rpm: number, gear: number) {
  return {
    speed: Number.isFinite(speedKmh) ? String(Math.round(Math.abs(speedKmh))) : '—',
    rpm: Number.isFinite(rpm) && rpm >= 0 ? String(Math.round(rpm)) : '—',
    gear: !Number.isInteger(gear) || gear < -1 ? '—' :
      gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear),
  };
}

/**
 * Derive realistic diesel coolant temperature (40–120 °C) from live telemetry.
 * Normal operating range ~82–92 °C, climbs under high RPM / brake heat / engine damage.
 */
export function computeCoolantTempC(
  rpm: number,
  rpmMax: number,
  brakeHeatPct: number,
  engineHealth: number,
): number {
  const safeRpmFrac = instrumentFraction(rpm, rpmMax > 0 ? rpmMax : 3000);
  const safeBrake = Number.isFinite(brakeHeatPct) ? Math.max(0, Math.min(100, brakeHeatPct)) : 0;
  const safeHealth = Number.isFinite(engineHealth) ? Math.max(0, Math.min(1, engineHealth)) : 1;
  const baseC = 76 + safeRpmFrac * 18 + (safeBrake / 100) * 10 + (1 - safeHealth) * 24;
  return Math.max(40, Math.min(120, baseC));
}

/**
 * Derive turbo boost pressure (0–2.4 bar) from live throttle & engine RPM.
 */
export function computeBoostBar(throttle: number, rpm: number, rpmMax: number): number {
  const safeThrottle = Number.isFinite(throttle) ? Math.max(0, Math.min(1, throttle)) : 0;
  const safeRpmFrac = instrumentFraction(rpm, rpmMax > 0 ? rpmMax : 3000);
  const boost = safeThrottle * (0.35 + safeRpmFrac * 2.05);
  return Math.max(0, Math.min(2.4, boost));
}

export interface BinnacleDialSpec {
  readonly id: 'speed' | 'rpm' | 'air' | 'fuel' | 'coolant' | 'boost';
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly min?: number;
  readonly max: number;
  readonly unit: string;
  readonly ticks: readonly number[];
  readonly step: number;
  readonly scaleLabel: number;
  readonly amberStart?: number;
  readonly redStart?: number;
  readonly redLowEnd?: number;
  readonly customLabels?: Readonly<Record<number, string>>;
}

export interface TelltaleState {
  lowRange: boolean;
  diffLock: boolean;
  awdEngaged: boolean;
  handbrake: boolean;
  headlights: boolean;
  leftSignal: boolean;
  rightSignal: boolean;
  airWarn: boolean;
}

export interface ExtendedDashboardRuntime {
  coolantNeedle: TransformNode;
  boostNeedle: TransformNode;
  coolantMinC: number;
  coolantMaxC: number;
  boostMaxBar: number;
  telltaleTexture: DynamicTexture;
  telltaleMat: StandardMaterial;
  dashFaceMat: StandardMaterial;
  readoutMat: StandardMaterial;
  dialCount: number;
  updateTelltales: (state: TelltaleState) => void;
  setBacklightIntensity: (level: number) => void;
  dispose: () => void;
}

export interface ExtendedCockpitRuntime {
  shifterPivot: TransformNode | null;
  backlightMats: StandardMaterial[];
  hasCbRadio: boolean;
  hasGrabHandles: boolean;
  hasAirBrakeKnobs: boolean;
}

const extendedDashboardMap = new WeakMap<DashboardGauges, ExtendedDashboardRuntime>();
const extendedCockpitMap = new WeakMap<DriverRigAnchors, ExtendedCockpitRuntime>();

export function registerExtendedDashboard(
  gauges: DashboardGauges,
  ext: ExtendedDashboardRuntime,
): void {
  extendedDashboardMap.set(gauges, ext);
}

export function getExtendedDashboard(gauges: DashboardGauges): ExtendedDashboardRuntime | undefined {
  return extendedDashboardMap.get(gauges);
}

export function registerExtendedCockpit(
  rig: DriverRigAnchors,
  ext: ExtendedCockpitRuntime,
): void {
  extendedCockpitMap.set(rig, ext);
}

export function getExtendedCockpit(rig: DriverRigAnchors): ExtendedCockpitRuntime | undefined {
  return extendedCockpitMap.get(rig);
}

/**
 * Compute H-pattern gearshift lever pitch/roll angles (radians) for a given gear.
 * Neutral = (0, 0); Reverse = far-left rear; Gears 1–9 step across H-gates.
 */
export function gearShifterAngles(gear: number): { pitchX: number; rollZ: number } {
  if (!Number.isInteger(gear) || gear === 0) {
    return { pitchX: 0, rollZ: 0 };
  }
  if (gear < 0) {
    return { pitchX: -0.14, rollZ: 0.14 };
  }
  const slot = (gear - 1) % 6;
  const col = Math.floor(slot / 2) - 1; // -1, 0, +1
  const row = slot % 2 === 0 ? 1 : -1;  // +1 forward, -1 back
  return {
    pitchX: row * 0.13,
    rollZ: -col * 0.09,
  };
}

/**
 * Draw the high-resolution 1024x512 6-dial heavy-truck instrument binnacle onto a Canvas2D context.
 * Uses only core Canvas2D primitives so it runs cleanly on both real browsers and NullEngine mocks.
 */
export function drawSixDialBinnacle(
  ctx: CanvasRenderingContext2D,
  texW: number,
  texH: number,
  faceWidth: number,
  faceY: number,
  dials: readonly BinnacleDialSpec[],
): void {
  ctx.clearRect(0, 0, texW, texH);
  const pixelsPerM = texW / faceWidth;
  const centerX = texW * 0.5;
  const centerY = texH * 0.5;

  for (const dial of dials) {
    const cx = centerX + dial.x * pixelsPerM;
    const cy = centerY - (dial.y - faceY) * pixelsPerM;
    const r = dial.r * pixelsPerM;
    const minVal = dial.min ?? 0;
    const span = dial.max - minVal;
    const angleFor = (v: number) => dialMarkAngle(v - minVal, span);
    const isLarge = r > 70;

    // Machined dark-gunmetal outer lip with crisp bevel highlight
    const ringGrad = ctx.createRadialGradient(cx - r * 0.22, cy - r * 0.28, r * 0.72, cx, cy, r);
    ringGrad.addColorStop(0, '#68717a');
    ringGrad.addColorStop(0.74, '#343a40');
    ringGrad.addColorStop(0.92, '#171a1e');
    ringGrad.addColorStop(1, '#0b0d0f');
    ctx.fillStyle = ringGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Recessed deep-charcoal matte dial face with subtle warm top-lit dome
    const faceR = r * 0.935;
    const innerGrad = ctx.createRadialGradient(cx, cy - faceR * 0.28, faceR * 0.06, cx, cy, faceR);
    innerGrad.addColorStop(0, '#22262a');
    innerGrad.addColorStop(0.55, '#131619');
    innerGrad.addColorStop(0.88, '#0c0e11');
    innerGrad.addColorStop(1, '#07090a');
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, faceR, 0, Math.PI * 2);
    ctx.fill();

    // Fine outer calibration track + subtle recessed inner ring
    ctx.strokeStyle = '#6f7982';
    ctx.lineWidth = isLarge ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, faceR * 0.91, angleFor(minVal), angleFor(dial.max));
    ctx.stroke();

    ctx.strokeStyle = '#2f353c';
    ctx.lineWidth = isLarge ? 1.5 : 1.0;
    ctx.beginPath();
    ctx.arc(cx, cy, faceR * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    // Low-end red danger zone (low air < 60 PSI, fuel reserve < 15%)
    if (dial.redLowEnd !== undefined && dial.redLowEnd > minVal) {
      ctx.strokeStyle = '#e84333';
      ctx.lineWidth = isLarge ? 6.5 : 5;
      ctx.beginPath();
      ctx.arc(cx, cy, faceR * 0.905, angleFor(minVal), angleFor(dial.redLowEnd));
      ctx.stroke();
    }

    // High-end amber caution zone (RPM amber band / boost warning)
    if (dial.amberStart !== undefined && dial.amberStart < dial.max) {
      const amberEnd = dial.redStart ?? dial.max;
      ctx.strokeStyle = '#f2a82e';
      ctx.lineWidth = isLarge ? 6.5 : 4.5;
      ctx.beginPath();
      ctx.arc(cx, cy, faceR * 0.905, angleFor(dial.amberStart), angleFor(amberEnd));
      ctx.stroke();
    }

    // High-end red danger zone (RPM redline, coolant > 100 °C)
    if (dial.redStart !== undefined && dial.redStart < dial.max) {
      ctx.strokeStyle = '#eb4434';
      ctx.lineWidth = isLarge ? 7.5 : 5;
      ctx.beginPath();
      ctx.arc(cx, cy, faceR * 0.905, angleFor(dial.redStart), angleFor(dial.max));
      ctx.stroke();
    }

    // Tick marks & crisp high-contrast off-white numerals
    const major = new Set<number>(dial.ticks);
    const allTicks = new Set<number>(major);
    for (let v = minVal; v <= dial.max + 1e-4; v += dial.step) {
      allTicks.add(Math.min(dial.max, Math.round(v * 100) / 100));
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${isLarge ? 22 : 15}px sans-serif`;

    for (const tick of allTicks) {
      const a = angleFor(tick);
      const isMajor = major.has(tick);
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const inRed =
        (dial.redStart !== undefined && tick >= dial.redStart) ||
        (dial.redLowEnd !== undefined && tick <= dial.redLowEnd);
      const inAmber =
        dial.amberStart !== undefined &&
        tick >= dial.amberStart &&
        (dial.redStart === undefined || tick < dial.redStart);
      ctx.strokeStyle = inRed
        ? '#ff5f4d'
        : inAmber
          ? '#ffba42'
          : isMajor
            ? '#f5f2e8'
            : '#8c96a0';
      ctx.lineWidth = isMajor ? (isLarge ? 3.4 : 2.4) : (isLarge ? 1.6 : 1.2);
      ctx.beginPath();
      ctx.moveTo(
        cx + cosA * faceR * (isMajor ? 0.76 : 0.84),
        cy + sinA * faceR * (isMajor ? 0.76 : 0.84),
      );
      ctx.lineTo(cx + cosA * faceR * 0.92, cy + sinA * faceR * 0.92);
      ctx.stroke();

      if (isMajor) {
        const label =
          dial.customLabels && tick in dial.customLabels
            ? dial.customLabels[tick]
            : String(Math.round((tick / dial.scaleLabel) * 10) / 10);
        ctx.fillStyle = inRed ? '#ff7c6c' : inAmber ? '#ffd06b' : '#f7f4ea';
        ctx.fillText(
          label,
          cx + cosA * faceR * (isLarge ? 0.60 : 0.56),
          cy + sinA * faceR * (isLarge ? 0.60 : 0.56),
        );
      }
    }

    // Dial unit legend with warm instrument tint
    ctx.fillStyle = '#c9c4b4';
    ctx.font = `700 ${isLarge ? 14 : 11}px sans-serif`;
    ctx.fillText(dial.unit, cx, cy + faceR * 0.48);

    // Subtle dark brushed hub well under the physical needle cap
    ctx.fillStyle = '#1d2126';
    ctx.beginPath();
    ctx.arc(cx, cy, faceR * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a4048';
    ctx.lineWidth = isLarge ? 2 : 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, faceR * 0.13, 0, Math.PI * 2);
    ctx.stroke();
  }
}

interface TelltaleLampDef {
  readonly label: string;
  readonly active: (s: TelltaleState) => boolean;
  readonly onBg: string;
  readonly onFg: string;
}

const TELLTALE_LAMPS: readonly TelltaleLampDef[] = [
  { label: '◄', active: (s) => s.leftSignal, onBg: '#125a26', onFg: '#54ff7d' },
  { label: '4L', active: (s) => s.lowRange, onBg: '#663c05', onFg: '#ffbd38' },
  { label: 'DIFF', active: (s) => s.diffLock, onBg: '#663c05', onFg: '#ffbd38' },
  { label: 'AWD', active: (s) => s.awdEngaged, onBg: '#144c3c', onFg: '#58f2c2' },
  { label: 'PARK', active: (s) => s.handbrake, onBg: '#6c1010', onFg: '#ff4f42' },
  { label: 'BEAM', active: (s) => s.headlights, onBg: '#0c366b', onFg: '#6cc4ff' },
  { label: 'AIR', active: (s) => s.airWarn, onBg: '#7a0e0e', onFg: '#ff4236' },
  { label: '►', active: (s) => s.rightSignal, onBg: '#125a26', onFg: '#54ff7d' },
];

export function telltaleStateKey(s: TelltaleState): number {
  return (
    (s.leftSignal ? 1 : 0) |
    (s.lowRange ? 2 : 0) |
    (s.diffLock ? 4 : 0) |
    (s.awdEngaged ? 8 : 0) |
    (s.handbrake ? 16 : 0) |
    (s.headlights ? 32 : 0) |
    (s.airWarn ? 64 : 0) |
    (s.rightSignal ? 128 : 0)
  );
}

/**
 * Draw the 8-lamp illuminated telltale warning strip (512x64).
 */
export function drawTelltaleStrip(
  ctx: CanvasRenderingContext2D,
  texW: number,
  texH: number,
  state: TelltaleState,
): void {
  // Deep non-reflective smoked glass bar housing
  ctx.fillStyle = '#090b0d';
  ctx.fillRect(0, 0, texW, texH);

  const count = TELLTALE_LAMPS.length;
  const pad = 4;
  const cellW = (texW - pad * (count + 1)) / count;
  const cellH = texH - pad * 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < count; i++) {
    const lamp = TELLTALE_LAMPS[i];
    const on = lamp.active(state);
    const x = pad + i * (cellW + pad);
    const y = pad;

    ctx.fillStyle = on ? lamp.onBg : '#121519';
    ctx.fillRect(x, y, cellW, cellH);

    // Subtle crisp top LED bar accent when active
    if (on) {
      ctx.fillStyle = lamp.onFg;
      ctx.fillRect(x + 2, y + 1, cellW - 4, 3);
    }

    ctx.strokeStyle = on ? lamp.onFg : '#23282e';
    ctx.lineWidth = on ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + cellW, y);
    ctx.lineTo(x + cellW, y + cellH);
    ctx.lineTo(x, y + cellH);
    ctx.lineTo(x, y);
    ctx.stroke();

    ctx.fillStyle = on ? lamp.onFg : '#3c434b';
    ctx.font = `700 ${lamp.label.length <= 2 ? 22 : 15}px sans-serif`;
    ctx.fillText(lamp.label, x + cellW * 0.5, y + cellH * 0.54);
  }
}
