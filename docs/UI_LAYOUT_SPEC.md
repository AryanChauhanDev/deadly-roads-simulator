# DEADLY ROADS — Responsive UI Layout & Ergonomics Spec (§24 & §25)

**Version:** `v0.9.5` | **Updated:** 2026-12-20

---

## 1. Layout Architecture Principles

1. **Zero Overlapping Hitboxes**: Every interactive control owns an exclusive screen rectangle across all supported viewports and orientations.
2. **Safe-Area Awareness**: All viewport-edge containers apply `max(<margin>, env(safe-area-inset-*))` for iPhone Dynamic Island, notch, and home indicator clearance.
3. **Touch Target Floor**: Every interactive touch control maintains a minimum bounding box of **`44×44 CSS px`** (`>= 60×80 px` for brake, `>= 66×96 px` for throttle, `>= 116×116 px` for steering wheel).
4. **No Desktop/Mobile Cluster Duplication (While Preserving Narrow Desktop Windows)**: When touch controls are active (`.dr-hud-touch-active` via `forceTouchControls || isTouchDevice`, plus `@media (pointer: coarse)`), `.dr-hud-bottom-row`, `.dr-hud-quick-actions`, and `.dr-hud-left-feed` are hidden while `MobileTouchControls` takes exclusive ownership of top-right `CAM`/`MENU`, bottom controls, and the bottom-center compact speed/gear cluster. Resizing a non-touch desktop browser window (e.g. `820×680`) keeps the full desktop speedometer, gear indicator, minimap, and Menu button visible.

---

## 2. Breakpoint & Spatial Budgets

### A. Desktop (`1280×720` and `1920×1080`)
- **Main Menu**: Left rail `width: min(500px, 41vw)` (`39.1%` measured at `1280×720`), leaving **`60.9%`** of the screen open to the 3D hero truck and mountain vista. Primary CTAs (`Continue Journey`, `Garage`, `Settings`, `Baltal Supply Run`) all sit above the fold.
- **Garage Showroom**: 3-column stage `grid-template-columns: 332px 1fr 330px` with weighted category tab columns (`0.78fr 1fr 0.92fr 1.24fr` at `10.5px`, `tractorsTabClipped: false`). Measured open center 3D turntable at `1280×720`: **`570px` wide (`44.5%`)** with unobscured live rotating vehicle preview.
- **Gameplay HUD (Chase)**:
  - Top-left compact telemetry bar (with non-truncating sandstone distance readout) + single-row top-right action strip.
  - Upper-center reserved warning band (`dr-hud-warning-band`).
  - Middle-left compact minimap (`162px` display width, top-left North compass clear of route labels, smart left/right label placement preventing off-canvas clipping) + mission card.
  - Bottom-right instrument cluster (`width: 296px`, single-line vehicle header).
  - Measured combined opaque HUD footprint on `1280×720`: **`17.1%`** in `standard` profile including active mission cargo card (`< 18.0%` target, reduced from `22.6%`; reduced further in `minimal` profile and in `cab` view where controls collapse into a single `Vehicle controls +` toggle). At `1920×1080`, the top-left telemetry bar fits on one single compact row.

