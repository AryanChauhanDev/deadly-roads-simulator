import type { VehicleSpec } from '../schemas/index.ts';
import type { DiscreteInputAction } from './InputManager.ts';

export type InputActionCategory =
  | 'drive'
  | 'transmission'
  | 'signals'
  | 'camera'
  | 'vehicle'
  | 'system';

export type InputActionSemantics = 'axis' | 'held' | 'edge' | 'toggle';

export type ContinuousActionId =
  | 'throttle'
  | 'brake'
  | 'steer_left'
  | 'steer_right'
  | 'horn';

export type UiShortcutActionId = 'toggle_hud' | 'photo_mode';

export type RegisteredActionId =
  | ContinuousActionId
  | DiscreteInputAction
  | UiShortcutActionId;

export interface ActionCapability {
  available: boolean;
  reason?: string;
}

export interface InputActionDefinition {
  id: RegisteredActionId;
  category: InputActionCategory;
  semantics: InputActionSemantics;
  label: string;
  shortLabel: string;
  defaultKeys: readonly string[];
  gamepadHint: string | null;
  rebindable: boolean;
  /** If true, this action is gated off by a feature flag or roadmap status. */
  disabledReason?: string;
  checkAvailability?: (spec: VehicleSpec | null, speedKmh: number) => ActionCapability;
}

export const KEYBINDINGS_STORAGE_KEY = 'dr-keybindings-v1';
export const KEYBINDINGS_SCHEMA_VERSION = 1;

export interface StoredKeybindingsV1 {
  schemaVersion: 1;
  bindings: Partial<Record<RegisteredActionId, string[]>>;
}

