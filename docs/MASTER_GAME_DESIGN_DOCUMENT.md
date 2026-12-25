# Master Game Design Document

Requirement catalogue for Deadly Roads Simulator. It consolidates the owner's chat messages and master prompts with the repository documents. Status and evidence: `FEATURE_TRACEABILITY_MATRIX.md`. Order of work: `PRODUCTION_ROADMAP.md`. Earlier design text remains in `../GAME_DESIGN_DOCUMENT.md`.

## Vision

An original, simulation-first mountain truck and passenger bus game with SnowRunner-inspired production quality from launch to exit, without copying any of its assets, code, maps, interface designs or branding. Web build today (Babylon.js, Havok, TypeScript); PC, PlayStation 5, iOS and Android are long-term targets.

## Fixed design rules

1. Physics runs at a fixed 120 Hz, separate from rendering. Target 60 rendered FPS on supported hardware.
2. No invisible walls, automatic teleportation, fake recovery or fake wheel motion.
3. The player alone decides when to travel to another region.
4. Original or properly licensed content only.
5. Every visible control works and every indicator shows simulation data.
6. No engine migration, merge to main or deletion of maps or vehicles without the owner's approval.
7. Performance, test and capability claims need measured evidence.

## Current priority (Section 59)

Startup and UI/UX including the driving HUD, then the Himalayan showcase, one quality truck and bus, vehicle physics, integration, validation.

## Source conflicts and decisions

| Topic | Conflict | Handling |
| --- | --- | --- |
| Section numbers | Core prompt headings 37-40 and later addendum Sections 37-40 reuse numbers | Both kept; cited as Master n and S n |
| Guardrails | Zero guardrails (AGENTS.md) vs barriers where naturally justified (expansion 5) | No invisible walls; keep zero guardrails on cliff routes unless the owner changes it |
| Damage | Outer-only default (owner playtest, 2026-12-18) vs damage must affect performance | Standard/Realistic setting; default awaits owner |
| Recovery dialog | Deferred by owner 2026-12-18, re-enabled in v0.9.12 | No current deferral |
| Road width | 2.8-4.5 m (GDD) vs 4.2-6.0 m (AGENTS.md, owner 2026-12-19) | Later value applies |
| Status vocabularies | Master 3, Master 38 and S59 differ | S59 applies |
| Languages | Docs mention Hindi; code is English only | Multi-language stays a requirement |

## Missing source material

Section 58 does not appear in the session transcript. Its content is not inferred. Ask the owner for it.

## Requirements (492)

### PRC: Process, repository and engineering rules

Source: Master 1,3,36-39; S37,39-45,54,55,56,59; chat.

- **PRC-01** Audit whole repository and classify every feature before changes.
- **PRC-02** Confirm canonical repository and resolve clone/remote identity.
- **PRC-03** Preserve both clones, branches, assets, tests and uncommitted work; never restart or duplicate work.
- **PRC-04** No merge into main and no destructive Git or asset deletion without approval.
- **PRC-05** Commit verified changes meaningfully and push to the owner's GitHub profile (owner chat).
- **PRC-06** Verify latest three local commits and the regenerated fleet.
- **PRC-07** Persistent handoff records: state, branch, commit, open bugs, next task.
- **PRC-08** Persistent dependency-aware task queue with ownership, blockers, acceptance.
- **PRC-09** Model routing and effort policy with escalation and a routing report.
- **PRC-10** Specialist roles with isolated file ownership and independent QA.
- **PRC-11** Audit, implement, test, inspect, fix, review, commit loop for every change.
- **PRC-12** Zero-miss traceability matrix with unique IDs, evidence and repeated coverage reviews.
- **PRC-13** Documentation set named by master section 36 and addendum 12 kept current.
- **PRC-14** No fabricated tests, FPS or capability claims; label simulated, emulator, device results.
- **PRC-15** Before/after screenshots and gameplay recordings for every visual change and major screen.
- **PRC-16** TECHNICAL_ARCHITECTURE and TERRAIN_PHYSICS specs.
- **PRC-17** WEATHER_AND_SEASONS and WORLD_AND_MAP_DESIGN specs.
- **PRC-18** VEHICLE_CONTENT_CATALOG and CARGO_AND_LOGISTICS specs.
- **PRC-19** CAREER_AND_MISSIONS and AI_SYSTEM specs.
- **PRC-20** MULTIPLAYER_ARCHITECTURE and AUDIO specs.
- **PRC-21** UI_UX design system and STARTUP_AND_LOADING specs.
- **PRC-22** ANIMATION and CINEMATIC specs.
- **PRC-23** PLATFORM_COMPATIBILITY and PLATFORM_PERFORMANCE_MATRIX.
- **PRC-24** PERFORMANCE_BUDGETS.
- **PRC-25** QA_AND_TESTING_STRATEGY and REGRESSION_TEST_MATRIX.
- **PRC-26** SECURITY_AND_PRIVACY document.
- **PRC-27** ASSET_PIPELINE and RELEASE_AND_LIVEOPS plan.
- **PRC-28** UI accessibility, audio and animation QA checklists.
- **PRC-29** CHANGELOG and KNOWN_ISSUES kept current.
- **PRC-30** AGENTS.md kept current with all development rules.
- **PRC-31** Modular architecture with clear interfaces, no monoliths or hidden global state.
- **PRC-32** Data-driven, versioned configuration for vehicles, maps, missions.
- **PRC-33** Resolve critical correctness bugs and blockers before dependent work.
- **PRC-34** Report counts, bugs, evidence, commits, push status, next tasks from the matrix only.
- **PRC-35** Install, run and keep the latest branch playable for the owner (owner chat).
- **PRC-36** Keep project-supported commands working: dev, unit, e2e, test.

