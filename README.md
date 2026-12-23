<div align="center">

# DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR

### Web-First 3D Extreme Himalayan Single-Lane Off-Road Truck & Passenger Bus Simulator

<p>
<a href="https://aryanchauhandev.github.io/deadly-roads-simulator/"><img src="https://img.shields.io/badge/%E2%96%B6%20Play%20live-GitHub%20Pages-red?style=for-the-badge" alt="Play live" /></a>
<a href="https://github.com/AryanChauhanDev/deadly-roads-simulator/releases"><img src="https://img.shields.io/github/v/release/AryanChauhanDev/deadly-roads-simulator?style=for-the-badge&color=orange" alt="Latest release" /></a>
<img src="https://img.shields.io/badge/build-v0.9.22-D5B278?style=for-the-badge" alt="Build v0.9.22" />
<img src="https://img.shields.io/badge/tests-1%2C345%20passing-brightgreen?style=for-the-badge" alt="1,345 tests passing" />
<img src="https://img.shields.io/badge/Live%20QA-v0.9.22%20AAA%20cockpits-brightgreen?style=for-the-badge" alt="v0.9.22 AAA cockpits verified live" />
<img src="https://img.shields.io/badge/maps-12%20hardcore-red?style=for-the-badge" alt="12 hardcore maps" />
<img src="https://img.shields.io/badge/Babylon.js-9-CC292B?style=for-the-badge&logo=babylondotjs&logoColor=white" alt="Babylon.js 9" />
<img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
</p>

> Powered by **Babylon.js 9**, **Havok WebAssembly Physics**, **React 19**, **TypeScript**, **VitePWA**, **Procedural Web Audio**, and **IndexedDB**.

</div>

<img src="docs/graphics-overhaul/screenshots/v0912-sach-avalanche-surge-1280.png" alt="DEADLY ROADS v0.9.12 Sach Pass Snow Avalanche Surge — rolling snow cloud plunging off the cliff edge, active crimson disaster alert, contextual Rescue button" width="100%" />

---

## Screenshots (`v0.9.12` Genuine Gameplay Captures)

Every screenshot below is captured directly from the live `v0.9.12` WebGL2 build on headless Chromium (zero mocked images, zero console/page errors). Headless SwiftShader FPS numbers visible in telemetry badges reflect CPU rasterization, **not** physical GPU performance.

