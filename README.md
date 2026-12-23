<div align="center">

<img src="assets/banner.png" alt="DEADLY ROADS banner" width="100%" />

### Himalayan off-road truck & bus simulator — in your browser

<p>
<a href="https://aryanchauhandev.github.io/deadly-roads-simulator/"><img src="https://img.shields.io/badge/%E2%96%B6%20Play%20live-GitHub%20Pages-red?style=for-the-badge" alt="Play live" /></a>
<a href="https://github.com/AryanChauhanDev/deadly-roads-simulator/releases"><img src="https://img.shields.io/github/v/release/AryanChauhanDev/deadly-roads-simulator?style=for-the-badge&color=orange" alt="Latest release" /></a>
<img src="https://img.shields.io/badge/live%20build-v0.9.16-D5B278?style=for-the-badge" alt="Live build v0.9.16" />
<img src="https://img.shields.io/badge/tests-1%2C335%20passing-brightgreen?style=for-the-badge" alt="1,335 tests passing" />
<img src="https://img.shields.io/badge/E2E-3%2F4%20desktop%20%2B%20v0.9.16%20QA-brightgreen?style=for-the-badge" alt="E2E and v0.9.16 QA passing" />
<img src="https://img.shields.io/badge/Babylon.js-9-CC292B?style=for-the-badge&logo=babylondotjs&logoColor=white" alt="Babylon.js 9" />
<img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
</p>

<img src="https://skillicons.dev/icons?i=ts,react,vite,git,githubactions&theme=dark" alt="TypeScript, React, Vite, Git and GitHub Actions" />

</div>

<img src="https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0912-sach-avalanche-surge-1280.png" alt="DEADLY ROADS v0.9.12 Sach Pass Snow Avalanche Surge — rolling snow cloud plunging off the cliff edge, active crimson disaster alert, contextual Rescue button" width="100%" />

## Current status (v0.9.23)

DEADLY ROADS is an original, browser-native heavy-vehicle simulator set on narrow Himalayan cliff roads with **zero guardrails**. The current playable build (`v0.9.23`) is live on GitHub Pages and developed on the `muse/graphics-ui-overhaul` branch; the detailed engineering documentation below describes the foundation systems.

### What is in the game today