### ENG: Engine, architecture and technology evaluation

Source: Master 4; S57; S59-9.

- **ENG-01** Desk comparison of Babylon/WebGPU, UE5, UE web, Pixel Streaming, Unity on the listed criteria.
- **ENG-02** Comparable playable prototypes: cliff road, truck, bus, lighting, PBR, vegetation, water, physics, weather.
- **ENG-03** Measured comparison: visuals, physics, FPS, CPU/GPU, memory, load, size, platforms, cost, reuse.
- **ENG-04** Evaluate asset tools (Blender, Gaea, Substance, Houdini, Fab) and licences.
- **ENG-05** Phased migration and interoperability plan if UE5 wins, keeping web version.
- **ENG-06** No production engine migration without explicit owner approval.
- **ENG-07** Separate systems for simulation, physics, terrain, weather, world, AI, missions, damage, cargo, audio, rendering, UI, save, platform, telemetry, diagnostics.

### VEH: Vehicle powertrain, chassis, loading and timing

Source: Master 5; S39; S59-7.

- **VEH-01** Fixed-step 120 Hz physics.
- **VEH-02** Suspension, weight transfer, slip.
- **VEH-03** Tyre pressure, heat, wear, puncture, blowout.
- **VEH-04** Spare wheel, pressure adjustment.
- **VEH-05** Engine cooling and overheating.
- **VEH-06** Clutch and stall.
- **VEH-07** ABS and traction control.
- **VEH-08** Low range, differential lock, AWD, retarder.
- **VEH-09** Damage affects performance.
- **VEH-10** Visible deformation.
- **VEH-11** Load-dependent fuel use.
- **VEH-12** Trucks, buses, tractors.
- **VEH-13** Physical trailers.
- **VEH-14** Cargo shift, load balance.
- **VEH-15** Engine torque and power curves, RPM, idle and rev behaviour.
- **VEH-16** Automatic/manual transmission with gear ratios and high range.
- **VEH-17** Torque converter, gearbox overheating, drivetrain losses model.
- **VEH-18** Engine braking.
- **VEH-19** Fuel consumption.
- **VEH-20** Engine start, shutdown, wear and component failure cycle.
- **VEH-21** Independent and solid-axle configurations, springs, damping, travel, bump stops, rebound.
- **VEH-22** Anti-roll, body roll, pitch, chassis flex, rollover dynamics.
- **VEH-23** Centre of mass, axle loading, ground clearance, wheelbase and track per vehicle.
- **VEH-24** Payload mass, cargo centre of gravity and empty/loaded handling difference.
- **VEH-25** Trailer weight and tongue weight.
- **VEH-26** Steering geometry, Ackermann, angle and speed limits, speed-sensitive lock.
- **VEH-27** Understeer and oversteer from tyre forces.
- **VEH-28** Service, parking brakes and brake temperature/fade.
- **VEH-29** Stability assistance as optional aid.
- **VEH-30** Separate simulation and render ticks with accumulator and substep cap, deterministic.
- **VEH-31** Profiled physics CPU cost and documented hardware adaptation.
- **VEH-32** Believable acceleration, braking and turning in every verification manoeuvre.

### TYR: Tyres

Source: Master 5.3; S59-7.

- **TYR-01** Tyre radius, width, dimensions and tread per vehicle.
- **TYR-02** Tyre deformation.
- **TYR-03** Pressure, temperature and wear effects on grip and drag.
- **TYR-04** Punctures, slow leaks and blowouts.
- **TYR-05** Slip ratio, slip angle, longitudinal and lateral friction.
- **TYR-06** Snow, mud, gravel, rock, road tyre categories and compounds.
- **TYR-07** Spare tyre and wheel replacement.

### DEF: Owner-reported and Section 38 vehicle defects

Source: chat; S37-38; S55 P1; S59-6.

- **DEF-01** Every wheel rotates, correct direction (owner: tyres not turning).
- **DEF-02** Wheel speed from angular velocity including slip, braking, reverse, airborne.
- **DEF-03** Front and rear chassis level (owner: bus low front, high rear).
- **DEF-04** Front tyres not buried in cab; wheel arches clear.
- **DEF-05** No floating mud panels or donor geometry around wheels.
- **DEF-06** Wheel pivots, axle positions, no clipping or detached wheels.
- **DEF-07** No duplicate meshes, z-fighting, wrong scale, orientation or normals.
- **DEF-08** Visual mesh, collider and centre of mass aligned.
- **DEF-09** Steering and suspension animation match simulation.
- **DEF-10** Verify each repaired vehicle: idle, start, accelerate, brake, reverse, turns, hills, rough, mud/water, articulation, rollover, recovery.
- **DEF-11** Camera and vehicle movement consistent, no jitter.
- **DEF-12** Larger tractor trailer that follows and moves with driving (owner chat).
- **DEF-13** Wheels and trailer behave like the rest of the simulation (owner chat).

