import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyKeyRebind,
  createDefaultKeyBindings,
  formatActionPrimaryKey,
  formatKeyCode,
  getActionCapability,
  getActionDefinition,
  INPUT_ACTION_REGISTRY,
  isForbiddenRebindCode,
  KEYBINDINGS_STORAGE_KEY,
  loadKeyBindings,
  resetKeyBindings,
  saveKeyBindings,
  unbindActionKey,
  type RegisteredActionId,
} from '../../src/engine/InputActionRegistry.ts';
import { VEHICLES_CATALOG } from '../../src/game/GameController.ts';
import type { VehicleSpec } from '../../src/schemas/index.ts';

const TRUCK_6X4 = VEHICLES_CATALOG.find((v) => v.id === 'garuda-k650')!;
const BUS_HERO = VEHICLES_CATALOG.find((v) => v.id === 'himachal-sherpa-420')!;
const VEHICLE_4X2: VehicleSpec = {
  ...TRUCK_6X4,
  id: 'synthetic-4x2',
  drivetrain: '4x2',
};

describe('InputActionRegistry — catalog invariants', () => {
  it('registers all 24 unique actions with valid categories, semantics, and default keys', () => {
    expect(INPUT_ACTION_REGISTRY.length).toBeGreaterThanOrEqual(24);
    const ids = new Set<string>();
    const validCategories = new Set(['drive', 'transmission', 'signals', 'camera', 'vehicle', 'system']);
    const validSemantics = new Set(['axis', 'held', 'edge', 'toggle']);

    for (const def of INPUT_ACTION_REGISTRY) {
      expect(ids.has(def.id), `duplicate action id: ${def.id}`).toBe(false);
      ids.add(def.id);
      expect(validCategories.has(def.category)).toBe(true);
      expect(validSemantics.has(def.semantics)).toBe(true);
      expect(def.label.trim().length).toBeGreaterThan(2);
      expect(def.shortLabel.trim().length).toBeGreaterThan(0);
      expect(def.defaultKeys.length).toBeGreaterThanOrEqual(1);
      expect(getActionDefinition(def.id)).toBe(def);
    }
  });

  it('has no conflicting default keys among active driving actions (excluding Shift-modified toggle_hud)', () => {
    const ownerByCode = new Map<string, RegisteredActionId>();
    for (const def of INPUT_ACTION_REGISTRY) {
      if (def.id === 'toggle_hud') continue;
      for (const code of def.defaultKeys) {
        expect(ownerByCode.has(code), `default key collision on ${code} between ${ownerByCode.get(code)} and ${def.id}`).toBe(false);
        ownerByCode.set(code, def.id);
      }
    }
  });
});

describe('InputActionRegistry — vehicle capability predicates', () => {
  const doorCases: Array<[string, VehicleSpec | null, number, boolean]> = [
    ['bus stopped (0 km/h)', BUS_HERO, 0, true],
    ['bus creeping below threshold (0.49 km/h)', BUS_HERO, 0.49, true],
    ['bus moving forward (0.5 km/h)', BUS_HERO, 0.5, false],
    ['bus moving fast (32 km/h)', BUS_HERO, 32, false],
    ['bus reversing (-2 km/h)', BUS_HERO, -2, false],
    ['truck stopped (0 km/h)', TRUCK_6X4, 0, false],
    ['truck moving (20 km/h)', TRUCK_6X4, 20, false],
    ['null vehicle spec', null, 0, false],
  ];

  it.each(doorCases)('toggle_doors availability for %s -> %s', (_label, spec, speedKmh, expected) => {
    const cap = getActionCapability('toggle_doors', spec, speedKmh);
    expect(cap.available).toBe(expected);
    if (!expected) {
      expect(cap.reason && cap.reason.length > 0).toBe(true);
    }
  });

  it('gates toggle_awd off on 4x2 vehicles and allows it on multi-axle/AWD specs', () => {
    const cap4x2 = getActionCapability('toggle_awd', VEHICLE_4X2, 0);
    expect(cap4x2.available).toBe(false);
    expect(cap4x2.reason).toContain('4x2');

    expect(getActionCapability('toggle_awd', TRUCK_6X4, 0).available).toBe(true);
    expect(getActionCapability('toggle_awd', BUS_HERO, 15).available).toBe(true);
  });

  it('reports every non-gated driving action as available on hero truck and bus', () => {
    const unconditional: RegisteredActionId[] = [
      'throttle', 'brake', 'steer_left', 'steer_right', 'toggle_handbrake',
      'toggle_retarder', 'gear_up', 'gear_down', 'toggle_low_range',
      'toggle_diff_lock', 'horn', 'toggle_headlights', 'toggle_wipers',
      'signal_left', 'signal_right', 'toggle_hazards', 'toggle_drive_hand',
      'cycle_camera', 'photo_mode', 'toggle_pause',
    ];
    for (const id of unconditional) {
      expect(getActionCapability(id, TRUCK_6X4, 25).available).toBe(true);
      expect(getActionCapability(id, BUS_HERO, 25).available).toBe(true);
    }
  });
});

