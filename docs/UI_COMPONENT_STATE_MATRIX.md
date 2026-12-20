# DEADLY ROADS — UI Component & Input State Matrix (§24 & §25.10)

**Version:** `v0.9.5` | **Updated:** 2026-12-20

---

## 1. Authoritative Input Action Registry (`src/engine/InputActionRegistry.ts`)

All keyboard prompts, settings remapping, capability checks, and `InputManager` polling consume one single source of truth (`INPUT_ACTION_REGISTRY`, 24 actions, stored under `dr-keybindings-v1`):

| Action ID | Category | Semantics | Default Keys | Gamepad | Rebindable | Capability Predicate |
| --- | --- | --- | --- | --- | --- | --- |
| `throttle` | `drive` | `axis` | `KeyW`, `ArrowUp` | RT / R2 | Yes | Always available |
| `brake` | `drive` | `axis` | `KeyS`, `ArrowDown` | LT / L2 | Yes | Always available |
| `steer_left` | `drive` | `axis` | `KeyA`, `ArrowLeft` | Left Stick | Yes | Always available |
| `steer_right` | `drive` | `axis` | `KeyD`, `ArrowRight` | Left Stick | Yes | Always available |
| `toggle_handbrake` | `drive` | `toggle` | `Space` | B / Circle | Yes | Always available |
| `toggle_retarder` | `drive` | `toggle` | `KeyB` | — | Yes | Always available |
| `gear_up` | `transmission` | `edge` | `Period` | RB / R1 | Yes | Always available |
| `gear_down` | `transmission` | `edge` | `Comma` | LB / L1 | Yes | Reverse-guard rejects Neutral→Reverse while moving > 5 km/h forward (`GameController`) |
| `toggle_low_range` | `transmission` | `toggle` | `KeyL` | — | Yes | Always available |
| `toggle_diff_lock` | `transmission` | `toggle` | `KeyX` | — | Yes | Always available |
| `toggle_awd` | `transmission` | `toggle` | `KeyU` | — | Yes | Disabled on `4x2` drivetrains (`4x2 drivetrain — AWD unavailable`) |
| `horn` | `signals` | `held` | `KeyH` | A / Cross | Yes | Always available |
| `toggle_headlights` | `signals` | `toggle` | `KeyF` | D-Pad Up | Yes | Always available |
| `toggle_wipers` | `signals` | `toggle` | `KeyV` | D-Pad Down | Yes | Always available |
| `signal_left` | `signals` | `toggle` | `KeyQ` | D-Pad Left | Yes | Always available |
| `signal_right` | `signals` | `toggle` | `KeyE` | D-Pad Right | Yes | Always available |
| `toggle_hazards` | `signals` | `toggle` | `KeyZ` | — | Yes | Always available |
| `toggle_doors` | `vehicle` | `toggle` | `KeyG` | — | Yes | Bus only AND `|speedKmh| < 0.5`; hidden on trucks/tractors |
| `toggle_drive_hand` | `vehicle` | `toggle` | `KeyT` | — | Yes | Always available |
| `cycle_camera` | `camera` | `edge` | `KeyC` | Y / Triangle | Yes | Always available |
| `photo_mode` | `camera` | `toggle` | `KeyP` | — | Yes | Always available |
| `toggle_hud` | `camera` | `toggle` | `Shift+H` | — | No | Always available |
| `toggle_pause` | `system` | `edge` | `Escape` | Start / Options | No | Always available |
| `toggle_dev_inspector` | `system` | `toggle` | `F9` | — | No | Always available |

---

## 2. Input Context & Safety State Matrix (`src/engine/InputManager.ts`)

| System State / Event | Context | Throttle / Brake / Steer | Discrete Actions | Guarantee |
| --- | --- | --- | --- | --- |
| Active Driving | `driving` | Live keyboard + touch + tilt + gamepad | Queued & drained once per step; `ev.repeat`, OS modifier chords (`Ctrl`/`Meta`/`Alt`), and `Shift+toggle_hud` ignored | Brake overrides throttle when `brakePriority = true` and `brake > 0.05 && throttle > 0.05`; single-frame multi-`gear_down` tracks simulated gear against reverse guard |
| Main Menu / Pause | `menu` | Forced `0` | Driving actions cleared & ignored; `pollMenuGamepad()` polls Start/B/A/D-pad edges cleanly | Entering `menu` calls `clearAllInputs()` and latches held gamepad buttons so Start never double-fires |
| Garage / Settings / Photo Modal | `modal` | Forced `0` | Driving actions cleared & ignored; `useModalFocusTrap` traps Tab & restores focus on close | Typing inside Garage search or remapping keys never drives vehicle; forbidden keys (`Esc`/`Tab`/`F5`/`F9`/`F11`/`F12`/`Meta`) cannot steal system bindings |
| Editable Target (`<input>`, `<textarea>`, `<select>`, `contentEditable`) | Any | Ignored | Ignored | Focus inside text fields never triggers driving controls |
| `window.blur`, `document.visibilityState !== 'visible'`, or `Meta` release | Any | Cleared immediately (`0`) | Cleared immediately | Alt-Tab, Cmd-shortcut, incoming phone call, or app switch never causes stuck throttle |
| Gamepad Disconnect | `driving` / `menu` | Slot cleared | Both driving & menu edge latches cleared | Reconnecting on any slot 0..3 resumes cleanly without phantom button triggers |

---

## 3. Component State Matrix

| Component | Default / Idle | Active / Engaged | Warning / Danger | Unavailable / Disabled |
| --- | --- | --- | --- | --- |
| Primary CTA (`dr-btn-primary`) | Sandstone `#D5B278` + `#101719` ink | Hover `#E6C892`; focus `2px solid #F0B659` | — | `opacity: 0.45`, `cursor: not-allowed` |
| Desktop HUD Toggle Pill (`dr-pill`) | Slate raised `#1C2629`, `#465357` border | Sandstone tint + `#E6C892` ink (`aria-pressed="true"`) | `danger-on` (`PARK`, `HAZ`): `#7F1D1D` bg + white text | `disabled` (`4x2 AWD`, moving bus `DOORS`) with explanatory `title`; `DOORS` omitted on non-bus |
| Upper-Center Warning Band (`dr-hud-warning-band`) | Hidden (zero height) | Info pill (`dr-sw-update-pending`: `"New build ready — updates cleanly when you pause"`) | Cliff fall red alert, Blocked-driving priority (`Fuel empty` > `Doors open` > `Parking brake on` > `Neutral selected`), Action rejection feedback | Never fabricates internal mechanical failures (internal damage remains OFF) |
| Touch Pedals (`GAS` / `BRAKE`) | Distinct heights (`GAS` tall green-bordered, `BRAKE` shorter red-bordered) | Top-edge `8px` progress bar expands `scaleX(1)` outside thumb occlusion | Simultaneous hold invokes `brakePriority` arbitration (configurable in Settings) | Released individually on `pointerup` / `pointercancel` / `lostpointercapture` / `blur` |
| Circular Touch Steering Wheel | Spoked SVG centered (`0°`), caption `STEER` | Rotates in-place up to `±135°`, live `%` angle readout, seamless `±180°` drag unwrap | — | Alternative schemes: `Buttons` (`68×68`), `Slider`, `Tilt` (+ `Recenter` button) |
| Service Worker Update (`registerServiceWorker.ts`) | Polling every `60s` | Safe checkpoint (`menu`/`paused`): reloads once (`30s` loop guard) | Actively driving (`isSafeToReload() === false`): defers reload + shows non-blocking HUD status pill | Flushes automatically on next pause/menu via `flushPendingSwReload()` |