### TER: Terrain physics

Source: Master 6; S59-5,7.

- **TER-01** Surface friction by type.
- **TER-02** Sinkage and deformable mud.
- **TER-03** Water crossing drag.
- **TER-04** No guardrails or invisible walls.
- **TER-05** Mud drag, depth and viscosity, bogging and extraction.
- **TER-06** Wheel sink and ruts changing the route for later vehicles.
- **TER-07** Mud accumulation on vehicle.
- **TER-08** Powder, compacted and deep snow with resistance, depth and accumulation.
- **TER-09** Tyre tracks on snow and soil.
- **TER-10** Frozen road and ice with reduced friction and unstable braking.
- **TER-11** Black ice, ice cracking, temperature-dependent melting.
- **TER-12** Loose/compacted sand, gravel and loose stones with sinking and displacement.
- **TER-13** Uneven rock, underbody collisions, ground clearance, articulation.
- **TER-14** Rockfalls, unstable slopes and dangerous edges.
- **TER-15** Rivers, streams, flooded roads, puddles with depth and resistance.
- **TER-16** Buoyancy, currents, changing water level.
- **TER-17** Engine water intake flooding and electrical water damage.
- **TER-18** Persistent terrain deformation.

### NOW: No invisible walls and honest physical consequence

Source: Master 7; S59-7.

- **NOW-01** Player can leave road, fall, roll, get stuck, slide, enter rivers.
- **NOW-02** World limits by believable geography, no auto teleport after a fall.
- **NOW-03** Real recovery without repositioning (winch, tow, crane, rescue, garage recovery with consequences).

### DMG: Damage and failures

Source: Master 8; S38-39; addendum 21.

- **DMG-01** Modular damage for engine, transmission, differential, suspension, steering, axles, tyres, wheels.
- **DMG-02** Damage for fuel tank, radiator, battery/electrics, exhaust, chassis, cargo gear, trailer.
- **DMG-03** Damage to body panels, lights, windows, doors.
- **DMG-04** Performance effects: power, gears, traction, steering pull, handling, heat, fuel loss.
- **DMG-05** Visual damage, dirt, mud, snow and water effects.
- **DMG-06** Component inspection and repair costs in garage.
- **DMG-07** Repair restrictions and field repair.
- **DMG-08** Repair-cost versus contract reward balance.

### TRL: Trailers, winch, crane and recovery

Source: Master 9; S39; S55.

- **TRL-01** Trailer coupling/decoupling and multiple configurations.
- **TRL-02** Articulated trailer physics, braking, sway, rollover, load distribution, damage.
- **TRL-03** Cargo attachment, securing, shifting and physical detachment.
- **TRL-04** Player crane attachment, rotation, boom, lifting capacity.
- **TRL-05** Rope/cable simulation with tension, length and obstruction.
- **TRL-06** Anchor selection including trees and environment.
- **TRL-07** Vehicle-to-vehicle winching and towing, recovery trucks, hydraulics.
- **TRL-08** Field winch pull respects mass.

### REC: Recovery (existing IDs)

Source: Master 7,9.

- **REC-01** Field winch respects forces.
- **REC-02** Physical recovery of a stranded vehicle.

### VIS: Vehicle fleet visual quality

Source: Master 10,34; S51; S59-6.

- **VIS-01** Fleet models: wheels clear the body, correct glazing.
- **VIS-02** AAA-grade truck, bus and tractor design (owner chat).
- **VIS-03** One professionally authored original truck with realistic interior.
- **VIS-04** One professionally authored original passenger bus with realistic interior.
- **VIS-05** Audit whole fleet: geometry, dimensions, materials, pivots, arches, rotation, alignment, suspension, collision, animation.
- **VIS-06** Preserve existing fleet and garuda-k650, himachal-sherpa-420 while improving.
- **VIS-07** Truck model and bus size budget under 400 KB.
- **VIS-08** High-detail exteriors, interiors and cockpit instrumentation.
- **VIS-09** PBR materials, textures, UVs, normals, LODs, collision meshes to a standard.

### FLT: Fleet content and data-driven vehicle config

Source: Master 10.

- **FLT-01** Vehicle types: heavy, off-road, cargo, recovery, tanker, flatbed, logging, utility, rescue, bus, support, expedition, trailers.
- **FLT-02** Per-vehicle mass, dimensions, engine, transmission, suspension, tyres, fuel, cargo, visuals.
- **FLT-03** Per-vehicle differential, damage profile, attachments, interior, performance differences.
- **FLT-04** Per-vehicle audio profile.

### GAR: Garage and customisation

Source: Master 10; addendum 9; S59-4.

- **GAR-01** Interactive 3D garage with inspection and turntable.
- **GAR-02** Vehicle selection, search, sort, statistics.
- **GAR-03** Vehicle storage, purchase, sale and ownership.
- **GAR-04** Paint and livery.
- **GAR-05** Upgrades: tyres, suspension, engine, transmission, equipment.
- **GAR-06** Repair and refuel.
- **GAR-07** Fleet management and upgrade comparison.
- **GAR-08** Decals, cabin and interior variants, lighting accessories, vehicle identification; cosmetics give no advantage.

