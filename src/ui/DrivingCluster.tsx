import React from 'react';
import type { VehicleTelemetry } from '../schemas/index.ts';
import { nominalTyreBar } from '../physics/TyreSystem.ts';
import { COOLANT_CRITICAL_C, COOLANT_WARN_C } from '../physics/EngineThermalModel.ts';

/* Warning lamps shared by the desktop and touch HUDs. Every state comes from telemetry. */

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
