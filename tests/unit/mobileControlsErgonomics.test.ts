import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TouchInputState } from '../../src/engine/InputManager.ts';
import { VEHICLES_CATALOG } from '../../src/game/GameController.ts';
import {
  beginWheelDrag,
  loadTouchLayout,
  MobileTouchControls,
  saveTouchLayout,
  TOUCH_LAYOUT_KEY,
  updateWheelDrag,
  type MobileTouchControlsProps,
} from '../../src/ui/MobileTouchControls.tsx';
import type { VehicleSpec } from '../../src/schemas/index.ts';

const TRUCK_6X4 = VEHICLES_CATALOG.find((v) => v.id === 'garuda-k650')!;
const BUS_HERO = VEHICLES_CATALOG.find((v) => v.id === 'himachal-sherpa-420')!;
const TRUCK_4X2: VehicleSpec = { ...TRUCK_6X4, id: 'test-4x2', drivetrain: '4x2' };

function makePointerEvent(
  type: string,
  init: { pointerId: number; clientX?: number; clientY?: number },
): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true }) as Event & {
    pointerId: number;
    clientX: number;
    clientY: number;
  };
  Object.defineProperty(ev, 'pointerId', { value: init.pointerId });
  Object.defineProperty(ev, 'clientX', { value: init.clientX ?? 0 });
  Object.defineProperty(ev, 'clientY', { value: init.clientY ?? 0 });
  return ev;
}

describe('MobileTouchControls — pure circular steering wheel drag math', () => {
  const rect = { left: 100, top: 200, width: 140, height: 140 };
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  const r = 55;

  it('tracks smooth clockwise & counter-clockwise rotation across +/-180 deg seam without snapping', () => {
    // Start near left-bottom (~+155 deg) and sweep clockwise across +/-180 deg to -155 deg.
    const startAngle = (155 * Math.PI) / 180;
    let { tracker, steer } = beginWheelDrag(cx + Math.cos(startAngle) * r, cy + Math.sin(startAngle) * r, rect);
    let prevSteer = steer;

    for (let deg = 160; deg <= 210; deg += 5) {
      const wrappedRad = ((deg > 180 ? deg - 360 : deg) * Math.PI) / 180;
      const res = updateWheelDrag(tracker, cx + Math.cos(wrappedRad) * r, cy + Math.sin(wrappedRad) * r, rect);
      // Every +5 deg step should increase steer smoothly with no wild sign jump.
      expect(res.steer - prevSteer).toBeGreaterThanOrEqual(-0.001);
      expect(res.steer - prevSteer).toBeLessThan(0.12);
      expect(Math.abs(res.steer)).toBeLessThanOrEqual(1);
      tracker = res.tracker;
      prevSteer = res.steer;
    }

    // Reverse sweep counter-clockwise back across the -180/+180 seam.
    for (let deg = 205; deg >= 150; deg -= 5) {
      const wrappedRad = ((deg > 180 ? deg - 360 : deg) * Math.PI) / 180;
      const res = updateWheelDrag(tracker, cx + Math.cos(wrappedRad) * r, cy + Math.sin(wrappedRad) * r, rect);
      expect(res.steer - prevSteer).toBeLessThanOrEqual(0.001);
      expect(prevSteer - res.steer).toBeLessThan(0.12);
      tracker = res.tracker;
      prevSteer = res.steer;
    }
  });

  const quadrantAnglesDeg = [-170, -135, -90, -45, 0, 45, 90, 135, 170];
  it.each(quadrantAnglesDeg)('handles drag initiation cleanly at angle %d deg', (deg) => {
    const rad = (deg * Math.PI) / 180;
    const { tracker, steer } = beginWheelDrag(cx + Math.cos(rad) * r, cy + Math.sin(rad) * r, rect);
    expect(tracker.active).toBe(true);
    expect(Number.isFinite(steer)).toBe(true);
    expect(Math.abs(steer)).toBeLessThanOrEqual(1);

    // Sweeping +30 deg clockwise increases steer (or clamps at +1).
    const nextRad = ((deg + 30) * Math.PI) / 180;
    const moved = updateWheelDrag(tracker, cx + Math.cos(nextRad) * r, cy + Math.sin(nextRad) * r, rect);
    expect(moved.steer).toBeGreaterThanOrEqual(steer - 0.001);
    expect(Math.abs(moved.steer)).toBeLessThanOrEqual(1);
  });

  it('starts neutral on rim grab (no 3/9-o-clock cliff jerk) and handles hub crossing without +/-180 deg snap', () => {
    // Grabbing 3 o'clock or 9 o'clock starts neutral (steer === 0) until rotated.
    const rightGrab = beginWheelDrag(cx + r, cy, rect);
    expect(rightGrab.steer).toBe(0);
    const leftGrab = beginWheelDrag(cx - r, cy, rect);
    expect(leftGrab.steer).toBe(0);

    // Sweeping from 3 o'clock clockwise 30 deg turns right smoothly from 0.
    const rad30 = (30 * Math.PI) / 180;
    const turned = updateWheelDrag(rightGrab.tracker, cx + Math.cos(rad30) * r, cy + Math.sin(rad30) * r, rect);
    expect(turned.steer).toBeGreaterThan(0.18);
    expect(turned.steer).toBeLessThan(0.28);

    // Crossing through hub center and exiting on the opposite side must NOT snap +/-180 deg!
    const inHub = updateWheelDrag(turned.tracker, cx + 2, cy, rect);
    expect(inHub.tracker.wasInHub).toBe(true);
    const leftExit = updateWheelDrag(inHub.tracker, cx - r, cy, rect);
    expect(Math.abs(leftExit.steer - inHub.steer)).toBeLessThan(0.05);

    const start = beginWheelDrag(cx, cy, rect);
    expect(start.steer).toBeCloseTo(0, 5);
    const rightHub = updateWheelDrag(start.tracker, cx + 10, cy + 2, rect);
    expect(rightHub.steer).toBeGreaterThan(0);
    expect(rightHub.steer).toBeLessThan(0.5);
    const leftHub = updateWheelDrag(rightHub.tracker, cx - 10, cy - 2, rect);
    expect(leftHub.steer).toBeLessThan(0);
    expect(leftHub.steer).toBeGreaterThan(-0.5);
  });
});