### WEA: Weather and seasons

Source: Master 11; addendum 3; S59-5.

- **WEA-01** Clear, fog, rain, storm, day and night.
- **WEA-02** Seasons per region, snow.
- **WEA-03** Forecast.
- **WEA-04** Snowfall and heavy snowfall.
- **WEA-05** Overcast, light/heavy rain, lightning, mist, blizzard presets.
- **WEA-06** Strong wind forces, dust storms, hail, heatwave, cold snap.
- **WEA-07** Smooth transitions and regional weather.
- **WEA-08** Visibility and friction change with weather.
- **WEA-09** Mud formation, water and snow accumulation, ice formation, melting, river levels.
- **WEA-10** Temperature effects.
- **WEA-11** Weather-dependent ambient audio.
- **WEA-12** Season effects on vegetation, surface, water, light, access, wildlife, missions.
- **WEA-13** Altitude-dependent and localised rainfall, runoff, soil moisture, environmental persistence.

### ENV: Photorealistic Himalayan showcase and environment rendering

Source: Master 19; S51; S55 P4; S59-5.

- **ENV-01** One exceptional Himalayan showcase route built before other maps.
- **ENV-02** Realistic mountains, cliffs, natural rock and valleys.
- **ENV-03** Narrow damaged roads with PBR road materials.
- **ENV-04** Vegetation with variation and animation.
- **ENV-05** Villages and settlements.
- **ENV-06** Rivers and waterfalls with realistic water.
- **ENV-07** Bridges and tunnels.
- **ENV-08** Atmospheric lighting, sky, fog and clouds.
- **ENV-09** Mud and snow surfaces.
- **ENV-10** Dynamic weather on showcase.
- **ENV-11** Physical terrain interaction on showcase.
- **ENV-12** Preserve all existing maps; no quantity substituted for quality.

### RND: Rendering technology

Source: Master 19; S59-8.

- **RND-01** PBR, image-based lighting, ACES tone mapping and exposure.
- **RND-02** Cascaded dynamic shadows.
- **RND-03** Ambient occlusion and screen reflections.
- **RND-04** Global illumination.
- **RND-05** Volumetric clouds and fog, atmospheric scattering.
- **RND-06** WebGPU rendering with parity.
- **RND-07** Temporal upscaling/frame generation and dynamic resolution, disclosed.
- **RND-08** Evaluate ray tracing, virtual texturing, GPU-driven rendering, Nanite/Lumen equivalents.

### CAM: Cameras, replay, photo mode

Source: Master 19; addendum 6,11; chat.

- **CAM-01** Cockpit camera.
- **CAM-02** Chase and 360-degree exterior orbit camera (owner chat).
- **CAM-03** Dashboard, hood, bumper, recovery, trailer inspection, cinematic and free cameras.
- **CAM-04** Camera collision, smoothing and driver viewpoint/FOV settings.
- **CAM-05** Photo mode: free orbit, FOV, hide HUD, capture.
- **CAM-06** Photo exposure, focus, depth of field, time/weather, guides, sharing.
- **CAM-07** Replay with timeline, speed, cameras, markers, sharing.

### WLD: Open world, maps, regions and transitions

Source: Master 12,33; addendum 7; S59.

- **WLD-01** 100 regions with original routes.
- **WLD-02** Streaming and floating origin.
- **WLD-03** Player-controlled region travel.
- **WLD-04** Regional directions: Himalaya, Spiti, Khardung La, Karakoram, Yungas, Stelvio inspired.
- **WLD-05** Future biomes: rainforest, desert, arctic, volcanic as authored regions.
- **WLD-06** Multiple road networks, junctions, alternative routes and shortcuts.
- **WLD-07** Towns, fuel and repair stations, warehouses, garages, camps, recovery stations.
- **WLD-08** Hidden exploration areas and scenic locations.
- **WLD-09** LOD, instancing, culling, HLOD and memory-aware streaming.
- **WLD-10** Background loading without main-thread stalls.
- **WLD-11** World-state and save persistence.
- **WLD-12** Destination details, continue, stay, view, world map choices.
- **WLD-13** No automatic travel and no invisible walls at exits.
- **WLD-14** Save before travel; failed load or save handled safely.
- **WLD-15** Same confirmation rule for DLC, chapters, missions, expeditions.
- **WLD-16** World authoring tools and validation for terrain holes, navigation, draw calls, missing assets.

### HAZ: Road hazards, destruction and infrastructure

Source: Master 13; addendum 3,5.

- **HAZ-01** Landslides and rockfalls.
- **HAZ-02** Fallen trees, flooded roads, road collapse, bridge damage, mudslides, snowdrifts, avalanches.
- **HAZ-03** Temporary blockages and weather closures integrated with navigation and missions.
- **HAZ-04** Construction and road repair missions.
- **HAZ-05** Road class, width, surface, gradient, curvature, elevation data.
- **HAZ-06** Signs, drainage, culverts, retaining walls, degradation and erosion.
- **HAZ-07** Weight, height, width restrictions and seasonal closures.
- **HAZ-08** Snow removal, maintenance and bridge restoration operations.

