# Performance Report

## 2026-12-26 — hairpin recording and animal road check

Apple M3, headless Chromium (Metal), dev server, 1280x720 chase, video capture running, whole clip:
bus up 50.3 FPS, K-650 down 51.7 FPS (p95 33.4 ms both). Recording costs frames; no before sample was taken.
Animals and villagers now check the road at each step: 0.31 ms per update before, 0.35 ms after (Node, 1,000 updates).

## 2026-12-25 — Himalayan start fork, before and after

Apple M3, headless Chromium (Metal), production builds, 1280x720 chase, K-650, 8 s per sample, two rounds.
Before: 57.5 and 54.9 FPS (p95 16.8 and 33.3 ms). After: 59.9 and 58.0 FPS (p95 16.8 ms both).
No regression seen; the difference is within the noise of earlier samples. Not a certification run.

## 2026-12-25 — garage showroom, before and after the workshop

Apple M3, headless Chromium (Metal), dev server, 5 s per sample, side view. Draw calls counted at the WebGL2
API; heap is JS only (GPU memory not measurable here). Phone rows are emulation. The first desktop "before"
sample includes shader compilation and is not representative.

| Viewport | Before: FPS / draws / heap MB | After: FPS / draws / heap MB |
| --- | --- | --- |
| 1280x720 | 20.2 / 381 / 203 | 59.9 / 252 / 217 |
| 1720x720 | 43.0 / 381 / 166 | 59.7 / 252 / 174 |
| 390x844 | 37.8 / 177 / 196 | 59.3 / 178 / 236 |
| 844x390 | 52.3 / 175 / 222 | 59.6 / 179 / 175 |

Shadows and reflections are rendered once per vehicle.

## 2026-12-25 — chase and cockpit, second recording

Same machine, video capture running, 6 s per sample: 1280x720 chase 51.1, cockpit 39.9 (p95 66.7 ms);
1720x720 chase 44.0, cockpit 29.9 (p95 83.4 ms); 844x390 and 390x844 about 60. The first run the same day
gave 58.7 / 54.3 and 58.1 / 47.4 on the desktop sizes, so these samples are noisy; desktop cockpit does not
hold 60 FPS (DR-111, DR-129). Bottleneck not profiled in this pass.

## 2026-12-25 — short chase and cockpit samples during recording

Apple M3, headless Chromium with Metal, dev server, video capture running, 6 s per sample. Mobile rows are
emulated viewports on the same Mac, not phones. Not a certification run.

| Viewport | Chase FPS / p95 ms | Cockpit FPS / p95 ms |
| --- | --- | --- |
| 1280x720 | 58.7 / 16.8 | 54.3 / 33.3 |
| 1720x720 | 58.1 / 16.8 | 47.4 / 33.4 |
| 844x390 | 60.1 / 16.7 | 60.2 / 16.7 |
| 390x844 | 60.1 / 16.7 | 60.1 / 16.8 |

Canonical history: `../PERFORMANCE_BENCHMARKS.md`. SwiftShader = CPU
rasterization; never present it as GPU FPS.

## Gate 0 baseline, 2026-12-25: WebGL2 fails, WebGPU not measured
`tools/fleet/baseline.js`, Apple M3, dev server, 1440x900 viewport, Cinematic,
flatbed truck driving itself at about 14 to 22 km/h. Pane visible throughout.
The charger was connected during the run (battery at its start), and the owner
clicked in the page a few times. Frame times are between real scene renders.

| Camera | Real FPS | p50 ms | p95 ms | p95 after first quarter | Frames over 50 ms (after first quarter) | Ended at |
| --- | --- | --- | --- | --- | --- | --- |
| Chase | 41.1 | 17.1 | 34.3 | 33.7 | 89 (7) | level 4, frame generation on |
| Cab | 26.8 | 33.0 | 61.7 | 61.1 | 1,824 (1,437) | level 4, frame generation on |

Gate: p95 16.7 ms or less and no hitch over 50 ms. **Both cameras fail.** This
is much worse than the short spot checks below, which were shorter and mostly
stationary. WebGPU: the pane was closed during the run, so there is no result.
An earlier attempt with a hidden pane was discarded.

## 2026-12-25 physical GPU: Apple M3, desktop app browser pane, dev server
Himalayan Free Roam, 1440x900 viewport at DPR 2, chase or cab camera,
counted from real `requestAnimationFrame` and scene renders with
`tools/fleet/perfProbe.js` (`live`). Single runs on one machine, pane not
always focused: indicative, not a certification.

| Run | Start | Settled |
| --- | --- | --- |
| Cinematic, old code | 2160x1350, effects cut within seconds | 60 shown / **30 real** (frame generation) |
| Cinematic, new code, chase | 2160x1350 | **60 real** at 1600x1000, level 1 or 2 (reflections off, at 2 also ambient occlusion) |
| High, new code, cab | 1333x833 | 60 real at level 4 (mirrors off) after about 45 s; 39 to 49 before that |

