import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyKeyRebind,
  createDefaultKeyBindings,
  saveKeyBindings,
} from '../../src/engine/InputActionRegistry.ts';
import { InputManager, type DiscreteInputAction } from '../../src/engine/InputManager.ts';
import { DEFAULT_ACCESSIBILITY_SETTINGS, type AccessibilitySettings } from '../../src/schemas/index.ts';

function dispatchKey(type: 'keydown' | 'keyup', code: string, options: KeyboardEventInit = {}, target: EventTarget = window): void {
  const ev = new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...options });
  target.dispatchEvent(ev);
}

function makeMockGamepad(overrides: Partial<{
  connected: boolean;
  axes: number[];
  buttons: Array<{ pressed: boolean; value: number }>;
}> = {}): Gamepad {
  const buttons = Array.from({ length: 16 }, (_, i) => overrides.buttons?.[i] ?? { pressed: false, value: 0 });
  return {
    id: 'Mock Controller',
    index: 0,
    connected: overrides.connected ?? true,
    mapping: 'standard',
    axes: overrides.axes ?? [0, 0, 0, 0],
    buttons: buttons as unknown as readonly GamepadButton[],
    hapticActuators: [],
    timestamp: performance.now(),
    vibrationActuator: null,
  } as unknown as Gamepad;
}

