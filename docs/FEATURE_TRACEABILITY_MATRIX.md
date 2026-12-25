# Feature Traceability Matrix (2026-12-25, Section 59 reconciliation)

Sources: the owner's chat messages and pasted master prompts (core sections 1-40, presentation addendum 1-13, completeness expansion 1-33, Sections 37-57 and 59) and the repository documents. Requirement text is catalogued in `MASTER_GAME_DESIGN_DOCUMENT.md`. Section 58 was not found.

Status values: NOT STARTED, PARTIALLY IMPLEMENTED, IMPLEMENTED BUT UNVERIFIED, TESTED, GAMEPLAY VERIFIED, HARDWARE VERIFIED, BROKEN, BELOW REQUIRED QUALITY, BLOCKED, DEFERRED WITH APPROVAL, ACCEPTED.

Existing code alone never completes a row. GAMEPLAY VERIFIED means repository documents record it being seen working in a browser (some runs predate this branch). HARDWARE VERIFIED means a recorded physical-hardware run. Nothing is ACCEPTED: the owner has accepted no item. Rows with IDs from the earlier matrix keep their design, implementation, test, dependency and performance cells; `was` shows their earlier status.

## Counts

| Status | Count |
| --- | --- |
| NOT STARTED | 172 |
| PARTIALLY IMPLEMENTED | 174 |
| IMPLEMENTED BUT UNVERIFIED | 20 |
| TESTED | 49 |
| GAMEPLAY VERIFIED | 22 |
| HARDWARE VERIFIED | 1 |
| BROKEN | 13 |
| BELOW REQUIRED QUALITY | 37 |
| BLOCKED | 4 |
| DEFERRED WITH APPROVAL | 0 |
| ACCEPTED | 0 |
| Total | 492 |

## PRC: Process, repository and engineering rules

Source: Master 1,3,36-39; S37,39-45,54,55,56,59; chat. Default code/evidence: none.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| PRC-01 | Audit whole repository and classify every feature before changes | PARTIALLY IMPLEMENTED |  | docs/ENGINEERING_AUDIT.md, this matrix |
| PRC-02 | Confirm canonical repository and resolve clone/remote identity | GAMEPLAY VERIFIED |  | ENGINEERING_AUDIT Repository section |
| PRC-03 | Preserve both clones, branches, assets, tests and uncommitted work; never restart or duplicate work | IMPLEMENTED BUT UNVERIFIED |  | git history; second clone not re-inspected in this audit |
| PRC-04 | No merge into main and no destructive Git or asset deletion without approval | IMPLEMENTED BUT UNVERIFIED |  | git log on feature branch |
| PRC-05 | Commit verified changes meaningfully and push to the owner's GitHub profile (owner chat) | PARTIALLY IMPLEMENTED |  | commits on feat/region-decision-and-vehicle-condition; latest commits local |
| PRC-06 | Verify latest three local commits and the regenerated fleet | IMPLEMENTED BUT UNVERIFIED |  | docs/TEST_RESULTS.md (tests); no independent re-run here |
| PRC-07 | Persistent handoff records: state, branch, commit, open bugs, next task | PARTIALLY IMPLEMENTED |  | docs/AI_HANDOFF.md |
| PRC-08 | Persistent dependency-aware task queue with ownership, blockers, acceptance | PARTIALLY IMPLEMENTED |  | docs/PRODUCTION_ROADMAP.md (queue by phase, no per-task owners) |
| PRC-09 | Model routing and effort policy with escalation and a routing report | PARTIALLY IMPLEMENTED |  | docs/AI_HANDOFF.md names models used; no per-task report |
| PRC-10 | Specialist roles with isolated file ownership and independent QA | PARTIALLY IMPLEMENTED |  | AGENTS.md ownership map; one QA review recorded |
| PRC-11 | Audit, implement, test, inspect, fix, review, commit loop for every change | PARTIALLY IMPLEMENTED |  | BUG_TRACKER.md, TEST_RESULTS.md |
| PRC-12 | Zero-miss traceability matrix with unique IDs, evidence and repeated coverage reviews | PARTIALLY IMPLEMENTED |  | this matrix |
| PRC-13 | Documentation set named by master section 36 and addendum 12 kept current | PARTIALLY IMPLEMENTED |  | 16 of the named specs do not exist, see PRC-16..PRC-30 |
| PRC-14 | No fabricated tests, FPS or capability claims; label simulated, emulator, device results | IMPLEMENTED BUT UNVERIFIED |  | AGENTS.md rule 7 |
| PRC-15 | Before/after screenshots and gameplay recordings for every visual change and major screen | PARTIALLY IMPLEMENTED |  | docs/graphics-overhaul/screenshots, docs/evidence; no recordings |
| PRC-16 | TECHNICAL_ARCHITECTURE and TERRAIN_PHYSICS specs | NOT STARTED |  | none (ARCHITECTURE.md covers part) |
| PRC-17 | WEATHER_AND_SEASONS and WORLD_AND_MAP_DESIGN specs | NOT STARTED |  | none |
| PRC-18 | VEHICLE_CONTENT_CATALOG and CARGO_AND_LOGISTICS specs | NOT STARTED |  | none |
| PRC-19 | CAREER_AND_MISSIONS and AI_SYSTEM specs | NOT STARTED |  | none |
| PRC-20 | MULTIPLAYER_ARCHITECTURE and AUDIO specs | NOT STARTED |  | none |
| PRC-21 | UI_UX design system and STARTUP_AND_LOADING specs | PARTIALLY IMPLEMENTED |  | docs/UI_ART_DIRECTION.md and UI specs; no startup spec |
| PRC-22 | ANIMATION and CINEMATIC specs | NOT STARTED |  | none |
| PRC-23 | PLATFORM_COMPATIBILITY and PLATFORM_PERFORMANCE_MATRIX | NOT STARTED |  | none |
| PRC-24 | PERFORMANCE_BUDGETS | NOT STARTED |  | none |
| PRC-25 | QA_AND_TESTING_STRATEGY and REGRESSION_TEST_MATRIX | NOT STARTED |  | none |
| PRC-26 | SECURITY_AND_PRIVACY document | PARTIALLY IMPLEMENTED |  | SECURITY.md (short) |
| PRC-27 | ASSET_PIPELINE and RELEASE_AND_LIVEOPS plan | NOT STARTED |  | none |
| PRC-28 | UI accessibility, audio and animation QA checklists | NOT STARTED |  | none |
| PRC-29 | CHANGELOG and KNOWN_ISSUES kept current | PARTIALLY IMPLEMENTED |  | CHANGELOG.md, KNOWN_ISSUES.md |
| PRC-30 | AGENTS.md kept current with all development rules | PARTIALLY IMPLEMENTED |  | AGENTS.md (stale path and visibility notes) |
| PRC-31 | Modular architecture with clear interfaces, no monoliths or hidden global state | PARTIALLY IMPLEMENTED |  | src/ layers; GameController.ts about 3,400 lines |
| PRC-32 | Data-driven, versioned configuration for vehicles, maps, missions | IMPLEMENTED BUT UNVERIFIED |  | src/schemas/, src/schemas/data/ |
| PRC-33 | Resolve critical correctness bugs and blockers before dependent work | PARTIALLY IMPLEMENTED |  | BUG_TRACKER.md open S1/S2 |
| PRC-34 | Report counts, bugs, evidence, commits, push status, next tasks from the matrix only | PARTIALLY IMPLEMENTED |  | docs/AAA_QUALITY_GAP_AUDIT.md |
| PRC-35 | Install, run and keep the latest branch playable for the owner (owner chat) | IMPLEMENTED BUT UNVERIFIED |  | npm run dev; TEST_RESULTS.md |
| PRC-36 | Keep project-supported commands working: dev, unit, e2e, test | IMPLEMENTED BUT UNVERIFIED |  | package.json; e2e not run on branch |

## ENG: Engine, architecture and technology evaluation

Source: Master 4; S57; S59-9. Default code/evidence: docs/ENGINE_EVALUATION.md.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| ENG-01 | Desk comparison of Babylon/WebGPU, UE5, UE web, Pixel Streaming, Unity on the listed criteria | PARTIALLY IMPLEMENTED |  | docs/ENGINE_EVALUATION.md (no prototypes) |
| ENG-02 | Comparable playable prototypes: cliff road, truck, bus, lighting, PBR, vegetation, water, physics, weather | NOT STARTED |  | none |
| ENG-03 | Measured comparison: visuals, physics, FPS, CPU/GPU, memory, load, size, platforms, cost, reuse | NOT STARTED |  | none |
| ENG-04 | Evaluate asset tools (Blender, Gaea, Substance, Houdini, Fab) and licences | PARTIALLY IMPLEMENTED |  | ENGINE_EVALUATION.md, pricing partly unverified |
| ENG-05 | Phased migration and interoperability plan if UE5 wins, keeping web version | NOT STARTED |  | gates only in ENGINE_EVALUATION.md |
| ENG-06 | No production engine migration without explicit owner approval | IMPLEMENTED BUT UNVERIFIED |  | none started |
| ENG-07 | Separate systems for simulation, physics, terrain, weather, world, AI, missions, damage, cargo, audio, rendering, UI, save, platform, telemetry, diagnostics | PARTIALLY IMPLEMENTED |  | src/ directories; multiplayer and platform layers missing |

## VEH: Vehicle powertrain, chassis, loading and timing