export const INPUT_ACTION_REGISTRY: readonly InputActionDefinition[] = [
  // Drive axes / held controls
  {
    id: 'throttle',
    category: 'drive',
    semantics: 'axis',
    label: 'Accelerate',
    shortLabel: 'Gas',
    defaultKeys: ['KeyW', 'ArrowUp'],
    gamepadHint: 'RT / R2',
    rebindable: true,
  },
  {
    id: 'brake',
    category: 'drive',
    semantics: 'axis',
    label: 'Service brake / Reverse (auto)',
    shortLabel: 'Brake',
    defaultKeys: ['KeyS', 'ArrowDown'],
    gamepadHint: 'LT / L2',
    rebindable: true,
  },
  {
    id: 'steer_left',
    category: 'drive',
    semantics: 'axis',
    label: 'Steer left',
    shortLabel: 'Left',
    defaultKeys: ['KeyA', 'ArrowLeft'],
    gamepadHint: 'Left Stick',
    rebindable: true,
  },
  {
    id: 'steer_right',
    category: 'drive',
    semantics: 'axis',
    label: 'Steer right',
    shortLabel: 'Right',
    defaultKeys: ['KeyD', 'ArrowRight'],
    gamepadHint: 'Left Stick',
    rebindable: true,
  },
  {
    id: 'toggle_handbrake',
    category: 'drive',
    semantics: 'toggle',
    label: 'Parking brake',
    shortLabel: 'Park',
    defaultKeys: ['Space'],
    gamepadHint: 'B / Circle',
    rebindable: true,
  },
  {
    id: 'toggle_retarder',
    category: 'drive',
    semantics: 'toggle',
    label: 'Exhaust retarder',
    shortLabel: 'Retarder',
    defaultKeys: ['KeyB'],
    gamepadHint: null,
    rebindable: true,
  },

  // Transmission & drivetrain
  {
    id: 'gear_up',
    category: 'transmission',
    semantics: 'edge',
    label: 'Shift gear up',
    shortLabel: 'Gear +',
    defaultKeys: ['Period'],
    gamepadHint: 'RB / R1',
    rebindable: true,
  },
  {
    id: 'gear_down',
    category: 'transmission',
    semantics: 'edge',
    label: 'Shift gear down',
    shortLabel: 'Gear -',
    defaultKeys: ['Comma'],
    gamepadHint: 'LB / L1',
    rebindable: true,
  },
  {
    id: 'toggle_low_range',
    category: 'transmission',
    semantics: 'toggle',
    label: 'Low range (4L)',
    shortLabel: '4L',
    defaultKeys: ['KeyL'],
    gamepadHint: null,
    rebindable: true,
  },
  {
    id: 'toggle_diff_lock',
    category: 'transmission',
    semantics: 'toggle',
    label: 'Differential lock',
    shortLabel: 'Diff',
    defaultKeys: ['KeyX'],
    gamepadHint: null,
    rebindable: true,
  },
  {
    id: 'toggle_awd',
    category: 'transmission',
    semantics: 'toggle',
    label: 'All-wheel drive',
    shortLabel: 'AWD',
    defaultKeys: ['KeyU'],
    gamepadHint: null,
    rebindable: true,
    checkAvailability: (spec) =>
      spec && spec.drivetrain === '4x2'
        ? { available: false, reason: '4x2 drivetrain — AWD unavailable' }
        : { available: true },
  },

  // Signals & visibility
  {
    id: 'horn',
    category: 'signals',
    semantics: 'held',
    label: 'Air horn (hold)',
    shortLabel: 'Horn',
    defaultKeys: ['KeyH'],
    gamepadHint: 'A / Cross',
    rebindable: true,
  },
  {
    id: 'toggle_headlights',
    category: 'signals',
    semantics: 'toggle',
    label: 'Headlights',
    shortLabel: 'Lights',
    defaultKeys: ['KeyF'],
    gamepadHint: 'D-Pad Up',
    rebindable: true,
  },
  {
    id: 'toggle_wipers',
    category: 'signals',
    semantics: 'toggle',
    label: 'Windshield wipers',
    shortLabel: 'Wipers',
    defaultKeys: ['KeyV'],
    gamepadHint: 'D-Pad Down',
    rebindable: true,
  },
  {
    id: 'signal_left',
    category: 'signals',
    semantics: 'toggle',
    label: 'Left turn signal',
    shortLabel: 'Sig L',
    defaultKeys: ['KeyQ'],
    gamepadHint: 'D-Pad Left',
    rebindable: true,
  },
  {
    id: 'signal_right',
    category: 'signals',
    semantics: 'toggle',
    label: 'Right turn signal',
    shortLabel: 'Sig R',
    defaultKeys: ['KeyE'],
    gamepadHint: 'D-Pad Right',
    rebindable: true,
  },
  {
    id: 'toggle_hazards',
    category: 'signals',
    semantics: 'toggle',
    label: 'Hazard flashers',
    shortLabel: 'Hazards',
    defaultKeys: ['KeyZ'],
    gamepadHint: null,
    rebindable: true,
  },

  // Vehicle-specific
  {
    id: 'toggle_doors',
    category: 'vehicle',
    semantics: 'toggle',
    label: 'Passenger doors',
    shortLabel: 'Doors',
    defaultKeys: ['KeyG'],
    gamepadHint: null,
    rebindable: true,
    checkAvailability: (spec, speedKmh) => {
      if (!spec || spec.category !== 'bus') {
        return { available: false, reason: 'Bus passenger doors only' };
      }
      if (Math.abs(speedKmh) >= 0.5) {
        return { available: false, reason: 'Stop vehicle to operate doors' };
      }
      return { available: true };
    },
  },
  {
    id: 'toggle_drive_hand',
    category: 'vehicle',
    semantics: 'toggle',
    label: 'Switch LHD / RHD cabin',
    shortLabel: 'Cabin',
    defaultKeys: ['KeyT'],
    gamepadHint: null,
    rebindable: true,
  },

  // Camera & system
  {
    id: 'cycle_camera',
    category: 'camera',
    semantics: 'edge',
    label: 'Cycle camera view',
    shortLabel: 'Camera',
    defaultKeys: ['KeyC'],
    gamepadHint: 'Y / Triangle',
    rebindable: true,
  },
  {
    id: 'photo_mode',
    category: 'camera',
    semantics: 'toggle',
    label: 'Photo mode',
    shortLabel: 'Photo',
    defaultKeys: ['KeyP'],
    gamepadHint: null,
    rebindable: true,
  },
  {
    id: 'toggle_hud',
    category: 'camera',
    semantics: 'toggle',
    label: 'Toggle HUD visibility (Shift + key)',
    shortLabel: 'HUD',
    defaultKeys: ['KeyH'],
    gamepadHint: null,
    rebindable: false,
  },
  {
    id: 'toggle_pause',
    category: 'system',
    semantics: 'edge',
    label: 'Pause / Menu',
    shortLabel: 'Menu',
    defaultKeys: ['Escape'],
    gamepadHint: 'Start / Options',
    rebindable: false,
  },
  {
    id: 'toggle_dev_inspector',
    category: 'system',
    semantics: 'toggle',
    label: 'Developer inspector',
    shortLabel: 'Inspector',
    defaultKeys: ['F9'],
    gamepadHint: null,
    rebindable: false,
  },
] as const;

