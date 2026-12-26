# AI Handoff — DEADLY ROADS

Read first: `../AGENTS.md` (invariants, ownership, no-fake-results), then
`DEVELOPMENT_STATUS.md`, `TEST_RESULTS.md`, `PERFORMANCE_REPORT.md`.
Canonical long-form docs live at repo root (`../ARCHITECTURE.md`,
`../ROADMAP.md`, `../KNOWN_ISSUES.md`, `../FEATURE_STATUS.md`,
`../PERFORMANCE_BENCHMARKS.md`) — this folder records milestone state and
links there instead of duplicating them.

## Latest session: 2026-12-26, `feat/region-decision-and-vehicle-condition`
- Physics stage (Stage A): DR-145, DR-147 to DR-154 and DR-159 to DR-163 fixed. DR-146 has a likely explanation, not proof. The environment stage waits for the owner, who wants to pick the model first.
- A passing bay widens the road towards the wall only. Never use `widthM / 2` as the edge: use `roadEdgeM(sample, side)` (`PassingBayNegotiator.ts`).
- `findClosestSample(pos, hint)` keeps the hinted road until its end, then looks at every road. A wrong road here reads as "over the cliff" and cuts the engine.
- `vehicle:collision` carries two numbers: `deltaVMs` (speed lost: shake, sound, cargo) and `crashMs` (energy absorbed per kg of empty vehicle: damage, dents). Do not feed raw impulses to either.
- Fleet models dent through `PanelDents.ts`; the two hand-made vehicles use `deformPart`. A part with `modelBodyRoot` must never go through the second path: empty points give infinite bounds, which hung the garage.
- Route drives: `node scripts/route-drives.mjs` (needs the dev server; `--live` runs the game's own loop). One result file per run under the hash of the code; finished runs are skipped, runs of other code never mixed. Do not touch `src/` while it runs. The driver acts inside the game's fixed step (DR-146).
- `seg-main-03` hairpin rebuilt (`geometryVersion` 3); DR-143 and DR-144 fixed. Next: the environment stages P2A-06 to P2A-10, after telling the owner.
- Traffic contact uses body boxes in world space (`src/ai/boxOverlap.ts`). Distance along the road is wrong on hairpins.
- `trafficThroughRoute` replays the whole route with the real traffic code in seconds; run it after any change in `src/ai`.
- Model routing: main session only, no sub-agents.

## Earlier: 2026-12-25, same branch
- Phase 2 started: `himalayan-pass` forks rebuilt (`geometryVersion` 2), DR-138 to DR-141 fixed.
- Changing a route's shape: bump `geometryVersion`; `poseNeedsReseat` puts older saves back on the road.
- Babylon `setMassProperties` takes inertia per unit mass. After moving a node by hand, call `setPhysicsBodyTransformation` at once, not on the next step.
- No sub-agents were used for this work.
- Phase 1 correction pass (mobile HUD, garage, settings, exit and recovery flow, cliff warning, dependency overrides). Phase 1 is NOT accepted; open items in `IMPLEMENTATION_CHECKLIST.md`.
- Model routing: main session did the work; two read-only web-fetch agents (Haiku) read SnowRunner reference pages.
- Later the same day: fleet models rebuilt (DR-017) and frame pacing fixed (DR-018). 1,827 tests pass, build passes. Open: DR-111 to DR-113, and a clean GPU run of the final governor (plugged in, pane visible, nobody driving).
- The tractor trailer is a visual towed axle (`follow()` in `TractorTrailerBuilder.ts`): no mass, forces or collision, and it snaps straight on a floating-origin shift. Coupled trailer physics is open.
- Model viewer: `/tools/fleet/viewer.html?ids=truck-20,bus-01` on the dev server. Render profiler: `tools/fleet/perfProbe.js`.
- The models are generated, not hand-authored. They are not AAA art; that needs an artist or licensed assets (owner decision).
- Model routing used: main session did the work; one read-only performance investigation (Opus) and one independent QA review (Sonnet).
- Cut from `muse/graphics-ui-overhaul` at `1b8bf69` (v0.9.39). Version number not changed.
- Done: region travel decision, save recovery, tyre and coolant models, Realistic setting, parking brake, winch force. Fifteen defects fixed.
- Read `ENGINEERING_AUDIT.md` (risks, engine decision, next milestones), `BUG_TRACKER.md` and `FEATURE_TRACEABILITY_MATRIX.md`.
- Checks: typecheck clean, 1,407/1,407 tests, build passes. End-to-end tests not run.
- Owner decision pending: should Realistic be the default?
- To reproduce the summit dialog, start Free Roam and run in the console: `__DEADLY_ROADS_DEBUG__.placeVehicleForTest('seg-main-05', 0.97)`, then drive forward.

## Current branch state
- Graphics/UI: `muse/graphics-ui-overhaul` — Milestone 1 (rendering/UI) and
  Milestone 2 (graphical fidelity: detailed procedural truck/bus, hero-route
  environment, 9-set PBR + terrain splat shader, SSAO/SSR, cinematic cameras,
  world shadow registry, draw calls 1,614→1,224) implemented, validated,
  screenshot-QA iterated; see `graphics-overhaul/MILESTONE2_REPORT.md` and
  `m2-*.png` screenshots. GLB assets NOT yet delivered (procedural only;
  export path documented in MILESTONE2_REPORT).
- Vehicle physics: separate worktree/branch `muse/vehicle-physics` (Codex).
  Do not overwrite `src/physics/*` from the graphics branch.
- Never merge to main without Aryan's approval. Push only the assigned
  feature branch after validation; compare remote SHA to HEAD.

## Next task (priority order)
1. Physical-GPU visual QA on Aryan's Mac (instructions in
   MILESTONE2_REPORT): High/Ultra FPS chase+cab, SSAO/mirror cost, menu
   backdrop darkness check, 1080p screenshots.
