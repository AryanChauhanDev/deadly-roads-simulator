# Milestone 9 — V2.2 Cross-Platform Input, Ergonomic Touch & AAA UI Overhaul (`v0.9.5`)

**Date:** 2026-12-20  
**Branch:** `muse/graphics-ui-overhaul` (code SHA `04d145e`)  
**Live GitHub Pages:** `https://aryanchauhandev.github.io/deadly-roads-simulator/` (`gh-pages` SHA `363e0da`, verified `2026-12-20T07:56:09Z`)  
**Version:** `v0.9.5` (from `v0.9.4` / `f40104a`)  
**Physics boundary:** `src/physics/*` untouched (owned by `muse/vehicle-physics`).

---

## 1. Root Causes Identified in `v0.9.4` Audit

1. **Mobile pedal vs instrument cluster overlap**: Desktop `.dr-hud-bottom-row` stayed visible underneath `MobileTouchControls` pedals on mobile viewports.
2. **Broken circular touch steering & touch-release bug**: Old "wheel" used a linear horizontal drag whose knob slid outside the circle, mixed pointer/touch handlers, and cleared steering when unrelated fingers lifted.
3. **Mobile pause/menu trap**: `.dr-hud-quick-actions` was hidden on mobile without a replacement `MENU` button in `MobileTouchControls`.
4. **Mobile landscape menu clipped primary CTAs**: Header and 5 stat badges consumed 100% of `844×390` height above the fold.
5. **Opaque Garage modal**: Giant centered dialog blocked the 3D showroom turntable behind it.
6. **Input safety & remapping gaps**: No keyboard remapper, no modal input isolation (typing in Garage search leaked keys to vehicle), `blur` didn't clear touch holds, no `visibilitychange` clearing, no deterministic gas+brake arbitration.
7. **Mid-drive service worker reloads**: `registerServiceWorker.ts` reloaded immediately on `controllerchange` even during cliff driving.
8. **Hot-loop 120 Hz visual overhead**: `GameController.ts` ran chunk streaming requests, water animation, sky updates, and per-step `new Vector3()` allocations on every 120 Hz physics substep instead of 60 Hz `visualTick`, and polled `navigator.getGamepads()` repeatedly.
9. **Raw node IDs & Himalayan copy leaks**: Contracts showed `node-baltal-depot → node-summit-village`, non-Himalayan levels showed `Baltal`/`Zoji` copy, and `GameplayHud` rendered `Clear °C` when temperature was undefined.

---

## 2. Substantive Changes Shipped (`v0.9.5`)

- **Authoritative Input System (§24)**:
  - `src/engine/InputActionRegistry.ts`: 24-action single source of truth, vehicle capability predicates (`toggle_doors` bus+stopped, `toggle_awd` non-4x2), conflict-detecting `applyKeyRebind` (`block`/`swap`, preserving secondary bindings and protecting locked system keys including `F9`/`Escape`), per-action `unbindActionKey`, `localStorage` persistence (`dr-keybindings-v1`).
  - `src/engine/InputManager.ts`: Live remapping listener, `InputContext` (`driving`/`menu`/`modal`), editable-target guard (`input`/`textarea`/`select`/`contentEditable`), OS modifier chord guard (`Cmd`/`Ctrl`/`Alt`) + `Shift+H` air-horn guard + macOS `Meta` keyup wipe, `blur` + `visibilitychange` full keyboard+touch wipe, deterministic `brakePriority` arbitration, multi-slot gamepad discovery + disconnect latch cleanup + menu-context gamepad navigation (`pollMenuGamepad()` + context-switch button latch), tilt low-pass + recenter.
  - `src/game/GameController.ts`: Moved chunk requests, water animation, sky updates, and wheel contact sampling to 60 Hz `visualTick`; eliminated hot-loop `Vector3` allocations; cached interior meshes on spawn; primed initial `skySystem.update()` + `updateCamera()` + `scene.render()` BEFORE `scene.whenReadyAsync()` (plus second `scene.render()` after prewarm) and moved `perfGovernor.recordFrame()` BEFORE `scene.render()` so dynamic-resolution scaling changes never wipe a just-rendered WebGL drawing buffer into a dark flash frame; added single-tick multi-`gear_down` reverse guard (> 5 km/h) and `actionFeedback` surface; wired `syncInputContext()`, `setModalInputLock()`, and menu-context gamepad event dispatch (`dr-gamepad-menu-action`).
- **Safe Service Worker Checkpoints (§9)**:
  - `src/pwa/registerServiceWorker.ts`: Defers reload during active driving (`isSafeToReload()`), checks `hadControllerAtLoad && canReloadNow()` before emitting `dr-sw-update-pending` (preventing false permanent banner on first install or inside 30s reload-loop guard), and returns boolean reload outcome from `flushPendingSwReload()`.
