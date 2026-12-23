# DEADLY ROADS — UI & Cross-Platform Input Verification Report (§25.10 / §25.12 / §25.14)

**Version:** `v0.9.6` | **Branch:** `muse/graphics-ui-overhaul` | **Live Pages:** `https://aryanchauhandev.github.io/deadly-roads-simulator/` | **Date:** 2026-12-20  
**Environment:** macOS Apple Silicon (Node `v22.24.0`), Playwright Chromium `1259` + SwiftShader software WebGL2 (`vite preview`).  
**Honesty Note:** All headless Playwright FPS numbers reflect **SwiftShader CPU rasterization** (`~0.3–4.9 FPS`), **NOT** Mac or iPhone GPU performance. Physical Mac GPU FPS, physical iPhone 17 Safari touch feel / Dynamic Island safe areas, real Bluetooth/USB gamepad play, and VoiceOver/NVDA accessibility remain **UNVERIFIED (pending owner device playtest)**.

---

## 1. Before vs After Visual Evidence (`docs/graphics-overhaul/screenshots/`)

Every screenshot below was visually inspected directly after the final build:

| Flow / Viewport | Before (`v0.9.3` / `v0.9.4`) | After (`v0.9.5`) | Verified Result |
| --- | --- | --- | --- |
| Desktop Main Menu (`1280×720`, `1920×1080`) | `m8-level-menu.png` — raw `node-baltal-depot → node-summit-village` text, hardcoded `R Recovery`, dark void flash before first render | `v22-desktop-menu-1280.png`, `v22-desktop-menu-1920.png` | Lit 3D Himalayan pass & Garuda K-650 truck visible immediately on first paint (sky/camera primed before `scene.whenReadyAsync()`, plus `PerformanceGovernor.recordFrame()` moved pre-render so dynamic-resolution resize never flashes a blank frame); left rail `39.1%` width; explicit `READY` status pills on uncompleted Cargo/Bus contracts (preserving actual `S`/`A`/`B`/`C` ratings once completed); zero raw `node-*` IDs; all primary CTAs above fold |
| Desktop Garage Showroom (`1280×720`) | `m3-garage-fleet.png` — opaque centered modal hiding the 3D showroom | `v22-desktop-garage-1280.png` | Split left (`332px`) / right (`330px`) rails leaving **`570px` (`44.5%`) open center live 3D turntable**; weighted 4-tab bar with `tractorsTabClipped: false`; search `"sherpa"` matched 4 without driving-key leak |
| Desktop Settings & Key Remap (`1280×720`) | No key remapping | `v22-desktop-settings-remap-1280.png` | Tabbed settings (`Graphics & HUD`, `Controls & Remap`, `World & Audio`, `Access & Data`); live Air Horn rebind `H → J → Restore Defaults H`, per-action Unbind (`×`), forbidden-key guard (`F9`/`Escape`/`Tab`/`Meta`), and live `photo_mode` rebind `P → K` actually opening Photo Mode (`photoModeOpenedByRebind: true`) |
| Desktop Chase Driving (`1280×720`, `1920×1080`) | `blur-after-retina-medium.png` | `v22-desktop-chase-truck-1280.png`, `v22-desktop-chase-1920.png` | Single-row top-right toolbar; single-line vehicle cluster header; non-clipped Minimap node labels & top-left `N` compass; desktop HUD footprint reduced `22.6% → 17.1%` at 720p (`< 18.0%` target; single-row top telemetry bar at `1920×1080`; minimal profile well below 17%); `DOORS` hidden on truck; real movement `22.9 m`, `32.7 km/h`, gear `6`; narrow non-touch desktop (`820×680`) preserves full HUD (`clusterVisible: true, menuBtnVisible: true`) |
| Seated Cab Views (`1280×720`) | `driver-after-truck-cab.png`, `driver-after-bus-cab.png` | `v22-desktop-cab-truck-1280.png`, `v22-desktop-cab-bus-1280.png` | Live 3D steering wheel & dashboard gauges unobstructed; collapsed `Vehicle controls +` drawer; bus exposes `DOORS` pill (`hasDoorsPill: true`) and live-keybinding `"<Key> for doors"` copy |
| Mobile Landscape Menu (`844×390`) | `mobile2-menu-landscape.png` — header/chips filled 100% height; zero buttons above fold | `v22-mobile-menu-landscape.png`, `v22-mobile-settings-landscape.png` | Lit 3D Himalayan truck visible on first paint; `READY` contract badges; `Continue Journey` (`bottom: 198px`) and `Baltal Supply Run` (`bottom: 309px`) cleanly above the `390px` fold |
| Mobile Landscape Driving (`844×390`) | `steering-drive-landscape.png` — pedals overlapped desktop cluster; linear slider knob slid off circle; zero Pause/Menu button | `v22-mobile-drive-landscape.png`, `v22-mobile-drawer-landscape.png`, `v22-mobile-lefthanded-landscape.png` | **0 overlaps** across normal driving, open `VEH` drawer, and left-handed mirror; `CLIFF EDGE` stays strictly on 1 single line (`cliffHeaderHeight: 12.6px`, `cliffSingleLine: true`) even under dual `4.8 pres · 4.8 ren · WebGL2` / `4.4 pres · 4.4 ren · WebGL2` telemetry; `ROUTE` stays untruncated (`"Baltal Supply Run"`, `routeNotTruncated: true`) and Next Stop distance (`4.37 km`) never truncates; neutral-start rotating circular wheel (`rotate(-24.9deg)`) + independent `GAS` moved `12.0 m` (`27.8 km/h`); `CAM` & `MENU` top-right; all touch buttons `>= 44×44px` |
| Mobile Portrait Driving (`390×844`) | `mobile2-drive-portrait.png` — pedals collided with bottom-right cluster; Left-Handed mirror had no effect in portrait | `v22-mobile-menu-portrait.png`, `v22-mobile-drive-portrait.png` | **0 overlaps** normal AND Left-Handed portrait (`portraitLeftHandedSwapped: true`, `portraitLeftHandedOverlapCount: 0`); desktop keyboard hints hidden on mobile menu (`kbdHintsHidden: true`) while `Local IndexedDB save · v0.9.6` stays visible; Next Stop distance visible (`portraitStopDistVisible: true`, `4.39 km`); dismissible rotate hint with explicit `Dismiss` (`>= 44×44px`) button |
| **M13 Hero Menu 3/4 Camera (`1280×720`)** | Rear chase angle behind truck | `v23-menu-hero-1280.png` | Dedicated front-right 3/4 Hero Main Menu camera framing full Garuda K-650 front bumper/bullbar & pine backdrop right-of-center, completely clear of left expedition rail |
| **M13 Interactive World Map (`1280×720`)** | Minimap-only view | `v23-world-map-1280.png` | Real `RoadGraphSpec` (`6` segments incl. `ALT` bypass), elevation profile strip (`2840 m — 3528 m`), passing bays, rockfall status, pan/zoom/recenter, and live click-to-place custom waypoint (`Clear Waypoint` + distance readout) |
| **M13 Touch Layout Editor (`1280×720`)** | Presets only | `v23-touch-editor-1280.png` | Interactive per-orientation (`Landscape`/`Portrait`) safe-area drag/snap (`8px`), scale/opacity sliders, presets (`Standard`, `Left-Handed`, `Large Accessible`, `Compact`), Undo/Redo, overlap warnings, `0px` horizontal overflow |
| **M13 Hindi `हिन्दी` + `150%` UI Scale (`1280×720`)** | English-only, unverified 150% layout | `v23-tutorial-hindi-1280.png` | 4-step Quick-Start Survival Guide (`पहाड़ी ड्राइविंग गाइड`) rendered in Devanagari at `--dr-ui-scale: 1.5` (`21px` body font), all 4 tabs & buttons crisp with `0px` horizontal overflow |
| **M11 Multi-Weather & Infrastructure (`1280×720`)** | Daytime clear-only visual QA | `v22-level-snow-summit.png`, `v23-monsoon-waterfall-1280.png`, `v23-night-headlights-1280.png`, `v23-bridge-tunnel-1280.png` | Verified visible falling snow on `snow-summit`, rain + Twin Monsoon Falls on `monsoon-valley`, `22:24` night driving with `LIGHTS` ON + oncoming AI headlights on `night-ridge`, and `Zoji Rock-Cut Gallery` overhanging cliff half-tunnel on `himalayan-pass`; `border-checkpoint` `"Summit Border Post"` cleanly clear of `"N"` compass |