| **Live FS25-Style Tractor Cockpit — `Altai 982` (`v0.9.22`)** | **Live Himalayan Bus Passenger Co-Driver (`v0.9.21`)** |
| --- | --- |
| ![Tractor Cockpit Live v0.9.22](docs/graphics-overhaul/screenshots/v0922-tractor-cockpit-live.png) | ![Bus Passenger Live v0.9.21](docs/graphics-overhaul/screenshots/v0921-bus-passenger-live.png) |
| **Live Desert Canyon — Altai 982 Gravel Trailer (`v0.9.19`)** | **Himalayan Cliff Highway & Clean Bed (`v0.9.17`)** |
| --- | --- |
| ![Desert Canyon Live v0.9.19](docs/graphics-overhaul/screenshots/v0919-desert-canyon-live.png) | ![Post-Rebase Drive v0.9.17](docs/graphics-overhaul/screenshots/v0917-post-rebase-drive-1280.png) |
| **Clean Tremor Warning Cab (`v0.9.15`, Zero Balloon Cloud)** | **Rockslide Warning Chase (`v0.9.15`, Displaced Rocks)** |
| --- | --- |
| ![Realistic Tremor Warning v0.9.15](docs/graphics-overhaul/screenshots/v0915-tremor-realistic-cab-1280.png) | ![Realistic Rockslide Warning v0.9.15](docs/graphics-overhaul/screenshots/v0915-rockslide-realistic-chase-1280.png) |
| **Clean Yungas Cab View (`v0.9.14`, Zero X-Ray Tracks / Cyan Shelf)** | **Yungas Chase — Oncoming AI Truck (`v0.9.14`, True Steering)** |
| --- | --- |
| ![Clean Yungas Cab v0.9.14](docs/graphics-overhaul/screenshots/v0914-yungas-cab-clean-1280.png) | ![Yungas Chase Oncoming AI v0.9.14](docs/graphics-overhaul/screenshots/v0914-yungas-tracks-ford-chase-1280.png) |
| **Grounded AI Truck — Flush Tires on Cliff Shelf (`v0.9.13`)** | **Grounded Wildlife & Terrain Shelf (`v0.9.13`, `ΔY 0.27 m`)** |
| --- | --- |
| ![Grounded AI Truck v0.9.13](docs/graphics-overhaul/screenshots/v0913-ai-traffic-grounded-1280.png) | ![Grounded Wildlife v0.9.13](docs/graphics-overhaul/screenshots/v0913-wildlife-grounded-1280.png) |
| **Cliff-Fall Heavy Crane Rescue Modal (`v0.9.12`, `DROP: 41 M`)** | **Recovered Upright on Road (`v0.9.12`, `CLIFF EDGE 1.38 M`)** |
| --- | --- |
| ![Cliff Fall Rescue Modal v0.9.12](docs/graphics-overhaul/screenshots/v0912-cliff-fall-rescue-modal-1280.png) | ![Recovered On Road v0.9.12](docs/graphics-overhaul/screenshots/v0912-recovered-on-road-1280.png) |
| **Live Rockslide Strike (`v0.9.12`, Flying Boulders + Dust)** | **Sach Pass Avalanche Surge (`v0.9.12`, Snow Wall + Alerts)** |
| ![Live Rockslide Strike v0.9.12](docs/graphics-overhaul/screenshots/v0912-live-rockslide-strike-1280.png) | ![Sach Pass Avalanche Surge v0.9.12](docs/graphics-overhaul/screenshots/v0912-sach-avalanche-surge-1280.png) |
| **Truck Driving-Seat Outward View (`v0.9.11`, Clear Glass + Guide Poles)** | **Bus Driving-Seat Outward View (`v0.9.11`, Live Coach Mirror)** |
| --- | --- |
| ![Truck Cab Outward View v0.9.11](docs/graphics-overhaul/screenshots/v0911-truck-cab-outward-1280.png) | ![Bus Cab Outward View v0.9.11](docs/graphics-overhaul/screenshots/v0911-bus-cab-outward-1280.png) |
| **Truck Cab — Right Cliff-Peek & Door-Window Lean (`v0.9.11`)** | **Truck Exterior Chase — Rear Snorkel & Glass (`v0.9.11`)** |
| ![Truck Cab Cliff Peek v0.9.11](docs/graphics-overhaul/screenshots/v0911-truck-cab-cliff-peek-1280.png) | ![Truck Exterior Chase v0.9.11](docs/graphics-overhaul/screenshots/v0911-truck-chase-exterior-1280.png) |
| **`1` Chase — Centered Roof-Clearing (`v0.9.10`)** | **`2` Cab — 6-Dial Cockpit (`v0.9.10` Before Overhaul)** |
| ![Chase Camera v0.9.10](docs/graphics-overhaul/screenshots/v0910-cam1-chase-1280.png) | ![Cab Camera v0.9.10](docs/graphics-overhaul/screenshots/v0910-cam2-cab-1280.png) |
| **`3` Hood — Clear Bonnet Sightline (`v0.9.10`)** | **`4` Orbit Scout — Valley-Side 3/4 (`v0.9.10`)** |
| ![Hood Camera v0.9.10](docs/graphics-overhaul/screenshots/v0910-cam3-hood-1280.png) | ![Orbit Scout Camera v0.9.10](docs/graphics-overhaul/screenshots/v0910-cam4-orbit-scout-1280.png) |
| **`5` Wheel Crawl — Cliff-Side Fender (`v0.9.10`)** | **Sach Pass — Black-Ice Switchback (`v0.9.9`, `WINCH 3m`)** |
| ![Wheel Crawl Camera v0.9.10](docs/graphics-overhaul/screenshots/v0910-cam5-wheel-crawl-1280.png) | ![Sach Pass Black-Ice Switchback](docs/graphics-overhaul/screenshots/v099-black-ice-sach-pass-1280.png) |
| **Zoji Scree Boulder Chicane (`v0.9.9`, `CLEAN LINE` + `WINCH 22m`)** | **Monsoon Corduroy Mire — Cab View (`v0.9.9`, `+16.8%`)** |
| ![Zoji Scree Chicane](docs/graphics-overhaul/screenshots/v099-boulder-chicane-winch-1280.png) | ![Monsoon Corduroy Mire Cab View](docs/graphics-overhaul/screenshots/v099-cab-hazard-drive-1280.png) |
| **Hardcore Route Grid (`v0.9.9`, Severe/Extreme + Hazards)** | **SnowRunner 6-Dial Bus Cockpit (`v0.9.8` Sleek Wheel)** |
| ![Hardcore Menu v0.9.9](docs/graphics-overhaul/screenshots/v099-menu-hardcore-1280.png) | ![Bus 6-Dial Cockpit](docs/graphics-overhaul/screenshots/v098-bus-cab-day-1280.png) |
| **Night Ridge — Working Headlights & Live `AWD`/`BEAM` Telltales** | **Truck Cockpit — Active Steering Wheel Rotation** |
| ![Night Ridge Headlights Cab](docs/graphics-overhaul/screenshots/v098-night-cab-headlights-1280.png) | ![Truck Cockpit Steered Right](docs/graphics-overhaul/screenshots/v098-truck-cab-steered-1280.png) |
| **Night Ridge — Feathered Volumetric Headlight Beams** | **Sach Pass Glacial Cornice (3,584 m Snowstorm)** |
| ![Night Ridge Headlights Orbit](docs/graphics-overhaul/screenshots/v097-night-headlights-orbit-1280.png) | ![Sach Pass Glacial Cornice](docs/graphics-overhaul/screenshots/v097-sach-pass-1280.png) |
| **Yungas Mist Abyss (1,483 m Cliff Abyss)** | **Himalayan Pass (CC0 Cliff PBR & Zero Guardrails)** |
| ![Yungas Mist Abyss](docs/graphics-overhaul/screenshots/v097-yungas-death-road-1280.png) | ![Himalayan Pass Chase](docs/graphics-overhaul/screenshots/v097-himalayan-chase-1280.png) |
| **Off-Road Survival Guide (English-Only)** | **Interactive Expedition World Map** |
| ![English Survival Guide](docs/graphics-overhaul/screenshots/v097-tutorial-en-1280.png) | ![Interactive World Map](docs/graphics-overhaul/screenshots/v23-world-map-1280.png) |
| **Mobile Landscape Driving (`v0.9.7` Touch Controls)** | **Mobile Portrait Driving (`v0.9.7` Responsive HUD)** |
| ![Mobile Landscape Driving](docs/graphics-overhaul/screenshots/v097-mobile-land-844x390.png) | ![Mobile Portrait Driving](docs/graphics-overhaul/screenshots/v097-mobile-port-390x844.png) |

---

## Table of Contents

