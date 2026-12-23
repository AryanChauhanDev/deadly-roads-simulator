import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { TouchInputState } from '../engine/InputManager.ts';
import type { CameraMode, TurnSignalState, VehicleSpec } from '../schemas/index.ts';
import { APP_VERSION } from '../version.ts';
import {
  createTouchLayoutPreset,
  formatSpeedValue,
  loadHudPreferences,
  loadTouchLayoutConfig,
  TOUCH_LAYOUT_CUSTOM_CHANGED_EVENT,
  TOUCH_LAYOUT_CUSTOM_STORAGE_KEY,
  type HudPreferences,
  type TouchControlGroupId,
  type TouchLayoutCustomConfig,
} from './hudPreferences.ts';
import {
  IconCamera,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconDoors,
  IconFullscreen,
  IconHazard,
  IconHeadlights,
  IconHorn,
  IconParkBrake,
  IconPause,
  IconRotateDevice,
  IconSliders,
  IconTouchWheelGraphic,
  IconWipers,
} from './Icons.tsx';

export type TouchSteerMode = 'buttons' | 'slider' | 'wheel';
export const TOUCH_LAYOUT_KEY = 'dr-touch-layout-v1';

export interface TouchLayout {
  steerMode: TouchSteerMode;
  leftHanded: boolean;
}

export function loadTouchLayout(): TouchLayout {
  if (typeof window === 'undefined') return { steerMode: 'wheel', leftHanded: false };
  try {
    const raw = window.localStorage.getItem(TOUCH_LAYOUT_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<TouchLayout>;
      return {
        steerMode:
          p.steerMode === 'buttons' || p.steerMode === 'slider' || p.steerMode === 'wheel'
            ? p.steerMode
            : 'wheel',
        leftHanded: Boolean(p.leftHanded),
      };
    }
  } catch {
    /* ignore */
  }
  return { steerMode: 'wheel', leftHanded: false };
}

export function saveTouchLayout(layout: TouchLayout): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOUCH_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('dr-touch-layout'));
}

/**
 * Pure steering wheel angle computation with +/-180 deg wrap protection (§24.8).
 * Tracks cumulative drag angle around the wheel center; near the center dead
 * zone, falls back cleanly to horizontal offset so quick thumb taps respond.
 */
const WHEEL_HUB_RATIO = 0.22;
// 160° drag lock-to-lock half-sweep feels weightier than 135° while keeping
// single-thumb phone ergonomics & existing 30° drag test bounds (0.18 < 30/160 < 0.28).
const WHEEL_MAX_TURN_RAD = (160 * Math.PI) / 180;
const WHEEL_VISUAL_LOCK_DEG = 270;
const WHEEL_SPRING_TAU_MS = 62;
const WHEEL_SPRING_MAX_MS = 280;

const STEER_MODE_OPTIONS: ReadonlyArray<{ mode: TouchSteerMode; label: string; aria: string }> = [
  { mode: 'wheel', label: 'WHEEL', aria: 'Steering wheel mode' },
  { mode: 'buttons', label: 'ARROWS', aria: 'Steering arrow buttons mode' },
  { mode: 'slider', label: 'SLIDER', aria: 'Steering slider mode' },
];

export interface WheelDragTracker {
  active: boolean;
  lastAngleRad: number;
  accumulatedRad: number;
  startX: number;
  wasInHub?: boolean;
}

