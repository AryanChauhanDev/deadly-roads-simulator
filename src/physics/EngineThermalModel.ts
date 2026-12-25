/**
 * Coolant temperature from an energy balance: combustion heat in, radiator heat
 * out. The radiator loses capacity in thin mountain air, at low speed and with
 * engine damage. Constants are estimates scaled by rated power, not test data.
 */
export interface EngineThermalInput {
  /** Mechanical power at the crankshaft. */
  brakePowerW: number;
  running: boolean;
  speedMs: number;
  ambientC: number;
  altitudeM: number;
  /** 0..1 */
  engineHealth: number;
}

const WARM_START_C = 70;
const HEAT_TO_COOLANT = 0.8;
const IDLE_HEAT_SHARE = 0.03;
const THERMOSTAT_OPEN_C = 80;
const THERMOSTAT_FULL_C = 92;
const FAN_ON_C = 92;
export const COOLANT_WARN_C = 105;
export const COOLANT_CRITICAL_C = 118;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export class EngineThermalModel {
  private readonly ratedPowerW: number;
  private tempC = WARM_START_C;

  constructor(ratedPowerW: number) {
    this.ratedPowerW = Math.max(1000, ratedPowerW);
  }

  public get coolantC(): number {
    return this.tempC;
  }

  /** The engine protects itself by cutting torque above the warning temperature. */
  public get torqueMultiplier(): number {
    return clamp(1 - ((this.tempC - COOLANT_WARN_C) / 15) * 0.5, 0.5, 1);
  }

  public step(dt: number, input: EngineThermalInput): void {
    const heatW = input.running
      ? HEAT_TO_COOLANT * Math.max(0, input.brakePowerW) + IDLE_HEAT_SHARE * this.ratedPowerW
      : 0;
    const airDensity = Math.exp(-Math.max(0, input.altitudeM) / 8500);
    const thermostat = clamp(
      (this.tempC - THERMOSTAT_OPEN_C) / (THERMOSTAT_FULL_C - THERMOSTAT_OPEN_C),
      0,
      1,
    );
    const fan = input.running ? clamp((this.tempC - FAN_ON_C) / 6, 0, 1) : 0;
    const airflow = 0.0035 + 0.0006 * Math.min(25, Math.abs(input.speedMs)) + 0.0085 * fan;
    const radiator =
      thermostat * airflow * Math.sqrt(airDensity) * (0.4 + 0.6 * clamp(input.engineHealth, 0, 1));
    const blockLoss = 0.0003;
    const coolingW =
      this.ratedPowerW * (radiator + blockLoss) * (this.tempC - input.ambientC);
    const heatCapacity = this.ratedPowerW * 2.5;
    this.tempC = clamp(this.tempC + ((heatW - coolingW) * dt) / heatCapacity, -50, 140);
  }
}
