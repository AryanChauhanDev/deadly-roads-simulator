# ARCHITECTURE.md — System Architecture

**DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR** is built as a modular, headless-capable TypeScript simulation core paired with a Babylon.js 9 + Havok WASM 3D runtime, designed for Web-First Milestone 1 delivery (Desktop & Mobile PWA) and clean portability to a native Unreal Engine 5 C++ architecture.

---

## 1. High-Level System Diagram

```
+-----------------------------------------------------------------------------+
|                        React UI / HUD / Garage / Pause                      |
|                    (Planned / Integration Shell via src/main.tsx)           |
+--------------------------------------+--------------------------------------+
                                       | Commands & Subscriptions
                                       v
+-----------------------------------------------------------------------------+
|                              Engine Core (src/engine/)                      |
|  BabylonEngineManager (WebGPU -> WebGL2) | FixedTimestepLoop (120 Hz)       |
|  InputManager (KB / Touch / Tilt / Gamepad) | GraphicsPresetManager         |
|  PerformanceGovernor | EventBus (Typed Pub/Sub)                             |
+--------+-------------------+-------------------+-------------------+--------+
         |                   |                   |                   |
         v                   v                   v                   v
+----------------+  +-----------------+  +----------------+  +----------------+
| World & Render |  | Vehicle Physics |  | Living World   |  | Audio & Save   |
| (src/world/)   |  | (src/physics/   |  | AI (src/ai/)   |  | (src/audio/,   |
|                |  |  src/vehicles/) |  |                |  |  src/storage/) |
| - RoadGraph-   |  | - HeavyVehicle- |  | - TrafficAI-   |  | - Procedural-  |
|   Sampler      |  |   Physics       |  |   System       |  |   AudioEngine  |
| - Mountain-    |  | - Component-    |  | - PassingBay-  |  | - IndexedDb-   |
|   HeightField  |  |   DamageSystem  |  |   Negotiator   |  |   Store        |
| - TerrainChunk-|  | - Recovery-     |  | - Rockfall-    |  | - SaveManager  |
|   Builder      |  |   System        |  |   Reaction-    |  |                |
| - ChunkStreamer|  | - OriginalTruck |  |   Planner      |  |                |
| - Floating-    |  |   & BusBuilder  |  | - Pedestrian-  |  |                |
|   OriginMgr    |  | - VehicleAnim-  |  |   AndWildlife  |  |                |
| - Procedural-  |  |   Controller    |  | - Scripted-    |  |                |
|   PBRMaterials |  | - VehicleDeform-|  |   Dispatcher   |  |                |
| - SkyAndDay-   |  |   ationSystem   |  |                |  |                |
|   NightSystem  |  |                 |  |                |  |                |
+--------+-------+  +--------+--------+  +--------+-------+  +--------+-------+
         |                   |                    |                   |
         +-------------------+--------------------+-------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
|                    Portable Data & Telemetry Layer (src/schemas/)           |
|  world.ts | roadGraph.ts | vehicle.ts | mission.ts | ai.ts | weather.ts     |
|  economy.ts | save.ts | telemetry.ts | data/*.json (schemaVersion: 1)       |
+-----------------------------------------------------------------------------+
```

---

## 2. Rendering & Graphics Pipeline (`src/engine/`, `src/world/`)

### 2.1 WebGPU-First with Automatic WebGL2 Fallback
- `BabylonEngineManager.create()` (`src/engine/BabylonEngineManager.ts`) checks `?renderer=webgl2` and `options.forceWebGL2`.
- When WebGPU is available (`navigator.gpu` and `WebGPUEngine.IsSupportedAsync`), it instantiates `WebGPUEngine` with `powerPreference: 'high-performance'` and `adaptToDeviceRatio: true`.
- On failure or unsupported browsers (including headless SwiftShader), it falls back transparently to `Engine` (WebGL2) with `stencil: true`.
- Coordinate convention: `scene.useRightHandedSystem = false` (left-handed: `+Y` up, `+Z` forward, `+X` right).

