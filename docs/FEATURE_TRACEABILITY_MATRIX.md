# Feature Traceability Matrix (2026-12-25)

Source: the owner's master prompt (core spec, presentation addendum, completeness expansion).

Status: NOT STARTED, DESIGNED, IN DEVELOPMENT, IMPLEMENTED (code exists), TESTED (automated tests),
VERIFIED (tests and seen working in a real browser), BLOCKED, DEFERRED.

Rows group closely related requirements, and each section is a category. "Depends" names what must
exist first. Platform is Web desktop unless stated. Performance is blank where nothing was measured.

## Driving and vehicles

| ID | Requirement | Depends | Design | Implementation | Tests | Performance | Status | Evidence or gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| VEH-01 | Fixed-step 120 Hz physics | | ARCHITECTURE | `FixedTimestepLoop` | Unit | | VERIFIED | Drove in browser |
| VEH-02 | Suspension, weight transfer, slip | VEH-01 | ARCHITECTURE | `HeavyVehiclePhysics` | Unit | | IN DEVELOPMENT | Yaw is kinematic, DR-102 |
| VEH-03 | Tyre pressure, heat, wear, puncture, blowout | VEH-01 | VEHICLE_PHYSICS_SPEC | `TyreSystem` | Unit | | VERIFIED | Blowout in unit tests only |
| VEH-04 | Spare wheel, pressure adjustment | VEH-03 | | | | | NOT STARTED | |
| VIS-01 | Fleet models: wheels clear the body, correct glazing | | | `generate_fleet.py` | `fleetModelGeometry` | | VERIFIED | Generated art; DR-017 |
| PERF-01 | 60 rendered FPS on Cinematic (Apple M3) | | | `PerformanceGovernor`, `FrameGeneration` | `performanceGovernor` | PERFORMANCE_REPORT | IN DEVELOPMENT | Chase held 60; DR-111, DR-112 |
| VEH-05 | Engine cooling and overheating | VEH-01 | VEHICLE_PHYSICS_SPEC | `EngineThermalModel` | Unit | | TESTED | Gauge seen in browser, overheating not |
| VEH-06 | Clutch and stall | | | | | | NOT STARTED | |
| VEH-07 | ABS, traction control | VEH-02 | | | | | NOT STARTED | |
| VEH-08 | Low range, differential lock, AWD, retarder | | ARCHITECTURE | `HeavyVehiclePhysics` | Unit | | TESTED | |
| VEH-09 | Damage affects performance | | VEHICLE_PHYSICS_SPEC | `ComponentDamageSystem` | Unit | | VERIFIED | Realistic mode only |
| VEH-10 | Visible deformation | VEH-09 | | `VehicleDeformationSystem` | None | | IMPLEMENTED | |
| VEH-11 | Load-dependent fuel use | | | Throttle and RPM only | | | IN DEVELOPMENT | DR-105 |
| VEH-12 | Trucks, buses, tractors | | | 150 GLB and 2 hero vehicles | Unit | | TESTED | One truck driven in browser |
| VEH-13 | Physical trailers | VEH-02 | | Visual loads only | | | NOT STARTED | No joint in code |
| VEH-14 | Cargo shift, load balance | | | Static mass moments only | Unit | | IN DEVELOPMENT | No moving load |

## Terrain, weather and world

| ID | Requirement | Depends | Design | Implementation | Tests | Performance | Status | Evidence or gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TER-01 | Surface friction by type | | ARCHITECTURE | `RoadGraphSampler`, physics | Unit | | TESTED | |
| TER-02 | Sinkage and deformable mud | TER-01 | | Mud drag, visual tracks | | | NOT STARTED | |
| TER-03 | Water crossing drag | | | `WaterfallsAndMud`, physics | Unit | | TESTED | No buoyancy or engine water |
| TER-04 | No guardrails or invisible walls | | AGENTS | Terrain and road mesh | Unit | | TESTED | |
| WEA-01 | Clear, fog, rain, storm, day and night | | | `WeatherAndDisasterSystem` | Unit | | TESTED | |
| WEA-02 | Seasons per region, snow | WEA-01 | | `LevelCatalog`, `SnowfallSystem` | Unit | | TESTED | No snow depth |
| WEA-03 | Forecast | WEA-01 | | | | | NOT STARTED | |
| WLD-01 | 100 regions with original routes | | | `LevelCatalog`, `ExtremeMaps100` | Unit | | TESTED | Two opened in browser |
| WLD-02 | Streaming and floating origin | | ARCHITECTURE | `ChunkStreamer` | Unit | | TESTED | Main-thread builds |
| WLD-03 | Player-controlled region travel | SAV-01 | REGION_TRANSITION_SPEC | `regionTransition` | Unit | | VERIFIED | |