Source: Master 5; S39; S59-7. Default code/evidence: src/physics/HeavyVehiclePhysics.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| VEH-01 | Fixed-step 120 Hz physics | GAMEPLAY VERIFIED |  | impl: `FixedTimestepLoop`; tests: Unit; design: ARCHITECTURE; Drove in browser; was VERIFIED |
| VEH-02 | Suspension, weight transfer, slip | PARTIALLY IMPLEMENTED | VEH-01 | impl: `HeavyVehiclePhysics`; tests: Unit; design: ARCHITECTURE; Yaw is kinematic, DR-102; was IN DEVELOPMENT |
| VEH-03 | Tyre pressure, heat, wear, puncture, blowout | GAMEPLAY VERIFIED | VEH-01 | impl: `TyreSystem`; tests: Unit; design: VEHICLE_PHYSICS_SPEC; Blowout in unit tests only; was VERIFIED |
| VEH-04 | Spare wheel, pressure adjustment | NOT STARTED | VEH-03 | none; was NOT STARTED |
| VEH-05 | Engine cooling and overheating | TESTED | VEH-01 | impl: `EngineThermalModel`; tests: Unit; design: VEHICLE_PHYSICS_SPEC; Gauge seen in browser, overheating not; was TESTED |
| VEH-06 | Clutch and stall | NOT STARTED |  | none; was NOT STARTED |
| VEH-07 | ABS and traction control | NOT STARTED | VEH-02 | none; was NOT STARTED |
| VEH-08 | Low range, differential lock, AWD, retarder | TESTED |  | impl: `HeavyVehiclePhysics`; tests: Unit; design: ARCHITECTURE; was TESTED |
| VEH-09 | Damage affects performance | GAMEPLAY VERIFIED |  | impl: `ComponentDamageSystem`; tests: Unit; design: VEHICLE_PHYSICS_SPEC; Realistic mode only; was VERIFIED |
| VEH-10 | Visible deformation | IMPLEMENTED BUT UNVERIFIED | VEH-09 | impl: `VehicleDeformationSystem`; tests: None; was IMPLEMENTED |
| VEH-11 | Load-dependent fuel use | PARTIALLY IMPLEMENTED |  | impl: Throttle and RPM only; DR-105; was IN DEVELOPMENT |
| VEH-12 | Trucks, buses, tractors | BELOW REQUIRED QUALITY |  | impl: 150 GLB and 2 hero vehicles; tests: Unit; One truck driven in browser; was TESTED |
| VEH-13 | Physical trailers | NOT STARTED | VEH-02 | impl: Visual loads only; No joint in code; was NOT STARTED |
| VEH-14 | Cargo shift, load balance | PARTIALLY IMPLEMENTED |  | impl: Static mass moments only; tests: Unit; No moving load; was IN DEVELOPMENT |
| VEH-15 | Engine torque and power curves, RPM, idle and rev behaviour | PARTIALLY IMPLEMENTED |  | src/physics/HeavyVehiclePhysics.ts, tests/unit/physicsAndDamage.test.ts |
| VEH-16 | Automatic/manual transmission with gear ratios and high range | TESTED |  | tests/unit/physicsAndDamage.test.ts |
| VEH-17 | Torque converter, gearbox overheating, drivetrain losses model | NOT STARTED |  | none |
| VEH-18 | Engine braking | PARTIALLY IMPLEMENTED |  | retarder only |
| VEH-19 | Fuel consumption | PARTIALLY IMPLEMENTED |  | DR-105 |
| VEH-20 | Engine start, shutdown, wear and component failure cycle | NOT STARTED |  | no ignition state |
| VEH-21 | Independent and solid-axle configurations, springs, damping, travel, bump stops, rebound | PARTIALLY IMPLEMENTED |  | raycast suspension; no solid-axle model |
| VEH-22 | Anti-roll, body roll, pitch, chassis flex, rollover dynamics | PARTIALLY IMPLEMENTED |  | no flex; yaw kinematic DR-102 |
| VEH-23 | Centre of mass, axle loading, ground clearance, wheelbase and track per vehicle | PARTIALLY IMPLEMENTED |  | src/schemas/vehicle.ts, fleet/fleetSpec.ts |
| VEH-24 | Payload mass, cargo centre of gravity and empty/loaded handling difference | PARTIALLY IMPLEMENTED |  | static mass moments, tests/unit/physicsAndDamage.test.ts |
| VEH-25 | Trailer weight and tongue weight | NOT STARTED |  | none |
| VEH-26 | Steering geometry, Ackermann, angle and speed limits, speed-sensitive lock | PARTIALLY IMPLEMENTED |  | src/physics/SteeringPhysics.ts, tests/unit/steeringPhysics.test.ts |
| VEH-27 | Understeer and oversteer from tyre forces | BELOW REQUIRED QUALITY |  | yaw set by bicycle model, DR-102 |
| VEH-28 | Service, parking brakes and brake temperature/fade | TESTED |  | tests/unit/vehicleCondition.test.ts |
| VEH-29 | Stability assistance as optional aid | NOT STARTED |  | none |
| VEH-30 | Separate simulation and render ticks with accumulator and substep cap, deterministic | IMPLEMENTED BUT UNVERIFIED |  | src/engine/FixedTimestepLoop.ts, tests/unit/framePacing.test.ts |
| VEH-31 | Profiled physics CPU cost and documented hardware adaptation | NOT STARTED |  | none |
| VEH-32 | Believable acceleration, braking and turning in every verification manoeuvre | PARTIALLY IMPLEMENTED |  | owner-reported; no manoeuvre matrix |

## TYR: Tyres

Source: Master 5.3; S59-7. Default code/evidence: src/physics/TyreSystem.ts, tests/unit/vehicleCondition.test.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| TYR-01 | Tyre radius, width, dimensions and tread per vehicle | PARTIALLY IMPLEMENTED |  | fleet specs |
| TYR-02 | Tyre deformation | NOT STARTED |  | none |
| TYR-03 | Pressure, temperature and wear effects on grip and drag | TESTED |  | src/physics/TyreSystem.ts, tests/unit/vehicleCondition.test.ts |
| TYR-04 | Punctures, slow leaks and blowouts | TESTED |  | unit tests only |
| TYR-05 | Slip ratio, slip angle, longitudinal and lateral friction | PARTIALLY IMPLEMENTED |  | analytic estimate, no tyre force yaw |
| TYR-06 | Snow, mud, gravel, rock, road tyre categories and compounds | NOT STARTED |  | none |
| TYR-07 | Spare tyre and wheel replacement | NOT STARTED |  | none |

## DEF: Owner-reported and Section 38 vehicle defects

Source: chat; S37-38; S55 P1; S59-6. Default code/evidence: docs/BUG_TRACKER.md, tests/unit/fleetModelGeometry.test.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| DEF-01 | Every wheel rotates, correct direction (owner: tyres not turning) | GAMEPLAY VERIFIED |  | DR-021; browser |
| DEF-02 | Wheel speed from angular velocity including slip, braking, reverse, airborne | PARTIALLY IMPLEMENTED |  | VehicleAnimationController.ts; not verified per state |
| DEF-03 | Front and rear chassis level (owner: bus low front, high rear) | GAMEPLAY VERIFIED |  | DR-019; owner confirmation not recorded |
| DEF-04 | Front tyres not buried in cab; wheel arches clear | GAMEPLAY VERIFIED |  | DR-017 |
| DEF-05 | No floating mud panels or donor geometry around wheels | GAMEPLAY VERIFIED |  | DR-016, tests/unit/glbDonorLeftovers.test.ts |
| DEF-06 | Wheel pivots, axle positions, no clipping or detached wheels | TESTED |  | tests/unit/fleetModelGeometry.test.ts |
| DEF-07 | No duplicate meshes, z-fighting, wrong scale, orientation or normals | PARTIALLY IMPLEMENTED |  | fleet validation only |
| DEF-08 | Visual mesh, collider and centre of mass aligned | PARTIALLY IMPLEMENTED |  | none |
| DEF-09 | Steering and suspension animation match simulation | PARTIALLY IMPLEMENTED |  | VehicleAnimationController.ts |
| DEF-10 | Verify each repaired vehicle: idle, start, accelerate, brake, reverse, turns, hills, rough, mud/water, articulation, rollover, recovery | NOT STARTED |  | none |
| DEF-11 | Camera and vehicle movement consistent, no jitter | PARTIALLY IMPLEMENTED |  | src/engine/PoseSmoother.ts, tests/unit/proCameraRigV0910.test.ts |
| DEF-12 | Larger tractor trailer that follows and moves with driving (owner chat) | GAMEPLAY VERIFIED |  | DR-019 commit, TEST_RESULTS 2026-12-25; visual only, see TRL-02 |
| DEF-13 | Wheels and trailer behave like the rest of the simulation (owner chat) | PARTIALLY IMPLEMENTED |  | src/vehicles/TractorTrailerBuilder.ts follow(); DR-117 |

## TER: Terrain physics

Source: Master 6; S59-5,7. Default code/evidence: src/world/, src/physics/HeavyVehiclePhysics.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| TER-01 | Surface friction by type | TESTED |  | impl: `RoadGraphSampler`, physics; tests: Unit; design: ARCHITECTURE; was TESTED |
| TER-02 | Sinkage and deformable mud | NOT STARTED | TER-01 | impl: Mud drag, visual tracks; was NOT STARTED |
| TER-03 | Water crossing drag | TESTED |  | impl: `WaterfallsAndMud`, physics; tests: Unit; No buoyancy or engine water; was TESTED |
| TER-04 | No guardrails or invisible walls | TESTED |  | impl: Terrain and road mesh; tests: Unit; design: AGENTS; was TESTED |
| TER-05 | Mud drag, depth and viscosity, bogging and extraction | PARTIALLY IMPLEMENTED |  | WaterfallsAndMud.ts getMudDragAt |
| TER-06 | Wheel sink and ruts changing the route for later vehicles | NOT STARTED |  | none |
| TER-07 | Mud accumulation on vehicle | PARTIALLY IMPLEMENTED |  | decals, visual only |
| TER-08 | Powder, compacted and deep snow with resistance, depth and accumulation | NOT STARTED |  | none |
| TER-09 | Tyre tracks on snow and soil | PARTIALLY IMPLEMENTED |  | world/TyreTrackSystem.ts, visual only |
| TER-10 | Frozen road and ice with reduced friction and unstable braking | PARTIALLY IMPLEMENTED |  | surface friction table |
| TER-11 | Black ice, ice cracking, temperature-dependent melting | NOT STARTED |  | none |
| TER-12 | Loose/compacted sand, gravel and loose stones with sinking and displacement | PARTIALLY IMPLEMENTED |  | friction only |
| TER-13 | Uneven rock, underbody collisions, ground clearance, articulation | PARTIALLY IMPLEMENTED |  | raycast wheels; underbody partial |
| TER-14 | Rockfalls, unstable slopes and dangerous edges | PARTIALLY IMPLEMENTED |  | world/WeatherAndDisasterSystem.ts, tests/unit/rockfallCameraTractorV0916.test.ts |
| TER-15 | Rivers, streams, flooded roads, puddles with depth and resistance | PARTIALLY IMPLEMENTED |  | fords only |
| TER-16 | Buoyancy, currents, changing water level | NOT STARTED |  | none |
| TER-17 | Engine water intake flooding and electrical water damage | NOT STARTED |  | none |
| TER-18 | Persistent terrain deformation | NOT STARTED |  | none |