describe('MobileTouchControls — multi-pointer isolation, drawer, gating & persistence', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  function renderTouch(overrides: Partial<MobileTouchControlsProps> = {}) {
    const latestInput: TouchInputState = { throttle: 0, brake: 0, steer: 0, horn: false };
    const onTouchInput = vi.fn((next: TouchInputState) => {
      Object.assign(latestInput, next);
    });
    const callbacks = {
      onTouchInput,
      onToggleHandbrake: vi.fn(),
      onToggleHeadlights: vi.fn(),
      onToggleWipers: vi.fn(),
      onSignalLeft: vi.fn(),
      onSignalRight: vi.fn(),
      onToggleHazards: vi.fn(),
      onToggleLowRange: vi.fn(),
      onToggleDiffLock: vi.fn(),
      onToggleAwd: vi.fn(),
      onToggleRetarder: vi.fn(),
      onToggleDoors: vi.fn(),
      onGearUp: vi.fn(),
      onGearDown: vi.fn(),
      onCycleCamera: vi.fn(),
      onOpenMenu: vi.fn(),
      onRecenterTilt: vi.fn(),
    };

    const props: MobileTouchControlsProps = {
      forceShow: true,
      speedKmh: 28,
      rpm: 1650,
      redlineRpm: 2500,
      gear: 3,
      handbrakeActive: false,
      headlightsActive: false,
      wipersActive: false,
      turnSignal: 'none',
      hazardLights: false,
      lowRange: false,
      diffLock: false,
      awdEngaged: false,
      retarderActive: false,
      doorsOpen: false,
      vehicleSpec: TRUCK_6X4,
      cameraMode: 'chase',
      ...callbacks,
      ...overrides,
    };

    act(() => {
      root.render(React.createElement(MobileTouchControls, props));
    });

    return { latestInput, callbacks };
  }

  it('supports simultaneous wheel + GAS + HORN multi-pointer holds without cross-clearing on release or cancel', () => {
    const { latestInput, callbacks } = renderTouch();
    const wheel = container.querySelector('[data-testid="touch-steer-analog"]') as HTMLElement;
    const gas = container.querySelector('[data-testid="touch-throttle"]') as HTMLElement;
    const horn = container.querySelector('[data-testid="touch-horn-btn"]') as HTMLElement;
    const gearUp = container.querySelector('[data-testid="touch-gear-up"]') as HTMLElement;
    expect(wheel && gas && horn && gearUp).toBeTruthy();

    vi.spyOn(wheel, 'getBoundingClientRect').mockReturnValue({
      left: 20, top: 200, width: 140, height: 140, right: 160, bottom: 340, x: 20, y: 200, toJSON: () => ({}),
    });

    // Pointer 1 grabs top of wheel and turns clockwise right.
    act(() => {
      wheel.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 1, clientX: 90, clientY: 215 }));
      wheel.dispatchEvent(makePointerEvent('pointermove', { pointerId: 1, clientX: 145, clientY: 270 }));
    });
    expect(latestInput.steer).toBeGreaterThan(0.4);

    // Pointer 2 holds GAS while steering stays right.
    act(() => {
      gas.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 2, clientX: 780, clientY: 310 }));
    });
    expect(latestInput.throttle).toBe(1);
    expect(latestInput.steer).toBeGreaterThan(0.4);

    // Pointer 3 holds HORN and taps Gear Up while GAS + Steer remain active!
    act(() => {
      horn.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 3, clientX: 185, clientY: 320 }));
      gearUp.click();
    });
    expect(latestInput.horn).toBe(true);
    expect(latestInput.throttle).toBe(1);
    expect(latestInput.steer).toBeGreaterThan(0.4);
    expect(callbacks.onGearUp).toHaveBeenCalledTimes(1);

    // Releasing steering wheel (Pointer 1) clears ONLY steer; GAS and HORN stay active!
    act(() => {
      wheel.dispatchEvent(makePointerEvent('pointerup', { pointerId: 1, clientX: 145, clientY: 270 }));
    });
    expect(latestInput.steer).toBe(0);
    expect(latestInput.throttle).toBe(1);
    expect(latestInput.horn).toBe(true);

    // pointercancel on HORN (Pointer 3) clears ONLY horn; GAS stays held!
    act(() => {
      horn.dispatchEvent(makePointerEvent('pointercancel', { pointerId: 3 }));
    });
    expect(latestInput.horn).toBe(false);
    expect(latestInput.throttle).toBe(1);

    // lostpointercapture on GAS (Pointer 2) releases throttle cleanly.
    act(() => {
      gas.dispatchEvent(makePointerEvent('lostpointercapture', { pointerId: 2 }));
    });
    expect(latestInput.throttle).toBe(0);
  });

  it('clears all held mobile inputs immediately on window blur and visibilitychange', () => {
    const { latestInput } = renderTouch();
    const gas = container.querySelector('[data-testid="touch-throttle"]') as HTMLElement;
    const brake = container.querySelector('[data-testid="touch-brake"]') as HTMLElement;

    act(() => {
      gas.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 10 }));
    });
    expect(latestInput.throttle).toBe(1);

    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(latestInput).toEqual({ throttle: 0, brake: 0, steer: 0, horn: false });

    act(() => {
      brake.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 11 }));
    });
    expect(latestInput.brake).toBe(1);

    act(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(latestInput).toEqual({ throttle: 0, brake: 0, steer: 0, horn: false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });

  it('opens VEH drawer and toggles lights/signals/4L without dropping held GAS, and exposes CAM + MENU', () => {
    const { latestInput, callbacks } = renderTouch({ vehicleSpec: BUS_HERO, speedKmh: 0 });
    const gas = container.querySelector('[data-testid="touch-throttle"]') as HTMLElement;
    const vehBtn = container.querySelector('[data-testid="touch-vehicle-drawer-btn"]') as HTMLElement;
    const camBtn = container.querySelector('[data-testid="touch-camera-btn"]') as HTMLElement;
    const menuBtn = container.querySelector('[data-testid="touch-menu-btn"]') as HTMLElement;
    expect(camBtn && menuBtn && vehBtn).toBeTruthy();

    act(() => {
      gas.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 21 }));
      vehBtn.click();
    });
    expect(latestInput.throttle).toBe(1);

    const drawer = container.querySelector('[data-testid="touch-vehicle-drawer"]') as HTMLElement;
    expect(drawer).toBeTruthy();
    // Bus has DOORS button inside drawer.
    const doorsBtn = container.querySelector('[data-testid="touch-doors-btn"]') as HTMLButtonElement;
    expect(doorsBtn).toBeTruthy();
    expect(doorsBtn.disabled).toBe(false);

    act(() => {
      (container.querySelector('[data-testid="touch-lights-btn"]') as HTMLElement).click();
      doorsBtn.click();
      camBtn.click();
      menuBtn.click();
    });
    expect(callbacks.onToggleHeadlights).toHaveBeenCalledTimes(1);
    expect(callbacks.onToggleDoors).toHaveBeenCalledTimes(1);
    expect(callbacks.onCycleCamera).toHaveBeenCalledTimes(1);
    expect(callbacks.onOpenMenu).toHaveBeenCalledTimes(1);
    expect(latestInput.throttle).toBe(1);
  });

  it('hides DOORS on trucks and disables AWD on 4x2 vehicles inside touch drawer', () => {
    renderTouch({ vehicleSpec: TRUCK_4X2 });
    const vehBtn = container.querySelector('[data-testid="touch-vehicle-drawer-btn"]') as HTMLElement;
    act(() => {
      vehBtn.click();
    });
    expect(container.querySelector('[data-testid="touch-doors-btn"]')).toBeNull();
    const awdBtn = container.querySelector('[data-testid="touch-awd-btn"]') as HTMLButtonElement;
    expect(awdBtn).toBeTruthy();
    expect(awdBtn.disabled).toBe(true);
  });

  it('prevents real-iOS PointerEvent + TouchEvent double handbrake toggle and stuck throttle on pointercancel', () => {
    const { latestInput, callbacks } = renderTouch({ handbrakeActive: true });
    const gas = container.querySelector('[data-testid="touch-throttle"]') as HTMLElement;
    const gearUp = container.querySelector('[data-testid="touch-gear-up"]') as HTMLElement;

    // Simulate iOS Safari firing BOTH pointerdown and touchstart for the same GAS press while PARK is ON.
    act(() => {
      gas.dispatchEvent(makePointerEvent('pointerdown', { pointerId: 50, clientX: 780, clientY: 310 }));
      const touchEv = new Event('touchstart', { bubbles: true, cancelable: true }) as Event & {
        changedTouches: Array<{ identifier: number; clientX: number; clientY: number }>;
      };
      Object.defineProperty(touchEv, 'changedTouches', {
        value: [{ identifier: 0, clientX: 780, clientY: 310 }],
      });
      gas.dispatchEvent(touchEv);
    });

    // Handbrake MUST be toggled OFF exactly ONCE (never toggled OFF then immediately BACK ON!).
    expect(callbacks.onToggleHandbrake).toHaveBeenCalledTimes(1);
    expect(latestInput.throttle).toBe(1);

    // pointercancel MUST completely release throttle (no orphaned t:0 touch owner stuck!).
    act(() => {
      gas.dispatchEvent(makePointerEvent('pointercancel', { pointerId: 50 }));
    });
    expect(latestInput.throttle).toBe(0);

    // Touch tap on G+ fires immediately on pointerType='touch' pointerdown and deduplicates trailing click.
    act(() => {
      const touchPtr = makePointerEvent('pointerdown', { pointerId: 51 });
      Object.defineProperty(touchPtr, 'pointerType', { value: 'touch' });
      gearUp.dispatchEvent(touchPtr);
      gearUp.click();
    });
    expect(callbacks.onGearUp).toHaveBeenCalledTimes(1);
  });

  it('persists touch layout modes (wheel/buttons/slider + leftHanded) cleanly', () => {
    expect(loadTouchLayout()).toEqual({ steerMode: 'wheel', leftHanded: false });

    saveTouchLayout({ steerMode: 'buttons', leftHanded: true });
    expect(loadTouchLayout()).toEqual({ steerMode: 'buttons', leftHanded: true });

    renderTouch();
    const rootEl = container.querySelector('[data-testid="mobile-touch-controls"]') as HTMLElement;
    expect(rootEl.className).toContain('is-left-handed');
    expect(container.querySelector('[data-testid="touch-steer-left"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="touch-steer-right"]')).toBeTruthy();

    window.localStorage.setItem(TOUCH_LAYOUT_KEY, 'not-valid-json');
    expect(loadTouchLayout()).toEqual({ steerMode: 'wheel', leftHanded: false });
  });
});