describe('InputManager — context isolation, focus safety, remapping & arbitration', () => {
  let im: InputManager;
  const originalGetGamepads = navigator.getGamepads;

  beforeEach(() => {
    window.localStorage.clear();
    im = new InputManager();
  });

  afterEach(() => {
    im.dispose();
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: originalGetGamepads,
    });
  });

  it('blocks driving keys and discrete actions while in menu or modal context and clears held state on exit', () => {
    dispatchKey('keydown', 'KeyW');
    im.setTouchInput({ throttle: 0.9, steer: -0.6, horn: true });
    let snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.throttle).toBe(1);
    expect(snap.steer).toBeLessThan(-0.4);
    expect(snap.horn).toBe(true);

    // Entering menu immediately wipes held keyboard + touch inputs.
    im.setInputContext('menu');
    expect(im.getInputContext()).toBe('menu');
    dispatchKey('keydown', 'KeyW');
    dispatchKey('keydown', 'Space');
    dispatchKey('keydown', 'KeyF');
    snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.throttle).toBe(0);
    expect(snap.brake).toBe(0);
    expect(snap.steer).toBe(0);
    expect(snap.horn).toBe(false);
    expect(snap.actions).toEqual([]);

    // Returning to driving must NOT resume stale held keys or queued toggles.
    im.setInputContext('driving');
    snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.throttle).toBe(0);
    expect(snap.steer).toBe(0);
    expect(snap.horn).toBe(false);
    expect(snap.actions).toEqual([]);

    // Modal context similarly isolates driving.
    im.setInputContext('modal');
    dispatchKey('keydown', 'KeyD');
    dispatchKey('keydown', 'Period');
    snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.steer).toBe(0);
    expect(snap.actions).toEqual([]);
  });

  it('ignores keyboard driving events originating from input, textarea, select, and contentEditable elements', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    document.body.append(input, textarea, select, editable);

    for (const el of [input, textarea, select, editable]) {
      dispatchKey('keydown', 'KeyW', {}, el);
      dispatchKey('keydown', 'Space', {}, el);
      dispatchKey('keydown', 'KeyF', {}, el);
    }

    const snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.throttle).toBe(0);
    expect(snap.actions).toEqual([]);

    input.remove();
    textarea.remove();
    select.remove();
    editable.remove();
  });

  it('clears BOTH keyboard and touch inputs on window blur and document visibilitychange (hidden)', () => {
    dispatchKey('keydown', 'KeyW');
    im.setTouchInput({ throttle: 0.85, brake: 0, steer: 0.75, horn: true });
    im.triggerAction('toggle_headlights');

    window.dispatchEvent(new Event('blur'));
    let snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap).toEqual({ throttle: 0, brake: 0, steer: 0, horn: false, actions: [] });

    dispatchKey('keydown', 'KeyS');
    im.setTouchInput({ throttle: 1, steer: -0.9 });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));

    snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap).toEqual({ throttle: 0, brake: 0, steer: 0, horn: false, actions: [] });

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });

  const discreteKeyCases: Array<[string, DiscreteInputAction]> = [
    ['Space', 'toggle_handbrake'],
    ['KeyB', 'toggle_retarder'],
    ['Period', 'gear_up'],
    ['Comma', 'gear_down'],
    ['KeyL', 'toggle_low_range'],
    ['KeyX', 'toggle_diff_lock'],
    ['KeyU', 'toggle_awd'],
    ['KeyF', 'toggle_headlights'],
    ['KeyV', 'toggle_wipers'],
    ['KeyQ', 'signal_left'],
    ['KeyE', 'signal_right'],
    ['KeyZ', 'toggle_hazards'],
    ['KeyG', 'toggle_doors'],
    ['KeyT', 'toggle_drive_hand'],
    ['KeyC', 'cycle_camera'],
    ['Escape', 'toggle_pause'],
    ['F9', 'toggle_dev_inspector'],
  ];

  it.each(discreteKeyCases)('dispatches discrete action %s -> %s once and suppresses key repeats', (code, action) => {
    dispatchKey('keydown', code, { repeat: false });
    dispatchKey('keydown', code, { repeat: true });
    dispatchKey('keydown', code, { repeat: true });
    const snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.actions).toEqual([action]);
    dispatchKey('keyup', code);
  });

  it('arbitrates simultaneous throttle + brake deterministically based on brakePriority', () => {
    // Default brakePriority = true: brake wins over throttle.
    im.setTouchInput({ throttle: 1, brake: 0.8 });
    let snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.brake).toBe(0.8);
    expect(snap.throttle).toBe(0);

    // Tiny sub-threshold brake noise (<= 0.05) does NOT cut throttle.
    im.setTouchInput({ throttle: 0.9, brake: 0.04 });
    snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.throttle).toBe(0.9);
    expect(snap.brake).toBe(0.04);

    // With brakePriority disabled, simultaneous brake + throttle both pass through.
    im.setBrakePriority(false);
    im.setTouchInput({ throttle: 0.95, brake: 0.7 });
    snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.throttle).toBe(0.95);
    expect(snap.brake).toBe(0.7);
  });

  it('picks up live remapped bindings via dr-keybindings-changed immediately', () => {
    const base = createDefaultKeyBindings();
    let updated = applyKeyRebind(base, 'throttle', 'KeyI', { slot: 0 }).bindings;
    updated = applyKeyRebind(updated, 'toggle_headlights', 'KeyO', { slot: 0 }).bindings;
    updated = applyKeyRebind(updated, 'horn', 'KeyN', { slot: 0 }).bindings;
    saveKeyBindings(updated);

    // Old primary throttle (KeyW) no longer fires; new KeyI + secondary ArrowUp work.
    dispatchKey('keydown', 'KeyW');
    expect(im.poll(DEFAULT_ACCESSIBILITY_SETTINGS).throttle).toBe(0);
    dispatchKey('keyup', 'KeyW');

    dispatchKey('keydown', 'KeyI');
    dispatchKey('keydown', 'KeyO');
    dispatchKey('keydown', 'KeyN');
    const snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.throttle).toBe(1);
    expect(snap.horn).toBe(true);
    expect(snap.actions).toContain('toggle_headlights');
  });

  it('polls multi-slot gamepads, triggers all mapped edge buttons, and resets edge latch on disconnect', () => {
    const padButtons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    padButtons[0] = { pressed: true, value: 1 };  // horn
    padButtons[1] = { pressed: true, value: 1 };  // handbrake
    padButtons[3] = { pressed: true, value: 1 };  // camera
    padButtons[4] = { pressed: true, value: 1 };  // gear_down
    padButtons[5] = { pressed: true, value: 1 };  // gear_up
    padButtons[7] = { pressed: true, value: 0.75 }; // RT throttle
    padButtons[9] = { pressed: true, value: 1 };  // pause
    padButtons[12] = { pressed: true, value: 1 }; // headlights
    padButtons[13] = { pressed: true, value: 1 }; // wipers
    padButtons[14] = { pressed: true, value: 1 }; // signal_left
    padButtons[15] = { pressed: true, value: 1 }; // signal_right

    const pad = makeMockGamepad({ axes: [-0.65, 0, 0, 0], buttons: padButtons });
    let pads: Array<Gamepad | null> = [null, null, pad, null];
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => pads,
    });

    const first = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(first.throttle).toBeCloseTo(0.75, 4);
    expect(first.steer).toBeLessThan(-0.4);
    expect(first.horn).toBe(true);
    expect(first.actions).toEqual(
      expect.arrayContaining([
        'toggle_handbrake', 'cycle_camera', 'gear_down', 'gear_up',
        'toggle_pause', 'toggle_headlights', 'toggle_wipers',
        'signal_left', 'signal_right',
      ]),
    );

    // Holding same buttons on next poll does NOT re-trigger edge actions.
    const second = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(second.actions).toEqual([]);

    // Disconnect clears latch; reconnecting allows clean edge trigger again.
    pads = [null, null, null, null];
    expect(im.poll(DEFAULT_ACCESSIBILITY_SETTINGS).throttle).toBe(0);

    pads = [null, pad, null, null];
    const reconnected = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(reconnected.actions).toContain('cycle_camera');
  });

  it('ignores OS/browser modifier chords (Cmd/Ctrl/Alt) and Shift+H HUD toggle without blaring horn or sticking keys', () => {
    dispatchKey('keydown', 'KeyW', { metaKey: true });
    dispatchKey('keydown', 'KeyC', { ctrlKey: true });
    dispatchKey('keydown', 'KeyS', { altKey: true });
    dispatchKey('keydown', 'KeyH', { shiftKey: true });

    const snap = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(snap.throttle).toBe(0);
    expect(snap.brake).toBe(0);
    expect(snap.horn).toBe(false);
    expect(snap.actions).toEqual([]);

    // Holding KeyW then releasing MetaLeft clears any macOS-suppressed held key cleanly.
    dispatchKey('keydown', 'KeyW');
    expect(im.poll(DEFAULT_ACCESSIBILITY_SETTINGS).throttle).toBe(1);
    dispatchKey('keyup', 'MetaLeft');
    expect(im.poll(DEFAULT_ACCESSIBILITY_SETTINGS).throttle).toBe(0);
  });

  it('polls gamepad Start/B/A/D-pad in menu/modal context without trapping player or double-firing Start', () => {
    const buttonsHeldStart = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    buttonsHeldStart[9] = { pressed: true, value: 1 }; // Start pressed while driving
    let pads: Array<Gamepad | null> = [makeMockGamepad({ buttons: buttonsHeldStart })];
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => pads,
    });

    // Driving press of Start pauses the game.
    expect(im.poll(DEFAULT_ACCESSIBILITY_SETTINGS).actions).toContain('toggle_pause');

    // Entering menu context latches Start as already held so it does NOT immediately resume.
    im.setInputContext('menu');
    expect(im.pollMenuGamepad()).toEqual([]);

    // Release Start, then press D-pad down + A confirm + B back + Start resume.
    const idleBtns = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    pads = [makeMockGamepad({ buttons: idleBtns })];
    expect(im.pollMenuGamepad()).toEqual([]);

    const navBtns = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    navBtns[13] = { pressed: true, value: 1 }; // D-pad down
    navBtns[0] = { pressed: true, value: 1 }; // A confirm
    navBtns[1] = { pressed: true, value: 1 }; // B back
    navBtns[9] = { pressed: true, value: 1 }; // Start resume
    pads = [makeMockGamepad({ buttons: navBtns })];
    expect(im.pollMenuGamepad()).toEqual(expect.arrayContaining(['down', 'confirm', 'back', 'resume']));
    // Driving outputs stay strictly zero while in menu context.
    expect(im.poll(DEFAULT_ACCESSIBILITY_SETTINGS)).toEqual({
      throttle: 0, brake: 0, steer: 0, horn: false, actions: [],
    });
  });

  const deadzoneMatrix: Array<[number, number, number]> = [];
  for (const dz of [0.0, 0.08, 0.15, 0.25]) {
    for (const sens of [0.5, 1.0, 1.5, 2.0]) {
      for (const raw of [-1.0, -0.5, -0.1, 0.0, 0.1, 0.5, 1.0]) {
        deadzoneMatrix.push([dz, sens, raw]);
      }
    }
  }

  it.each(deadzoneMatrix)('deadzone=%.2f sens=%.1f raw=%.2f produces finite symmetric clamped steer', (dz, sens, raw) => {
    const settings: AccessibilitySettings = {
      ...DEFAULT_ACCESSIBILITY_SETTINGS,
      steeringDeadzone: dz,
      steeringSensitivity: sens,
    };
    im.setTouchInput({ steer: raw });
    const out = im.poll(settings).steer;
    expect(Number.isFinite(out)).toBe(true);
    expect(Math.abs(out)).toBeLessThanOrEqual(1);
    if (Math.abs(raw) <= dz) {
      expect(out).toBe(0);
    } else {
      expect(Math.sign(out)).toBe(Math.sign(raw));
    }
  });
});