### 2.2 Graphics Presets & Mobile FPS Target (`GraphicsPresetManager`, `FixedTimestepLoop`)
Five presets defined in `src/engine/GraphicsPresetManager.ts` (`Low`, `Medium`, `High`, `Ultra`, `Cinematic`) control:
- `hardwareScalingLevel` (`1.5` on `Low` down to `0.85` supersampled on `Cinematic`)
- Shadow cascades (`CascadedShadowGenerator` with `2`–`4` cascades on `High`/`Ultra`/`Cinematic`, single `ShadowGenerator` on `Medium`, disabled on `Low`)
- `DefaultRenderingPipeline` (`fxaaEnabled`, `bloomEnabled`, `acesToneMapping`)
- Rear-view mirror RenderTargetTexture resolution (`0` on `Low`, `256×192` staggered on `Medium`, `384×256` on `High`, `512×384` on `Ultra`/`Cinematic`)
- `vegetationDensity` (`0.25` to `1.2`) and `particleMultiplier` (`0.3` to `1.25`)
- `FixedTimestepLoop` additionally supports `mobileFpsMode: 30 | 60` (`setMobileFpsMode()`), throttling render frames to ~30 FPS on battery-constrained mobile devices while keeping deterministic physics substeps.

### 2.3 Atmospheric Sky & Terrain Materials
- `SkyAndDayNightSystem` (`src/world/SkyAndDayNightSystem.ts`) runs a custom GLSL `ShaderMaterial` sky dome featuring Rayleigh/Mie scattering, animated FBM clouds, twinkling high-altitude starfield at night, storm lightning flashes, and orbital sun/moon `DirectionalLight` + `HemisphericLight` updates.
- `ProceduralPBRMaterials` (`src/world/ProceduralPBRMaterials.ts`) synthesizes `512×512` `DynamicTexture` albedo, bump, and roughness maps for `schistRock`, `gravel`, `wetMud`, `alpineGrass`, animated `waterCrossing`, and `ThinInstance` foliage/boulders, with real-time `setWetness(0..1)` updates for rain/storm reflections.

---

## 3. Physics & Vehicle Simulation (`src/physics/`, `src/vehicles/`)

- **Engine:** `@babylonjs/havok` v1.3.14 (`public/wasm/HavokPhysics.wasm` copied at build/postinstall by `scripts/copy-havok-wasm.mjs`).
- **Fixed Step:** `FIXED_DT = 1 / 120` s (`MAX_SUBSTEPS_PER_FRAME = 4`).
- **Chassis & Mass:** `HeavyVehiclePhysics` constructs a compound `PhysicsShapeContainer` (`lowerBox` + `upperBox`) attached to a dynamic `PhysicsBody`, dynamically recomputing total mass, center-of-mass shift (`cgShiftY`, `cgShiftZ`), and inertia tensor (`computeInertiaTensor()`) whenever cargo weight or passenger count changes.
- **Suspension & Tire Model:** 4-point (`4x4`) or 6-point (`6x4`) raycast suspension (`physicsPlugin.raycast`) with Hookean spring + damper, cross-axle anti-roll bars, surface-specific friction (`SURFACE_FRICTION_BASE`), weather friction multipliers, drivetrain torque curves, 6/9-speed + low-range gearbox, diff lock, AWD toggle, exhaust retarder, air brake PSI depletion/recharge, thermal brake fade (`> 65%`), and quadratic water-ford hydrodynamic drag.
- **Component Damage & Mesh Deformation:** `ComponentDamageSystem` tracks 18 `DamageComponentId` channels (`chassis`, `engine`, `steering`, `brakes`, `headlights`, `windshield`, plus per-wheel/suspension health for `fl/fr/ml/mr/rl/rr`). Collisions (`impulse >= 850`) degrade components, inject mechanical faults (steering pull, reduced lock, brake fade, wheel wobble/drag, engine misfire below 60% health), and trigger `VehicleDeformationSystem` vertex denting + 4-stage `DynamicTexture` windshield spiderweb cracking.
- **Procedural Vehicles & Cockpit:** `OriginalTruckBuilder` (`garuda-k650`) and `OriginalBusBuilder` (`himachal-sherpa-420`) build articulated multi-mesh vehicles with LHD/RHD convertible cabins (`setDriveHand()`), live `DynamicTexture` + rotating gauge needles, RTT side/interior mirrors (`VehicleAnimationController`), animated wipers, pneumatic folding bus doors, and dynamic cargo/passenger load visibility.