- **S++ procedural audio engine for ALL 152 vehicles (`v0.9.23`)** — replaced raw oscillator buzz with deterministic per-vehicle acoustic DNA (`VehicleAcousticProfile.ts`) and phase-locked 4-revolution cylinder-firing PCM combustion buffers (`CombustionSynthBuffer.ts`) across **I3, I4, I6, V8, V12, vintage 1/2-cyl thumper tractors, and true EV city buses** (inverter PWM whine + AVAS pedestrian hum + regen braking, zero combustion). Includes dual organ-pipe exhaust formant resonators, load-reactive bark & diesel knock, choppy Jake/compression brake, spool-lagged turbulent turbo + wastegate flutter/BOV (boosted by `turbo_tune`), straight-cut spur-gear whine, vehicle auxiliaries (reefer chiller, cement mixer drum, hydraulic pump, cooling fan), tuned multi-tube brass/air horns, diesel starter crank + ignition catch, gear-shift clunk + range hiss, bus pneumatic doors, air-governor purge sneeze, reverse beeper, cab acoustic insulation, stereo rock-cut tunnel & canyon convolution reverb, and master dynamics compressor (`1,350` passing tests across `43` suites).
- **AAA category-specific cockpits for ALL 150 vehicles (`v0.9.22`)** — dedicated **ETS2/SnowRunner truck cockpit** (curved glare-shield brow, unobstructed 6-dial + LCD binnacle, center OLED `NAV · GPS` + climate/rocker console, round air-brake knobs, thicker 4-spoke wheel), **Bus Simulator 21 touring coach cockpit** (low-slung panoramic dash with **65–72% clear road view**, outboard transit route/door terminal, flatter coach wheel, A-pillars), and **Farming Simulator 25 agricultural tractor cockpit** wired to **all 50 GLB tractors** (narrow centerline RPM/gear/bar-graph pod, 3-spoke wheel + spinner knob, right-hand armrest joystick/levers + field monitor, sculpted painted hood matching livery, vertical matte-black diesel exhaust stack, ROPS/cab pillars; **`42–48 pres · 25–27 ren · WebGL2`**, **`0 console errors`** live).
- **150 GLB rig audit, tractor hitch clearance, grounded spawn/recovery & clean bus passenger view (`v0.9.20`–`v0.9.21`)** — removed protruding procedural donor `suspensionArmPivot` blocks and world-AABB wheel rescaling across all 150 GLB trucks/buses/tractors (`0/150` wheel-radius/ground mismatches); scaled tractor interior donor parts and cleared true GLB `body.minZ` rear overhangs so all 50 tractor trailers hitch cleanly behind the tractor/backhoe; paused physics during async `startMission()` swaps, tightened saved-pose ground-snap (`> 0.18 m`), and added origin rebase + `chunkStreamer.preloadAround()` to `winchRecover()`/`towRecover()`; moved GLB `Passenger` camera (`6`) to a clean front co-driver windshield view (`60 pres · 30 ren · WebGL2`, **`0 console errors`** live on `Himalayan Pass`).
- **4× Cab FPS, zero WebGL2 shader errors, clean GLB cabs & trailers on ALL tractors (`v0.9.18`–`v0.9.19`)** — enforced `mirrorRefreshRate` cadence + skipped `_skirt`/`_lod2` inside mirror RTTs + reused `Color3` instances in the 120 Hz loop (live `Desert Canyon` `Cab` jumped from **`12 → 44–51 pres · 29–35 ren`**, `Chase` **`54–60 pres · 28–30 ren`**); reduced `TerrainSplatPlugin` samplers under WebGL2 `MAX_TEXTURE_IMAGE_UNITS(16)` (**`0 console errors`** live, rich sandstone cliffs); hid floating `cab-shell-detail` & overhead `interior` mirror on all GLB vehicles in `Cab`; clamped vertical `dy` drops in `TyreTrackSystem` (zero vertical track curtains); added `preloadAround()` + road/ground height snapping on Garage vehicle swaps; deduplicated repeated `Co-Driver` alerts; and attached loaded rear cargo trolleys (`logs`, `sacks`, `gravel`, spinning wheels) to **all AI tractors** alongside **50/50** catalog tractors.
- **Mid-drive map disappearance & environment grounding fix (`v0.9.17`)** — fixed Babylon 9's frozen-node `computeWorldMatrix(true)` short-circuit so floating-origin rebases properly unfreeze/recompute/re-freeze chunk roots, children, bridges, and waterfalls with fresh bounding spheres; smoothed `cliffSide` weights, switchback `corridorAnchors`, and Voronoi bisectors across all 12 levels (eliminating 80–179 m / 4 m vertical cliff tears); lifted the `garuda-k650` cargo bed `0.26 m` on twin steel risers so rear tyres clear the floor; replaced cube chicane boulders with fractured rocks; grounded warning boards, bollards, signs, A-boards, prayer flags, retaining walls, and 4-corner tea-stall posts; tightened steep-slope rock/slab caps; fixed pine canopy cutout UVs, ridge shading, palette wetness re-apply, and wildlife cliff exclusion. *(Honest note: one small floating blue-topped 4-legged object remains visible off the right cliff edge at `seg-main-01 sNorm ~0.54–0.56`.)*
- **Grounded fractured rockfalls, camera overhaul & loaded tractor trailers (`v0.9.16`)** — radius-scaled fractured boulder cleavage with lifted matte rock/mud/snow tones, zero floating rocks on flat/no-wall terrain, removed settle/`aftermath` teleport snaps; cleaned floating truck-shell clutter from GLB tractor `Cab` views, removed floating windshield poles & moved bus `Passenger` camera (`6`) into the clear center aisle, aligned truck A-pillar grab handles flush, centered `Chase`/`Orbit`/Garage framing on full tractor+trailer rigs, hid disaster banners inside Garage; and added textured rear cargo trailers behind tractors (**timber logs** with growth rings & straps, **orchard sacks**, heaped **quarry gravel**) with spinning trailer wheels.
- **Realistic mountain disasters visual overhaul (`v0.9.15`)** — replaced floating low-poly sphere cloud balloons with **soft feathered radial-alpha billboard dust/snow plumes** (hidden during `warning` phases, low on the roadbed) and replaced geometric polyhedral dice with **jagged noise-displaced fractured rock boulders** using matte zero-emissive granite/mud/snow materials.
- **True Ackermann AI steering & Yungas visual bug fixes (`v0.9.14`)** — replaced direct lateral offset shifting with **kinematic bicycle-model Ackermann steering** (`±30°` front wheels, real `headingYaw` arcs across forward/oncoming/reverse traffic — zero sideways sliding); moved `TyreTrackSystem` & `DustAndSpraySystem` back to **`renderingGroupId = 0`** (eliminating X-ray tracks painted across cab/windshield/roof); replaced the flat horizontal ford water box with a **10-row slope-following ribbon** + tilted foam streaks (eliminating the stretched cyan cliff ribbon); and grounded matte mudslide clouds.
- **AI grounding & real-life traffic passing (`v0.9.13`)** — fixed flying wildlife & villagers (removed sky-launch flee bug, wired shared `MountainHeightField` grounding, slope-gradient cap `<= 37°`, `maxWildlifeYDeltaM: 0.27 m` while fleeing), fixed floating AI cars/trucks/buses via **4-wheel terrain contact sampling** & refreshed GLB bounding grounding, and upgraded AI passing to **real-life movement** (zero stopped crab-walking, speed-coupled steering, dynamic nose heading yaw, smooth quaternion slerp across segment joins, monotonic deceleration ramps + yield hysteresis, and road-corridor-only creature braking).
- **Cliff-fall rescue recovery & dynamic 3D mountain disasters (`v0.9.12`)** — re-enabled **Heavy Crane Rescue Recovery** (`RECOVERY_DIALOG_ENABLED = true`) with exact vertical drop readout (`Drop: N m below road`), **`Enter` / `1` Winch**, **`2` / `T` Tow**, **`R`** / contextual HUD **`Rescue`** / inline cliff-warning **`Rescue (R)`** / mobile **`VEH → Rescue`**, plus **`MountainDisasterDirector`** delivering biome-matched **3D rockslides, avalanches, mudslides, and tremors** across all 12 maps (12 pooled meshes, physical boulder-hit impulse, pulsing warning/active/aftermath banners, and `+180 CR` survivor bonus).
- **Driving-seat outward view & live mirrors overhaul (`v0.9.11`)** — ultra-clear `interiorGlassMat` swap inside `Cab`/`Passenger` views (eliminating double-walled murky windshield haze), slimmed A-pillars, removed center split-windshield bars and bus `4.38` mid-cockpit pillar, rear-cab relocated snorkel, twin amber front-corner width-guide poles, **fixed live wing mirrors** (`backFaceCulling = false` + `0.74 rad` RTT FOV), **3D sunlit granite-and-glacier distant mountain rings**, natural `1.01 rad` cockpit FOV framing hood + road + 6 dials + steering wheel, **pointer-drag head-look (`±106°`)**, slope horizon stabilization, and **SnowRunner-style door-window cliff-lean**.
- **Pro camera rig overhaul (`v0.9.10`, `C` or direct `1`–`6` hotkeys)** — `1` **Chase** (dead-center, roof-clearing, apex peek, reverse look-behind), `2` **Cab** (6-dial cockpit + ETS2 steering-angle apex glance), `3` **Hood** (proud bonnet/flat-nose clearance across truck, bus & 150 GLB fleet vehicles), `4` **Orbit Scout** (no auto-spin; vehicle-relative 3/4 valley-side view with terrain clamping), `5` **Wheel Crawl** (dynamic cliff-side front fender aimed straight down the road edge), `6` **Passenger** (bus aisle forward view), plus **pointer-drag free-look**, **scroll zoom** (`0.75×–1.38×`), double-click reset, and smooth `Chase` auto-recenter.
- **12 hardened extreme levels (`v0.9.9`, Difficulty 4–5)** — 9 Extreme (`5/5`) and 3 Severe (`4/5`) passes with tighter single-lane widths (`4.3–5.8 m`), sharper hairpin apex pinches, deeper gorges (`210–510 m`), expanded mud/snow-rut zones (`>= 3` per map), and **50+ reference-game tactical set-pieces**: `black_ice_sheet` (*SnowRunner Imandra*), `boulder_chicane` (*BeamNG / Expeditions*), `cliff_washout_pinch` (*ETS2 Kirkenes / Yungas*), `corduroy_mud_trap` (*SnowRunner Taymyr*), and `ridge_gale_saddle`.
- **Live mud/ice/gust coupling, Quick-Winch & Skill Chain (`v0.9.9`)** — couples `WaterfallsAndMudSystem.getMudDragAt` and `TacticalHazardsSystem.queryAt` directly into driving dynamics (rewarding `4L`, `Diff-Lock`, `AWD`, and `Retarder`), adds **SnowRunner-style Quick-Winch (`Shift+W` / HUD / Mobile button)** with 3D taut amber-steel cable to inner-wall anchor bollards, **Live Off-Road Skill Chain & CR Banking** (`RAZOR EDGE`, `BOG CONQUEROR`, `CLEAN LINE`, `BLACK ICE SAVE`, `RETARDER DESCENT`, `NARROW PASS`), and **turbo wastegate flutter / chassis clatter / winch chirp** Web Audio.
- **World realism & mountain infrastructure (`v0.9.7`)** — camera-anchored snowfall & blowing spindrift on *Snow Summit*, timber/Bailey gorge bridges (low wheel curbs only, zero cliff guardrails), cantilevered rock-cut mountain half-tunnels (`>= 5.2 m` clearance), animated cliffside waterfalls on *Monsoon Valley* & *Himalayan Pass*, interactive mud/snow-rut drag zones, and upgraded layered pine/broadleaf foliage.
- **152 playable vehicles** — 2 original procedural hero vehicles (Garuda K-650 Expedition 6x4 & Himachal Sherpa 420 Alpine Coach) plus 150 distinct parametric GLB fleet models (50 trucks, 50 buses, 50 tractors) in the split-rail **Fleet Garage & 3D Showroom** (`44.5%` open center live turntable), with search, sorting, specifications, and drive-any support.
- **Principled steering physics** — Ackermann geometry, a Pacejka-lite tyre model with peak and post-peak grip, understeer gradient, self-aligning return, weight transfer, rollover caps, and surface-dependent grip (tarmac, rock, gravel, water, mud, snow).
- **AI traffic (`v0.9.7`)** — oncoming trucks and buses keep left, negotiate single-lane conflicts, side-pass where geometry allows, yield into passing bays, keep following distance, tumble off cliffs with bounded terrain/water physics when knocked over, and load pooled fleet GLB models alongside procedural fallbacks.
- **SnowRunner-inspired driver-seat cab view (`v0.9.8`)** — fixed steering column pitch so the sleek `0.40 m` matte-leather 4-spoke wheel (amber 12-o'clock centering stripe, brushed-aluminum spokes & horn crest) sits unobstructed in view; contoured glare-shield binnacle with brushed-aluminum 6-dial fascia (`alphaCutOff` cutouts, zero black box), 4 hex mounting bolts, proud glowing `AWD`/`BEAM` telltales, glare-clamped night LCD readout, rugged `CH 19` CB/GPS head unit, toggle switch pods, warm interior fill light, red/yellow air-brake knobs, functional mirrors, and A-pillar grab handles.
- **Cross-platform controls & full UI suite (`v0.9.8`)** — authoritative 24-action input registry with live keyboard remapping (`H → J`, `P → K` Photo Mode, per-action unbind, locked `F9`/`Escape` protection), interactive **World Map** (`M` / clickable minimap, real road graph, elevation strip, passing bays, rockfalls, custom waypoints), **Touch Layout Editor** (drag/snap/scale/opacity/presets/undo-redo per orientation), English-only 4-step **Quick-Start Survival Guide**, procedural Web Audio UI SFX, dedicated **3/4 Hero Main Menu camera**, neutral-start rotating circular multi-touch steering wheel, landscape & portrait Left-Handed mirror, and `>= 44×44px` touch targets.
- **Performance systems** — 60 FPS frame-rate lock, browser frame generation (camera reprojection), adaptive quality governor, draw-call budgets, 60 Hz visual-tick offload, dirty-only modal redraw gating, safe service-worker checkpoint updates, and session persistence.
- **Damage & recovery model** — exterior visual damage only (`INTERNAL_DAMAGE_ENABLED = false`), so impacts never reduce engine power or top speed; cliff-falls and rollovers open the Heavy Crane Recovery modal (`RECOVERY_DIALOG_ENABLED = true`) to winch or tow back onto the road.
- **1,350 automated tests** across 43 suites + **live `v0.9.22` browser playtest** (`0 console errors`, Himalayan Pass + Desert Canyon + Garage trucks/buses/tractors) + `150/150` GLB fleet & `152/152` acoustic DNA validation covering floating-origin rebase matrix/bounds stability, 12-level terrain continuity, mirror cadence, shader sampler limits, tractor trailers, Ackermann AI steering, AI grounding, rescue recovery, 3D mountain disasters, outward cab sightlines, live mirrors, pro camera rig, tactical hazards, Quick-Winch, Skill Chain, world realism, fleet, steering, traffic cliff-tumble, dashboard telemetry, input remapping, mobile multi-touch ergonomics, and graphics presets.

### Screenshots (`v0.9.22` – `v0.9.12` Genuine Gameplay)

| **Live FS25-Style Tractor Cockpit — `Altai 982` (`v0.9.22`)** | **Live Himalayan Bus Passenger Co-Driver (`v0.9.21`)** |
|---|---|
| ![Tractor Cockpit Live v0.9.22](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0922-tractor-cockpit-live.png) | ![Bus Passenger Live v0.9.21](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0921-bus-passenger-live.png) |
| **Live Desert Canyon — Altai 982 Gravel Trailer (`v0.9.19`)** | **Himalayan Cliff Highway & Clean Bed (`v0.9.17`)** |
| ![Desert Canyon Live v0.9.19](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0919-desert-canyon-live.png) | ![Post-Rebase Drive v0.9.17](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0917-post-rebase-drive-1280.png) |
| **Clean Tremor Warning Cab (`v0.9.15`, Zero Balloon Cloud)** | **Rockslide Warning Chase (`v0.9.15`, Displaced Rocks)** |
|---|---|
| ![Clean Yungas Cab v0.9.14](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0914-yungas-cab-clean-1280.png) | ![Yungas Chase Oncoming AI v0.9.14](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0914-yungas-tracks-ford-chase-1280.png) |
| **Grounded AI Truck — Flush Tires on Cliff Shelf (`v0.9.13`)** | **Grounded Wildlife & Terrain Shelf (`v0.9.13`, `ΔY 0.27 m`)** |
|---|---|
| ![Grounded AI Truck v0.9.13](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0913-ai-traffic-grounded-1280.png) | ![Grounded Wildlife v0.9.13](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0913-wildlife-grounded-1280.png) |
| **Cliff-Fall Heavy Crane Rescue Modal (`v0.9.12`, `DROP: 41 M`)** | **Recovered Upright on Road (`v0.9.12`, `CLIFF EDGE 1.38 M`)** |
|---|---|
| ![Cliff Fall Rescue Modal v0.9.12](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0912-cliff-fall-rescue-modal-1280.png) | ![Recovered On Road v0.9.12](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0912-recovered-on-road-1280.png) |
| **Live Rockslide Strike (`v0.9.12`, Flying Boulders + Dust)** | **Sach Pass Avalanche Surge (`v0.9.12`, Snow Wall + Alerts)** |
| ![Live Rockslide Strike v0.9.12](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0912-live-rockslide-strike-1280.png) | ![Sach Pass Avalanche Surge v0.9.12](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0912-sach-avalanche-surge-1280.png) |
| **Truck Driving-Seat Outward View (`v0.9.11`, Clear Glass + Guide Poles)** | **Bus Driving-Seat Outward View (`v0.9.11`, Live Coach Mirror)** |
|---|---|
| ![Truck Cab Outward View v0.9.11](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0911-truck-cab-outward-1280.png) | ![Bus Cab Outward View v0.9.11](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0911-bus-cab-outward-1280.png) |
| **Truck Cab — Right Cliff-Peek & Door-Window Lean (`v0.9.11`)** | **Truck Exterior Chase — Rear Snorkel & Glass (`v0.9.11`)** |
| ![Truck Cab Cliff Peek v0.9.11](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0911-truck-cab-cliff-peek-1280.png) | ![Truck Exterior Chase v0.9.11](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0911-truck-chase-exterior-1280.png) |
| **`1` Chase — Centered Roof-Clearing (`v0.9.10`)** | **`2` Cab — 6-Dial Cockpit (`v0.9.10` Before Overhaul)** |
| ![Chase Camera v0.9.10](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0910-cam1-chase-1280.png) | ![Cab Camera v0.9.10](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0910-cam2-cab-1280.png) |
| **`3` Hood — Clear Bonnet Sightline (`v0.9.10`)** | **`4` Orbit Scout — Valley-Side 3/4 (`v0.9.10`)** |
| ![Hood Camera v0.9.10](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0910-cam3-hood-1280.png) | ![Orbit Scout Camera v0.9.10](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0910-cam4-orbit-scout-1280.png) |
| **`5` Wheel Crawl — Cliff-Side Fender (`v0.9.10`)** | **Sach Pass — Black-Ice Switchback (`v0.9.9`, `WINCH 3m`)** |
| ![Wheel Crawl Camera v0.9.10](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v0910-cam5-wheel-crawl-1280.png) | ![Sach Pass Black-Ice Switchback](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v099-black-ice-sach-pass-1280.png) |
| **Zoji Scree Chicane (`v0.9.9`, `CLEAN LINE` + `WINCH 22m`)** | **Monsoon Corduroy Mire — Cab View (`v0.9.9`, `+16.8%`)** |
| ![Zoji Scree Chicane](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v099-boulder-chicane-winch-1280.png) | ![Monsoon Corduroy Mire Cab View](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v099-cab-hazard-drive-1280.png) |
| **Bus Cab — Day (`v0.9.8`)** | **Night Cab & Working Headlights (`v0.9.8`)** |
| ![Bus Cab Day](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v098-bus-cab-day-1280.png) | ![Night Cab Headlights](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v098-night-cab-headlights-1280.png) |
| **Interactive Expedition World Map** | **Zoji Rock-Cut Half-Tunnel (Himalayan Pass)** |
| ![Interactive World Map](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v23-world-map-1280.png) | ![Zoji Rock-Cut Half-Tunnel](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v23-bridge-tunnel-1280.png) |
| **Monsoon Valley Rain & Waterfall** | **Snow Summit (Active Snowfall & Fog)** |
| ![Monsoon Valley Waterfall](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v23-monsoon-waterfall-1280.png) | ![Snow Summit](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v22-level-snow-summit.png) |
| **Desert Canyon** | **Sach Pass Glacial Cornice (`v0.9.7`)** |
| ![Desert Canyon](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v22-level-desert-canyon.png) | ![Sach Pass Glacial Cornice](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v097-sach-pass-1280.png) |
| **Mobile driving (`v0.9.7` touch wheel & pedals)** | **Fleet Garage & 3D Showroom (152 Vehicles)** |
| ![Mobile driving](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v097-mobile-land-844x390.png) | ![Fleet Garage & 3D Showroom](https://raw.githubusercontent.com/AryanChauhanDev/deadly-roads-simulator/muse/graphics-ui-overhaul/docs/graphics-overhaul/screenshots/v22-desktop-garage-1280.png) |

### Play and run

- **Play now:** https://aryanchauhandev.github.io/deadly-roads-simulator/ (hard-refresh with `Cmd+Shift+R` if an older cached build appears; the menu/HUD shows the `v0.9.22` version marker).
- **Run locally:** `npm ci && npm run build && npm run preview`, then open the local preview URL.
- **Controls:** WASD/arrows to drive, `C` to cycle cameras or `1`–`6` direct hotkeys (mouse drag to orbit, scroll to zoom, double-click to reset), `Shift+W` for Quick-Winch, `R` / HUD `Rescue` for Heavy Crane recovery (`Enter`/`1` winch, `2`/`T` tow), `M` for World Map, `P` for photo mode, `F9` for the dev inspector (incl. disaster triggers), `Shift+H` to toggle HUD; all driving keys are remappable in `Settings → Controls & Remap`. Multi-touch controls (with a built-in Touch Layout Editor and `VEH → Rescue`) appear automatically on mobile.

### Honest limits

The game is stylized and procedural, not AAA or SnowRunner-equivalent. Real-device frame rates depend on the player's GPU; headless SwiftShader test numbers are CPU rasterization and are never presented as device performance. Physical Mac/iPhone 17 GPU FPS, real iOS Safari thumb comfort, and physical gamepad play remain unverified pending owner hardware testing. See `KNOWN_ISSUES.md` and `docs/ROADMAP.md` on `muse/graphics-ui-overhaul` for full status.

---

# DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR

> **Web-First 3D Extreme Himalayan Single-Lane Off-Road Truck & Passenger Bus Driving Simulator**  
> Powered by **Babylon.js 9**, **Havok WebAssembly Physics**, **React 19**, **TypeScript**, **VitePWA**, **Procedural Web Audio**, and **IndexedDB**.

---

## Table of Contents

1. [Project Vision & Scope](#1-project-vision--scope)
2. [Milestone 1 — Implemented Vertical Slice](#2-milestone-1--implemented-vertical-slice)
3. [Technology Stack](#3-technology-stack)
4. [Architecture & Core Subsystems](#4-architecture--core-subsystems)
   - [4.1 Rendering, Fixed-Timestep & Floating Origin](#41-rendering-fixed-timestep--floating-origin)
   - [4.2 Extreme Single-Lane Mountain Corridor](#42-extreme-single-lane-mountain-corridor)
   - [4.3 Heavy Vehicle Physics & 18-Channel Destruction](#43-heavy-vehicle-physics--18-channel-destruction)
   - [4.4 Original Articulated Vehicles](#44-original-articulated-vehicles)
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

## 1. Project Vision & Scope

**DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR** is an original, skill-based heavy-vehicle mountain simulation built around narrow, unpaved cliffside passes where driver judgment—weight transfer, braking thermal management, low-range gearing, and oncoming traffic negotiation—determines survival.

This repository currently ships **Milestone 1 (Initial Web Playable Build)**: a browser-native 3D simulation of a **5.1 km Himalayan single-lane corridor** designed with modular JSON schemas for continued browser development and future route expansion.

- **Strict Authenticity Policy:** Zero guardrails, concrete safety barriers, or invisible cliff-edge walls on extreme routes; zero fabricated FPS claims; zero stolen/unlicensed brand assets.

---

## 2. Milestone 1 — Implemented Vertical Slice

- **5.1 km Himalayan Single-Lane Corridor** (`seg-main-01` through `seg-main-05`, `2.8–4.5 m` road shelf) plus a **`1,096 m` alternate ridge bypass** (`seg-alt-ridge`), widened **`6.5–8.0 m` passing bays**, water-crossing fords (`0.45–0.49 m`), and `200–450 m` sheer gorge drop-offs.
- **Two Original Articulated Heavy Vehicles:**
  - **Garuda K-650 Expedition 6x4** (440 HP, 2,150 Nm, 9-speed range gearbox, tandem rear dual-tire drive axles, cargo flatbed)
  - **Himachal Sherpa 420 Alpine Coach** (320 HP, 1,420 Nm, 4x4, 34-passenger interior cabin, pneumatic folding doors, roof luggage rack)
- **Havok WASM + Custom Heavy-Vehicle Physics:** 4/6-wheel raycast suspension, anti-roll stabilization, cargo/passenger CG shift, `4L` low-range, differential locks, AWD toggle, engine retarder, air-brake PSI depletion, brake fade above `65%` heat, and hydrodynamic water drag.
- **Progressive Destruction & Recovery:** 18-channel component damage (`chassis`, `engine`, `steering`, `brakes`, `headlights`, `windshield`, 6 suspension channels, 6 wheel channels), real-time vertex mesh denting (`<= 0.34 m`), 4-stage cracked windshield texture, natural cliff falls with **no auto-reset**, and paid Winch / Garage Tow recovery.
- **Autonomous Living World AI:** Independent AI trucks, buses, and cars that negotiate single-lane conflicts via horn/headlight signaling, yield/reverse into passing bays without clipping, reroute onto `seg-alt-ridge` during bypass rockfalls or wait/reverse/request recovery at dead-end rockfalls, alongside village pedestrians, mountain wildlife, and offline Co-Driver/Dispatcher alerts.
- **Missions, Garage & PWA:** Cargo Haul (*Baltal Supply Run*), Multi-Stop Passenger Bus (*Zoji Ridge Express*), and *Himalayan Free Roam*, full paint/LHD-RHD/upgrade Garage, procedural Web Audio synthesis, IndexedDB save/load, desktop/mobile controls, and VitePWA offline support.

---

## 3. Technology Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| **3D Rendering** | `@babylonjs/core` `^9.40.0` | Babylon.js WebGL2 runtime currently used by default; WebGPU/WGSL remains opt-in while a browser pipeline validation error is unresolved |
| **Physics Engine** | `@babylonjs/havok` `^1.3.14` | WebAssembly rigid-body & raycast collision world (`HavokPhysics.wasm`), stepped in 1:1 lockstep at `120 Hz` |
| **UI Framework** | `react` `^19.3.1`, `react-dom` `^19.3.1` | Dark-charcoal/amber HUD, Main Menu, Garage, Settings, Recovery, Dev Inspector, and Multi-Touch Controls |
| **Language & Build** | `typescript` `^5.8.3`, `vite` `^8.4.4`, `vite-plugin-pwa` `^2.0.0` | Strict TS checking, production bundling, Workbox offline service worker + PWA manifest |
| **Audio & Storage** | Web Audio API, `IndexedDB` (`localStorage` fallback) | Procedural diesel/turbo/retarder/horn/weather synthesis and versioned `SaveGameV1` persistence |
| **Testing** | `vitest` `^5.1.2`, `fake-indexeddb`, `@playwright/test` `^1.59.1` | 31 unit/integration checks on this branch plus Desktop (`1280×720`) and Mobile (`390×844`) Chromium E2E suite; full software-rendered E2E currently has a documented timeout |

---

## 4. Architecture & Core Subsystems

### 4.1 Rendering, Fixed-Timestep & Floating Origin
- **`BabylonEngineManager`** (`src/engine/BabylonEngineManager.ts`): Uses the browser-verified WebGL2 path by default. `?renderer=webgpu` enables WebGPU for diagnosis; the current tested scene reports a fragment-input limit validation error and renders black, so WebGPU is not yet a supported default. The backends are selected before scene creation.
- **`FixedTimestepLoop`** (`src/engine/FixedTimestepLoop.ts`): Runs simulation ticks at `FIXED_DT = 1/120 s` (`MAX_SUBSTEPS_PER_FRAME = 4`) in 1:1 lockstep with Havok's `physicsEngine._step(dt)`, and supports selectable `30` / `60 FPS` mobile frame pacing.
- **`FloatingOriginManager`** (`src/world/FloatingOriginManager.ts`): Rebases world coordinates whenever player local offset exceeds `500 m`, shifting static chunks, dynamic bodies, AI agents, and rockfall boulders while toggling `disablePreStep = false` so Havok colliders stay synchronized without FP32 jitter.
- **`GraphicsPresetManager`** (`src/engine/GraphicsPresetManager.ts`) & **`PerformanceGovernor`** (`src/engine/PerformanceGovernor.ts`): Manages `Low`, `Medium`, `High`, `Ultra`, and `Cinematic` profiles (hardware scaling, shadow cascades, RTT mirror resolution, FXAA/bloom/ACES tone mapping) and tracks rolling 60-frame FPS, `frameMs`, `physicsStepMs`, draw calls, vertices, chunks, and JS heap.

### 4.2 Extreme Single-Lane Mountain Corridor
- **`RoadGraphSampler`** (`src/world/RoadGraphSampler.ts`): Builds ~2 m resolution lookup tables along centripetal Catmull-Rom splines defined in `src/schemas/data/himalayan_route.json`, supporting cosine-bell passing bay widening and Dijkstra alternate-path routing (`findShortestRoute`).
- **`MountainHeightField`** (`src/world/MountainHeightField.ts`): Continuous heightfield with a `24 m` spatial hash carving the narrow shelf road directly into steep schist cliffs (`200–450 m` drops) and riverbed fords.
- **`ChunkStreamer` & `TerrainChunkBuilder`** (`src/world/ChunkStreamer.ts`, `src/world/TerrainChunkBuilder.ts`): Streams `256×256 m` terrain chunks across LOD `0` (`480 m`, `48×48` Havok `PhysicsShapeMesh`), LOD `1` (`820 m`, `24×24`), and LOD `2` (`1300 m`, `12×12`) with `ThinInstance` mountain pines, alpine shrubs, and boulders.

### 4.3 Heavy Vehicle Physics & 18-Channel Destruction
- **`HeavyVehiclePhysics`** (`src/physics/HeavyVehiclePhysics.ts`): Simulates axle raycast suspension, anti-roll bars, dynamic cargo/passenger mass & CG shifts, 6/9-speed ratios, surface friction (`gravel`, `mud`, `rock`, `water_crossing`), crosswind, and thermal brake fade—with a headless analytical fallback for unit tests.
- **`ComponentDamageSystem` & `VehicleDeformationSystem`** (`src/physics/ComponentDamageSystem.ts`, `src/vehicles/VehicleDeformationSystem.ts`): Maps collision impulses to 18 vehicle subsystems—causing real steering pull, brake fade, wheel drag/wobble, engine misfires (`< 60%` health), vertex denting, and 4-level cracked windshield textures.
- **`RecoverySystem`** (`src/physics/RecoverySystem.ts`): Detects overturned (`> 72°`), off-road cliff falls (`cliffEdgeDistM < -3.5`), destroyed engines, or empty tanks without instant auto-resets, dispatching paid Winch-to-Road or Tow-to-Garage recovery.

### 4.4 Original Articulated Vehicles
Built procedurally in `src/vehicles/` (`OriginalTruckBuilder.ts`, `OriginalBusBuilder.ts`, `VehicleBuilderShared.ts`) with zero third-party trademarks or cube placeholders:
- Multi-part steel ladder frames, fuel tanks, exhaust stacks, detailed wheel assemblies (dual rear tires), mirrors with live `RenderTargetTexture` feeds, illuminated dash gauges (speed, RPM, air PSI, fuel), animated steering wheels, wipers, folding bus doors, seated passengers, and dynamic cargo crates.

### 4.5 Autonomous Living World AI & Passing-Bay Intelligence
Orchestrated by **`LivingWorldEngine`** (`src/ai/LivingWorldEngine.ts`):
- **`TrafficAISystem` & `PassingBayNegotiator`:** Spawns autonomous trucks, buses, and cars with varied driver speeds/personalities. Detects oncoming conflicts within `95 m`, flashes headlights/horns, pulls into widened passing bays or reverses safely to yield without clipping, and maintains `>= 18 m` platoon spacing.
- **`RockfallReactionPlanner`:** When `rockfall-bypass-zone` blocks `seg-main-02`, AI agents divert onto `seg-alt-ridge`. When `rockfall-deadend-zone` blocks `seg-main-04` (no bypass), agents reverse to an upstream bay, wait (`waiting_blocked`), and emit `ai:recovery_requested`.
- **`PedestrianAndWildlifeAI` & `ScriptedDispatcherSystem`:** Animated village pedestrians and mountain wildlife (goats, yaks, snow dogs) that flee horns/vehicles, plus cooldown-gated offline Co-Driver/Dispatcher warnings.

### 4.6 Dynamic Weather, Day-Night Cycle & Rockfall Disasters
- **`SkyAndDayNightSystem`** (`src/world/SkyAndDayNightSystem.ts`): Custom GLSL Rayleigh/Mie atmospheric sky dome, animated clouds, twinkling stars, 24-hour sun/moon orbital lighting, and cascaded shadows.
- **`WeatherAndDisasterSystem`** (`src/world/WeatherAndDisasterSystem.ts`): `clear`, `fog`, `rain`, and `storm` presets modulating visibility, fog density, surface friction (`1.0 -> 0.58`), crosswinds (`3.5 -> 18.0 m/s`), PBR surface wetness, rain particle systems, and Havok-simulated falling boulder rockfalls.

### 4.7 Missions, Garage, Audio & Local Persistence
- **`MissionManager`** (`src/missions/MissionManager.ts`):
  - **Baltal Supply Run (`cargo`):** Haul 7,400 kg of fragile hydro-turbines & medical crates to Gompa Summit Village while preserving cargo integrity.
  - **Zoji Ridge Express (`passenger`):** Multi-stop mountain bus run (`Baltal Valley Depot -> Chorten Tea-House Shelter -> Gompa Summit Village`) tracking passenger comfort & panic (`calm`, `nervous`, `terrified`).
  - **Himalayan Free Roam (`free_roam`):** Open exploration, weather/time experimentation, and hazard practice.
- **`ProceduralAudioEngine`** (`src/audio/ProceduralAudioEngine.ts`): Pure Web Audio diesel rumble, turbo spool, retarder growl, `Ab3 + C4` dual-tone horn, air-brake hiss, tire surface noise, rain/wind ambience, collision impacts, and rockfall rumble.
- **`SaveManager` & `IndexedDbStore`** (`src/storage/`): Persists credits, vehicle health, fuel, customizations/upgrades, active rockfalls, player pose, mission progress, and accessibility settings.

---

## 5. Controls & Camera Modes

| Action | Desktop Key | Notes |
| --- | --- | --- |
| Accelerate / Brake & Reverse | `W` / `S` or `↑` / `↓` | Auto-reverse engages when holding brake at near-stop (`Auto-Shift` on) |
| Steer Left / Right | `A` / `D` or `←` / `→` | Supports Gamepad, Touch UI, and Mobile Tilt Steering |
| Parking Brake | `Space` | Holds vehicle on steep mountain grades |
| `4L` Low-Range / Diff-Lock / AWD | `L` / `X` / `U` | Essential torque & traction on mud/steep hairpins |
| Engine Retarder | `B` | Downhill speed control without overheating service brakes |
| Manual Gear Down / Up | `,` / `.` | Works alongside or independent of Auto-Shift |
| Headlights / Hazards / Signals | `F` / `Z` / `Q` & `E` | Required in night/fog blind corners |
| Horn / Wipers / Bus Doors / LHD-RHD | `H` / `V` / `G` / `T` | Horn scatters wildlife and signals AI at blind turns |
| Cycle Camera | `C` | Cycles `Chase` → `Cab (Cockpit)` → `Hood` → `Orbit` → `Wheel` → `Passenger` (bus only) |
| Orbit camera | Drag on scene / scroll | Rotate and tilt with mouse or touch. Scroll to zoom. |
| Toggle No-HUD Mode | `Shift + H` | Clean immersive view with unobtrusive restore button |
| Dev AI & Rockfall Inspector | `F9` | Inspect live AI states, FPS/memory, trigger rockfalls/weather |
| Recovery Dispatch / Pause Menu | `R` / `Esc` | Winch/Tow dispatch & Main Menu |

---

## 6. Directory Structure

```text
deadly_roads/
├── index.html                        # App shell & PWA icon links
├── package.json                      # Dependencies & npm scripts
├── vite.config.ts                    # Vite + React + VitePWA + Havok WASM copy plugin
├── vitest.config.ts                  # Vitest jsdom unit/integration config
├── playwright.config.ts              # Desktop (1280x720) & Mobile (390x844) E2E config
├── scripts/copy-havok-wasm.mjs       # Copies HavokPhysics.wasm to public/wasm/
├── public/icons/                     # 192x192 and 512x512 SVG + PNG PWA icons
├── src/
│   ├── main.tsx                      # React 19 entry point
│   ├── App.tsx                       # Root UI state & modal orchestration
│   ├── game/GameController.ts        # Babylon + Havok + AI + Mission orchestrator
│   ├── engine/                       # BabylonEngineManager, FixedTimestepLoop, Presets, Input, Governor
│   ├── world/                        # RoadGraph, HeightField, ChunkStreamer, FloatingOrigin, Sky, Weather/Rockfalls
│   ├── vehicles/                     # OriginalTruckBuilder, OriginalBusBuilder, Animations, Deformation
│   ├── physics/                      # HeavyVehiclePhysics, ComponentDamageSystem, RecoverySystem
│   ├── ai/                           # LivingWorldEngine, TrafficAI, PassingBays, RockfallPlanner, Wildlife, Dispatcher
│   ├── missions/MissionManager.ts    # Cargo, Passenger Bus & Free Roam mission engine
│   ├── audio/ProceduralAudioEngine.ts# Web Audio synthesizer
│   ├── storage/                      # IndexedDbStore + SaveManager (SaveGameV1)
│   ├── schemas/                      # Engine-agnostic TypeScript interfaces + JSON data catalogs
│   └── ui/                           # Dark-charcoal/amber React HUD, Menus, Garage, Settings, Inspector, Touch
└── tests/
    ├── unit/                         # roadAndTerrain, physicsAndDamage, missionsAndSave
    ├── integration/                  # livingWorld (passing bays, rockfalls, wildlife, dispatcher)
    └── e2e/                          # deadly-roads.spec.ts (Desktop & Mobile Playwright verification)
```

---

## 7. Studio & Engineering Documentation

| Document | Contents |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | Engineering invariants, build/test commands, strict anti-fabrication rules |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Subsystem architecture, event bus, and browser portability boundaries |
| [`docs/AAA_TECHNICAL_RESEARCH.md`](docs/AAA_TECHNICAL_RESEARCH.md) | Source-linked research, current graphics/physics audit, browser constraints, and implementation priorities |
| [`docs/gameplay/MILESTONE_2B_CAPTURES.md`](docs/gameplay/MILESTONE_2B_CAPTURES.md) | Before/after gameplay captures and the exact scope they verify |
| [`GAME_DESIGN_DOCUMENT.md`](GAME_DESIGN_DOCUMENT.md) | Full AAA game vision & Milestone 1 gameplay loop |
| [`TECHNICAL_DESIGN_DOCUMENT.md`](TECHNICAL_DESIGN_DOCUMENT.md) | Physics equations, AI state machines, PBR shaders, audio, IndexedDB schema |
| [`ROADMAP.md`](ROADMAP.md) | 7-Phase browser-native roadmap from vertical slice to world expansion and web release |
| [`FEATURE_STATUS.md`](FEATURE_STATUS.md) | Granular matrix of Completed / Partially Implemented / Planned / Deferred features |
| [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) | Honest log of current limitations & headless vs hardware distinctions |
| [`ASSET_LICENSES.md`](ASSET_LICENSES.md) | Provenance & licensing register (100% original procedural assets + MIT/Apache-2.0 deps) |
| [`PERFORMANCE_BENCHMARKS.md`](PERFORMANCE_BENCHMARKS.md) | Measured telemetry logs (SwiftShader CI vs physical GPU runs) |
| [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md) | Developer guide for browser rendering, vehicles, routes and missions |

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

# 4. Run Vitest unit & integration suites
npm run test:unit

# 5. Build production + PWA bundle into dist/
npm run build

# 6. Preview production build locally at http://127.0.0.1:4173/
npm run preview

# 7. Run Playwright E2E tests (Desktop 1280x720 & Mobile 390x844)
npx playwright install chromium   # First time only
npm run test:e2e
```

---

## 9. Verification & Benchmark Summary

- **TypeScript (`npm run typecheck`):** Passed after current edits.
- **Vitest (`npm run test:unit`):** **8 files / 31 tests passed** after current edits.
- **Production build (`npm run build`):** Passed after current edits.
- **Headed desktop E2E:** `npx playwright test --config playwright.visible.config.ts --project desktop-chromium --reporter=line` passed **2/2** desktop cases in `3.4m`, covering camera/weather, passenger service, rockfall rerouting, cliff-fall recovery, and IndexedDB save/reload. It does not certify full-route journeys or physical GPU performance.
- **GitHub Actions:** PR #7 run [50003992075](https://github.com/AryanChauhan4547/deadly-roads-simulator/actions/runs/50003992075) passed `3` E2E cases with `1` mobile recovery case skipped in `6.1m`; an earlier run on the same gameplay code timed out in desktop render-frame waits. Treat SwiftShader CI as variable and diagnostic, not as GPU performance evidence.
- **Keyboard driving audit:** `node scripts/drive-audit.mjs` passed short truck/bus movement, steering, reverse, passenger boarding, and camera checks. It did not complete the 5.1 km route.
- **WebGPU:** The scene renders black in the tested Chromium browser due to a fragment-input pipeline validation error. WebGL2 is the current default.
- **Performance:** The latest main SwiftShader workflow timed out at about `4.2 FPS` / `240.56 ms` in a render-frame wait. A pre-change M3 WebGL2 sample averaged `56.2–59.0 FPS` across Low/High/Ultra without p95 data; it is not a current-branch 60 FPS certification. See [`PERFORMANCE_BENCHMARKS.md`](PERFORMANCE_BENCHMARKS.md).

---

## 10. Long-Term AAA & Cross-Platform Roadmap

Milestone 1 establishes the browser-native simulation core and portable JSON schemas. Subsequent phases in [`ROADMAP.md`](ROADMAP.md) expand into:
- **Phases 3–4:** Trailer articulation & jackknifing, tire blowouts, deep mud/snow deformation, company management, and **20,000+ km** across Indian Himalayas (Zoji La, Sach Pass, Kinnaur, Spiti, Ladakh, Sikkim, Arunachal) and global mountain corridors (Karakoram, Yungas, Alps, Rockies, Alaska, Andes).
- **Phase 5:** Server-authoritative WebSocket convoy multiplayer, cooperative rescue, and cloud saves.
- **Phases 6–7:** Browser platform certification, device-specific graphics budgets, and production launch. This project does not require native executable installation or cloud GPU streaming.
