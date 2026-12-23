# ROADMAP.md — 7-Phase Studio Production Roadmap

Issue #1 route gate. Passing-bay reverse commitment and both directions of main junction sampling have regression coverage. Full loaded truck and passenger keyboard runs remain open.

**DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR** follows a browser-native 7-phase roadmap, moving from a deterministic Babylon.js WebGPU/WebGL2 Himalayan vertical slice to a scalable desktop and mobile web release.

---

## Phase 1 — Core Foundation, Schemas & World Architecture *(Completed in Core Engine Snapshot)*
- **Goal:** Establish portable data contracts, 120 Hz fixed-timestep engine loop, WebGPU/WebGL2 initialization, floating origin, spline road graph, and chunked terrain streaming.
- **Key Deliverables:**
  - `src/schemas/` TypeScript contracts & JSON catalogs (`schemaVersion: 1`).
  - `BabylonEngineManager`, `FixedTimestepLoop`, `GraphicsPresetManager`, `PerformanceGovernor`, `EventBus`, `InputManager`.
  - `RoadGraphSampler`, `MountainHeightField`, `TerrainChunkBuilder`, `ChunkStreamer`, `FloatingOriginManager`.
  - `ProceduralPBRMaterials` and `SkyAndDayNightSystem`.

## Phase 2 — Milestone 1: Himalayan Vertical Slice *(In Progress — Playable build under review)*
- **Goal:** Complete an end-to-end playable, offline-capable PWA vertical slice on the 5.1 km Baltal–Zoji Ridge corridor with original vehicles, living-world AI, procedural audio, save persistence, and automated verification.
- **Completed Subsystems on Disk:**
  - `HeavyVehiclePhysics`, `ComponentDamageSystem`, `RecoverySystem`.
  - `OriginalTruckBuilder` (`garuda-k650`), `OriginalBusBuilder` (`himachal-sherpa-420`), `VehicleAnimationController`, `VehicleDeformationSystem`.
  - `LivingWorldEngine` (`TrafficAISystem`, `PassingBayNegotiator`, `RockfallReactionPlanner`, `PedestrianAndWildlifeAI`, `ScriptedDispatcherSystem`).
  - `ProceduralAudioEngine`, `IndexedDbStore`, `SaveManager`, `vite-plugin-pwa` + `HavokPhysics.wasm` build pipeline.
- **Remaining Milestone 1 Work:**
  - Continue full-route keyboard certification for truck and bus, with saved/load and recovery regressions.
  - Capture physical-browser GPU performance baselines alongside separate SwiftShader smoke-test results.
  - Replace procedural hero-vehicle blockouts only when original or licensed models, provenance and import budgets are available.

## Phase 2B — Core Driving and Visual Certification *(Active)*
- **Goal:** Improve one heavy truck's control feel and cockpit presentation while retaining the current browser runtime and working systems.
- **Work sequence:**
  - Correct driven-axle behavior, add per-wheel steering/traction diagnostics, and certify steering, braking, reverse, load, road grip, suspension and cliff falls with repeatable tests.
  - Keep WebGPU as the target renderer, but currently default to verified WebGL2 because visible Chromium reports a WebGPU fragment-input pipeline limit and a black scene. Re-enable it by default only after cross-browser visual validation. Measure frame-time distributions on physical GPUs.
  - Reframe cab/chase views and improve material/light quality incrementally; do not label procedural blockout vehicles photorealistic.
  - Create a 500 m visual-polish section inside the existing route only after complete-route road and collision checks remain green.
  - Defer new missions, regions, vehicles and advanced disasters until baseline truck driving is verified.

## Phase 3 — Simulation & Mechanical Expansion
- **Goal:** Deepen heavy-vehicle mechanical realism and failure modes without breaking 60 FPS desktop / 30–60 FPS mobile budgets.
- **Planned Scope:**
  - Articulated trailer & semi-trailer coupling (`5th wheel` physics constraint, trailer sway, jackknife recovery).
  - Tire blowout physics, mud bogging sinkage/rutting, and manual winch anchor attachment to trees/rock bolts.
  - Difficulty tiers (*Expedition*, *Veteran*, *Hardcore Ironman*) with manual clutch/splitter shifting and strict fuel/tire wear curves.
  - Dynamic passenger comfort/panic modeling tied to jerk ($da/dt$), lateral $g$, and cliff-edge proximity.