---

## 4. World Streaming & Floating Origin (`src/world/`)

- **Spline Road Graph (`RoadGraphSampler`):** Parses `RoadGraphSpec` (`himalayan_route.json`), evaluates centripetal Catmull-Rom splines (`alpha = 0.5`), builds ~2 m arc-length-parameterized look-up tables (`RoadSample`), carves cosine-bell passing-bay widenings, and runs Dijkstra (`findShortestRoute`) for rockfall detour planning.
- **Continuous Heightfield (`MountainHeightField`):** Indexes road LUTs in a `24 m` spatial hash grid (`7×7` neighborhood lookup) to carve 2.8–4.5 m road shelves, switchback embankments, terminal pads, water-crossing dips (`0.45–0.49 m`), sheer 200–450 m cliff dropoffs (`cliffSide`), and macro massif/gorge FBM + ridge noise terrain.
- **Chunk Streaming (`ChunkStreamer` + `TerrainChunkBuilder`):** Streams `256 m × 256 m` terrain chunks across three radii:
  - `lodLevel = 0` (`96×96` subdivisions + Havok `PhysicsShapeMesh` static collider + water fords + `ThinInstance` trees/shrubs/boulders) within `activePhysicsRadiusM = 650 m`.
  - `lodLevel = 1` (`32×32` subdivisions) within `midLodRadiusM = 1350 m`.
  - `lodLevel = 2` (`16×16` subdivisions) out to `vistaRadiusM = 2200 m`, with `45 m` LOD transition hysteresis and `maxBuildsPerFrame = 4` frame-budgeting.
- **Floating Origin (`FloatingOriginManager`):** Whenever the player's local position exceeds `rebaseThresholdM = 500 m`, shifts all registered static chunks, dynamic nodes, cameras/listeners, and Havok bodies atomically and emits `origin:rebase` over `EventBus`.

---

## 5. Living World AI Engine (`src/ai/`)

`LivingWorldEngine` coordinates five subsystems without blocking the player or faking traffic behavior:
1. **`TrafficAISystem`:** Spawns `6`–`12` autonomous vehicles (`ai_config.json`: `maxActiveTrafficAgents: 8`) from `fleetTemplates` (`truck`, `bus`, `car`) with Havok kinematic `PhysicsBody` hulls (`IAICollisionProbe`) and articulated wheels/lights.
2. **`PassingBayNegotiator`:** Pure deterministic state machine (`evaluateSingleLaneConflict`) detecting oncoming vehicles within `95 m` on `< 5.0 m` single-lane roads, flashing headlights/sounding horns on blind corners, yielding into `bayAhead`, reversing smoothly (`splineHistory`) into `bayBehind` or upstream junction turnouts when needed, honoring player yields (`lateralOffset >= 1.6 m` or inside bay), and enforcing `>= 18 m` platoon spacing (`applyPlatoonSpacing`).
3. **`RockfallReactionPlanner`:** Syncs active `RockfallRuntimeState` blockages, triggers Dijkstra reroutes onto alternate segments (`seg-alt-ridge`), reverses blocked vehicles to upstream junctions when feasible, or pulls vehicles into bays/halts and emits `ai:recovery_requested` on dead-end segments (`seg-main-04`).
4. **`PedestrianAndWildlifeAI`:** Populates village nodes (`node-baltal-depot`, `node-mid-shelter`, `node-summit-village`) with articulated pedestrians and mountain slopes with `mountain_goat`, `yak`, and `snow_dog` agents that patrol, idle, and flee away from horn blasts (`46 m`) or approaching vehicles (`20 m`).
5. **`ScriptedDispatcherSystem`:** Cooldown-gated `Co-Driver` and `Dispatcher` radio alerts (`dispatcher:alert`) for cliff-edge proximity (`< 0.6 m`), brake overheating (`> 70%`), low air pressure (`< 60 PSI`), blind hairpins, oncoming bay negotiations, rockfall blockages/detours, and weather shifts.