1. [Project Vision & Current Status (`v0.9.7`)](#1-project-vision--current-status-v097)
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

## 1. Project Vision & Current Status (`v0.9.7`)

**DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR** is an original, skill-based heavy-vehicle mountain simulation built around narrow, unpaved cliffside passes where driver judgment—weight transfer, braking thermal management, low-range gearing, and oncoming traffic negotiation—determines survival.

- **Play Live:** https://aryanchauhandev.github.io/deadly-roads-simulator/ *(hard-refresh with `Cmd+Shift+R` if an older cached build appears; the menu/HUD shows the `v0.9.22` marker).*
- **What's New in `v0.9.22` (AAA Category-Specific Cockpits for ALL 150 Vehicles — Truck, Bus & Tractor):**
  - **Heavy Truck Cockpit — `ETS2` / `SnowRunner` Style (`dashboardInstruments`, `VehicleBuilderShared`, `OriginalTruckBuilder`):** Sculpted curved leather glare-shield brow framing a crisp 6-dial + digital LCD binnacle completely unobstructed above a thicker 4-spoke matte-leather steering wheel; removed the crooked `CH 19` screen behind the wheel and replaced it with a flush recessed center OLED `NAV · GPS` + climate/rocker console and round yellow/red air-brake knobs; added interior A-pillar strips, lower windshield scuttle gasket, and ~60% clear forward road view.
  - **Touring Coach Bus Cockpit — `Bus Simulator 21` Style (`BusCockpitDetail`, `OriginalBusBuilder`):** Low-slung wide sweeping coach dash delivering **65–72% clear panoramic mountain road view**, outboard transit route/door status terminal (`STOP REQUEST · PASSENGER DECK`), illuminated door buttons, flatter thin-rim 4-spoke coach steering wheel, angled A-pillars + frame accents, and zero floating poles/mirrors.
  - **Agricultural Tractor Cockpit — `Farming Simulator 25` Style (`TractorCockpitBuilder`, `GlbVehicleBundle`, `VehicleAnimationController`):** Dedicated cockpit wired into **all 50 GLB tractors** (wide truck dash completely replaced!) with a narrow centerline digital RPM/gear/fuel/coolant/PTO/4WD pod, 3-spoke wheel + working spinner knob, right-hand armrest joystick/levers + angled pedestal ISOBUS field monitor, sculpted tapered painted tractor hood/grille matching each tractor's livery, exposed lugged front tyres, right-flank vertical matte-black diesel exhaust stack with heat shield & rain cap, and optional ROPS/cab pillars (`open-station` tractors stay open!).
- **What's New in `v0.9.20`–`v0.9.21` (150 GLB Rig Audit, Tractor Hitch Clearance, Grounded Launch/Recovery & Clean Bus Passenger View):**
  - **All 150 GLB Models Cleaned (`GlbVehicleBundle`):** Removed protruding procedural donor `suspensionArmPivot` blocks poking through wheel arches/tyres on all 150 trucks, buses, and tractors; removed world-AABB `extendSizeWorld` wheel rescaling (fleet audit verified `0/150` wheel radius/grounding mismatches); scaled tractor `seatGroup`, `pedalsPivot`, `steeringColumnPivot`, and `dashClusterPivot` to fit narrow cabs; and kept donor interior meshes hidden on frame 0 until `cab`/`passenger` activates.
  - **All 50 Tractor Rear Hitches Cleared (`TractorTrailerBuilder`, `GlbVehicleBundle`):** Fleet audit revealed all 50 tractors overhang `~0.18 m` behind `-lengthM/2` (backhoes `~1.75 m`). Measured true GLB `body.minZ` per tractor so every drawbar hitches cleanly behind the real rear tip/backhoe with zero clipping, and lifted trailer bed floors (`+0.14 m` wheel clearance).
  - **Launch Spawn, Winch/Tow & Bus Passenger Fixes (`GameController`, `GlbVehicleBundle`):** Kept physics paused during async `startMission()` GLB swaps (eliminating sky-drops & wall pins on launch); tightened saved-pose ground-snap guard (`> 0.18 m`) + `sNorm >= 0.015` clamp; added origin rebase + `chunkStreamer.preloadAround()` + `tyreTracks.clear()` inside `winchRecover()` & `towRecover()`; snapped Garage swaps back to the road when previously falling off-cliff; hid floating exterior mirrors and moved `passenger` camera (`6`) to the clean front co-driver windshield view on GLB buses.
- **What's New in `v0.9.18`–`v0.9.19` (4× Cab FPS Fix, Zero WebGL2 Shader Errors, All Tractor Trailers & Spawn Grounding):**
  - **Cab-View FPS & Jitter Fix (`VehicleAnimationController`):** Enforced preset `mirrorRefreshRate` cadence (staggered 1 mirror every N frames instead of every frame), excluded `_skirt` and `_lod2` meshes from mirror RTTs, skipped mirror camera transforms on inactive frames, and reused pre-allocated `Color3` objects inside the 120 Hz tick. Live `Desert Canyon` `Cab` view jumped from **`12 pres · 12 ren`** to **`44–51 pres · 29–35 ren`**, with **`54–60 pres · 28–30 ren`** in `Chase`.
  - **Zero WebGL2 Shader Errors (`ProceduralPBRMaterials`):** Dropped 3 redundant normal samplers (`scree`, `grass`, `asphalt`) so `TerrainSplatPlugin` stays `<= 14` total fragment samplers (under `MAX_TEXTURE_IMAGE_UNITS(16)`), eliminating the `Unable to compile effect` error and Desert Canyon beige-void fallback (`0 console errors` live).
  - **Clean GLB Cabs, Tyre Track Clamp & Grounded Garage Swap (`GlbVehicleBundle`, `TyreTrackSystem`, `GameController`):** Hid detached `cab-shell-detail` (grab handles/visors/CB cord) and overhead `interior` mirror on **all** GLB trucks/buses/tractors in `Cab` view; clamped vertical `dy` drops in `TyreTrackSystem` so tracks never stretch into vertical sky curtains; added `preloadAround()` + road/ground height snapping on Garage vehicle swaps so swapped vehicles never fall through terrain; deduplicated identical `Co-Driver` alerts (`ScriptedDispatcherSystem`).
  - **Loaded Trailers on ALL Tractors (`AIMeshFactory`, `GlbVehicleBundle`, `TractorTrailerBuilder`):** Verified **50/50** catalog tractors carry hitched loaded rear trailers (`logs`, `sacks`, or `gravel`), and added loaded rear cargo trolleys with spinning wheels to **all AI traffic tractors** (both procedural and GLB-swapped).
- **What's New in `v0.9.17` (Mid-Drive Map Disappearance & Terrain/Prop Grounding Fix):**
  - **Floating-Origin Rebase Fix (`FloatingOriginManager`, `ChunkStreamer`, `GameController`, `BridgesAndTunnels`, `WaterfallsAndMud`):** Fixed Babylon 9's frozen-node `computeWorldMatrix(true)` short-circuit by unfreezing chunk roots and descendants before recomputing world matrices + bounding spheres and re-freezing after each 500 m rebase; eliminated mid-drive terrain/road vanishing, cancelled stale queued `requestAround` timers in `preloadAround()`, and synced bridge/waterfall child bounds.
  - **12-Level Smooth Terrain Continuity (`MountainHeightField`):** Smoothed longitudinal `cliffSide` weights (`±38 m` Hann kernel) and blended `evalShelfHeight()` smoothly across sides, bucketed/smoothed switchback `corridorAnchors`, replaced asymmetric Voronoi bisector blending with symmetric inverse-distance weighting, and tightened collinear junction plateaus — removing 80–179 m / 4 m vertical cliff tears across all 12 levels.
  - **Environment & Vehicle Grounding (`OriginalTruckBuilder`, `TerrainChunkBuilder`, `HeroRouteDetail`, `TacticalHazards`, `OpeningPineCanopy`, `SkyAndDayNightSystem`, `PedestrianAndWildlifeAI`, `ProceduralPBRMaterials`):** Lifted `garuda-k650` cargo bed `0.26 m` on twin steel subframe risers so rear dual tyres never poke through the floor; replaced cube chicane boulders with fractured icospheres; grounded warning boards, winch bollards, retaining walls, closure A-boards, signs, prayer flags, and 4-corner tea-stall posts; tightened boulder/strata-slab slope caps; fixed pine canopy UV cutout holes, ridge shading, palette wetness re-apply, and excluded sheer cliffs from wildlife spawn spots. *(Honest note: one small floating blue-topped 4-legged object remains visible off the right cliff edge at `seg-main-01 sNorm ~0.54–0.56`.)*
- **What's New in `v0.9.16` (Grounded Fractured Rockfalls, Bus/Truck/Tractor Camera Fixes & Loaded Tractor Trailers):**
  - **Realistic Grounded Rockfalls & Disasters (`MountainDisasterDirector`, `WeatherAndDisasterSystem`):** Normalized radius-scaled fractured boulder cleavage + lifted matte granite/mud/snow tones, seated scree directly on road shoulders when no rock wall exists (eliminating floating rocks on flat/ridge segments), removed settle/`aftermath` teleport snaps, and upgraded non-physics fallback rockfalls to gravity ease-in + floor clamping + tumble rotation.
  - **Bus, Truck & Tractor Camera Cleanup (`OriginalBusBuilder`, `OriginalTruckBuilder`, `VehicleBuilderShared`, `GlbVehicleBundle`, `GameController`):** Eliminated floating truck-shell roof/visor/CB/pipe/switch clutter in GLB tractor `Cab` views, removed floating windshield poles & lowered fascia cap in the bus `Cab`, moved bus `Passenger` camera (`6`) into the clear center aisle (no seat back blocking view), aligned Garuda truck A-pillar grab handles flush, clamped GLB mirrors inside vehicle length, and centered `Chase`, `Orbit`, and Garage Showroom framing on the full tractor+trailer midpoint (plus hid disaster banner while Garage modal is open).
  - **Loaded Tractor Rear Cargo Trailers (`TractorTrailerBuilder`, `VehicleAnimationController`):** Added procedural textured rear trailers behind fleet tractors — bark-and-growth-ring **timber logs** with angled ratchet straps, **orchard sacks**, and low faceted heaped **quarry gravel** with matte angular rocks and rubber tyre tread lugs — with spinning trailer wheels.
- **What's New in `v0.9.15` (Realistic Mountain Disasters Visual Overhaul):**
  - **Soft Radial Dust/Snow Plumes (`MountainDisasterDirector`):** Replaced flat low-poly floating `CreateSphere` cloud balloons with soft organic multi-lobe radial alpha **billboard plumes** (`disableDepthWrite = true`, zero emissive washout), hidden during `warning` phases so nothing hovers mid-air before rocks impact, and kept low along the deck (`+0.35 m` max billow).
  - **Jagged Displaced Rock Boulders:** Replaced geometric polyhedral dice with deterministic **noise-displaced fractured `IcoSphere` boulders** with recomputed normals and matte dark granite/mud/snow materials (zero cartoonish glow).
- **What's New in `v0.9.14` (True Ackermann AI Steering + Track/Water/Mudslide Visual Fixes):**
  - **True Bicycle-Model Ackermann AI Steering (`TrafficAISystem`):** Replaced direct lateral shifting with true front-wheel steering physics — visible front wheels crank up to `±30°`, heading yaw turns via `(speed / wheelbase) * tan(steer)`, oncoming `-Z` and reversing directions compute accurate left/right arcs, and lateral movement comes **strictly** from `sin(headingYaw) * speed * direction * dt` (zero sideways sliding!).
  - **Fixed X-Ray Tire Tracks & Dust (`TyreTrackSystem`, `DustAndSpraySystem`):** Moved both meshes from `renderingGroupId = 1/2` (which cleared Babylon's depth buffer and drew tracks right across the windshield, dashboard, hood, and box-truck roof) back to **`renderingGroupId = 0`** so depth occlusion works properly.
  - **Fixed Stretched Cyan Water Shelf (`TerrainChunkBuilder`, `HeroRouteDetail`):** Replaced the flat horizontal `buildWaterFordMesh` box (which poked horizontally out of steep 10–14% mountain slopes) with a **10-row slope-following curved water ribbon** hugging local terrain banks, and tilted crossing foam streaks to match slope pitch.
  - **Grounded Matte Mudslide Plumes (`MountainDisasterDirector`):** Toned down emissive glow on mudslide/dust clouds so they blend naturally into mountain earth instead of glowing pancakes.
- **What's New in `v0.9.13` (AI Grounding & Real-Life Traffic Passing Overhaul):**
  - **Zero Floating Animals & Villagers (`PedestrianAndWildlifeAI`):** Removed the sky-launch flee bug (`y += 0.35 * speed * dt`), wired `MountainHeightField` directly into `LivingWorldEngine` (shared with traffic), added walkable inner-terrace spawning, per-frame terrain grounding (`-0.04 m` foot tuck), slope-pitch alignment, and slope-gradient caps (`<= 37°`, `maxWildlifeYDeltaM: 8.77 m → 0.27 m` while actively fleeing from the horn).
  - **Zero Floating AI Cars, Trucks & Buses (`TrafficAISystem` + `AIMeshFactory`):** Added 4-wheel terrain contact plane sampling across roadbeds, passing bays, and river ford dips, refreshed GLB bounding boxes before computing ground offset (`-0.02 m` tread tuck), and clamped non-pushed AI tires safely onto the road shelf.
  - **Real-Life AI Traffic Passing & Movement:** Eliminated magic sideways crab-walking while stopped, coupled lateral steering rate to real wheel speed, added dynamic nose **heading yaw** into lane shifts and reverse counter-steering, smoothed quaternion **slerp** across hairpins and segment joins, flipped `lateralOffsetM` when road tangents reverse across junctions, replaced jerky step braking with smooth deceleration ramps + yield hysteresis (`1.60 / 1.25 m`), removed idle contact jitter, and filtered animal/pedestrian braking strictly to creatures on the road corridor.
- **What's New in `v0.9.12` (Cliff-Fall Rescue Recovery & Dynamic 3D Mountain Disasters):**
  - **Himalayan Heavy Crane Rescue Recovery (`RECOVERY_DIALOG_ENABLED = true`):** Falling off a cliff or rolling over now triggers the interactive `OFF-ROAD CLIFF FALL` rescue modal showing exact vertical `Drop: N m below road` and `BRO Himalayan Heavy Crane Unit` responder info. Recover cleanly upright onto the nearest road segment via **Winch (`Enter` / `1`)** or **Tow (`2` / `T`)**, open on demand via **`R`**, the contextual HUD **`Rescue`** button (appears on cliff danger or extreme roll/pitch), the inline **`Rescue (R)`** cliff-warning button, or mobile **`VEH → Rescue`**.
  - **Dynamic 3D Mountain Disasters (`MountainDisasterDirector`):** Biome-matched live hazards across all 12 maps — **`rockslide`** (craggy boulders + dust plunging across the shelf), **`avalanche`** (rolling whiteout snow clouds + ice chunks), **`mudslide`** (debris & wet slick), and **`tremor`** (alpine seismic shock) — with 12 pooled 3D meshes, gravity/bounce trajectories that leave a `>= 3.1 m` drivable gap, physical boulder-hit impulse (`3.2–4.8 m/s`, `1.1 s` cooldown) + camera shake + chassis clatter, pulsing warning/active/aftermath HUD banners (`role="alert"`), **`+180 CR` Disaster Survivor bonus**, and Inspector test triggers (`F9`).
- **What's New in `v0.9.11` (Driving-Seat Outward View & Live Mirrors Overhaul):**
  - **Crystal-Clear Interior Glass (`interiorGlassMat`):** Eliminated the murky double-walled 40%-opaque slate windshield haze in `Cab` & `Passenger` views while keeping reflective tinted `glassMat` from exterior cameras.
  - **Unobstructed Sightlines, Hood & Corner Guide Poles:** Slimmed A-pillars, removed center split-windshield bars and the bus mid-cockpit `4.38` pillar, relocated the truck snorkel to the rear-cab corner, lifted sun visors/CB console `+0.10 m`, and added twin front-bumper chrome width-guide poles with amber balls.
  - **Live Rear-View Mirrors Fixed:** Disabled backface culling on mirror glass/RTT materials (which were previously culled by `scaling.x = -1`), slimmed mirror brackets, and widened mirror RTT FOV (`0.74 rad`) so both truck and bus live mirrors reflect cleanly.
  - **3D Sunlit Himalayan Massifs & Natural Cockpit Framing:** Added true 3D vertex normals, directional sun shading, granite strata/glacier couloirs, and valley mist to distant mountain rings (still 2 draw calls); tuned natural `1.01 rad` cockpit FOV, pulled eye point to `(-0.16, +1.11)`, and added **pointer-drag head-look (`±106°`), scroll zoom, slope horizon stabilization, and SnowRunner-style door-window cliff-lean**.
- **What's New in `v0.9.10` (Pro Camera Rig Overhaul):**
  - **Reference-Game Camera Angles (`C` cycle or direct `1`–`6` hotkeys):** `1` **Chase** (dead-center, roof-clearing elevation, apex peek, speed FOV, reverse look-behind), `2` **Cab** (6-dial cockpit + ETS2 steering-angle apex glance), `3` **Hood** (proud bonnet/flat-nose placement — zero wiper or GLB mesh clipping), `4` **Orbit Scout** (stopped world auto-spin; vehicle-relative 3/4 view over the open valley side with terrain clamping), `5` **Wheel Crawl** (dynamic cliff-side front-fender cam cleared past the cab ladder, aimed straight down the road edge), and `6` **Passenger** (bus aisle forward view).
  - **Interactive Free-Look & Zoom:** Pointer-drag orbits around the vehicle in `Chase` & `Orbit Scout`, mouse wheel zooms (`0.75×–1.38×`), double-click resets instantly, and `Chase` smoothly auto-recenters after `2.2 s` idle while moving.
- **What's New in `v0.9.9`:**
  - **50+ Reference-Game Tactical Set-Pieces (`TacticalHazardsSystem`):** 5 punishing-yet-fair archetypes across all 12 maps — `black_ice_sheet` (*SnowRunner Imandra*), `boulder_chicane` (*BeamNG / Expeditions*), `cliff_washout_pinch` (*ETS2 Kirkenes / Yungas*), `corduroy_mud_trap` (*SnowRunner Taymyr*), and `ridge_gale_saddle` — all with zero cliff guardrails and thin-instanced visuals.
  - **All 12 Maps Hardened (`Difficulty 4–5`, 9 Extreme):** Tighter single-lane widths (`4.3–5.8 m`), sharper hairpin apex pinches, deeper gorges (`210–510 m`), higher switchback cycles (`3.2–7.0`), expanded mud/snow-rut zones (`>= 3` per map), and hazard counts shown right on Main Menu cards.
  - **Live Mud/Ice/Gust Coupling + Quick-Winch & Skill Chain (`DrivingFunDirector`):** Physically couples `WaterfallsAndMudSystem.getMudDragAt` and `TacticalHazardsSystem.queryAt` into driving physics without modifying `src/physics/*`; adds **Quick-Winch (`Shift+W` / HUD / Mobile button)** with 3D taut amber-steel cable to inner-wall anchor bollards, **Live Off-Road Skill Chain & CR Banking** (`RAZOR EDGE`, `BOG CONQUEROR`, `CLEAN LINE`, `BLACK ICE SAVE`, `RETARDER DESCENT`, `NARROW PASS`), and **turbo wastegate flutter / chassis clatter / winch chirp** audio.
- **Strict Authenticity Policy:** Zero guardrails, concrete safety barriers, or invisible cliff-edge walls on extreme routes; zero fabricated FPS claims; zero stolen/unlicensed brand assets.
- **What's New in `v0.9.7`:**
  - **12 Distinct Hardcore Maps:** Added 5 new extreme passes (*Sach Pass Glacial Cornice*, *Yungas Mist Abyss*, *Spiti Shale Gorge*, *Karakoram Glacier Track*, *Siberian Taiga Mudway*) with full bridge/tunnel, waterfall, and mud/snow-rut coverage.
  - **SnowRunner-Inspired 6-Dial Cockpit:** Recessed chrome-bezeled 6-dial binnacle (Air PSI, Coolant, Speedo, Gear/RPM LCD, Tach, Fuel, Boost), 8 live telltales, brushed-metal switch bank, yellow/red air-brake knobs, animated H-pattern gearstick, A-pillar grab handles, overhead CB radio + coiled mic cord, and unobstructed camera framing on both truck and bus.
  - **Fixed Headlights ("Flash Light"):** Switched `SpotLight`s to `Light.FALLOFF_STANDARD`, boosted road throw (`range 140 m`, `intensity 14×`), set `maxSimultaneousLights = 6` across world/bridge/tunnel/mud PBR materials, and added feathered axial-gradient volumetric glow cones across procedural & GLB vehicles.
  - **Anti-Jitter Smooth 60 FPS:** Added zero-allocation `PoseSmoother` (120→60 Hz physics-to-render interpolation) + frame-rate-independent `CameraSpringSmoother`, preserving deterministic Havok physics state.
  - **Photogrammetry CC0 PBR & Botanical Foliage:** Integrated 21 self-hosted CC0 512px Poly Haven textures (`cliff`, `forest`, `leather`, `mud`, `snow`, `steel`, `timber`) with lifted natural rock exposure and alpha-cutout conifer needle-branch frond cards; fixed horizontal wheel-ring rotation bug.
  - **English-Only Survival Guide:** Removed Hindi tutorials & language toggle per owner direction.
- **Honest Limits:** Visuals are browser-native PBR (still below native PS5 SnowRunner parity). Physical Mac/iPhone 17 GPU FPS, real iOS Safari thumb comfort, physical USB/Bluetooth gamepad play, and VoiceOver/NVDA remain **unverified** pending owner hardware testing.

---

## 2. What Is Implemented Today

- **12 Distinct Hardcore Mountain & Off-Road Levels:** *Himalayan Pass*, *Border Checkpoint Pass*, *Desert Canyon*, *Snow Summit*, *Monsoon Valley*, *Autumn Forest*, *Night Ridge*, *Sach Pass Glacial Cornice*, *Yungas Mist Abyss*, *Spiti Shale Gorge*, *Karakoram Glacier Track*, and *Siberian Taiga Mudway* — each with unique route layout, road width (`4.2–6.0 m` single-lane shelf with widened `6.8–8.4 m` passing bays), elevation, weather, season, vegetation, props, bridges/tunnels, waterfalls/mud, and lighting.
- **152 Playable Vehicles (2 Original Procedural Heroes + 150 Distinct GLB Fleet Models):**
  - **Garuda K-650 Expedition 6x4** (440 HP, 2,150 Nm, 9-speed range gearbox, tandem rear dual-tire drive axles, cargo flatbed)
  - **Himachal Sherpa 420 Alpine Coach** (320 HP, 1,420 Nm, 4x4, passenger interior cabin, folding doors, roof luggage rack)
  - **150 Parametric GLB Fleet Models** (`50` trucks + `50` buses + `50` tractors), validated `150/150` by `scripts/validate-fleet.mjs`, browsable and drivable from the split-rail **Fleet Garage & 3D Showroom** (`44.5%` open center live turntable).
- **Principled Steering & Heavy Vehicle Physics:** Ackermann geometry, Pacejka-lite tyre model (peak/post-peak slip, load sensitivity, friction ellipse), bicycle-model yaw with understeer gradient, self-aligning return-to-center, weight transfer, rollover caps, `4L` low-range, diff-lock, AWD, retarder, air brakes, and hydrodynamic water drag.
- **Outer-Only Visual Damage Policy + Active Rescue Recovery:** Collisions deform outer body panels and crack windshields visually without degrading engine power or top speed (`INTERNAL_DAMAGE_ENABLED = false`), while cliff-falls and rollovers now open the Heavy Crane Recovery modal (`RECOVERY_DIALOG_ENABLED = true`) so drivers can winch or tow back onto the road.
- **World Realism & Infrastructure (`v0.9.6` M11):** Camera-anchored `SnowfallSystem` (preset-scaled primary flakes + blowing spindrift on *Snow Summit*/winter passes), `BridgesAndTunnelsSystem` (thin-instanced timber/Bailey gorge bridges with low wheel curbs & zero cliff guardrails + cantilevered rock-cut mountain half-tunnels with `>= 5.2 m` clearance), `WaterfallsAndMudSystem` (scrolling-foam cliffside waterfalls on *Monsoon Valley* & *Himalayan Pass* + road-surface mud/snow-rut zones), and upgraded layered pine/broadleaf/shrub foliage silhouettes.
- **Cross-Platform Input, Full UI Suite & Hindi i18n (`v0.9.6` M9/M13):**
  - Authoritative 24-action `InputActionRegistry` with live keyboard remapping (`H → J`, `P → K` Photo Mode, conflict swap, per-action unbind, locked `F9`/`Escape` protection), OS modifier chord & `Shift+H` guards, modal focus trapping (`useModalFocusTrap`), and menu-context gamepad navigation.
  - Interactive **World Map** (`M`, clickable HUD minimap, HUD `Map`, Menu `World Map`) with real road graph, elevation strip, passing bays, rockfall closure alerts, pan/zoom/recenter, and click-to-place custom waypoints; **Touch Layout Editor** (per-orientation drag/snap/scale/opacity/presets/undo-redo); 4-step **Quick-Start Survival Guide** with live keybindings; **English / हिन्दी (Hindi)** language toggle verified at `150%` UI scale (`0 px` overflow); procedural Web Audio **UI sound effects** (`UiAudioSystem`); and a dedicated **3/4 Hero Main Menu camera**.
  - First-class **mobile multi-touch controls** with neutral-start rotating circular SVG steering wheel (`±180°` unwrap + hub-crossing guard), PointerEvent/TouchEvent double-fire suppression, multi-touch `onPointerDown` discrete controls, top-right `CAM` + `MENU`, expandable `VEH` drawer, landscape & portrait Left-Handed mirror, and `>= 44×44px` targets (**0 overlaps** across `844×390` and `390×844`).
  - Unified slate-charcoal/sandstone/ivory design system (`--dr-ui-scale` `100/125/150%`), custom 24×24 stroke SVG icon set (zero emoji), first-paint lit 3D Main Menu, single-row desktop quick bar (`16.9%` HUD footprint at `1280×720`), and safe service-worker checkpoint reload deferral.
- **Autonomous Living World AI (`v0.9.6` M10/M12):** Up to 5 spaced AI trucks, buses, and cars negotiating single-lane passes (keep-left, side-pass preferred, passing-bay yielding, horn/headlight signaling, deadlock recovery), rerouting around bypass rockfalls, bounded **AI cliff-tumble physics** (`AiCliffTumble`) + pooled **fleet GLB AI models** (`AiGlbAdapter`), alongside pedestrians, wildlife, and offline Co-Driver/Dispatcher alerts.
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
| **Testing** | `vitest` `^5.1.2`, `fake-indexeddb`, `@playwright/test` `^1.59.1` | **31 suites / 1,149 unit & integration tests** + **4/4 Playwright E2E** + visual QA scripts |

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
| Cycle Camera / Photo Mode / World Map | `C` / `P` / `M` | `Chase` → `Cab` → `Hood` → `Orbit`; `Photo Mode` rebindable; `M` opens World Map |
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
├── scripts/                          # copy-havok-wasm, validate-fleet, v22-visual-qa, v22-level-shots, v23-full-qa
├── tools/fleet/                      # Deterministic Python generator for 150 GLB fleet vehicles
├── public/                           # icons/, wasm/HavokPhysics.wasm, models/ (150 GLBs), textures/cc0/
├── src/
│   ├── main.tsx / App.tsx            # React 19 entry & modal/input-context orchestration
│   ├── game/GameController.ts        # Babylon + Havok + AI + Mission orchestrator
│   ├── engine/                       # Engine, FixedTimestep, InputActionRegistry, InputManager, Presets, Governor
│   ├── world/                        # LevelCatalog, LevelRouteGenerator, RoadGraph, HeightField, Chunks, Origin, Sky, Weather, Snowfall, Bridges/Tunnels, Waterfalls/Mud
│   ├── vehicles/ & src/fleet/        # Procedural hero builders + 150-model GLB catalog/loader
│   ├── physics/                      # HeavyVehiclePhysics, SteeringPhysics, ComponentDamage, Recovery
│   ├── ai/                           # LivingWorldEngine, TrafficAI, AiCliffTumble, AiGlbAdapter, PassingBays, RockfallPlanner, Wildlife, Dispatcher
│   ├── missions/MissionManager.ts    # Cargo, Passenger Bus & Free Roam engine
│   ├── audio/                        # ProceduralAudioEngine + UiAudioSystem
│   ├── pwa/registerServiceWorker.ts  # Safe checkpoint SW update flow
│   ├── storage/                      # IndexedDbStore + SaveManager (SaveGameV1)
│   ├── schemas/                      # Engine-agnostic TypeScript interfaces + JSON data catalogs
│   └── ui/                           # Expedition HUD, MainMenu, GarageModal, SettingsModal, WorldMapModal, TouchLayoutEditorModal, TutorialModal, i18n, Minimap, MobileTouchControls, Icons
├── docs/                             # AI_HANDOFF, DEVELOPMENT_STATUS, ROADMAP, UI_*, OPEN_SOURCE_REFERENCES, graphics-overhaul/
└── tests/
    ├── unit/ & tests/integration/    # 31 suites / 1,149 passing tests
    └── e2e/                          # expedition-boot.spec.ts (2/2) + deadly-roads.spec.ts (2/2) = 4/4 PASS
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

# 4. Run Vitest unit & integration suites (31 files / 1,149 tests)
npm run test:unit

# 5. Build production + PWA bundle into dist/
npm run build

# 6. Preview production build locally at http://127.0.0.1:4173/
npm run preview

# 7. Validate 150 GLB fleet assets
node scripts/validate-fleet.mjs

# 8. Capture & verify v0.9.6 UI/input/world visual QA screenshots
npx playwright install chromium   # First time only
node scripts/v22-visual-qa.mjs
node scripts/v22-level-shots.mjs
node scripts/v23-full-qa.mjs
```

---

## 9. Verification & Benchmark Summary (`v0.9.6`)

- **TypeScript (`npm run typecheck`):** PASS (`0` errors).
- **Vitest (`npm run test:unit`):** **31 files / 1,149/1,149 tests PASS** (`0` failed, `0` skipped).
- **Production Build (`npm run build`):** PASS (Vite + PWA precache `183` entries).
- **Fleet Validation (`node scripts/validate-fleet.mjs`):** **150/150 GLBs valid** (`48.89 MB`, 1 pre-existing warning on 5 models `> 400 KB`).
- **Playwright Visual QA (`scripts/v22-visual-qa.mjs`, `scripts/v22-level-shots.mjs` & `scripts/v23-full-qa.mjs`):** `0` console errors, `0` page errors, `0` bounding-box overlaps across desktop `1280×720` (`16.9%` HUD footprint), narrow desktop `820×680`, `1920×1080`, mobile landscape `844×390`, mobile portrait `390×844`, 3 level captures (*Border Checkpoint Pass*, *Desert Canyon*, *Snow Summit* with active snowfall), and 7 `v23-*` captures (3/4 Hero Main Menu, World Map + custom waypoint, Touch Layout Editor, Hindi `हिन्दी` Quick-Start Guide at `150%` UI scale, Monsoon Valley waterfall, Night Ridge headlights, and Zoji Rock-Cut Gallery).
- **Playwright E2E (`desktop-chromium`):** **4/4 PASS** (`tests/e2e/expedition-boot.spec.ts` 2/2 + modernized `tests/e2e/deadly-roads.spec.ts` 2/2).
- **Hardware Status:** Headless SwiftShader (`~1.1–7.2 FPS` CPU rasterization) is **not** real GPU performance. Physical Mac GPU 60 FPS, physical iPhone 17 Safari touch comfort & Dynamic Island safe areas, real USB/Bluetooth gamepad play, and VoiceOver/NVDA remain **UNVERIFIED (pending owner device playtest)**.

---

## 10. Long-Term AAA & Cross-Platform Roadmap

Milestones 9–14 (`v0.9.5`–`v0.9.6`) establish the verified cross-platform input/UI suite, snowfall/bridges/tunnels/waterfalls/mud realism, AI cliff-tumble & pooled fleet GLB traffic, World Map, Touch Layout Editor, Tutorial, Hindi i18n, UI audio, and a `4/4` green E2E suite. Subsequent milestones in [`docs/ROADMAP.md`](docs/ROADMAP.md) continue into:
- **M15+:** Physical Mac & iPhone 17 hardware performance tuning, hand-authored hero GLB refinement, WebGPU WGSL sky maturity, endgame recovery-dialog restoration (per owner standing order), multiplayer/cloud saves, and future native platform ports once compiled and tested on target hardware.