## NOW: No invisible walls and honest physical consequence

Source: Master 7; S59-7. Default code/evidence: src/world/MountainHeightField.ts, tests/unit/roadAndTerrain.test.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| NOW-01 | Player can leave road, fall, roll, get stuck, slide, enter rivers | TESTED |  | tests/e2e/deadly-roads.spec.ts (base branch run) |
| NOW-02 | World limits by believable geography, no auto teleport after a fall | TESTED |  | AGENTS.md invariant 2 |
| NOW-03 | Real recovery without repositioning (winch, tow, crane, rescue, garage recovery with consequences) | BROKEN |  | DR-101 |

## DMG: Damage and failures

Source: Master 8; S38-39; addendum 21. Default code/evidence: src/physics/ComponentDamageSystem.ts, tests/unit/physicsAndDamage.test.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| DMG-01 | Modular damage for engine, transmission, differential, suspension, steering, axles, tyres, wheels | PARTIALLY IMPLEMENTED |  | 18 channels |
| DMG-02 | Damage for fuel tank, radiator, battery/electrics, exhaust, chassis, cargo gear, trailer | PARTIALLY IMPLEMENTED |  | partial channel list |
| DMG-03 | Damage to body panels, lights, windows, doors | PARTIALLY IMPLEMENTED |  | VehicleDeformationSystem.ts |
| DMG-04 | Performance effects: power, gears, traction, steering pull, handling, heat, fuel loss | PARTIALLY IMPLEMENTED |  | Realistic mode only; Standard is outer-only by owner playtest decision 2026-12-18 |
| DMG-05 | Visual damage, dirt, mud, snow and water effects | PARTIALLY IMPLEMENTED |  | deformation, cracked glass, decals |
| DMG-06 | Component inspection and repair costs in garage | GAMEPLAY VERIFIED |  | game/repairCosts.ts, DR-011 |
| DMG-07 | Repair restrictions and field repair | NOT STARTED |  | none |
| DMG-08 | Repair-cost versus contract reward balance | PARTIALLY IMPLEMENTED |  | DR-104 |

## TRL: Trailers, winch, crane and recovery

Source: Master 9; S39; S55. Default code/evidence: src/physics/RecoverySystem.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| TRL-01 | Trailer coupling/decoupling and multiple configurations | NOT STARTED |  | none |
| TRL-02 | Articulated trailer physics, braking, sway, rollover, load distribution, damage | NOT STARTED |  | visual towed axle only |
| TRL-03 | Cargo attachment, securing, shifting and physical detachment | NOT STARTED |  | none |
| TRL-04 | Player crane attachment, rotation, boom, lifting capacity | NOT STARTED |  | road crew crane is kinematic AI only |
| TRL-05 | Rope/cable simulation with tension, length and obstruction | NOT STARTED |  | none |
| TRL-06 | Anchor selection including trees and environment | NOT STARTED |  | none |
| TRL-07 | Vehicle-to-vehicle winching and towing, recovery trucks, hydraulics | NOT STARTED |  | none |
| TRL-08 | Field winch pull respects mass | TESTED |  | tests/unit/vehicleCondition.test.ts (no rope) |

## REC: Recovery (existing IDs)

Source: Master 7,9. Default code/evidence: src/physics/RecoverySystem.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| REC-01 | Field winch respects forces | TESTED |  | impl: `winchDeltaV`; tests: Unit; design: VEHICLE_PHYSICS_SPEC; No rope model; was TESTED |
| REC-02 | Physical recovery of a stranded vehicle | NOT STARTED | REC-01 | impl: Repositions the vehicle; tests: Unit; DR-101; was NOT STARTED |

## VIS: Vehicle fleet visual quality

