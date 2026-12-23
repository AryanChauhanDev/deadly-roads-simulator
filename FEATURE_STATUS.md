# FEATURE_STATUS.md — Granular Implementation & Verification Matrix

See the repair notes below and KNOWN_ISSUES.md for current acceptance gaps. The inherited matrix describes the earlier implementation.

**Historical baseline snapshot:** `2026-12-17` — Verified against repository files on disk (`npm run typecheck`, `npm run test:unit` 21/21 passing, `npm run build` Vite+PWA, and `npm run test:e2e` 3/3 active Playwright specs passing across `1280×720` desktop and `390×844` mobile).
**Status Legend:**
- **Completed:** Module and data contracts implemented on disk and passing `tsc --noEmit`.
- **Partially Implemented:** Core logic/schemas exist, but UI wiring, runtime loop integration, or automated tests are still pending.
- **Planned:** Scheduled for Milestone 1 completion or Phases 3–4.
- **Deferred:** Explicitly deferred until core driving is certified or scheduled for later web phases (larger asset production, world expansion, multiplayer).

---

| Feature | Category | Status | Verification Evidence |
| --- | --- | --- | --- |
| Portable Data Schemas & JSON Catalogs | Schemas & Data | Completed | `src/schemas/*.ts` & `src/schemas/data/{vehicles,himalayan_route,missions,ai_config,weather_presets,economy}.json`; `npm run typecheck` passed. |
| WebGL2 Engine; WebGPU target under investigation | Rendering & Engine | Partially Implemented | Visible Chromium renders the WebGL2 scene. `?renderer=webgpu` initializes but reports `17` fragment inputs against a `16` limit and renders a black scene; documented in `KNOWN_ISSUES.md`. |
| 120 Hz Deterministic Fixed Timestep Loop | Rendering & Engine | Completed | `src/engine/FixedTimestepLoop.ts` (`FIXED_DT = 1/120`, `stepDeterministic()`, `mobileFpsMode: 30 \| 60`). |
| 5-Tier Graphics Preset Manager | Rendering & Engine | Completed | `src/engine/GraphicsPresetManager.ts` (`Low`, `Medium`, `High`, `Ultra`, `Cinematic` profiles & `DefaultRenderingPipeline`). |
| Performance Telemetry Governor | Rendering & Engine | Completed | `src/engine/PerformanceGovernor.ts` (`fps`, `frameMs`, `physicsStepMs`, `drawCalls`, `activeVertices`, `jsHeapUsedMb`). |
| Typed EventBus | Rendering & Engine | Completed | `src/engine/EventBus.ts` (`origin:rebase`, `vehicle:collision`, `vehicle:immobilized`, `rockfall:*`, `dispatcher:alert`, `mission:updated`, `ai:recovery_requested`). |
| Multi-Device Input Manager | Controls & Input | Completed | `src/engine/InputManager.ts` (Keyboard WASD/Arrows/Actions, Touch state, iOS/Android DeviceOrientation tilt, Gamepad API). |
| Centripetal Catmull-Rom Road Graph & Dijkstra | World & Terrain | Completed | `src/world/RoadGraphSampler.ts` (`himalayan_route.json`, `5,147 m` main + `1,096 m` `seg-alt-ridge`, ~2 m LUTs, cosine-bell passing bays). |
| Continuous Mountain Heightfield (Zero Guardrails) | World & Terrain | Completed | `src/world/MountainHeightField.ts` (`24 m` spatial hash, `2.8–4.5 m` road carving, `200–450 m` cliff drops, `0.45–0.49 m` water fords). |
| 256 m Chunked Terrain Builder & LOD Streamer | World & Terrain | Completed | `src/world/TerrainChunkBuilder.ts`, `src/world/ChunkStreamer.ts` (LOD `0/1/2` at `480/820/1300 m`, `48×48` Havok `PhysicsShapeMesh`, `ThinInstance` flora/boulders). |
| Floating Origin Manager (500 m Rebase) | World & Terrain | Completed | `src/world/FloatingOriginManager.ts` (`rebaseThresholdM = 500`, `disablePreStep` Havok collider sync via `onAfterPhysicsObservable`). |
| Procedural 512×512 PBR & Dynamic Wetness | World & Terrain | Completed | `src/world/ProceduralPBRMaterials.ts` (schist, gravel, mud, alpine grass, animated water ford, `setWetness(0..1)`). |
| 24h Rayleigh/Mie Sky, Clouds, Stars & Shadows | World & Terrain | Partially Implemented | GLSL sky renders in WebGL2; WGSL source exists for WebGPU, whose current full-scene pipeline still fails validation and renders black. |
| Heavy Vehicle Raycast Physics & Analytical Fallback | Physics & Vehicles | Completed | `src/physics/HeavyVehiclePhysics.ts` (4/6-wheel raycast suspension, anti-roll, dynamic CG/inertia, 6/9-speed + low-range, air brakes, thermal fade, hydro drag). |
| 18-Channel Component Damage & Fault Injection | Physics & Vehicles | Completed | `src/physics/ComponentDamageSystem.ts` (collision impulse mapping, steering pull, brake fade, wheel drag/wobble, engine misfire `< 60%`). |
| Immobilization & Paid Winch/Tow Recovery | Physics & Vehicles | Completed | `src/physics/RecoverySystem.ts` (`overturned`, `off_road_cliff`, `engine_destroyed`, `out_of_fuel`; `winchToNearestRoad()`, `towToGarage()`). |
| Original Garuda K-650 Truck & Sherpa 420 Bus | Physics & Vehicles | Completed | `src/vehicles/OriginalTruckBuilder.ts`, `OriginalBusBuilder.ts`, `VehicleBuilderShared.ts` (LHD/RHD convertible, interior gauges, cargo/passenger visuals). |
| Vehicle Animations & RTT Mirrors | Physics & Vehicles | Completed | `src/vehicles/VehicleAnimationController.ts` (RTT side/interior mirrors, wipers, folding bus doors, steering/wheel/needle animation). |
| Real-Time Mesh Denting & Cracked Windshield | Physics & Vehicles | Completed | `src/vehicles/VehicleDeformationSystem.ts` (vertex displacement capped at `0.34 m`, 4-level `512×256` cracked glass `DynamicTexture`). |
| Autonomous Living World AI Fleet & Negotiation | AI & Living World | Completed | `src/ai/LivingWorldEngine.ts`, `TrafficAISystem.ts`, `PassingBayNegotiator.ts` (`95 m` conflict, bay yield/reverse, `>= 18 m` platoon spacing). |
| Dynamic Rockfall Reaction & Bypass Rerouting | AI & Living World | Completed | `src/ai/RockfallReactionPlanner.ts` (bypass routing onto `seg-alt-ridge`, dead-end bay reverse + `ai:recovery_requested`). |
| Articulated Village Pedestrians & Wildlife AI | AI & Living World | Completed | `src/ai/PedestrianAndWildlifeAI.ts` (villagers + mountain goats, yaks, snow dogs fleeing horn blasts & vehicles). |
| Scripted Co-Driver & Dispatcher Radio Alerts | AI & Living World | Completed | `src/ai/ScriptedDispatcherSystem.ts` (cooldown-gated alerts for cliff edge, brake heat, low PSI, blind hairpins, oncoming traffic, rockfalls). |
| Procedural Web Audio Synthesizer | Audio | Completed | `src/audio/ProceduralAudioEngine.ts` (diesel, turbo, retarder, Ab3+C4 horn, air-brake hiss, tire surface beds, wind/rain, crash/rockfall). |
| IndexedDB Persistence w/ `localStorage` Fallback | Storage & PWA | Completed | `src/storage/IndexedDbStore.ts`, `src/storage/SaveManager.ts` (`SaveGameV1`, `validateAndMigrateSaveGame()`). |
| PWA Manifest, Icons & Havok WASM Copy Pipeline | Storage & PWA | Completed | `vite.config.ts` (`VitePWA`), `scripts/copy-havok-wasm.mjs`, `public/wasm/HavokPhysics.wasm`, `public/icons/icon-{192,512}.{svg,png}`. |
| App Entrypoint, Runtime Orchestration & React HUD | UI & Integration | Completed | `src/main.tsx`, `src/App.tsx`, `src/game/GameController.ts`, `src/ui/*` (Main Menu, Gameplay HUD, Garage, Settings, Recovery, Dev Inspector, Mobile Touch Controls) + `window.__DEADLY_ROADS_DEBUG__`. |
| Active Mission & Rockfall World Runtime Controllers | Gameplay Integration | Completed | `src/missions/MissionManager.ts` (Cargo, Passenger Bus, Free Roam) & `src/world/WeatherAndDisasterSystem.ts` (Dynamic rain particles, wetness, Havok boulder rockfalls). |
| Unit, Integration & Playwright E2E Test Suites | Verification | Partially Implemented | Current branch: `npm run test:unit` 31/31, `npm run build`, and headed desktop Playwright 2/2 passed. Latest SwiftShader CI run timed out; mobile full-route and physical GPU performance certification remain pending. |
| GPU & Headless SwiftShader Benchmark Capture | Performance | Partially Implemented | Headless Chromium SwiftShader telemetry recorded in `PERFORMANCE_BENCHMARKS.md` (`tests/artifacts/telemetry-*.json`); physical GPU `60/120 FPS` runs pending interactive hardware testing. |
| Articulated Trailers, Blowouts & Company Tycoon | Phase 3–4 Expansion | Planned | Targeted for Phases 3–4 (`ROADMAP.md`). |
| 20,000+ km Global Mountain Corridors | Phase 4 Expansion | Planned | Targeted for Phase 4 (`ROADMAP.md`). |
| Online Convoy Multiplayer & VoIP/CB Sync | Phase 5 Expansion | Deferred | Deferred to Phase 5 (`ROADMAP.md`). |
| Licensed/original hero GLB vehicles and environment assets | Visual Production | Blocked | Current vehicles are procedural blockouts. No approved hero GLB or completed attribution package is present. |