const ACTION_BY_ID = new Map<RegisteredActionId, InputActionDefinition>(
  INPUT_ACTION_REGISTRY.map((a) => [a.id, a]),
);

export function getActionDefinition(id: RegisteredActionId): InputActionDefinition | undefined {
  return ACTION_BY_ID.get(id);
}

export function getActionCapability(
  id: RegisteredActionId,
  spec: VehicleSpec | null,
  speedKmh = 0,
): ActionCapability {
  const def = ACTION_BY_ID.get(id);
  if (!def) return { available: false, reason: 'Unknown action' };
  if (def.disabledReason) return { available: false, reason: def.disabledReason };
  if (def.checkAvailability) return def.checkAvailability(spec, speedKmh);
  return { available: true };
}

export type KeyBindingMap = Record<RegisteredActionId, string[]>;

export function createDefaultKeyBindings(): KeyBindingMap {
  const map = {} as KeyBindingMap;
  for (const def of INPUT_ACTION_REGISTRY) {
    map[def.id] = [...def.defaultKeys];
  }
  return map;
}

const FORBIDDEN_REBIND_CODES = new Set([
  'Escape',
  'Tab',
  'F5',
  'F9',
  'F11',
  'F12',
  'MetaLeft',
  'MetaRight',
]);

export function isForbiddenRebindCode(code: string): boolean {
  return !code || FORBIDDEN_REBIND_CODES.has(code);
}

export interface RebindResult {
  accepted: boolean;
  bindings: KeyBindingMap;
  conflictActionId: RegisteredActionId | null;
  reason?: string;
}

/**
 * Rebind an action's primary key (`slot = 0`) or secondary key (`slot = 1`).
 * Detects conflicts across all active actions; locked system controls can never
 * be stolen even in `'swap'` mode, and rebinding one slot preserves the other.
 */
export function applyKeyRebind(
  current: KeyBindingMap,
  actionId: RegisteredActionId,
  newCode: string,
  options: { slot?: 0 | 1; resolveConflict?: 'block' | 'swap' } = {},
): RebindResult {
  const def = ACTION_BY_ID.get(actionId);
  if (!def || !def.rebindable) {
    return {
      accepted: false,
      bindings: current,
      conflictActionId: null,
      reason: 'This system control cannot be rebound.',
    };
  }
  if (isForbiddenRebindCode(newCode)) {
    return {
      accepted: false,
      bindings: current,
      conflictActionId: null,
      reason: `${formatKeyCode(newCode)} is reserved for system navigation.`,
    };
  }

  const conflictingIds: RegisteredActionId[] = [];
  for (const other of INPUT_ACTION_REGISTRY) {
    if (other.id === actionId || other.id === 'toggle_hud') continue;
    const codes = current[other.id] ?? [];
    if (codes.includes(newCode)) {
      if (!other.rebindable) {
        return {
          accepted: false,
          bindings: current,
          conflictActionId: null,
          reason: `${formatKeyCode(newCode)} is reserved for ${other.label}.`,
        };
      }
      conflictingIds.push(other.id);
    }
  }

  const conflictActionId = conflictingIds[0] ?? null;
  const mode = options.resolveConflict ?? 'block';
  if (conflictActionId && mode === 'block') {
    const conflictDef = ACTION_BY_ID.get(conflictActionId);
    return {
      accepted: false,
      bindings: current,
      conflictActionId,
      reason: `${formatKeyCode(newCode)} is already bound to ${conflictDef?.label ?? conflictActionId}.`,
    };
  }

  const next: KeyBindingMap = { ...current };
  for (const k of Object.keys(next) as RegisteredActionId[]) {
    next[k] = [...next[k]];
  }

  const slot = options.slot ?? 0;
  if (conflictingIds.length > 0 && mode === 'swap') {
    for (const cid of conflictingIds) {
      next[cid] = next[cid].filter((c) => c !== newCode);
    }
  }

  const prevCodes = next[actionId];
  if (slot === 0) {
    const keptSecondary = prevCodes[1] && prevCodes[1] !== newCode ? prevCodes[1] : undefined;
    next[actionId] = keptSecondary ? [newCode, keptSecondary] : [newCode];
  } else {
    const keptPrimary = prevCodes[0] && prevCodes[0] !== newCode ? prevCodes[0] : undefined;
    next[actionId] = keptPrimary ? [keptPrimary, newCode] : [newCode];
  }

  return {
    accepted: true,
    bindings: next,
    conflictActionId,
  };
}