After the QA fixes, same day, **on battery**, pane visible (60 Hz): chase
Cinematic held 60 real at level 1 and 54 at level 0, and the governor swung
between the two; the dead band was then narrowed (unit-tested). The repeat
run is not comparable: the owner drove in cab view during it, and it ended at
level 4 with frame generation, 60 shown / 30 real. **The final governor has no
clean GPU run yet.** Runs with a hidden pane are invalid (frames throttle to 1 Hz).

Settling took about 10 s (chase) and included freezes up to 1 s from shader
compilation. Not measured: other GPUs, mobile, production build, long drives.

## 2026-12-17 headless SwiftShader, preview build, cargo mission
| Capture | Viewport | FPS | Frame ms | Draw calls | Active vertices | Heap MB |
| --- | --- | --- | --- | --- | --- | --- |
| Before | 1280×720 | 5.3 | 190.0 | 1,592 | 91,618 | 61.0 |
| After | 1280×720 | 7.1 | 140.6 | 1,614 | 99,946 | 73.1 |
| Before | 390×844 | 5.7 | 176.8 | 1,569 | 83,829 | 68.9 |
| After | 390×844 | 6.4 | 156.4 | 1,592 | 90,973 | 64.8 |

Physics step readings in these runs are inflated by CPU-raster contention
and are not used as physics benchmarks. Physical-GPU FPS: not yet measured
for this milestone.

## 2026-12-17 Milestone 2 headless SwiftShader (CPU raster, NOT GPU)
| Capture | Viewport | FPS | Frame ms | Draw calls | Active vertices |
| --- | --- | --- | --- | --- | --- |
| M1 final chase | 1280×720 | 7.1 | 140.6 | 1,614 | 99,946 |
| M2 chase | 1280×720 | 4.5 | ~220 | 1,224 | 246,239 |
| M2 bus chase | 1280×720 | 5.1 | 195.7 | 1,141 | 220,983 |
| M2 mobile | 390×844 | 5.0 | 200.0 | 468* | 238,232 |

*Mobile snapshot taken before mission scene fully populated; not comparable.
Draw calls −24% vs M1 despite SSAO prepass + world shadow casters;
vertices +146% (detailed geometry). SwiftShader FPS is not GPU FPS.
Physical-GPU test instructions: docs/graphics-overhaul/MILESTONE2_REPORT.md.

## 2026-12-18 Milestone 3 headless SwiftShader (CPU raster, NOT GPU)
| Capture | Viewport | FPS | Frame ms | Draw calls | Active vertices |
| --- | --- | --- | --- | --- | --- |
| M3 menu | 1280×720 | 4.9 | 202.8 | 1,241 | 245,859 |
| M3 garage fleet | 1280×720 | 4.6 | 218.5 | 745 | 210,195 |
| M3 tractor driving | 1280×720 | 4.3 | 230.2 | 1,006 | 116,160 |
| M3 bus driving | 1280×720 | 4.3 | 233.3 | 1,062 | 121,293 |
| M3 desktop driving (original truck) | 1280×720 | 4.7 | 213.1 | 1,238 | 245,743 |
| M3 mobile menu | 390×844 | 4.8 | 207.0 | 1,198 | 236,134 |

Fleet GLB vehicles draw fewer calls/vertices than the detailed procedural
originals. SwiftShader FPS is CPU rasterization, not GPU FPS; physical-GPU
test on Aryan's Mac still required (High/Ultra, chase+cab, F9 draw calls).

## 2026-12-18 Milestone 4a traffic (headless SwiftShader, NOT GPU)
AI count unchanged (8 agents, config-capped); added per-agent work is a few
scalar checks + one lookahead road sample per frame. Menu capture during QA:
1,269 draw calls / 244,381 active vertices at 1280x720 (SwiftShader CPU
raster, ~0.8 FPS in that capture — not GPU FPS). Physical-GPU test on
Aryan's Mac still required.

## M4b frame-rate lock (2026-12-18)
Render capped at 60 FPS by default on desktop+mobile via FixedTimestepLoop deadline pacing (physics 120 Hz fixed, dynamic resolution targets 16.67 ms). Frame-pacing unit tests verify cap at 60/75/120/144 Hz displays. Headless SwiftShader numbers are CPU raster, not GPU; physical 60 FPS on Aryan's Mac unverified.

## Milestone 5 (2026-12-18)
AI cap 5 + side-pass-first negotiation; outer-damage-only (internal damage off, no speed effect); fleet GLBs regenerated Blender-grade parametric (not Blender-made, Blender unavailable); visual sky/foliage/terrain contrast pass; browser frame generation (async timewarp reprojection, Settings Off/Auto/On default Auto, honest rendered-vs-presented telemetry, not DLSS). Typecheck clean, 97/97 tests, fleet 150/150, build pass. Mac GPU FPS/frame-gen engagement unverified. Report: docs/graphics-overhaul/MILESTONE5_REPORT.md