2. Authored original GLB truck/bus via @babylonjs/serializers export of the
   procedural bundles, then runtime GLB loading; vegetation fidelity pass
   (tufts/pines still low-poly up close), mud deformation/tyre tracks.
3. UI: loading screen, world map/navigation, pause polish, controller focus
   navigation, UI audio. Every button must work; document unavailable systems.
4. Run full Playwright e2e where Chromium download succeeds; record results
   in `TEST_RESULTS.md`.

## Run commands
```bash
npm ci && npm run build && npm run preview  # http://127.0.0.1:4173
npm run dev                                  # development server
npm run typecheck && npm run test:unit
```

## Progress accounting
Overall: 62/102 checklist requirements Implemented/Tested/Verified
(36 Implemented, 23 Tested, 3 Verified), 28 In Progress, 12 Not Started
(`ROADMAP.md`). Current milestone scope (M2 graphical fidelity)
is implemented and validated except e2e + physical-GPU checks.

## Milestone 3 (2026-12-18) — fleet, AAA UI/environment/components, 201 registry
- 150 GLB fleet (50/50/50) parametric Python-generated (`tools/fleet/generate_fleet.py`),
  Blender rebuild scripts in `tools/blender/` (Blender not installed here; not hand-authored).
  Catalog `src/fleet/catalog.ts`; validation `scripts/validate-fleet.mjs` 150/150.
- Garage showroom + GLB loader/bundle in `src/fleet/`, UI in `src/ui/` (Minimap, PhotoMode,
  progression). Physics interfaces preserved; `src/physics/*` untouched.
- Environment: TyreTrackSystem, DustAndSpraySystem, AmbientLifeSystem wired in GameController.
- Docs: `docs/AAA_COMPONENT_MATRIX.md`, `docs/OPEN_SOURCE_REFERENCES.md` (201 entries:
  USED 50 / REFERENCE 69 / ROADMAP 20 / REJECTED 62), `docs/graphics-overhaul/MILESTONE3_REPORT.md`,
  `docs/graphics-overhaul/FLEET_GENERATION.md`. ROADMAP overall 77/110.
- Known: cab view hides GLB body (solid shell); meshopt compression deferred (decoder);
  E2E not run M3; physical-GPU FPS unverified (Mac test pending).
- Next: Mac GPU test feedback; meshopt/Draco GLB compression; mud deformation; replay/fatigue.

## Milestone 4a — AI traffic fix (2026-12-18)
Root cause: GameController omitted player direction/lateral, so AI treated
player as always oncoming. Now passes direction/lateral/signed speed/true bay
yield. Added same-direction IDM-lite following, cross-junction oncoming/lead
checks, curve/gradient caps, keep-left, deadlock/stuck recovery + far-agent
recycling, pedestrian/wildlife slowdown, tractor/tipper/coach AI templates.
72/72 unit tests, typecheck+build PASS, browser negotiation evidence
(SwiftShader). Details: graphics-overhaul/MILESTONE4_TRAFFIC_REPORT.md.
Next: Mac physical-GPU + traffic behaviour test by Aryan.