/**
 * Unbind a specific slot (0 or 1) or all bindings on a rebindable action.
 */
export function unbindActionKey(
  current: KeyBindingMap,
  actionId: RegisteredActionId,
  slot?: 0 | 1,
): RebindResult {
  const def = ACTION_BY_ID.get(actionId);
  if (!def || !def.rebindable) {
    return {
      accepted: false,
      bindings: current,
      conflictActionId: null,
      reason: 'This system control cannot be unbound.',
    };
  }
  const next: KeyBindingMap = { ...current };
  for (const k of Object.keys(next) as RegisteredActionId[]) {
    next[k] = [...next[k]];
  }
  if (slot === undefined) {
    next[actionId] = [];
  } else {
    next[actionId] = next[actionId].filter((_, idx) => idx !== slot);
  }
  return {
    accepted: true,
    bindings: next,
    conflictActionId: null,
  };
}

export function loadKeyBindings(): KeyBindingMap {
  const defaults = createDefaultKeyBindings();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(KEYBINDINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredKeybindingsV1>;
    if (parsed.schemaVersion !== KEYBINDINGS_SCHEMA_VERSION || !parsed.bindings) {
      return defaults;
    }
    for (const def of INPUT_ACTION_REGISTRY) {
      if (!def.rebindable) continue;
      const saved = parsed.bindings[def.id];
      if (Array.isArray(saved) && saved.every((c) => typeof c === 'string' && c.length > 0)) {
        defaults[def.id] = saved.slice(0, 2);
      }
    }
    return defaults;
  } catch {
    return defaults;
  }
}

export function saveKeyBindings(bindings: KeyBindingMap): void {
  if (typeof window === 'undefined') return;
  const payload: StoredKeybindingsV1 = {
    schemaVersion: KEYBINDINGS_SCHEMA_VERSION,
    bindings,
  };
  try {
    window.localStorage.setItem(KEYBINDINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new CustomEvent('dr-keybindings-changed'));
}

export function resetKeyBindings(): KeyBindingMap {
  const defaults = createDefaultKeyBindings();
  saveKeyBindings(defaults);
  return defaults;
}

const KEY_CODE_LABELS: Readonly<Record<string, string>> = {
  Space: 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  ShiftLeft: 'L-Shift',
  ShiftRight: 'R-Shift',
  ControlLeft: 'L-Ctrl',
  ControlRight: 'R-Ctrl',
  AltLeft: 'L-Alt',
  AltRight: 'R-Alt',
  Enter: 'Enter',
  Backspace: 'Bksp',
  Escape: 'Esc',
};

export function formatKeyCode(code: string): string {
  if (KEY_CODE_LABELS[code]) return KEY_CODE_LABELS[code];
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

export function formatActionPrimaryKey(bindings: KeyBindingMap, id: RegisteredActionId): string {
  const codes = bindings[id];
  if (!codes || codes.length === 0) return 'Unbound';
  if (id === 'toggle_hud') return `Shift+${formatKeyCode(codes[0])}`;
  return formatKeyCode(codes[0]);
}
