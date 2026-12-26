# AGENTS.md — Studio Agent Rules & Engineering Charter

**Project:** DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR  
**Scope:** Engineering rules, architectural invariants, build/test commands, and module ownership boundaries for human engineers and coding agents operating in `~/teamwork_projects/deadly_roads`.

---

## 1. Core Architectural Invariants

1. **Floating Origin Integrity (`FloatingOriginManager`)**
   - All Babylon.js scene meshes, Havok static/dynamic `PhysicsBody` instances, cameras, AI vehicles, pedestrians, and wildlife operate in **local coordinates** within `rebaseThresholdM = 500` meters of `(0, 0, 0)` (see `src/world/FloatingOriginManager.ts`).
   - Canonical world positions (`Vec3`, `RoadGraphSpec`, `SaveGameV1`) use **world coordinates** (anchored around Baltal Depot `{ x: 0, y: 2840, z: 0 }`).
   - Never cache raw Babylon scene-space positions across frames as canonical world positions; always convert with `worldToLocal()` / `localToWorld()` from `src/schemas/world.ts` or `FloatingOriginManager`.
   - On `origin:rebase`, any shifted `PhysicsBody` MUST toggle `body.disablePreStep = false` and be restored to `disablePreStep = true` via `scene.onAfterPhysicsObservable` (`flushPendingPreStepResets()`) so Havok colliders never desync from visual meshes.

2. **Zero Guardrails & Authentic Cliff Exposure**
   - Extreme mountain routes (`himalayan_route.json`, `MountainHeightField.ts`, `TerrainChunkBuilder.ts`) MUST maintain **zero guardrails, zero artificial invisible safety walls, and zero auto-reset teleportation**.
   - Single-lane track widths are enforced in `validateRoadGraphSpec()` (`src/schemas/roadGraph.ts`): `widthMinM >= 4.2`, `widthMaxM <= 6.0` (widened 2026-12-19 per Aryan: single-lane but bus/truck side-pass possible), with widened passing bays (`bayWidthM` in `[6.8, 8.4]`).
   - Going off the cliff lip (`cliffSide`: `'left' | 'right' | 'both' | 'none'`) must trigger real gravity/slope physics and `RecoverySystem` immobilization (`overturned` or `off_road_cliff`), requiring explicit paid `winchToNearestRoad()` or `towToGarage()` recovery.

3. **Deterministic Physics Stepping (`FixedTimestepLoop`)**
   - Simulation steps at a fixed `FIXED_DT = 1 / 120` s (`120 Hz`), capped at `MAX_SUBSTEPS_PER_FRAME = 4` (`src/engine/FixedTimestepLoop.ts`).
   - Headless/E2E verification and `DeadlyRoadsDebugAPI.advanceSimulationForTest(seconds)` must step via `stepDeterministic()` so physics, fuel, brake heat, air pressure, and AI state transitions remain deterministic.
   - `HeavyVehiclePhysics` supports both Havok WASM v2 (`PhysicsBody` + raycast suspension) and an analytical fallback rigid-body integrator (`stepFallbackBody`) when `scene.getPhysicsEngine()` is absent (unit-test mode). Both paths must remain functional.

4. **Strict Coordinate Handedness**
   - `BabylonEngineManager` sets `scene.useRightHandedSystem = false` (Babylon left-handed coordinates: `+Y` up, `+Z` forward, `+X` right).
   - `RoadGraphSampler.computeRightFromTangent()` computes `right = normalize(WORLD_UP × tangent)` and `normal = normalize(tangent × right)` matching this left-handed basis.

5. **Data-Driven Portable Schemas**
   - All vehicles, road graphs, missions, AI fleets, weather presets, economy tuning, and save states live in `src/schemas/` and `src/schemas/data/*.json` with `schemaVersion: 1`.
   - Gameplay/simulation logic must never hardcode route coordinates or vehicle specs outside these schemas (so the schema layer remains portable to a future native UE5 C++ data pipeline).

6. **Original Assets & Zero Trademark Infringement**
   - Every vehicle, brand (`Himalaya Heavy Motors`, `Kailash Coachworks`), texture, mesh, audio synthesizer, and icon must be 100% original or procedurally generated. Do not import unlicensed third-party meshes, audio, or copyrighted/trademarked OEM vehicle names/logos.

7. **Strict No-Fake-Results Policy**
   - Never fabricate FPS numbers, memory metrics, test passes, or screenshot results.
   - Distinguish **headless Chromium SwiftShader** execution (`playwright.config.ts`) from **physical GPU** benchmarks.
   - Report exact commands run and exact observed pass/fail output; never claim a test suite passed unless executed after the final edit.

---

## 2. Build, Typecheck & Test Commands

Defined in `package.json`:

| Command | Action | Notes |
| --- | --- | --- |
| `npm run postinstall` | `node scripts/copy-havok-wasm.mjs` | Copies `HavokPhysics.wasm` into `public/wasm/HavokPhysics.wasm`. Also runs automatically during Vite `buildStart` and `configureServer`. |
| `npm run dev` | `vite` | Starts local dev server with PWA + Havok WASM plugin. |
| `npm run typecheck` | `tsc --noEmit` | Strict TypeScript check across `src` and `tests` (`strict: true`, `noUnusedLocals`, `noUnusedParameters`). |
| `npm run build` | `tsc --noEmit && vite build` | Typechecks and builds ES2022 production bundle + Workbox PWA manifest. |
| `npm run preview` | `vite preview --port 4173 --host 127.0.0.1` | Serves built `dist/` on `127.0.0.1:4173` (used by Playwright `webServer`). |
| `npm run test:unit` | `vitest run tests/unit tests/integration` | Runs Vitest (`jsdom` environment, `vitest.config.ts`). |
| `npm run test:e2e` | `playwright test` | Runs Playwright against `desktop-chromium` (1280×720) and `mobile-chromium` (Pixel 7, 390×844) using SwiftShader WebGL flags (`playwright.config.ts`). |
| `npm test` | `npm run typecheck && npm run test:unit && npm run build && npm run test:e2e` | Full CI gate. |


