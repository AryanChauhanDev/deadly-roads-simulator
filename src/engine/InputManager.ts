import type { AccessibilitySettings, CameraMode } from '../schemas/index.ts';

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

const KEY_TO_ACTION: Readonly<Record<string, DiscreteInputAction>> = {
  Space: 'toggle_handbrake',
  KeyL: 'toggle_low_range',
  KeyX: 'toggle_diff_lock',
  KeyU: 'toggle_awd',
  KeyB: 'toggle_retarder',
  Comma: 'gear_down',
  Period: 'gear_up',
  KeyF: 'toggle_headlights',
  KeyZ: 'toggle_hazards',
  KeyQ: 'signal_left',
  KeyE: 'signal_right',
  KeyV: 'toggle_wipers',
  KeyG: 'toggle_doors',
  KeyC: 'cycle_camera',
  KeyT: 'toggle_drive_hand',
  KeyR: 'open_recovery',
  Escape: 'toggle_pause',
  F9: 'toggle_dev_inspector',
};

export class InputManager {
  private readonly pressedCodes = new Set<string>();
  private readonly pendingActions: DiscreteInputAction[] = [];
  private touchState: TouchInputState = { throttle: 0, brake: 0, steer: 0, horn: false };
  private tiltSteer = 0;
  private tiltListening = false;
  private prevGamepadButtons: boolean[] = [];

  private readonly onKeyDownBound: (ev: KeyboardEvent) => void;
  private readonly onKeyUpBound: (ev: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onDeviceOrientationBound: (ev: DeviceOrientationEvent) => void;

  constructor() {
    this.onKeyDownBound = (ev) => {
      if (ev.repeat || document.querySelector('.dr-menu-overlay')) return;
      this.pressedCodes.add(ev.code);
      const action = KEY_TO_ACTION[ev.code];
      if (action) {
        if (ev.code === 'Space' || ev.code.startsWith('Arrow')) {
          ev.preventDefault();
        }
        this.pendingActions.push(action);
      }
    };

    this.onKeyUpBound = (ev) => {
      this.pressedCodes.delete(ev.code);
    };

    this.onBlurBound = () => {
      this.pressedCodes.clear();
    };

    this.onDeviceOrientationBound = (ev) => {
      const gamma = typeof ev.gamma === 'number' ? ev.gamma : 0;
      const beta = typeof ev.beta === 'number' ? ev.beta : 0;
      const isLandscape =
        typeof window !== 'undefined' && window.innerWidth > window.innerHeight;
      const rawAngle = isLandscape ? beta : gamma;
      this.tiltSteer = Math.max(-1, Math.min(1, rawAngle / 28));
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDownBound);
      window.addEventListener('keyup', this.onKeyUpBound);
      window.addEventListener('blur', this.onBlurBound);
    }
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

  public poll(settings: AccessibilitySettings): VehicleInputSnapshot {
    let throttle = 0;
    let brake = 0;
    let steer = 0;
    let horn = this.pressedCodes.has('KeyH') || this.touchState.horn;

    if (this.pressedCodes.has('KeyW') || this.pressedCodes.has('ArrowUp')) throttle = 1;
    if (this.pressedCodes.has('KeyS') || this.pressedCodes.has('ArrowDown')) brake = 1;
    if (this.pressedCodes.has('KeyA') || this.pressedCodes.has('ArrowLeft')) steer -= 1;
    if (this.pressedCodes.has('KeyD') || this.pressedCodes.has('ArrowRight')) steer += 1;

    throttle = Math.max(throttle, Math.max(0, Math.min(1, this.touchState.throttle)));
    brake = Math.max(brake, Math.max(0, Math.min(1, this.touchState.brake)));
    if (Math.abs(this.touchState.steer) > Math.abs(steer)) {
      steer = Math.max(-1, Math.min(1, this.touchState.steer));
    }

    if (settings.tiltSteeringEnabled && Math.abs(this.tiltSteer) > Math.abs(steer)) {
      steer = this.tiltSteer;
    }

    // Gamepad API polling
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      const pad = pads?.[0];
      if (pad && pad.connected) {
        const axisSteer = pad.axes[0] ?? 0;
        const rt = pad.buttons[7]?.value ?? 0;
        const lt = pad.buttons[6]?.value ?? 0;
        if (Math.abs(axisSteer) > Math.abs(steer)) steer = axisSteer;
        throttle = Math.max(throttle, rt);
        brake = Math.max(brake, lt);
        if (pad.buttons[0]?.pressed) horn = true;

        const padEdge = (idx: number, action: DiscreteInputAction) => {
          const cur = Boolean(pad.buttons[idx]?.pressed);
          const prev = Boolean(this.prevGamepadButtons[idx]);
          if (cur && !prev) this.pendingActions.push(action);
          this.prevGamepadButtons[idx] = cur;
        };
        padEdge(1, 'toggle_handbrake');
        padEdge(3, 'cycle_camera');
        padEdge(4, 'gear_down');
        padEdge(5, 'gear_up');
      }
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

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDownBound);
      window.removeEventListener('keyup', this.onKeyUpBound);
      window.removeEventListener('blur', this.onBlurBound);
    }
    this.disableTiltSteering();
    this.pressedCodes.clear();
    this.pendingActions.length = 0;
  }
}
