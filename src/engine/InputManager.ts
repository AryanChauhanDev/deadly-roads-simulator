import type { AccessibilitySettings, CameraMode } from '../schemas/index.ts';
import {
  createDefaultKeyBindings,
  loadKeyBindings,
  type KeyBindingMap,
  type RegisteredActionId,
} from './InputActionRegistry.ts';

export type DiscreteInputAction =
  | 'toggle_handbrake'
  | 'toggle_low_range'
  | 'toggle_diff_lock'
  | 'toggle_awd'
  | 'toggle_retarder'
  | 'gear_down'
  | 'gear_up'
  | 'toggle_headlights'
  | 'toggle_hazards'
  | 'signal_left'
  | 'signal_right'
  | 'toggle_wipers'
  | 'toggle_doors'
  | 'cycle_camera'
  | 'toggle_drive_hand'
  | 'open_recovery'
  | 'toggle_pause'
  | 'toggle_dev_inspector';

export type InputContext = 'driving' | 'menu' | 'modal';

export type MenuGamepadAction = 'functions' | 'resume' | 'back' | 'confirm' | 'up' | 'down' | 'left' | 'right';

export interface TouchInputState {
  throttle: number;
  brake: number;
  steer: number;
  horn: boolean;
}

export interface VehicleInputSnapshot {
  throttle: number;
  brake: number;
  steer: number;
  horn: boolean;
  actions: DiscreteInputAction[];
}

export const CAMERA_ORDER: readonly CameraMode[] = ['chase', 'cab', 'hood', 'orbit'] as const;

const DISCRETE_ACTION_IDS: readonly DiscreteInputAction[] = [
  'toggle_handbrake',
  'toggle_low_range',
  'toggle_diff_lock',
  'toggle_awd',
  'toggle_retarder',
  'gear_down',
  'gear_up',
  'toggle_headlights',
  'toggle_hazards',
  'signal_left',
  'signal_right',
  'toggle_wipers',
  'toggle_doors',
  'cycle_camera',
  'toggle_drive_hand',
  'open_recovery',
  'toggle_pause',
  'toggle_dev_inspector',
];

const ZERO_TOUCH: TouchInputState = { throttle: 0, brake: 0, steer: 0, horn: false };

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
  if (
    target.isContentEditable ||
    target.contentEditable === 'true' ||
    target.contentEditable === 'plaintext-only'
  ) {
    return true;
  }
  const ce = target.getAttribute('contenteditable');
  return ce === '' || ce === 'true' || ce === 'plaintext-only';
}

export class InputManager {
  private readonly pressedCodes = new Set<string>();
  private readonly pendingActions: DiscreteInputAction[] = [];
  private touchState: TouchInputState = { ...ZERO_TOUCH };
  private tiltSteer = 0;
  private tiltZeroOffset = 0;
  private lastRawTiltAngle = 0;
  private tiltListening = false;
  private prevGamepadButtons: boolean[] = [];
  private hudNavigation = false;
  private readonly hudActions: MenuGamepadAction[] = [];
  private prevMenuGamepadButtons: boolean[] = [];
  private activeGamepadIndex: number | null = null;
  private inputContext: InputContext = 'driving';
  private brakePriority = true;
  private bindings: KeyBindingMap = createDefaultKeyBindings();
  private codeToDiscreteAction = new Map<string, DiscreteInputAction>();

  private readonly onKeyDownBound: (ev: KeyboardEvent) => void;
  private readonly onKeyUpBound: (ev: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onVisibilityChangeBound: () => void;
  private readonly onDeviceOrientationBound: (ev: DeviceOrientationEvent) => void;
  private readonly onKeyBindingsChangedBound: () => void;

  constructor() {
    this.setKeyBindings(loadKeyBindings());

    this.onKeyDownBound = (ev) => {
      if (isEditableTarget(ev.target)) return;
      // Never leak driving keys or queued vehicle actions while menus/modals own focus.
      if (this.inputContext !== 'driving') return;
      // Never intercept OS/browser modifier chords (Cmd/Ctrl/Alt + key) into driving controls.
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      // Shift + toggle_hud key (default Shift+H) belongs to the HUD shortcut, never air horn.
      const hudKey = this.bindings.toggle_hud?.[0] ?? 'KeyH';
      if (ev.shiftKey && ev.code === hudKey) return;
      if (ev.repeat) return;

      this.pressedCodes.add(ev.code);

      if (ev.code === 'Space' || ev.code.startsWith('Arrow')) {
        ev.preventDefault();
      }

      const action = this.codeToDiscreteAction.get(ev.code);
      if (action) {
        this.pendingActions.push(action);
      }
    };

    this.onKeyUpBound = (ev) => {
      this.pressedCodes.delete(ev.code);
      // macOS suppresses keyup events for keys released while Command is held.
      if (ev.code === 'MetaLeft' || ev.code === 'MetaRight') {
        this.pressedCodes.clear();
      }
    };

    this.onBlurBound = () => {
      this.clearAllInputs();
    };

    this.onVisibilityChangeBound = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        this.clearAllInputs();
      }
    };

