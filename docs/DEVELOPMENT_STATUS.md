# Development Status

| Area | Status | Notes |
| --- | --- | --- |
| Rendering foundation (ACES, exposure, IBL, shadows, fog, presets, dynamic resolution) | Completed (Milestone 1) | `docs/graphics-overhaul/MILESTONE_REPORT.md`; physical-GPU verification pending |
| UI design system + cinematic menu + HUD | Completed (Milestone 1) | Real controls/telemetry only |
| PBR materials / terrain / vehicle visuals | Milestone 2 done (procedural) | Detailed truck/bus, hero route, splat shader, SSAO/SSR; authored GLB pending, GPU QA pending |
| Loading screen, world map, pause polish, controller nav, UI audio | Completed (M3/M9/M13 `v0.9.6`) | World Map modal, Touch Layout Editor, 4-step Guide, English/Hindi i18n, procedural UI audio, 3/4 hero menu camera |
| Phase 1 UI/UX correction pass | Implemented 2026-12-25, awaiting owner review | `IMPLEMENTATION_CHECKLIST.md` |
| Region travel decision | Verified 2026-12-25 | `REGION_TRANSITION_SPEC.md` |
| Save recovery, backup, version guard | Tested 2026-12-25 | Unit tests; `../ARCHITECTURE.md` section 6 |
| Tyres, engine temperature, mechanical damage | Verified in part 2026-12-25 | Realistic setting, off by default; `VEHICLE_PHYSICS_SPEC.md` |
| Himalayan showcase route (Phase 2) | In progress 2026-12-26 | Road done: bus and K-650 drive the whole route both ways, also with traffic. Environment art not started |
| Vehicle physics (chassis) | Kinematic yaw remains | DR-102 in `BUG_TRACKER.md` |
| WebGPU parity (WGSL sky) | Pending | WebGL2 default, WebGPU opt-in |
| Physical GPU 60 FPS certification | Pending | Apple M3 spot checks 2026-12-25 in `PERFORMANCE_REPORT.md`; cab view still short (DR-111) |
| Fleet model geometry | Verified 2026-12-25 | 150 models, `fleetModelGeometry` test; generated art, not hand-authored |

## Progress accounting (from ROADMAP.md checklist, 102 requirements)
- Overall project: 62/102 Implemented, Tested or Verified (36 Implemented,
  23 Tested, 3 Verified); 28 In Progress; 12 Not Started.
- Current milestone (M2 graphical fidelity): detailed procedural vehicles,
  hero-route environment, road PBR/splat, SSAO/SSR, cinematic cameras,
  shadow registry, draw-call reduction — implemented, validated
  (typecheck, 28/28 unit tests, build, browser screenshots, zero console
  errors). Remaining: physical-GPU verification, GLB assets, e2e run.

## Milestone 3 — 2026-12-18
Implemented: 150-vehicle GLB fleet + garage showroom + drive-any (incl. tractors), AAA UI
(menu/contracts/progression/minimap/photo mode/accessibility), environment (vegetation,
settlements, tyre tracks, dust/spray, birds, ridge haze), AAA component matrix, 201-entry
skills/repos registry (USED 50/REFERENCE 69/ROADMAP 20/REJECTED 62). Typecheck/unit (37/37)/
build/fleet validation pass; browser screenshot QA zero console errors (SwiftShader, not GPU).
Overall ROADMAP 77/110 Implemented/Tested/Verified. Report: docs/graphics-overhaul/MILESTONE3_REPORT.md.

## Milestone 4a — AI traffic fix (2026-12-18)
Fixed: player direction/lateral/signed-speed now reach AI (was defaulting to
oncoming), same-direction following (no ramming stopped player),
cross-junction oncoming/lead detection, curve/gradient speed caps, keep-left
line, deadlock/stuck recovery + far-agent recycling, pedestrian/wildlife
slowdown, 7 AI templates incl. tractor. Typecheck PASS, 72/72 unit tests,
build PASS, browser negotiation evidence (SwiftShader). Report:
docs/graphics-overhaul/MILESTONE4_TRAFFIC_REPORT.md. Overall ROADMAP count
unchanged at 77/110 (traffic was already counted; quality improved within it).

## M4b (2026-12-18)
Truck steering actually turns (browser heading evidence), 60 FPS render lock default, recovery dialog removed/gated. 73/73 unit tests, typecheck+build pass, zero console errors in browser QA. Mac GPU FPS unverified.

## Milestone 5 (2026-12-18)
AI cap 5 + side-pass-first negotiation; outer-damage-only (internal damage off, no speed effect); fleet GLBs regenerated Blender-grade parametric (not Blender-made, Blender unavailable); visual sky/foliage/terrain contrast pass; browser frame generation (async timewarp reprojection, Settings Off/Auto/On default Auto, honest rendered-vs-presented telemetry, not DLSS). Typecheck clean, 97/97 tests, fleet 150/150, build pass. Mac GPU FPS/frame-gen engagement unverified. Report: docs/graphics-overhaul/MILESTONE5_REPORT.md

M6 (2026-12-18): graphics/environment only — lighting/sky/fog, terrain splat slope fix + road shoulder apron, layered pines/props/delineators, Low/Medium preset lift. Report docs/graphics-overhaul/MILESTONE6_REPORT.md. Typecheck clean, 97/97 tests, build pass, SwiftShader draws 1094/verts 249017 (not GPU FPS), cab/mobile shots timed out headless, E2E not run, Mac GPU unverified.

## M7 defect fixes (2026-12-18)
See docs/graphics-overhaul/MILESTONE7_REPORT.md. Typecheck clean, 97/97 tests, build pass, browser QA zero errors, FPS badge real changing number. SwiftShader ≠ Mac GPU.