- **World-Class Expedition UI & Ergonomic Mobile Controls (§25)**:
  - `src/ui/Icons.tsx`: Original 24×24 stroke SVG icon library (zero emoji) + rotating spoked `IconTouchWheelGraphic`.
  - `src/ui/hudPreferences.ts`: Persisted HUD profile (`minimal/standard/detailed`), `km/h`/`mph`, touch scale/opacity, brake priority, deterministic blocked-driving notices, and level-accurate mission/stop resolution across all 7 levels.
  - `src/ui/useModalFocusTrap.ts`: Accessible modal focus trap (initial focus, `Tab`/`Shift+Tab` cycle, focus restoration to trigger on close) wired into `GarageModal` and `SettingsModal`.
  - `src/ui/MobileTouchControls.tsx`: Neutral-start rotating circular wheel (`beginWheelDrag` = `0°` on rim grab, `±180°` unwrap + hub-crossing angle re-anchor), isolated per-pointer ownership with PointerEvent/TouchEvent double-fire suppression, handbrake-release deduplication, multi-touch `onPointerDown` discrete buttons (`tapAction`), top-right `CAM` + `MENU`, left `VEH` 2-row drawer + `HORN`, bottom-center tabular speed/gear/RPM readout, right `PARK`/`G+`/`G-` + independent `BRAKE` & `GAS` pedals, full Left-Handed mirror in both landscape and portrait, `>= 44×44px` minimum targets (incl. explicit `Dismiss` rotate hint).
  - `src/ui/MainMenu.tsx`, `src/ui/GarageModal.tsx`, `src/ui/SettingsModal.tsx`, `src/ui/GameplayHud.tsx`, `src/ui/ExpeditionBoot.tsx`, `src/ui/Minimap.tsx`, `src/ui/styles.css`, `src/App.tsx`: Unified §25.2 slate-charcoal/sandstone/ivory/alpine-blue token system, root `--dr-ui-scale` (`100%/125%/150%`, `0.85–1.50`), open 3D showroom turntable (`570px / 44.5%` center, non-clipped `TRACTORS 50` tab), interactive keyboard remapper (`H → J → H`, `P → K` Photo Mode, per-action unbind, live HUD keybinding tooltip sync), smart non-clipped Minimap node labels & top-left `N` compass, single-row desktop quick bar (`17.1%` 720p HUD footprint, `< 18.0%` target), narrow desktop non-touch HUD preservation (`820×680`), non-wrapping 1-line `CLIFF EDGE` & untruncated `ROUTE` on `844×390` even under dual `pres · ren` FPS, explicit `READY` uncompleted contract status pills (preserving actual `S`/`A`/`B`/`C` ratings once completed), mobile/coarse-pointer hiding of desktop keyboard footer hints (`[Esc]`/`[F9]`) while retaining `Local IndexedDB save · v0.9.5`, preserved mobile Next Stop distance, and memoized HUD/Minimap.

---

## 3. Verification Summary

- `npm run typecheck`: **PASS**
- `npm run test:unit`: **PASS — 28 files, 1,088/1,088 tests** (up from 454 baseline; +634 real tests)
- `npm run build`: **PASS** (PWA precache 183 entries)
- `node scripts/validate-fleet.mjs`: **PASS** (`150/150` GLBs valid, `48.89 MB`, 1 existing warning on 5 models > 400 KB)
- `node scripts/v22-visual-qa.mjs` (Playwright Chromium + SwiftShader): **0 console errors, 0 page errors, 0 bounding-box overlaps** across Desktop `1280×720` (`hudCoveragePct: 17.1% < 18.0%`, `cargoBadgeText: "READY"`, `passengerBadgeText: "READY"`, `tractorsTabClipped: false`, `photoModeOpenedByRebind: true`), Narrow Desktop `820×680` (`narrowDesktopHudVisible`), `1920×1080`, Mobile Landscape `844×390` (normal, `VEH` drawer, left-handed mirror — all asserting `cliffSingleLine: true`, `routeNotTruncated: true`, `barOverflowPx: 0` including dual `4.9 pres · 4.9 ren · WebGL2` / `4.4 pres · 4.4 ren · WebGL2` telemetry), and Mobile Portrait `390×844` (`kbdHintsHidden: true`, `saveNoteVisible: true`, `portraitLeftHandedSwapped: true`, `portraitStopDistVisible: true`); first-paint 3D menu scenery verified across all 4 viewports.
- `npx playwright test tests/e2e/expedition-boot.spec.ts --project=desktop-chromium`: **2/2 PASSED** (`1.2m`)
- `npx playwright test tests/e2e/deadly-roads.spec.ts --project=desktop-chromium`: **0/2 PASSED** (Test 1 timed out at 150s on Ultra SwiftShader CPU frames; Test 2 expects legacy pre-M3 `garage-select-himachal-sherpa-420` & owner-disabled `recovery-modal`).
- Live GitHub Pages Verification (`2026-12-20T07:56:09Z`): `https://aryanchauhandev.github.io/deadly-roads-simulator/` (`gh-pages` SHA `363e0da`, built from `04d145e`) — HTTP `200` on `/`, `/deadly-roads-simulator/assets/index-x43ttmuW.js` (`containsV095: true`), `/wasm/HavokPhysics.wasm`, `/manifest.webmanifest`, `/sw.js`; Playwright Chromium verified `[data-testid="app-version"] === "v0.9.5"`, `cargoBadge === "READY"`, `passengerBadge === "READY"`, `0` console/page errors, `0` failed/404 requests.
- §25.12 100-Point Rubric (exact 8-category weights): **80 / 100 verified headless** (20 points explicitly withheld pending physical Mac/iPhone 17/gamepad/screen-reader hardware validation and remaining visual/roadmap scope; see `docs/UI_VERIFICATION.md`).

---

## 4. Owner Playtest (Mac & iPhone 17 — Required for Device Truth)

1. **Mac (`1280×720` / Retina)**: Hard-refresh candidate build (`v0.9.5`), verify open 3D Garage Showroom (`Specs | Paint & Cabin | Upgrades`), test Settings → `Controls & Remap` (rebind Air Horn, restore defaults), drive Garuda K-650 & Himachal Sherpa 420 in Chase and Cab views for 2 minutes, and report actual Mac HUD FPS (`pres · ren`) + preset.
2. **iPhone 17 (Safari, Landscape & Portrait)**: Refresh once until `v0.9.5` shows, confirm `Continue Journey` & `Baltal Supply Run` sit above the fold in landscape, drive holding **GAS + rotating steering wheel + opening `VEH` drawer simultaneously**, test `CAM` + `MENU` top-right, test Left-Handed mirror, and report actual iPhone HUD FPS and thumb comfort.
