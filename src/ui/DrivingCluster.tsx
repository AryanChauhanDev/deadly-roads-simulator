import React from 'react';
import type { VehicleTelemetry } from '../schemas/index.ts';
import { nominalTyreBar } from '../physics/TyreSystem.ts';
import { COOLANT_CRITICAL_C, COOLANT_WARN_C } from '../physics/EngineThermalModel.ts';

/* Instrument dials and warning lamps. Every value shown comes from telemetry. */

const SWEEP_DEG = 240;
const START_DEG = -120; // 0 is straight up, clockwise

function point(deg: number, r: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [60 + r * Math.sin(a), 60 - r * Math.cos(a)];
}

function arc(from: number, to: number, r: number): string {
  const [x1, y1] = point(from, r);
  const [x2, y2] = point(to, r);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export const Dial: React.FC<{
  label: string;
  unit: string;
  value: number;
  max: number;
  majorStep: number;
  /** Scale numbers are divided by this (1000 for a tachometer). */
  tickDivisor?: number;
  redlineFrom?: number;
  testId?: string;
}> = ({ label, unit, value, max, majorStep, tickDivisor = 1, redlineFrom, testId }) => {
  const frac = Math.max(0, Math.min(1, value / max));
  const deg = START_DEG + SWEEP_DEG * frac;
  const ticks: number[] = [];
  for (let v = 0; v <= max + 1e-6; v += majorStep / 2) ticks.push(v);
  const red = redlineFrom !== undefined && value >= redlineFrom;
  return (
    <div className={`dr-dial${red ? ' is-red' : ''}`} role="meter" aria-label={label}
      aria-valuemin={0} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(value)}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="58" className="dr-dial-face" />
        <path d={arc(START_DEG, START_DEG + SWEEP_DEG, 52)} className="dr-dial-track" />
        {redlineFrom !== undefined && (
          <path d={arc(START_DEG + SWEEP_DEG * (redlineFrom / max), START_DEG + SWEEP_DEG, 52)} className="dr-dial-redline" />
        )}
        {frac > 0.004 && <path d={arc(START_DEG, deg, 52)} className="dr-dial-value" />}
        {ticks.map((v, i) => {
          const d = START_DEG + SWEEP_DEG * (v / max);
          const major = i % 2 === 0;
          const [x1, y1] = point(d, 49);
          const [x2, y2] = point(d, major ? 43 : 46);
          const [tx, ty] = point(d, 35);
          return (
            <g key={v}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} className={major ? 'dr-dial-tick is-major' : 'dr-dial-tick'} />
              {major && <text x={tx} y={ty} className="dr-dial-num">{Math.round(v / tickDivisor)}</text>}
            </g>
          );
        })}
        <g className="dr-dial-needle" style={{ transform: `rotate(${deg.toFixed(1)}deg)` }}>
          <line x1="60" y1="68" x2="60" y2="14" />
        </g>
        <circle cx="60" cy="60" r="4" className="dr-dial-hub" />
      </svg>
      <div className="dr-dial-readout">
        <span className="dr-dial-digits dr-mono" data-testid={testId}>{Math.round(value)}</span>
        <span className="dr-dial-unit">{unit}</span>
      </div>
    </div>
  );
};

export interface TelltaleInput {
  fuelPct: number;
  brakeHeatPct: number;
  coolantTempC?: number;
  airPressurePsi: number;
  slipRatio?: number;
  handbrake: boolean;
  damagePct: number;
  tyreFlat: boolean;
  tyreBar?: number;
  nominalBar?: number;
}

