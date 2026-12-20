<div align="center">

# DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR

### Web-First 3D Extreme Himalayan Single-Lane Off-Road Truck & Passenger Bus Simulator

<p>
<a href="https://aryanchauhandev.github.io/deadly-roads-simulator/"><img src="https://img.shields.io/badge/%E2%96%B6%20Play%20live-GitHub%20Pages-red?style=for-the-badge" alt="Play live" /></a>
<a href="https://github.com/AryanChauhanDev/deadly-roads-simulator/releases"><img src="https://img.shields.io/github/v/release/AryanChauhanDev/deadly-roads-simulator?style=for-the-badge&color=orange" alt="Latest release" /></a>
<img src="https://img.shields.io/badge/build-v0.9.5-D5B278?style=for-the-badge" alt="Build v0.9.5" />
<img src="https://img.shields.io/badge/tests-1%2C088%20passing-brightgreen?style=for-the-badge" alt="1,088 tests passing" />
<img src="https://img.shields.io/badge/Babylon.js-9-CC292B?style=for-the-badge&logo=babylondotjs&logoColor=white" alt="Babylon.js 9" />
<img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
</p>

> Powered by **Babylon.js 9**, **Havok WebAssembly Physics**, **React 19**, **TypeScript**, **VitePWA**, **Procedural Web Audio**, and **IndexedDB**.

</div>

<img src="docs/graphics-overhaul/screenshots/v22-desktop-chase-1920.png" alt="DEADLY ROADS v0.9.5 Himalayan Pass 1080p chase view" width="100%" />

---

## Screenshots (`v0.9.5` Genuine Gameplay Captures)

Every screenshot below is captured directly from the live `v0.9.5` WebGL2 build on headless Chromium (zero mocked images, zero error banners). Headless SwiftShader FPS numbers visible in telemetry badges reflect CPU rasterization, **not** physical GPU performance.

| **Border Checkpoint Pass** | **Fleet Garage & 3D Showroom (152 Vehicles)** |
| --- | --- |
| ![Border Checkpoint Pass](docs/graphics-overhaul/screenshots/v22-level-border-checkpoint.png) | ![Fleet Garage & 3D Showroom](docs/graphics-overhaul/screenshots/v22-desktop-garage-1280.png) |
| **Desert Canyon** | **Snow Summit** |
| ![Desert Canyon](docs/graphics-overhaul/screenshots/v22-level-desert-canyon.png) | ![Snow Summit](docs/graphics-overhaul/screenshots/v22-level-snow-summit.png) |
| **Driver-Seat Cab View (Truck)** | **Mobile Landscape Driving (`v0.9.5` Touch Wheel & Pedals)** |
| ![Driver-Seat Cab View — Truck](docs/graphics-overhaul/screenshots/v22-desktop-cab-truck-1280.png) | ![Mobile Landscape Driving](docs/graphics-overhaul/screenshots/v22-mobile-drive-landscape.png) |
| **Driver-Seat Cab View (Alpine Coach)** | **Main Menu & Route Select (`v0.9.5`)** |
| ![Driver-Seat Cab View — Alpine Coach](docs/graphics-overhaul/screenshots/v22-desktop-cab-bus-1280.png) | ![Main Menu & Route Select](docs/graphics-overhaul/screenshots/v22-desktop-menu-1280.png) |

---

## Table of Contents

