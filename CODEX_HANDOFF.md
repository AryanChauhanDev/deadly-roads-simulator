# CODEX_HANDOFF.md — Engineering & Codex Continuation Guide

PR #7 / #1. Run npm run test:unit, npm run build and npm run preview, then node scripts/rebase-audit.mjs in another terminal. This accelerated keyboard check covers the first origin crossing only. At the first fork, inspect seg-main-02 versus seg-alt-ridge and use forward road samples for steering. Never override the vehicle pose or remove traffic to certify a drive.

This handoff guide enables OpenAI Codex or any incoming studio engineer to immediately navigate, extend, wire, test, and port **DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR**.

---

## 1. Exact Entry Points & Current Repo State

- **Build & Tooling:**
  - `package.json`: scripts `postinstall`, `dev`, `build`, `typecheck`, `preview`, `test:unit`, `test:e2e`, `test`.
  - `vite.config.ts`: copies `HavokPhysics.wasm` into `public/wasm/`, configures React + `VitePWA` (`maximumFileSizeToCacheInBytes: 15 MiB`).
  - `index.html`: mounts `<div id="root"></div>` and `<script type="module" src="/src/main.tsx"></script>`.
- **Core Module Barrels (`src/`):**
  - `src/schemas/index.ts` — All types, validators, math helpers, and `src/schemas/data/*.json` live here.
  - `src/engine/index.ts` — `BabylonEngineManager`, `FixedTimestepLoop`, `EventBus`, `InputManager`, `GraphicsPresetManager`, `PerformanceGovernor`.
  - `src/world/` *(no `index.ts` yet)* — `RoadGraphSampler.ts`, `MountainHeightField.ts`, `TerrainChunkBuilder.ts`, `ChunkStreamer.ts`, `FloatingOriginManager.ts`, `ProceduralPBRMaterials.ts`, `SkyAndDayNightSystem.ts`.
  - `src/physics/index.ts` — `HeavyVehiclePhysics`, `ComponentDamageSystem`, `RecoverySystem`.
  - `src/vehicles/index.ts` — `buildGarudaTruckBundle`, `buildHimachalBusBundle`, `VehicleAnimationController`, `VehicleDeformationSystem`.
  - `src/ai/index.ts` — `LivingWorldEngine`, `TrafficAISystem`, `PassingBayNegotiator`, `RockfallReactionPlanner`, `PedestrianAndWildlifeAI`, `ScriptedDispatcherSystem`.
  - `src/audio/index.ts` — `ProceduralAudioEngine`.
  - `src/storage/index.ts` — `IndexedDbStore`, `SaveManager`.

### Repair branch handoff

Use the existing private deadly-roads-simulator remote. The React entry, HUD, GameController, debug snapshot and test suites exist. Start from README.md and KNOWN_ISSUES.md. Keep the original main branch intact until independent review and user approval. Follow issues #1 and #2 for release gates. Recheck CI on the exact reviewed SHA.

## 2. Non-Negotiable Invariants Checklist

Before modifying or adding code, verify you preserve:
- **Floating Origin:** Rebase threshold `500 m`; toggle `body.disablePreStep = false` on shifted bodies and let `FloatingOriginManager.flushPendingPreStepResets()` reset them in `onAfterPhysicsObservable`.
- **Zero Guardrails:** Never add guardrails or invisible cliff barriers on single-lane routes (`widthMinM` in `[2.8, 4.5]`).
- **120 Hz Fixed Timestep:** Keep `FIXED_DT = 1 / 120` in `FixedTimestepLoop` and use `stepDeterministic()` for test advancement.
- **Left-Handed Babylon Space:** `scene.useRightHandedSystem = false` (`+Y` up, `+Z` forward, `+X` right).
- **Original IP Only:** No OEM vehicle trademarks, no external copyrighted assets, no fake benchmark numbers.

---

## 3. How to Add New Content

### 3.1 Adding a New Truck or Bus (`src/schemas/data/vehicles.json`)
1. Append a new `VehicleSpec` object (`schemaVersion: 1`) to `vehicles[]` in `src/schemas/data/vehicles.json`.
   - Ensure `axles.length` is `2` or `3`, `forwardGearRatios.length >= 4`, and `powerHp`, `torqueNm`, `curbWeightKg > 0` (enforced by `validateVehicleSpec()` in `src/schemas/vehicle.ts`).