### AI: AI, traffic, NPCs and wildlife

Source: Master 14; addendum 4.

- **AI-01** Traffic, passing bays, reroutes.
- **AI-02** Wildlife, pedestrians, dispatcher.
- **AI-03** Civilian, commercial, public, emergency, recovery, maintenance, agricultural vehicle populations.
- **AI-04** Response to road width, obstacles, traffic, weather, visibility, size, slopes, stuck vehicles.
- **AI-05** Route planning, avoidance, reversing and recovery.
- **AI-06** AI and world-activity LOD and population budgets.
- **AI-07** Traffic density settings and regional traffic patterns.
- **AI-08** NPC schedules, destinations, parking, congestion, accident response, assistance.
- **AI-09** Animal crossings, reactions, habitats and day/night, seasonal behaviour.
- **AI-10** Village life and weather-dependent NPC behaviour.
- **AI-11** AI vehicles account for braking distance, mass, trailer length, turning radius.

### LOG: Cargo, logistics, passengers

Source: Master 15,17; S59.

- **LOG-01** Cargo categories, mass, volume, dimensions including liquids, timber, machinery.
- **LOG-02** Loading, unloading and securing.
- **LOG-03** Cargo affects physics and can shift or be lost with damage penalties.
- **LOG-04** Logistics planning.
- **LOG-05** Passenger boarding, capacity, comfort and satisfaction rating.
- **LOG-06** Braking comfort, smoothness, duration and safety affect rating.
- **LOG-07** Cabin ventilation and interior ambience.
- **LOG-08** Visible passengers, luggage and reactions.
- **LOG-09** Restored passenger contract capacity follows vehicle.

### MIS: Career, missions, contracts

Source: Master 16; addendum 7; S59-4.

- **MIS-01** Cargo and passenger contracts.
- **MIS-02** Career, licences, company.
- **MIS-03** Explore, accept, prepare, plan, transport, reward, improve, unlock loop.
- **MIS-04** Story, side and dynamic missions.
- **MIS-05** Rescue, recovery, road repair, bridge, exploration, testing, inspection missions.
- **MIS-06** Multi-stage, optional, hidden, expedition, campaign, community challenges.
- **MIS-07** Mission definition with objectives, vehicles, conditions, rewards, failure, save behaviour.
- **MIS-08** Mission authoring framework.
- **MIS-09** Reputation, XP, currency, unlocks, long-term goals.
- **MIS-10** Achievements.
- **MIS-11** Difficulty tiers Casual to Hardcore and Custom with real consequences.
- **MIS-12** Time, recovery and cargo challenges.
- **MIS-13** Player profile and driving statistics, records, history.
- **MIS-14** Regional economy: supply, demand, fuel and repair costs, shortages, seasonal demand.
- **MIS-15** Balanced economy without grind.

### NAV: Navigation and cartography

Source: Master 18; addendum 6; HUD list.

- **NAV-01** World map with real routes, pan/zoom, rockfall status.
- **NAV-02** Terrain minimap and route navigation.
- **NAV-03** Custom waypoints.
- **NAV-04** Elevation profile.
- **NAV-05** Route markers, compass, distance and next stop.
- **NAV-06** Topographic contours, bearings, GPS routing.
- **NAV-07** Route difficulty, surface and vehicle restriction aware routing; alternatives.
- **NAV-08** Fuel, repair, recovery planning, ETA and elevation gain.
- **NAV-09** Route history, sharing, offline map packs.

### UIS: Startup, cinematic and loading

Source: addendum 1,2; S59-4; owner chat.

- **UIS-01** Studio introduction.
- **UIS-02** Animated original game logo.
- **UIS-03** Cinematic opening with skip on keyboard, controller and touch.
- **UIS-04** Professional intro and title music.
- **UIS-05** Legal and platform notices.
- **UIS-06** Loading screen shows real stage progress.
- **UIS-07** Load failure handling, retry and return.
- **UIS-08** Loading art, vehicle showcase, tips, region, mission and weather info.
- **UIS-09** Loading for saves, garage, missions, checkpoints, menu return with transitions.
- **UIS-10** Loading cancellation where safe.
- **UIS-11** No frozen interface or long stalls while loading.
- **UIS-12** Asynchronous loading and streaming with memory management.

### UIM: Main menu and player journey

Source: addendum 1; S59-4.

- **UIM-01** Premium original animated real-time main menu with vehicle, lights, weather, sound and camera.
- **UIM-02** Continue / Resume.
- **UIM-03** New Game and Load Game with save selection.
- **UIM-04** Career and contracts entry.
- **UIM-05** World Map, Garage, Settings entries.
- **UIM-06** Vehicle collection, challenges, leaderboards, achievements entries.
- **UIM-07** Multiplayer and convoy entries.
- **UIM-08** Accessibility as own menu entry, Credits, Exit.
- **UIM-09** Exit and save behaviour from every state.
- **UIM-10** Low-performance menu mode.
- **UIM-11** Every visible button performs its function.

### UIX: Design system, screens, motion, input

Source: addendum 3; S59-4.