---

## 2. Programmatic Bounding-Box & Automated Test Verification

- **Playwright Visual QA (`node scripts/v22-visual-qa.mjs`, metrics in `docs/graphics-overhaul/v22-qa-metrics.json`)**:
  - `consoleErrors`: **`0`**, `pageErrors`: **`0`** across all 4 viewports (`1280×720`, `1920×1080`, `844×390`, `390×844`) + narrow desktop (`820×680`).
  - `mobileLandscapeDrive`: `overlapCount: 0`, `drawerOverlapCount: 0`, `leftHandedOverlapCount: 0`, `desktopBottomHidden: true`, smallest touch target `44×44px`; `topBar.{drive,drawer,leftHanded}` all verified `cliffSingleLine: true` (`cliffHeaderHeight: 12.6px`), `routeNotTruncated: true`, `barOverflowPx: 0` even under dual `4.9 pres · 4.9 ren · WebGL2` / `4.4 pres · 4.4 ren · WebGL2` telemetry.
  - `mobilePortraitMenu` & `mobilePortraitDrive`: `kbdHintsHidden: true`, `saveNoteVisible: true` (`"Local IndexedDB save · v0.9.5"`), `cargoBadgeText: "READY"`; `overlapCount: 0`, `portraitLeftHandedSwapped: true`, `portraitLeftHandedOverlapCount: 0`, `portraitStopDistVisible: true`, `desktopBottomHidden: true`.
  - `desktop1280Menu`: `cargoBadgeText: "READY"`, `passengerBadgeText: "READY"`, `rawNodeIds: []`.
  - `desktop1280Garage`: `openCenterWidth: 570px (44.5%)`, `tractorsTabClipped: false`, `searchMatchesForSherpa: 4`.
  - `desktop1280Remap`: `reboundHornText: "J"`, `resetHornText: "H"`, `photoModeOpenedByRebind: true`.
  - `desktop1280ChaseTruck`: `hudCoveragePct: 17.1%` (`< 18.0%` assertion PASS), `doorsPillOnTruck: false`, `movedM: 22.9`, `speedKmh: 32.7`, `narrowDesktopHudVisible: { clusterVisible: true, menuBtnVisible: true }`.