## M4b (2026-12-18)
Steering fixed via bicycle-model yaw drive in HeavyVehiclePhysics (Havok torque did not rotate body; heading was frozen). 60 FPS render lock default (Settings 30 FPS option kept; no speed cap). Recovery dialog gated off (RECOVERY_DIALOG_ENABLED=false, deferred to end per Aryan). Report: docs/graphics-overhaul/MILESTONE4_PHYSICS_FPS_REPORT.md. Next: Aryan Mac playtest for steering feel + real FPS.

## Milestone 5 (2026-12-18)
AI cap 5 + side-pass-first negotiation; outer-damage-only (internal damage off, no speed effect); fleet GLBs regenerated Blender-grade parametric (not Blender-made, Blender unavailable); visual sky/foliage/terrain contrast pass; browser frame generation (async timewarp reprojection, Settings Off/Auto/On default Auto, honest rendered-vs-presented telemetry, not DLSS). Typecheck clean, 97/97 tests, fleet 150/150, build pass. Mac GPU FPS/frame-gen engagement unverified. Report: docs/graphics-overhaul/MILESTONE5_REPORT.md

M6 (2026-12-18): graphics/environment only — lighting/sky/fog, terrain splat slope fix + road shoulder apron, layered pines/props/delineators, Low/Medium preset lift. Report docs/graphics-overhaul/MILESTONE6_REPORT.md. Typecheck clean, 97/97 tests, build pass, SwiftShader draws 1094/verts 249017 (not GPU FPS), cab/mobile shots timed out headless, E2E not run, Mac GPU unverified.

## M7 defect fixes (2026-12-18)
See docs/graphics-overhaul/MILESTONE7_REPORT.md. Typecheck clean, 97/97 tests, build pass, browser QA zero errors, FPS badge real changing number. SwiftShader ≠ Mac GPU.

## Mobile fix round 2 — v0.9.3 (2026-12-19)
Aryan iPhone retest failed round 1. Root causes: touch input zeroed every React render (inline callback + effect cleanup) killing held GAS; physics substep cap 4 dilated sim below 30 FPS; SW never reloaded page on update (stale build) + absolute manifest paths broken under Pages subpath; ~780 draw calls (truck 199/AI 156/wild 60). Fixes: stable touch callback, substep cap 12, manual SW registration with reload-once + 60 s update poll, relative manifest, v0.9.3 marker, phone-tier budgets (vista 540 m, AI 3, shadow cap 20, interior/detail/distance culling). Draws 778→353 landscape QA (SwiftShader, not iPhone GPU), GAS 0.2→10.3 km/h + 37 m in 6 s sim, 440/440 tests, E2E not run. Details: graphics-overhaul/MOBILE_FIX.md round 2. Next: Aryan iPhone retest (refresh once, check v0.9.3 marker, HUD FPS).