describe('InputActionRegistry — key rebinding & conflict resolution', () => {
  const rebindableActions = INPUT_ACTION_REGISTRY.filter((a) => a.rebindable).map((a) => a.id);
  const lockedActions = INPUT_ACTION_REGISTRY.filter((a) => !a.rebindable).map((a) => a.id);
  const forbiddenCodes = ['Escape', 'Tab', 'F5', 'F9', 'F11', 'F12', 'MetaLeft', 'MetaRight', ''];

  it.each(rebindableActions)('rebinds primary slot of %s to unused key KeyJ without mutating original', (actionId) => {
    const initial = createDefaultKeyBindings();
    const beforeCopy = [...initial[actionId]];
    const res = applyKeyRebind(initial, actionId, 'KeyJ', { slot: 0, resolveConflict: 'block' });
    expect(res.accepted).toBe(true);
    expect(res.conflictActionId).toBeNull();
    expect(res.bindings[actionId][0]).toBe('KeyJ');
    expect(initial[actionId]).toEqual(beforeCopy);
  });

  it.each(rebindableActions)('rebinds secondary slot of %s to unused key KeyK', (actionId) => {
    const initial = createDefaultKeyBindings();
    const res = applyKeyRebind(initial, actionId, 'KeyK', { slot: 1, resolveConflict: 'block' });
    expect(res.accepted).toBe(true);
    expect(res.bindings[actionId]).toContain('KeyK');
    expect(res.bindings[actionId].length).toBeLessThanOrEqual(2);
  });

  it.each(lockedActions)('rejects rebinding locked system action %s', (actionId) => {
    const initial = createDefaultKeyBindings();
    const res = applyKeyRebind(initial, actionId, 'KeyJ', { resolveConflict: 'swap' });
    expect(res.accepted).toBe(false);
    expect(res.bindings).toBe(initial);
    expect(res.reason).toBeTruthy();
  });

  it.each(forbiddenCodes)('rejects forbidden system code "%s"', (code) => {
    expect(isForbiddenRebindCode(code)).toBe(true);
    const initial = createDefaultKeyBindings();
    const res = applyKeyRebind(initial, 'horn', code, { resolveConflict: 'swap' });
    expect(res.accepted).toBe(false);
    expect(res.reason).toBeTruthy();
  });

  const conflictPairs: Array<[RegisteredActionId, RegisteredActionId, string]> = [
    ['horn', 'toggle_headlights', 'KeyF'],
    ['throttle', 'steer_left', 'KeyA'],
    ['gear_up', 'gear_down', 'Comma'],
    ['signal_left', 'signal_right', 'KeyE'],
    ['cycle_camera', 'toggle_handbrake', 'Space'],
    ['toggle_wipers', 'toggle_diff_lock', 'KeyX'],
  ];

  it.each(conflictPairs)('blocks collision when binding %s to %s key %s in block mode, and swaps cleanly in swap mode', (target, existingOwner, collidingCode) => {
    const initial = createDefaultKeyBindings();

    const blocked = applyKeyRebind(initial, target, collidingCode, { resolveConflict: 'block' });
    expect(blocked.accepted).toBe(false);
    expect(blocked.conflictActionId).toBe(existingOwner);
    expect(blocked.reason).toContain(formatKeyCode(collidingCode));

    const swapped = applyKeyRebind(initial, target, collidingCode, { resolveConflict: 'swap' });
    expect(swapped.accepted).toBe(true);
    expect(swapped.conflictActionId).toBe(existingOwner);
    expect(swapped.bindings[target][0]).toBe(collidingCode);
    expect(swapped.bindings[existingOwner]).not.toContain(collidingCode);
  });

  it('preserves secondary binding when rebinding primary slot to same or new key, blocks stealing F9, and supports unbind', () => {
    const initial = createDefaultKeyBindings();
    expect(initial.throttle).toEqual(['KeyW', 'ArrowUp']);

    // Rebinding slot 0 to its own primary key MUST NOT delete secondary ArrowUp.
    const sameKey = applyKeyRebind(initial, 'throttle', 'KeyW', { slot: 0, resolveConflict: 'block' });
    expect(sameKey.accepted).toBe(true);
    expect(sameKey.bindings.throttle).toEqual(['KeyW', 'ArrowUp']);

    // Rebinding slot 0 to a new key MUST preserve secondary ArrowUp.
    const newPrimary = applyKeyRebind(initial, 'throttle', 'KeyI', { slot: 0, resolveConflict: 'block' });
    expect(newPrimary.accepted).toBe(true);
    expect(newPrimary.bindings.throttle).toEqual(['KeyI', 'ArrowUp']);

    // Locked system control F9 (toggle_dev_inspector) can NEVER be stolen even in swap mode.
    const stealF9 = applyKeyRebind(initial, 'horn', 'F9', { slot: 0, resolveConflict: 'swap' });
    expect(stealF9.accepted).toBe(false);
    expect(stealF9.conflictActionId).toBeNull();
    expect(stealF9.bindings.toggle_dev_inspector).toEqual(['F9']);

    // Unbinding rebindable action succeeds; unbinding locked system action is rejected.
    const unbound = unbindActionKey(initial, 'horn');
    expect(unbound.accepted).toBe(true);
    expect(unbound.bindings.horn).toEqual([]);

    const lockedUnbind = unbindActionKey(initial, 'toggle_pause');
    expect(lockedUnbind.accepted).toBe(false);
    expect(lockedUnbind.bindings.toggle_pause).toEqual(['Escape']);
  });

  it('persists, reloads, resets, and falls back gracefully on corrupt storage', () => {
    window.localStorage.clear();
    const eventSpy = vi.fn();
    window.addEventListener('dr-keybindings-changed', eventSpy);

    const defaults = createDefaultKeyBindings();
    const rebound = applyKeyRebind(defaults, 'horn', 'KeyM', { slot: 0 }).bindings;
    saveKeyBindings(rebound);
    expect(eventSpy).toHaveBeenCalledTimes(1);

    const loaded = loadKeyBindings();
    expect(loaded.horn[0]).toBe('KeyM');
    expect(loaded.toggle_pause).toEqual(['Escape']);

    const reset = resetKeyBindings();
    expect(reset.horn).toEqual(['KeyH']);
    expect(loadKeyBindings().horn).toEqual(['KeyH']);

    window.localStorage.setItem(KEYBINDINGS_STORAGE_KEY, '{invalid-json');
    expect(loadKeyBindings().throttle).toEqual(['KeyW', 'ArrowUp']);

    window.localStorage.setItem(KEYBINDINGS_STORAGE_KEY, JSON.stringify({ schemaVersion: 99, bindings: { horn: ['KeyJ'] } }));
    expect(loadKeyBindings().horn).toEqual(['KeyH']);

    window.removeEventListener('dr-keybindings-changed', eventSpy);
  });
});

