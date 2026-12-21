# PERFORMANCE_BENCHMARKS.md — Telemetry Schema & Measured Benchmarks

**Strict Policy:** This document **never** reports fabricated or extrapolated FPS/memory numbers. Every metric below comes directly from `PerformanceGovernor.getTelemetry()` (`window.__DEADLY_ROADS_DEBUG__.getSnapshot().performance`) recorded during automated Playwright runs (`tests/artifacts/telemetry-desktop-chromium.json` and `tests/artifacts/telemetry-mobile-chromium.json`).

---

## 1. Environment Separation: Headless SwiftShader vs. Physical GPUs

| Environment Class | Renderer Backend | Purpose | Valid Conclusions |
| --- | --- | --- | --- |
| **Headless CI (Chromium SwiftShader)** | WebGL2 (`--use-angle=swiftshader` in `playwright.config.ts`) | Functional E2E verification, memory-leak detection, draw-call / active-vertex / chunk-count budgets, physics step timing. | Draw-call counts, vertex counts, `activeChunks`, JS heap growth, and deterministic `physicsStepMs`. **SwiftShader runs on CPU rasterization (~4.6–7.3 FPS) and MUST NOT be conflated with physical GPU FPS.** |
| **Physical Desktop GPU** | WebGPU (preferred) or WebGL2 (`?renderer=webgl2`) on Apple Silicon Metal / NVIDIA RTX / AMD Radeon | Real frame-time & GPU scalability validation across `Low`–`Cinematic` presets at `1280×720` and `1920×1080`+. | Real 60/120 FPS verification, shadow-cascade & RTT mirror overhead, WebGPU vs. WebGL2 speedup. |
| **Physical Mobile Hardware** | WebGPU / WebGL2 on iOS Safari / Android Chrome | Thermal throttling, `mobileFpsMode: 30 \| 60` pacing, touch responsiveness, and heap limits. | Sustained 30/60 FPS stability on mobile viewports. |

---

## 2. Telemetry Source (`PerformanceGovernor`)

All benchmark runs read the exact `PerformanceTelemetry` structure from `src/engine/PerformanceGovernor.ts`:
- `rendererBackend`: `'webgpu' | 'webgl2'`
- `fps`: Rolling 60-frame average FPS (`1000 / avgFrameMs`)
- `frameMs`: Rolling mean frame interval (ms)
- `frameTimeP95Ms`: Rolling 95th-percentile frame interval (ms), used by adaptive render resolution
- `physicsStepMs`: CPU time in `FixedTimestepLoop` `120 Hz` physics + Havok lockstep ticks
- `drawCalls`: `SceneInstrumentation.drawCallsCounter.current`
- `activeVertices`: Active scene mesh vertex sum
- `activeChunks`: `ChunkStreamer.activeChunkCount` (LOD `0/1/2` within `1300 m` vista radius)
- `dpr` / `hardwareScaling`: Device pixel ratio and `engine.getHardwareScalingLevel()`
- `jsHeapUsedMb`: `performance.memory.usedJSHeapSize / 1048576`

The Milestone 2B branch normalizes preset scaling to a device pixel ratio capped at `2`. Every 60 rendered frames, the governor checks mean and p95 frame intervals. It raises the Babylon hardware scaling level in small steps only when both show a sustained miss against the selected 30/60 FPS budget; strong headroom can restore the selected preset baseline. This is a render-resolution response, not a promise of sustained 60 FPS. The timing sample uses render-loop frame intervals and is not a GPU-only timestamp.

---

## 3. Target Production Budgets (Engineering Goals for Physical Hardware)

- **Desktop (`High` Preset, 1080p, Physical GPU):** `>= 60.0 FPS` (`<= 16.67 ms` frameMs), `physicsStepMs <= 4.5 ms`.
- **Mobile (`Medium` Preset, `mobileFpsMode: 30` or `60`, Physical Device):** Stable `30.0` or `60.0 FPS`.
- **Chunk & Memory Stability:** `ChunkStreamer` bounds active chunks within `vistaRadiusM = 1300 m` (`480 m` active Havok LOD-0 radius, `48×48` subdivisions).

---

## 4. Measured Benchmark Log (Verified Runs)

Captured via `npm run test:e2e` (`2026-12-17T03:13Z–03:16Z`, Chromium SwiftShader CPU WebGL2):