## Phase 4 — Global World Expansion (20,000+ km Target)
- **Goal:** Scale the `RoadGraphSpec` and procedural biome pipeline beyond the initial Zoji corridor to iconic Indian and international mountain regions.
- **Planned Scope:**
  - **India Expansion:** Khardung La, Zoji La full pass, Spiti–Kinnaur cliff tunnels, Kishtwar–Killar cliff shelf, Arunachal Sela Pass.
  - **International Expansion:** Yungas "Death Road" (Bolivia), Stelvio & Trollstigen (Europe), Karakoram Highway, Dalton/Rocky Mountain ice & logging passes.
  - Regional biome packs (alpine snow/ice, tropical monsoon mudslides, high-desert shale), dynamic seasonal weather, bridge weight limits, and persistent road-crew rockfall excavation.
  - Company Management career mode (fleet purchasing, depot expansion, driver hiring, contract bidding).

## Phase 5 — Multiplayer Convoys & Live World Sync
- **Goal:** Enable cooperative mountain hauling and asynchronous competitive challenges.
- **Planned Scope:**
  - Authoritative relay/session server for 2–8 player mountain convoys with synchronized traffic, weather, and rockfalls.
  - Live passing-bay negotiation between human drivers, CB radio / quick-ping callouts, and cooperative winch rescues.
  - Asynchronous ghost/leaderboard time & cargo-integrity challenges per corridor.

## Phase 6 — Browser Platform Certification (Desktop / Mobile)
- **Goal:** Ship the same browser-native game across supported desktop and mobile browsers without requiring a native executable or cloud GPU stream.
- **Planned Scope:**
  - Certify renderer selection and recovery across WebGPU-capable browsers and WebGL2 fallback browsers.
  - Validate responsive resolution scaling, touch/gamepad/keyboard controls, memory use, IndexedDB persistence and offline PWA startup on target devices.
  - Set per-device quality budgets from recorded frame-time and memory measurements; document unsupported device/browser combinations.
  - Keep route, mission and vehicle schemas portable for future browser clients.

## Phase 7 — Production Launch, Live Ops & Post-Launch Expeditions
- **Goal:** Full commercial release, telemetry-driven balance tuning, and ongoing regional expedition packs.
- **Planned Scope:**
  - Certification, platform achievements, cloud saves, steering-wheel & force-feedback SDK support.
  - Post-launch regional expedition DLC packs and community route-creator tools built atop `RoadGraphSpec`.

## Mountain expansion sequence

The [master design](GAME_DESIGN_DOCUMENT.md#mountain-expansion-acceptance-criteria) defines the scope of every step. These gates supplement the original phases.

1. Certify normal-input driving, suspension, wheel rotation, braking, reversing, cliff falls, camera clearance and all 5 km of road contact for both vehicles. Preserve the 120 Hz solver and WebGL2 fallback.
2. Validate mountainous terrain, water, surface detail, climate, high passes, lighting, vehicles and audio on physical desktops.
3. Verify every ticket, seat, bag, passenger reaction, stop, evacuation and transfer. Add individual animated movement and dialogue.
4. Exercise all ten closure causes with AI queues and physical detours. Validate each of the eight machinery classes and workers through clearance, reconstruction, inspection, withdrawal and restored traffic.
5. Integrate emergency fleets, physical recovery, damage, insurance and supply demand with inhabited settlements. Test long-running independent simulation across save boundaries.
6. Profile asynchronous streaming, instancing, animation and simulation LOD. Record hardware, frame-time distribution, memory, and mobile settings. Obtain independent verification and user review before merging or publishing a release.

## Deferred mountain-world requirements

After core driving certification, preserve the broader design scope for geographically believable Himalayan high passes, passenger seat/destination/ticket/luggage flows, persistent landslide/rockfall/avalanche/flood/erosion/bridge/accident closures, physical maintenance and reconstruction, emergency dispatch/recovery, inhabited villages and a world that continues between player trips. These systems must use persistent state and actual road connectivity; they do not justify teleporting traffic or instantly removing debris. Implement them in the order above, with tests and browser performance evidence at each stage.
