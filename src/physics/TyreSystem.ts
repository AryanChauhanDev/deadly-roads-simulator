import type { SurfaceType, TyreReadout, TyreState, VehicleSpec } from '../schemas/index.ts';

/**
 * Per-wheel tyre condition: temperature, gas pressure, tread wear, carcass
 * damage, punctures and blowouts. Deterministic: no random numbers, so the same
 * drive always gives the same result. Wheel index = axle * 2 + side (0 left).
 *
 * Constants are engineering estimates for heavy off-road tyres, scaled by the
 * static wheel load. They are not fitted to a manufacturer's data.
 */
export interface TyreStepInput {
  loadN: number;
  /** Speed of the contact patch over the ground (wheelspin or a locked wheel). */
  slipSpeedMs: number;
}

export interface TyreStepEnvironment {
  speedMs: number;
  surface: SurfaceType;
  ambientC: number;
  /** False = readings only: no wear, punctures or blowouts. */
  failures: boolean;
}

const GRAVITY = 9.81;
const KELVIN = 273.15;
const COLD_C = 20;
const HEAT_CAPACITY_J_PER_K_N = 2.8;
const COOLING_W_PER_K_N = 0.0007;
const COOLING_PER_MS = 0.00017;
const HYSTERESIS_CRR = 0.008;
/** Sliding energy that removes the whole tread, per newton of static load. */
const TREAD_LIFE_J_PER_N = 50_000;
const LEAK_TIME_S = 45;
const BLOWOUT_C = 130;
const FLAT_GAS = 0.25;

/** Share of sliding work that heats and wears the rubber, not the ground. */
const RUBBER_SHARE: Record<SurfaceType, number> = {
  tarmac: 1, rock: 0.9, gravel: 0.4, mud: 0.08, water_crossing: 0.05,
};
/** How easily a hard wheel strike cuts the carcass. */
const SHARPNESS: Record<SurfaceType, number> = {
  rock: 1, gravel: 0.35, tarmac: 0.1, water_crossing: 0.3, mud: 0.05,
};

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const freshTyre = (): TyreState => ({ gas: 1, wear: 0, carcass: 0, leaking: false });

/** Cold gauge pressure a healthy tyre of this vehicle class carries. */
export function nominalTyreBar(category: string): number {
  return category === 'tractor' ? 1.8 : 8;
}

export class TyreSystem {
  private readonly staticLoadN: number;
  private readonly nominalBar: number;
  private states: TyreState[];
  /** Null until the first step, which starts the tyres at ambient. */
  private tempsC: number[] | null = null;

  constructor(spec: VehicleSpec) {
    const wheels = spec.axles.length * 2;
    this.staticLoadN = (spec.curbWeightKg * GRAVITY) / wheels;
    this.nominalBar = nominalTyreBar(spec.category);
    this.states = Array.from({ length: wheels }, freshTyre);
  }

  public step(dt: number, wheels: readonly TyreStepInput[], env: TyreStepEnvironment): void {
    this.tempsC ??= this.states.map(() => env.ambientC);
    const speed = Math.abs(env.speedMs);
    const coolingW = this.staticLoadN * (COOLING_W_PER_K_N + COOLING_PER_MS * speed);
    const heatCapacity = this.staticLoadN * HEAT_CAPACITY_J_PER_K_N;

    for (let i = 0; i < this.states.length; i++) {
      const tyre = this.states[i];
      const { loadN, slipSpeedMs } = wheels[i];
      // A soft tyre flexes more, so it makes more heat: the usual blowout cause.
      const flexW = HYSTERESIS_CRR * loadN * speed * (1 + 3 * (1 - tyre.gas));
      const slideW = 0.7 * loadN * Math.abs(slipSpeedMs) * RUBBER_SHARE[env.surface];
      const tempC = this.tempsC[i];
      this.tempsC[i] = clamp(
        tempC + ((flexW + slideW * 0.5 - coolingW * (tempC - env.ambientC)) * dt) / heatCapacity,
        -50,
        250,
      );
      if (!env.failures) continue;

      tyre.wear = clamp(tyre.wear + (slideW * dt) / (this.staticLoadN * TREAD_LIFE_J_PER_N), 0, 1);
      const overload = loadN / this.staticLoadN - 4;
      if (overload > 0 && speed > 2) {
        this.strike(i, overload * SHARPNESS[env.surface] * dt * 2);
      }
      if (tyre.leaking) tyre.gas *= Math.exp(-dt / LEAK_TIME_S);
      if (this.tempsC[i] > BLOWOUT_C && tyre.gas > 0.1) {
        tyre.gas = 0;
        tyre.carcass = 1;
        tyre.leaking = true;
      }
    }
  }

  /** Cuts the carcass; a worn or soft tyre is cut more easily. */
  public strike(wheel: number, severity: number): void {
    const tyre = this.states[wheel];
    if (!tyre) return;
    const weakness = 1 + tyre.wear + 0.5 * (1 - tyre.gas);
    tyre.carcass = clamp(tyre.carcass + severity * weakness * 0.6, 0, 1);
    if (tyre.carcass >= 1) tyre.leaking = true;
  }

  public gripMultiplier(wheel: number): number {
    const tyre = this.states[wheel];
    const heat = clamp(1 - ((this.tempsC?.[wheel] ?? COLD_C) - 95) * 0.005, 0.8, 1);
    const inflation = 0.55 + 0.45 * clamp(tyre.gas / 0.6, 0, 1);
    return heat * inflation * (1 - 0.22 * tyre.wear);
  }

  public dragMultiplier(wheel: number): number {
    return 1 + 3 * (1 - this.states[wheel].gas) ** 2;
  }

  /** How far the axle end drops because the tyre has lost air. */
  public sagM(wheel: number): number {
    return 0.07 * (1 - this.states[wheel].gas);
  }

  public getReadout(): TyreReadout[] {
    return this.states.map((tyre, i) => {
      const tempC = this.tempsC?.[i] ?? COLD_C;
      const absoluteBar =
        (this.nominalBar + 1) * tyre.gas * ((tempC + KELVIN) / (COLD_C + KELVIN));
      return {
        tempC: Math.round(tempC * 10) / 10,
        pressureBar: Math.round(Math.max(0, absoluteBar - 1) * 100) / 100,
        wear: tyre.wear,
        leaking: tyre.leaking,
        flat: tyre.gas < FLAT_GAS,
      };
    });
  }

  public getState(): TyreState[] {
    return this.states.map((tyre) => ({ ...tyre }));
  }

  /** Saved values are untrusted; anything missing or invalid becomes a new tyre. */
  public load(saved: readonly TyreState[] | undefined): void {
    const unit = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 1) : fallback;
    this.states = this.states.map((_, i) => {
      const tyre = Array.isArray(saved) ? (saved[i] as TyreState | null | undefined) : null;
      return {
        gas: unit(tyre?.gas, 1),
        wear: unit(tyre?.wear, 0),
        carcass: unit(tyre?.carcass, 0),
        leaking: tyre?.leaking === true,
      };
    });
  }

  public repairAll(): void {
    this.states = this.states.map(freshTyre);
  }
}