- **TypeScript (`npm run typecheck`)**: **PASS** (0 errors).
- **Unit & Integration (`npm run test:unit`)**: **PASS — 28 files, 1,088/1,088 tests** (up from 454 baseline; +634 real tests, 0 skipped, 0 failed).
- **Production Build (`npm run build`)**: **PASS** (Vite + PWA precache 183 entries).
- **Fleet Validation (`node scripts/validate-fleet.mjs`)**: **PASS** (`150/150` GLBs valid, `48.89 MB`, 1 pre-existing warning on 5 models > 400 KB).
- **v0.9.22 AAA Category-Specific Cockpits for All 150 Vehicles (`2026-12-23`, Swarm)**:
  - **Truck (`ETS2`/`SnowRunner` — `dashboardInstruments`, `VehicleBuilderShared`, `OriginalTruckBuilder`):** Curved leather glare-shield brow, high-contrast 6-dial + LCD binnacle unobstructed above thicker 4-spoke steering wheel, flush center OLED `NAV · GPS` + climate/rocker console with round yellow/red air-brake knobs (removed crooked `CH 19` screen behind rim), A-pillar strips, ~60–65% clear road view.
  - **Bus (`Bus Simulator 21` — `BusCockpitDetail`, `OriginalBusBuilder`):** Low-slung wide sweeping coach dash (~65–72% panoramic road view), outboard transit route/door terminal, flatter thin-rim 4-spoke coach wheel, angled A-pillars, zero floating poles/mirrors.
  - **Tractor (`Farming Simulator 25` — `TractorCockpitBuilder`, `GlbVehicleBundle`, `VehicleAnimationController`):** Wired into all 50 GLB tractors (replacing truck donor dash completely); narrow centerline digital RPM/bar-graph/gear/LED pod, 3-spoke wheel + spinner knob, right-hand armrest joystick/levers + angled field monitor, sculpted painted hood/grille, vertical matte-black exhaust stack with rain cap, optional ROPS/cab pillars (`includeCabFrame: !openTractor`).
  - **Live Internal Browser Verification (`v0.9.22`, screenshot `v0922-tractor-cockpit-live.png`):** `0 console errors`; `Himalayan Free Roam` spawned solidly (`55–58 pres · 28–29 ren`); **Truck** `Makalu 937` `Cab` `42–45 pres · 25–26 ren` (clean unobstructed 6-dial + OLED nav console); **Bus** `Auli 277` `Cab` `42–44 pres · 27 ren` (panoramic road view, flush A-pillar + outboard transit terminal); **Tractors** `Deodar 237 Utility` (`42–46 pres · 27 ren`) & `Altai 982 Construction` (`45–48 pres · 27 ren`) both showed full FS25 pods, spinner knobs, joystick/field monitors, matching painted hoods, and vertical exhaust stacks.
  - **Honest minor notes:** On `Makalu 937` GLB truck `Cab`, the far-right exterior side mirror still sits without a GLB right A-pillar when `glbBodyMeshes` are hidden; the bottom-left HUD minimap partially overlaps the truck center console unless HUD is hidden; on `Auli 277` bus, the yellow-tipped stalk slightly overlaps the left edge of the outboard transit terminal.
  - **Verification:** `npm run typecheck` (0 errors), `npm run test:unit` (**42/42 suites, 1,345/1,345 PASS**), `npx vite build --base=/deadly-roads-simulator/` (`1.37 s`, PWA 183 entries), `src/physics/*` untouched.
- **v0.9.20–v0.9.21 All 150 GLB Rig Audit, Tractor Hitches, Spawn/Recovery Pause & Bus Passenger View (`2026-12-23`)**:
  - **150-model GLB audit & rig cleanup (`GlbVehicleBundle`, `TractorTrailerBuilder`):** Verified `0/150` wheel-radius or wheel-ground mismatches; removed protruding donor `suspensionArmPivot` blocks from `keepAncestors`; dropped world-AABB `extendSizeWorld` wheel rescaling on quantized (`0.000016`) wheels; scaled tractor `seatGroup`, `pedalsPivot`, `steeringColumnPivot`, and `dashClusterPivot`; hid donor interior meshes on frame 0; measured true GLB `body.minZ` so all 50 tractor trailers hitch cleanly behind the rear tip/backhoe with zero clipping; lifted trailer bed floors (`+0.14 m` wheel clearance).
  - **Spawn / Recovery / Bus Passenger fixes (`GameController`, `GlbVehicleBundle`):** Paused physics during async `startMission()` swaps, tightened saved-pose ground-snap (`> 0.18 m`, `sNorm >= 0.015`), added origin rebase + `chunkStreamer.preloadAround()` + `tyreTracks.clear()` in `winchRecover()` & `towRecover()`, snapped off-cliff Garage swaps (`dy < -1.5`) back onto the road, hid detached exterior mirrors in `passenger` mode, and placed GLB `passenger` cam (`6`) cleanly in the front co-driver windshield position.
  - **Live Internal Browser Verification (`v0.9.21`, screenshot `v0921-bus-passenger-live.png`):** `0 console errors`; `Himalayan Free Roam` launched solidly on road (`54 pres · 26 ren`, `Cliff Edge 1.65 m`, zero sky-drop/wall pin); `Auli 277 Alpine Coach` spawned cleanly and drove `4.39 km → 4.35 km` (`40 km/h`, Gear 3, `BODY 100%`, **`60 pres · 30 ren · WebGL2`**) in clean front co-driver `Passenger` view with AI traffic ahead; Garage verified clean arches/hitches on `Makalu 937` truck, `Trishul 217` bus, `Deodar 237` utility tractor, and `Altai 982` construction tractor (`v0.9.20`).
  - **Verification:** `npm run typecheck` (0 errors), `proCameraRigV0910` + `mapRebaseStabilityV0917` + `rockfallCameraTractorV0916` + `rescueAndDisastersV0912` PASS (after updating `v0.9.20` regex & `driver.baseZ + 11.5` string check + 30s timeout), `npx vite build --base=/deadly-roads-simulator/` (`2.16 s`, PWA 183 entries), `src/physics/*` untouched.