M6 (2026-12-18): graphics/environment only — lighting/sky/fog, terrain splat slope fix + road shoulder apron, layered pines/props/delineators, Low/Medium preset lift. Report docs/graphics-overhaul/MILESTONE6_REPORT.md. Typecheck clean, 97/97 tests, build pass, SwiftShader draws 1094/verts 249017 (not GPU FPS), cab/mobile shots timed out headless, E2E not run, Mac GPU unverified.

## M7 defect fixes (2026-12-18)
See docs/graphics-overhaul/MILESTONE7_REPORT.md. Typecheck clean, 97/97 tests, build pass, browser QA zero errors, FPS badge real changing number. SwiftShader ≠ Mac GPU.

## 2026-12-20 — Milestone 9 (`v0.9.5`) Hot-Loop CPU/React Reduction & Headless SwiftShader Capture (NOT GPU FPS)
- Hot-loop CPU reductions shipped in `src/game/GameController.ts`, `src/ui/GameplayHud.tsx`, `src/ui/Minimap.tsx`, and `src/App.tsx`:
  - Moved `chunkStreamer.requestAround`, `materials.updateWaterAnimation`, `skySystem.update`, and `wheelContacts` out of the 120 Hz fixed physics substep loop into 60 Hz `visualTick` (physics solver stays 120 Hz).
  - Removed hot-loop `new Vector3()` allocations via scratch vectors; cached `playerInteriorMeshes` on vehicle spawn; single `pollGamepad()` call per UI snapshot; `React.memo` on `GameplayHud` & `Minimap` (with route-bounds memoization & pose dirty-skip); stabilized `App.tsx` callbacks with `useCallback`; zero `backdrop-filter: blur(...)` in driving HUD/touch controls.
- Headless Chromium + SwiftShader CPU WebGL2 capture (`v22-qa-metrics.json`, `desktop1280ChaseTruck`, Medium preset, full scene): `0.7 FPS` SwiftShader CPU raster, `913` draw calls, `0` console/page errors; mobile landscape `844×390` Low tier: `1.0–4.9 FPS` SwiftShader CPU raster.
- **Physical Mac and iPhone 17 GPU FPS remain UNVERIFIED** until tested directly on owner hardware.

## 2026-12-20 — Milestones 10–14 (`v0.9.6`) Modal Redraw Gating & Headless SwiftShader Capture (NOT GPU FPS)
- Added dirty-only redraw gating in `src/game/GameController.ts` while blocking modals (`Settings`, `WorldMap`, `Tutorial`, `TouchLayoutEditor`) are open over a paused scene (excluding live 3D Showroom turntable and Photo Mode), eliminating redundant GPU/CPU renders during heavy UI & preset interactions.
- New M11 systems (`BridgesAndTunnelsSystem`, `WaterfallsAndMudSystem`) use thin-instanced batches (`<= 3` draw calls per feature), and `SnowfallSystem` enforces monotonic preset flake budgets (`Low: 320` .. `Cinematic: 2400`).
- Headless Chromium + SwiftShader CPU WebGL2 captures (`v22-qa-metrics.json` & `v23-qa-metrics.json`, Medium preset, `1280×720`):
  - `himalayan-pass` chase (`v22-qa-metrics.json`): `1.4 FPS` SwiftShader CPU raster, `871` draw calls (`0` errors).
  - `border-checkpoint` (`692` draws), `desert-canyon` (`769` draws), `snow-summit` (`757` draws), `monsoon-valley` waterfall (`662` draws), `night-ridge` headlights (`877` draws), `himalayan-pass` rock-cut gallery (`813` draws) — all `0` console/page errors.
- **Physical Mac and iPhone 17 GPU FPS remain UNVERIFIED** until tested directly on owner hardware.

## 2026-12-25 — Apple M3, WebGL2, visible browser pane, development build
Short spot readings from the game's own counters, not a benchmark. Pixel ratio 2.

| Scene | Rendered FPS | p95 frame | Notes |
| --- | --- | --- | --- |
| Himalayan Pass, driving (a few seconds) | 60 | 17.6 ms | Medium preset |
| Himalayan Pass, driving (24 s) | 55 to 60 | Not recorded | Preset may have been changed by then |
| Border Checkpoint Pass, just after loading | 30 (60 shown with generated frames) | Not recorded | One reading |

A hidden pane drops to 1 to 5 FPS because the browser slows background pages; ignore those readings.
Long runs, other presets, phones and other Macs were not measured, so 60 FPS is not certified.