- **UIX-01** Original brand, colour, type, spacing, icon and component system.
- **UIX-02** Hover, focus, touch, disabled, loading and error states everywhere.
- **UIX-03** No basic-web look: professional simulator presentation, not recolouring.
- **UIX-04** Vehicle selection and customisation screens.
- **UIX-05** Vehicle comparison, diagnostics and upgrade preview screens.
- **UIX-06** Mission board and contract details.
- **UIX-07** Cargo management and inventory screens.
- **UIX-08** Pause menu (premium).
- **UIX-09** Recovery and accident interfaces.
- **UIX-10** Damage inspection, weather info, winch management screens.
- **UIX-11** Mission completion and failure screens.
- **UIX-12** Confirmation and error dialogs, credits.
- **UIX-13** Settings with persistence.
- **UIX-14** Multiplayer lobby, convoy, profile, leaderboard screens.
- **UIX-15** Smooth consistent motion and premium transitions with reduced motion.
- **UIX-16** Premium UI sounds.
- **UIX-17** Keyboard navigation and focus trapping.
- **UIX-18** Controller menu navigation and back.
- **UIX-19** Touch and responsive desktop/mobile layouts.
- **UIX-20** Ultrawide, iPad, notches and safe areas.
- **UIX-21** Capture before/after screenshots and recordings for every screen.

### HUD: Driving HUD and in-game interface

Source: addendum 3; S59 HUD list.

- **HUD-01** Premium speedometer and tachometer.
- **HUD-02** Real-time RPM and gear indicator.
- **HUD-03** Fuel, engine temperature, vehicle damage indicators.
- **HUD-04** Tyre pressure, puncture and traction indicators.
- **HUD-05** Interactive transmission controls.
- **HUD-06** AWD, differential lock, low range, parking brake indicators.
- **HUD-07** Detailed terrain minimap and route navigation.
- **HUD-08** Cargo, passenger and trailer status.
- **HUD-09** Contextual co-driver alerts.
- **HUD-10** Road hazard and weather notifications.
- **HUD-11** Interactive winch and recovery interface.
- **HUD-12** Camera selection interface.
- **HUD-13** Vehicle lighting and wiper controls.
- **HUD-14** Mission objectives and destination information.
- **HUD-15** Context-sensitive controls; show elements only when relevant.
- **HUD-16** Smooth HUD animation and UI sound.
- **HUD-17** Adjustable HUD scale, opacity and visibility, custom layout.
- **HUD-18** Cinematic HUD-free mode.
- **HUD-19** Customisable mobile wheel, pedals and controls.
- **HUD-20** Touch HUD shows engine temperature and tyre pressure.
- **HUD-21** No developer-dashboard look; debug, QA, telemetry, FPS only in developer mode.
- **HUD-22** Every indicator shows real simulation data, every control works, verified in play.
- **HUD-23** Passenger, elevation, compass and suspension status readouts complete.
- **HUD-24** Before/after captures: chase, cockpit, desktop, mobile.

### WRN: Warnings and diagnostics

Source: addendum 21.

- **WRN-01** Engine, temperature, low fuel, tyre, damage, transmission, brake warnings prioritised.
- **WRN-02** Water ingress, overload, cargo instability, trailer, stability warnings.
- **WRN-03** Diagnostics screen of actual system conditions.

### ACC: Accessibility

Source: Master 27; addendum 12; S50.

- **ACC-01** UI/text scaling.
- **ACC-02** High contrast and colour-vision modes.
- **ACC-03** Reduced motion and camera shake control.
- **ACC-04** Keyboard remapping.
- **ACC-05** Controller and touch control remapping parity, one-handed, hold/toggle.
- **ACC-06** Subtitles with size, background, speaker.
- **ACC-07** Audio balance and visual cues for sound.
- **ACC-08** Driving assists and difficulty customisation.
- **ACC-09** Flash reduction and camera sensitivity.
- **ACC-10** Accessibility tested in real gameplay with assistive tech.
- **ACC-11** Localisation-ready text, units and number formats.
- **ACC-12** Accessible errors and warnings.

### INP: Controls and input

Source: Master 22; addendum 13; S47.

- **INP-01** Keyboard driving.
- **INP-02** Mouse support.
- **INP-03** Standard, Xbox and PlayStation gamepad.
- **INP-04** Steering wheel, pedals, shifter, handbrake devices.
- **INP-05** Force feedback, vibration, DualSense haptics and triggers.
- **INP-06** Touch steering, pedals, camera and controls.
- **INP-07** Tilt steering.
- **INP-08** Sensitivity, deadzone, linearity, calibration.
- **INP-09** Device detection, disconnect/reconnect, conflicts, per-device profiles.
- **INP-10** Simplified mobile input presets and virtual shifter/winch controls complete.

### LAN: Localisation and culture

Source: Master 27; addendum 19.

- **LAN-01** Multiple languages, translated subtitles, tutorials, missions.
- **LAN-02** Text expansion, font fallback, date/number formats.
- **LAN-03** Cultural research and review of inspired regions.

### AUD: Sound, music and mix

Source: Master 20; addendum 4.