Source: Master 10,34; S51; S59-6. Default code/evidence: tools/fleet/generate_fleet.py.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| VIS-01 | Fleet models: wheels clear the body, correct glazing | BELOW REQUIRED QUALITY |  | impl: `generate_fleet.py`; tests: `fleetModelGeometry`; Generated art; DR-017; was VERIFIED |
| VIS-02 | AAA-grade truck, bus and tractor design (owner chat) | BELOW REQUIRED QUALITY |  | procedural art, docs/evidence/dr017-fleet-after.jpg |
| VIS-03 | One professionally authored original truck with realistic interior | NOT STARTED |  | none |
| VIS-04 | One professionally authored original passenger bus with realistic interior | NOT STARTED |  | none |
| VIS-05 | Audit whole fleet: geometry, dimensions, materials, pivots, arches, rotation, alignment, suspension, collision, animation | PARTIALLY IMPLEMENTED |  | fleetModelGeometry test covers geometry only |
| VIS-06 | Preserve existing fleet and garuda-k650, himachal-sherpa-420 while improving | PARTIALLY IMPLEMENTED |  | public/models, src/vehicles/ |
| VIS-07 | Truck model and bus size budget under 400 KB | PARTIALLY IMPLEMENTED |  | DR-113 |
| VIS-08 | High-detail exteriors, interiors and cockpit instrumentation | BELOW REQUIRED QUALITY |  | src/vehicles/*Builder.ts |
| VIS-09 | PBR materials, textures, UVs, normals, LODs, collision meshes to a standard | BELOW REQUIRED QUALITY |  | public/textures/cc0; fleet generator |

## FLT: Fleet content and data-driven vehicle config

Source: Master 10. Default code/evidence: src/fleet/, src/schemas/vehicle.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| FLT-01 | Vehicle types: heavy, off-road, cargo, recovery, tanker, flatbed, logging, utility, rescue, bus, support, expedition, trailers | PARTIALLY IMPLEMENTED |  | public/models/catalog.json; attachments/trailers missing |
| FLT-02 | Per-vehicle mass, dimensions, engine, transmission, suspension, tyres, fuel, cargo, visuals | TESTED |  | tests/unit/fleetSpec.test.ts |
| FLT-03 | Per-vehicle differential, damage profile, attachments, interior, performance differences | PARTIALLY IMPLEMENTED |  | shared models largely |
| FLT-04 | Per-vehicle audio profile | PARTIALLY IMPLEMENTED |  | audio/VehicleAcousticProfile.ts, tests/unit/vehicleAudioV0923.test.ts |

## GAR: Garage and customisation

Source: Master 10; addendum 9; S59-4. Default code/evidence: src/ui/GarageModal.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| GAR-01 | Interactive 3D garage with inspection and turntable | BELOW REQUIRED QUALITY |  | graphics-overhaul/screenshots v22 |
| GAR-02 | Vehicle selection, search, sort, statistics | GAMEPLAY VERIFIED |  | TEST_RESULTS M3 |
| GAR-03 | Vehicle storage, purchase, sale and ownership | NOT STARTED |  | none |
| GAR-04 | Paint and livery | PARTIALLY IMPLEMENTED |  | paint swatches; no liveries or finishes |
| GAR-05 | Upgrades: tyres, suspension, engine, transmission, equipment | PARTIALLY IMPLEMENTED |  | onInstallUpgrade; limited catalogue |
| GAR-06 | Repair and refuel | GAMEPLAY VERIFIED |  | DR-011 browser |
| GAR-07 | Fleet management and upgrade comparison | NOT STARTED |  | none |
| GAR-08 | Decals, cabin and interior variants, lighting accessories, vehicle identification; cosmetics give no advantage | NOT STARTED |  | none |

## WEA: Weather and seasons

Source: Master 11; addendum 3; S59-5. Default code/evidence: src/world/WeatherAndDisasterSystem.ts, tests/unit/levels.test.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| WEA-01 | Clear, fog, rain, storm, day and night | TESTED |  | impl: `WeatherAndDisasterSystem`; tests: Unit; was TESTED |
| WEA-02 | Seasons per region, snow | TESTED | WEA-01 | impl: `LevelCatalog`, `SnowfallSystem`; tests: Unit; No snow depth; was TESTED |
| WEA-03 | Forecast | NOT STARTED | WEA-01 | was NOT STARTED |
| WEA-04 | Snowfall and heavy snowfall | TESTED |  | world/SnowfallSystem.ts, tests/unit/worldRealismM11.test.ts |
| WEA-05 | Overcast, light/heavy rain, lightning, mist, blizzard presets | PARTIALLY IMPLEMENTED |  | four presets plus sky shader |
| WEA-06 | Strong wind forces, dust storms, hail, heatwave, cold snap | NOT STARTED |  | wind sway only |
| WEA-07 | Smooth transitions and regional weather | PARTIALLY IMPLEMENTED |  | level catalogue |
| WEA-08 | Visibility and friction change with weather | PARTIALLY IMPLEMENTED |  | fog and wetness |
| WEA-09 | Mud formation, water and snow accumulation, ice formation, melting, river levels | NOT STARTED |  | none |
| WEA-10 | Temperature effects | PARTIALLY IMPLEMENTED |  | tyres and coolant read ambient |
| WEA-11 | Weather-dependent ambient audio | PARTIALLY IMPLEMENTED |  | audio/ProceduralAudioEngine.ts |
| WEA-12 | Season effects on vegetation, surface, water, light, access, wildlife, missions | PARTIALLY IMPLEMENTED |  | level settings only |
| WEA-13 | Altitude-dependent and localised rainfall, runoff, soil moisture, environmental persistence | NOT STARTED |  | none |

## ENV: Photorealistic Himalayan showcase and environment rendering

Source: Master 19; S51; S55 P4; S59-5. Default code/evidence: src/world/.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| ENV-01 | One exceptional Himalayan showcase route built before other maps | BELOW REQUIRED QUALITY |  | HeroRouteDetail.ts; screenshots |
| ENV-02 | Realistic mountains, cliffs, natural rock and valleys | BELOW REQUIRED QUALITY |  | TerrainChunkBuilder.ts; KNOWN_ISSUES M6 |
| ENV-03 | Narrow damaged roads with PBR road materials | BELOW REQUIRED QUALITY |  | ProceduralPBRMaterials.ts |
| ENV-04 | Vegetation with variation and animation | BELOW REQUIRED QUALITY |  | OpeningPineCanopy.ts, LevelProps.ts |
| ENV-05 | Villages and settlements | BELOW REQUIRED QUALITY |  | HeroRouteDetail.ts |
| ENV-06 | Rivers and waterfalls with realistic water | BELOW REQUIRED QUALITY |  | WaterfallsAndMud.ts |
| ENV-07 | Bridges and tunnels | BELOW REQUIRED QUALITY |  | BridgesAndTunnels.ts, tests/unit/worldRealismM11.test.ts |
| ENV-08 | Atmospheric lighting, sky, fog and clouds | BELOW REQUIRED QUALITY |  | SkyAndDayNightSystem.ts |
| ENV-09 | Mud and snow surfaces | BELOW REQUIRED QUALITY |  | splat shader |
| ENV-10 | Dynamic weather on showcase | PARTIALLY IMPLEMENTED |  | see WEA |
| ENV-11 | Physical terrain interaction on showcase | PARTIALLY IMPLEMENTED |  | see TER |
| ENV-12 | Preserve all existing maps; no quantity substituted for quality | PARTIALLY IMPLEMENTED |  | world/LevelCatalog.ts |

## RND: Rendering technology

Source: Master 19; S59-8. Default code/evidence: src/engine/GraphicsPresetManager.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| RND-01 | PBR, image-based lighting, ACES tone mapping and exposure | GAMEPLAY VERIFIED |  | docs/graphics-overhaul/MILESTONE_REPORT.md, browser QA |
| RND-02 | Cascaded dynamic shadows | IMPLEMENTED BUT UNVERIFIED |  | SkyAndDayNightSystem.ts |
| RND-03 | Ambient occlusion and screen reflections | IMPLEMENTED BUT UNVERIFIED |  | SSAO2/SSR presets |
| RND-04 | Global illumination | NOT STARTED |  | none |
| RND-05 | Volumetric clouds and fog, atmospheric scattering | NOT STARTED |  | approximation only |
| RND-06 | WebGPU rendering with parity | PARTIALLY IMPLEMENTED |  | BabylonEngineManager.ts; WGSL sky pending, unmeasured |
| RND-07 | Temporal upscaling/frame generation and dynamic resolution, disclosed | PARTIALLY IMPLEMENTED |  | engine/FrameGeneration.ts, tests/unit/frameGeneration.test.ts |
| RND-08 | Evaluate ray tracing, virtual texturing, GPU-driven rendering, Nanite/Lumen equivalents | PARTIALLY IMPLEMENTED |  | ENGINE_EVALUATION.md |

## CAM: Cameras, replay, photo mode

Source: Master 19; addendum 6,11; chat. Default code/evidence: src/game/orbitCamera.ts, src/ui/PhotoMode.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| CAM-01 | Cockpit camera | BELOW REQUIRED QUALITY |  | tests/unit/cabOutwardViewV0911.test.ts |
| CAM-02 | Chase and 360-degree exterior orbit camera (owner chat) | GAMEPLAY VERIFIED |  | TEST_RESULTS 2026-12-25, tests/unit/orbitCamera.test.ts |
| CAM-03 | Dashboard, hood, bumper, recovery, trailer inspection, cinematic and free cameras | PARTIALLY IMPLEMENTED |  | wheel and bus views exist |
| CAM-04 | Camera collision, smoothing and driver viewpoint/FOV settings | PARTIALLY IMPLEMENTED |  | PoseSmoother.ts; FOV in photo mode |
| CAM-05 | Photo mode: free orbit, FOV, hide HUD, capture | TESTED |  | tests/unit/uiSystemsM13.test.ts |
| CAM-06 | Photo exposure, focus, depth of field, time/weather, guides, sharing | NOT STARTED |  | none |
| CAM-07 | Replay with timeline, speed, cameras, markers, sharing | NOT STARTED |  | none |

## WLD: Open world, maps, regions and transitions

Source: Master 12,33; addendum 7; S59. Default code/evidence: src/world/.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| WLD-01 | 100 regions with original routes | TESTED |  | impl: `LevelCatalog`, `ExtremeMaps100`; tests: Unit; Two opened in browser; was TESTED |
| WLD-02 | Streaming and floating origin | TESTED |  | impl: `ChunkStreamer`; tests: Unit; design: ARCHITECTURE; Main-thread builds; was TESTED |
| WLD-03 | Player-controlled region travel | GAMEPLAY VERIFIED | SAV-01 | impl: `regionTransition`; tests: Unit; design: REGION_TRANSITION_SPEC; was VERIFIED |
| WLD-04 | Regional directions: Himalaya, Spiti, Khardung La, Karakoram, Yungas, Stelvio inspired | PARTIALLY IMPLEMENTED |  | world/ExtremeMaps100.ts, data/levels.json |
| WLD-05 | Future biomes: rainforest, desert, arctic, volcanic as authored regions | NOT STARTED |  | presets only |
| WLD-06 | Multiple road networks, junctions, alternative routes and shortcuts | PARTIALLY IMPLEMENTED |  | schemas/roadGraph.ts, one alternate segment |
| WLD-07 | Towns, fuel and repair stations, warehouses, garages, camps, recovery stations | PARTIALLY IMPLEMENTED |  | LevelProps.ts scenery |
| WLD-08 | Hidden exploration areas and scenic locations | NOT STARTED |  | none |
| WLD-09 | LOD, instancing, culling, HLOD and memory-aware streaming | PARTIALLY IMPLEMENTED |  | ChunkStreamer.ts; no occlusion/HLOD |
| WLD-10 | Background loading without main-thread stalls | BROKEN |  | DR-112, KNOWN_ISSUES chunk bake |
| WLD-11 | World-state and save persistence | PARTIALLY IMPLEMENTED |  | storage/SaveManager.ts |
| WLD-12 | Destination details, continue, stay, view, world map choices | TESTED |  | tests/unit/regionTransition.test.ts |
| WLD-13 | No automatic travel and no invisible walls at exits | GAMEPLAY VERIFIED |  | docs/REGION_TRANSITION_SPEC.md |
| WLD-14 | Save before travel; failed load or save handled safely | TESTED |  | tests only |
| WLD-15 | Same confirmation rule for DLC, chapters, missions, expeditions | PARTIALLY IMPLEMENTED |  | region and contract only |
| WLD-16 | World authoring tools and validation for terrain holes, navigation, draw calls, missing assets | NOT STARTED |  | none |

## HAZ: Road hazards, destruction and infrastructure

Source: Master 13; addendum 3,5. Default code/evidence: src/world/TacticalHazards.ts, src/world/MountainDisasterDirector.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| HAZ-01 | Landslides and rockfalls | TESTED |  | tests/unit/rescueAndDisastersV0912.test.ts |
| HAZ-02 | Fallen trees, flooded roads, road collapse, bridge damage, mudslides, snowdrifts, avalanches | PARTIALLY IMPLEMENTED |  | hazard director, partial |
| HAZ-03 | Temporary blockages and weather closures integrated with navigation and missions | PARTIALLY IMPLEMENTED |  | rockfall reroute |
| HAZ-04 | Construction and road repair missions | PARTIALLY IMPLEMENTED |  | world/RoadCrew.ts, tests/integration/roadCrew.test.ts |
| HAZ-05 | Road class, width, surface, gradient, curvature, elevation data | PARTIALLY IMPLEMENTED |  | schemas/roadGraph.ts |
| HAZ-06 | Signs, drainage, culverts, retaining walls, degradation and erosion | PARTIALLY IMPLEMENTED |  | scenery |
| HAZ-07 | Weight, height, width restrictions and seasonal closures | NOT STARTED |  | width validated for authoring only |
| HAZ-08 | Snow removal, maintenance and bridge restoration operations | NOT STARTED |  | none |

## AI: AI, traffic, NPCs and wildlife

Source: Master 14; addendum 4. Default code/evidence: src/ai/.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| AI-01 | Traffic, passing bays, reroutes | TESTED | WLD-02 | impl: `TrafficAISystem`; tests: Unit; design: ARCHITECTURE; was TESTED |
| AI-02 | Wildlife, pedestrians, dispatcher | TESTED |  | impl: `PedestrianAndWildlifeAI`; tests: Unit; was TESTED |
| AI-03 | Civilian, commercial, public, emergency, recovery, maintenance, agricultural vehicle populations | PARTIALLY IMPLEMENTED |  | AIMeshFactory templates |
| AI-04 | Response to road width, obstacles, traffic, weather, visibility, size, slopes, stuck vehicles | PARTIALLY IMPLEMENTED |  | TrafficAISystem.ts, tests/unit/trafficNegotiation.test.ts |
| AI-05 | Route planning, avoidance, reversing and recovery | PARTIALLY IMPLEMENTED |  | PassingBayNegotiator.ts |
| AI-06 | AI and world-activity LOD and population budgets | PARTIALLY IMPLEMENTED |  | culling and recycling |
| AI-07 | Traffic density settings and regional traffic patterns | NOT STARTED |  | none |
| AI-08 | NPC schedules, destinations, parking, congestion, accident response, assistance | NOT STARTED |  | none |
| AI-09 | Animal crossings, reactions, habitats and day/night, seasonal behaviour | PARTIALLY IMPLEMENTED |  | PedestrianAndWildlifeAI.ts |
| AI-10 | Village life and weather-dependent NPC behaviour | PARTIALLY IMPLEMENTED |  | limited |
| AI-11 | AI vehicles account for braking distance, mass, trailer length, turning radius | PARTIALLY IMPLEMENTED |  | partial caps |

## LOG: Cargo, logistics, passengers

Source: Master 15,17; S59. Default code/evidence: src/missions/MissionManager.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| LOG-01 | Cargo categories, mass, volume, dimensions including liquids, timber, machinery | PARTIALLY IMPLEMENTED |  | schemas/mission.ts |
| LOG-02 | Loading, unloading and securing | PARTIALLY IMPLEMENTED |  | status only |
| LOG-03 | Cargo affects physics and can shift or be lost with damage penalties | PARTIALLY IMPLEMENTED |  | static mass |
| LOG-04 | Logistics planning | NOT STARTED |  | none |
| LOG-05 | Passenger boarding, capacity, comfort and satisfaction rating | TESTED |  | tests/unit/missionsAndSave.test.ts |
| LOG-06 | Braking comfort, smoothness, duration and safety affect rating | PARTIALLY IMPLEMENTED |  | panic model |
| LOG-07 | Cabin ventilation and interior ambience | NOT STARTED |  | none |
| LOG-08 | Visible passengers, luggage and reactions | PARTIALLY IMPLEMENTED |  | FEATURE_STATUS coach service; provisional figures |
| LOG-09 | Restored passenger contract capacity follows vehicle | BROKEN |  | DR-109 |

## MIS: Career, missions, contracts

Source: Master 16; addendum 7; S59-4. Default code/evidence: src/missions/MissionManager.ts, src/ui/progression.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| MIS-01 | Cargo and passenger contracts | TESTED |  | impl: `MissionManager`; tests: Unit; was TESTED |
| MIS-02 | Career, licences, company | PARTIALLY IMPLEMENTED | MIS-01 | impl: Levels and credits only; tests: Unit; was IN DEVELOPMENT |
| MIS-03 | Explore, accept, prepare, plan, transport, reward, improve, unlock loop | PARTIALLY IMPLEMENTED |  | contracts and credits |
| MIS-04 | Story, side and dynamic missions | NOT STARTED |  | none |
| MIS-05 | Rescue, recovery, road repair, bridge, exploration, testing, inspection missions | PARTIALLY IMPLEMENTED |  | road crew events only |
| MIS-06 | Multi-stage, optional, hidden, expedition, campaign, community challenges | NOT STARTED |  | none |
| MIS-07 | Mission definition with objectives, vehicles, conditions, rewards, failure, save behaviour | PARTIALLY IMPLEMENTED |  | schemas/mission.ts |
| MIS-08 | Mission authoring framework | NOT STARTED |  | JSON data only |
| MIS-09 | Reputation, XP, currency, unlocks, long-term goals | PARTIALLY IMPLEMENTED |  | XP and credits |
| MIS-10 | Achievements | NOT STARTED |  | none |
| MIS-11 | Difficulty tiers Casual to Hardcore and Custom with real consequences | NOT STARTED |  | Standard/Realistic toggle only |
| MIS-12 | Time, recovery and cargo challenges | NOT STARTED |  | none |
| MIS-13 | Player profile and driving statistics, records, history | NOT STARTED |  | none |
| MIS-14 | Regional economy: supply, demand, fuel and repair costs, shortages, seasonal demand | NOT STARTED |  | flat economy.json |
| MIS-15 | Balanced economy without grind | PARTIALLY IMPLEMENTED |  | DR-104 |

## NAV: Navigation and cartography

Source: Master 18; addendum 6; HUD list. Default code/evidence: src/ui/WorldMapModal.tsx, src/ui/Minimap.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| NAV-01 | World map with real routes, pan/zoom, rockfall status | BELOW REQUIRED QUALITY |  | tests/unit/uiSystemsM13.test.ts |
| NAV-02 | Terrain minimap and route navigation | BELOW REQUIRED QUALITY |  | Minimap.tsx |
| NAV-03 | Custom waypoints | TESTED |  | tests/unit/uiSystemsM13.test.ts |
| NAV-04 | Elevation profile | TESTED |  | src/ui/WorldMapModal.tsx, src/ui/Minimap.tsx |
| NAV-05 | Route markers, compass, distance and next stop | PARTIALLY IMPLEMENTED |  | GameplayHud.tsx |
| NAV-06 | Topographic contours, bearings, GPS routing | NOT STARTED |  | none |
| NAV-07 | Route difficulty, surface and vehicle restriction aware routing; alternatives | NOT STARTED |  | none |
| NAV-08 | Fuel, repair, recovery planning, ETA and elevation gain | NOT STARTED |  | none |
| NAV-09 | Route history, sharing, offline map packs | NOT STARTED |  | none |

## UIS: Startup, cinematic and loading

Source: addendum 1,2; S59-4; owner chat. Default code/evidence: src/ui/ExpeditionBoot.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| UIS-01 | Studio introduction | NOT STARTED |  | none |
| UIS-02 | Animated original game logo | NOT STARTED |  | none |
| UIS-03 | Cinematic opening with skip on keyboard, controller and touch | NOT STARTED |  | none |
| UIS-04 | Professional intro and title music | NOT STARTED |  | none |
| UIS-05 | Legal and platform notices | NOT STARTED |  | none |
| UIS-06 | Loading screen shows real stage progress | GAMEPLAY VERIFIED |  | src/game/bootStages.ts, tests/e2e/expedition-boot.spec.ts |
| UIS-07 | Load failure handling, retry and return | TESTED |  | tests/unit/expeditionBoot.test.ts |
| UIS-08 | Loading art, vehicle showcase, tips, region, mission and weather info | BELOW REQUIRED QUALITY |  | route profile only |
| UIS-09 | Loading for saves, garage, missions, checkpoints, menu return with transitions | NOT STARTED |  | boot and region only |
| UIS-10 | Loading cancellation where safe | NOT STARTED |  | none |
| UIS-11 | No frozen interface or long stalls while loading | BROKEN |  | DR-112, DR-115 |
| UIS-12 | Asynchronous loading and streaming with memory management | PARTIALLY IMPLEMENTED |  | ChunkStreamer.ts, fleet lazy load |

## UIM: Main menu and player journey

Source: addendum 1; S59-4. Default code/evidence: src/ui/MainMenu.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| UIM-01 | Premium original animated real-time main menu with vehicle, lights, weather, sound and camera | BELOW REQUIRED QUALITY |  | graphics-overhaul/screenshots/v23-menu-hero-1280.png |
| UIM-02 | Continue / Resume | GAMEPLAY VERIFIED |  | MainMenu.tsx btn-continue, e2e base run |
| UIM-03 | New Game and Load Game with save selection | NOT STARTED |  | none |
| UIM-04 | Career and contracts entry | PARTIALLY IMPLEMENTED |  | contracts tab |
| UIM-05 | World Map, Garage, Settings entries | GAMEPLAY VERIFIED |  | e2e base run |
| UIM-06 | Vehicle collection, challenges, leaderboards, achievements entries | NOT STARTED |  | garage covers collection only |
| UIM-07 | Multiplayer and convoy entries | BLOCKED |  | needs MP |
| UIM-08 | Accessibility as own menu entry, Credits, Exit | NOT STARTED |  | accessibility lives in Settings |
| UIM-09 | Exit and save behaviour from every state | PARTIALLY IMPLEMENTED |  | autosave, no exit flow |
| UIM-10 | Low-performance menu mode | NOT STARTED |  | none |
| UIM-11 | Every visible button performs its function | PARTIALLY IMPLEMENTED |  | M9 QA on older build |

## UIX: Design system, screens, motion, input

Source: addendum 3; S59-4. Default code/evidence: src/ui/styles.css.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| UIX-01 | Original brand, colour, type, spacing, icon and component system | BELOW REQUIRED QUALITY |  | docs/UI_ART_DIRECTION.md, tests/unit/uiArtDirectionAndHud.test.ts |
| UIX-02 | Hover, focus, touch, disabled, loading and error states everywhere | PARTIALLY IMPLEMENTED |  | docs/UI_COMPONENT_STATE_MATRIX.md |
| UIX-03 | No basic-web look: professional simulator presentation, not recolouring | BELOW REQUIRED QUALITY |  | owner S59 |
| UIX-04 | Vehicle selection and customisation screens | BELOW REQUIRED QUALITY |  | GarageModal.tsx |
| UIX-05 | Vehicle comparison, diagnostics and upgrade preview screens | NOT STARTED |  | none |
| UIX-06 | Mission board and contract details | PARTIALLY IMPLEMENTED |  | MainMenu.tsx contracts board |
| UIX-07 | Cargo management and inventory screens | NOT STARTED |  | none |
| UIX-08 | Pause menu (premium) | PARTIALLY IMPLEMENTED |  | MainMenu paused state |
| UIX-09 | Recovery and accident interfaces | BELOW REQUIRED QUALITY |  | src/ui/RecoveryModal.tsx |
| UIX-10 | Damage inspection, weather info, winch management screens | NOT STARTED |  | garage health only |
| UIX-11 | Mission completion and failure screens | PARTIALLY IMPLEMENTED |  | HUD banners |
| UIX-12 | Confirmation and error dialogs, credits | PARTIALLY IMPLEMENTED |  | RegionTravelDialog.tsx; no credits |
| UIX-13 | Settings with persistence | GAMEPLAY VERIFIED |  | tests/unit/uiSystemsM13.test.ts, browser |
| UIX-14 | Multiplayer lobby, convoy, profile, leaderboard screens | BLOCKED |  | needs MP and profiles |
| UIX-15 | Smooth consistent motion and premium transitions with reduced motion | PARTIALLY IMPLEMENTED |  | CSS |
| UIX-16 | Premium UI sounds | IMPLEMENTED BUT UNVERIFIED |  | src/audio/UiAudioSystem.ts, not listened to |
| UIX-17 | Keyboard navigation and focus trapping | TESTED |  | src/ui/useModalFocusTrap.ts, tests/unit/inputManagerHardening.test.ts |
| UIX-18 | Controller menu navigation and back | TESTED |  | unit only, no physical pad |
| UIX-19 | Touch and responsive desktop/mobile layouts | GAMEPLAY VERIFIED |  | v22 visual QA (emulated) |
| UIX-20 | Ultrawide, iPad, notches and safe areas | PARTIALLY IMPLEMENTED |  | partial CSS |
| UIX-21 | Capture before/after screenshots and recordings for every screen | PARTIALLY IMPLEMENTED |  | screenshots only |

## HUD: Driving HUD and in-game interface

Source: addendum 3; S59 HUD list. Default code/evidence: src/ui/GameplayHud.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| HUD-01 | Premium speedometer and tachometer | IMPLEMENTED BUT UNVERIFIED |  | ui/DrivingCluster.tsx, tests/unit/drivingCluster.test.ts; seen parked in browser; not judged by owner |
| HUD-02 | Real-time RPM and gear indicator | IMPLEMENTED BUT UNVERIFIED |  | ui/DrivingCluster.tsx, tests/unit/drivingCluster.test.ts; seen parked in browser; not judged by owner |
| HUD-03 | Fuel, engine temperature, vehicle damage indicators | IMPLEMENTED BUT UNVERIFIED |  | ui/DrivingCluster.tsx, tests/unit/drivingCluster.test.ts; seen parked in browser; not judged by owner |
| HUD-04 | Tyre pressure, puncture and traction indicators | IMPLEMENTED BUT UNVERIFIED |  | ui/DrivingCluster.tsx, tests/unit/drivingCluster.test.ts; seen parked in browser; not judged by owner |
| HUD-05 | Interactive transmission controls | BELOW REQUIRED QUALITY |  | hud-gear-up/down |
| HUD-06 | AWD, differential lock, low range, parking brake indicators | BELOW REQUIRED QUALITY |  | pills |
| HUD-07 | Detailed terrain minimap and route navigation | PARTIALLY IMPLEMENTED |  | Minimap.tsx |
| HUD-08 | Cargo, passenger and trailer status | PARTIALLY IMPLEMENTED |  | cargo and passenger cards; no trailer |
| HUD-09 | Contextual co-driver alerts | PARTIALLY IMPLEMENTED |  | ai/ScriptedDispatcherSystem.ts |
| HUD-10 | Road hazard and weather notifications | PARTIALLY IMPLEMENTED |  | hud-disaster-alert |
| HUD-11 | Interactive winch and recovery interface | BELOW REQUIRED QUALITY |  | btn-quick-winch |
| HUD-12 | Camera selection interface | PARTIALLY IMPLEMENTED |  | single cycle button |
| HUD-13 | Vehicle lighting and wiper controls | TESTED |  | pill-lights, pill-wipers, InputActionRegistry tests |
| HUD-14 | Mission objectives and destination information | PARTIALLY IMPLEMENTED |  | hud-mission-title, next stop |
| HUD-15 | Context-sensitive controls; show elements only when relevant | PARTIALLY IMPLEMENTED |  | partial |
| HUD-16 | Smooth HUD animation and UI sound | BELOW REQUIRED QUALITY |  | src/ui/GameplayHud.tsx |
| HUD-17 | Adjustable HUD scale, opacity and visibility, custom layout | PARTIALLY IMPLEMENTED |  | ui/hudPreferences.ts |
| HUD-18 | Cinematic HUD-free mode | TESTED |  | btn-restore-hud, toggle_hud tests |
| HUD-19 | Customisable mobile wheel, pedals and controls | TESTED |  | ui/TouchLayoutEditorModal.tsx, tests/unit/mobileControlsErgonomics.test.ts |
| HUD-20 | Touch HUD shows engine temperature and tyre pressure | PARTIALLY IMPLEMENTED |  | warning lamps on touch cluster; numbers desktop only (DR-103) |
| HUD-21 | No developer-dashboard look; debug, QA, telemetry, FPS only in developer mode | IMPLEMENTED BUT UNVERIFIED |  | developer mode only (DR-121); menu footer still lists F9 Inspector |
| HUD-22 | Every indicator shows real simulation data, every control works, verified in play | PARTIALLY IMPLEMENTED |  | DR-010 partly |
| HUD-23 | Passenger, elevation, compass and suspension status readouts complete | NOT STARTED |  | altitude and gradient only |
| HUD-24 | Before/after captures: chase, cockpit, desktop, mobile | PARTIALLY IMPLEMENTED |  | docs/evidence/hud/: desktop (before is orbit view) and mobile before/after, cockpit after only; no recordings |

## WRN: Warnings and diagnostics

Source: addendum 21. Default code/evidence: src/ui/GameplayHud.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| WRN-01 | Engine, temperature, low fuel, tyre, damage, transmission, brake warnings prioritised | PARTIALLY IMPLEMENTED |  | hud-alert-item |
| WRN-02 | Water ingress, overload, cargo instability, trailer, stability warnings | NOT STARTED |  | none |
| WRN-03 | Diagnostics screen of actual system conditions | NOT STARTED |  | garage health only |

## ACC: Accessibility

Source: Master 27; addendum 12; S50. Default code/evidence: src/ui/SettingsModal.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| ACC-01 | UI/text scaling | TESTED |  | tests/unit/uiArtDirectionAndHud.test.ts |
| ACC-02 | High contrast and colour-vision modes | TESTED |  | src/ui/SettingsModal.tsx |
| ACC-03 | Reduced motion and camera shake control | TESTED |  | tests/unit/vehicleCondition.test.ts |
| ACC-04 | Keyboard remapping | TESTED |  | engine/InputActionRegistry.ts tests |
| ACC-05 | Controller and touch control remapping parity, one-handed, hold/toggle | NOT STARTED |  | touch positions only |
| ACC-06 | Subtitles with size, background, speaker | NOT STARTED |  | none |
| ACC-07 | Audio balance and visual cues for sound | PARTIALLY IMPLEMENTED |  | master volume only |
| ACC-08 | Driving assists and difficulty customisation | PARTIALLY IMPLEMENTED |  | assist set minimal |
| ACC-09 | Flash reduction and camera sensitivity | NOT STARTED |  | none |
| ACC-10 | Accessibility tested in real gameplay with assistive tech | NOT STARTED |  | none |
| ACC-11 | Localisation-ready text, units and number formats | PARTIALLY IMPLEMENTED |  | ui/i18n.ts, English only; mph option |
| ACC-12 | Accessible errors and warnings | PARTIALLY IMPLEMENTED |  | partial |

## INP: Controls and input

Source: Master 22; addendum 13; S47. Default code/evidence: src/engine/InputManager.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| INP-01 | Keyboard driving | GAMEPLAY VERIFIED |  | browser |
| INP-02 | Mouse support | PARTIALLY IMPLEMENTED |  | menus |
| INP-03 | Standard, Xbox and PlayStation gamepad | TESTED |  | no physical pad |
| INP-04 | Steering wheel, pedals, shifter, handbrake devices | NOT STARTED |  | none |
| INP-05 | Force feedback, vibration, DualSense haptics and triggers | NOT STARTED |  | none |
| INP-06 | Touch steering, pedals, camera and controls | TESTED |  | emulation only |
| INP-07 | Tilt steering | PARTIALLY IMPLEMENTED |  | InputManager.enableTiltSteering, untested on device |
| INP-08 | Sensitivity, deadzone, linearity, calibration | PARTIALLY IMPLEMENTED |  | sensitivity and deadzone |
| INP-09 | Device detection, disconnect/reconnect, conflicts, per-device profiles | PARTIALLY IMPLEMENTED |  | disconnect cleanup, no profiles |
| INP-10 | Simplified mobile input presets and virtual shifter/winch controls complete | NOT STARTED |  | partial buttons, verify |

## LAN: Localisation and culture

Source: Master 27; addendum 19. Default code/evidence: src/ui/i18n.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| LAN-01 | Multiple languages, translated subtitles, tutorials, missions | NOT STARTED |  | English only |
| LAN-02 | Text expansion, font fallback, date/number formats | NOT STARTED |  | none |
| LAN-03 | Cultural research and review of inspired regions | NOT STARTED |  | none |

## AUD: Sound, music and mix

Source: Master 20; addendum 4. Default code/evidence: src/audio/ProceduralAudioEngine.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| AUD-01 | Engine, tyre, weather, warning sounds | IMPLEMENTED BUT UNVERIFIED |  | impl: `ProceduralAudioEngine`; tests: Unit; design: ARCHITECTURE; Not listened to in this audit; was IMPLEMENTED |
| AUD-02 | Music and voice | NOT STARTED |  | was NOT STARTED |
| AUD-03 | Per-vehicle engine identity, RPM and load response | PARTIALLY IMPLEMENTED |  | VehicleAcousticProfile.ts, unit tests; synthesised |
| AUD-04 | Cold/warm start, shutdown, stall, overheating and damaged engine audio | NOT STARTED |  | none |
| AUD-05 | Gear shift, turbo, exhaust, retarder, engine braking | PARTIALLY IMPLEMENTED |  | synth |
| AUD-06 | Surface-specific tyre audio responding to speed, slip, weight, wet | PARTIALLY IMPLEMENTED |  | surface beds |
| AUD-07 | Suspension, brakes, collision, horn | PARTIALLY IMPLEMENTED |  | synth |
| AUD-08 | Gearbox, differential, winch, crane, cable, trailer, door, window, wiper, indicator, puncture sounds complete | NOT STARTED |  | not inventoried |
| AUD-09 | Interior/exterior acoustic difference | NOT STARTED |  | none verified |
| AUD-10 | Environment audio: wind, rain, thunder | PARTIALLY IMPLEMENTED |  | synth |
| AUD-11 | Rivers, waterfalls, forest, wildlife, village, traffic, echoes | NOT STARTED |  | none |
| AUD-12 | Spatial audio, reverb, occlusion, buses, voice management, streaming | NOT STARTED |  | none verified |
| AUD-13 | Separate volume sliders: master, music, engine, environment, effects, UI, voice, radio | PARTIALLY IMPLEMENTED |  | master and mute |
| AUD-14 | Adaptive, title, regional and mission music with silence | NOT STARTED |  | none |
| AUD-15 | Professional, non-repetitive original sound design without clipping | BELOW REQUIRED QUALITY |  | synthesised, not listened to |
| AUD-16 | Radio and dispatch voice | NOT STARTED |  | text alerts only |

## ANM: Animation

Source: Master 32; addendum 5. Default code/evidence: src/vehicles/VehicleAnimationController.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| ANM-01 | Wheels, steering, wipers, doors, gauges | TESTED |  | impl: `VehicleAnimationController`; tests: Unit; was TESTED |
| ANM-02 | Suspension, steering linkage, body roll, pedals, gear shift, mirrors | PARTIALLY IMPLEMENTED |  | partial |
| ANM-03 | Lights: head, brake, reverse, indicators | PARTIALLY IMPLEMENTED |  | builders |
| ANM-04 | Windows, engine vibration, exhaust, crane, hydraulic, coupling animation | NOT STARTED |  | none |
| ANM-05 | Driver and passenger animation with IK and boarding | NOT STARTED |  | static figures |
| ANM-06 | Vegetation, water, splash, dust, snow animation | PARTIALLY IMPLEMENTED |  | world systems |
| ANM-07 | Wildlife and pedestrian animation | PARTIALLY IMPLEMENTED |  | PedestrianAndWildlifeAI.ts |
| ANM-08 | Animation LOD, blending and budgets | NOT STARTED |  | none |

## CIN: Cinematics and replay

Source: addendum 6. Default code/evidence: src/game/GameController.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| CIN-01 | Cinematics and replay | NOT STARTED |  | impl: Photo mode, menu camera; tests: None; No replay; was NOT STARTED |
| CIN-02 | Vehicle, region, mission intro/completion and recovery sequences | NOT STARTED |  | none |
| CIN-03 | Camera rigs, blending, grading, DoF, audio sync, skip | NOT STARTED |  | none |
| CIN-04 | Cinematics at 60 FPS on certified hardware | NOT STARTED |  | none |

## VFX: Visual effects

Source: addendum 20. Default code/evidence: src/world/DustAndSpraySystem.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| VFX-01 | Rain, snow, dust, spray, splash particles | PARTIALLY IMPLEMENTED |  | src/world/DustAndSpraySystem.ts |
| VFX-02 | Tyre smoke, exhaust, steam, leaks, debris, glass effects | NOT STARTED |  | none |
| VFX-03 | Effects tied to physical events within budgets without hiding view | PARTIALLY IMPLEMENTED |  | preset budgets |

## SAV: Save and player data

Source: Master 24; addendum 15; S48. Default code/evidence: src/storage/SaveManager.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| SAV-01 | Versioning, damage detection, backup | TESTED |  | impl: `SaveManager`; tests: Unit; design: ARCHITECTURE; Shape checks, no checksum; was TESTED |
| SAV-02 | Cloud saves, profiles | NOT STARTED | SAV-01 | was NOT STARTED |
| SAV-03 | Autosave, manual save, atomic-safe recovery, never silently overwrite | TESTED |  | tests/unit/saveIntegrity.test.ts |
| SAV-04 | Checkpoint, vehicle, damage, fuel, cargo, mission, career, settings persistence | PARTIALLY IMPLEMENTED |  | tests/unit/missionsAndSave.test.ts |
| SAV-05 | Multiple save slots and explicit destructive confirmation | NOT STARTED |  | none |
| SAV-06 | Save migration and backward compatibility | TESTED |  | src/storage/SaveManager.ts |
| SAV-07 | Checksum integrity, cloud conflict, cross-device, account linking | NOT STARTED |  | shape checks only |
| SAV-08 | Test recovery during crash, interrupted load, region failure, update | PARTIALLY IMPLEMENTED |  | unit only; DR-008 |

## MP: Multiplayer and social

Source: Master 23; addendum 14; S46. Default code/evidence: none.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| MP-01 | Multiplayer | NOT STARTED |  | none; KNOWN_ISSUES defers it, no owner approval recorded; KNOWN_ISSUES section 4; was DEFERRED |
| MP-02 | Cooperative convoys, hosting, dedicated servers | NOT STARTED |  | none |
| MP-03 | Friends, invitations, matchmaking, public/private sessions, parties | NOT STARTED |  | none |
| MP-04 | Player, vehicle, cargo and physics sync with prediction and reconciliation | NOT STARTED |  | none |
| MP-05 | Shared missions, recovery, routes, roles and rewards | NOT STARTED |  | none |
| MP-06 | Reconnect, disconnect recovery, host migration | NOT STARTED |  | none |
| MP-07 | Voice and text chat, reporting, blocking, moderation | NOT STARTED |  | none |
| MP-08 | Anti-cheat, server validation, rate limiting, account security | NOT STARTED |  | none |
| MP-09 | Latency, packet loss, bandwidth and interest management tests | NOT STARTED |  | none |
| MP-10 | Asynchronous leaderboards and time challenges | NOT STARTED |  | none |
| MP-11 | Cross-platform play within platform policy | NOT STARTED |  | none |

## BAK: Backend, analytics, support

Source: addendum 24-26. Default code/evidence: none.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| BAK-01 | Accounts, sessions, profiles, content delivery services | NOT STARTED |  | none |
| BAK-02 | Monitoring, backups, capacity, incident management, API versioning | NOT STARTED |  | none |
| BAK-03 | Privacy-conscious opt-in telemetry and balance analytics | NOT STARTED |  | none |
| BAK-04 | Crash monitoring and consented crash reports | NOT STARTED |  | none |
| BAK-05 | In-game bug report, FAQ, troubleshooting, support workflows | NOT STARTED |  | none |

## PLT: Platforms and platform services

Source: Master 25,26; addendum 22,23; S59-9. Default code/evidence: vite.config.ts.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| PLT-01 | Web desktop and PWA | IMPLEMENTED BUT UNVERIFIED |  | src/pwa/; impl: Vite, service worker; tests: Unit; perf: See report; Update flow not exercised; was IMPLEMENTED |
| PLT-02 | Phones | IMPLEMENTED BUT UNVERIFIED | PLT-01 | impl: Touch controls; tests: Unit; perf: Not measured; Emulation only; was IMPLEMENTED |
| PLT-03 | Native Android and iOS | NOT STARTED |  | was NOT STARTED |
| PLT-04 | PlayStation 5 | BLOCKED | Engine choice | Needs Sony agreement, dev kit and another engine; was BLOCKED |
| PLT-05 | Native PC and Mac builds feasibility and packaging | NOT STARTED |  | none |
| PLT-06 | PC options: resolution, fullscreen, presets, individual settings, ultrawide | PARTIALLY IMPLEMENTED |  | presets |
| PLT-07 | Platform abstraction for achievements, entitlements, cloud, suspend/resume | NOT STARTED |  | none |
| PLT-08 | Mobile capability detection, adaptive quality, resolution scaling | PARTIALLY IMPLEMENTED |  | engine/adaptiveQuality.ts |
| PLT-09 | Mobile thermal, battery, memory warnings, interruptions, lifecycle | NOT STARTED |  | visibility handling only |
| PLT-10 | Mobile asset download, storage and install recovery | NOT STARTED |  | none |
| PLT-11 | Low/mid/high physical device testing | NOT STARTED |  | emulation only |
| PLT-12 | Console certification preparation | NOT STARTED |  | none |

## PRF: Performance and hardware acceptance

Source: Master 31; addendum 9,10; S52; S59-8. Default code/evidence: src/engine/PerformanceGovernor.ts, docs/PERFORMANCE_REPORT.md.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| PRF-01 | 60 FPS on supported hardware | BROKEN |  | DR-114; impl: Governor, presets; tests: Unit; perf: Two short captures on M3; PERFORMANCE_REPORT; was IN DEVELOPMENT |
| PERF-01 | 60 rendered FPS on Cinematic (Apple M3); owner: cinematic cannot hold 60 | BROKEN |  | impl: `PerformanceGovernor`, `FrameGeneration`; tests: `performanceGovernor`; perf: PERFORMANCE_REPORT; Chase held 60; DR-111, DR-112; was IN DEVELOPMENT |
| PRF-03 | Cab view benchmarked separately and meets budget | BROKEN |  | 27 real FPS, DR-114, DR-111 |
| PRF-04 | Full-quality claim never relies on undisclosed disabled features or generated frames | BROKEN |  | DR-116 |
| PRF-05 | Controlled baseline measurement on Apple M3, chase and cab, 150 s (owner chat) | HARDWARE VERIFIED |  | PERFORMANCE_REPORT Gate 0 (measurement only, gate fails) |
| PRF-06 | Displayed FPS matches actual presented frames | PARTIALLY IMPLEMENTED |  | DR-116 |
| PRF-07 | Average, 1% low and frame-time percentiles | PARTIALLY IMPLEMENTED |  | p50/p95 recorded, no 1% low |
| PRF-08 | CPU, GPU, memory, VRAM, thermal measurement on hardware | NOT STARTED |  | none |
| PRF-09 | Border Checkpoint post-load performance investigated and fixed | BROKEN |  | DR-115 |
| PRF-10 | Budgets per platform tier | NOT STARTED |  | none |
| PRF-11 | No shader compile or streaming hitches | BROKEN |  | DR-112 |
| PRF-12 | LOD, culling, instancing, pooling, collision and AI/animation LOD | PARTIALLY IMPLEMENTED |  | partial |
| PRF-13 | Separate validated graphics presets incl. performance mode | PARTIALLY IMPLEMENTED |  | GraphicsPresetManager.ts |
| PRF-14 | Dynamic quality without reducing physics | PARTIALLY IMPLEMENTED |  | tests/unit/performanceGovernor.test.ts |
| PRF-15 | Long-duration, thermal and memory-growth tests | NOT STARTED |  | none |
| PRF-16 | Scenario suite: vistas, storms, rain, mud, traffic, menu, garage, loading, villages | NOT STARTED |  | tools/fleet/baseline.js drive only |
| PRF-17 | Published minimum specs and unsupported-device notes | NOT STARTED |  | none |

## TST: Testing and QA

Source: Master 30; addendum 8,11,28; S39,45. Default code/evidence: tests/.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| TST-01 | Unit tests for physics, tyres, damage, weather, save, mission, AI | TESTED |  | tests/unit (2,031 passed per TEST_RESULTS) |
| TST-02 | Integration tests | TESTED |  | tests/integration/ |
| TST-03 | E2E suite run on current branch | BLOCKED |  | DR-107, Playwright browser not installed |
| TST-04 | End-to-end full journey: garage, mission, cargo, hazard, recover, deliver, save, reload | PARTIALLY IMPLEMENTED |  | tests/e2e covers part |
| TST-05 | Regression test per fixed bug | PARTIALLY IMPLEMENTED |  | DR-008 has none |
| TST-06 | Stress, soak, load, network, negative, compatibility tests | NOT STARTED |  | none |
| TST-07 | Localisation, accessibility and UAT passes | NOT STARTED |  | none |
| TST-08 | Manual gameplay verification of overheating, blowout, winch, save failure, mobile gauges | PARTIALLY IMPLEMENTED |  | unit only |
| TST-09 | Visual acceptance captures: opening, menu, loading, garage, selection, HUD, environment, interiors, wheels, weather, accidents, layouts | PARTIALLY IMPLEMENTED |  | some stills; no recordings |
| TST-10 | Comparison against quality benchmark | NOT STARTED |  | none |
| TST-11 | No console errors and no unexplained warnings | PARTIALLY IMPLEMENTED |  | DR-122 |

## TLS: Debug tools and content pipeline

Source: addendum 17,18; Master 33. Default code/evidence: src/ui/DevInspectorDrawer.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| TLS-01 | Developer overlays: physics, contacts, AI, performance | PARTIALLY IMPLEMENTED |  | DevInspectorDrawer.tsx |
| TLS-02 | Visualisers for tyre force, CoM, friction, water, winch, cargo, audio, streaming | NOT STARTED |  | none |
| TLS-03 | Designer tools: missions, vehicles, weather, routes, repeatable scenarios, evidence | NOT STARTED |  | debug API only |
| TLS-04 | Debug tools disabled or protected in release | NOT STARTED |  | DR-121 |
| TLS-05 | Asset pipeline with naming, validation, LOD, licences, provenance | PARTIALLY IMPLEMENTED |  | scripts/validate-fleet.mjs, ASSET_LICENSES.md |

## SEC: Security and privacy

Source: Master 29; S49. Default code/evidence: SECURITY.md.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| SEC-01 | No secrets, no tracking | IMPLEMENTED BUT UNVERIFIED |  | impl: No network calls beyond asset loads found; design: SECURITY; Search only, 6 dev advisories; was IMPLEMENTED |
| SEC-02 | Dependency audit and remediation | BROKEN |  | DR-106 |
| SEC-03 | Validate saves and untrusted assets | PARTIALLY IMPLEMENTED |  | schema validation |
| SEC-04 | Authentication, server validation, rate limiting (when online) | NOT STARTED |  | none |
| SEC-05 | Privacy policy, data retention and deletion | NOT STARTED |  | none |
| SEC-06 | Asset provenance and licence register | PARTIALLY IMPLEMENTED |  | ASSET_LICENSES.md |

## REL: Release engineering and long-term health

Source: Master 28; addendum 27,31; S53. Default code/evidence: .github/workflows/verify.yml.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| REL-01 | Continuous integration running typecheck, tests, build | IMPLEMENTED BUT UNVERIFIED |  | verify.yml, not checked for results |
| REL-02 | Versioning, changelog, reproducible builds | PARTIALLY IMPLEMENTED |  | src/version.ts |
| REL-03 | Protected branches, signing, release candidates, rollback, update validation | NOT STARTED |  | none |
| REL-04 | Save, data and content compatibility across updates | PARTIALLY IMPLEMENTED |  | save versioning only |
| REL-05 | DLC, mod, replay, protocol compatibility and deprecation policy | NOT STARTED |  | none |
| REL-06 | Release test report per candidate | NOT STARTED |  | none |

## NAR: Narrative and tutorial

Source: addendum 1,2. Default code/evidence: src/ui/TutorialModal.tsx.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| NAR-01 | Original universe, regional histories, characters, timeline | NOT STARTED |  | none |
| NAR-02 | Dialogue, radio, briefings, debriefings, discoveries, collectibles | NOT STARTED |  | dispatcher alerts only |
| NAR-03 | First-launch onboarding and driving tutorial | PARTIALLY IMPLEMENTED |  | 4-step text guide |
| NAR-04 | Interactive tutorials for gearbox, AWD, winch, cargo, trailer, garage, damage, weather, multiplayer | NOT STARTED |  | none |
| NAR-05 | Replayable, disableable help with device-specific prompts | PARTIALLY IMPLEMENTED |  | TutorialModal.tsx |

## BIZ: Business, legal, modding

Source: Master 28; addendum 16,29,30. Default code/evidence: none.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| BIZ-01 | Fair monetisation: premium, expansions, cosmetics, no pay-to-win or gambling | NOT STARTED |  | none |
| BIZ-02 | DLC and live content plan, ownership checks | NOT STARTED |  | none |
| BIZ-03 | Safe PC mod support with validation and docs | NOT STARTED |  | none |
| BIZ-04 | Originality and licensing of all content, fonts, software | PARTIALLY IMPLEMENTED |  | ASSET_LICENSES.md, AGENTS.md invariant 6 |
| BIZ-05 | Terms, age ratings, UGC, regional law, certification review | NOT STARTED |  | none |
| BIZ-06 | Production, testing, backend and localisation budgets | NOT STARTED |  | none |

## TRU: Product integrity principles

Source: addendum 32; Master 37. Default code/evidence: AGENTS.md.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| TRU-01 | No fake simulation, fake UI, misleading specs or decorative-only systems | PARTIALLY IMPLEMENTED |  | yaw and recovery exceptions |
| TRU-02 | No hidden transfers or unexplained progress loss | PARTIALLY IMPLEMENTED |  | DR-001..007 |
| TRU-03 | No forced online requirement, intrusive ads or unlicensed content | IMPLEMENTED BUT UNVERIFIED |  | none present |
| TRU-04 | No known critical data-loss or blocker defects in a release | PARTIALLY IMPLEMENTED |  | DR-114 open S1 |

## UI: Presentation (existing IDs, roll-ups of UIS, UIM, UIX, HUD, ACC, LAN, INP)

Source: Master 21; addendum 3. Default code/evidence: src/ui/.

| ID | Requirement | Status | Depends | Code, test or evidence |
| --- | --- | --- | --- | --- |
| UI-01 | Main menu, garage, settings, map | BELOW REQUIRED QUALITY |  | impl: `src/ui`; tests: Unit; design: UI docs; Opened in browser; was VERIFIED |
| UI-02 | HUD with real vehicle data | BELOW REQUIRED QUALITY | VEH-03 | impl: `GameplayHud`; tests: Unit; design: UI docs; Touch gap DR-103; was VERIFIED |
| UI-03 | Startup and loading, failure recovery | BELOW REQUIRED QUALITY |  | impl: `ExpeditionBoot`; tests: Unit; was TESTED |
| UI-04 | Accessibility: scale, contrast, colour, motion | IMPLEMENTED BUT UNVERIFIED |  | impl: Settings, CSS; tests: Unit, partial; design: UI docs; No screen-reader test; was IMPLEMENTED |
| UI-05 | Languages | NOT STARTED |  | impl: English only; tests: Unit; was IN DEVELOPMENT |
| UI-06 | Gamepad | TESTED |  | impl: `InputManager`; tests: Unit; No physical pad, no vibration; was TESTED |

## Completeness audit by discipline (earlier summary, retained)

| Discipline | State |
| --- | --- |
| Design, physics, UI, engineering, QA automation | Active work with code and tests |
| Art, animation, lighting | Procedural and parametric models; no hand-authored assets |
| Audio | Synthesised; no recordings, music or voice |
| Narrative, cinematics, community, live operations, marketing | Not started |
| Multiplayer, backend, anti-cheat | Deferred |
| Console and store certification, age rating, legal review | Not started; needs people and agreements outside this repository |
| Localisation | English only |
| Accessibility | Settings exist; no assistive-technology test |
| Security and privacy | Local saves only; no formal review |

The 45-discipline audit is in `AAA_QUALITY_GAP_AUDIT.md`.

## Phase 1 second correction pass (2026-12-25, not owner-accepted)

| Requirement | Implementation | Evidence | Open |
| --- | --- | --- | --- |
| Mobile HUD clear | `MobileTouchControls.tsx`, `styles.css`, `GameController.ts` | evidence/phase1/mobile-*-driving.jpg | Physical phone |
| Garage restructure | `GarageModal.tsx` | garage-*.jpg | Workshop bay |
| Settings restructure | `SettingsModal.tsx` | settings screenshots, e2e save-persistence | None known |
| Exit, recovery from pause, studio card | `ExitDialog.tsx`, `MainMenu.tsx`, `StartupIntro.tsx` | exitDialog test, screen-*.jpg | Studio name |
| Off-cliff warning and recovery | `HudNotices.tsx`, `GameplayHud.tsx` | warning-*.jpg, hudNotifications tests | Screen reader test |
| Audio playback | `menuMusic.ts`, game audio | AnalyserNode: menu peak 0.154, driving peak 0.369 | Not listened to |
| UI reference | UI_REFERENCE_SNOWRUNNER.md | public video and articles | Customise, map, recovery screens |
| Indoor 3D workshop | `GarageWorkshop.ts`, `GameController.ts` | garageWorkshop tests; evidence/garage/before and after | Implemented, tested; NOT owner-accepted |
| Vehicle thumbnails | `tools/fleet/makeThumbs.mjs`, `public/fleet/thumbs` | 152 files from the real models | Re-run after model changes |
| Audio mute and playback | audio engines | Signal levels: all running graphs 0.000 when muted | Not listened to; volume slider not measured |

| Section 61 and §31 (IDs P2-01..24) | see `IMPLEMENTATION_CHECKLIST.md` | per row | Tracked there |
| Section 62 and §30 (IDs G62-01..31) | see `IMPLEMENTATION_CHECKLIST.md` | per row | Registered, not implemented |
| Section 63 (F63-01..45) and addendum (U63-01..15) | see `IMPLEMENTATION_CHECKLIST.md` | per row | Registered |