## Unreleased repair branch

Ackermann inner/outer steering angles now drive front wheel pivots, and wheel telemetry exposes steering, contact, normal load, suspension compression, rotation speed and longitudinal slip. The 6x4 truck remains rear-wheel drive; axle traction share uses measured wheel normal loads when available. These are reduced-order, uncalibrated models, not independent tire solvers. Camera framing now places the truck eye point inside its cab instead of behind the cab rear wall.

## Coach service

Stop within 24 m at under 0.5 km/h and open the doors with G. Each ticket takes 0.75 simulated seconds. Close doors to regain drive. The manifest supplies luggage and seat moments. Cycle C past orbit for wheel and bus interior views. Passenger figures and reactions are provisional.

## Rockfall work orders

Both zones retain a blocking state through dispatch, approach from the upstream junction, individual kinematic lifts, a 45 s corridor scan and withdrawal. The F9 panel shows progress. Stage and rock positions persist. The crane has no traffic negotiation or chassis collider. This prototype models loose rock clearance only. Reconstruction and field certification remain open.

## Player rescue dispatch

Immobilization dispatches a utility vehicle or relief coach from a segment endpoint. It waits for rockfall clearance. A coach reaching the scene evacuates riders and ends the interrupted run. The player chooses paid winch or tow, which still repositions the vehicle. Responders are spline agents without collision or traffic negotiation.