### B. Mobile Landscape (`844×390`, iPhone Pro/17 Landscape Class)
- **Main Menu**: Left rail `width: min(460px, 56vw)` with compact header & utility row; measured `Continue Journey` bottom = `198px`, `Baltal Supply Run` bottom = `309px` — both cleanly above the `390px` fold.
- **Driving HUD + Touch Deck (Measured Verified Coordinates from `v22-qa-metrics.json`)**:
  - Top-Left Telemetry Bar: `x: 12..572.5`, `y: 10..43.7` (`560.5×33.7px`, single-row non-wrapping; `CLIFF EDGE` stays strictly on 1 line even under dual `pres · ren · WebGL2` telemetry, and `ROUTE` displays untruncated `"Baltal Supply Run"`).
  - Top-Right `CAM` + `MENU`: `x: 676.4..834`, `y: 8..52` (`157.6×44px`) — **103.9px clear gap** from top telemetry bar (`0` overlaps).
  - Bottom-Left Zone: `VEH` (`12..56, 288..332`, `44×44px`) + `HORN` (`12..56, 336..380`, `44×44px`) beside rotating circular steering wheel (`64..180, 264..380`, `116×116px`).
  - Bottom-Center Speed/Gear/RPM Cluster: `x: 336..482`, `y: 311..380` (`146×69px`) — **156px gap** from steering wheel and **156px gap** from gear column.
  - Bottom-Right Zone: `PARK` (`638..682, 240..284`, `44×44px`), `G+` (`638..682, 288..332`, `44×44px`), `G-` (`638..682, 336..380`, `44×44px`), `BRAKE` (`690..754, 300..380`, `64×80px`), `GAS` (`764..832, 280..380`, `68×100px`).
  - Expandable `VEH` Drawer: 2-row compact tray (`<= 460px` wide) docked cleanly above the steering wheel (`align-self: flex-start`, mirrored to `flex-end` in Left-Handed mode) — **0 overlaps** with top telemetry or bottom controls.
  - Left-Handed Mirror (`is-left-handed`): Swaps steering cluster to right and pedal/gear cluster to left while preserving center readout and **0 overlaps**.

### C. Mobile Portrait (`390×844`, iPhone Pro/17 Portrait Class)
- **Main Menu Footer**: Desktop keyboard hints (`[Esc] Drive`, `[F9] QA Inspector`) are hidden via `@media (pointer: coarse), (max-width: 900px)` while `Local IndexedDB save · v0.9.5` stays cleanly visible.
- **Top Bar**: Top-left compact telemetry (`x: 12..214`, `202×113.6px`, non-truncating distance `4.39 km` verified inside box) vs top-right `CAM` + `MENU` (`x: 222.4..380`, `157.6×44px`) — **8.4px clear gap, 0 overlap**.
- **Bottom Touch Deck (2-Row CSS Grid `cluster / left right`, mirrored to `cluster / right left` in Left-Handed mode)**:
  - Dismissible Rotate Guidance: `x: 13..377`, `y: 521..579` (`Dismiss` button `>= 44×44px`).
  - Row 1 Centered Speed/Gear Readout: `x: 80..310`, `y: 589..658` (`230×69px`).
  - Row 2 Left: `VEH` + `HORN` (`44×44px` each) above Steering Wheel (`12..128, 718..834`, `116×116px`).
  - Row 2 Right: `PARK` + `G+` + `G-` (`44×44px` each) above `BRAKE` (`60×80px`) and `GAS` (`66×96px`).
  - **Measured Overlaps: `0`** (both right-handed and left-handed portrait mirror).

---

## 3. Touch Control Mechanics (§24.3 & §24.8)

- **Steering Wheel**: Pure circular angular drag (`beginWheelDrag` / `updateWheelDrag`) starting neutral (`0°`) on rim grab (preventing cliff-jerks at 9/3 o'clock), with `±π` seam unwrapping (no snapping across 180°), hub-center horizontal fallback (`dist < 0.26 * radius`) with angle re-anchoring on hub exit, and `±135°` lock clamp rotating the spoked SVG wheel smoothly in place (`transform: rotate(...)`).
- **Per-Pointer Ownership & iOS Event Deduplication**: Native `PointerEvent` streams set a deduplication guard so Safari/Chrome `TouchEvent` duplicates never double-register owners or double-toggle handbrake auto-release on `GAS`. Each active pointer ID owns one control channel via `setPointerCapture` + `lostpointercapture` + `pointercancel` + `blur` + `visibilitychange`. Discrete touch buttons (`G+`, `G-`, `PARK`, `VEH`, `CAM`, `MENU`, drawer controls) trigger immediately on `pointerType === 'touch'` `pointerdown` (suppressing trailing synthetic clicks) so multi-touch taps work reliably while holding `GAS`.
- **Pedal Press Indicators**: Top-edge progress bars (`8px` tall, `transform: scaleX(...)`) sit above the thumb contact point so engagement remains clearly visible under the finger.