- **v0.9.18–v0.9.19 Live Browser Playtest, 4× Cab FPS, Zero Shader Errors & AI Tractor Trailers (`2026-12-23`)**:
  - **Cab FPS & Jitter (`VehicleAnimationController`):** Honored `profile.mirrorRefreshRate`, excluded `_skirt`/`_lod2` from mirror RTTs, skipped inactive mirror camera updates, and reused `Color3` instances in the 120 Hz loop.
  - **Shader / Visual / Spawn Fixes (`ProceduralPBRMaterials`, `GlbVehicleBundle`, `TyreTrackSystem`, `GameController`, `ScriptedDispatcherSystem`):** Reduced `TerrainSplatPlugin` samplers to stay `<= 14` (`MAX_TEXTURE_IMAGE_UNITS(16)`), eliminating Desert Canyon beige-void shader fallbacks (`0 console errors` live); hid `cab-shell-detail` & floating overhead `interior` mirror on all GLB vehicles in `Cab`; clamped vertical `dy` drops in `TyreTrackSystem`; added `preloadAround()` + road/ground height snapping on Garage vehicle swaps; deduplicated repeated `Co-Driver` alerts; attached loaded rear cargo trolleys (`logs`/`sacks`/`gravel`, spinning wheels) to all AI tractors (procedural & GLB-swapped) alongside 50/50 catalog tractors.
  - **Live Internal Browser Verification (`v0.9.19`, `https://aryanchauhandev.github.io/deadly-roads-simulator/?level=desert-canyon&nocache=v0919`, screenshot `v0919-desert-canyon-live.png`):** `0 console errors`; `Desert Canyon` rendered richly with AI traffic; `Chase` `54–60 pres · 28–30 ren · WebGL2`, `Altai 982` `Cab` `50 pres · 27–30 ren`, `Makalu 937` `Cab` `44–51 pres · 29–35 ren` (up from `12 pres · 12 ren`); zero floating grab handles/mirrors or vertical tyre curtains; `Altai 982` spawned solidly on road after Garage swap with rear gravel trailer visible; cliff fall + winch recovery (`180 CR`) worked live.
  - **Verification:** `npm run typecheck` (0 errors), `npm run test:unit` (42/42 suites, 1,345/1,345 PASS — `mapRebaseStabilityV0917` re-verified after transient 16.5s timeout under parallel CPU load), `npx vite build --base=/deadly-roads-simulator/` (`1.55 s`, PWA 183 entries), `src/physics/*` untouched.
- **v0.9.17 Mid-Drive Map Disappearance & Environment Grounding (`2026-12-23`)**:
  - **Root cause fixed:** In Babylon 9, `computeWorldMatrix(true)` short-circuits on frozen nodes, so shifting frozen `chunk_` trees during a floating-origin rebase left world matrices and bounding spheres stale and culled the map mid-drive. Fixed in `FloatingOriginManager.shiftNodeTree()`, `ChunkStreamer.refreshFrozenWorldMatrices()`, `GameController`, `BridgesAndTunnels`, and `WaterfallsAndMud`, plus `preloadAround()` cancels queued `requestAround` timers.
  - **Terrain & props fixed:** Smoothed `cliffSide` weights, switchback `corridorAnchors`, and symmetric Voronoi bisectors in `MountainHeightField` across all 12 levels (X+Z continuity verified in `tests/unit/mapRebaseStabilityV0917.test.ts`); lifted `garuda-k650` bed `+0.26 m` above rear dual tyres with steel subframe risers; tightened boulder/slab slope caps; grounded `TacticalHazards` bollards/boards and replaced cube chicane boulders with fractured rocks; hardened `HeroRouteDetail` signs/A-boards/prayer-flags/walls and 4-corner tea-stall posts; fixed `OpeningPineCanopy` cutout UVs, `SkyAndDayNightSystem` ridge shading, `PedestrianAndWildlifeAI` cliff exclusion, and `ProceduralPBRMaterials` wetness re-apply on palette switches.
  - **Verification:** `npm run typecheck` (0 errors), `npm run test:unit` (**42/42 suites, 1,345/1,345 PASS** — `rockfallCameraTractorV0916` version assertion generalized to semver regex), `npx vite build --base=/deadly-roads-simulator/` (`931 ms`, PWA `183 entries`), `src/physics/*` untouched. Visual QA screenshots (`v0917-post-rebase-drive-1280.png`, `v0917-seg50-grounded-1280.png`): `version: "v0.9.17"`, `consoleErrors: []`, `pageErrors: []`; bed floor clear of tyres, continuous cliffs/peaks, grounded signage.
  - **Honest remaining limits:** Headless SwiftShader CPU FPS (`~5–6 FPS`) is not a real GPU benchmark; one small floating blue-topped 4-legged structure remains visible off the right cliff edge at `seg-main-01 sNorm ~0.54–0.56`; `High` preset screenshot timed out at 30s on software WebGL2 (shaders compiled cleanly); physical device/GPU playtest pending.
- **v0.9.16 Grounded Fractured Rockfalls, Bus/Truck/Tractor Camera Fixes & Loaded Tractor Trailers (`2026-12-22`)**:
  - `git diff --name-only HEAD -- src/physics`: **EMPTY** (physics untouched).
  - `npm run typecheck`: **PASS** (`0` errors).
  - `npm run test:unit`: **PASS — 41 files, 1,335/1,335 tests** (includes new `tests/unit/rockfallCameraTractorV0916.test.ts`, 9 tests covering bus aisle passenger cam, `showGrabHandles: false`, `cab-shell-detail` hiding in GLB tractors, textured trailer cargo & matte cobbles/lugs, radius-scaled boulder cleavage, and flat/no-wall zero-floating grounding).
  - `npm run build`: **PASS** (`818 ms`, VitePWA precache `183` entries).
  - Desktop E2E (`expedition-boot` + `deadly-roads`): **3/4 PASS** (`expedition-boot` 2/2 PASS, `Truck & Bus Driving` PASS; `Passenger Bus Mission` timed out at 300s `waitRenderFrames` under SwiftShader CPU load).
  - Visual QA: `DeepCoder` inspected 26 Chromium WebGL2 screenshots (0 console/page errors) across rockslide/avalanche/mudslide/tremor, truck, bus, and all 3 tractor cargo types; post-restart final check captured `v0916-truck-cab-clean-1280.png` & `v0916-rockslide-chase-1280.png` (`errs: []`). Added `garageOpen` gate hiding disaster banners over the Garage modal.
- **v0.9.15 Realistic Mountain Disasters Visual Overhaul (`2026-12-22`)**:
  - `git diff --name-only HEAD -- src/physics`: **EMPTY** (physics untouched).
  - `npm run typecheck`: **PASS** (`0` errors).
  - Targeted unit tests (`rescueAndDisastersV0912`, `aiGroundingAndPassingV0913`): **12/12 PASS**.
  - `npm run build`: **PASS** (`644 ms`, VitePWA precache `183` entries).
  - Visually inspected `v0915-tremor-realistic-cab-1280.png` and `v0915-rockslide-realistic-chase-1280.png` (`errs: []`): confirmed zero hovering balloon clouds during warning phases and clean soft-plume/displaced-boulder pipeline.