describe('InputActionRegistry — key code label formatting', () => {
  const formatCases: Array<[string, string]> = [
    ['KeyW', 'W'],
    ['KeyH', 'H'],
    ['Digit4', '4'],
    ['Numpad8', 'Num 8'],
    ['Space', 'Space'],
    ['ArrowUp', 'Up'],
    ['ArrowDown', 'Down'],
    ['ArrowLeft', 'Left'],
    ['ArrowRight', 'Right'],
    ['Period', '.'],
    ['Comma', ','],
    ['ShiftLeft', 'L-Shift'],
    ['Escape', 'Esc'],
    ['F9', 'F9'],
  ];

  it.each(formatCases)('formats %s -> %s', (code, expected) => {
    expect(formatKeyCode(code)).toBe(expected);
  });

  it('formats primary key labels including Shift+H for toggle_hud and Unbound for cleared actions', () => {
    const bindings = createDefaultKeyBindings();
    expect(formatActionPrimaryKey(bindings, 'throttle')).toBe('W');
    expect(formatActionPrimaryKey(bindings, 'toggle_hud')).toBe('Shift+H');
    bindings.horn = [];
    expect(formatActionPrimaryKey(bindings, 'horn')).toBe('Unbound');
  });
});

describe('InputActionRegistry — full 152-vehicle fleet capability gating matrix', () => {
  const fleetCases = VEHICLES_CATALOG.map((spec) => [spec.id, spec] as const);

  it.each(fleetCases)('%s: gates toggle_doors strictly to stopped buses only', (_id, spec) => {
    const stoppedCap = getActionCapability('toggle_doors', spec, 0);
    const movingCap = getActionCapability('toggle_doors', spec, 18);
    expect(stoppedCap.available).toBe(spec.category === 'bus');
    expect(movingCap.available).toBe(false);
    if (!movingCap.available) {
      expect(movingCap.reason && movingCap.reason.length > 0).toBe(true);
    }
  });

  it.each(fleetCases)('%s: gates toggle_awd strictly by drivetrain (disabled on 4x2, enabled otherwise)', (_id, spec) => {
    const awdCap = getActionCapability('toggle_awd', spec, 10);
    expect(awdCap.available).toBe(spec.drivetrain !== '4x2');
    if (!awdCap.available) {
      expect(awdCap.reason).toContain('4x2');
    }
  });
});

beforeEach(() => {
  window.localStorage.clear();
});