- **AUD-01** Engine, tyre, weather, warning sounds.
- **AUD-02** Music and voice.
- **AUD-03** Per-vehicle engine identity, RPM and load response.
- **AUD-04** Cold/warm start, shutdown, stall, overheating and damaged engine audio.
- **AUD-05** Gear shift, turbo, exhaust, retarder, engine braking.
- **AUD-06** Surface-specific tyre audio responding to speed, slip, weight, wet.
- **AUD-07** Suspension, brakes, collision, horn.
- **AUD-08** Gearbox, differential, winch, crane, cable, trailer, door, window, wiper, indicator, puncture sounds complete.
- **AUD-09** Interior/exterior acoustic difference.
- **AUD-10** Environment audio: wind, rain, thunder.
- **AUD-11** Rivers, waterfalls, forest, wildlife, village, traffic, echoes.
- **AUD-12** Spatial audio, reverb, occlusion, buses, voice management, streaming.
- **AUD-13** Separate volume sliders: master, music, engine, environment, effects, UI, voice, radio.
- **AUD-14** Adaptive, title, regional and mission music with silence.
- **AUD-15** Professional, non-repetitive original sound design without clipping.
- **AUD-16** Radio and dispatch voice.

### ANM: Animation

Source: Master 32; addendum 5.

- **ANM-01** Wheels, steering, wipers, doors, gauges.
- **ANM-02** Suspension, steering linkage, body roll, pedals, gear shift, mirrors.
- **ANM-03** Lights: head, brake, reverse, indicators.
- **ANM-04** Windows, engine vibration, exhaust, crane, hydraulic, coupling animation.
- **ANM-05** Driver and passenger animation with IK and boarding.
- **ANM-06** Vegetation, water, splash, dust, snow animation.
- **ANM-07** Wildlife and pedestrian animation.
- **ANM-08** Animation LOD, blending and budgets.

### CIN: Cinematics and replay

Source: addendum 6.

- **CIN-01** Cinematics and replay.
- **CIN-02** Vehicle, region, mission intro/completion and recovery sequences.
- **CIN-03** Camera rigs, blending, grading, DoF, audio sync, skip.
- **CIN-04** Cinematics at 60 FPS on certified hardware.

### VFX: Visual effects

Source: addendum 20.

- **VFX-01** Rain, snow, dust, spray, splash particles.
- **VFX-02** Tyre smoke, exhaust, steam, leaks, debris, glass effects.
- **VFX-03** Effects tied to physical events within budgets without hiding view.

### SAV: Save and player data

Source: Master 24; addendum 15; S48.

- **SAV-01** Versioning, damage detection, backup.
- **SAV-02** Cloud saves, profiles.
- **SAV-03** Autosave, manual save, atomic-safe recovery, never silently overwrite.
- **SAV-04** Checkpoint, vehicle, damage, fuel, cargo, mission, career, settings persistence.
- **SAV-05** Multiple save slots and explicit destructive confirmation.
- **SAV-06** Save migration and backward compatibility.
- **SAV-07** Checksum integrity, cloud conflict, cross-device, account linking.
- **SAV-08** Test recovery during crash, interrupted load, region failure, update.

### MP: Multiplayer and social

Source: Master 23; addendum 14; S46.

- **MP-01** Multiplayer.
- **MP-02** Cooperative convoys, hosting, dedicated servers.
- **MP-03** Friends, invitations, matchmaking, public/private sessions, parties.
- **MP-04** Player, vehicle, cargo and physics sync with prediction and reconciliation.
- **MP-05** Shared missions, recovery, routes, roles and rewards.
- **MP-06** Reconnect, disconnect recovery, host migration.
- **MP-07** Voice and text chat, reporting, blocking, moderation.
- **MP-08** Anti-cheat, server validation, rate limiting, account security.
- **MP-09** Latency, packet loss, bandwidth and interest management tests.
- **MP-10** Asynchronous leaderboards and time challenges.
- **MP-11** Cross-platform play within platform policy.

### BAK: Backend, analytics, support

Source: addendum 24-26.

- **BAK-01** Accounts, sessions, profiles, content delivery services.
- **BAK-02** Monitoring, backups, capacity, incident management, API versioning.
- **BAK-03** Privacy-conscious opt-in telemetry and balance analytics.
- **BAK-04** Crash monitoring and consented crash reports.
- **BAK-05** In-game bug report, FAQ, troubleshooting, support workflows.

### PLT: Platforms and platform services

Source: Master 25,26; addendum 22,23; S59-9.

- **PLT-01** Web desktop and PWA.
- **PLT-02** Phones.
- **PLT-03** Native Android and iOS.
- **PLT-04** PlayStation 5.
- **PLT-05** Native PC and Mac builds feasibility and packaging.
- **PLT-06** PC options: resolution, fullscreen, presets, individual settings, ultrawide.
- **PLT-07** Platform abstraction for achievements, entitlements, cloud, suspend/resume.
- **PLT-08** Mobile capability detection, adaptive quality, resolution scaling.
- **PLT-09** Mobile thermal, battery, memory warnings, interruptions, lifecycle.
- **PLT-10** Mobile asset download, storage and install recovery.
- **PLT-11** Low/mid/high physical device testing.
- **PLT-12** Console certification preparation.

### PRF: Performance and hardware acceptance

Source: Master 31; addendum 9,10; S52; S59-8.