---

## 6. Persistence, Audio & PWA (`src/storage/`, `src/audio/`, `vite.config.ts`)

- **Audio:** `ProceduralAudioEngine` synthesizes diesel sub/harmonic oscillators + waveshaper, turbo spool, exhaust retarder growl, dual-tone `Ab3 + C4` Himalayan air horn, low-air chime, air-brake release hiss, surface-specific tire noise, wind/rain ambience, crash thud/crunch, and rockfall rumble via Web Audio API.
- **Storage:** `SaveManager` + `IndexedDbStore` persist `SaveGameV1` (`deadly-roads-db` / `saves` / `primary-save`) with automatic `localStorage` fallback and schema migration (`validateAndMigrateSaveGame()`).
- **Save safety:** a save is checked for damaged fields on load. A damaged save is copied to `primary-save:quarantine` and `primary-save:backup` is restored, with a notice to the player. A save with a newer `schemaVersion` stops loading and is left untouched. The backup is refreshed at the first save of a session and every 5 minutes. The newer of the database and the `localStorage` emergency copy wins. There is no checksum: IndexedDB commits are atomic, and the check covers shape and value types only.
- **PWA:** `vite-plugin-pwa` generates a standalone installable service worker caching all JS, CSS, HTML, SVG/PNG icons, JSON data, and `HavokPhysics.wasm` (`maximumFileSizeToCacheInBytes: 15 MiB`).

---

## 7. UE5 / Native Migration Boundaries

The codebase enforces strict separation between **portable domain logic/data** and **Babylon.js/DOM runtime bindings** to enable a future Unreal Engine 5 C++ port:

| Layer | Web Implementation | UE5 C++ Equivalent | Portability Boundary |
| --- | --- | --- | --- |
| Schemas & Data (`src/schemas/`) | TypeScript interfaces + JSON (`schemaVersion: 1`) | `USTRUCT` / `UDataAsset` / JSON DataTables | Zero Babylon/DOM imports; 100% portable spec. |
| Road Graph & Negotiation (`RoadGraphSampler`, `PassingBayNegotiator`, `RockfallReactionPlanner`) | Pure TypeScript math & state machines | `USplineComponent` graph + C++ AI controller / StateTree | Pure deterministic functions operating on `RoadSample` & `RoadSegment`. |
| Heightfield & World Partition | `MountainHeightField` + `ChunkStreamer` + `FloatingOriginManager` | `ALandscape` + World Partition + UE5 LWC (Large World Coordinates) | Same `RoadGraphSpec` control points drive road spline carving. |
| Vehicle Dynamics | `HeavyVehiclePhysics` + `ComponentDamageSystem` | Chaos Vehicles (`UChaosWheeledVehicleMovementComponent`) + custom damage component | Driven by identical `VehicleSpec` axle, gear, torque, and inertia parameters. |
| Rendering & Audio | Babylon.js `WebGPUEngine` / `ProceduralPBRMaterials` / `ProceduralAudioEngine` | Nanite + Lumen + MetaSounds | Replaced natively in UE5; `GraphicsPreset` tiers map directly to UE5 Scalability Groups. |

## Repair branch runtime

GameController advances gameplay and Havok at 120 Hz. TerrainChunkBuilder refines the same geometry used by rendering and collision. ChunkStreamer schedules one deferred build at a time during travel. Startup and each individual build still run on the main thread.

MissionManager owns ticket exchange and reward settlement. GameController converts changed manifests to visible passengers, baggage and mass moments. WeatherAndDisasterSystem owns each persisted work order. RoadCrew reads measured boulder positions and returns targets for Havok. TrafficAISystem checks closure positions before advancing. RecoverySystem detects stranded vehicles. RescueDispatch uses road distance and closures to deliver a relief vehicle. SaveGameV1 retains the active mission, incident state, response and vehicle condition.