1. [Project Vision & Current Status (`v0.9.5`)](#1-project-vision--current-status-v095)
2. [What Is Implemented Today](#2-what-is-implemented-today)
3. [Technology Stack](#3-technology-stack)
4. [Architecture & Core Subsystems](#4-architecture--core-subsystems)
   - [4.1 Rendering, Fixed-Timestep & Floating Origin](#41-rendering-fixed-timestep--floating-origin)
   - [4.2 Extreme Single-Lane Mountain Corridor](#42-extreme-single-lane-mountain-corridor)
   - [4.3 Heavy Vehicle Physics, Steering & Outer-Only Damage](#43-heavy-vehicle-physics-steering--outer-only-damage)
   - [4.4 Original Hero Vehicles & 150-Model GLB Fleet](#44-original-hero-vehicles--150-model-glb-fleet)
   - [4.5 Autonomous Living World AI & Passing-Bay Intelligence](#45-autonomous-living-world-ai--passing-bay-intelligence)
   - [4.6 Dynamic Weather, Day-Night Cycle & Rockfall Disasters](#46-dynamic-weather-day-night-cycle--rockfall-disasters)
   - [4.7 Missions, Garage, Audio & Local Persistence](#47-missions-garage-audio--local-persistence)
5. [Controls & Camera Modes](#5-controls--camera-modes)
6. [Directory Structure](#6-directory-structure)
7. [Studio & Engineering Documentation](#7-studio--engineering-documentation)
8. [Installation, Development & Testing](#8-installation-development--testing)
9. [Verification & Benchmark Summary](#9-verification--benchmark-summary)
10. [Long-Term AAA & Cross-Platform Roadmap](#10-long-term-aaa--cross-platform-roadmap)

---

## 1. Project Vision & Current Status (`v0.9.5`)

**DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR** is an original, skill-based heavy-vehicle mountain simulation built around narrow, unpaved cliffside passes where driver judgment—weight transfer, braking thermal management, low-range gearing, and oncoming traffic negotiation—determines survival.

- **Play Live:** https://aryanchauhandev.github.io/deadly-roads-simulator/ *(hard-refresh with `Cmd+Shift+R` if an older cached build appears; the menu/HUD shows the `v0.9.5` marker).*
- **Strict Authenticity Policy:** Zero guardrails, concrete safety barriers, or invisible cliff-edge walls on extreme routes; zero fabricated FPS claims; zero stolen/unlicensed brand assets.
- **Honest Limits:** Visuals are still stylized/procedural (not AAA or SnowRunner parity). Physical Mac/iPhone 17 GPU FPS, real iOS Safari thumb comfort, physical USB/Bluetooth gamepad play, and VoiceOver/NVDA remain **unverified** pending owner hardware testing.

---

## 2. What Is Implemented Today

- **7 Distinct Mountain & Canyon Levels:** *Himalayan Pass*, *Border Checkpoint Pass*, *Desert Canyon*, *Snow Summit*, *Monsoon Valley*, *Autumn Forest*, and *Night Ridge* — each with unique route layout, road width (`4.2–6.0 m` single-lane shelf with widened `6.8–8.4 m` passing bays), elevation, weather, season, vegetation, props, and lighting.
- **152 Playable Vehicles (2 Original Procedural Heroes + 150 Distinct GLB Fleet Models):**
  - **Garuda K-650 Expedition 6x4** (440 HP, 2,150 Nm, 9-speed range gearbox, tandem rear dual-tire drive axles, cargo flatbed)
  - **Himachal Sherpa 420 Alpine Coach** (320 HP, 1,420 Nm, 4x4, passenger interior cabin, folding doors, roof luggage rack)
  - **150 Parametric GLB Fleet Models** (`50` trucks + `50` buses + `50` tractors), validated `150/150` by `scripts/validate-fleet.mjs`, browsable and drivable from the split-rail **Fleet Garage & 3D Showroom** (`44.5%` open center live turntable).
- **Principled Steering & Heavy Vehicle Physics:** Ackermann geometry, Pacejka-lite tyre model (peak/post-peak slip, load sensitivity, friction ellipse), bicycle-model yaw with understeer gradient, self-aligning return-to-center, weight transfer, rollover caps, `4L` low-range, diff-lock, AWD, retarder, air brakes, and hydrodynamic water drag.
- **Outer-Only Visual Damage Policy:** Collisions deform outer body panels and crack windshields visually without degrading engine power, top speed, or immobilizing the player (`RECOVERY_DIALOG_ENABLED = false` until endgame approval).
- **Cross-Platform Input & UI Overhaul (`v0.9.5`):**
  - Authoritative 24-action `InputActionRegistry` with live keyboard remapping (`H → J`, `P → K` Photo Mode, conflict swap, per-action unbind, locked `F9`/`Escape` protection), OS modifier chord & `Shift+H` guards, modal focus trapping (`useModalFocusTrap`), and menu-context gamepad navigation.
  - First-class **mobile multi-touch controls** with neutral-start rotating circular SVG steering wheel (`±180°` unwrap + hub-crossing guard), PointerEvent/TouchEvent double-fire suppression, multi-touch `onPointerDown` discrete controls, top-right `CAM` + `MENU`, expandable `VEH` drawer, landscape & portrait Left-Handed mirror, and `>= 44×44px` targets (**0 overlaps** across `844×390` and `390×844`).
  - Unified slate-charcoal/sandstone/ivory design system (`--dr-ui-scale` `100/125/150%`), custom 24×24 stroke SVG icon set (zero emoji), first-paint lit 3D Main Menu, single-row desktop quick bar (`17.1%` HUD footprint at `1280×720`), and safe service-worker checkpoint reload deferral.
- **Autonomous Living World AI:** Up to 5 spaced AI trucks, buses, and cars negotiating single-lane passes (keep-left, side-pass preferred, passing-bay yielding, horn/headlight signaling, deadlock recovery), rerouting around bypass rockfalls, alongside pedestrians, wildlife, and offline Co-Driver/Dispatcher alerts.
- **Missions, Audio & Persistence:** *Cargo Supply Run*, *Multi-Stop Passenger Bus Express*, and *Free Roam* (level-accurate route names across all 7 maps), procedural Web Audio synthesis, IndexedDB save/load, and VitePWA offline support.

---

## 3. Technology Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| **3D Rendering** | `@babylonjs/core` `^9.40.0` | WebGL2 default renderer (with `?renderer=webgpu` opt-in), PBR materials, ACES tone mapping, sky IBL, CSM shadows, SSAO2/SSR, RTT mirrors |
| **Physics Engine** | `@babylonjs/havok` `^1.3.14` | WebAssembly rigid-body & raycast collision world (`HavokPhysics.wasm`), stepped in 1:1 lockstep at `120 Hz` |
| **UI Framework** | `react` `^19.3.1`, `react-dom` `^19.3.1` | Slate-charcoal/sandstone expedition HUD, Main Menu, 3D Garage Showroom, Settings/Remapper, Photo Mode, Dev Inspector, and Multi-Touch Controls |
| **Language & Build** | `typescript` `^5.8.3`, `vite` `^8.4.4`, `vite-plugin-pwa` `^2.0.0` | Strict TS checking, production bundling, Workbox offline service worker + PWA manifest |
| **Audio & Storage** | Web Audio API, `IndexedDB` (`localStorage` fallback) | Procedural diesel/turbo/retarder/horn/weather synthesis and versioned `SaveGameV1` persistence |
| **Testing** | `vitest` `^5.1.2`, `fake-indexeddb`, `@playwright/test` `^1.59.1` | **28 suites / 1,088 unit & integration tests** + Playwright Chromium E2E & visual QA scripts |

---

## 4. Architecture & Core Subsystems

### 4.1 Rendering, Fixed-Timestep & Floating Origin
- **`BabylonEngineManager`** (`src/engine/BabylonEngineManager.ts`): Initializes `Engine` (WebGL2) cleanly by default—avoiding unbundled `glslang`/`twgsl` shader failures in offline WebGPU webviews—while allowing `?renderer=webgpu` for WebGPU evaluation.
- **`FixedTimestepLoop`** (`src/engine/FixedTimestepLoop.ts`): Runs simulation ticks at `FIXED_DT = 1/120 s` in lockstep with Havok while offloading chunk streaming, sky, water animation, and wheel contacts to the 60 Hz `visualTick`, plus selectable `30` / `60 FPS` frame pacing.
- **`FloatingOriginManager`** (`src/world/FloatingOriginManager.ts`): Rebases world coordinates whenever player local offset exceeds `500 m`, shifting static chunks, dynamic bodies, AI agents, and rockfall boulders while toggling `disablePreStep = false` so Havok colliders stay synchronized without FP32 jitter.
- **`GraphicsPresetManager`** (`src/engine/GraphicsPresetManager.ts`) & **`PerformanceGovernor`** (`src/engine/PerformanceGovernor.ts`): Manages `Low`, `Medium`, `High`, `Ultra`, and `Cinematic` profiles, browser frame-generation reprojection (`Off/Auto/On`, honest rendered vs presented FPS), dynamic resolution with sharpness floor, and live telemetry.

### 4.2 Extreme Single-Lane Mountain Corridor
- **`RoadGraphSampler`** (`src/world/RoadGraphSampler.ts`) & **`LevelRouteGenerator`** (`src/world/LevelRouteGenerator.ts`): Builds ~2 m resolution lookup tables along centripetal Catmull-Rom splines for all 7 distinct levels, supporting cosine-bell passing bay widening and Dijkstra alternate-path routing (`findShortestRoute`).
- **`MountainHeightField`** (`src/world/MountainHeightField.ts`): Continuous heightfield carving the narrow shelf road directly into steep cliffs and riverbed fords.
- **`ChunkStreamer` & `TerrainChunkBuilder`** (`src/world/ChunkStreamer.ts`, `src/world/TerrainChunkBuilder.ts`): Streams `256×256 m` terrain chunks across LOD tiers with `ThinInstance` vegetation and boulders.

### 4.3 Heavy Vehicle Physics, Steering & Outer-Only Damage
- **`HeavyVehiclePhysics` & `SteeringPhysics`** (`src/physics/`): Simulates axle raycast suspension, anti-roll bars, Ackermann geometry, Pacejka-lite slip curves, bicycle-model yaw with understeer gradient, cargo/passenger CG shifts, `4L` low-range, differential locks, AWD toggle, engine retarder, air-brake PSI, and hydrodynamic water drag—with a headless analytical fallback for unit tests.
- **`ComponentDamageSystem` & `VehicleDeformationSystem`** (`src/physics/ComponentDamageSystem.ts`, `src/vehicles/VehicleDeformationSystem.ts`): Applies real-time **outer visual damage only** (vertex denting and cracked windshields) with zero engine/speed penalty per owner standing order.
- **`RecoverySystem`** (`src/physics/RecoverySystem.ts`): Retained in code; recovery/immobilization modal is intentionally gated off (`RECOVERY_DIALOG_ENABLED = false`) until endgame approval.

### 4.4 Original Hero Vehicles & 150-Model GLB Fleet
- Hero models built procedurally in `src/vehicles/` (`OriginalTruckBuilder.ts`, `OriginalBusBuilder.ts`, `VehicleBuilderShared.ts`) with zero third-party trademarks.
- 150 distinct GLB fleet vehicles (`50` trucks, `50` buses, `50` tractors) generated deterministically via `tools/fleet/generate_fleet.py`, registered in `src/fleet/catalog.ts`, lazy-loaded via `RuntimeCache`, and validated `150/150` by `scripts/validate-fleet.mjs`.

### 4.5 Autonomous Living World AI & Passing-Bay Intelligence
Orchestrated by **`LivingWorldEngine`** (`src/ai/LivingWorldEngine.ts`):
- **`TrafficAISystem` & `PassingBayNegotiator`:** Spaced AI trucks, buses, and cars keeping left, preferring side-passes where clearance allows, yielding into passing bays, maintaining IDM-lite following distance, and reacting to collisions as light pushable bodies.
- **`RockfallReactionPlanner`:** Reroutes around `seg-alt-ridge` when bypass rockfalls trigger, or reverses to an upstream bay and waits at dead-end closures.
- **`PedestrianAndWildlifeAI` & `ScriptedDispatcherSystem`:** Animated village pedestrians, mountain wildlife, and cooldown-gated offline Co-Driver/Dispatcher alerts.

### 4.6 Dynamic Weather, Day-Night Cycle & Rockfall Disasters
- **`SkyAndDayNightSystem`** (`src/world/SkyAndDayNightSystem.ts`): Custom GLSL Rayleigh/Mie sky dome, animated clouds, twinkling stars, 24-hour sun/moon orbital lighting, and cascaded shadows.
- **`WeatherAndDisasterSystem`** (`src/world/WeatherAndDisasterSystem.ts`): `clear`, `fog`, `rain`, and `storm` presets modulating visibility, fog density, surface friction, crosswinds, PBR surface wetness, rain particles, and Havok-simulated rockfalls.

### 4.7 Missions, Garage, Audio & Local Persistence
- **`MissionManager`** (`src/missions/MissionManager.ts`): Level-accurate cargo runs, multi-stop passenger bus routes, and free roam across all 7 maps.
- **`ProceduralAudioEngine`** (`src/audio/ProceduralAudioEngine.ts`): Pure Web Audio diesel rumble, turbo spool, retarder growl, dual-tone horn, air-brake hiss, tire surface noise, rain/wind ambience, collision impacts, and rockfall rumble.
- **`SaveManager` & `IndexedDbStore`** (`src/storage/`): Persists credits, vehicle condition, fuel, customizations/upgrades, active rockfalls, player pose, mission progress, keybindings, HUD preferences, and accessibility settings.

---

## 5. Controls & Camera Modes

All controls are defined in `src/engine/InputActionRegistry.ts` and can be **live-remapped** in `Settings → Controls & Remap`:

| Action | Default Desktop Key | Notes |
| --- | --- | --- |
| Accelerate / Brake & Reverse | `W` / `S` or `↑` / `↓` | Supports Gamepad, Touch Wheel/Buttons/Slider, and Mobile Tilt |
| Steer Left / Right | `A` / `D` or `←` / `→` | Speed-sensitive Ackermann steering with self-aligning return |
| Parking Brake | `Space` | Holds vehicle on steep mountain grades; mobile `GAS` auto-releases |
| `4L` Low-Range / Diff-Lock / AWD | `L` / `X` / `U` | Capability-gated per vehicle (`AWD` hidden on 4x2) |
| Engine Retarder | `B` | Downhill speed control |
| Manual Gear Down / Up | `,` / `.` | Reverse-while-moving guard active above `5 km/h` |
| Headlights / Hazards / Signals | `F` / `Z` / `Q` & `E` | Required in night/fog blind corners |
| Horn / Wipers / Bus Doors / LHD-RHD | `H` / `V` / `G` / `T` | `DOORS` shown only on buses; horn scatters wildlife |
| Cycle Camera / Photo Mode | `C` / `P` | `Chase` → `Cab` → `Hood` → `Orbit`; `Photo Mode` rebindable |
| Toggle No-HUD Mode | `Shift + H` | Does not trigger air horn |
| Dev AI & Rockfall Inspector | `F9` | System-locked key (cannot be overwritten in remapper) |
| Pause / Main Menu | `Esc` (or Gamepad `Start`) | Full menu-context gamepad nav (`D-pad`/`A`/`B`/`Start`) |

---

## 6. Directory Structure

```text
deadly-roads-simulator/
├── index.html                        # App shell & PWA icon links
├── package.json                      # Dependencies & npm scripts
├── vite.config.ts                    # Vite + React + VitePWA + Havok WASM copy plugin
├── vitest.config.ts                  # Vitest jsdom unit/integration config
├── playwright.config.ts              # Desktop & Mobile E2E config
├── scripts/                          # copy-havok-wasm, validate-fleet, v22-visual-qa, v22-level-shots
├── tools/fleet/                      # Deterministic Python generator for 150 GLB fleet vehicles
├── public/                           # icons/, wasm/HavokPhysics.wasm, models/ (150 GLBs), textures/cc0/
├── src/
│   ├── main.tsx / App.tsx            # React 19 entry & modal/input-context orchestration
│   ├── game/GameController.ts        # Babylon + Havok + AI + Mission orchestrator
│   ├── engine/                       # Engine, FixedTimestep, InputActionRegistry, InputManager, Presets, Governor
│   ├── world/                        # LevelCatalog, LevelRouteGenerator, RoadGraph, HeightField, Chunks, Origin, Sky, Weather
│   ├── vehicles/ & src/fleet/        # Procedural hero builders + 150-model GLB catalog/loader
│   ├── physics/                      # HeavyVehiclePhysics, SteeringPhysics, ComponentDamage, Recovery
│   ├── ai/                           # LivingWorldEngine, TrafficAI, PassingBays, RockfallPlanner, Wildlife, Dispatcher
│   ├── missions/MissionManager.ts    # Cargo, Passenger Bus & Free Roam engine
│   ├── audio/ProceduralAudioEngine.ts# Procedural Web Audio synthesizer
│   ├── pwa/registerServiceWorker.ts  # Safe checkpoint SW update flow
│   ├── storage/                      # IndexedDbStore + SaveManager (SaveGameV1)
│   ├── schemas/                      # Engine-agnostic TypeScript interfaces + JSON data catalogs
│   └── ui/                           # Expedition HUD, MainMenu, GarageModal, SettingsModal, Minimap, MobileTouchControls, Icons
├── docs/                             # AI_HANDOFF, DEVELOPMENT_STATUS, ROADMAP, UI_*, OPEN_SOURCE_REFERENCES, graphics-overhaul/
└── tests/
    ├── unit/ & tests/integration/    # 28 suites / 1,088 passing tests
    └── e2e/                          # expedition-boot.spec.ts (2/2) + deadly-roads.spec.ts (legacy)
```

---

## 7. Studio & Engineering Documentation

| Document | Contents |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | Engineering invariants, build/test commands, strict anti-fabrication rules |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Subsystem architecture, event bus, and native migration boundaries |
| [`docs/AI_HANDOFF.md`](docs/AI_HANDOFF.md) | Active branch state (`muse/graphics-ui-overhaul`), latest milestone summary & next task |
| [`docs/DEVELOPMENT_STATUS.md`](docs/DEVELOPMENT_STATUS.md) | Milestone-by-milestone engineering status |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Master requirements checklist (never silently pruned) |
| [`docs/AAA_COMPONENT_MATRIX.md`](docs/AAA_COMPONENT_MATRIX.md) | Component comparison against top truck/bus/off-road reference games |
| [`docs/OPEN_SOURCE_REFERENCES.md`](docs/OPEN_SOURCE_REFERENCES.md) | 262-entry skills & repos registry with verified licenses & statuses |
| [`docs/UI_VERIFICATION.md`](docs/UI_VERIFICATION.md) | §25.12 100-point rubric (`80/100` verified headless, 20 pts withheld), before/after visual evidence |
| [`docs/graphics-overhaul/M9_V22_UI_INPUT_REPORT.md`](docs/graphics-overhaul/M9_V22_UI_INPUT_REPORT.md) | Detailed Milestone 9 (`v0.9.5`) input & UI engineering report |
| [`docs/TEST_RESULTS.md`](docs/TEST_RESULTS.md) | Exact executed command outputs (passes, failures, skipped, not-run) |
| [`docs/PERFORMANCE_REPORT.md`](docs/PERFORMANCE_REPORT.md) | Measured telemetry logs (SwiftShader CPU raster vs real GPU) |
| [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) | Honest log of open limitations & deferred systems |

---

## 8. Installation, Development & Testing

**Prerequisites:** Node.js `>= 20` and npm `>= 10`.

```bash
# 1. Install dependencies (automatically copies HavokPhysics.wasm to public/wasm/)
npm install

# 2. Start local Vite development server
npm run dev

# 3. TypeScript strict check
npm run typecheck

# 4. Run Vitest unit & integration suites (28 files / 1,088 tests)
npm run test:unit

# 5. Build production + PWA bundle into dist/
npm run build

# 6. Preview production build locally at http://127.0.0.1:4173/
npm run preview

# 7. Validate 150 GLB fleet assets
node scripts/validate-fleet.mjs

# 8. Capture & verify v0.9.5 UI/input visual QA screenshots
npx playwright install chromium   # First time only
node scripts/v22-visual-qa.mjs
node scripts/v22-level-shots.mjs
```

---

## 9. Verification & Benchmark Summary (`v0.9.5`)

- **TypeScript (`npm run typecheck`):** PASS (`0` errors).
- **Vitest (`npm run test:unit`):** **28 files / 1,088/1,088 tests PASS** (`0` failed, `0` skipped).
- **Production Build (`npm run build`):** PASS (Vite + PWA precache).
- **Fleet Validation (`node scripts/validate-fleet.mjs`):** **150/150 GLBs valid** (`48.89 MB`, 1 pre-existing warning on 5 models `> 400 KB`).
- **Playwright Visual QA (`scripts/v22-visual-qa.mjs` & `scripts/v22-level-shots.mjs`):** `0` console errors, `0` page errors, `0` bounding-box overlaps across desktop `1280×720` (`17.1%` HUD footprint), narrow desktop `820×680`, `1920×1080`, mobile landscape `844×390`, mobile portrait `390×844`, and 3 freshly captured level shots (*Border Checkpoint Pass*, *Desert Canyon*, *Snow Summit*).
- **Playwright E2E (`desktop-chromium`):**
  - `tests/e2e/expedition-boot.spec.ts`: **2/2 PASS**.
  - `tests/e2e/deadly-roads.spec.ts`: **0/2 FAIL** (pre-existing legacy drift: Test 1 times out at `150s` on CPU SwiftShader Ultra; Test 2 expects legacy pre-M3 selector `garage-select-himachal-sherpa-420` & owner-disabled `recovery-modal`).
- **Hardware Status:** Headless SwiftShader (`~0.5–5.7 FPS` CPU rasterization) is **not** real GPU performance. Physical Mac GPU 60 FPS, physical iPhone 17 Safari touch comfort & Dynamic Island safe areas, real USB/Bluetooth gamepad play, and VoiceOver/NVDA remain **UNVERIFIED (pending owner device playtest)**.

---

## 10. Long-Term AAA & Cross-Platform Roadmap

Milestone 9 (`v0.9.5`) establishes the verified web input, mobile ergonomics, and UI shell. Subsequent milestones in [`docs/ROADMAP.md`](docs/ROADMAP.md) continue into:
- **M10–M11:** Hero vehicle/interior authored GLB lift, AI fleet GLB swap, mud height deformation, bridges/tunnels, waterfalls, and snowfall.
- **M12–M14:** Living-world depth, interactive full World Map, touch layout drag editor, UI audio, WebGPU WGSL sky maturity, and full E2E green matrix.
- **M15+:** Endgame recovery-dialog restoration (per owner standing order), final polish, multiplayer/cloud saves, and future native platform ports once compiled and tested on target hardware.