## Missions, recovery and AI

| ID | Requirement | Depends | Design | Implementation | Tests | Performance | Status | Evidence or gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MIS-01 | Cargo and passenger contracts | | | `MissionManager` | Unit | | TESTED | |
| MIS-02 | Career, licences, company | MIS-01 | | Levels and credits only | Unit | | IN DEVELOPMENT | |
| REC-01 | Field winch respects forces | | VEHICLE_PHYSICS_SPEC | `winchDeltaV` | Unit | | TESTED | No rope model |
| REC-02 | Physical recovery of a stranded vehicle | REC-01 | | Repositions the vehicle | Unit | | NOT STARTED | DR-101 |
| AI-01 | Traffic, passing bays, reroutes | WLD-02 | ARCHITECTURE | `TrafficAISystem` | Unit | | TESTED | |
| AI-02 | Wildlife, pedestrians, dispatcher | | | `PedestrianAndWildlifeAI` | Unit | | TESTED | |

## Platform services

| ID | Requirement | Depends | Design | Implementation | Tests | Performance | Status | Evidence or gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SAV-01 | Versioning, damage detection, backup | | ARCHITECTURE | `SaveManager` | Unit | | TESTED | Shape checks, no checksum |
| SAV-02 | Cloud saves, profiles | SAV-01 | | | | | NOT STARTED | |
| MP-01 | Multiplayer | | | | | | DEFERRED | KNOWN_ISSUES section 4 |
| PLT-01 | Web desktop and PWA | | | Vite, service worker | Unit | See report | IMPLEMENTED | Update flow not exercised |
| PLT-02 | Phones | PLT-01 | | Touch controls | Unit | Not measured | IMPLEMENTED | Emulation only |
| PLT-03 | Native Android and iOS | | | | | | NOT STARTED | |
| PLT-04 | PlayStation 5 | Engine choice | | | | | BLOCKED | Needs Sony agreement, dev kit and another engine |
| PRF-01 | 60 FPS on supported hardware | | | Governor, presets | Unit | Two short captures on M3 | IN DEVELOPMENT | PERFORMANCE_REPORT |
| SEC-01 | No secrets, no tracking | | SECURITY | No network calls beyond asset loads found | | | IMPLEMENTED | Search only, 6 dev advisories |

## Presentation

| ID | Requirement | Depends | Design | Implementation | Tests | Performance | Status | Evidence or gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UI-01 | Main menu, garage, settings, map | | UI docs | `src/ui` | Unit | | VERIFIED | Opened in browser |
| UI-02 | HUD with real vehicle data | VEH-03 | UI docs | `GameplayHud` | Unit | | VERIFIED | Touch gap DR-103 |
| UI-03 | Startup and loading, failure recovery | | | `ExpeditionBoot` | Unit | | TESTED | |
| UI-04 | Accessibility: scale, contrast, colour, motion | | UI docs | Settings, CSS | Unit, partial | | IMPLEMENTED | No screen-reader test |
| UI-05 | Languages | | | English only | Unit | | IN DEVELOPMENT | |
| UI-06 | Gamepad | | | `InputManager` | Unit | | TESTED | No physical pad, no vibration |
| AUD-01 | Engine, tyre, weather, warning sounds | | ARCHITECTURE | `ProceduralAudioEngine` | Unit | | IMPLEMENTED | Not listened to in this audit |
| AUD-02 | Music and voice | | | | | | NOT STARTED | |
| ANM-01 | Wheels, steering, wipers, doors, gauges | | | `VehicleAnimationController` | Unit | | TESTED | |
| CIN-01 | Cinematics and replay | | | Photo mode, menu camera | None | | NOT STARTED | No replay |

## Completeness audit by discipline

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