2. Add default customization/health/fuel entries if needed in `createDefaultSaveGame()` (`src/schemas/save.ts`).
3. Build or map its visual `VehicleMeshBundle`:
   - Either add a new builder module alongside `src/vehicles/OriginalTruckBuilder.ts` / `OriginalBusBuilder.ts` reusing `src/vehicles/VehicleBuilderShared.ts`, or parameterize an existing builder by `VehicleSpec`.
   - Register `deformableParts`, `wheels`, `mirrors`, `lights`, `gauges`, `driverRig`, and `cameraAnchors` per `src/vehicles/VehicleMeshTypes.ts`.

### 3.2 Adding or Extending Routes (`src/schemas/data/himalayan_route.json`)
1. Add `RoadNode` entries (`id`, `name`, `position`, `kind`, `elevationM`) to `nodes[]`.
2. Add `RoadSegment` entries (`id`, `fromNodeId`, `toNodeId`, `controlPoints` >= 4, `lengthM`, `widthMinM`/`widthMaxM` in `[2.8, 4.5]`, `widthProfile`, `surfaceProfile`, `cliffSide`, `passingBays` with `bayWidthM` in `[6.8, 7.8]` and `sNorm` in `(0, 1)`, `blindCornerZones`, `rockfallZoneIds`, `allowTraffic`).
3. Validate via `validateRoadGraphSpec()` (`src/schemas/roadGraph.ts`). `RoadGraphSampler` and `MountainHeightField` automatically build splines, heightfields, and water fords (`surface: "water_crossing"`) from the JSON.
   - Note: `MountainHeightField.computeFordBedDip()` currently hardcodes ford dip curves for `seg-main-01` and `seg-main-05`; generalize that helper if adding water crossings on new segments.
   - Note: For multi-region corridors beyond `region: 'himalayas'`, widen the `RoadGraphSpec.region` union type in `src/schemas/roadGraph.ts`.

### 3.3 Adding Missions (`src/schemas/data/missions.json`)
1. Append a `MissionSpec` (`schemaVersion: 1`) to `missions[]` in `src/schemas/data/missions.json`.
2. Reference valid `startNodeId`, `destinationNodeId`, and `stopNodeIds` from the active `RoadGraphSpec`.
3. Set `type` (`'cargo' | 'passenger' | 'free_roam'`), `requiredCategory` (`'truck' | 'bus' | null`), `cargoWeightKg`/`cargoFragility` or `passengerCount`, `parTimeS`, and `rewardCredits`.

### 3.4 Extending AI Behaviors (`src/ai/`)
- **Fleet Templates & Counts:** Edit `src/schemas/data/ai_config.json` (`maxActiveTrafficAgents`, `conflictDetectionDistanceM`, `platoonFollowDistanceM`, `fleetTemplates[]`).
- **Passing-Bay Rules:** Modify `evaluateSingleLaneConflict()` in `src/ai/PassingBayNegotiator.ts` (pure function—easy to unit-test).
- **Rockfall Detours & Dead-Ends:** Modify `RockfallReactionPlanner.planAgentReaction()` in `src/ai/RockfallReactionPlanner.ts` and add zones to `src/schemas/data/weather_presets.json`.
- **Radio Alerts:** Add cooldown-gated conditions in `ScriptedDispatcherSystem.evaluate()` (`src/ai/ScriptedDispatcherSystem.ts`).

---

## 4. Browser Rendering and Compatibility

The shipped client is browser-native. `BabylonEngineManager` currently selects WebGL2 by default; `?renderer=webgpu` is a diagnostic opt-in. Visible Chromium initialized WebGPU but the scene reported a fragment-stage input limit error and rendered black. Keep WebGL2 as the working path until the WebGPU scene is corrected and verified. Choose the backend before constructing the scene, preserve offline PWA loading, and report physical GPU and SwiftShader results separately. Keep data contracts in `src/schemas/` free of browser/engine imports.

## Driving overlay on draft #7

Road shows conditions, More opens settings and recovery, Systems exposes gauges and vehicle switches. Keep App's touch callback stable across telemetry updates because changing it releases held inputs. Production headed Chromium at 390×844 and 1280×720 passed Systems → 4L → Escape → More → Settings. The small viewport used a mouse pointer on the touch steering button and reached >0.25 rad then <0.03 rad after release. Physical touch and chassis trajectory still need verification. The Vite dev session intermittently detached the 4L control. Investigate remounts separately. Compare docs/gameplay/drive-hud-*.jpg with milestone-2b-cargo-road.jpg. Run the full browser suite after integrating the More menu steps.