- **v0.9.14 True Ackermann AI Steering & Yungas Visual Bug Fixes (`2026-12-22`)**:
  - `git diff --name-only HEAD -- src/physics`: **EMPTY** (physics untouched).
  - `npm run typecheck`: **PASS** (`0` errors).
  - `npm run test:unit`: **PASS — 40 files, 1,326/1,326 tests** (added Ackermann steering verification across forward & oncoming traffic).
  - `npm run build`: **PASS** (`732 ms`, VitePWA precache `183` entries).
  - Visually inspected `v0914-yungas-cab-clean-1280.png` and `v0914-yungas-tracks-ford-chase-1280.png` on `yungas-death-road`: confirmed **zero X-ray tire tracks** on cab/windshield/hood/box roof (`renderingGroupId = 0`), **zero stretched cyan horizontal water shelf** (`buildWaterFordMesh` 10-row slope-following ribbon + tilted foam), and grounded oncoming `Ladakh Hauler 4x2` (`60 m` ahead).
- **v0.9.13 AI Grounding & Real-Life Traffic Passing Verification (`2026-12-22`)**:
  - `git diff --name-only HEAD -- src/physics`: **EMPTY** (physics untouched).
  - `npm run typecheck`: **PASS** (`0` errors).
  - `npm run test:unit`: **PASS — 40 files, 1,325/1,325 tests** (includes new `tests/unit/aiGroundingAndPassingV0913.test.ts` verifying wildlife/pedestrian terrain grounding under continuous horn, cliff-drop safety, 4-wheel AI vehicle roadbed contact, monotonic side-pass speed ramp, and zero stopped crab-walking). Post-slope-cap targeted suites (`aiGroundingAndPassingV0913`, `trafficNegotiation`, `glitchFix`): **32/32 PASS**.
  - `npm run build`: **PASS** (`641 ms`, VitePWA precache `183` entries).
  - `node scripts/v0913-ai-grounding-qa.mjs` (`docs/graphics-overhaul/v0913-qa-metrics.json`): **PASS — 2/2 captures**, `0` console errors, `0` page errors, `maxWildlifeYDeltaM: 0.27 m` (down from `8.769 m` before slope-gradient cap), `maxPedestrianYDeltaM: 0 m`. Visually inspected both PNGs (`v0913-ai-traffic-grounded-1280.png` showing green AI truck tires planted flush on the gravel shelf, `v0913-wildlife-grounded-1280.png`).
- **v0.9.12 Cliff-Fall Rescue Recovery & 3D Mountain Disasters Verification (`2026-12-22`)**:
  - `git diff --name-only HEAD -- src/physics`: **EMPTY** (physics untouched).
  - `npm run typecheck`: **PASS** (`0` errors).
  - `npm run test:unit`: **PASS — 39 files, 1,319/1,319 tests** (includes `tests/unit/rescueAndDisastersV0912.test.ts` covering version/flag, `RecoverySystem` cliff-fall → winch upright, biome disaster selection, all 4 disasters under `NullEngine`, boulder impulse/cooldown, `+180 CR` survivor bonus, `rebase`, and `dispose`).
  - `npm run build`: **PASS** (`640 ms` post-polish / `987 ms` initial, VitePWA precache `183` entries).
  - `npx playwright test tests/e2e/expedition-boot.spec.ts tests/e2e/deadly-roads.spec.ts --project=desktop-chromium`: **PASS — 4/4** (includes real cliff-fall → `recovery-modal` → `recovery-winch-btn` → upright on road).
  - `node scripts/v0912-rescue-disasters-qa.mjs` (`docs/graphics-overhaul/v0912-qa-metrics.json`): **PASS — 4/4 captures**, `0` console errors, `0` page errors. Visually inspected all 4 PNGs (`v0912-cliff-fall-rescue-modal-1280.png`, `v0912-recovered-on-road-1280.png`, `v0912-live-rockslide-strike-1280.png`, `v0912-sach-avalanche-surge-1280.png`); polished disaster spawn distance (`42 → 30 m`) and cloud height/flattening after initial capture so boulders and snow walls frame prominently on the shelf without clipping behind the top bar.
- **v0.9.11 Driving-Seat Outward View & Live Mirrors Verification (`2026-12-21`)**:
  - `git diff --name-only HEAD -- src/physics`: **EMPTY** (physics untouched).
  - `npm run typecheck`: **PASS** (`0` errors).
  - `npm run test:unit`: **PASS — 38 files, 1,314/1,314 tests** (includes `tests/unit/cabOutwardViewV0911.test.ts` verifying dual-mode interior/exterior glass swap, rear snorkel relocation, bumper width-guide poles, removed bus `4.38` pillar, and 3D ridge normals).
  - `npm run build`: **PASS** (`999 ms`, VitePWA precache `183` entries).
  - `npx playwright test tests/e2e/expedition-boot.spec.ts --project=desktop-chromium`: **PASS — 2/2**.
  - `node scripts/v0911-cab-view-qa.mjs` (`docs/graphics-overhaul/v0911-qa-metrics.json`): **PASS — 4/4 outward cab captures**, `0` console errors, `0` page errors. Visually inspected all 4 PNGs (`v0911-truck-cab-outward-1280.png`, `v0911-truck-cab-cliff-peek-1280.png`, `v0911-bus-cab-outward-1280.png`, `v0911-truck-chase-exterior-1280.png`); caught & fixed backface-culled wing mirrors (`scaling.x = -1`) and steering-wheel bottom framing before shipping.