## Milestone 9 — V2.2 Cross-Platform Input & AAA UI Overhaul — v0.9.5 (2026-12-20)
Repo renamed to `AryanChauhanDev/deadly-roads-simulator` (branch `muse/graphics-ui-overhaul`, code SHA `04d145e`, `src/physics/*` & `main` untouched).
Live GitHub Pages: `https://aryanchauhandev.github.io/deadly-roads-simulator/` (`gh-pages` SHA `363e0da`, verified `2026-12-20T07:56:09Z` via HTTP 200 on `/`, `/wasm/HavokPhysics.wasm`, `/manifest.webmanifest`, `/sw.js`, main JS bundle + Playwright Chromium `[data-testid="app-version"] === "v0.9.5"`, 0 console/page/network errors).
Shipped: authoritative `InputActionRegistry` (24 actions, capability gating across 152 vehicles, live keyboard remapper w/ conflict swap, per-action unbind, locked `F9`/`Escape` protection, live `photo_mode`/`toggle_hud` & HUD tooltip sync), `InputManager` hardening (context isolation, editable-target + OS modifier chord + `Shift+H` guards, `blur`/`visibilitychange` wipe, brake priority, multi-slot gamepad disconnect cleanup + menu-context Start/B/D-pad/A navigation), neutral-start rotating circular SVG touch wheel w/ `±180°` unwrap & hub-crossing guard + PointerEvent/TouchEvent double-fire suppression + multi-touch `onPointerDown` tap buttons + top-right `CAM`/`MENU` + 2-row `VEH` drawer + landscape & portrait left-handed mirror + `>= 44×44px` targets (**0 bounding-box overlaps** verified across `844×390` & `390×844`, 1-line `CLIFF EDGE` & untruncated `ROUTE` even under dual `pres · ren` FPS), §25.2 design system + custom SVG icon library (zero emoji) + root `--dr-ui-scale` (`100/125/150%`) + `useModalFocusTrap`, split-rail open 3D Garage Showroom (`44.5%` / `570px` open center, non-clipped `TRACTORS 50`), first-paint lit 3D Main Menu (above-the-fold CTAs on desktop & mobile landscape, explicit `READY` contract badges preserving `S`/`A`/`B`/`C` ratings once completed, hidden desktop keyboard hints on coarse/mobile footer, zero raw `node-*` IDs), non-clipped Minimap node labels, single-row desktop quick bar (`17.1%` 720p HUD footprint, `< 18.0%` target), narrow desktop HUD resilience (`820×680`), pre-render `perfGovernor.recordFrame()` eliminating dynamic-resolution blank-frame flickers, safe SW checkpoint reload deferral (`hadControllerAtLoad && canReloadNow()`), and 60 Hz `visualTick` offload + memoized HUD/Minimap.
Verified: `typecheck` PASS, **28 files / 1,088/1,088 unit & integration tests PASS**, `build` PASS (183 precache entries), `validate-fleet.mjs` 150/150 PASS, `v22-visual-qa.mjs` 0 console/page errors & 0 overlaps across 15 inspected screenshots, `expedition-boot.spec.ts` 2/2 PASS (`1.2m`); `deadly-roads.spec.ts` 0/2 (Test 1 timed out at 150s on Ultra SwiftShader; Test 2 expects legacy pre-M3 `garage-select-himachal-sherpa-420` & disabled `recovery-modal`). §25.12 Rubric: **80 / 100 verified headless** (20 pts withheld pending hardware tests & remaining polish/roadmap scope).
Docs: `docs/UI_ART_DIRECTION.md`, `UI_SCREEN_REGISTRY.md`, `UI_LAYOUT_SPEC.md`, `UI_COMPONENT_STATE_MATRIX.md`, `UI_VERIFICATION.md`, `docs/graphics-overhaul/M9_V22_UI_INPUT_REPORT.md`.
Next: Physical Mac + iPhone 17 + Bluetooth gamepad owner playtest on live `https://aryanchauhandev.github.io/deadly-roads-simulator/` (`v0.9.5`) for real GPU FPS & touch comfort; update legacy M1 E2E selectors in `deadly-roads.spec.ts` only with owner approval.

## Milestones 10–14 — World Realism, AI Cliff-Tumble/GLB, Full UI Suite & E2E Green — v0.9.6 (2026-12-20)
Branch `muse/graphics-ui-overhaul` (`src/physics/*` & `main` code untouched; live GitHub Pages published on `gh-pages`).
Shipped:
- **M11 World Realism (`src/world/`):** Camera-anchored `SnowfallSystem` (preset-scaled primary flakes + blowing spindrift, eye-level spawn volume + `preWarmCycles`, floating-origin rebase, enabled on `snow-summit`/winter levels), `BridgesAndTunnelsSystem` (thin-instanced timber/Bailey gorge bridges with `<= 0.22 m` wheel curbs & zero cliff guardrails + cantilevered rock-cut mountain half-tunnels with `>= 5.2 m` vertical clearance and open gorge drop-off), `WaterfallsAndMudSystem` (animated scrolling-foam cliffside waterfalls on `monsoon-valley`/`himalayan-pass` + road-surface mud/snow-rut patches with `getMudDragAt()`), and upgraded layered pine/broadleaf/shrub foliage silhouettes (`HeroRouteDetail`, `OpeningPineCanopy`, `LevelProps`).
- **M10 / M12 AI Traffic Depth (`src/ai/`):** Bounded `AiCliffTumble` rigid-body cliff-tumble physics (`gravity`, terrain bounce/roll, water splash/settle, safe recycle) wired into `TrafficAISystem` via `setHeightField(...)`, plus pooled `AiGlbAdapter` loading distinct fleet GLB meshes for AI traffic with automatic procedural fallback and clean disposal.
- **M13 Full UI, Audio, i18n & Hero Camera (`src/ui/`, `src/audio/`, `src/game/GameController.ts`):** Interactive `WorldMapModal` (real `RoadGraphSpec` rendering, elevation profile strip, passing bays, rockfall closure markers, pan/zoom/recenter, click-to-place custom waypoints, opened via `M` / clickable HUD `Minimap` / HUD `Map` / Menu `World Map`), `TouchLayoutEditorModal` (drag/snap/scale/opacity/presets/undo-redo per orientation with overlap warning, live-applied to `MobileTouchControls`), 4-step `TutorialModal` with live keybindings, English / Hindi (`हिन्दी`) `i18n` switcher scaling cleanly at `150%` UI scale (`21 px` body, `0 px` horizontal overflow), procedural Web Audio `UiAudioSystem` (`click`/`confirm`/`back`/`focus`), dedicated front-right 3/4 Hero Main Menu camera framing the full Garuda K-650 clear of the left rail, and dirty-only modal redraw gating.
- **M14 E2E Modernization & Independent QA:** Modernized `tests/e2e/deadly-roads.spec.ts` to Fleet Garage UI & `RECOVERY_DIALOG_ENABLED = false` outer-only cliff-fall verification; added `scripts/v23-full-qa.mjs` 7-capture multi-weather/modal/A11Y sweep.
Verified: `npm run typecheck` PASS (0 errors), **31 files / 1,149/1,149 unit & integration tests PASS**, `npm run build` PASS (183 precache entries), `node scripts/validate-fleet.mjs` **150/150 PASS**, Playwright E2E **4/4 PASS** (`expedition-boot.spec.ts` 2/2 + `deadly-roads.spec.ts` 2/2), `v22-visual-qa.mjs` (`16.9%` 720p HUD coverage, 0 mobile overlaps, 1-line `CLIFF EDGE`, 0 errors), `v22-level-shots.mjs` (0 errors, `border-checkpoint` clean compass, `snow-summit` visible snowfall), and `v23-full-qa.mjs` (7/7 captures + assertions PASS, 0 errors).
Honest hardware caveats: Physical Mac & iPhone 17 GPU FPS, real iOS Safari thumb comfort, physical USB/Bluetooth gamepad play, and VoiceOver/NVDA screen-reader checks remain **UNVERIFIED** pending owner hardware playtest.