/** One mapping from telemetry to lamp inputs, shared by the desktop and touch clusters. */
export function telltaleInput(
  v: Pick<VehicleTelemetry, 'fuelPct' | 'brakeHeatPct' | 'coolantTempC' | 'airPressurePsi' | 'slipRatio' | 'handbrake' | 'damage' | 'tyres'>,
  category: string,
): TelltaleInput {
  const worst = v.tyres?.reduce((a, b) => (b.flat || b.pressureBar < a.pressureBar ? b : a));
  return {
    fuelPct: v.fuelPct,
    brakeHeatPct: v.brakeHeatPct,
    coolantTempC: v.coolantTempC,
    airPressurePsi: v.airPressurePsi,
    slipRatio: v.slipRatio,
    handbrake: v.handbrake,
    damagePct: v.damage.overallPct,
    tyreFlat: Boolean(worst?.flat),
    tyreBar: worst?.pressureBar,
    nominalBar: nominalTyreBar(category),
  };
}

type LampState = 'off' | 'warn' | 'danger';
const level = (danger: boolean, warn: boolean): LampState => (danger ? 'danger' : warn ? 'warn' : 'off');

const ICONS: Record<string, string> = {
  tyre: 'M5 19h14M7 19c-2-2-3-4-3-7s1-5 3-7M17 19c2-2 3-4 3-7s-1-5-3-7M12 8v5M12 16h.01',
  engine: 'M10 4h4M12 4v4M7 8h9l3 3v6h-3l-2 2H9l-3-3H3v-5h3z',
  brake: 'M12 5a7 7 0 1 0 .01 0M12 9v4M12 15.5h.01M3.5 6a11 11 0 0 0 0 12M20.5 6a11 11 0 0 1 0 12',
  air: 'M4 8h10a2.5 2.5 0 1 0-2.5-2.5M4 12h14a2.5 2.5 0 1 1-2.5 2.5M4 16h6',
  fuel: 'M5 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16M4 21h11M7 8h5M14 10h3v7a1.5 1.5 0 0 0 3 0V8l-3-3',
  traction: 'M5 13l2-5h10l2 5v4H5zM7 20c2-1 2-2 0-3M16 20c2-1 2-2 0-3',
  damage: 'M14 4a5 5 0 0 0-5 7l-6 6 3 3 6-6a5 5 0 0 0 7-5l-3 3-3-1-1-3z',
  park: 'M12 4a8 8 0 1 0 .01 0M10 16V8h3a2.5 2.5 0 0 1 0 5h-3',
};

export const Telltales: React.FC<TelltaleInput> = (v) => {
  const temp = v.coolantTempC ?? 0;
  const lamps: Array<[string, string, LampState]> = [
    ['tyre', v.tyreFlat ? 'Tyre flat' : `Lowest tyre ${v.tyreBar?.toFixed(1) ?? '–'} bar`, level(v.tyreFlat, v.tyreBar !== undefined && v.tyreBar < (v.nominalBar ?? 8) * 0.7)],
    ['engine', `Engine ${Math.round(temp)}°C`, level(temp > COOLANT_CRITICAL_C, temp > COOLANT_WARN_C)],
    ['brake', `Brake heat ${Math.round(v.brakeHeatPct)}%`, level(v.brakeHeatPct > 80, v.brakeHeatPct > 55)],
    ['air', `Air ${Math.round(v.airPressurePsi)} psi`, level(v.airPressurePsi < 65, false)],
    ['fuel', `Fuel ${Math.round(v.fuelPct)}%`, level(v.fuelPct < 10, v.fuelPct < 20)],
    ['traction', 'Wheels slipping', level(false, Math.abs(v.slipRatio ?? 0) > 0.18)],
    ['damage', `Condition ${Math.round(v.damagePct)}%`, level(v.damagePct < 45, v.damagePct < 70)],
    ['park', 'Parking brake', level(v.handbrake, false)],
  ];
  return (
    <div className="dr-telltales" aria-label="Warning lamps">
      {lamps.map(([id, title, state]) => (
        <span key={id} className={`dr-lamp is-${state}`} data-lamp={id} data-state={state} title={title}
          role="img" aria-label={state === 'off' ? `${title}, normal` : `${title}, warning`}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[id]} /></svg>
        </span>
      ))}
    </div>
  );
};