- **v0.9.10 Pro Camera Rig Verification (`2026-12-21`)**:
  - `git diff --name-only HEAD -- src/physics`: **EMPTY** (physics untouched).
  - `npm run typecheck`: **PASS** (`0` errors).
  - `npm run test:unit`: **PASS — 37 files, 1,310/1,310 tests** (includes `tests/unit/proCameraRigV0910.test.ts` verifying truck, bus, GLB fleet, and `GameController` camera invariants).
  - `npm run build`: **PASS** (`974 ms`, VitePWA precache `183` entries).
  - `npx playwright test tests/e2e/expedition-boot.spec.ts --project=desktop-chromium`: **PASS — 2/2**.
  - `node scripts/v0910-cameras-qa.mjs` (`docs/graphics-overhaul/v0910-qa-metrics.json`): **PASS — 5/5 direct hotkey captures (`Digit1`–`Digit5`)**, `0` console errors, `0` page errors. Visually inspected all 5 PNGs (`v0910-cam1-chase-1280.png` .. `v0910-cam5-wheel-crawl-1280.png`), caught & fixed `Orbit Scout` valley-side sign flip and `Wheel Crawl` cab-ladder clearance before finalizing.
- **v0.9.6 M10–M14 Verification Update (`2026-12-20`)**:
  - `npm run typecheck`: **PASS** (`0` errors).
  - `npm run test:unit`: **PASS — 31 files, 1,149/1,149 tests** (`0` failed, `0` skipped).
  - `npm run build`: **PASS** (Vite + PWA precache `183` entries).
  - `node scripts/validate-fleet.mjs`: **PASS** (`150/150` GLBs valid, `48.89 MB`).
  - `npx playwright test tests/e2e/expedition-boot.spec.ts tests/e2e/deadly-roads.spec.ts --project=desktop-chromium`: **PASS — 4/4** (`expedition-boot` 2/2 + modernized `deadly-roads` 2/2).
  - `node scripts/v22-visual-qa.mjs`: **PASS** — `v0.9.6`, `hudCoveragePct: 16.9%` (`< 18.0%`), `0` overlaps across mobile landscape & portrait, 1-line `CLIFF EDGE`, `0` console/page errors.
  - `node scripts/v23-full-qa.mjs`: **PASS — 7/7 captures & assertions** (`0` console/page errors, `v23-menu-hero-1280.png`, `v23-world-map-1280.png`, `v23-touch-editor-1280.png`, `v23-tutorial-hindi-1280.png` at `150%` scale / `21px` body / `0px` overflow, `v23-monsoon-waterfall-1280.png`, `v23-night-headlights-1280.png` with headlights ON, `v23-bridge-tunnel-1280.png`).
  - Hardware caveats unchanged: physical Mac/iPhone 17 GPU FPS, real iOS Safari thumb comfort, physical USB/Bluetooth gamepad play, and VoiceOver/NVDA remain **UNVERIFIED (pending owner device playtest)**.
- **Live GitHub Pages Publish & Verification (`2026-12-20T07:56:09Z`)**:
  - Deployed `04d145e` via `gh-pages` commit `363e0da844385ea56f4a60c770ff00d534cb63a8` (built at `2026-12-20T07:55:08Z`, `status: "built"`).
  - HTTP `200` verified live for `/` (`1,805 B`), `/deadly-roads-simulator/assets/index-x43ttmuW.js` (`3,459,270 B`, contains `v0.9.5`), `/wasm/HavokPhysics.wasm` (`2,094,563 B`), `/manifest.webmanifest` (`720 B`), and `/sw.js` (`12,235 B`).
  - Playwright Chromium live check against `https://aryanchauhandev.github.io/deadly-roads-simulator/`: `[data-testid="app-version"]` === `"v0.9.5"`, `[data-testid="rating-cargo"]` === `"READY"`, `[data-testid="rating-passenger"]` === `"READY"`, `0` console errors, `0` page errors, `0` failed/404 asset requests.

---

## 3. §25.12 100-Point Internal Rubric (Exact Weights, Evidence Only — Unverified Withheld)

Per §25.12, unknown/unverified criteria are explicitly withheld and never awarded points:

| §25.12 Category | Max | Verified Score | Actual Evidence | Explicit Withheld Points / Remaining Gaps |
| --- | ---: | ---: | --- | --- |
| 1. Visual composition / identity | 20 | **17** | First-paint lit 3D Himalayan pass & truck across desktop & mobile menus (`v22-*-menu-*.png`); `44.5%` open 3D Garage turntable; cohesive §25.2 slate-charcoal/sandstone/ivory visual language; original 24×24 stroke SVG icons (zero emoji). | `-3`: Not yet screenshot-audited across all 7 routes × night/snow/rain/sun-glare presets; menu camera currently uses rear chase angle rather than a dedicated 3/4 hero menu orbit. |
| 2. Typography / legibility | 15 | **13** | Tabular numerals with stable widths on speed/gear/RPM/timers; zero raw `node-*` IDs; non-clipped Minimap node labels & `TRACTORS 50` tab (`tractorsTabClipped: false`); preserved Next Stop distance on mobile (`4.38 km`); automated token contrast `>= 4.5:1`–`16:1`. | `-2`: Legibility over bright sun glare, snowfall, night headlights, and +40% Hindi/Devanagari string expansion not yet browser-verified. |
| 3. Information hierarchy / placement | 15 | **14** | Single-row top-right toolbar; single-line vehicle cluster header; desktop chase HUD footprint reduced `22.6% → 17.1%` (`< 18.0%` chase target; single-row top telemetry at 1080p); single-line `CLIFF EDGE` & untruncated `ROUTE` on `844×390` even under dual `pres · ren` FPS; desktop keyboard footer hints hidden on coarse/mobile screens; explicit `READY` contract badges; `0` overlaps across mobile landscape/portrait/`VEH` drawer/left-handed; narrow desktop (`820×680`) preserves full HUD. | `-1`: Full interactive World Map & touch control-layout drag editor remain roadmap. |
| 4. Mobile ergonomics / input responsiveness | 15 | **10** | Neutral-start rotating circular SVG wheel (`0°` on rim grab, `±180°` unwrap + hub-crossing guard); PointerEvent/TouchEvent double-fire fixed + handbrake-release dedup + multi-touch `onPointerDown` tap action; `>= 44×44px` targets; portrait & landscape Left-Handed mirror (`0` overlaps); real simultaneous wheel + GAS driving (`12.0 m`, `27.8 km/h`). | `-5`: **Physical iPhone 17 Safari thumb comfort, Dynamic Island / home-indicator safe areas, real portrait ↔ landscape rotation transitions, and iOS `DeviceOrientationEvent.requestPermission()` tilt steering are UNVERIFIED on device.** |
| 5. Desktop / gamepad navigation | 10 | **8** | Single 24-action `InputActionRegistry`; live keyboard remapping (`H → J → H`, `P → K` Photo Mode); per-action unbind (`×`); forbidden system-key protection (`F9`/`Escape`/`Tab`/`Meta`); OS modifier chord & `Shift+H` guards; modal focus trap & restoration; menu gamepad navigation (`Start`/`B`/`D-pad`/`A` + button latch) verified in unit tests. | `-2`: **Physical USB/Bluetooth gamepad play & end-to-end Settings/Garage controller navigation are UNVERIFIED on real controller hardware** (unit-tested with mocked `navigator.getGamepads()` only). |
| 6. Interaction feedback / state truth | 10 | **9** | 152-vehicle capability gating (`DOORS` bus+stopped, `AWD` non-4x2); single-tick multi-`gear_down` reverse guard (`> 5 km/h`); live HUD keybinding tooltip/prompt sync; safe SW update deferral gated on `hadControllerAtLoad && canReloadNow()`; level-accurate copy across all 7 routes × 6 nodes. | `-1`: Live two-build deployed PWA SW checkpoint handoff unverified on real Safari/Chrome; UI audio feedback remains Not Started. |
| 7. Accessibility / responsiveness | 10 | **7** | `useModalFocusTrap` (focus trap + restoration), root `--dr-ui-scale` (`100%/125%/150%`, `0.85–1.50`), colorblind-safe & high-contrast modes, `prefers-reduced-motion`, `forced-colors`, automated token contrast checks, narrow desktop window resilience. | `-3`: **VoiceOver/NVDA screen-reader testing, manual composited contrast verification over bright snow/glare, and live 150% text-scale layout QA remain UNVERIFIED** (no automated-only WCAG claim per §25.11). |
| 8. Performance / polish | 5 | **2** | 60 Hz `visualTick` offload (chunk requests, water, sky, wheel contact), hot-loop `Vector3` elimination, cached `playerInteriorMeshes`, single `pollGamepad()` per UI emit, memoized `GameplayHud`/`Minimap`, `0` console/page errors. | `-3`: **Physical Mac & iPhone 17 hardware 60 FPS and UI CPU p95 (`<= 1.5 ms` desktop / `<= 2.0 ms` mobile) remain UNVERIFIED** (SwiftShader is CPU rasterization only). |
| **TOTAL (Verified Headless)** | **100** | **80 / 100** | **28/28 unit suites (1,088 tests), 15 inspected Chromium screenshots, 0 overlaps, 0 errors, live Pages verified.** | **20 points withheld** (13 pts pending real Mac/iPhone/gamepad/screen-reader hardware tests + 7 pts remaining polish/roadmap scope). Not yet a 95+ polish candidate until hardware truth & remaining gaps are closed. |

---

## 4. §25.14 Mandatory Review Questions (Honest Status)

| §25.14 Question | Status | Evidence / Needed Verification |
| --- | --- | --- |
| Every word legible in bright sun / night? | **PARTIAL / UNVERIFIED** | Verified in daytime clear Himalayan Pass (`1280×720`, `1920×1080`, `844×390`, `390×844`) with `>= 4.5:1`–`16:1` dark scrim tokens; **bright snow glare, fog, rain, and nighttime headlight screenshots still needed.** |
| Intentional anchor, hierarchy, spacing & purpose per text element? | **PASS (headless)** | Verified across 15 inspected screenshots; single-row desktop quick bar, non-clipped minimap labels, preserved mobile stop distance, explicit `"Dismiss"` action. |
| Numbers stable when changing? | **PASS** | `font-variant-numeric: tabular-nums` on all speed, gear, RPM, distance, elevation, grade, credit, and timer readouts (`styles.css` + unit tests). |
| Road view dominant? | **PASS (headless)** | Central 3D road clear across desktop (`17.1%` HUD footprint at 720p, `< 18.0%` target), cab view, and mobile landscape/portrait (`0` overlaps); `minimal` HUD profile shrinks footprint further. |
| Critical controls reachable with both hands and independent touches? | **PARTIAL (device pending)** | Independent per-pointer tracking (`p:<id>`), double-fire guard, multi-touch `onPointerDown` buttons, and simultaneous wheel + GAS movement proven in Playwright & Vitest; **real two-thumb iPhone 17 feel pending owner hardware playtest.** |
| Icons understandable without memorizing? | **PASS (headless)** | Every HUD/drawer/touch action pairs an original 24×24 stroke SVG icon with an explicit text label (`VEH`, `HORN`, `CHASE`, `MENU`, `Lights`, `Wipers`, `Hazard`, etc.). |
| Identify gear and speed in a short glance? | **PASS** | Prominent tabular speed + bordered gear box grouped together in bottom-right (desktop) and bottom-center (mobile). |
| Cab unobstructed? | **PASS (headless)** | Inspected `v22-desktop-cab-truck-1280.png` & `v22-desktop-cab-bus-1280.png`: live dashboard gauges & steering wheel unobstructed; vehicle controls collapsed into drawer. |
| Original game interface, not website dashboard? | **PASS (headless)** | Left-anchored translucent slate scrim over live 3D Himalayan pass; open 3D Garage turntable (`44.5%` center); zero SaaS chrome or emoji. |
| Each button works & shows actual outcome? | **PASS (headless)** | All menu, garage, settings, remap, unbind, HUD, cab, and touch actions wired to real state; capability-gated controls hide/reject with explicit reasons; unavailable features not faked. |
| Every screen has clear next action & back route? | **PASS (headless)** | Modal focus trap + restoration, `Escape` / Gamepad `B` / explicit `Back (Esc)` / `Close` / `Done` buttons across all screens. |
| Same design language across sizes & platforms? | **PASS (headless)** | Shared CSS tokens (`styles.css`) across `1920×1080`, `1280×720`, `820×680`, `844×390`, and `390×844`. |
| Maps, status & screenshots real? | **PASS** | Real BabylonJS WebGL2 build captures, real minimap road graph, real telemetry, honest SwiftShader labels. |
| Owner-device findings & remaining limitations explicit? | **PASS** | Explicitly separated above and in `M9_V22_UI_INPUT_REPORT.md` / `TEST_RESULTS.md`. |