## Milestone 9 — V2.2 Cross-Platform Input & AAA UI Overhaul (`v0.9.5`, 2026-12-20)
Implemented, polished, and published from `muse/graphics-ui-overhaul` (code SHA `04d145e`; live GitHub Pages `https://aryanchauhandev.github.io/deadly-roads-simulator/` via `gh-pages` SHA `363e0da`, verified `2026-12-20T07:56:09Z`; `src/physics/*` & `main` untouched): authoritative 24-action `InputActionRegistry` + live keyboard remapping (incl. `photo_mode`/`toggle_hud` & HUD tooltip sync, per-action unbind, locked `F9`/`Escape` guard) + modal focus trap/isolation + OS modifier & `Shift+H` guards + `blur`/`visibilitychange` wipe + brake priority + menu-context gamepad nav; neutral-start rotating circular SVG touch wheel (hub-crossing safe) + PointerEvent/TouchEvent double-fire fix + multi-touch `onPointerDown` discrete buttons + `CAM`/`MENU` + `VEH` drawer + landscape & portrait left-handed mirror + 0 overlaps across desktop, `844×390` (1-line `CLIFF EDGE` & untruncated `ROUTE` even under dual `pres · ren` FPS), and `390×844` (hidden desktop keyboard hints on mobile footer); §25.2 design tokens + root `--dr-ui-scale` (`100/125/150%`) + custom SVG icon set; split-rail 3D Garage Showroom (`44.5%` / `570px` open center, non-clipped `TRACTORS 50`); first-paint lit 3D Main Menu with explicit `READY` uncompleted contract pills (preserving `S`/`A`/`B`/`C` ratings once completed) & pre-render `perfGovernor.recordFrame()` preventing dynamic-resolution blank-frame flashes; non-clipped Minimap node labels; single-row desktop quick bar (`17.1%` 720p HUD footprint, `< 18.0%` target); narrow desktop HUD preservation (`820×680`); level-accurate mission/stop copy across all 7 routes; safe SW checkpoint reload deferral; 60 Hz `visualTick` hot-loop offload. Typecheck PASS, 28 files / 1,088/1,088 unit/integration tests PASS, build PASS, fleet 150/150 PASS, Playwright visual QA 0 console/page errors & 0 overlaps across 15 inspected screenshots, `expedition-boot.spec.ts` 2/2 PASS (`1.2m`; `deadly-roads.spec.ts` 0/2 due to SwiftShader Ultra 150s timeout & legacy M1 selectors), live Pages HTTP 200 + Playwright `v0.9.5` verified (`0` errors, `0` failed requests). §25.12 Rubric: 80/100 verified headless (20 pts withheld pending real hardware & remaining roadmap). Physical Mac/iPhone 17 GPU FPS & physical touch feel remain pending owner device test. Report: `docs/graphics-overhaul/M9_V22_UI_INPUT_REPORT.md` & `docs/UI_VERIFICATION.md`.

## Milestones 10–14 — World Realism, AI Cliff-Tumble/GLB, Full UI Suite & E2E Green (`v0.9.6`, 2026-12-20)
Implemented, independently verified, and published from `muse/graphics-ui-overhaul` (`src/physics/*` & `main` code untouched):
- **M11 World Realism:** Camera-anchored `SnowfallSystem` (preset-scaled primary flakes + spindrift, eye-level volume + prewarm, verified on `snow-summit`), `BridgesAndTunnelsSystem` (timber/Bailey gorge bridges with `<= 0.22 m` curbs & zero cliff guardrails + cantilevered rock-cut half-tunnels `>= 5.2 m` clearance), `WaterfallsAndMudSystem` (scrolling-foam cliffside waterfalls + mud/snow-rut zones + `getMudDragAt()`), and layered pine/broadleaf/shrub foliage silhouettes.
- **M10 / M12 AI Depth:** Bounded `AiCliffTumble` rigid-body cliff-tumble physics (`TrafficAISystem` + `MountainHeightField`) and pooled `AiGlbAdapter` loading distinct fleet GLBs for AI traffic with automatic procedural fallback.
- **M13 Full UI, Audio, i18n & Hero Camera:** Interactive `WorldMapModal` (real road graph, elevation strip, passing bays, rockfalls, pan/zoom, click-to-place waypoints), `TouchLayoutEditorModal` (drag/snap/scale/opacity/presets/undo-redo per orientation), 4-step `TutorialModal` with live keybindings, English/Hindi (`हिन्दी`) `i18n` scaling cleanly at `150%` UI text scale (`21 px` body, `0 px` overflow), procedural Web Audio `UiAudioSystem`, dedicated front-right 3/4 Hero Main Menu camera framing the full Garuda K-650 clear of the left rail, and dirty-only modal redraw gating.
- **M14 E2E & QA:** Modernized `tests/e2e/deadly-roads.spec.ts` (**4/4 E2E PASS**: `expedition-boot` 2/2 + `deadly-roads` 2/2), `npm run typecheck` PASS, **31 files / 1,149/1,149 unit/integration tests PASS**, `npm run build` PASS (183 precache entries), `validate-fleet.mjs` **150/150 PASS**, `v22-visual-qa.mjs` (`16.9%` 720p HUD coverage, 0 mobile overlaps, 1-line `CLIFF EDGE`, 0 errors), `v22-level-shots.mjs` (0 errors), and `v23-full-qa.mjs` (7/7 captures & assertions PASS, 0 errors). Physical Mac/iPhone 17 GPU FPS, real gamepad play, and VoiceOver/NVDA remain pending owner hardware playtest.