- **PRF-01** 60 FPS on supported hardware.
- **PERF-01** 60 rendered FPS on Cinematic (Apple M3); owner: cinematic cannot hold 60.
- **PRF-03** Cab view benchmarked separately and meets budget.
- **PRF-04** Full-quality claim never relies on undisclosed disabled features or generated frames.
- **PRF-05** Controlled baseline measurement on Apple M3, chase and cab, 150 s (owner chat).
- **PRF-06** Displayed FPS matches actual presented frames.
- **PRF-07** Average, 1% low and frame-time percentiles.
- **PRF-08** CPU, GPU, memory, VRAM, thermal measurement on hardware.
- **PRF-09** Border Checkpoint post-load performance investigated and fixed.
- **PRF-10** Budgets per platform tier.
- **PRF-11** No shader compile or streaming hitches.
- **PRF-12** LOD, culling, instancing, pooling, collision and AI/animation LOD.
- **PRF-13** Separate validated graphics presets incl. performance mode.
- **PRF-14** Dynamic quality without reducing physics.
- **PRF-15** Long-duration, thermal and memory-growth tests.
- **PRF-16** Scenario suite: vistas, storms, rain, mud, traffic, menu, garage, loading, villages.
- **PRF-17** Published minimum specs and unsupported-device notes.

### TST: Testing and QA

Source: Master 30; addendum 8,11,28; S39,45.

- **TST-01** Unit tests for physics, tyres, damage, weather, save, mission, AI.
- **TST-02** Integration tests.
- **TST-03** E2E suite run on current branch.
- **TST-04** End-to-end full journey: garage, mission, cargo, hazard, recover, deliver, save, reload.
- **TST-05** Regression test per fixed bug.
- **TST-06** Stress, soak, load, network, negative, compatibility tests.
- **TST-07** Localisation, accessibility and UAT passes.
- **TST-08** Manual gameplay verification of overheating, blowout, winch, save failure, mobile gauges.
- **TST-09** Visual acceptance captures: opening, menu, loading, garage, selection, HUD, environment, interiors, wheels, weather, accidents, layouts.
- **TST-10** Comparison against quality benchmark.
- **TST-11** No console errors and no unexplained warnings.

### TLS: Debug tools and content pipeline

Source: addendum 17,18; Master 33.

- **TLS-01** Developer overlays: physics, contacts, AI, performance.
- **TLS-02** Visualisers for tyre force, CoM, friction, water, winch, cargo, audio, streaming.
- **TLS-03** Designer tools: missions, vehicles, weather, routes, repeatable scenarios, evidence.
- **TLS-04** Debug tools disabled or protected in release.
- **TLS-05** Asset pipeline with naming, validation, LOD, licences, provenance.

### SEC: Security and privacy

Source: Master 29; S49.

- **SEC-01** No secrets, no tracking.
- **SEC-02** Dependency audit and remediation.
- **SEC-03** Validate saves and untrusted assets.
- **SEC-04** Authentication, server validation, rate limiting (when online).
- **SEC-05** Privacy policy, data retention and deletion.
- **SEC-06** Asset provenance and licence register.

### REL: Release engineering and long-term health

Source: Master 28; addendum 27,31; S53.

- **REL-01** Continuous integration running typecheck, tests, build.
- **REL-02** Versioning, changelog, reproducible builds.
- **REL-03** Protected branches, signing, release candidates, rollback, update validation.
- **REL-04** Save, data and content compatibility across updates.
- **REL-05** DLC, mod, replay, protocol compatibility and deprecation policy.
- **REL-06** Release test report per candidate.

### NAR: Narrative and tutorial

Source: addendum 1,2.

- **NAR-01** Original universe, regional histories, characters, timeline.
- **NAR-02** Dialogue, radio, briefings, debriefings, discoveries, collectibles.
- **NAR-03** First-launch onboarding and driving tutorial.
- **NAR-04** Interactive tutorials for gearbox, AWD, winch, cargo, trailer, garage, damage, weather, multiplayer.
- **NAR-05** Replayable, disableable help with device-specific prompts.

### BIZ: Business, legal, modding

Source: Master 28; addendum 16,29,30.

- **BIZ-01** Fair monetisation: premium, expansions, cosmetics, no pay-to-win or gambling.
- **BIZ-02** DLC and live content plan, ownership checks.
- **BIZ-03** Safe PC mod support with validation and docs.
- **BIZ-04** Originality and licensing of all content, fonts, software.
- **BIZ-05** Terms, age ratings, UGC, regional law, certification review.
- **BIZ-06** Production, testing, backend and localisation budgets.

### TRU: Product integrity principles

Source: addendum 32; Master 37.

- **TRU-01** No fake simulation, fake UI, misleading specs or decorative-only systems.
- **TRU-02** No hidden transfers or unexplained progress loss.
- **TRU-03** No forced online requirement, intrusive ads or unlicensed content.
- **TRU-04** No known critical data-loss or blocker defects in a release.

### UI: Presentation (existing IDs, roll-ups of UIS, UIM, UIX, HUD, ACC, LAN, INP)

Source: Master 21; addendum 3.

- **UI-01** Main menu, garage, settings, map.
- **UI-02** HUD with real vehicle data.
- **UI-03** Startup and loading, failure recovery.
- **UI-04** Accessibility: scale, contrast, colour, motion.
- **UI-05** Languages.
- **UI-06** Gamepad.