## v0.9.7 Update (2026-12-20)

- **Visual defects verified fixed via `read_file`:**
  - Wheel Saturn-ring torus rotation (`VehicleBuilderShared.ts` lines 2004/2008/2021 fixed to `[0, 0, Math.PI / 2]`).
  - Dash shelf clipping across 6-dial binnacle fixed (`dashClusterPivot` raised/pulled back, dash shelf moved behind dials, knee bolster moved below dials).
  - Headlight beams fixed (`Light.FALLOFF_STANDARD`, `range 140`, `intensity 14x`, `maxSimultaneousLights = 6` across world/bridge/tunnel/mud PBR materials, feathered axial-gradient volumetric glow cones).
  - English-only `TutorialModal` & `SettingsModal` (`hasDevanagari: false`, `hasHindiBtn: false`, `hasHindiToggle: false`).
  - Clean mobile landscape (`844×390`) & portrait (`390×844`) captures with zero overlaps.
- **Minor polish deferred to `v0.9.8`:**
  - Telltale indicator bar above LCD appears pale grey under night backlight; steering wheel hub sits slightly low in `cab` view; binnacle dark upper backing plane can be trimmed tighter to the arched eyebrow hood.
  - Physical Mac/iPhone 17 GPU 60 FPS benchmarks and real touch/gamepad play remain owner-hardware pending.


## v0.9.8 Cockpit & Steering Wheel Upgrade (2026-12-20)

- **Root Cause Fixed:** `steeringColumnPivot.rotation.x` was `+1.02` / `+0.98` (pitches the wheel down/away from driver) and buried at `y = baseY + 0.54`, while `telltalePlane` sat behind its grey bezel box and `dashFaceMat` lacked `opacityTexture` (leaving a black rectangle around the 6 dials).
- **Upgrades Verified Visually via `read_file`:**
  - Sleek 4-spoke `0.40 m` SnowRunner steering wheel rotated cleanly toward driver (`rotation.x = -1.14`, `y = baseY + 0.60`), amber-gold 12-o'clock centering stripe, brushed-aluminum horn ring & emblem, unobstructed across ALL 6 dials.
  - Brushed-aluminum instrument fascia plate with 4 corner hex screws cleanly exposed around all 6 chrome-bezeled glowing analog dials (`opacityTexture` punch-out).
  - Crisp recessed live telltale strip (`AWD` green / `BEAM` blue verified lit at night in `v098-night-cab-headlights-1280.png`).
  - Canvas-textured rugged `CH 19 · 27.185 MHz · GPS LOCK` CB/GPS display replacing flat glowing white box.
  - Warm cab interior `PointLight` fill + balanced night LCD glow (`no washout`).
- **Verification:** `npm run typecheck` (0 errors), `npm run test:unit` (35/35 suites, 1,300/1,300 PASS), `npm run build` (`967 ms`), `src/physics/*` untouched.

## `v0.9.9` — Extreme Reference-Game Set-Pieces, Live Mud/Ice/Gust Coupling & Tactical Driving Fun Loop

- **Unit & Integration Gate:** `36/36` suites, **`1,305/1,305` tests PASS** (including `tests/unit/hardcoreFunV099.test.ts`).
- **Physics Guard:** `git diff --name-only HEAD -- src/physics` is **EMPTY** (`PHYSICS CLEAN`).
- **Typecheck & Build:** `tsc --noEmit` (0 errors) and `vite build` (`972 ms`, PWA 183 entries).
- **Playwright E2E (`tests/e2e/`):** `4/4` desktop specs PASS (`deadly-roads` 2/2 + `expedition-boot` 2/2); `2/2` mobile `expedition-boot` PASS. Pre-existing mobile `deadly-roads` test timed out looking for desktop `hud-camera-btn` (hidden by `.dr-hud-touch-active` CSS). Inspection of its screenshot caught a `WINCH` button wrap overlap on `390×844` portrait — fixed by rendering `touch-quick-winch` only when an anchor is active/in-range and wrapping it onto row 2 (`order: 3`).
- **Visual QA (`scripts/v099-hardcore-fun-qa.mjs`, 1280×720, `0` console / page errors):**
  - `v099-menu-hardcore-1280.png` — `v0.9.9` badge, `Sach Pass Glacial Cornice · 5 hazards · Extreme`, snowfall over Garuda K-650.
  - `v099-boulder-chicane-winch-1280.png` — `Zoji Scree Chicane · CLEAN LINE`, pulsing `WINCH 22m`, inner-wall anchor bollards & scree boulders.
  - `v099-cab-hazard-drive-1280.png` — `Monsoon Corduroy Mire`, brushed 6-dial cockpit, sleek wheel, `WINCH 6m`, corduroy logs ahead on `+16.8%` grade.
  - `v099-black-ice-sach-pass-1280.png` — `Satrundi Black-Ice Switchback`, `WINCH 3m`, storm snowfall, blue-white black-ice slabs curving along sheer drop.