## Havok steering regression for #1

Run npm run build, start npm run preview on 4173, then run node scripts/turn-audit.mjs. Headed Chromium uses W with 1.2 seconds of deterministic advancement followed by A or D with 0.75 seconds of advancement. Live frames may also occur between input events. On d259f3c both vehicles slid about 0.53–0.56 m sideways with only about 0.000022 rad of heading change. Passing unit mass moments to Havok with chassis-aligned axes produced about ±0.177 rad for cargo and ±0.129 rad for passenger. All four checks and 31 unit/integration tests passed locally. Recheck pitch, roll, braking, collisions and full routes because all rotational axes changed. Keep mass-scaled moments in the analytical integrator.

## Orbit controls

GameController.bindOrbitControls handles canvas drag and wheel zoom in Orbit. The terrain check samples the destination only. Intervening cliffs can still obstruct the camera. Compare docs/gameplay/orbit-start.jpg and orbit-drag.jpg from headed Chromium at 960×540. Mouse drag and scroll verified. Physical touchscreen verification remains open. Build, 31 unit/integration tests and both desktop visible Playwright cases passed locally (32.8 s for Playwright).

### Traffic verification for #1

GameController projects chassis +Z onto the sampled road tangent. TrafficAISystem follows a same-heading player on the same segment and checks the direction toward a shared node for cross-segment conflicts. Tests in tests/integration/livingWorld.test.ts isolate an AI follower and a shared turnout queue. Traffic normally spawns at least six vehicles. Preserve that fleet for live route checks. Inspect the west fork separately because junction fallback targets are not surveyed passing bays.

The 40 m bay-m2-b now provides 24 m of full-width shelf for two trucks and a car. The three-agent regression exercises waiting, clearance and resumed travel. The subsequent keyboard probe reached seg-main-03 at about 434 m along the segment before exceeding its lateral tracking limit. Check the switchback there independently of traffic.

### Crash continuity and detachable bumpers

Cargo loss or evacuation keeps the trip active. Reaching the destination after either event yields zero credits. Escape or View vehicle dismisses recovery. R reopens it. An immobilized vehicle still needs manual help. Full garage repair replaces broken bumpers. BreakawayParts flushes pending pieces after the Havok step, registers them with the floating origin and releases them on repair, vehicle swap or disposal. The save records missing parts, not the positions of loose debris.

Run node scripts/audio-audit.mjs to render the actual procedural sound graph in Chromium OfflineAudioContext. It compares RMS for a running engine, destroyed engine, empty tank and two impact impulses. It does not judge timbre or replace listening on device. GameController passes raw N s to triggerImpact. Brake and horn transitions are handled once in ProceduralAudioEngine.

### Launch and pause UI

MainMenu.tsx uses the same Babylon scene for the selected vehicle. GameController.updateCamera frames the parked rig during menus and restores the driver's camera on resume. OS reduced motion disables the menu pan and CSS entrance animation. With the production preview running on 4173, node scripts/menu-audit.mjs checks keyboard activation, panel dismissal, no scroll overflow and pause/resume at 1280×720, 390×844 and 844×390. These are Chromium viewports, not physical device certification. Check the view beside cliff walls and after crashes separately.

MountainWalker.ts builds village pedestrians with one material and eight independently articulated meshes per person. PedestrianAndWildlifeAI drives gait from distance and probes terrain at 0.12 m nearby or 0.6 m farther away. These remain stylized procedural models. Bus passenger models are separate. Ground probes limit steep steps without implementing navigation meshes or foot IK.

## Vehicle finish · PR #7

Compare docs/gameplay/launch-desktop.jpg with docs/gameplay/coachwork.jpg. Rounded panels retain original mounting dimensions. Vehicle PBR swatches now convert from sRGB once, including garage repaints. Inspect dark interior trim and glass in night driving before further material tuning.

## Garuda front assembly · #1

Compare docs/gameplay/front-before.jpg and front-after.jpg in Orbit at cargo spawn. The original grille and fixed trim share one mesh. The lenses remain separate for signals and headlights. Check the lamp carriers after impacts as the rigid trim does not follow local grille dents.
