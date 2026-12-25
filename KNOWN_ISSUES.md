# KNOWN_ISSUES.md — Technical Limitations & Open Gaps

This log documents verified architectural gaps, browser/headless constraints, and intentional Milestone 1 simplifications.

---

**2026-12-25:** open defects are now tracked in `docs/BUG_TRACKER.md`, and per-feature status in
`docs/FEATURE_TRACEABILITY_MATRIX.md`. Main gaps: paid recovery repositions the vehicle, yaw is
kinematic, the touch HUD has no engine or tyre reading, and end-to-end tests were not run.
The immobilised dialog has been on again since v0.9.12, so the 2026-12-18 note below is historical.

## 1. Repair branch review gates

- Full 5 km keyboard journeys, every wheel animation, high pass geography, vegetation density, cockpit quality, WebGPU and physical 60 FPS remain unverified. Roadside scenery and passenger bodies are visibly simple. Models use estimated forces and approximate tire slip.
- Storm rockfalls use two configured zones. The mobile crane moves individual Havok bodies with kinematic targets. There is no rigging simulation, road reconstruction, traffic-aware work convoy or complete machinery roster. AI traffic follows splines and cannot yet tumble like the player. M4a fixed same-direction following/cross-junction negotiation/deadlock recovery; far/stuck agents recycle out of sight (not full density simulation), AI meshes are procedural templates, not GLB fleet models.
- Riders occupy seats at timed intervals. No walking, detailed luggage meshes, individual injury model, conversation or medical transport network. Relief vehicles have no traffic collision logic. Paid winch and tow reposition the vehicle. Physical cable recovery and insurance remain open.
- Software-rendered browser tests have exceeded 150 seconds during recovery and persistence. The same visible Chromium tests passed. No release approval.

## 2. Browser & Headless SwiftShader vs. Physical GPU Differences

1. **WebGPU Availability in Headless CI**
   - `playwright.config.ts` launches Chromium with `--use-gl=angle --use-angle=swiftshader --enable-webgl --enable-unsafe-swiftshader`.
   - Under SwiftShader, `WebGPUEngine.IsSupportedAsync` typically resolves `false` or falls back to WebGL2 (`BabylonEngineManager.ts`), meaning WebGPU-specific shader paths and GPU timing cannot be verified in headless SwiftShader CI and must be tested on physical WebGPU hardware (Chrome/Edge on macOS Metal / Windows D3D12 / Android Vulkan).
2. **SwiftShader Software Rasterization Frame Times**
   - SwiftShader executes fragment shaders, `CascadedShadowGenerator` passes, `DefaultRenderingPipeline` (FXAA/Bloom/ACES), and RTT mirror passes on CPU threads, yielding substantially lower FPS than hardware GPUs. Headless FPS is **only** valid as a regression smoke check, never as a user-facing performance benchmark.
3. **Mobile Safari / iOS Web Audio & Tilt Permissions**
   - `InputManager.enableTiltSteering()` requires an explicit user-gesture call to `DeviceOrientationEvent.requestPermission()` on iOS Safari.
   - `ProceduralAudioEngine.unlock()` requires `pointerdown`/`keydown`/`touchstart` gesture unlocking; automated headless tests without a user gesture will leave `AudioContext` suspended.
4. **`performance.memory` Availability**
   - `PerformanceGovernor.getTelemetry().jsHeapUsedMb` relies on Chromium's non-standard `performance.memory` API and returns `null` on Firefox, Safari, and strict cross-origin isolated contexts without COOP/COEP headers.

---

## 3. Procedural Geometry vs. Future AAA Assets

1. **Primitive-Composed Vehicles & Props**
   - `OriginalTruckBuilder`, `OriginalBusBuilder`, `AIMeshFactory`, and `TerrainChunkBuilder` construct all vehicles, drivers, pedestrians, wildlife, pines, shrubs, and boulders from Babylon primitive builders (`CreateBox`, `CreateCylinder`, `CreateSphere`, `CreateIcoSphere`, `CreatePolyhedron`) and `512×512` `DynamicTexture` noise.
   - These are intentionally lightweight, zero-license placeholders designed to be swapped cleanly for authored/photogrammetry `.glb` meshes and high-res PBR texture sets in Phase 6 (UE5 / AAA production).
2. **Dynamic Terrain Collider Cost on Low-End Mobile**
   - Each active chunk has a 48 × 48 base grid refined around the shelf. The physics radius defaults to 480 m plus chunk coverage. A single mesh bake can still stall the main thread.

---

## 4. Deferred Systems

- **Multiplayer Convoys & Authoritative Physics Sync:** Deferred to Phase 5; current simulation is strictly single-player local-authoritative.
- **Native UE5 C++ / Chaos Vehicles / MetaSounds / World Partition:** Deferred to Phase 6; current codebase targets WebGPU/WebGL2 + Havok WASM.
- **Articulated Semi-Trailers & Multi-Corridor Streaming (>5.1 km):** Deferred to Phases 3–4; `validateVehicleSpec()` currently enforces `axles.length` of `2` or `3` per single chassis, and `RoadGraphSampler` loads the single `himalayan_route.json` graph.

## Deferred to end (Aryan, 2026-12-18)
- VEHICLE IMMOBILIZED / ENGINE DESTROYED winch/tow recovery dialog removed
  for now ("abhi kaam ka nahi hai, end me dalenge"). Gated by
  `RECOVERY_DIALOG_ENABLED=false` in `src/game/featureFlags.ts`; damage and
  recovery systems remain in code, immobilization no longer traps player.
  Re-enable at the end by flipping the flag and re-testing the modal flow.
- (Likely cause found 2026-12-25: wrong inertia unit, DR-138.) Havok body angular velocity did not respond to yaw torque (~91 kNm ->
  ~0.0001 rad/s, heading frozen); worked around with a deterministic
  bicycle-model yaw drive in HeavyVehiclePhysics (M4b). Engine-level cause
  not isolated.

## Milestone 5 (2026-12-18)
AI cap 5 + side-pass-first negotiation; outer-damage-only (internal damage off, no speed effect); fleet GLBs regenerated Blender-grade parametric (not Blender-made, Blender unavailable); visual sky/foliage/terrain contrast pass; browser frame generation (async timewarp reprojection, Settings Off/Auto/On default Auto, honest rendered-vs-presented telemetry, not DLSS). Typecheck clean, 97/97 tests, fleet 150/150, build pass. Mac GPU FPS/frame-gen engagement unverified. Report: docs/graphics-overhaul/MILESTONE5_REPORT.md

M6: cliff texture cobbled up close, shrubs simple, valley dark, menu backdrop dark, Mac GPU unverified. See docs/graphics-overhaul/MILESTONE6_REPORT.md.

## M7 defect fixes (2026-12-18)
See docs/graphics-overhaul/MILESTONE7_REPORT.md.
