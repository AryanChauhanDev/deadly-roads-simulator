import type { DriveHand } from './vehicle.ts';

export type GraphicsPreset = 'Low' | 'Medium' | 'High' | 'Ultra' | 'Cinematic';
export type MobileFpsMode = 30 | 60;

export interface AccessibilitySettings {
  uiScale: number;
  highContrastHud: boolean;
  reducedCameraShake: boolean;
  steeringSensitivity: number;
  steeringDeadzone: number;
  autoShiftAssist: boolean;
  tiltSteeringEnabled: boolean;
}

/** An id from data/upgrades.json. Saves hold these, so an id is never renamed or reused. */
export type GarageUpgradeId = string;

/** Garage parts the player owns but has not fitted. */
export interface WorkshopState {
  /** Goes up with every transaction, so a click made on an outdated screen can be told apart. */
  revision: number;
  inventory: Record<GarageUpgradeId, number>;
}

export interface GarageUpgradeSpec {
  id: GarageUpgradeId;
  name: string;
  costCredits: number;
  description: string;
  tractionBonus: number;
  brakeCoolingBonus: number;
  springStiffnessMultiplier: number;
  powerMultiplier: number;
}

export interface VehicleCustomization {
  paintHex: string;
  accentHex: string;
  driveHand: DriveHand;
  installedUpgrades: GarageUpgradeId[];
}

export interface EconomyConfigSpec {
  schemaVersion: 1;
  startingCredits: number;
  fuelCostPerLiter: number;
  repairCostPerPct: number;
  winchRecoveryFee: number;
  towRecoveryFee: number;
  paintCostCredits: number;
  upgrades: GarageUpgradeSpec[];
}

export const GRAPHICS_PRESETS: readonly GraphicsPreset[] = [
  'Low',
  'Medium',
  'High',
  'Ultra',
  'Cinematic',
] as const;

export const DEFAULT_ACCESSIBILITY_SETTINGS: AccessibilitySettings = {
  uiScale: 1.0,
  highContrastHud: false,
  reducedCameraShake: false,
  steeringSensitivity: 1.0,
  steeringDeadzone: 0.05,
  autoShiftAssist: true,
  tiltSteeringEnabled: false,
};