## v0.9.7 Handoff Snapshot (2026-12-20)

- **Branch:** `muse/graphics-ui-overhaul` (DO NOT merge code into `main`; `main` holds README-only updates).
- **Live Pages URL:** `https://aryanchauhandev.github.io/deadly-roads-simulator/` (published via `gh-pages`).
- **Delivered in `v0.9.7`:**
  1. 21 Poly Haven CC0 512px textures (`public/textures/cc0/`) + botanical alpha-cutout conifer frond cards + lifted terrain splat exposure + CC0 bridges/tunnels/mud.
  2. SnowRunner-inspired 6-dial binnacle, 8 live telltales, brushed-metal switches, yellow/red air-brake knobs, animated H-pattern gearstick, CB radio + coiled mic cord, A-pillar grab handles, unobstructed truck & bus cab camera framing.
  3. Working headlights across truck, bus, and 150 GLB fleet (`Light.FALLOFF_STANDARD`, `maxSimultaneousLights = 6`, feathered axial-gradient beam cones).
  4. Anti-jitter `PoseSmoother` + `CameraSpringSmoother` wired cleanly into `GameController.ts` with deterministic Havok physics restoration in `finally`.
  5. 12 distinct hardcore maps (`sach-pass`, `yungas-death-road`, `spiti-gorge`, `karakoram-glacier` peak 4,080 m, `siberia-mud-bog` added with full bridges/tunnels/waterfalls/mud).
  6. English-only tutorials & UI (Hindi toggle/strings removed).
- **Verified:** `tsc --noEmit` 0 errors, `35/35` unit/integration suites (`1,300/1,300` PASS), `4/4` Playwright E2E PASS, `150/150` GLBs valid, `0` console/page errors across 12 fresh screenshots, `src/physics/*` untouched.

## 2026-12-25 — Section 61 research

Four read-only Claude Sonnet web-research agents (medium effort): off-road and environment titles, transport titles,
mobile titles, hardest maps. Their output is in the Section 61 research docs; it was spot-checked for structure,
not fact by fact. Not yet done: `REAL_WORLD_GEOGRAPHY_RESEARCH.md`, `WORLD_MAP_MASTER_PLAN.md`,
`MAP_UNIQUENESS_MATRIX.md`, climate and season specs, environment asset registry, map quality audit.
No Phase 2 code was written; it waits for owner authorisation.

Later the same day: two more Sonnet (medium) read-only agents (geography; re-check of 40 claims), and the planning
docs were written (supersedes the "not yet done" list above). The owner approved the execution order; the showcase
implementation has not started.

## 2026-12-26 — Section 70 wave 1, then delegation cancelled

One Dynamic Workflow started five build agents (caching, climate, upgrades, trailers, Himalaya prototype) and one
review agent. Only the caching build finished; the other five stopped at a 5-hour usage limit. Three Claude Code
agents (climate, upgrades, caching review) then continued the work and were stopped part-way when the owner cancelled
delegation. All of it is committed on the local `feat/s70-*` branches. None of it has had an independent review and
none is merged.
