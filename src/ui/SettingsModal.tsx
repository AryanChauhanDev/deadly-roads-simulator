import React, { useEffect, useRef, useState } from 'react';
import { loadTouchLayout, saveTouchLayout, type TouchSteerMode } from './MobileTouchControls.tsx';
import {
  applyKeyRebind,
  formatKeyCode,
  INPUT_ACTION_REGISTRY,
  loadKeyBindings,
  resetKeyBindings,
  saveKeyBindings,
  unbindActionKey,
  type KeyBindingMap,
  type RegisteredActionId,
} from '../engine/InputActionRegistry.ts';
import {
  loadHudPreferences,
  saveHudPreferences,
  type HudPreferences,
  type HudProfile,
  type SpeedUnit,
} from './hudPreferences.ts';
import { useModalFocusTrap } from './useModalFocusTrap.ts';
import { type AppLanguage } from './i18n.ts';
import { playUiSound } from '../audio/UiAudioSystem.ts';
import { GRAPHICS_PRESETS } from '../schemas/index.ts';
import type {
  AccessibilitySettings,
  FrameGenerationMode,
  VehicleSimulationMode,
  GraphicsPreset,
  MobileFpsMode,
  WeatherId,
} from '../schemas/index.ts';
import { APP_VERSION } from '../version.ts';
import { StoragePanel } from './storage/StoragePanel.tsx';

export interface SettingsModalProps {
  isOpen: boolean;
  activePreset: GraphicsPreset;
  mobileFpsMode: MobileFpsMode;
  weather: WeatherId;
  timeOfDayHours: number;
  accessibility: AccessibilitySettings;
  audioMuted: boolean;
  audioVolume: number;
  forceTouchControls: boolean;
  canInstallPwa: boolean;
  savedAtIso?: string;
  onChangePreset: (preset: GraphicsPreset) => void;
  onChangeMobileFps: (fps: MobileFpsMode) => void;
  frameGenerationMode?: FrameGenerationMode;
  onChangeFrameGeneration?: (mode: FrameGenerationMode) => void;
  vehicleSimulation?: VehicleSimulationMode;
  onChangeVehicleSimulation?: (mode: VehicleSimulationMode) => void;
  onChangeWeather: (weather: WeatherId) => void;
  onChangeTimeOfDay: (hours: number) => void;
  onChangeAccessibility: (patch: Partial<AccessibilitySettings>) => void;
  onToggleAudioMute: () => void;
  onChangeAudioVolume: (volume: number) => void;
  onToggleForceTouchControls: (enabled: boolean) => void;
  onChangeBrakePriority?: (enabled: boolean) => void;
  onRecenterTilt?: () => void;
  onSaveNow: () => void | Promise<void>;
  onResetSave: () => void | Promise<void>;
  onInstallPwa: () => void | Promise<void>;
  onClose: () => void;
  colorblindSafe?: boolean;
  onToggleColorblindSafe?: (enabled: boolean) => void;
  reducedMotion?: boolean;
  onToggleReducedMotion?: (enabled: boolean) => void;
  onOpenTouchEditor?: () => void;
  onOpenTutorial?: () => void;
  language?: AppLanguage;
  onLanguageChange?: (lang: AppLanguage) => void;
}

type SettingsCategory = 'graphics' | 'hud' | 'controls' | 'audio' | 'world' | 'accessibility' | 'data';

const CATEGORIES: ReadonlyArray<{ id: SettingsCategory; label: string; about: string }> = [
  { id: 'graphics', label: 'Graphics', about: 'Picture quality and frame rate on this device.' },
  { id: 'hud', label: 'HUD & Warnings', about: 'What is shown while driving, and how large.' },
  { id: 'controls', label: 'Controls & Remap', about: 'Touch, steering, gearbox, gamepad and keyboard.' },
  { id: 'audio', label: 'Audio', about: 'Volume for the whole game and for the menu music.' },
  { id: 'world', label: 'Simulation & World', about: 'How deep the vehicle simulation goes, plus weather and time of day.' },
  { id: 'accessibility', label: 'Accessibility', about: 'Contrast, motion and colour. Interface size is under HUD & Warnings.' },
  { id: 'data', label: 'Save Data & Help', about: 'Your local save, backups, storage, full screen and the survival guide.' },
];

const WEATHER_OPTIONS: ReadonlyArray<{ id: WeatherId; label: string }> = [
  { id: 'clear', label: 'Clear' },
  { id: 'fog', label: 'Fog' },
  { id: 'rain', label: 'Rain' },
  { id: 'storm', label: 'Storm' },
];