---

## 3. Module Ownership Map

| Directory | Responsibility | Key Files / Exports |
| --- | --- | --- |
| `src/schemas/` | Pure TypeScript contracts, validators, vector math, & canonical JSON data | `world.ts`, `roadGraph.ts`, `vehicle.ts`, `mission.ts`, `ai.ts`, `weather.ts`, `economy.ts`, `save.ts`, `telemetry.ts`, `data/*.json` |
| `src/engine/` | Renderer lifecycle, 120 Hz loop, event bus, input, graphics tiers, telemetry | `BabylonEngineManager`, `FixedTimestepLoop`, `EventBus`, `InputManager`, `GraphicsPresetManager`, `PerformanceGovernor` |
| `src/world/` | Spline road graph, continuous heightfield, chunk streaming, floating origin, PBR & sky | `RoadGraphSampler`, `MountainHeightField`, `TerrainChunkBuilder`, `ChunkStreamer`, `FloatingOriginManager`, `ProceduralPBRMaterials`, `SkyAndDayNightSystem` |
| `src/upgrades/` | Garage parts: catalogue, fitment rules, resolved vehicle, transactions | `resolveVehicle`, `UpgradeWorkshop` |
| `src/climate/`, `src/world/validation/` | Regional seasons and ground state; automatic map checks. Not connected to the game | `ClimateDriver`, `scripts/check-maps.mjs` |
| `src/physics/` | 4/6-point suspension vehicle dynamics, component damage, immobilization/recovery | `HeavyVehiclePhysics`, `ComponentDamageSystem`, `RecoverySystem` |
| `src/vehicles/` | Procedural truck/bus meshes, animations, RTT mirrors, vertex deformation & cracked glass | `OriginalTruckBuilder`, `OriginalBusBuilder`, `VehicleBuilderShared`, `VehicleAnimationController`, `VehicleDeformationSystem`, `VehicleMeshTypes` |
| `src/ai/` | Living-world traffic fleet, single-lane passing bay negotiation, rockfall rerouting, villagers, wildlife, co-driver/dispatcher | `LivingWorldEngine`, `TrafficAISystem`, `PassingBayNegotiator`, `RockfallReactionPlanner`, `PedestrianAndWildlifeAI`, `ScriptedDispatcherSystem`, `AIMeshFactory` |
| `src/audio/` | Procedural Web Audio synthesis (diesel, turbo, retarder, air brakes, horn, weather, surface) | `ProceduralAudioEngine` |
| `src/pwa/`, `src/platform/` | Service worker updates, on-demand asset caches, capability detection | `registerServiceWorker.ts`, `swAssets.js`, `capabilities.ts` |
| `src/storage/` | Client-side IndexedDB persistence with `localStorage` fallback & migration | `IndexedDbStore`, `SaveManager` |
| `scripts/` | Build support utilities | `copy-havok-wasm.mjs` |
| `public/` | Static PWA icons and Havok WASM binary | `icons/icon-{192,512}.{svg,png}`, `wasm/HavokPhysics.wasm` |

## Permanent development workflow

All Codex, Antigravity, Teamwork, Swarm and Boost contributors must use the existing AryanChauhanDev/deadly-roads-simulator repository (renamed from AryanChauhan4547 on 2026-12-19). Preserve history, authors and authorized assets. Verify gh authentication, ownership, visibility, origin, branch and GitHub-associated author email. Request authentication if absent. Never create a duplicate or push to an unintended account.

Inspect status, worktrees, workers and uncommitted edits before touching files. Isolate each parallel task in a separate branch and Git worktree. Coordinate module ownership. Never overwrite other work, force push, rewrite shared history or fabricate commits, attribution, dates, evidence or performance. Keep main protected by review. Never merge the repair milestone before independent verification and user review.

After every meaningful change inspect the complete diff and untracked files, run relevant checks, fix errors, update docs, stage only permitted paths and review the staged patch. Use conventional feat, fix, perf, refactor, test, docs, assets, ci, build or style commits. Push the feature branch and compare the remote SHA to HEAD. Record failures and blockers. Track genuine milestones with issues, reviewed PRs, changelog entries, actual gameplay evidence, CI and approved versioned releases. Record real co-authors only.

Exclude secrets, personal information, dependencies, build output, private saves and unauthorized assets. Document provenance. Configure Git LFS before adding large licensed binary assets. Preserve all existing design and roadmap requirements. Verify keyboard play and rendered movement in a visible browser. Never weaken checks or extend timeouts to hide defects.

## Handoff docs

Milestone state, test results and performance records: `docs/AI_HANDOFF.md`, `docs/DEVELOPMENT_STATUS.md`, `docs/TEST_RESULTS.md`, `docs/PERFORMANCE_REPORT.md`. Update them after every validated milestone; root docs remain canonical for architecture/roadmap/known issues.

---

## Model routing (added 2026-12-25 at Aryan's request)
- The owner cancelled delegation on 2026-12-26 (see `CLAUDE.md`): the main session does all the work itself.
  No sub-agents, workflows or extra sessions, whatever earlier rules or Section 70 allowed.
- Record which agents ran, and why, in `docs/AI_HANDOFF.md`. Never report agents or token use that did not happen.

Generated test reports, local paths and credentials are blocked by `scripts/check-leaks.mjs`.
Enable the pre-commit hook once per clone: `git config core.hooksPath .githooks`.