export function beginWheelDrag(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { tracker: WheelDragTracker; steer: number } {
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  const radius = Math.max(12, Math.min(rect.width, rect.height) * 0.5);
  const inHub = dist < radius * WHEEL_HUB_RATIO;
  const angle = Math.atan2(dy, dx);
  // Start neutral on rim grab so placing a thumb at 9-and-3 never jerks the
  // truck toward a cliff before the player actually rotates the wheel.
  return {
    tracker: {
      active: true,
      lastAngleRad: angle,
      accumulatedRad: 0,
      startX: clientX,
      wasInHub: inHub,
    },
    steer: 0,
  };
}

export function updateWheelDrag(
  tracker: WheelDragTracker,
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { tracker: WheelDragTracker; steer: number } {
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  const radius = Math.max(12, Math.min(rect.width, rect.height) * 0.5);

  if (dist < radius * WHEEL_HUB_RATIO) {
    // Near hub center: smooth horizontal translation without angle singularity.
    const steer = Math.max(-1, Math.min(1, dx / (radius * 0.85)));
    return {
      tracker: { ...tracker, accumulatedRad: steer * WHEEL_MAX_TURN_RAD, wasInHub: true },
      steer,
    };
  }

  const angle = Math.atan2(dy, dx);
  if (tracker.wasInHub) {
    // First sample leaving the hub: re-anchor angle cleanly so crossing the
    // center of the wheel never produces a +/-180 deg discontinuity jump.
    const steer = Math.max(-1, Math.min(1, tracker.accumulatedRad / WHEEL_MAX_TURN_RAD));
    return {
      tracker: { ...tracker, lastAngleRad: angle, wasInHub: false },
      steer,
    };
  }

  let delta = angle - tracker.lastAngleRad;
  // Unwrap across +/-PI discontinuity so dragging past 180 deg never snaps.
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;

  const nextAccum = Math.max(
    -WHEEL_MAX_TURN_RAD,
    Math.min(WHEEL_MAX_TURN_RAD, tracker.accumulatedRad + delta),
  );
  return {
    tracker: { ...tracker, lastAngleRad: angle, accumulatedRad: nextAccum, wasInHub: false },
    steer: Math.max(-1, Math.min(1, nextAccum / WHEEL_MAX_TURN_RAD)),
  };
}

export interface MobileTouchControlsProps {
  forceShow?: boolean;
  speedKmh?: number;
  rpm?: number;
  redlineRpm?: number;
  gear?: number;
  handbrakeActive: boolean;
  headlightsActive: boolean;
  wipersActive?: boolean;
  turnSignal?: TurnSignalState;
  hazardLights?: boolean;
  lowRange?: boolean;
  diffLock?: boolean;
  awdEngaged?: boolean;
  retarderActive?: boolean;
  doorsOpen?: boolean;
  tiltSteeringEnabled?: boolean;
  vehicleSpec?: VehicleSpec | null;
  cameraMode: CameraMode;
  onTouchInput: (input: TouchInputState) => void;
  onToggleHandbrake: () => void;
  onToggleQuickWinch?: () => void;
  winchAvailable?: boolean;
  winchActive?: boolean;
  onToggleHeadlights: () => void;
  onToggleWipers?: () => void;
  onSignalLeft?: () => void;
  onSignalRight?: () => void;
  onToggleHazards?: () => void;
  onToggleLowRange?: () => void;
  onToggleDiffLock?: () => void;
  onToggleAwd?: () => void;
  onToggleRetarder?: () => void;
  onToggleDoors?: () => void;
  onGearUp?: () => void;
  onGearDown?: () => void;
  onCycleCamera: () => void;
  onOpenMenu?: () => void;
  onOpenRecovery?: () => void;
  onRecenterTilt?: () => void;
}

function hasSavedCustomTouchLayout(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.localStorage.getItem(TOUCH_LAYOUT_CUSTOM_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0;
  const isIpadOs =
    typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && maxTouchPoints > 1;
  const isMobileUa =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet|Silk|Kindle/i.test(ua);
  if (isMobileUa || isIpadOs) return true;

  // Desktop PCs / MacBooks / Windows touch laptops (fine mouse + hover) must NOT
  // show mobile touch controls automatically even when 'ontouchstart' exists
  // or maxTouchPoints > 0.
  if (typeof window.matchMedia === 'function') {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const noHover = window.matchMedia('(hover: none)').matches;
    if (coarse && noHover) return true;
    const fine = window.matchMedia('(pointer: fine)').matches;
    const hover = window.matchMedia('(hover: hover)').matches;
    if (fine || hover) return false;
  }
  return false;
}

function formatGearLabel(gear: number): string {
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  return String(gear);
}

type HeldKey = 'steerLeft' | 'steerRight' | 'throttle' | 'brake' | 'horn';
type HeldState = Record<HeldKey, boolean>;
const ZERO_HELD: HeldState = {
  steerLeft: false,
  steerRight: false,
  throttle: false,
  brake: false,
  horn: false,
};

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = React.memo(({
  forceShow = false,
  speedKmh = 0,
  rpm = 650,
  redlineRpm = 2500,
  gear = 1,
  handbrakeActive,
  headlightsActive,
  wipersActive = false,
  turnSignal = 'none',
  hazardLights = false,
  lowRange = false,
  diffLock = false,
  awdEngaged = false,
  retarderActive = false,
  doorsOpen = false,
  tiltSteeringEnabled = false,
  vehicleSpec = null,
  cameraMode,
  onTouchInput,
  onToggleHandbrake,
  onToggleQuickWinch,
  winchAvailable = false,
  winchActive = false,
  onToggleHeadlights,
  onToggleWipers,
  onSignalLeft,
  onSignalRight,
  onToggleHazards,
  onToggleLowRange,
  onToggleDiffLock,
  onToggleAwd,
  onToggleRetarder,
  onToggleDoors,
  onGearUp,
  onGearDown,
  onCycleCamera,
  onOpenMenu,
  onOpenRecovery,
  onRecenterTilt,
}) => {
  const [isTouchDevice, setIsTouchDevice] = useState(detectTouchDevice);
  const [active, setActive] = useState<HeldState>(ZERO_HELD);
  const [layout, setLayout] = useState<TouchLayout>(loadTouchLayout);
  const [customLayout, setCustomLayout] = useState<TouchLayoutCustomConfig | null>(() =>
    hasSavedCustomTouchLayout() ? loadTouchLayoutConfig() : null,
  );
  const [hudPrefs, setHudPrefs] = useState<HudPreferences>(loadHudPreferences);
  const [analogSteer, setAnalogSteer] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [rotateHintDismissed, setRotateHintDismissed] = useState(false);
  const [portrait, setPortrait] = useState(
    () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth,
  );

  // Mutable refs isolate active multi-pointer state from React re-renders (§24.8).
  const activeRef = useRef<HeldState>(ZERO_HELD);
  const analogRef = useRef(0);
  const handbrakeRef = useRef(handbrakeActive);
  handbrakeRef.current = handbrakeActive;
  const handbrakeReleasePendingRef = useRef(false);
  if (!handbrakeActive) {
    handbrakeReleasePendingRef.current = false;
  }
  const onTouchInputRef = useRef(onTouchInput);
  onTouchInputRef.current = onTouchInput;
  const onToggleHandbrakeRef = useRef(onToggleHandbrake);
  onToggleHandbrakeRef.current = onToggleHandbrake;

  // Guard against double PointerEvent + TouchEvent firing on real iOS/Android
  // (where both fire for the same finger, risking duplicate ownership & double toggles).
  const pointerActiveRef = useRef(false);
  const lastTouchTapByKey = useRef(new Map<string, number>());

  // Separate pointer ownership maps: string keys distinguish pointer vs touch fallback cleanly.
  const buttonOwners = useRef(new Map<string, HeldKey>());
  const steerPointerOwner = useRef<string | null>(null);
  const springRafRef = useRef<number | null>(null);
  const springLastTsRef = useRef(0);
  const springStartTsRef = useRef(0);
  const visualSteerRef = useRef(0);
  const wheelTracker = useRef<WheelDragTracker>({
    active: false,
    lastAngleRad: 0,
    accumulatedRad: 0,
    startX: 0,
    wasInHub: false,
  });

  const cancelSpringReturn = useCallback(() => {
    if (springRafRef.current !== null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(springRafRef.current);
      }
      springRafRef.current = null;
    }
  }, []);

  const emitNow = useCallback(() => {
    const cur = activeRef.current;
    const btnSteer = (cur.steerRight ? 1 : 0) - (cur.steerLeft ? 1 : 0);
    onTouchInputRef.current({
      throttle: cur.throttle ? 1 : 0,
      brake: cur.brake ? 1 : 0,
      steer: btnSteer !== 0 ? btnSteer : analogRef.current,
      horn: cur.horn,
    });
  }, []);

  const startSpringReturn = useCallback(() => {
    // Release physics steering to neutral immediately (zero stuck-steer hazard
    // toward a cliff and clean synchronous multi-pointer release semantics);
    // smoothly unwind the visual wheel angle via exponential rAF easing.
    cancelSpringReturn();
    analogRef.current = 0;
    emitNow();

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (
      prefersReduced ||
      typeof requestAnimationFrame !== 'function' ||
      Math.abs(visualSteerRef.current) < 0.01
    ) {
      visualSteerRef.current = 0;
      setAnalogSteer(0);
      return;
    }

    const startNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
    springStartTsRef.current = startNow;
    springLastTsRef.current = startNow;

    const step = (ts: number) => {
      const dtMs = Math.min(64, Math.max(0, ts - springLastTsRef.current));
      springLastTsRef.current = ts;
      const elapsedMs = ts - springStartTsRef.current;
      const next = visualSteerRef.current * Math.exp(-dtMs / WHEEL_SPRING_TAU_MS);

      if (Math.abs(next) < 0.008 || elapsedMs >= WHEEL_SPRING_MAX_MS) {
        visualSteerRef.current = 0;
        setAnalogSteer(0);
        springRafRef.current = null;
        return;
      }

      visualSteerRef.current = next;
      setAnalogSteer(next);
      springRafRef.current = requestAnimationFrame(step);
    };

    springRafRef.current = requestAnimationFrame(step);
  }, [cancelSpringReturn, emitNow]);

  const recomputeHeldFromOwners = useCallback(() => {
    const next: HeldState = { ...ZERO_HELD };
    for (const k of buttonOwners.current.values()) {
      next[k] = true;
    }
    const prev = activeRef.current;
    if (
      prev.steerLeft === next.steerLeft &&
      prev.steerRight === next.steerRight &&
      prev.throttle === next.throttle &&
      prev.brake === next.brake &&
      prev.horn === next.horn
    ) {
      return;
    }
    activeRef.current = next;
    setActive(next);
    emitNow();
  }, [emitNow]);

  const clearAllTouchState = useCallback(() => {
    cancelSpringReturn();
    buttonOwners.current.clear();
    steerPointerOwner.current = null;
    wheelTracker.current.active = false;
    handbrakeReleasePendingRef.current = false;
    activeRef.current = { ...ZERO_HELD };
    analogRef.current = 0;
    visualSteerRef.current = 0;
    setActive(ZERO_HELD);
    setAnalogSteer(0);
    onTouchInputRef.current({ throttle: 0, brake: 0, steer: 0, horn: false });
  }, [cancelSpringReturn]);

  useEffect(() => {
    setIsTouchDevice(detectTouchDevice());
    const onLayout = () => setLayout(loadTouchLayout());
    const onCustomLayout = () =>
      setCustomLayout(hasSavedCustomTouchLayout() ? loadTouchLayoutConfig() : null);
    const onHudPrefs = () => setHudPrefs(loadHudPreferences());
    const onResize = () => setPortrait(window.innerHeight > window.innerWidth);
    const onBlur = () => clearAllTouchState();
    const onVis = () => {
      if (document.visibilityState !== 'visible') clearAllTouchState();
    };
    window.addEventListener('dr-touch-layout', onLayout);
    window.addEventListener(TOUCH_LAYOUT_CUSTOM_CHANGED_EVENT, onCustomLayout);
    window.addEventListener('dr-hud-prefs-changed', onHudPrefs);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('dr-touch-layout', onLayout);
      window.removeEventListener(TOUCH_LAYOUT_CUSTOM_CHANGED_EVENT, onCustomLayout);
      window.removeEventListener('dr-hud-prefs-changed', onHudPrefs);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [clearAllTouchState]);

  const visible = forceShow || isTouchDevice;

  useEffect(() => {
    if (!visible) clearAllTouchState();
  }, [visible, clearAllTouchState]);

  useEffect(
    () => () => {
      cancelSpringReturn();
      onTouchInputRef.current({ throttle: 0, brake: 0, steer: 0, horn: false });
    },
    [cancelSpringReturn],
  );

  const pressKey = useCallback(
    (ownerKey: string, key: HeldKey) => {
      if (key === 'throttle' && handbrakeRef.current && !handbrakeReleasePendingRef.current) {
        handbrakeReleasePendingRef.current = true;
        onToggleHandbrakeRef.current();
      }
      buttonOwners.current.set(ownerKey, key);
      recomputeHeldFromOwners();
    },
    [recomputeHeldFromOwners],
  );

  const releaseOwner = useCallback(
    (ownerKey: string) => {
      if (buttonOwners.current.delete(ownerKey)) {
        recomputeHeldFromOwners();
      }
    },
    [recomputeHeldFromOwners],
  );

  const setAnalog = useCallback(
    (value: number) => {
      cancelSpringReturn();
      const clamped = Math.max(-1, Math.min(1, value));
      analogRef.current = clamped;
      visualSteerRef.current = clamped;
      setAnalogSteer(clamped);
      emitNow();
    },
    [cancelSpringReturn, emitNow],
  );

  if (!visible) return null;

  const tapAction = (actionKey: string, fn: (() => void) | undefined) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType !== 'touch') return;
      e.preventDefault();
      lastTouchTapByKey.current.set(actionKey, performance.now());
      fn?.();
    },
    onClick: () => {
      const last = lastTouchTapByKey.current.get(actionKey);
      if (last !== undefined && performance.now() - last < 450) {
        lastTouchTapByKey.current.delete(actionKey);
        return;
      }
      fn?.();
    },
  });

  const hold = (key: HeldKey) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      pointerActiveRef.current = true;
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic event */
      }
      pressKey(`p:${e.pointerId}`, key);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      releaseOwner(`p:${e.pointerId}`);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      releaseOwner(`p:${e.pointerId}`);
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      releaseOwner(`p:${e.pointerId}`);
    },
    // TouchEvent fallback ONLY when native PointerEvents have not fired
    // (prevents duplicate owner keys & double handbrake toggle on real iOS/Android).
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => {
      if (pointerActiveRef.current) return;
      for (const t of Array.from(e.changedTouches)) {
        pressKey(`t:${t.identifier}`, key);
      }
    },
    onTouchEnd: (e: React.TouchEvent<HTMLButtonElement>) => {
      if (pointerActiveRef.current) return;
      for (const t of Array.from(e.changedTouches)) {
        releaseOwner(`t:${t.identifier}`);
      }
    },
    onTouchCancel: (e: React.TouchEvent<HTMLButtonElement>) => {
      if (pointerActiveRef.current) return;
      for (const t of Array.from(e.changedTouches)) {
        releaseOwner(`t:${t.identifier}`);
      }
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const handleAnalogStart = (
    ownerKey: string,
    clientX: number,
    clientY: number,
    el: HTMLDivElement,
  ) => {
    if (steerPointerOwner.current && steerPointerOwner.current !== ownerKey) return;
    cancelSpringReturn();
    steerPointerOwner.current = ownerKey;
    const rect = el.getBoundingClientRect();
    if (layout.steerMode === 'wheel') {
      const { tracker, steer } = beginWheelDrag(clientX, clientY, rect);
      wheelTracker.current = tracker;
      setAnalog(steer);
    } else {
      const norm = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      setAnalog(norm);
    }
  };

  const handleAnalogMove = (
    ownerKey: string,
    clientX: number,
    clientY: number,
    el: HTMLDivElement,
  ) => {
    if (steerPointerOwner.current !== ownerKey) return;
    const rect = el.getBoundingClientRect();
    if (layout.steerMode === 'wheel') {
      const { tracker, steer } = updateWheelDrag(wheelTracker.current, clientX, clientY, rect);
      wheelTracker.current = tracker;
      setAnalog(steer);
    } else {
      const norm = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      setAnalog(norm);
    }
  };

  const handleAnalogEnd = (ownerKey: string) => {
    if (steerPointerOwner.current !== ownerKey) return;
    steerPointerOwner.current = null;
    wheelTracker.current.active = false;
    if (layout.steerMode === 'wheel') {
      startSpringReturn();
    } else {
      setAnalog(0);
    }
  };

  const selectSteerMode = (nextMode: TouchSteerMode) => {
    if (layout.steerMode === nextMode) return;
    cancelSpringReturn();
    steerPointerOwner.current = null;
    wheelTracker.current.active = false;
    analogRef.current = 0;
    visualSteerRef.current = 0;
    setAnalogSteer(0);
    emitNow();
    const updated: TouchLayout = { ...layout, steerMode: nextMode };
    setLayout(updated);
    saveTouchLayout(updated);
  };

  const analogHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      pointerActiveRef.current = true;
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic */
      }
      handleAnalogStart(`p:${e.pointerId}`, e.clientX, e.clientY, e.currentTarget);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      handleAnalogMove(`p:${e.pointerId}`, e.clientX, e.clientY, e.currentTarget);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      handleAnalogEnd(`p:${e.pointerId}`);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
      handleAnalogEnd(`p:${e.pointerId}`);
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLDivElement>) => {
      handleAnalogEnd(`p:${e.pointerId}`);
    },
    onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => {
      if (pointerActiveRef.current) return;
      const t = e.changedTouches[0];
      if (!t) return;
      handleAnalogStart(`t:${t.identifier}`, t.clientX, t.clientY, e.currentTarget);
    },
    onTouchMove: (e: React.TouchEvent<HTMLDivElement>) => {
      if (pointerActiveRef.current) return;
      for (const t of Array.from(e.changedTouches)) {
        handleAnalogMove(`t:${t.identifier}`, t.clientX, t.clientY, e.currentTarget);
      }
    },
    onTouchEnd: (e: React.TouchEvent<HTMLDivElement>) => {
      if (pointerActiveRef.current) return;
      for (const t of Array.from(e.changedTouches)) {
        handleAnalogEnd(`t:${t.identifier}`);
      }
    },
    onTouchCancel: (e: React.TouchEvent<HTMLDivElement>) => {
      if (pointerActiveRef.current) return;
      for (const t of Array.from(e.changedTouches)) {
        handleAnalogEnd(`t:${t.identifier}`);
      }
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  const toggleFullscreen = async () => {
    try {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
    } catch {
      /* iPhone Safari lacks element fullscreen; 100dvh fills available viewport */
    }
    try {
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })
        .lock?.('landscape');
    } catch {
      /* iOS unsupported */
    }
  };

  const isBus = vehicleSpec?.category === 'bus';
  const canUseAwd = vehicleSpec?.drivetrain !== '4x2';
  const speedDisplay = formatSpeedValue(speedKmh, hudPrefs.speedUnit);
  const speedUnitLabel = hudPrefs.speedUnit === 'mph' ? 'MPH' : 'KM/H';
  const rpmPct = Math.max(0, Math.min(100, (rpm / Math.max(100, redlineRpm)) * 100));

  const effectiveLeftHanded = customLayout
    ? customLayout.preset === 'left_handed'
    : layout.leftHanded;

  const orientationKey = portrait ? 'portrait' : 'landscape';
  const activeCustomOrient = customLayout ? customLayout[orientationKey] : null;
  const baselineCustomOrient = activeCustomOrient
    ? createTouchLayoutPreset(effectiveLeftHanded ? 'left_handed' : 'standard')[orientationKey]
    : null;

  const customGroupStyle = (groupId: TouchControlGroupId): React.CSSProperties | undefined => {
    if (!activeCustomOrient || !baselineCustomOrient) return undefined;
    const p = activeCustomOrient[groupId];
    const base = baselineCustomOrient[groupId];
    if (!p || !base) return undefined;
    const dxPct = Math.round((p.xPct - base.xPct) * 100) / 100;
    const dyPct = Math.round((p.yPct - base.yPct) * 100) / 100;
    const scaleChanged = Math.abs(p.scale - 1) > 0.005;
    const offsetChanged = Math.abs(dxPct) > 0.1 || Math.abs(dyPct) > 0.1;
    const style: React.CSSProperties = { opacity: p.opacity };
    if (offsetChanged || scaleChanged) {
      const parts: string[] = [];
      if (offsetChanged) parts.push(`translate(${dxPct}vw, ${dyPct}vh)`);
      if (scaleChanged) parts.push(`scale(${p.scale})`);
      style.transform = parts.join(' ');
    }
    return style;
  };

  const touchStyle = {
    '--dr-touch-scale': String(hudPrefs.touchScale),
    '--dr-touch-opacity': String(hudPrefs.touchOpacity),
  } as React.CSSProperties;

  const tiltBanner = tiltSteeringEnabled ? (
    <div className="dr-touch-tilt-box" data-testid="touch-tilt-box" role="status">
      <span className="dr-touch-tilt-label">TILT ON</span>
      <button
        type="button"
        className="dr-touch-tilt-recenter-btn"
        data-testid="touch-tilt-recenter"
        aria-label="Recenter tilt steering"
        {...tapAction('tilt-recenter', onRecenterTilt)}
      >
        RECENTER
      </button>
    </div>
  ) : null;

  const steerControl = layout.steerMode === 'buttons' ? (
    <div className="dr-touch-steer-group" data-testid="touch-steer-buttons">
      <button
        type="button"
        className={`dr-touch-pad dr-touch-steer-btn ${active.steerLeft ? 'active' : ''}`}
        data-testid="touch-steer-left"
        aria-label="Steer Left"
        {...hold('steerLeft')}
      >
        <IconChevronLeft size={28} />
      </button>
      <button
        type="button"
        className={`dr-touch-pad dr-touch-steer-btn ${active.steerRight ? 'active' : ''}`}
        data-testid="touch-steer-right"
        aria-label="Steer Right"
        {...hold('steerRight')}
      >
        <IconChevronRight size={28} />
      </button>
    </div>
  ) : layout.steerMode === 'wheel' ? (
    <div
      className={`dr-touch-wheel ${Math.abs(analogSteer) > 0.04 ? 'active' : ''}`}
      data-testid="touch-steer-analog"
      role="slider"
      aria-label="Steering Wheel"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Number(analogSteer.toFixed(2))}
      {...analogHandlers}
    >
      <IconTouchWheelGraphic steer={analogSteer} />
      <span className="dr-touch-wheel-caption" aria-hidden="true">
        {Math.abs(analogSteer) > 0.04
          ? `${analogSteer < 0 ? '◀' : '▶'} ${Math.abs(Math.round(analogSteer * WHEEL_VISUAL_LOCK_DEG))}°`
          : 'STEER'}
      </span>
    </div>
  ) : (
    <div
      className={`dr-touch-slider ${Math.abs(analogSteer) > 0.04 ? 'active' : ''}`}
      data-testid="touch-steer-analog"
      role="slider"
      aria-label="Steering Slider"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Number(analogSteer.toFixed(2))}
      {...analogHandlers}
    >
      <div className="dr-touch-slider-track">
        <div className="dr-touch-slider-center-mark" />
      </div>
      <div
        className="dr-touch-slider-knob"
        style={{
          left: `${((analogSteer + 1) / 2) * 100}%`,
          transform: 'translate(-50%, -50%)',
        }}
      >
        <IconChevronLeft size={16} />
        <IconChevronRight size={16} />
      </div>
    </div>
  );

  const steerZone = (
    <div className="dr-touch-steer-stack">
      {tiltBanner}
      {steerControl}
      <div className="dr-touch-mode-pill" role="group" aria-label="Steering mode">
        {STEER_MODE_OPTIONS.map((opt) => {
          const isCurrent = layout.steerMode === opt.mode;
          return (
            <button
              key={opt.mode}
              type="button"
              className={`dr-touch-mode-btn${isCurrent ? ' is-active' : ''}`}
              data-testid={`touch-steer-mode-${opt.mode}`}
              aria-pressed={isCurrent}
              aria-label={opt.aria}
              {...tapAction(`steer-mode-${opt.mode}`, () => selectSteerMode(opt.mode))}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  const wheelCustomStyle = customGroupStyle('wheel');
  const steeringCluster = (
    <div className="dr-touch-cluster-left" data-testid="touch-steering-cluster">
      <div className="dr-touch-side-actions" style={customGroupStyle('vehDrawer')}>
        <button
          type="button"
          className={`dr-touch-mini-btn ${drawerOpen ? 'on' : ''}`}
          data-testid="touch-vehicle-drawer-btn"
          aria-expanded={drawerOpen}
          aria-label="Vehicle controls drawer"
          {...tapAction('veh', () => setDrawerOpen((v) => !v))}
        >
          <IconSliders size={18} />
          <span>VEH</span>
        </button>
        <button
          type="button"
          className={`dr-touch-mini-btn ${active.horn ? 'on' : ''}`}
          data-testid="touch-horn-btn"
          aria-label="Air horn (hold)"
          {...hold('horn')}
        >
          <IconHorn size={18} />
          <span>HORN</span>
        </button>
      </div>
      {wheelCustomStyle ? <div style={wheelCustomStyle}>{steerZone}</div> : steerZone}
    </div>
  );

  const pedalCluster = (
    <div className="dr-touch-cluster-right" data-testid="touch-pedal-cluster">
      <div className="dr-touch-gear-col" aria-label="Gear and Parking Controls" style={customGroupStyle('gears')}>
        <button
          type="button"
          className={`dr-touch-mini-btn ${handbrakeActive ? 'danger-on' : ''}`}
          data-testid="touch-handbrake-btn"
          aria-pressed={handbrakeActive}
          aria-label={handbrakeActive ? 'Release parking brake' : 'Engage parking brake'}
          {...tapAction('park', onToggleHandbrake)}
        >
          <IconParkBrake size={18} />
          <span>{handbrakeActive ? 'PARK' : 'P'}</span>
        </button>
        <button
          type="button"
          className="dr-touch-mini-btn"
          data-testid="touch-gear-up"
          aria-label="Shift gear up"
          {...tapAction('gear-up', onGearUp)}
        >
          <IconChevronUp size={18} />
          <span>G+</span>
        </button>
        <button
          type="button"
          className="dr-touch-mini-btn"
          data-testid="touch-gear-down"
          aria-label="Shift gear down"
          {...tapAction('gear-down', onGearDown)}
        >
          <IconChevronDown size={18} />
          <span>G-</span>
        </button>
      </div>

      <div className="dr-touch-pedals" style={customGroupStyle('pedals')}>
        <button
          type="button"
          className={`dr-touch-pad dr-touch-pedal-brake ${active.brake ? 'active' : ''}`}
          data-testid="touch-brake"
          aria-label="Service Brake"
          {...hold('brake')}
        >
          <span
            className="dr-pedal-bar dr-brake-bar"
            style={{ transform: `scaleX(${active.brake ? 1 : 0})` }}
          />
          <span className="dr-pedal-label">BRAKE</span>
        </button>
        <button
          type="button"
          className={`dr-touch-pad dr-touch-pedal-throttle ${active.throttle ? 'active' : ''}`}
          data-testid="touch-throttle"
          aria-label="Accelerator Throttle"
          {...hold('throttle')}
        >
          <span
            className="dr-throttle-bar"
            data-testid="throttle-bar"
            style={{ transform: `scaleX(${active.throttle ? 1 : 0})` }}
          />
          <span className="dr-pedal-label">GAS</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className={`dr-touch-layer ${portrait ? 'is-portrait' : 'is-landscape'}${effectiveLeftHanded ? ' is-left-handed' : ''}`}
      style={touchStyle}
      data-testid="mobile-touch-controls"
      aria-label="Touch Driving Controls"
    >
      {/* Top-Right: Safe Pause & Camera Controls (never adjacent to throttle) */}
      <div className="dr-touch-top-right" data-testid="touch-top-actions">
        {onToggleQuickWinch && (winchActive || winchAvailable) && (
          <button
            type="button"
            className={`dr-touch-top-btn dr-touch-winch-btn${winchActive ? ' is-active' : ' is-ready'}`}
            data-testid="touch-quick-winch"
            aria-label={winchActive ? 'Release quick winch' : 'Engage quick winch'}
            {...tapAction('winch', onToggleQuickWinch)}
          >
            <span>{winchActive ? 'PULL' : 'WINCH'}</span>
          </button>
        )}
        <button
          type="button"
          className="dr-touch-top-btn"
          data-testid="touch-camera-btn"
          aria-label={`Switch camera, currently ${cameraMode}`}
          {...tapAction('cam', onCycleCamera)}
        >
          <IconCamera size={18} />
          <span>{cameraMode.toUpperCase()}</span>
        </button>
        <button
          type="button"
          className="dr-touch-top-btn"
          data-testid="touch-menu-btn"
          aria-label="Pause and open menu"
          {...tapAction('menu', onOpenMenu)}
        >
          <IconPause size={18} />
          <span>MENU</span>
        </button>
      </div>

      {/* Dismissible Portrait Orientation Guidance */}
      {portrait && !rotateHintDismissed && (
        <div className="dr-rotate-hint" data-testid="rotate-hint" role="status">
          <IconRotateDevice size={16} />
          <span>Rotate to landscape for wider road view</span>
          <button
            type="button"
            className="dr-rotate-dismiss"
            aria-label="Dismiss rotate suggestion"
            onClick={() => setRotateHintDismissed(true)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Expandable In-Motion Vehicle Functions Drawer (never blocks pedals or clears held touch) */}
      {drawerOpen && (
        <div
          className="dr-touch-vehicle-drawer"
          data-testid="touch-vehicle-drawer"
          role="region"
          aria-label="Vehicle functions"
        >
          <button
            type="button"
            className={`dr-touch-drawer-btn ${headlightsActive ? 'on' : ''}`}
            data-testid="touch-lights-btn"
            aria-pressed={headlightsActive}
            {...tapAction('lights', onToggleHeadlights)}
          >
            <IconHeadlights size={18} />
            <span>Lights</span>
          </button>
          <button
            type="button"
            className={`dr-touch-drawer-btn ${wipersActive ? 'on' : ''}`}
            data-testid="touch-wipers-btn"
            aria-pressed={wipersActive}
            {...tapAction('wipers', onToggleWipers)}
          >
            <IconWipers size={18} />
            <span>Wipers</span>
          </button>
          <button
            type="button"
            className={`dr-touch-drawer-btn ${turnSignal === 'left' ? 'on' : ''}`}
            data-testid="touch-signal-left"
            aria-pressed={turnSignal === 'left'}
            {...tapAction('sig-l', onSignalLeft)}
          >
            <IconChevronLeft size={18} />
            <span>Left</span>
          </button>
          <button
            type="button"
            className={`dr-touch-drawer-btn ${turnSignal === 'right' ? 'on' : ''}`}
            data-testid="touch-signal-right"
            aria-pressed={turnSignal === 'right'}
            {...tapAction('sig-r', onSignalRight)}
          >
            <IconChevronRight size={18} />
            <span>Right</span>
          </button>
          <button
            type="button"
            className={`dr-touch-drawer-btn ${hazardLights ? 'danger-on' : ''}`}
            data-testid="touch-hazards-btn"
            aria-pressed={hazardLights}
            {...tapAction('hazards', onToggleHazards)}
          >
            <IconHazard size={18} />
            <span>Hazard</span>
          </button>
          <button
            type="button"
            className={`dr-touch-drawer-btn ${lowRange ? 'on' : ''}`}
            data-testid="touch-4l-btn"
            aria-pressed={lowRange}
            {...tapAction('4l', onToggleLowRange)}
          >
            <span>4L</span>
          </button>
          <button
            type="button"
            className={`dr-touch-drawer-btn ${diffLock ? 'on' : ''}`}
            data-testid="touch-diff-btn"
            aria-pressed={diffLock}
            {...tapAction('diff', onToggleDiffLock)}
          >
            <span>DIFF</span>
          </button>
          <button
            type="button"
            className={`dr-touch-drawer-btn ${awdEngaged ? 'on' : ''}`}
            data-testid="touch-awd-btn"
            aria-pressed={awdEngaged}
            disabled={!canUseAwd}
            title={canUseAwd ? 'Toggle AWD' : '4x2 drivetrain — AWD unavailable'}
            {...tapAction('awd', canUseAwd ? onToggleAwd : undefined)}
          >
            <span>AWD</span>
          </button>
          <button
            type="button"
            className={`dr-touch-drawer-btn ${retarderActive ? 'on' : ''}`}
            data-testid="touch-retarder-btn"
            aria-pressed={retarderActive}
            {...tapAction('ret', onToggleRetarder)}
          >
            <span>RET</span>
          </button>
          {isBus && (
            <button
              type="button"
              className={`dr-touch-drawer-btn ${doorsOpen ? 'on' : ''}`}
              data-testid="touch-doors-btn"
              aria-pressed={doorsOpen}
              {...tapAction('doors', onToggleDoors)}
            >
              <IconDoors size={18} />
              <span>Doors</span>
            </button>
          )}
          {onOpenRecovery && (
            <button
              type="button"
              className="dr-touch-drawer-btn"
              data-testid="touch-recovery-btn"
              aria-label="Open recovery rescue dispatch"
              {...tapAction('recovery', onOpenRecovery)}
            >
              <span>Rescue</span>
            </button>
          )}
          <button
            type="button"
            className="dr-touch-drawer-btn"
            data-testid="touch-fullscreen-btn"
            aria-label="Toggle fullscreen"
            onClick={() => void toggleFullscreen()}
          >
            <IconFullscreen size={18} />
            <span>Full</span>
          </button>
        </div>
      )}

      {/* Bottom Driving Deck: Left Steer | Center Compact Readout | Right Gear+Pedals */}
      <div className="dr-touch-bar" data-testid="touch-steering-controller">
        {effectiveLeftHanded ? pedalCluster : steeringCluster}

        <div
          className="dr-touch-center-cluster"
          data-testid="touch-instrument-cluster"
          aria-label="Compact Speed and Gear Readout"
          style={customGroupStyle('cluster')}
        >
          <div className="dr-touch-center-top">
            <div className="dr-touch-speed">
              <span className="dr-touch-speed-num dr-mono" data-testid="touch-speed-value">
                {speedDisplay}
              </span>
              <span className="dr-touch-speed-unit">{speedUnitLabel}</span>
            </div>
            <div className="dr-touch-gear dr-mono" data-testid="touch-gear-value">
              {formatGearLabel(gear)}
            </div>
          </div>
          <div className="dr-touch-rpm-track" aria-hidden="true">
            <div
              className={`dr-touch-rpm-fill ${rpmPct > 88 ? 'is-redline' : ''}`}
              style={{ width: `${rpmPct}%` }}
            />
          </div>
          <div className="dr-touch-status-dots">
            {handbrakeActive && <span className="dr-touch-dot is-danger">PARK</span>}
            {lowRange && <span className="dr-touch-dot is-on">4L</span>}
            {diffLock && <span className="dr-touch-dot is-on">DIFF</span>}
            {headlightsActive && <span className="dr-touch-dot is-on">LGT</span>}
            {doorsOpen && <span className="dr-touch-dot is-warn">DOOR</span>}
            <span className="dr-touch-ver" data-testid="app-version-touch">
              {APP_VERSION}
            </span>
          </div>
        </div>

        {effectiveLeftHanded ? steeringCluster : pedalCluster}
      </div>
    </div>
  );
});