const TEXT_SCALE_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '100%', value: 1.0 },
  { label: '125%', value: 1.25 },
  { label: '150%', value: 1.5 },
];

function formatClock(hours: number): string {
  const norm = ((hours % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  activePreset,
  mobileFpsMode,
  weather,
  timeOfDayHours,
  accessibility,
  audioMuted,
  audioVolume,
  forceTouchControls,
  canInstallPwa,
  savedAtIso,
  onChangePreset,
  onChangeMobileFps,
  frameGenerationMode = 'auto',
  onChangeFrameGeneration,
  vehicleSimulation = 'standard',
  onChangeVehicleSimulation,
  onChangeWeather,
  onChangeTimeOfDay,
  onChangeAccessibility,
  onToggleAudioMute,
  onChangeAudioVolume,
  onToggleForceTouchControls,
  onChangeBrakePriority,
  onRecenterTilt,
  onSaveNow,
  onResetSave,
  onInstallPwa,
  onClose,
  colorblindSafe = false,
  onToggleColorblindSafe,
  reducedMotion = false,
  onToggleReducedMotion,
  onOpenTouchEditor,
  onOpenTutorial,
  language: _language,
  onLanguageChange: _onLanguageChange,
}) => {
  const [category, setCategory] = useState<SettingsCategory>('graphics');
  const [confirmReset, setConfirmReset] = useState(false);
  const [touchLayout, setTouchLayout] = useState(loadTouchLayout);
  const [hudPrefs, setHudPrefs] = useState<HudPreferences>(loadHudPreferences);
  const [keyBindings, setKeyBindings] = useState<KeyBindingMap>(loadKeyBindings);
  const [listeningAction, setListeningAction] = useState<RegisteredActionId | null>(null);
  const [rebindConflict, setRebindConflict] = useState<{
    actionId: RegisteredActionId;
    code: string;
    message: string;
    canSwap: boolean;
  } | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(isOpen, modalRef);

  useEffect(() => {
    if (isOpen) {
      setTouchLayout(loadTouchLayout());
      setHudPrefs(loadHudPreferences());
      setKeyBindings(loadKeyBindings());
    } else {
      setListeningAction(null);
      setRebindConflict(null);
    }
  }, [isOpen]);

  // Capture physical key code while listening for a rebind (§24.6).
  useEffect(() => {
    if (!isOpen || !listeningAction) return;
    const onCaptureKey = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      ev.stopPropagation();
      if (ev.code === 'Escape') {
        setListeningAction(null);
        setRebindConflict(null);
        return;
      }
      const res = applyKeyRebind(keyBindings, listeningAction, ev.code, {
        slot: 0,
        resolveConflict: 'block',
      });
      if (res.accepted) {
        setKeyBindings(res.bindings);
        saveKeyBindings(res.bindings);
        setListeningAction(null);
        setRebindConflict(null);
      } else if (res.conflictActionId) {
        setRebindConflict({
          actionId: listeningAction,
          code: ev.code,
          message: res.reason ?? 'Key conflict detected.',
          canSwap: true,
        });
        setListeningAction(null);
      } else {
        setRebindConflict({
          actionId: listeningAction,
          code: ev.code,
          message: res.reason ?? 'Key cannot be bound.',
          canSwap: false,
        });
        setListeningAction(null);
      }
    };
    window.addEventListener('keydown', onCaptureKey, { capture: true });
    return () => window.removeEventListener('keydown', onCaptureKey, { capture: true });
  }, [isOpen, listeningAction, keyBindings]);

  if (!isOpen) return null;

  const gamepadName =
    typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
      ? Array.from(navigator.getGamepads()).find((g) => g?.connected)?.id ?? null
      : null;

  const updateHudPrefs = (patch: Partial<HudPreferences>) => {
    const next = { ...hudPrefs, ...patch };
    setHudPrefs(next);
    saveHudPreferences(next);
    if (patch.brakePriority !== undefined) {
      onChangeBrakePriority?.(patch.brakePriority);
    }
  };

  const handleSwapConflict = () => {
    if (!rebindConflict || !rebindConflict.canSwap) return;
    const res = applyKeyRebind(keyBindings, rebindConflict.actionId, rebindConflict.code, {
      slot: 0,
      resolveConflict: 'swap',
    });
    if (res.accepted) {
      setKeyBindings(res.bindings);
      saveKeyBindings(res.bindings);
    }
    setRebindConflict(null);
  };

  const handleUnbind = (actionId: RegisteredActionId) => {
    const res = unbindActionKey(keyBindings, actionId);
    if (res.accepted) {
      setKeyBindings(res.bindings);
      saveKeyBindings(res.bindings);
      setListeningAction(null);
      setRebindConflict(null);
    }
  };

  const handleSaveClick = async () => {
    try {
      await onSaveNow();
      setSaveFeedback('Saved to IndexedDB');
    } catch {
      setSaveFeedback('Not saved: browser storage is full or blocked');
    }
    window.setTimeout(() => setSaveFeedback(null), 4500);
  };

  const handleResetClick = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    await onResetSave();
  };

  const rebindableActions = INPUT_ACTION_REGISTRY.filter((a) => a.rebindable);

  return (
    <div
      className="dr-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      data-testid="settings-modal"
      ref={modalRef}
    >
      <div className="dr-modal dr-settings-modal">
        <header className="dr-modal-header">
          <div>
            <h2 className="dr-modal-title">SIMULATOR SETTINGS</h2>
            <div className="dr-settings-subtitle">
              Changes apply and are saved on this device as you make them · {APP_VERSION}
            </div>
          </div>
          <button
            type="button"
            className="dr-btn dr-btn-sm"
            data-testid="settings-close-btn"
            onClick={() => {
              playUiSound('back');
              onClose();
            }}
          >
            Close
          </button>
        </header>

        <div className="dr-settings-shell">
          <nav className="dr-settings-nav" role="tablist" aria-label="Settings categories">
            {CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={category === item.id}
                data-testid={`settings-tab-${item.id}`}
                className={`dr-settings-nav-btn ${category === item.id ? 'active' : ''}`}
                onClick={() => {
                  playUiSound('click');
                  setCategory(item.id);
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="dr-modal-body dr-settings-body">
            <p className="dr-settings-about">{CATEGORIES.find((item) => item.id === category)?.about}</p>
            {category === 'graphics' && (
              <>
                <section className="dr-card">
                  <div className="dr-menu-section-label">Graphics &amp; Performance</div>
                  <div className="dr-settings-btn-row">
                    {GRAPHICS_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`dr-btn dr-btn-sm ${
                          activePreset === preset ? 'dr-btn-primary' : ''
                        }`}
                        data-testid={`settings-preset-${preset}`}
                        onClick={() => onChangePreset(preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Frame Rate Pacing Cap</div>
                      <div className="dr-setting-desc">
                        60 FPS cap by default (physics stays 120 Hz); 30 FPS lowers battery/heat
                      </div>
                    </div>
                    <div className="dr-settings-btn-row">
                      {([30, 60] as MobileFpsMode[]).map((fps) => (
                        <button
                          key={fps}
                          type="button"
                          className={`dr-btn dr-btn-sm ${
                            mobileFpsMode === fps ? 'dr-btn-primary' : ''
                          }`}
                          data-testid={`settings-fps-${fps}`}
                          onClick={() => onChangeMobileFps(fps)}
                        >
                          {fps} FPS
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Frame Generation (Timewarp)</div>
                      <div className="dr-setting-desc">
                        Auto engages camera-motion reprojection when rendered FPS drops below 50; HUD stays native
                      </div>
                    </div>
                    <div className="dr-settings-btn-row">
                      {(['off', 'auto', 'on'] as FrameGenerationMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={`dr-btn dr-btn-sm ${
                            frameGenerationMode === mode ? 'dr-btn-primary' : ''
                          }`}
                          data-testid={`settings-framegen-${mode}`}
                          onClick={() => onChangeFrameGeneration?.(mode)}
                        >
                          {mode === 'off' ? 'Off' : mode === 'auto' ? 'Auto' : 'On'}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

              </>
            )}

            {category === 'hud' && (
              <>
                <section className="dr-card">
                  <div className="dr-menu-section-label">Display &amp; HUD Layout</div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">HUD Profile</div>
                      <div className="dr-setting-desc">
                        Minimal hides minimap and secondary gauges while keeping speed, gear and warnings
                      </div>
                    </div>
                    <div className="dr-settings-btn-row">
                      {(['minimal', 'standard', 'detailed'] as HudProfile[]).map((prof) => (
                        <button
                          key={prof}
                          type="button"
                          className={`dr-btn dr-btn-sm ${hudPrefs.profile === prof ? 'dr-btn-primary' : ''}`}
                          data-testid={`settings-hud-profile-${prof}`}
                          onClick={() => updateHudPrefs({ profile: prof })}
                        >
                          {prof[0].toUpperCase() + prof.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Speed &amp; Distance Units</div>
                      <div className="dr-setting-desc">Applies to speedometer and route stop distance</div>
                    </div>
                    <div className="dr-settings-btn-row">
                      {(['kmh', 'mph'] as SpeedUnit[]).map((u) => (
                        <button
                          key={u}
                          type="button"
                          className={`dr-btn dr-btn-sm ${hudPrefs.speedUnit === u ? 'dr-btn-primary' : ''}`}
                          data-testid={`settings-unit-${u}`}
                          onClick={() => updateHudPrefs({ speedUnit: u })}
                        >
                          {u === 'kmh' ? 'km/h · km' : 'mph · mi'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {([
                    ['noticeScale', 'Warning Size', 0.8, 1.4],
                    ['noticeOpacity', 'Warning Opacity', 0.5, 1],
                  ] as const).map(([key, label, min, max]) => (
                    <div className="dr-toggle-row" key={key}>
                      <div className="dr-setting-label">{label} ({Math.round(hudPrefs[key] * 100)}%)</div>
                      <div style={{ width: 160 }}>
                        <input type="range" min={min} max={max} step={0.05} value={hudPrefs[key]} className="dr-range"
                          aria-label={label} data-testid={`settings-${key}`}
                          onChange={(e) => updateHudPrefs({ [key]: Number(e.target.value) })} />
                      </div>
                    </div>
                  ))}

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Warnings Shown</div>
                      <div className="dr-setting-desc">Critical warnings are always shown</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {(['all', 'warnings', 'critical'] as const).map((f) => (
                        <button key={f} type="button" data-testid={`settings-notices-${f}`}
                          className={`dr-btn dr-btn-sm ${hudPrefs.noticeFilter === f ? 'dr-btn-primary' : ''}`}
                          onClick={() => updateHudPrefs({ noticeFilter: f })}>
                          {f === 'all' ? 'All' : f === 'warnings' ? 'Warnings' : 'Critical'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Vibrate on Critical Warnings</div>
                      <div className="dr-setting-desc">Only on devices and browsers that support vibration</div>
                    </div>
                    <button type="button" data-testid="settings-notice-haptics"
                      className={`dr-btn dr-btn-sm ${hudPrefs.noticeHaptics ? 'dr-btn-primary' : ''}`}
                      onClick={() => updateHudPrefs({ noticeHaptics: !hudPrefs.noticeHaptics })}>
                      {hudPrefs.noticeHaptics ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Show Telemetry FPS Badge</div>
                      <div className="dr-setting-desc">Shows live rendered/presented FPS and version marker</div>
                    </div>
                    <button
                      type="button"
                      className={`dr-btn dr-btn-sm ${hudPrefs.showFps ? 'dr-btn-primary' : ''}`}
                      data-testid="settings-show-fps"
                      onClick={() => updateHudPrefs({ showFps: !hudPrefs.showFps })}
                    >
                      {hudPrefs.showFps ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">
                        HUD &amp; Text Scale ({Math.round(accessibility.uiScale * 100)}%)
                      </div>
                      <div className="dr-setting-desc">Quick presets or fine slider</div>
                    </div>
                    <div className="dr-settings-scale-controls">
                      <div className="dr-settings-btn-row">
                        {TEXT_SCALE_PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            className={`dr-btn dr-btn-sm ${
                              Math.abs(accessibility.uiScale - p.value) < 0.02 ? 'dr-btn-primary' : ''
                            }`}
                            onClick={() => onChangeAccessibility({ uiScale: p.value })}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={0.85}
                        max={1.5}
                        step={0.05}
                        value={accessibility.uiScale}
                        className="dr-range"
                        aria-label="HUD Scale"
                        data-testid="settings-uiscale-slider"
                        onChange={(e) => onChangeAccessibility({ uiScale: Number(e.target.value) })}
                      />
                    </div>
                  </div>
                </section>
              </>
            )}

            {category === 'controls' && (
              <>
                <section className="dr-card">
                  <div className="dr-menu-section-label">Mobile Touch &amp; Ergonomics</div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Touch Steering Scheme</div>
                      <div className="dr-setting-desc">Circular wheel (default), slider track, or left/right pads</div>
                    </div>
                    <div className="dr-settings-btn-row">
                      {(['wheel', 'buttons', 'slider'] as TouchSteerMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          data-testid={`settings-touch-steer-${m}`}
                          className={`dr-btn dr-btn-sm ${touchLayout.steerMode === m ? 'dr-btn-primary' : ''}`}
                          onClick={() => {
                            const next = { ...touchLayout, steerMode: m };
                            setTouchLayout(next);
                            saveTouchLayout(next);
                          }}
                        >
                          {m.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Left-Handed Mirror Layout</div>
                      <div className="dr-setting-desc">Mirrors pedals to left side and steering to right</div>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-touch-lefthand"
                      className={`dr-btn dr-btn-sm ${touchLayout.leftHanded ? 'dr-btn-primary' : ''}`}
                      onClick={() => {
                        const next = { ...touchLayout, leftHanded: !touchLayout.leftHanded };
                        setTouchLayout(next);
                        saveTouchLayout(next);
                      }}
                    >
                      {touchLayout.leftHanded ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">
                        Touch Control Size ({Math.round(hudPrefs.touchScale * 100)}%)
                      </div>
                    </div>
                    <div style={{ width: 160 }}>
                      <input
                        type="range"
                        min={0.85}
                        max={1.25}
                        step={0.05}
                        value={hudPrefs.touchScale}
                        className="dr-range"
                        aria-label="Touch Control Scale"
                        data-testid="settings-touch-scale"
                        onChange={(e) => updateHudPrefs({ touchScale: Number(e.target.value) })}
                      />
                    </div>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">
                        Touch Opacity ({Math.round(hudPrefs.touchOpacity * 100)}%)
                      </div>
                    </div>
                    <div style={{ width: 160 }}>
                      <input
                        type="range"
                        min={0.55}
                        max={1.0}
                        step={0.05}
                        value={hudPrefs.touchOpacity}
                        className="dr-range"
                        aria-label="Touch Control Opacity"
                        data-testid="settings-touch-opacity"
                        onChange={(e) => updateHudPrefs({ touchOpacity: Number(e.target.value) })}
                      />
                    </div>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Show On-Screen Touch Controls</div>
                      <div className="dr-setting-desc">Force touch wheel and pedals visible on desktop</div>
                    </div>
                    <button
                      type="button"
                      className={`dr-btn dr-btn-sm ${forceTouchControls ? 'dr-btn-primary' : ''}`}
                      data-testid="settings-force-touch"
                      onClick={() => onToggleForceTouchControls(!forceTouchControls)}
                    >
                      {forceTouchControls ? 'FORCED ON' : 'AUTO'}
                    </button>
                  </div>

                  {onOpenTouchEditor && (
                    <div className="dr-toggle-row">
                      <div>
                        <div className="dr-setting-label">Touch Control Layout Editor</div>
                        <div className="dr-setting-desc">
                          Drag, resize, and adjust opacity of mobile wheel, pedals, and gears per orientation
                        </div>
                      </div>
                      <button
                        type="button"
                        className="dr-btn dr-btn-amber-outline dr-btn-sm"
                        data-testid="settings-open-touch-editor"
                        onClick={() => {
                          playUiSound('click');
                          onOpenTouchEditor();
                        }}
                      >
                        Customize Touch Layout
                      </button>
                    </div>
                  )}

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Tilt Steering (Mobile Accelerometer)</div>
                      <div className="dr-setting-desc">Requires motion sensor permission on iOS Safari</div>
                    </div>
                    <div className="dr-settings-btn-row">
                      {accessibility.tiltSteeringEnabled && onRecenterTilt && (
                        <button
                          type="button"
                          className="dr-btn dr-btn-sm"
                          onClick={onRecenterTilt}
                        >
                          Recenter
                        </button>
                      )}
                      <button
                        type="button"
                        className={`dr-btn dr-btn-sm ${
                          accessibility.tiltSteeringEnabled ? 'dr-btn-primary' : ''
                        }`}
                        data-testid="settings-tilt-steer"
                        onClick={() =>
                          onChangeAccessibility({
                            tiltSteeringEnabled: !accessibility.tiltSteeringEnabled,
                          })
                        }
                      >
                        {accessibility.tiltSteeringEnabled ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>
                </section>

                <section className="dr-card">
                  <div className="dr-menu-section-label">Steering, Transmission &amp; Gamepad</div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">
                        Steering Sensitivity ({accessibility.steeringSensitivity.toFixed(2)}x)
                      </div>
                    </div>
                    <div style={{ width: 160 }}>
                      <input
                        type="range"
                        min={0.4}
                        max={2.0}
                        step={0.05}
                        value={accessibility.steeringSensitivity}
                        className="dr-range"
                        aria-label="Steering Sensitivity"
                        data-testid="settings-steer-sens"
                        onChange={(e) =>
                          onChangeAccessibility({ steeringSensitivity: Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">
                        Steering Deadzone ({Math.round(accessibility.steeringDeadzone * 100)}%)
                      </div>
                    </div>
                    <div style={{ width: 160 }}>
                      <input
                        type="range"
                        min={0}
                        max={0.25}
                        step={0.01}
                        value={accessibility.steeringDeadzone}
                        className="dr-range"
                        aria-label="Steering Deadzone"
                        data-testid="settings-steer-deadzone"
                        onChange={(e) =>
                          onChangeAccessibility({ steeringDeadzone: Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Auto-Shift Gearbox Assist</div>
                      <div className="dr-setting-desc">
                        Automatic shifts; turn OFF for full manual sequential control
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`dr-btn dr-btn-sm ${
                        accessibility.autoShiftAssist ? 'dr-btn-primary' : ''
                      }`}
                      data-testid="settings-autoshift"
                      onClick={() =>
                        onChangeAccessibility({ autoShiftAssist: !accessibility.autoShiftAssist })
                      }
                    >
                      {accessibility.autoShiftAssist ? 'AUTO' : 'MANUAL'}
                    </button>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Brake Priority Arbitration</div>
                      <div className="dr-setting-desc">
                        Service brake overrides throttle if both pedals are held simultaneously
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`dr-btn dr-btn-sm ${hudPrefs.brakePriority ? 'dr-btn-primary' : ''}`}
                      data-testid="settings-brake-priority"
                      onClick={() => updateHudPrefs({ brakePriority: !hudPrefs.brakePriority })}
                    >
                      {hudPrefs.brakePriority ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Controller / Gamepad</div>
                      <div className="dr-setting-desc">
                        {gamepadName
                          ? `Connected: ${gamepadName}`
                          : 'Connect a Bluetooth/USB controller — Left Stick steer, RT gas, LT brake, LB/RB gears'}
                      </div>
                    </div>
                    <span
                      className={`dr-badge ${gamepadName ? 'dr-badge-success' : ''}`}
                      data-testid="settings-gamepad-status"
                    >
                      {gamepadName ? 'ON' : 'OFF'}
                    </span>
                  </div>
                </section>

                {/* Interactive Keyboard Keybinding Remapper (§24.6 & §25.13) */}
                <section className="dr-card" data-testid="settings-keybindings">
                  <div className="dr-row-between">
                    <div>
                      <div className="dr-menu-section-label">Keyboard Remapping</div>
                      <div className="dr-setting-desc">
                        Click a binding, then press a new physical key (Esc cancels)
                      </div>
                    </div>
                    <button
                      type="button"
                      className="dr-btn dr-btn-sm"
                      data-testid="settings-reset-keys"
                      onClick={() => {
                        setKeyBindings(resetKeyBindings());
                        setListeningAction(null);
                        setRebindConflict(null);
                      }}
                    >
                      Restore Defaults
                    </button>
                  </div>

                  {rebindConflict && (
                    <div className="dr-rebind-conflict" role="alert" data-testid="rebind-conflict-banner">
                      <span>{rebindConflict.message}</span>
                      <div className="dr-settings-btn-row">
                        {rebindConflict.canSwap && (
                          <button
                            type="button"
                            className="dr-btn dr-btn-primary dr-btn-sm"
                            data-testid="rebind-conflict-swap"
                            onClick={handleSwapConflict}
                          >
                            Replace Binding
                          </button>
                        )}
                        <button
                          type="button"
                          className="dr-btn dr-btn-sm"
                          onClick={() => setRebindConflict(null)}
                        >
                          {rebindConflict.canSwap ? 'Cancel' : 'Dismiss'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="dr-remap-grid">
                    {rebindableActions.map((act) => {
                      const codes = keyBindings[act.id] ?? [];
                      const isListening = listeningAction === act.id;
                      return (
                        <div key={act.id} className="dr-remap-row">
                          <span className="dr-remap-label">{act.label}</span>
                          <div className="dr-remap-actions">
                            <button
                              type="button"
                              className={`dr-btn dr-btn-sm dr-remap-btn ${isListening ? 'dr-btn-primary' : ''}`}
                              data-testid={`remap-${act.id}`}
                              onClick={() => {
                                setRebindConflict(null);
                                setListeningAction(isListening ? null : act.id);
                              }}
                            >
                              {isListening
                                ? 'Press key…'
                                : codes.length > 0
                                  ? codes.map(formatKeyCode).join(' / ')
                                  : 'Unbound'}
                            </button>
                            {codes.length > 0 && (
                              <button
                                type="button"
                                className="dr-btn dr-btn-sm dr-remap-unbind-btn"
                                data-testid={`unbind-${act.id}`}
                                aria-label={`Unbind ${act.label}`}
                                title={`Unbind ${act.label}`}
                                onClick={() => handleUnbind(act.id)}
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            {category === 'audio' && (
              <>
                <section className="dr-card">
                  <div className="dr-menu-section-label">Volume</div>
                  <div className="dr-row-between">
                    <div style={{ flex: 1 }}>
                      <div className="dr-row-between" style={{ marginBottom: 4 }}>
                        <span className="dr-setting-label">Master Volume</span>
                        <span className="dr-mono" style={{ fontSize: '0.82em' }}>
                          {audioMuted ? 'MUTED' : `${Math.round(audioVolume * 100)}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={audioVolume}
                        className="dr-range"
                        aria-label="Master Volume"
                        data-testid="settings-volume-slider"
                        onChange={(e) => onChangeAudioVolume(Number(e.target.value))}
                      />
                    </div>
                    <button
                      type="button"
                      className={`dr-btn dr-btn-sm ${audioMuted ? 'dr-btn-danger' : 'dr-btn-amber-outline'}`}
                      data-testid="settings-mute-btn"
                      onClick={onToggleAudioMute}
                    >
                      {audioMuted ? 'Unmute' : 'Mute'}
                    </button>
                  </div>
                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Menu Music ({Math.round(hudPrefs.musicVolume * 100)}%)</div>
                      <div className="dr-setting-desc">The home screen score, relative to the master volume</div>
                    </div>
                    <div style={{ width: 160 }}>
                      <input type="range" min={0} max={1} step={0.05} value={hudPrefs.musicVolume} className="dr-range"
                        aria-label="Menu Music Volume" data-testid="settings-music-volume"
                        onChange={(e) => updateHudPrefs({ musicVolume: Number(e.target.value) })} />
                    </div>
                  </div>
                </section>
              </>
            )}

            {category === 'world' && (
              <>
                <section className="dr-card">
                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Vehicle Simulation</div>
                      <div className="dr-setting-desc">
                        Standard: crashes only mark the body. Realistic: damage, flat tyres and an
                        overheated engine change how the vehicle drives. Switching to Standard
                        repairs internal parts.
                      </div>
                    </div>
                    <div className="dr-settings-btn-row">
                      {(['standard', 'realistic'] as VehicleSimulationMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={`dr-btn dr-btn-sm ${
                            vehicleSimulation === mode ? 'dr-btn-primary' : ''
                          }`}
                          data-testid={`settings-vehicle-sim-${mode}`}
                          aria-pressed={vehicleSimulation === mode}
                          onClick={() => onChangeVehicleSimulation?.(mode)}
                        >
                          {mode === 'standard' ? 'Standard' : 'Realistic'}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                <section className="dr-grid-2">
                  <div className="dr-card">
                    <div className="dr-menu-section-label">Weather Conditions</div>
                    <div className="dr-settings-btn-row">
                      {WEATHER_OPTIONS.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          className={`dr-btn dr-btn-sm ${weather === w.id ? 'dr-btn-primary' : ''}`}
                          data-testid={`settings-weather-${w.id}`}
                          onClick={() => onChangeWeather(w.id)}
                        >
                          {w.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="dr-card">
                    <div className="dr-row-between">
                      <span className="dr-menu-section-label">Time of Day</span>
                      <span className="dr-mono" style={{ fontWeight: 700, color: 'var(--dr-amber-bright)' }}>
                        {formatClock(timeOfDayHours)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      step={0.25}
                      value={timeOfDayHours}
                      className="dr-range"
                      aria-label="Time of Day Hours"
                      data-testid="settings-time-slider"
                      onChange={(e) => onChangeTimeOfDay(Number(e.target.value))}
                    />
                    <div className="dr-row-between" style={{ fontSize: '0.72em', color: 'var(--dr-text-dim)' }}>
                      <span>00:00</span>
                      <span>12:00</span>
                      <span>24:00</span>
                    </div>
                  </div>
                </section>

              </>
            )}

            {category === 'accessibility' && (
              <>

                <section className="dr-card">
                  <div className="dr-menu-section-label">Visual &amp; Motion Accessibility</div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">High-Contrast HUD</div>
                      <div className="dr-setting-desc">
                        Opaque backing and brighter outlines for snow glare and storm fog
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`dr-btn dr-btn-sm ${
                        accessibility.highContrastHud ? 'dr-btn-primary' : ''
                      }`}
                      data-testid="settings-high-contrast"
                      onClick={() =>
                        onChangeAccessibility({ highContrastHud: !accessibility.highContrastHud })
                      }
                    >
                      {accessibility.highContrastHud ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Reduced Camera Shake</div>
                      <div className="dr-setting-desc">Dampen surface vibration in chase and cab views</div>
                    </div>
                    <button
                      type="button"
                      className={`dr-btn dr-btn-sm ${
                        accessibility.reducedCameraShake ? 'dr-btn-primary' : ''
                      }`}
                      data-testid="settings-reduced-shake"
                      onClick={() =>
                        onChangeAccessibility({
                          reducedCameraShake: !accessibility.reducedCameraShake,
                        })
                      }
                    >
                      {accessibility.reducedCameraShake ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {onToggleColorblindSafe && (
                    <div className="dr-toggle-row">
                      <div>
                        <div className="dr-setting-label">Colorblind-Safe Warnings</div>
                        <div className="dr-setting-desc">
                          Switches status alerts to a high-separation blue–amber palette
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`dr-btn dr-btn-sm ${colorblindSafe ? 'dr-btn-primary' : ''}`}
                        data-testid="settings-colorblind-safe"
                        aria-pressed={colorblindSafe}
                        onClick={() => onToggleColorblindSafe(!colorblindSafe)}
                      >
                        {colorblindSafe ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  )}

                  {onToggleReducedMotion && (
                    <div className="dr-toggle-row">
                      <div>
                        <div className="dr-setting-label">Reduced UI Motion</div>
                        <div className="dr-setting-desc">Disables UI transitions and warning pulse animations</div>
                      </div>
                      <button
                        type="button"
                        className={`dr-btn dr-btn-sm ${reducedMotion ? 'dr-btn-primary' : ''}`}
                        data-testid="settings-reduced-motion"
                        aria-pressed={reducedMotion}
                        onClick={() => onToggleReducedMotion(!reducedMotion)}
                      >
                        {reducedMotion ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  )}
                </section>

              </>
            )}
            {category === 'data' && (
              <>
                <section className="dr-card">
                  <div className="dr-menu-section-label">Save Data (IndexedDB)</div>
                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">Local Offline Save</div>
                      <div className="dr-setting-desc">
                        {saveFeedback
                          ? saveFeedback
                          : savedAtIso
                            ? `Last saved: ${new Date(savedAtIso).toLocaleTimeString()}`
                            : 'Saved automatically on pause and every 6 seconds while driving'}
                      </div>
                    </div>
                    <div className="dr-settings-btn-row">
                      {canInstallPwa && (
                        <button
                          type="button"
                          className="dr-btn dr-btn-amber-outline dr-btn-sm"
                          data-testid="settings-install-pwa"
                          onClick={() => void onInstallPwa()}
                        >
                          Install PWA
                        </button>
                      )}
                      <button
                        type="button"
                        className="dr-btn dr-btn-primary dr-btn-sm"
                        data-testid="settings-save-now"
                        onClick={() => void handleSaveClick()}
                      >
                        Save Now
                      </button>
                      <button
                        type="button"
                        className="dr-btn dr-btn-danger dr-btn-sm"
                        data-testid="settings-reset-save"
                        onClick={() => void handleResetClick()}
                      >
                        {confirmReset ? 'Confirm Reset?' : 'Reset Save'}
                      </button>
                      {confirmReset && (
                        <button
                          type="button"
                          className="dr-btn dr-btn-sm"
                          onClick={() => setConfirmReset(false)}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="dr-toggle-row">
                    <div>
                      <div className="dr-setting-label">iPhone Safari Fullscreen</div>
                      <div className="dr-setting-desc">
                        iOS Safari does not expose web element fullscreen. For true edge-to-edge fullscreen, open Safari Share → Add to Home Screen, then launch from the home screen icon.
                      </div>
                    </div>
                  </div>
                </section>
                <StoragePanel onSaveNow={onSaveNow} />
                <section className="dr-card">
                  <div className="dr-menu-section-label">Survival Guide</div>

                  {onOpenTutorial && (
                    <div className="dr-toggle-row">
                      <div>
                        <div className="dr-setting-label">Quick-Start Survival Guide</div>
                        <div className="dr-setting-desc">
                          Cliff passing bays, heavy drivetrain gearing, contracts, and live controls reference
                        </div>
                      </div>
                      <button
                        type="button"
                        className="dr-btn dr-btn-amber-outline dr-btn-sm"
                        data-testid="settings-open-tutorial"
                        onClick={() => {
                          playUiSound('click');
                          onOpenTutorial();
                        }}
                      >
                        Open Guide
                      </button>
                    </div>
                  )}
                </section>
              </>
            )}

          </div>
        </div>

        <footer className="dr-modal-footer">
          <button type="button" className="dr-btn dr-btn-primary" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </div>
  );
};