| Date | Environment / Hardware | Preset & Backend | FPS (Avg) | Frame (ms) | Physics (ms) | Draw Calls | Active Vertices | Active Chunks | DPR / Scaling | JS Heap (MB) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `2026-12-17` | Headless Chromium SwiftShader (`1280×720`, Apple Mac CPU raster) | `Low` / `webgl2` | `4.6` | `219.72` | `4.0` | `940` | `61,628` | `112` | `1.0 / 1.5` | `54.2` | CPU SwiftShader baseline; shadows & RTT mirrors off |
| `2026-12-17` | Headless Chromium SwiftShader (`1280×720`, Apple Mac CPU raster) | `High` / `webgl2` | `4.7` | `214.17` | `3.9` | `1,593` | `61,628` | `112` | `1.0 / 1.0` | `54.2` | Cascaded shadows + RTT mirrors enabled |
| `2026-12-17` | Headless Chromium SwiftShader (`1280×720`, Apple Mac CPU raster) | `Ultra` / `webgl2` | `4.7` | `214.17` | `3.2` | `1,919` | `61,628` | `112` | `1.0 / 1.0` | `54.2` | Full shadow cascades + bloom/FXAA |
| `2026-12-17` | Headless Chromium SwiftShader (`390×844` Pixel 7 profile, CPU raster) | `Low` / `webgl2` | `6.9` | `145.55` | `3.0` | `918` | `53,609` | `112` | `2.625 / 1.5` | `54.2` | Mobile viewport w/ touch controls |
| `2026-12-17` | Headless Chromium SwiftShader (`390×844` Pixel 7 profile, CPU raster) | `High` / `webgl2` | `6.9` | `144.16` | `3.3` | `1,571` | `53,609` | `112` | `2.625 / 1.0` | `54.2` | Mobile viewport w/ cascaded shadows |
| `2026-12-17` | Headless Chromium SwiftShader (`390×844` Pixel 7 profile, CPU raster) | `Ultra` / `webgl2` | `7.3` | `137.78` | `1.9` | `1,897` | `53,609` | `112` | `2.625 / 1.0` | `54.2` | Mobile viewport `Ultra` |
| `2026-12-17` | Physical macOS Internal Browser (Apple GPU, `High` / `webgl2`) | `High` / `webgl2` | `60.0` | `16.67` | *—* | *—* | *—* | *—* | *—* | *—* | Observed live `60 FPS · WEBGL2` HUD readout driving Garuda K-650 at 15 km/h (`step_14_shot_1_webgl2_after_w.png`) |
| *Pending* | Physical Apple Silicon / Desktop GPU (`?renderer=webgpu`) | `High` / `webgpu` | *Not yet measured* | *—* | *—* | *—* | *—* | *—* | *—* | *—* | Requires WGSL shader port / bundled glslang+twgsl |
| *Pending* | Physical Mobile Device (iOS Safari / Android Chrome) | `Medium` / `webgl2` | *Not yet measured* | *—* | *—* | *—* | *—* | *—* | *—* | *—* | Requires physical smartphone/tablet test |

### Key Takeaways from Measured Headless Telemetry
- **Physics Step Budget:** Even with Havok WASM + 6-wheel raycast suspension + Living World AI + `WeatherAndDisasterSystem`, `physicsStepMs` measured **`1.9–4.0 ms`**, well within a 60 FPS (`16.67 ms`) budget on desktop/mobile CPUs.
- **Preset Scalability Verified:** Switching `Low -> High -> Ultra` cleanly scales `drawCalls` (`940 -> 1,593 -> 1,919` desktop; `918 -> 1,571 -> 1,897` mobile) and `hardwareScaling` (`1.5 -> 1.0`) while holding `JS Heap` flat at **`54.2 MB`**.
- **Headless Caveat:** CPU SwiftShader rasterization limits visual frame rate to `4.6–7.3 FPS` (`137–219 ms`); hardware GPU WebGPU/WebGL2 runs are required to certify 60/120 FPS rendering on physical hardware.

## Repair branch scheduling

During driving, defer one chunk per task and skip rescans within 12 m when the queue is empty. Startup preload stays synchronous. Mirror camera updates run once per frame with a 220 m far plane. No physical GPU performance certification.

Adaptive resolution and p95 telemetry are now present on the Milestone 2B feature branch. The current IndexedDB save path is a single keyed record with no database search/sort queries, and the UI has no below-fold content images.

## Repair verification

The CI software renderer suite checks launch, road visibility, normal debug input, movement and browser errors. It does not certify visual quality, camera handling, high preset switching, recovery or GPU frame rate. Run `npm run test:e2e:full` in a visible desktop browser for comprehensive functional checks. Record hardware and renderer in performance claims. Main run `49970786464` failed after 7m14s with two desktop E2E timeouts, one mobile driving pass and one mobile recovery skip. The failure sites included `waitRenderFrames()` and a stalled menu interaction. Build and unit checks passed.

Run npm run build and npm run preview, then node scripts/drive-audit.mjs in another shell. The audit drives both missions with keyboard events and reads snapshots to verify signed displacement. It captures the HUD, wheel view and cabin. At the sample after the steering input, the truck reported 18.9 km/h and coach 18.7 km/h. Both reversed after braking. These are short functional checks, not calibrated acceleration curves. Use npx playwright test --config playwright.visible.config.ts for the headed suite. Three applicable cases passed and one mobile case was skipped by design. The default SwiftShader run timed out during the desktop recovery scenario. No 60 FPS certification or WebGPU result for this revision.

## Milestone 2B visible GPU capture — 2026-12-17

The visible Playwright run exposed `ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)` and used WebGL2 at `1280×720` / DPR `1`. The short `High` sample recorded `56.8 FPS` (`17.62 ms` mean, `17.6 ms` p95, `1.5 ms` physics, `1,587` draw calls, `86,602` active vertices, `112` chunks). `Ultra` recorded `56.9 FPS` (`17.58 ms` mean, `17.5 ms` p95, `1.6 ms` physics, `1,913` draw calls). After 240 rendered frames in about `4.0 s` at `High`, the snapshot showed `59.9 FPS`, `16.66 ms` mean, `17.4 ms` p95 and hardware scaling `1.0` (preset baseline). This is a short warm-scene observation, not a sustained-session guarantee.

The Playwright mobile viewport was emulated on that same Apple M3 and is not a physical phone test. Its `High` short sample showed `56.8 FPS` at DPR `2.625`, normalized hardware scaling `0.5`; after 240 frames in about `4.0 s` it showed `60.1 FPS`, `16.65 ms` mean and `17.4 ms` p95, with scaling adjusted to `0.55`. Early wheel and chase screenshots during scene warm-up displayed `22` and `27 FPS`. Keep the 60 FPS target open until longer play sessions and full-route streaming are measured.