    this.onDeviceOrientationBound = (ev) => {
      const gamma = typeof ev.gamma === 'number' ? ev.gamma : 0;
      const beta = typeof ev.beta === 'number' ? ev.beta : 0;
      const isLandscape =
        typeof window !== 'undefined' && window.innerWidth > window.innerHeight;
      const rawAngle = isLandscape ? beta : gamma;
      this.lastRawTiltAngle = rawAngle;
      const centered = rawAngle - this.tiltZeroOffset;
      const target = Math.max(-1, Math.min(1, centered / 28));
      // Mild low-pass filter to damp hand jitter while keeping response crisp.
      this.tiltSteer += (target - this.tiltSteer) * 0.35;
    };

    this.onKeyBindingsChangedBound = () => {
      this.setKeyBindings(loadKeyBindings());
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDownBound);
      window.addEventListener('keyup', this.onKeyUpBound);
      window.addEventListener('blur', this.onBlurBound);
      window.addEventListener('dr-keybindings-changed', this.onKeyBindingsChangedBound);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    }
  }

  public setKeyBindings(next: KeyBindingMap): void {
    this.bindings = { ...next };
    const map = new Map<string, DiscreteInputAction>();
    for (const action of DISCRETE_ACTION_IDS) {
      const codes = next[action as RegisteredActionId];
      if (!codes) continue;
      for (const code of codes) {
        if (code) map.set(code, action);
      }
    }
    this.codeToDiscreteAction = map;
  }

  public getKeyBindings(): KeyBindingMap {
    return this.bindings;
  }

  public setInputContext(context: InputContext): void {
    if (this.inputContext === context) return;
    this.inputContext = context;
    if (context !== 'driving') {
      this.clearAllInputs();
      this.latchCurrentGamepadButtons(this.prevMenuGamepadButtons);
    } else {
      this.latchCurrentGamepadButtons(this.prevGamepadButtons);
    }
  }

  public getInputContext(): InputContext {
    return this.inputContext;
  }

  public setBrakePriority(enabled: boolean): void {
    this.brakePriority = enabled;
  }

  /**
   * Immediately clear all held keyboard, touch and queued edge actions so
   * blur / visibility-loss / pause / modal open never leaves stuck throttle.
   */
  public clearAllInputs(): void {
    this.pressedCodes.clear();
    this.pendingActions.length = 0;
    this.touchState = { ...ZERO_TOUCH };
    this.prevGamepadButtons.length = 0;
    this.prevMenuGamepadButtons.length = 0;
  }

  private latchCurrentGamepadButtons(target: boolean[]): void {
    target.length = 0;
    const pad = this.findConnectedGamepad();
    if (!pad) return;
    for (let i = 0; i < pad.buttons.length; i++) {
      target[i] = Boolean(pad.buttons[i]?.pressed);
    }
  }

  public recenterTilt(): void {
    this.tiltZeroOffset = this.lastRawTiltAngle;
    this.tiltSteer = 0;
  }

  public async enableTiltSteering(): Promise<boolean> {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      return false;
    }
    const maybeIos = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof maybeIos.requestPermission === 'function') {
      try {
        const result = await maybeIos.requestPermission();
        if (result !== 'granted') return false;
      } catch {
        return false;
      }
    }
    if (!this.tiltListening) {
      window.addEventListener('deviceorientation', this.onDeviceOrientationBound, {
        passive: true,
      });
      this.tiltListening = true;
    }
    return true;
  }

  public disableTiltSteering(): void {
    if (this.tiltListening && typeof window !== 'undefined') {
      window.removeEventListener('deviceorientation', this.onDeviceOrientationBound);
      this.tiltListening = false;
    }
    this.tiltSteer = 0;
    this.tiltZeroOffset = 0;
  }

  public setTouchInput(partial: Partial<TouchInputState>): void {
    this.touchState = {
      ...this.touchState,
      ...partial,
    };
  }

  public triggerAction(action: DiscreteInputAction): void {
    this.pendingActions.push(action);
  }

  private isActionHeld(actionId: RegisteredActionId): boolean {
    const codes = this.bindings[actionId];
    if (!codes) return false;
    for (let i = 0; i < codes.length; i++) {
      if (this.pressedCodes.has(codes[i])) return true;
    }
    return false;
  }

  private findConnectedGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    const pads = navigator.getGamepads();
    if (!pads) return null;
    if (this.activeGamepadIndex !== null) {
      const current = pads[this.activeGamepadIndex];
      if (current && current.connected) return current;
      // Previously active gamepad disconnected: clear edge latch so reconnect starts clean.
      this.activeGamepadIndex = null;
      this.prevGamepadButtons.length = 0;
      this.prevMenuGamepadButtons.length = 0;
    }
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (pad && pad.connected) {
        this.activeGamepadIndex = i;
        return pad;
      }
    }
    return null;
  }

  public poll(settings: AccessibilitySettings): VehicleInputSnapshot {
    if (this.inputContext !== 'driving') {
      this.pendingActions.length = 0;
      return { throttle: 0, brake: 0, steer: 0, horn: false, actions: [] };
    }

    let throttle = 0;
    let brake = 0;
    let steer = 0;
    let horn = this.isActionHeld('horn') || this.touchState.horn;

    if (this.isActionHeld('throttle')) throttle = 1;
    if (this.isActionHeld('brake')) brake = 1;
    if (this.isActionHeld('steer_left')) steer -= 1;
    if (this.isActionHeld('steer_right')) steer += 1;

    throttle = Math.max(throttle, Math.max(0, Math.min(1, this.touchState.throttle)));
    brake = Math.max(brake, Math.max(0, Math.min(1, this.touchState.brake)));
    if (Math.abs(this.touchState.steer) > Math.abs(steer)) {
      steer = Math.max(-1, Math.min(1, this.touchState.steer));
    }

    if (settings.tiltSteeringEnabled && Math.abs(this.tiltSteer) > Math.abs(steer)) {
      steer = this.tiltSteer;
    }

    // Gamepad API polling (standard mapping across any connected slot)
    const pad = this.findConnectedGamepad();
    if (pad) {
      const axisSteer = pad.axes[0] ?? 0;
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      if (Math.abs(axisSteer) > Math.abs(steer)) steer = Math.max(-1, Math.min(1, axisSteer));
      throttle = Math.max(throttle, Math.max(0, Math.min(1, rt)));
      brake = Math.max(brake, Math.max(0, Math.min(1, lt)));
      if (pad.buttons[0]?.pressed && !this.hudNavigation) horn = true;

      const padEdge = (idx: number, action: DiscreteInputAction) => {
        const cur = Boolean(pad.buttons[idx]?.pressed);
        const prev = Boolean(this.prevGamepadButtons[idx]);
        if (cur && !prev) this.pendingActions.push(action);
        this.prevGamepadButtons[idx] = cur;
      };
      // While the functions menu is open the face button and D-pad belong to it.
      const uiEdge = (idx: number, action: MenuGamepadAction) => {
        const cur = Boolean(pad.buttons[idx]?.pressed);
        if (cur && !this.prevGamepadButtons[idx]) this.hudActions.push(action);
        this.prevGamepadButtons[idx] = cur;
      };
      uiEdge(2, 'functions');
      if (this.hudNavigation) {
        uiEdge(0, 'confirm');
        uiEdge(1, 'back');
        uiEdge(12, 'up');
        uiEdge(13, 'down');
        uiEdge(14, 'left');
        uiEdge(15, 'right');
      } else {
        padEdge(1, 'toggle_handbrake');
        padEdge(12, 'toggle_headlights');
        padEdge(13, 'toggle_wipers');
        padEdge(14, 'signal_left');
        padEdge(15, 'signal_right');
      }
      padEdge(3, 'cycle_camera');
      padEdge(4, 'gear_down');
      padEdge(5, 'gear_up');
      padEdge(9, 'toggle_pause');
    }

    // Deterministic simultaneous gas + brake conflict arbitration (§24.8):
    // Brake takes priority by default so emergency stopping always wins.
    if (this.brakePriority && brake > 0.05 && throttle > 0.05) {
      throttle = 0;
    }

    // Apply deadzone and sensitivity to steering
    const deadzone = Math.max(0, Math.min(0.35, settings.steeringDeadzone));
    if (Math.abs(steer) <= deadzone) {
      steer = 0;
    } else {
      const sign = steer < 0 ? -1 : 1;
      const norm = (Math.abs(steer) - deadzone) / (1 - deadzone);
      steer = sign * Math.min(1, norm * Math.max(0.4, Math.min(2.0, settings.steeringSensitivity)));
    }

    const actions = this.pendingActions.splice(0, this.pendingActions.length);
    return { throttle, brake, steer, horn, actions };
  }

  /**
   * Poll edge-triggered gamepad menu/modal navigation when paused or in menu.
   * Driving inputs remain strictly zeroed while non-driving contexts own focus.
   */
  public setHudNavigation(on: boolean): void {
    this.hudNavigation = on;
  }

  /** Controller presses meant for the HUD while driving. */
  public takeHudActions(): MenuGamepadAction[] {
    return this.hudActions.splice(0, this.hudActions.length);
  }

  public pollMenuGamepad(): MenuGamepadAction[] {
    if (this.inputContext === 'driving') return [];
    const pad = this.findConnectedGamepad();
    if (!pad) return [];
    const out: MenuGamepadAction[] = [];
    const edge = (idx: number, action: MenuGamepadAction) => {
      const cur = Boolean(pad.buttons[idx]?.pressed);
      const prev = Boolean(this.prevMenuGamepadButtons[idx]);
      if (cur && !prev) out.push(action);
      this.prevMenuGamepadButtons[idx] = cur;
    };
    edge(9, 'resume');
    edge(1, 'back');
    edge(0, 'confirm');
    edge(12, 'up');
    edge(13, 'down');
    edge(14, 'left');
    edge(15, 'right');
    return out;
  }

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDownBound);
      window.removeEventListener('keyup', this.onKeyUpBound);
      window.removeEventListener('blur', this.onBlurBound);
      window.removeEventListener('dr-keybindings-changed', this.onKeyBindingsChangedBound);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    }
    this.disableTiltSteering();
    this.clearAllInputs();
  }
}
